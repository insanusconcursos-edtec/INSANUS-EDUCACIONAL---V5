import crypto from 'crypto';
import { getAdminConfig } from './firebaseAdmin.js';

export class NexusServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'NexusServiceError';
    this.statusCode = statusCode;
  }
}

export interface NexusSsoInput {
  uid: string;
  nome: string;
  email: string;
  projetos_liberados: number[];
}

export interface NexusQuestaoPayload {
  num_questao: number;
  disciplina: string;
  topico: string;
  resultado: 'acerto' | 'erro' | 'branco';
}

export interface NexusImportSimuladoInput {
  projeto_id: number;
  simulado_id_externo: string;
  titulo: string;
  tem_penalidade_branco: boolean;
  usuario_id: string;
  questoes: NexusQuestaoPayload[];
}

const VALID_RESULTADOS = new Set(['acerto', 'erro', 'branco']);
const ADMIN_EMAIL = 'insanusconcursos@gmail.com';

const toBase64Url = (input: Buffer | string): string => {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
};

const getValidatedNexusBaseUrl = (): string => {
  const raw = (process.env.NEXUS_BASE_URL || '').trim();
  if (!raw) {
    throw new NexusServiceError('NEXUS_BASE_URL não configurada no servidor.', 500);
  }
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new NexusServiceError('NEXUS_BASE_URL configurada com formato inválido.', 500);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new NexusServiceError('NEXUS_BASE_URL deve usar protocolo HTTP ou HTTPS.', 500);
  }
  return raw.replace(/\/+$/, '');
};

const toMillisSafe = (val: unknown): number | null => {
  if (!val) return null;
  if (typeof val === 'object' && val !== null) {
    const rec = val as { toMillis?: () => number; seconds?: number; _seconds?: number };
    if (typeof rec.toMillis === 'function') return rec.toMillis();
    if (typeof rec.seconds === 'number') return rec.seconds * 1000;
    if (typeof rec._seconds === 'number') return rec._seconds * 1000;
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const ms = new Date(val).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
};

const isEntryActive = (entry: Record<string, unknown> | null | undefined): boolean => {
  if (!entry || typeof entry !== 'object') return false;
  if (entry.isActive === false || entry.active === false) return false;
  const endMs = toMillisSafe(entry.diaFim ?? entry.expiresAt);
  if (endMs !== null && endMs < Date.now()) return false;
  return true;
};

const normalizeProjectIds = (raw: unknown): number[] => {
  if (!Array.isArray(raw)) return [];
  const valid = raw
    .map((v) => Number(v))
    .filter((v) => Number.isInteger(v) && v > 0);
  return Array.from(new Set(valid)).sort((a, b) => a - b);
};

export const verifyFirebaseBearerToken = async (
  authorizationHeader: string | undefined
): Promise<{ uid: string; email: string; name: string }> => {
  const header = String(authorizationHeader || '');
  if (!header.startsWith('Bearer ')) {
    throw new NexusServiceError('Autenticação obrigatória.', 401);
  }
  const idToken = header.slice(7).trim();
  if (!idToken) {
    throw new NexusServiceError('Token de sessão ausente.', 401);
  }

  try {
    const { authAdmin } = getAdminConfig();
    const decoded = await authAdmin.verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email : '',
      name: typeof decoded.name === 'string' ? decoded.name : '',
    };
  } catch (err) {
    console.error('[NEXUS AUTH] Falha ao validar token Firebase:', err);
    throw new NexusServiceError('Sessão inválida ou expirada. Faça login novamente.', 401);
  }
};

const isResourceAuthorizedForUser = (
  resource: Record<string, unknown>,
  userEmail: string,
  isAdmin: boolean,
  hasFreePass: boolean,
  hasDirectAccess: boolean
): boolean => {
  if (isAdmin) return true;

  const normEmail = userEmail.toLowerCase().trim();
  const whitelist = Array.isArray(resource.draftWhitelist)
    ? resource.draftWhitelist
        .filter((e): e is string => typeof e === 'string')
        .map((e) => e.toLowerCase().trim())
    : [];
  const isWhitelisted = Boolean(normEmail && whitelist.includes(normEmail));

  const isPublished = resource.published !== false && resource.status !== 'draft';
  if (!isPublished && !isWhitelisted) {
    return false;
  }

  const isBlocked =
    resource.status === 'blocked' ||
    resource.blocked === true ||
    resource.isBlocked === true;
  if (isBlocked) {
    return false;
  }

  if (hasDirectAccess || isWhitelisted) {
    return true;
  }

  if (hasFreePass && resource.excludeFromFreePass !== true) {
    return true;
  }

  return false;
};

const checkUserHasFreePassOnServer = async (
  dbAdmin: ReturnType<typeof getAdminConfig>['dbAdmin'],
  userData: Record<string, unknown>,
  isAdmin: boolean
): Promise<boolean> => {
  if (isAdmin) return true;
  if (userData.freePass === true || userData.isFreePass === true) return true;

  const accessArr = Array.isArray(userData.access) ? userData.access : [];
  const productsArr = Array.isArray(userData.products) ? userData.products : [];
  const allItems = [...accessArr, ...productsArr];

  const candidateProductIds = new Set<string>();

  for (const rawItem of allItems) {
    if (!rawItem) continue;
    if (typeof rawItem === 'string' && rawItem.trim()) {
      candidateProductIds.add(rawItem.trim());
      continue;
    }
    if (typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    if (!isEntryActive(item)) continue;

    if (item.isFreePass === true || item.freePass === true || item.type === 'free_pass') {
      return true;
    }

    const productId =
      item.productId || (item.type === 'product' ? item.targetId : null) || item.sourceProductId;
    if (typeof productId === 'string' && productId.trim()) {
      candidateProductIds.add(productId.trim());
    }
  }

  if (candidateProductIds.size === 0) return false;

  const checks = await Promise.all(
    Array.from(candidateProductIds).map(async (productId) => {
      try {
        let prodSnap = await dbAdmin.collection('ticto_products').doc(productId).get();
        if (!prodSnap.exists) {
          prodSnap = await dbAdmin.collection('products').doc(productId).get();
        }
        if (!prodSnap.exists) return false;
        const prodData = prodSnap.data() || {};
        return prodData.isFreePass === true || prodData.freePass === true;
      } catch {
        return false;
      }
    })
  );

  return checks.some(Boolean);
};

/**
 * Resolve no Firestore (via Admin SDK) os projetos NEXUS autorizados para o aluno
 * a partir dos recursos pedagógicos liberados (Planos, Cursos Online e Turmas Presenciais).
 * Impede escalação de privilégios via manipulação de `projetos_liberados` no cliente.
 */
const resolveAuthorizedProjectsOnServer = async (
  uid: string
): Promise<{ projetosLiberados: number[]; isAdmin: boolean; userName: string; userEmail: string }> => {
  const { dbAdmin } = getAdminConfig();
  const userSnap = await dbAdmin.collection('users').doc(uid).get();

  if (!userSnap.exists) {
    return { projetosLiberados: [], isAdmin: false, userName: '', userEmail: '' };
  }

  const userData = (userSnap.data() || {}) as Record<string, unknown>;
  const role = String(userData.role || '').toLowerCase();
  const userEmail = typeof userData.email === 'string' ? userData.email : '';
  const userName = typeof userData.name === 'string' ? userData.name : '';
  const normEmail = userEmail.toLowerCase().trim();
  const isAdmin =
    role === 'admin' || normEmail.includes('admin') || normEmail === ADMIN_EMAIL;

  const authorizedPlanIds = new Set<string>();
  const authorizedCourseIds = new Set<string>();
  const authorizedClassIds = new Set<string>();

  const accessArr = Array.isArray(userData.access) ? userData.access : [];
  for (const rawItem of accessArr) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;
    if (!isEntryActive(item)) continue;
    const targetId = typeof item.targetId === 'string' ? item.targetId.trim() : '';
    if (!targetId) continue;

    if (item.type === 'plan') {
      authorizedPlanIds.add(targetId);
    } else if (item.type === 'course') {
      authorizedCourseIds.add(targetId);
    } else if (item.type === 'presential_class') {
      authorizedClassIds.add(targetId);
    }
  }

  // Retrocompatibilidade com userData.courses (cursos legados)
  const legacyCoursesArr = Array.isArray(userData.courses) ? userData.courses : [];
  for (const rawCourse of legacyCoursesArr) {
    if (typeof rawCourse === 'string' && rawCourse.trim()) {
      authorizedCourseIds.add(rawCourse.trim());
      continue;
    }
    if (!rawCourse || typeof rawCourse !== 'object') continue;
    const entry = rawCourse as Record<string, unknown>;
    if (!isEntryActive(entry)) continue;
    const cid = entry.courseId || entry.id;
    if (typeof cid === 'string' && cid.trim()) {
      authorizedCourseIds.add(cid.trim());
    }
  }

  const hasFreePass = await checkUserHasFreePassOnServer(
    dbAdmin,
    userData,
    isAdmin
  );

  const unionIds = new Set<number>();

  // Expande recursos vinculados (cursos/turmas dentro de planos autorizados, e curso/turma-mãe dentro de turmas autorizadas)
  if (!isAdmin) {
    await Promise.all([
      ...Array.from(authorizedPlanIds).map(async (planId) => {
        try {
          const snap = await dbAdmin.collection('plans').doc(planId).get();
          if (!snap.exists) return;
          const planData = (snap.data() || {}) as Record<string, unknown>;
          if (!isResourceAuthorizedForUser(planData, userEmail, isAdmin, hasFreePass, true)) {
            return;
          }
          const linkedCourses = Array.isArray(planData.linkedCourses) ? planData.linkedCourses : [];
          for (const lc of linkedCourses) {
            if (lc && typeof lc === 'object') {
              const cid = (lc as Record<string, unknown>).courseId;
              if (typeof cid === 'string' && cid.trim()) {
                authorizedCourseIds.add(cid.trim());
              }
            }
          }
          const linkedPresential = planData.linkedPresentialConfig as
            | { enabled?: boolean; classId?: string }
            | undefined;
          if (linkedPresential?.enabled && typeof linkedPresential.classId === 'string' && linkedPresential.classId.trim()) {
            authorizedClassIds.add(linkedPresential.classId.trim());
          }
        } catch (err) {
          console.warn(`[NEXUS SERVER] Erro ao expandir vínculos do plano ${planId}:`, err);
        }
      }),
      ...Array.from(authorizedClassIds).map(async (classId) => {
        try {
          const snap = await dbAdmin.collection('classes').doc(classId).get();
          if (!snap.exists) return;
          const clsData = (snap.data() || {}) as Record<string, unknown>;
          if (!isResourceAuthorizedForUser(clsData, userEmail, isAdmin, hasFreePass, true)) {
            return;
          }
          if (typeof clsData.linkedCourseId === 'string' && clsData.linkedCourseId.trim()) {
            authorizedCourseIds.add(clsData.linkedCourseId.trim());
          }
          // Herança de integração NEXUS da turma-mãe quando a turma filha não definiu explicitamente
          if (clsData.acesso_nexus === undefined && typeof clsData.masterClassId === 'string' && clsData.masterClassId.trim()) {
            const masterSnap = await dbAdmin.collection('classes').doc(clsData.masterClassId.trim()).get();
            if (masterSnap.exists) {
              const masterData = (masterSnap.data() || {}) as Record<string, unknown>;
              if (masterData.acesso_nexus === true) {
                normalizeProjectIds(masterData.nexus_projetos_ids).forEach((id) => unionIds.add(id));
              }
            }
          }
        } catch (err) {
          console.warn(`[NEXUS SERVER] Erro ao expandir vínculos da turma ${classId}:`, err);
        }
      }),
    ]);
  }

  // Consulta apenas recursos pedagógicos com acesso_nexus === true (Planos, Cursos Online, Turmas Presenciais)
  const [nexusPlansSnap, nexusCoursesSnap, nexusClassesSnap] = await Promise.all([
    dbAdmin.collection('plans').where('acesso_nexus', '==', true).get(),
    dbAdmin.collection('online_courses').where('acesso_nexus', '==', true).get(),
    dbAdmin.collection('classes').where('acesso_nexus', '==', true).get(),
  ]);

  for (const docSnap of nexusPlansSnap.docs) {
    const data = (docSnap.data() || {}) as Record<string, unknown>;
    const hasDirect = authorizedPlanIds.has(docSnap.id);
    if (isResourceAuthorizedForUser(data, userEmail, isAdmin, hasFreePass, hasDirect)) {
      normalizeProjectIds(data.nexus_projetos_ids).forEach((id) => unionIds.add(id));
    }
  }

  for (const docSnap of nexusCoursesSnap.docs) {
    const data = (docSnap.data() || {}) as Record<string, unknown>;
    const hasDirect = authorizedCourseIds.has(docSnap.id);
    if (isResourceAuthorizedForUser(data, userEmail, isAdmin, hasFreePass, hasDirect)) {
      normalizeProjectIds(data.nexus_projetos_ids).forEach((id) => unionIds.add(id));
    }
  }

  for (const docSnap of nexusClassesSnap.docs) {
    const data = (docSnap.data() || {}) as Record<string, unknown>;
    const hasDirect = authorizedClassIds.has(docSnap.id);
    if (isResourceAuthorizedForUser(data, userEmail, isAdmin, hasFreePass, hasDirect)) {
      normalizeProjectIds(data.nexus_projetos_ids).forEach((id) => unionIds.add(id));
    }
  }

  return {
    projetosLiberados: Array.from(unionIds).sort((a, b) => a - b),
    isAdmin,
    userName,
    userEmail,
  };
};

/**
 * Assina um token HS256 no formato exato `base64url(header).base64url(payload).base64url(hmacSha256)`.
 */
export const signNexusSsoToken = (
  payload: {
    uid: string;
    nome: string;
    email: string;
    role: 'aluno';
    projetos_liberados: number[];
    iat: number;
    exp: number;
  },
  secret: string
): string => {
  const header = { alg: 'HS256', typ: 'NXSSO' };
  const p1 = toBase64Url(JSON.stringify(header));
  const p2 = toBase64Url(JSON.stringify(payload));
  const signatureDigest = crypto
    .createHmac('sha256', secret)
    .update(`${p1}.${p2}`)
    .digest();
  const p3 = toBase64Url(signatureDigest);
  return `${p1}.${p2}.${p3}`;
};

export const handleNexusSsoRequest = async (
  body: unknown,
  authorizationHeader: string | undefined
): Promise<{ ok: true; url: string }> => {
  const authUser = await verifyFirebaseBearerToken(authorizationHeader);

  const nexusBaseUrl = getValidatedNexusBaseUrl();
  const secret = (process.env.INSANUS_NEXUS_SSO_SECRET || '').trim();
  if (!secret) {
    throw new NexusServiceError('INSANUS_NEXUS_SSO_SECRET não configurada no servidor.', 500);
  }

  const rawBody = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const reqUid = typeof rawBody.uid === 'string' ? rawBody.uid.trim() : '';
  const reqNome = typeof rawBody.nome === 'string' ? rawBody.nome.trim() : '';
  const reqEmail = typeof rawBody.email === 'string' ? rawBody.email.trim() : '';
  const reqProjetos = normalizeProjectIds(rawBody.projetos_liberados);

  if (reqUid && reqUid !== authUser.uid) {
    throw new NexusServiceError('Identificação de usuário incompatível com a sessão autenticada.', 403);
  }

  const serverAuth = await resolveAuthorizedProjectsOnServer(authUser.uid);
  const authorizedSet = new Set(serverAuth.projetosLiberados);

  // Interseção estrita com os projetos verificados no Firestore para evitar adulteração no cliente
  let finalProjetos: number[];
  if (serverAuth.isAdmin) {
    finalProjetos = reqProjetos.length > 0 ? reqProjetos : serverAuth.projetosLiberados;
  } else if (reqProjetos.length > 0) {
    finalProjetos = reqProjetos.filter((id) => authorizedSet.has(id));
  } else {
    finalProjetos = serverAuth.projetosLiberados;
  }

  if (finalProjetos.length === 0) {
    throw new NexusServiceError(
      'Nenhum projeto do Assistente NEXUS liberado para os recursos ativos deste aluno.',
      403
    );
  }

  const finalUid = authUser.uid;
  const finalEmail = authUser.email || serverAuth.userEmail || reqEmail;
  const finalNome = serverAuth.userName || reqNome || authUser.name || finalEmail.split('@')[0] || 'Aluno';

  if (!finalEmail) {
    throw new NexusServiceError('E-mail do aluno não identificado na conta.', 400);
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const token = signNexusSsoToken(
    {
      uid: finalUid,
      nome: finalNome,
      email: finalEmail,
      role: 'aluno',
      projetos_liberados: finalProjetos,
      iat: nowSec,
      exp: nowSec + 3600,
    },
    secret
  );

  return {
    ok: true,
    url: `${nexusBaseUrl}/?sso_token=${token}`,
  };
};

const validateImportSimuladoBody = (body: unknown): NexusImportSimuladoInput => {
  if (!body || typeof body !== 'object') {
    throw new NexusServiceError('Payload inválido.', 400);
  }

  const raw = body as Record<string, unknown>;

  const projeto_id = Number(raw.projeto_id);
  if (!Number.isInteger(projeto_id) || projeto_id <= 0) {
    throw new NexusServiceError('Campo projeto_id deve ser um número inteiro positivo.', 400);
  }

  const simulado_id_externo =
    typeof raw.simulado_id_externo === 'string' ? raw.simulado_id_externo.trim() : '';
  if (!simulado_id_externo || simulado_id_externo.length > 200) {
    throw new NexusServiceError('Campo simulado_id_externo é obrigatório.', 400);
  }

  const titulo = typeof raw.titulo === 'string' ? raw.titulo.trim() : '';
  if (!titulo || titulo.length > 300) {
    throw new NexusServiceError('Campo titulo é obrigatório.', 400);
  }

  if (typeof raw.tem_penalidade_branco !== 'boolean') {
    throw new NexusServiceError('Campo tem_penalidade_branco deve ser booleano.', 400);
  }

  const usuario_id = typeof raw.usuario_id === 'string' ? raw.usuario_id.trim() : '';
  if (!usuario_id || usuario_id.length > 128) {
    throw new NexusServiceError('Campo usuario_id é obrigatório.', 400);
  }

  if (!Array.isArray(raw.questoes) || raw.questoes.length === 0 || raw.questoes.length > 500) {
    throw new NexusServiceError('Campo questoes deve ser uma lista não vazia (até 500 questões).', 400);
  }

  const questoes: NexusQuestaoPayload[] = raw.questoes.map((item, index) => {
    if (!item || typeof item !== 'object') {
      throw new NexusServiceError(`Questão na posição ${index + 1} está inválida.`, 400);
    }
    const q = item as Record<string, unknown>;
    const num_questao = Number(q.num_questao);
    if (!Number.isInteger(num_questao) || num_questao <= 0) {
      throw new NexusServiceError(`num_questao inválido na questão ${index + 1}.`, 400);
    }

    const disciplina = typeof q.disciplina === 'string' ? q.disciplina.trim() : '';
    const topico = typeof q.topico === 'string' ? q.topico.trim() : '';
    const resultado = typeof q.resultado === 'string' ? q.resultado.trim() : '';

    if (!disciplina || disciplina.length > 200) {
      throw new NexusServiceError(`disciplina inválida na questão ${num_questao}.`, 400);
    }
    if (topico.length > 300) {
      throw new NexusServiceError(`topico muito longo na questão ${num_questao}.`, 400);
    }
    if (!VALID_RESULTADOS.has(resultado)) {
      throw new NexusServiceError(
        `resultado inválido na questão ${num_questao}. Valores permitidos: acerto, erro ou branco.`,
        400
      );
    }

    return {
      num_questao,
      disciplina,
      topico,
      resultado: resultado as 'acerto' | 'erro' | 'branco',
    };
  });

  return {
    projeto_id,
    simulado_id_externo,
    titulo,
    tem_penalidade_branco: raw.tem_penalidade_branco,
    usuario_id,
    questoes,
  };
};

export const handleNexusImportSimuladoRequest = async (
  body: unknown,
  authorizationHeader: string | undefined
): Promise<{ status: number; data: unknown }> => {
  const authUser = await verifyFirebaseBearerToken(authorizationHeader);
  const validated = validateImportSimuladoBody(body);

  // Garante que o usuário autenticado só envie o próprio simulado (exceto administradores)
  if (validated.usuario_id !== authUser.uid) {
    const serverAuth = await resolveAuthorizedProjectsOnServer(authUser.uid);
    if (!serverAuth.isAdmin && authUser.email.toLowerCase() !== ADMIN_EMAIL) {
      throw new NexusServiceError(
        'Sem permissão para importar simulado em nome de outro usuário.',
        403
      );
    }
  }

  const nexusBaseUrl = getValidatedNexusBaseUrl();
  const apiKey = (process.env.INSANUS_NEXUS_API_KEY || '').trim();
  if (!apiKey) {
    throw new NexusServiceError('INSANUS_NEXUS_API_KEY não configurada no servidor.', 500);
  }

  const targetUrl = `${nexusBaseUrl}/api/integracao/insanus/importar_simulado`;

  const upstreamRes = await fetch(targetUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Insanus-Api-Key': apiKey,
    },
    body: JSON.stringify(validated),
  });

  const rawText = await upstreamRes.text();
  let parsedData: unknown;
  try {
    parsedData = rawText ? JSON.parse(rawText) : { ok: upstreamRes.ok };
  } catch {
    parsedData = {
      ok: upstreamRes.ok,
      status: upstreamRes.status,
      message: rawText.slice(0, 500),
    };
  }

  return {
    status: upstreamRes.status,
    data: parsedData,
  };
};

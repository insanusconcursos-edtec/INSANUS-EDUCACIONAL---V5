import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';
import {
  extractResourceNexusProjectIds,
  getNexusAccessMode,
  hasNexusIntegration,
  NexusAccessMode,
  NexusResourceConfig,
  normalizeNexusProjectIds
} from './nexusService';
import type { AccessItem, NexusAccessGrant } from './userService';
import { checkUserHasFreePass } from '../src/utils/freePassUtils';

export type NexusResourceKind = 'course' | 'plan' | 'presential_class';

export interface NexusCheckableResource extends NexusResourceConfig {
  id: string;
  title?: string;
  name?: string;
  excludeFromFreePass?: boolean;
  published?: boolean;
  status?: string;
  draftWhitelist?: string[];
}

export interface NexusCheckableUser {
  uid?: string;
  email?: string | null;
  role?: string | null;
  freePass?: boolean;
  isFreePass?: boolean;
  access?: Array<AccessItem | Record<string, any>>;
  products?: Array<AccessItem | Record<string, any>>;
  courses?: Array<{ courseId: string; expiresAt?: string; active?: boolean }>;
  nexusAccesses?: NexusAccessGrant[];
}

export interface ResourceAndNexusAccessOptions {
  resourceType?: NexusResourceKind;
  hasFreePass?: boolean;
  now?: Date;
  /**
   * IDs de projetos Nexus já liberados para o aluno em outros recursos ativos
   * (ex.: Planos / Super Combos / Add-ons / Cortesias) para desbloqueio cruzado.
   */
  activeCrossProjectIds?: number[] | Set<number>;
}

export interface ResourceAndNexusAccessResult {
  acessoTurmaAtivo: boolean;
  acessoNexusAtivo: boolean;
  hasNexusIntegration: boolean;
  nexusMode: NexusAccessMode;
  isNexusOnlyAccess: boolean;
  isNexusUpsellLocked: boolean;
  nexusGrantSource:
    | 'admin_courtesy'
    | 'included'
    | 'free_pass'
    | 'upsell_purchase'
    | 'cross_resource_unlock'
    | null;
  hadPreviousTurmaAccess: boolean;
}

export const parseAccessDateValue = (val: unknown): Date | null => {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof (val as { toDate?: unknown }).toDate === 'function') {
    const d = (val as { toDate: () => Date }).toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  }
  if (typeof val === 'object') {
    const obj = val as { seconds?: unknown; _seconds?: unknown; nanoseconds?: unknown; _nanoseconds?: unknown };
    const sec = typeof obj.seconds === 'number' ? obj.seconds : typeof obj._seconds === 'number' ? obj._seconds : null;
    if (sec !== null) {
      const nano = typeof obj.nanoseconds === 'number' ? obj.nanoseconds : typeof obj._nanoseconds === 'number' ? obj._nanoseconds : 0;
      return new Date(sec * 1000 + nano / 1_000_000);
    }
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
};

const isAdminAccount = (user: NexusCheckableUser | null | undefined): boolean => {
  if (!user) return false;
  const role = String(user.role || '').toLowerCase();
  const email = String(user.email || '').toLowerCase().trim();
  return role === 'admin' || email.includes('admin') || email === 'insanusconcursos@gmail.com';
};

const isAccessEntryActiveAndValid = (item: Record<string, any> | null | undefined, now: Date): boolean => {
  if (!item) return false;
  if (item.isActive === false) return false;
  if (item.isLifetime === true || item.days === -1) return true;

  const endDate =
    parseAccessDateValue(item.expiresAt) ||
    parseAccessDateValue(item.diaFim) ||
    parseAccessDateValue(item.endDate) ||
    parseAccessDateValue(item.expires_at);

  if (endDate && endDate.getTime() < now.getTime()) {
    return false;
  }

  return true;
};

const inferResourceType = (
  resource: NexusCheckableResource,
  explicitType?: NexusResourceKind
): NexusResourceKind => {
  if (explicitType) return explicitType;
  const r = resource as Record<string, any>;
  if ('coverImage' in r || 'masterClassId' in r || 'modality' in r || ('name' in r && !('title' in r))) {
    return 'presential_class';
  }
  if ('cycles' in r || 'disciplines' in r || 'linkedSimuladoClassId' in r || 'linkedPresentialConfig' in r) {
    return 'plan';
  }
  return 'course';
};

const hasSyncFreePass = (
  user: NexusCheckableUser | null | undefined,
  now: Date,
  hasFreePassOverride?: boolean
): boolean => {
  if (typeof hasFreePassOverride === 'boolean') return hasFreePassOverride;
  if (!user) return false;
  if (isAdminAccount(user)) return true;
  if (user.freePass === true || user.isFreePass === true) return true;

  const combined = [
    ...(Array.isArray(user.access) ? user.access : []),
    ...(Array.isArray(user.products) ? user.products : [])
  ];

  return combined.some((item: Record<string, any>) => {
    const isFp = Boolean(item?.isFreePass || item?.freePass || item?.type === 'free_pass');
    return isFp && isAccessEntryActiveAndValid(item, now);
  });
};

/**
 * Motor Central Unificado de Validação de Acesso (Turma + Assistente Nexus com prazos independentes).
 *
 * Calcula separadamente:
 * - `acessoTurmaAtivo`: matrícula vigente no recurso (ou Free Pass ativo sem exclusão)
 * - `acessoNexusAtivo`: recurso com integração Nexus ativa E qualquer uma das 4 condições atendidas:
 *    1) Liberação Manual do Admin vigente para este recurso;
 *    2) nexusAccessMode === "included" (ou ausente) E acessoTurmaAtivo === true;
 *    3) FREE PASS ativo E resource.nexusExcludeFromFreePass !== true;
 *    4) nexusAccessMode === "upsell" E compra ativa/vigente do produto resource.nexusUpsellProductId.
 */
export const checkResourceAndNexusAccess = (
  user: NexusCheckableUser | null | undefined,
  resource: NexusCheckableResource | null | undefined,
  options: ResourceAndNexusAccessOptions = {}
): ResourceAndNexusAccessResult => {
  const now = options.now || new Date();

  if (!resource || !resource.id) {
    return {
      acessoTurmaAtivo: false,
      acessoNexusAtivo: false,
      hasNexusIntegration: false,
      nexusMode: 'included',
      isNexusOnlyAccess: false,
      isNexusUpsellLocked: false,
      nexusGrantSource: null,
      hadPreviousTurmaAccess: false
    };
  }

  const resourceType = inferResourceType(resource, options.resourceType);
  const nexusEnabled = hasNexusIntegration(resource);
  const nexusMode = getNexusAccessMode(resource);
  const admin = isAdminAccount(user);
  const freePassActive = hasSyncFreePass(user, now, options.hasFreePass);

  const userEmail = String(user?.email || '').toLowerCase().trim();
  const isWhitelisted =
    Boolean(userEmail) &&
    Array.isArray(resource.draftWhitelist) &&
    resource.draftWhitelist.some((e) => String(e).toLowerCase().trim() === userEmail);

  // 1) CALCULAR acessoTurmaAtivo
  const accessList = Array.isArray(user?.access) ? user!.access : [];
  const productsList = Array.isArray(user?.products) ? user!.products : [];
  const legacyCoursesList = Array.isArray(user?.courses) ? user!.courses : [];

  const matchingTurmaAccessItems = accessList.filter(
    (item: Record<string, any>) =>
      item?.type === resourceType && String(item?.targetId) === String(resource.id)
  );

  const hasActiveDirectTurmaAccess = matchingTurmaAccessItems.some((item) =>
    isAccessEntryActiveAndValid(item, now)
  );

  const hasActiveLegacyCourseAccess =
    resourceType === 'course' &&
    legacyCoursesList.some((c) => {
      if (String(c.courseId) !== String(resource.id) || c.active === false) return false;
      const exp = parseAccessDateValue(c.expiresAt);
      return !exp || exp.getTime() >= now.getTime();
    });

  const hadPreviousTurmaAccess =
    matchingTurmaAccessItems.length > 0 ||
    (resourceType === 'course' &&
      legacyCoursesList.some((c) => String(c.courseId) === String(resource.id)));

  const hasTurmaViaFreePass = freePassActive && resource.excludeFromFreePass !== true;

  const acessoTurmaAtivo = Boolean(
    admin ||
      isWhitelisted ||
      hasActiveDirectTurmaAccess ||
      hasActiveLegacyCourseAccess ||
      hasTurmaViaFreePass
  );

  // 2) CALCULAR acessoNexusAtivo (apenas se o recurso tiver integração Nexus ativa)
  let acessoNexusAtivo = false;
  let nexusGrantSource: ResourceAndNexusAccessResult['nexusGrantSource'] = null;

  if (nexusEnabled) {
    const nexusGrants = Array.isArray(user?.nexusAccesses) ? user!.nexusAccesses : [];

    // Condição 1: Liberação Manual do Admin vigente para este recurso (ou conta Admin)
    const hasActiveAdminCourtesy =
      admin ||
      nexusGrants.some((grant) => {
        if (!grant || grant.origin !== 'admin_courtesy') return false;
        const matchesResource =
          String(grant.resourceId) === String(resource.id) &&
          (!grant.resourceType || grant.resourceType === resourceType);
        return matchesResource && isAccessEntryActiveAndValid(grant, now);
      });

    if (hasActiveAdminCourtesy) {
      acessoNexusAtivo = true;
      nexusGrantSource = 'admin_courtesy';
    } else if (nexusMode === 'included' && acessoTurmaAtivo) {
      // Condição 2: nexusAccessMode === "included" (ou ausente) E acessoTurmaAtivo === true
      acessoNexusAtivo = true;
      nexusGrantSource = 'included';
    } else if (freePassActive && resource.nexusExcludeFromFreePass !== true) {
      // Condição 3: FREE PASS ativo E resource.nexusExcludeFromFreePass !== true
      acessoNexusAtivo = true;
      nexusGrantSource = 'free_pass';
    } else if (nexusMode === 'upsell') {
      // Condição 4: nexusAccessMode === "upsell" E compra ativa/vigente do produto nexusUpsellProductId (ou grant upsell vinculado ao recurso)
      const upsellProductId = resource.nexusUpsellProductId
        ? String(resource.nexusUpsellProductId)
        : null;

      const hasActiveNexusGrantUpsell = nexusGrants.some((grant) => {
        if (!grant || grant.origin !== 'upsell_purchase') return false;
        if (!isAccessEntryActiveAndValid(grant, now)) return false;

        const matchesResource =
          String(grant.resourceId) === String(resource.id) &&
          (!grant.resourceType || grant.resourceType === resourceType);

        const matchesUpsellProduct =
          Boolean(upsellProductId) &&
          (String(grant.productId || '') === upsellProductId ||
            String(grant.resourceId || '') === upsellProductId);

        return matchesResource || matchesUpsellProduct;
      });

      const hasActiveProductOrAddonPurchase = [...productsList, ...accessList].some(
        (item: Record<string, any>) => {
          if (!item || !isAccessEntryActiveAndValid(item, now)) return false;

          if (
            upsellProductId &&
            (item.type === 'product' || item.type === 'addon_nexus') &&
            String(item.targetId) === upsellProductId
          ) {
            return true;
          }

          if (item.type === 'addon_nexus' && item.nexusTargetResources) {
            const targets = item.nexusTargetResources as {
              onlineCourses?: string[];
              plans?: string[];
              presentialClasses?: string[];
            };
            if (resourceType === 'course' && targets.onlineCourses?.includes(resource.id)) {
              return true;
            }
            if (resourceType === 'plan' && targets.plans?.includes(resource.id)) {
              return true;
            }
            if (
              resourceType === 'presential_class' &&
              targets.presentialClasses?.includes(resource.id)
            ) {
              return true;
            }
          }

          return false;
        }
      );

      if (hasActiveNexusGrantUpsell || hasActiveProductOrAddonPurchase) {
        acessoNexusAtivo = true;
        nexusGrantSource = 'upsell_purchase';
      }
    }

    // Condição 5 (Desbloqueio Cruzado Inteligente — PLANOS <-> CURSOS <-> PRESENCIAL):
    // Se o aluno tem vínculo (ativo ou histórico) com este recurso e já possui qualquer Plano/Combo/Add-on/Cortesia
    // ativo que contenha pelo menos um dos nexusProjectIds deste recurso, o Nexus e a Mentoria são desbloqueados automaticamente.
    if (!acessoNexusAtivo && (acessoTurmaAtivo || hadPreviousTurmaAccess)) {
      const resourceProjectIds = extractResourceNexusProjectIds(resource);
      if (resourceProjectIds.length > 0) {
        const crossProjectSet = new Set<number>();

        if (options.activeCrossProjectIds) {
          const supplied = Array.isArray(options.activeCrossProjectIds)
            ? options.activeCrossProjectIds
            : Array.from(options.activeCrossProjectIds);
          normalizeNexusProjectIds(supplied).forEach((pid) => crossProjectSet.add(pid));
        }

        // Também extrai inline os projetos de grants e add-ons ativos presentes no próprio documento do usuário
        nexusGrants.forEach((grant) => {
          if (!grant || !isAccessEntryActiveAndValid(grant, now)) return;
          if (grant.origin === 'free_pass' && resource.nexusExcludeFromFreePass === true) return;
          normalizeNexusProjectIds(grant.nexusProjetosIds).forEach((pid) => crossProjectSet.add(pid));
        });

        [...productsList, ...accessList].forEach((item: Record<string, any>) => {
          if (!item || item.type !== 'addon_nexus' || !isAccessEntryActiveAndValid(item, now)) return;
          normalizeNexusProjectIds(item.nexusProjetosIds).forEach((pid) => crossProjectSet.add(pid));
        });

        if (
          crossProjectSet.size > 0 &&
          resourceProjectIds.some((pid) => crossProjectSet.has(pid))
        ) {
          acessoNexusAtivo = true;
          nexusGrantSource = 'cross_resource_unlock';
        }
      }
    }
  }

  return {
    acessoTurmaAtivo,
    acessoNexusAtivo,
    hasNexusIntegration: nexusEnabled,
    nexusMode,
    isNexusOnlyAccess: !acessoTurmaAtivo && acessoNexusAtivo,
    isNexusUpsellLocked: nexusEnabled && nexusMode === 'upsell' && acessoTurmaAtivo && !acessoNexusAtivo,
    nexusGrantSource,
    hadPreviousTurmaAccess
  };
};

// Cache em memória (30s) para evitar leituras redundantes no Firestore entre Navbar, Dashboard e Cursos
const crossProjectCache = new Map<string, { projectIds: number[]; expiresAt: number }>();
const CROSS_PROJECT_CACHE_TTL_MS = 30_000;

const buildCrossProjectCacheKey = (user: NexusCheckableUser): string => {
  const uid = String(user.uid || user.email || 'anon');
  const accessSig = (Array.isArray(user.access) ? user.access : [])
    .map((a: Record<string, any>) => `${a?.type || ''}:${a?.targetId || ''}:${a?.isActive !== false ? '1' : '0'}:${a?.diaFim || a?.expiresAt || ''}`)
    .join('|');
  const coursesSig = (Array.isArray(user.courses) ? user.courses : [])
    .map((c) => `${c.courseId}:${c.active !== false ? '1' : '0'}:${c.expiresAt || ''}`)
    .join('|');
  const grantsSig = (Array.isArray(user.nexusAccesses) ? user.nexusAccesses : [])
    .map((g) => `${g.resourceType || ''}:${g.resourceId || ''}:${g.isActive !== false ? '1' : '0'}:${g.expiresAt || ''}`)
    .join('|');
  return `${uid}::${accessSig}::${coursesSig}::${grantsSig}`;
};

/**
 * Coleta a união sem duplicatas de todos os IDs de projetos Nexus pertencentes aos
 * Planos, Super Combos, Cursos, Turmas Presenciais, Add-ons e Cortesias ativos do aluno.
 * Usado para o Desbloqueio Cruzado Inteligente (PLANOS <-> CURSOS <-> PRESENCIAL).
 */
export const getUserActiveCrossNexusProjectIds = async (
  user: NexusCheckableUser | null | undefined,
  options: { now?: Date; forceRefresh?: boolean } = {}
): Promise<number[]> => {
  if (!user) return [];
  const now = options.now || new Date();
  const cacheKey = buildCrossProjectCacheKey(user);
  const cached = !options.forceRefresh ? crossProjectCache.get(cacheKey) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return cached.projectIds;
  }

  const projectSet = new Set<number>();
  const accessList = Array.isArray(user.access) ? user.access : [];
  const productsList = Array.isArray(user.products) ? user.products : [];
  const legacyCoursesList = Array.isArray(user.courses) ? user.courses : [];
  const nexusGrants = Array.isArray(user.nexusAccesses) ? user.nexusAccesses : [];

  const planIds = new Set<string>();
  const courseIds = new Set<string>();
  const classIds = new Set<string>();

  // 1) Recursos diretamente presentes em user.access
  accessList.forEach((item: Record<string, any>) => {
    if (!item || !isAccessEntryActiveAndValid(item, now)) return;
    const targetId = typeof item.targetId === 'string' ? item.targetId.trim() : '';
    if (item.type === 'plan' && targetId) planIds.add(targetId);
    if (item.type === 'course' && targetId) courseIds.add(targetId);
    if (item.type === 'presential_class' && targetId) classIds.add(targetId);
    if (item.type === 'addon_nexus') {
      normalizeNexusProjectIds(item.nexusProjetosIds).forEach((pid) => projectSet.add(pid));
      const targets = item.nexusTargetResources as
        | { plans?: string[]; onlineCourses?: string[]; presentialClasses?: string[] }
        | undefined;
      targets?.plans?.forEach((id) => id && planIds.add(id));
      targets?.onlineCourses?.forEach((id) => id && courseIds.add(id));
      targets?.presentialClasses?.forEach((id) => id && classIds.add(id));
    }
  });

  // 2) Add-ons em user.products
  productsList.forEach((item: Record<string, any>) => {
    if (!item || item.type !== 'addon_nexus' || !isAccessEntryActiveAndValid(item, now)) return;
    normalizeNexusProjectIds(item.nexusProjetosIds).forEach((pid) => projectSet.add(pid));
    const targets = item.nexusTargetResources as
      | { plans?: string[]; onlineCourses?: string[]; presentialClasses?: string[] }
      | undefined;
    targets?.plans?.forEach((id) => id && planIds.add(id));
    targets?.onlineCourses?.forEach((id) => id && courseIds.add(id));
    targets?.presentialClasses?.forEach((id) => id && classIds.add(id));
  });

  // 3) Cursos legados em user.courses
  legacyCoursesList.forEach((c) => {
    if (!c?.courseId || c.active === false) return;
    const exp = parseAccessDateValue(c.expiresAt);
    if (exp && exp.getTime() < now.getTime()) return;
    courseIds.add(c.courseId);
  });

  // 4) Grants individuais em user.nexusAccesses (exclui origin === 'free_pass' para não burlar nexusExcludeFromFreePass)
  nexusGrants.forEach((grant) => {
    if (!grant || grant.origin === 'free_pass' || !isAccessEntryActiveAndValid(grant, now)) return;
    normalizeNexusProjectIds(grant.nexusProjetosIds).forEach((pid) => projectSet.add(pid));
    const resId = typeof grant.resourceId === 'string' ? grant.resourceId.trim() : '';
    if (!resId) return;
    if (grant.resourceType === 'plan') planIds.add(resId);
    else if (grant.resourceType === 'course') courseIds.add(resId);
    else if (grant.resourceType === 'presential_class') classIds.add(resId);
  });

  const fetchDocSafe = async (
    colName: 'plans' | 'online_courses' | 'classes',
    id: string
  ): Promise<NexusCheckableResource | null> => {
    try {
      const snap = await getDoc(doc(db, colName, id));
      if (!snap.exists()) return null;
      return { id: snap.id, ...(snap.data() as Record<string, any>) } as NexusCheckableResource;
    } catch {
      return null;
    }
  };

  const [plans, courses, classes] = await Promise.all([
    Promise.all(Array.from(planIds).map((id) => fetchDocSafe('plans', id))),
    Promise.all(Array.from(courseIds).map((id) => fetchDocSafe('online_courses', id))),
    Promise.all(Array.from(classIds).map((id) => fetchDocSafe('classes', id)))
  ]);

  const evaluateAndCollect = (
    res: NexusCheckableResource | null,
    resourceType: NexusResourceKind
  ) => {
    if (!res || !hasNexusIntegration(res)) return;
    // Avalia com hasFreePass: false para coletar apenas projetos de recursos efetivamente adquiridos/liberados
    const evalRes = checkResourceAndNexusAccess(user, res, {
      resourceType,
      hasFreePass: false,
      now
    });
    if (evalRes.acessoNexusAtivo) {
      extractResourceNexusProjectIds(res).forEach((pid) => projectSet.add(pid));
    }
  };

  plans.forEach((p) => evaluateAndCollect(p, 'plan'));
  courses.forEach((c) => evaluateAndCollect(c, 'course'));

  // Turmas presenciais com herança de turma-mãe
  await Promise.all(
    classes.map(async (cls) => {
      if (!cls) return;
      let effectiveCls = cls as NexusCheckableResource & { masterClassId?: string };
      if (effectiveCls.masterClassId && effectiveCls.acesso_nexus === undefined) {
        const master = await fetchDocSafe('classes', effectiveCls.masterClassId);
        if (master && master.acesso_nexus === true) {
          effectiveCls = {
            ...effectiveCls,
            acesso_nexus: master.acesso_nexus,
            nexus_projetos_ids: master.nexus_projetos_ids,
            nexusProjectIds: master.nexusProjectIds,
            nexus_projeto_id: master.nexus_projeto_id,
            nexusProjectId: master.nexusProjectId,
            nexusAccessMode: master.nexusAccessMode,
            nexusUpsellProductId: master.nexusUpsellProductId,
            nexusExcludeFromFreePass: master.nexusExcludeFromFreePass
          };
        }
      }
      evaluateAndCollect(effectiveCls, 'presential_class');
    })
  );

  const result = Array.from(projectSet).sort((a, b) => a - b);
  crossProjectCache.set(cacheKey, {
    projectIds: result,
    expiresAt: Date.now() + CROSS_PROJECT_CACHE_TTL_MS
  });
  return result;
};

/**
 * Versão assíncrona que resolve o Free Pass e o Desbloqueio Cruzado consultando o Firestore.
 */
export const resolveResourceAndNexusAccess = async (
  user: NexusCheckableUser | null | undefined,
  resource: NexusCheckableResource | null | undefined,
  resourceType?: NexusResourceKind
): Promise<ResourceAndNexusAccessResult> => {
  const [hasFreePass, activeCrossProjectIds] = user
    ? await Promise.all([
        checkUserHasFreePass(user, user),
        getUserActiveCrossNexusProjectIds(user)
      ])
    : [false, []];
  return checkResourceAndNexusAccess(user, resource, {
    resourceType,
    hasFreePass,
    activeCrossProjectIds
  });
};

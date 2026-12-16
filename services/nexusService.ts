import { auth } from './firebase';

export interface NexusProjectOption {
  id: number;
  label: string;
}

export const NEXUS_PRESET_PROJECTS: NexusProjectOption[] = [
  { id: 1, label: 'Polícia Civil do Acre (PC-AC)' },
  { id: 4, label: 'PRF' },
  { id: 5, label: 'Receita Federal' },
];

export const getNexusProjectLabel = (projectId: number): string => {
  const found = NEXUS_PRESET_PROJECTS.find((p) => p.id === projectId);
  return found ? `${found.id} - ${found.label}` : `Projeto #${projectId}`;
};

export type NexusAccessMode = 'included' | 'upsell';

export const DEFAULT_NEXUS_MENTORIA_TAB_NAME = 'MENTORIA';

export interface NexusResourceConfig {
  acesso_nexus?: boolean;
  nexus_projetos_ids?: number[];
  nexusProjectIds?: number[];
  nexus_projeto_id?: number | null;
  nexusProjectId?: number | null;
  turma_simulados_nexus_id?: string | null;
  nexusAccessMode?: NexusAccessMode;
  nexusUpsellProductId?: string | null;
  nexusExcludeFromFreePass?: boolean;
  nexusVslPandaUrl?: string | null;
  mentoriaTabEnabled?: boolean;
  mentoriaTabName?: string;
}

export interface NormalizedNexusResourceFields {
  acesso_nexus: boolean;
  nexus_projetos_ids: number[];
  nexusProjectIds: number[];
  turma_simulados_nexus_id: string | null;
  nexusAccessMode: NexusAccessMode;
  nexusUpsellProductId: string | null;
  nexusExcludeFromFreePass: boolean;
  nexusVslPandaUrl: string | null;
  mentoriaTabEnabled: boolean;
  mentoriaTabName: string;
}

export interface NexusSsoRequestPayload {
  uid: string;
  nome: string;
  email: string;
  projetos_liberados: number[];
}

export interface NexusSsoResponse {
  ok: boolean;
  url?: string;
  error?: string;
}

export type NexusQuestaoResultado = 'acerto' | 'erro' | 'branco';

export interface NexusQuestaoImport {
  num_questao: number;
  disciplina: string;
  topico: string;
  resultado: NexusQuestaoResultado;
}

export interface NexusImportSimuladoPayload {
  projeto_id: number;
  simulado_id_externo: string;
  titulo: string;
  tem_penalidade_branco: boolean;
  usuario_id: string;
  questoes: NexusQuestaoImport[];
}

export const normalizeNexusProjectIds = (rawIds: unknown): number[] => {
  const candidates: unknown[] = Array.isArray(rawIds)
    ? rawIds
    : rawIds !== null && rawIds !== undefined && rawIds !== ''
    ? [rawIds]
    : [];

  const valid = candidates
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
  return Array.from(new Set(valid)).sort((a, b) => a - b);
};

/**
 * Extrai todos os IDs de projetos Nexus de um recurso, unificando:
 * - `nexus_projetos_ids` (array principal)
 * - `nexusProjectIds` (alias camelCase)
 * - `nexus_projeto_id` / `nexusProjectId` (retrocompatibilidade singular)
 */
export const extractResourceNexusProjectIds = (
  resource: Partial<NexusResourceConfig> | Record<string, unknown> | null | undefined
): number[] => {
  if (!resource || typeof resource !== 'object') return [];
  const rec = resource as Record<string, unknown>;
  const merged = [
    ...normalizeNexusProjectIds(rec.nexus_projetos_ids),
    ...normalizeNexusProjectIds(rec.nexusProjectIds),
    ...normalizeNexusProjectIds(rec.nexus_projeto_id),
    ...normalizeNexusProjectIds(rec.nexusProjectId),
  ];
  return Array.from(new Set(merged)).sort((a, b) => a - b);
};

/**
 * Retrocompatibilidade (Regra R08):
 * Recursos antigos que tenham o Nexus ativo sem o campo `nexusAccessMode`
 * são automaticamente tratados como `"included"`.
 */
export const getNexusAccessMode = (
  resource: Pick<NexusResourceConfig, 'nexusAccessMode'> | null | undefined
): NexusAccessMode => {
  return resource?.nexusAccessMode === 'upsell' ? 'upsell' : 'included';
};

export const normalizeNexusResourceFields = (
  resource: NexusResourceConfig | null | undefined
): NormalizedNexusResourceFields => {
  const enabled = Boolean(resource?.acesso_nexus);
  const mode: NexusAccessMode = enabled ? getNexusAccessMode(resource) : 'included';
  const isUpsell = enabled && mode === 'upsell';
  const projectIds = enabled ? extractResourceNexusProjectIds(resource) : [];
  const trimmedVsl =
    typeof resource?.nexusVslPandaUrl === 'string' ? resource.nexusVslPandaUrl.trim() : '';
  const trimmedMentoriaName =
    typeof resource?.mentoriaTabName === 'string' && resource.mentoriaTabName.trim()
      ? resource.mentoriaTabName.trim().slice(0, 40)
      : DEFAULT_NEXUS_MENTORIA_TAB_NAME;

  return {
    acesso_nexus: enabled,
    nexus_projetos_ids: projectIds,
    nexusProjectIds: projectIds,
    turma_simulados_nexus_id:
      enabled && resource?.turma_simulados_nexus_id ? resource.turma_simulados_nexus_id : null,
    nexusAccessMode: mode,
    nexusUpsellProductId:
      isUpsell && resource?.nexusUpsellProductId ? resource.nexusUpsellProductId : null,
    nexusExcludeFromFreePass: isUpsell ? Boolean(resource?.nexusExcludeFromFreePass) : false,
    nexusVslPandaUrl: isUpsell && trimmedVsl ? trimmedVsl : null,
    mentoriaTabEnabled: enabled ? Boolean(resource?.mentoriaTabEnabled) : false,
    mentoriaTabName: trimmedMentoriaName,
  };
};

export const isNexusMentoriaTabVisible = (
  resource: Pick<NexusResourceConfig, 'acesso_nexus' | 'mentoriaTabEnabled'> | null | undefined
): boolean => {
  return Boolean(resource?.acesso_nexus && resource?.mentoriaTabEnabled);
};

export const getNexusMentoriaTabLabel = (
  resource: Pick<NexusResourceConfig, 'mentoriaTabName'> | null | undefined
): string => {
  const custom = typeof resource?.mentoriaTabName === 'string' ? resource.mentoriaTabName.trim() : '';
  return (custom || DEFAULT_NEXUS_MENTORIA_TAB_NAME).toUpperCase();
};

export const hasNexusIntegration = (
  resource: NexusResourceConfig | null | undefined
): boolean => {
  if (!resource || resource.acesso_nexus !== true) return false;
  return extractResourceNexusProjectIds(resource).length > 0;
};

/**
 * Solicita a URL autenticada (SSO HMAC-SHA256) ao endpoint serverless /api/nexus/sso.
 */
export const requestNexusSsoUrl = async (
  payload: NexusSsoRequestPayload
): Promise<string> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão expirada. Faça login novamente para acessar o Assistente NEXUS.');
  }

  const idToken = await user.getIdToken();

  const response = await fetch('/api/nexus/sso', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as NexusSsoResponse;

  if (!response.ok || !data.ok || !data.url) {
    throw new Error(data.error || 'Não foi possível gerar o acesso ao Assistente NEXUS.');
  }

  if (!/^https?:\/\//i.test(data.url)) {
    throw new Error('URL de redirecionamento do Assistente NEXUS inválida.');
  }

  return data.url;
};

/**
 * Envia o gabarito finalizado de um Simulado de Nivelamento para o Assistente NEXUS via /api/nexus/importar-simulado.
 */
export const importSimulatedToNexus = async (
  payload: NexusImportSimuladoPayload
): Promise<unknown> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Usuário não autenticado.');
  }

  const idToken = await user.getIdToken();

  const response = await fetch('/api/nexus/importar-simulado', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errMsg =
      (data as { error?: string; message?: string })?.error ||
      (data as { error?: string; message?: string })?.message ||
      'Falha ao sincronizar simulado com o Assistente NEXUS.';
    throw new Error(errMsg);
  }

  return data;
};

export {
  checkResourceAndNexusAccess,
  resolveResourceAndNexusAccess,
  getUserActiveCrossNexusProjectIds,
  parseAccessDateValue,
  type NexusResourceKind,
  type NexusCheckableResource,
  type NexusCheckableUser,
  type ResourceAndNexusAccessOptions,
  type ResourceAndNexusAccessResult,
} from './nexusAccessService';


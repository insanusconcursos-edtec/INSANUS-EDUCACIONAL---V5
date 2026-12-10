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

export interface NexusResourceConfig {
  acesso_nexus?: boolean;
  nexus_projetos_ids?: number[];
  turma_simulados_nexus_id?: string | null;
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
  if (!Array.isArray(rawIds)) return [];
  const valid = rawIds
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
  return Array.from(new Set(valid)).sort((a, b) => a - b);
};

export const hasNexusIntegration = (
  resource: NexusResourceConfig | null | undefined
): boolean => {
  if (!resource || resource.acesso_nexus !== true) return false;
  return normalizeNexusProjectIds(resource.nexus_projetos_ids).length > 0;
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

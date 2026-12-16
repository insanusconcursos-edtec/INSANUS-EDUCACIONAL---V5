
import { InteractiveMapData } from './interactiveMap';

// Definição dos Status Possíveis
export type ContestStatus = 
  | 'SEM_PREVISAO' 
  | 'COMISSAO_FORMADA' 
  | 'AUTORIZADO' 
  | 'BANCA_CONTRATADA' 
  | 'EDITAL_PUBLICADO';

// Helper para labels legíveis
export const CONTEST_STATUS_LABELS: Record<ContestStatus, string> = {
  'SEM_PREVISAO': 'Sem Previsão',
  'COMISSAO_FORMADA': 'Comissão Formada',
  'AUTORIZADO': 'Concurso Autorizado',
  'BANCA_CONTRATADA': 'Banca Contratada',
  'EDITAL_PUBLICADO': 'Edital Publicado'
};

// Abas nativas que podem ser ocultadas no Curso Online
export type NativeCourseTabId = 'MODULES' | 'EDITAL' | 'LIVE' | 'ANNOUNCEMENTS';

// Abas da Turma Presencial que podem ser puxadas/compartilhadas no Curso Online
export type CoursePresentialSharedTabKey =
  | 'dailyGoals'
  | 'schedule'
  | 'planning'
  | 'teaching'
  | 'live'
  | 'simulados';

export interface CoursePresentialSharedTabConfig {
  enabled?: boolean;
  label?: string;
}

export interface CoursePresentialSharedTabsMap {
  dailyGoals?: CoursePresentialSharedTabConfig;
  schedule?: CoursePresentialSharedTabConfig;
  planning?: CoursePresentialSharedTabConfig;
  teaching?: CoursePresentialSharedTabConfig;
  live?: CoursePresentialSharedTabConfig;
  simulados?: CoursePresentialSharedTabConfig;
}

export interface OnlineCourse {
  id: string;
  title: string;
  description?: string; // Novo campo
  coverUrl: string;
  
  // Banner (Netflix Style)
  bannerUrlDesktop?: string;
  bannerUrlTablet?: string;
  bannerUrlMobile?: string;

  // Vídeo de Boas-Vindas
  welcomeButtonTitle?: string;
  welcomeVideoUrl?: string;

  categoryId: string;
  subcategoryId?: string;
  organization?: string;
  
  // --- NOVOS CAMPOS DE STATUS ---
  contestStatus?: ContestStatus; 
  examBoard?: string;            
  examDate?: string;             
  
  type?: 'REGULAR' | 'ISOLADO';
  teacherIds?: string[]; // IDs dos professores vinculados (para feedback)

  createdAt: string;
  updatedAt: string;
  active: boolean;
  maintenanceMode?: {
    enabled: boolean;
    message?: string;
    endDate?: string;
    whitelistedUsers?: string[];
  };

  // --- VISIBILIDADE DE ABAS NATIVAS ---
  hiddenTabs?: NativeCourseTabId[];

  // --- VINCULAÇÃO TURMA PRESENCIAL ---
  linkedPresentialId?: string;
  linkedPresentialTabName?: string;
  linkedPresentialModules?: string[] | 'all';
  linkedPresentialSharedTabs?: CoursePresentialSharedTabsMap;

  // --- SEGURANÇA E FREE PASS ---
  published?: boolean;
  draftWhitelist?: string[];
  excludeFromFreePass?: boolean;
  isBlocked?: boolean;
  unlockDate?: string | null;

  // --- INTEGRAÇÃO ASSISTENTE NEXUS ---
  acesso_nexus?: boolean;
  nexus_projetos_ids?: number[];
  nexusProjectIds?: number[];
  turma_simulados_nexus_id?: string | null;
  nexusAccessMode?: 'included' | 'upsell';
  nexusUpsellProductId?: string | null;
  nexusExcludeFromFreePass?: boolean;
  nexusVslPandaUrl?: string | null;
  mentoriaTabEnabled?: boolean;
  mentoriaTabName?: string;
}

// --- NOVO: Interface da Sessão / Linha Temática (Organizador de Linhas) ---
export interface CourseSection {
  id: string;
  courseId: string;
  title: string; // Ex: "Disciplinas Gerais", "TAF", "Mentoria", etc.
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

// --- NOVO: Interface do Grupo de Módulos (Bloco de Disciplinas - Estilo Netflix) ---
export interface CourseModuleGroup {
  id: string;
  courseId: string;
  sectionId?: string | null; // Vincula à Sessão/Linha Temática (opcional)
  title: string;
  coverUrl: string; // Proporção 474x1000 estilo Netflix
  order: number;
  isLocked?: boolean;
  releaseDate?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

// --- NOVO: Interface do Módulo ---
export interface CourseModule {
  id: string;
  courseId: string;
  sectionId?: string | null; // Vincula à Sessão/Linha Temática (opcional)
  groupId?: string | null; // Vincula ao Grupo/Bloco de Módulos (opcional)
  title: string;
  coverUrl: string; // Proporção 474x1000
  order: number;
  
  // Função Bloqueio
  isLocked: boolean;
  // CORREÇÃO: Adicionado '| null' para permitir limpar a data no Firestore
  releaseDate?: string | null; 
}

// --- NOVO: Interface do Grupo (Agrupador de Pastas e Aulas) ---
export interface CourseGroup {
  id: string;
  moduleId: string; // Vincula ao módulo pai
  title: string;
  order: number;
}

// --- NOVO: Interface da Pasta (Submódulo) ---
export interface CourseSubModule {
  id: string;
  moduleId: string; // Vincula ao módulo pai
  groupId?: string | null; // Opcional para retrocompatibilidade
  title: string;
  order: number;
  publishDate?: string | null; // Adicionado para Drip Content
  scheduledDate?: string | null; // Novo: Data de gravação/agendamento
  status?: 'published' | 'recording' | 'scheduled' | null; // Novo: Status do módulo
  parentId?: string | null; // Adicionado para suportar subpastas aninhadas
  isRecording?: boolean; // NOVO: Flag para "Em Gravação" manual
  pandaFolderId?: string | null; // Vínculo opcional com pasta/subpasta do Panda Vídeo
  pandaFolderName?: string | null;
  pandaFolderPath?: string | null;
}

// --- NOVO: Interface da Aula ---
export interface CourseLesson {
  id: string;
  moduleId: string;
  subModuleId?: string | null;
  groupId?: string | null; // Opcional para retrocompatibilidade
  title: string;
  coverUrl?: string;
  order: number;
  
  // --- NOVO CAMPO: Tipo de Aula ---
  type: 'video' | 'pdf' | 'system_json'; // Identificador visual

  // Contadores (já existentes)
  videoCount?: number;
  pdfCount?: number;

  // --- NOVO: Status de Produção ---
  isProduction?: boolean; 
}

// --- NOVO: Estrutura Recursiva para Modal de Vinculação ---
export interface CourseStructureFolder extends CourseSubModule {
  lessons: CourseLesson[];
  subfolders?: CourseStructureFolder[];
}

export interface CourseStructureModule extends CourseModule {
  folders: CourseStructureFolder[];
  looseLessons: CourseLesson[];
}

export interface CourseFormData {
  title: string;
  description?: string;
  coverUrl: string;
  
  // Banner (Netflix Style)
  bannerUrlDesktop?: string;
  bannerUrlTablet?: string;
  bannerUrlMobile?: string;

  // Vídeo de Boas-Vindas
  welcomeButtonTitle?: string;
  welcomeVideoUrl?: string;

  categoryId: string;
  subcategoryId: string;
  organization: string;
  
  // Novos campos no form
  contestStatus?: ContestStatus;
  examBoard?: string;
  examDate?: string;
  type?: 'REGULAR' | 'ISOLADO';
  teacherIds?: string[];

  // Visibilidade de Abas Nativas
  hiddenTabs?: NativeCourseTabId[];

  // Vincular Turma Presencial
  linkedPresentialId?: string;
  linkedPresentialTabName?: string;
  linkedPresentialModules?: string[] | 'all';
  linkedPresentialSharedTabs?: CoursePresentialSharedTabsMap;

  // Segurança e Free Pass
  published?: boolean;
  draftWhitelist?: string[];
  excludeFromFreePass?: boolean;
  isBlocked?: boolean;
  unlockDate?: string | null;

  // Integração Assistente NEXUS
  acesso_nexus?: boolean;
  nexus_projetos_ids?: number[];
  nexusProjectIds?: number[];
  turma_simulados_nexus_id?: string | null;
  nexusAccessMode?: 'included' | 'upsell';
  nexusUpsellProductId?: string | null;
  nexusExcludeFromFreePass?: boolean;
  nexusVslPandaUrl?: string | null;
  mentoriaTabEnabled?: boolean;
  mentoriaTabName?: string;
}

// --- NOVO: Tipos de Conteúdo ---
export type ContentType = 'video' | 'pdf' | 'link' | 'text' | 'embed' | 'interactive_map';

export interface CourseInteractiveMapSummary {
  disciplina: string;
  assunto: string;
  nodeCount: number;
  matrixCount: number;
  questionCount: number;
  flashcardCount: number;
}

export interface CourseContent {
  id: string;
  lessonId: string;
  title: string;
  type: ContentType;
  order: number;
  
  // Campos específicos por tipo
  videoUrl?: string;
  videoPlatform?: 'panda' | 'youtube';
  useAlternativePlayer?: boolean; // Para YouTube
  pandaVideoId?: string | null; // ID original no Panda Vídeo (anti-duplicidade em lote)
  
  fileUrl?: string; // Para PDF
  pdfClassification?: 'TEORIA' | 'QUESTÕES' | 'TEORIA_QUESTÕES';
  isLinkedToPreviousTheory?: boolean;
  linkedTheoryId?: string | null;
  
  linkUrl?: string; // Para Links
  
  textContent?: string; // Para Texto (HTML)
  
  embedCode?: string; // Para Códigos (Google Forms, etc)

  // Gabarito Comentado (Para PDF do tipo QUESTÕES)
  commentedAnswerKeyUrl?: string | null;
  commentedAnswerKeyName?: string | null;

  // Mapa / Revisão Interativo
  interactiveMapData?: InteractiveMapData | string | null;
  interactiveMapJson?: string | null;
  interactiveMapUrl?: string | null;
  interactiveMapFileName?: string | null;
  interactiveMapSummary?: CourseInteractiveMapSummary | null;
}

// --- NOVO: Interface de Matrícula (Enrollment) ---
export interface CourseEnrollment {
  id: string;
  courseId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPhone?: string;
  userCpf?: string;
  userAvatar?: string;
  
  enrollmentType: 'REGULAR' | 'MIGRACAO' | 'BOLSISTA';
  
  releasedAt: string;
  expiresAt: string;
  active: boolean;
}

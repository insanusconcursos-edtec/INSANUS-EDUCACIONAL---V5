import { AutentiqueFolderXRay } from './autentique';
import { SubjectGroup } from './curriculum';

export type ClassType = 'PRE_EDITAL' | 'POS_EDITAL';
export type ClassModality = 'REGULAR' | 'INTENSIVO';
export type ClassShift = 'MORNING' | 'AFTERNOON' | 'NIGHT';
export type ClassStatus = 'SALES_OPEN' | 'SALES_CLOSED' | 'SOLD_OUT' | 'FINISHED';
export type ConcursoStatus = 'SEM_PREVISAO' | 'COMISSAO_FORMADA' | 'AUTORIZADO' | 'BANCA_CONTRATADA' | 'EDITAL_ABERTO' | 'CONCURSO_SUSPENSO';

export interface WeekendShiftConfig {
  shift: ClassShift;
  startTime: string;
}

export interface WeekendDayConfig {
  dayOfWeek: number;
  shifts: WeekendShiftConfig[];
}

export interface Class {
  id: string;
  name: string;
  coverImage: string;
  bannerUrlDesktop?: string;
  bannerUrlTablet?: string;
  bannerUrlMobile?: string;
  type: ClassType;
  modality: ClassModality;
  hasRecordings: boolean;
  totalMeetings: number;
  meetingDuration: number; // em horas
  classesPerMeeting: number;
  hasBreak: boolean;
  breakDuration: number; // em minutos
  shift: ClassShift;
  startTime: string;
  daysOfWeek: number[];
  allowWeekend: boolean;
  regularWeekendConfigs?: WeekendDayConfig[];
  weekendConfigs?: WeekendDayConfig[];
  startDate: string;
  endDate?: string;
  hardDeadline?: string;
  softDeadlineMargin?: number;
  holidaysOff: boolean;
  classroomId: string;
  category: string;
  subcategory?: string;
  organization?: string;
  status: ClassStatus;
  concursoStatus?: ConcursoStatus;
  linkedSimulatedId?: string | null;
  bancaName?: string;
  examDate?: string;
  examShift?: 'MANHÃ' | 'TARDE' | 'NOITE';
  createdAt?: string;
  updatedAt?: string;
  remunerationConfig?: {
    mode: 'DYNAMIC' | 'FIXED';
    fixedHourlyRate?: number;
    recordingCommission: number;
    substitutionCommission: number;
    weekendCommission: number;
  };
  masterClassId?: string;
  isMasterClass?: boolean;
  isWeekendOnly?: boolean;
  linkedCourseId?: string | null;
  linkedCourseTabLabel?: string;
  linkedCourseSharedTabs?: {
    modules?: { enabled: boolean; label: string };
    edital?: { enabled: boolean; label: string };
    live?: { enabled: boolean; label: string };
  };
  isGuidedStudyEnabled?: boolean;
  published?: boolean;
  draftWhitelist?: string[];
  excludeFromFreePass?: boolean;
  isBlocked?: boolean;
  unlockDate?: string | null;
  // Automação de Contratos (Autentique)
  autentiqueEnabled?: boolean;
  autentiqueFolderId?: string | null;
  autentiqueFolderName?: string | null;
  autentiqueAccessDays?: number;
  autentiqueLastSyncedAt?: string | null;
  autentiqueIgnoreEmails?: string[];
  autentiqueLastXRay?: AutentiqueFolderXRay | null;
  // Organização de Disciplinas em Grupos (Ex.: Conhecimentos Básicos, Específicos)
  subjectGroups?: SubjectGroup[];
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



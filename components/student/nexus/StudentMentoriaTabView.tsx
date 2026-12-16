import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, Lock, Sparkles, X } from 'lucide-react';
import {
  CourseModule,
  CourseModuleGroup,
  CourseSection,
  OnlineCourse,
} from '../../../types/course';
import {
  getMentoriaStorageId,
  MentoriaResourceType,
  mentoriaNexusService,
} from '../../../services/mentoriaNexusService';
import {
  DEFAULT_NEXUS_MENTORIA_TAB_NAME,
  NexusAccessMode,
} from '../../../services/nexusService';
import { StudentCourseModulesCatalog } from '../courses/StudentCourseModulesCatalog';
import { CoursePlayer } from '../courses/player/CoursePlayer';

interface StudentMentoriaTabViewProps {
  resourceType: MentoriaResourceType;
  resourceId: string;
  /** Usado em Turmas Presenciais filhas para herdar Mentoria da turma matriz se não houver própria */
  fallbackResourceId?: string | null;
  resourceTitle: string;
  resourceCoverUrl?: string;
  tabName?: string;
  acessoNexusAtivo: boolean;
  nexusAccessMode: NexusAccessMode;
  nexusUpsellProductId?: string | null;
  onOpenUpsellModal?: () => void;
}

export const StudentMentoriaTabView: React.FC<StudentMentoriaTabViewProps> = ({
  resourceType,
  resourceId,
  fallbackResourceId,
  resourceTitle,
  resourceCoverUrl = '',
  tabName,
  acessoNexusAtivo,
  nexusAccessMode,
  nexusUpsellProductId,
  onOpenUpsellModal,
}) => {
  const displayTabName = (tabName || DEFAULT_NEXUS_MENTORIA_TAB_NAME).trim().toUpperCase();
  const hasUpsellOffer =
    nexusAccessMode === 'upsell' && Boolean(nexusUpsellProductId) && Boolean(onOpenUpsellModal);

  const [loading, setLoading] = useState(true);
  const [activeStorageId, setActiveStorageId] = useState<string>(() =>
    getMentoriaStorageId(resourceType, resourceId)
  );
  const [sections, setSections] = useState<CourseSection[]>([]);
  const [moduleGroups, setModuleGroups] = useState<CourseModuleGroup[]>([]);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [selectedModule, setSelectedModule] = useState<CourseModule | null>(null);
  const [showExclusiveNoticeModal, setShowExclusiveNoticeModal] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setSelectedGroupId(null);
      setSelectedModule(null);

      try {
        let data = await mentoriaNexusService.getMentoriaData(resourceType, resourceId);

        const isEmpty =
          data.sections.length === 0 &&
          data.moduleGroups.length === 0 &&
          data.modules.length === 0;

        if (isEmpty && fallbackResourceId && fallbackResourceId !== resourceId) {
          const fallbackData = await mentoriaNexusService.getMentoriaData(
            resourceType,
            fallbackResourceId
          );
          const fallbackHasContent =
            fallbackData.sections.length > 0 ||
            fallbackData.moduleGroups.length > 0 ||
            fallbackData.modules.length > 0;
          if (fallbackHasContent) {
            data = fallbackData;
          }
        }

        if (!mounted) return;
        setActiveStorageId(data.storageId);
        setSections(data.sections);
        setModuleGroups(data.moduleGroups);
        setModules(data.modules);
      } catch (error) {
        console.error('Erro ao carregar aba Mentoria Nexus:', error);
      } finally {
        if (mounted) setLoading(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [resourceType, resourceId, fallbackResourceId]);

  // Objeto OnlineCourse isolado com id = activeStorageId para o CoursePlayer
  // salvar o progresso de conclusão da Mentoria separadamente da barra regular do curso.
  const isolatedPlayerCourse = useMemo<OnlineCourse>(
    () => ({
      id: activeStorageId,
      title: `${resourceTitle} — ${displayTabName}`,
      coverUrl: resourceCoverUrl,
      categoryId: '',
      createdAt: '',
      updatedAt: '',
      active: true,
    }),
    [activeStorageId, resourceTitle, displayTabName, resourceCoverUrl]
  );

  const handleLockedInteraction = () => {
    if (hasUpsellOffer && onOpenUpsellModal) {
      onOpenUpsellModal();
      return;
    }
    setShowExclusiveNoticeModal(true);
  };

  if (selectedModule && acessoNexusAtivo) {
    return (
      <div className="fixed inset-0 z-50 bg-[#050507] overflow-hidden">
        <CoursePlayer
          course={isolatedPlayerCourse}
          module={selectedModule}
          onBack={() => setSelectedModule(null)}
        />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#A1A1AA]">
        <Loader2 size={24} className="animate-spin text-emerald-400" />
        <span className="text-xs uppercase tracking-wider font-semibold">
          Carregando {displayTabName}...
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Banner compacto Zheus quando o aluno ainda não possui acesso ativo ao Nexus */}
      {!acessoNexusAtivo && (
        <div className="rounded-2xl bg-[#12141A] border border-white/[0.10] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0C0D10] border border-white/[0.10] flex items-center justify-center shrink-0 text-zinc-200 mt-0.5">
              <Lock size={17} />
            </div>
            <div className="space-y-1 min-w-0">
              <span className="z-kicker inline-flex items-center gap-1.5 !text-[#A1A1AA]">
                <Sparkles size={11} className="text-emerald-400" />
                <span>ECOSSISTEMA ASSISTENTE NEXUS</span>
              </span>
              <h3 className="text-sm md:text-base font-bold text-[#F4F4F5] tracking-[-0.01em]">
                {displayTabName} exclusiva para alunos com Assistente Nexus ativo
              </h3>
              <p className="text-xs text-[#A1A1AA] leading-relaxed max-w-2xl">
                {hasUpsellOffer
                  ? 'Explore abaixo todos os módulos e blocos desta mentoria. Desbloqueie o Assistente Nexus para liberar o acesso completo imediatamente.'
                  : 'Este conteúdo faz parte do ecossistema do Assistente Nexus e está disponível exclusivamente para alunos com acesso ativo.'}
              </p>
            </div>
          </div>

          {hasUpsellOffer && (
            <button
              type="button"
              onClick={handleLockedInteraction}
              className="z-btn-primary !min-h-[42px] !px-5 text-xs uppercase tracking-wider shrink-0"
            >
              <span>Desbloquear Assistente Nexus</span>
              <ArrowRight size={14} />
            </button>
          )}
        </div>
      )}

      {/* Catálogo hierárquico (100% liberado se acessoNexusAtivo, ou vitrine bloqueada clicável se não) */}
      <StudentCourseModulesCatalog
        modules={modules}
        moduleGroups={moduleGroups}
        sections={sections}
        selectedGroupId={acessoNexusAtivo ? selectedGroupId : null}
        onSelectGroup={(groupId) => {
          if (!acessoNexusAtivo) {
            handleLockedInteraction();
            return;
          }
          setSelectedGroupId(groupId);
        }}
        onSelectModule={(mod) => {
          if (!acessoNexusAtivo) {
            handleLockedInteraction();
            return;
          }
          setSelectedModule(mod);
        }}
        isMaintenance={!acessoNexusAtivo}
        lockedClickable={!acessoNexusAtivo}
        lockedLabel="Exclusivo Nexus"
        onLockedItemClick={handleLockedInteraction}
        emptyMessage={`Nenhum módulo cadastrado em ${displayTabName} até o momento.`}
      />

      {/* Aviso elegante Zheus quando NÃO há oferta upsell vinculada */}
      {showExclusiveNoticeModal && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-[#050507]/80 backdrop-blur-md p-4 animate-in fade-in duration-150"
          onClick={() => setShowExclusiveNoticeModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[#12141A] border border-white/[0.12] p-6 space-y-5 shadow-[0_24px_80px_-20px_rgba(0,0,0,0.95)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="w-11 h-11 rounded-xl bg-[#0C0D10] border border-white/[0.10] flex items-center justify-center text-zinc-200">
                <Lock size={18} />
              </div>
              <button
                type="button"
                onClick={() => setShowExclusiveNoticeModal(false)}
                aria-label="Fechar aviso"
                className="w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-2">
              <span className="z-kicker !text-emerald-400">CONTEÚDO EXCLUSIVO NEXUS</span>
              <h4 className="text-lg font-bold text-[#F4F4F5] tracking-[-0.02em]">
                Acesso reservado ao Assistente Nexus
              </h4>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                A aba <strong className="text-[#F4F4F5]">{displayTabName}</strong> faz parte do
                ecossistema Assistente Nexus e está disponível apenas para alunos com acesso ativo.
                Fale com o suporte ou com a coordenação para verificar a liberação na sua conta.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowExclusiveNoticeModal(false)}
                className="z-btn-secondary !min-h-[40px] !px-5 text-xs uppercase tracking-wider"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

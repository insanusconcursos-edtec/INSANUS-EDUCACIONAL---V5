import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit2,
  FolderPlus,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { motion } from 'motion/react';
import toast from 'react-hot-toast';
import {
  CourseModule,
  CourseModuleGroup,
  CourseSection,
} from '../../../types/course';
import { courseService } from '../../../services/courseService';
import {
  getMentoriaStorageId,
  MentoriaResourceType,
} from '../../../services/mentoriaNexusService';
import { DEFAULT_NEXUS_MENTORIA_TAB_NAME } from '../../../services/nexusService';
import { CourseModuleCard } from '../courses/modules/CourseModuleCard';
import { CourseModuleModal } from '../courses/modules/CourseModuleModal';
import { CourseModuleGroupCard } from '../courses/modules/CourseModuleGroupCard';
import { CourseModuleGroupModal } from '../courses/modules/CourseModuleGroupModal';
import { CourseSectionModal } from '../courses/modules/CourseSectionModal';
import { ModuleContentManager } from '../courses/modules/ModuleContentManager';
import { ConfirmationModal } from '../ui/ConfirmationModal';
import { MigrateModuleModal } from '../courses/modals/MigrateModuleModal';
import { CopyModuleModal } from '../courses/modals/CopyModuleModal';
import { ImportMentoriaModal } from './ImportMentoriaModal';

interface AdminMentoriaContentManagerProps {
  resourceType: MentoriaResourceType;
  resourceId: string;
  resourceTitle: string;
  tabName?: string;
}

export const AdminMentoriaContentManager: React.FC<AdminMentoriaContentManagerProps> = ({
  resourceType,
  resourceId,
  resourceTitle,
  tabName,
}) => {
  const storageId = getMentoriaStorageId(resourceType, resourceId);
  const displayTabName = (tabName || DEFAULT_NEXUS_MENTORIA_TAB_NAME).trim().toUpperCase();

  const [sections, setSections] = useState<CourseSection[]>([]);
  const [modules, setModules] = useState<CourseModule[]>([]);
  const [moduleGroups, setModuleGroups] = useState<CourseModuleGroup[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [targetSectionIdForNewItem, setTargetSectionIdForNewItem] = useState<string | null>(null);

  // Modais de Sessão
  const [isSectionModalOpen, setIsSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<CourseSection | null>(null);
  const [sectionToDelete, setSectionToDelete] = useState<CourseSection | null>(null);

  // Modais de Módulo
  const [isModuleModalOpen, setIsModuleModalOpen] = useState(false);
  const [editingModule, setEditingModule] = useState<CourseModule | null>(null);
  const [moduleToDelete, setModuleToDelete] = useState<CourseModule | null>(null);
  const [moduleToMigrate, setModuleToMigrate] = useState<CourseModule | null>(null);
  const [moduleToCopy, setModuleToCopy] = useState<CourseModule | null>(null);
  const [managingModule, setManagingModule] = useState<CourseModule | null>(null);

  // Modais de Bloco
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<CourseModuleGroup | null>(null);
  const [groupToDelete, setGroupToDelete] = useState<CourseModuleGroup | null>(null);

  // Modal de Importação entre Recursos
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  const loadData = useCallback(
    async (showSpinner = true) => {
      if (showSpinner) setLoading(true);
      try {
        const [modulesData, groupsData, sectionsData] = await Promise.all([
          courseService.getModules(storageId),
          courseService.getModuleGroups(storageId),
          courseService.getCourseSections(storageId),
        ]);
        setModules(modulesData);
        setModuleGroups(groupsData);
        setSections(sectionsData);
      } catch (error) {
        console.error('Erro ao carregar estrutura de Mentoria:', error);
        toast.error('Erro ao carregar a estrutura de Mentoria.');
      } finally {
        if (showSpinner) setLoading(false);
      }
    },
    [storageId]
  );

  useEffect(() => {
    setSelectedGroupId(null);
    setManagingModule(null);
    loadData();
  }, [loadData]);

  const toggleSection = (sectionId: string) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId],
    }));
  };

  // CRUD Sessões
  const handleSaveSection = async (data: Partial<CourseSection>) => {
    if (editingSection) {
      await courseService.updateCourseSection(editingSection.id, data);
    } else {
      await courseService.createCourseSection({
        ...data,
        courseId: storageId,
        order: 999,
      } as Omit<CourseSection, 'id'>);
    }
    await loadData();
    setEditingSection(null);
  };

  const handleDeleteSection = async () => {
    if (!sectionToDelete) return;
    await courseService.deleteCourseSection(sectionToDelete.id);
    await loadData();
    setSectionToDelete(null);
  };

  const handleReorderSections = async (index: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= sections.length) return;

    const newSections = [...sections];
    [newSections[index], newSections[targetIndex]] = [
      newSections[targetIndex],
      newSections[index],
    ];
    setSections(newSections);
    await courseService.reorderCourseSections(newSections);
  };

  // CRUD Módulos
  const handleSaveModule = async (data: Partial<CourseModule>) => {
    if (editingModule) {
      await courseService.updateModule(editingModule.id, data);
    } else {
      await courseService.createModule({
        ...data,
        courseId: storageId,
        sectionId:
          data.sectionId !== undefined ? data.sectionId : targetSectionIdForNewItem || null,
        groupId: data.groupId !== undefined ? data.groupId : selectedGroupId || null,
        order: 999,
      } as Omit<CourseModule, 'id'>);
    }
    await loadData();
    setEditingModule(null);
    setTargetSectionIdForNewItem(null);
  };

  const handleDeleteModule = async () => {
    if (!moduleToDelete) return;
    await courseService.deleteModule(moduleToDelete.id);
    await loadData();
    setModuleToDelete(null);
  };

  // CRUD Blocos
  const handleSaveGroup = async (data: Partial<CourseModuleGroup>) => {
    if (editingGroup) {
      await courseService.updateModuleGroup(editingGroup.id, data);
    } else {
      await courseService.createModuleGroup({
        ...data,
        courseId: storageId,
        sectionId:
          data.sectionId !== undefined ? data.sectionId : targetSectionIdForNewItem || null,
        order: 999,
      } as Omit<CourseModuleGroup, 'id'>);
    }
    await loadData();
    setEditingGroup(null);
    setTargetSectionIdForNewItem(null);
  };

  const handleDeleteGroup = async () => {
    if (!groupToDelete) return;
    await courseService.deleteModuleGroup(groupToDelete.id);
    if (selectedGroupId === groupToDelete.id) {
      setSelectedGroupId(null);
    }
    await loadData();
    setGroupToDelete(null);
  };

  // Reordenação Unificada
  const handleMoveUnified = async (
    rowItems: Array<{ id: string; isGroup: boolean; order: number }>,
    index: number,
    direction: 'left' | 'right'
  ) => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= rowItems.length) return;

    const newItems = [...rowItems];
    [newItems[index], newItems[targetIndex]] = [newItems[targetIndex], newItems[index]];

    const itemsToUpdate = newItems.map((item, idx) => ({
      id: item.id,
      isGroup: item.isGroup,
      order: idx + 1,
    }));

    setModuleGroups((prev) =>
      prev.map((g) => {
        const match = itemsToUpdate.find((i) => i.isGroup && i.id === g.id);
        return match ? { ...g, order: match.order } : g;
      })
    );

    setModules((prev) =>
      prev.map((m) => {
        const match = itemsToUpdate.find((i) => !i.isGroup && i.id === m.id);
        return match ? { ...m, order: match.order } : m;
      })
    );

    try {
      await courseService.reorderUnifiedItems(itemsToUpdate);
    } catch (error) {
      console.error('Erro ao salvar ordem na Mentoria:', error);
      await loadData(false);
    }
  };

  const handleReorderGroupModules = async (
    groupModulesList: CourseModule[],
    index: number,
    direction: 'left' | 'right'
  ) => {
    const targetIndex = direction === 'left' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= groupModulesList.length) return;

    const itemA = groupModulesList[index];
    const itemB = groupModulesList[targetIndex];

    const newModules = [...modules];
    const fullIndexA = newModules.findIndex((m) => m.id === itemA.id);
    const fullIndexB = newModules.findIndex((m) => m.id === itemB.id);

    if (fullIndexA !== -1 && fullIndexB !== -1) {
      const tempOrder = newModules[fullIndexA].order ?? fullIndexA + 1;
      newModules[fullIndexA] = {
        ...newModules[fullIndexA],
        order: newModules[fullIndexB].order ?? fullIndexB + 1,
      };
      newModules[fullIndexB] = { ...newModules[fullIndexB], order: tempOrder };

      [newModules[fullIndexA], newModules[fullIndexB]] = [
        newModules[fullIndexB],
        newModules[fullIndexA],
      ];
      setModules(newModules);
      try {
        await courseService.reorderModules(newModules);
      } catch (error) {
        console.error('Erro ao persistir ordem dos módulos de Mentoria:', error);
        await loadData(false);
      }
    }
  };

  const handleMigrateModule = async (targetModuleId: string) => {
    if (!moduleToMigrate) return;
    try {
      await courseService.migrateModuleToGroup(moduleToMigrate.id, targetModuleId);
      await loadData();
      setModuleToMigrate(null);
      toast.success('Módulo migrado com sucesso.');
    } catch (error) {
      console.error('Erro ao migrar módulo de Mentoria:', error);
      toast.error('Erro ao migrar módulo.');
    }
  };

  const handleCopyModule = async (targetCourseId: string) => {
    if (!moduleToCopy) return;
    await courseService.copyModule(moduleToCopy.id, targetCourseId);
    setModuleToCopy(null);
  };

  if (managingModule) {
    return (
      <ModuleContentManager
        module={managingModule}
        onBack={() => setManagingModule(null)}
      />
    );
  }

  const rootModules = modules.filter((m) => !m.groupId);
  const hasExistingContent =
    sections.length > 0 || moduleGroups.length > 0 || modules.length > 0;

  const renderUnifiedRow = (sectionIdFilter: string | null) => {
    const rowGroups = moduleGroups.filter((g) => (g.sectionId || null) === sectionIdFilter);
    const rowModules = rootModules.filter((m) => (m.sectionId || null) === sectionIdFilter);

    const rowItems = [
      ...rowGroups.map((g) => ({
        type: 'group' as const,
        id: g.id,
        order: g.order ?? 999,
        group: g,
        moduleCount: modules.filter((m) => m.groupId === g.id).length,
      })),
      ...rowModules.map((m) => ({
        type: 'module' as const,
        id: m.id,
        order: m.order ?? 999,
        module: m,
      })),
    ].sort((a, b) => a.order - b.order);

    if (rowItems.length === 0) {
      return (
        <div className="p-8 text-center border border-dashed border-white/[0.08] rounded-xl bg-[#050507]/40">
          <p className="text-[#A1A1AA] text-xs font-semibold">
            Nenhum bloco ou módulo nesta sessão ainda.
          </p>
          <p className="text-[#71717A] text-[11px] mt-1">
            Use os botões de ação da sessão acima para adicionar blocos ou módulos.
          </p>
        </div>
      );
    }

    return (
      <div className="flex gap-6 overflow-x-auto pb-4 z-scrollbar px-1">
        {rowItems.map((item, index) => (
          <motion.div
            key={item.id}
            layout
            transition={{ type: 'spring', stiffness: 450, damping: 30, mass: 0.8 }}
            className="flex-none"
          >
            {item.type === 'group' ? (
              <CourseModuleGroupCard
                group={item.group}
                moduleCount={item.moduleCount}
                onOpen={(g) => setSelectedGroupId(g.id)}
                onEdit={(g) => {
                  setEditingGroup(g);
                  setIsGroupModalOpen(true);
                }}
                onDelete={(g) => setGroupToDelete(g)}
                onMoveLeft={() =>
                  handleMoveUnified(
                    rowItems.map((i) => ({
                      id: i.id,
                      isGroup: i.type === 'group',
                      order: i.order,
                    })),
                    index,
                    'left'
                  )
                }
                onMoveRight={() =>
                  handleMoveUnified(
                    rowItems.map((i) => ({
                      id: i.id,
                      isGroup: i.type === 'group',
                      order: i.order,
                    })),
                    index,
                    'right'
                  )
                }
                isFirst={index === 0}
                isLast={index === rowItems.length - 1}
              />
            ) : (
              <CourseModuleCard
                module={item.module}
                onEdit={(m) => {
                  setEditingModule(m);
                  setIsModuleModalOpen(true);
                }}
                onDelete={setModuleToDelete}
                onMigrate={setModuleToMigrate}
                onCopy={setModuleToCopy}
                onMoveLeft={() =>
                  handleMoveUnified(
                    rowItems.map((i) => ({
                      id: i.id,
                      isGroup: i.type === 'group',
                      order: i.order,
                    })),
                    index,
                    'left'
                  )
                }
                onMoveRight={() =>
                  handleMoveUnified(
                    rowItems.map((i) => ({
                      id: i.id,
                      isGroup: i.type === 'group',
                      order: i.order,
                    })),
                    index,
                    'right'
                  )
                }
                onManageContent={setManagingModule}
                isFirst={index === 0}
                isLast={index === rowItems.length - 1}
              />
            )}
          </motion.div>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Cabeçalho Zheus isolado da Mentoria Nexus */}
      {selectedGroupId ? (
        (() => {
          const activeGroup = moduleGroups.find((g) => g.id === selectedGroupId);
          const currentGroupModules = modules.filter((m) => m.groupId === selectedGroupId);
          return (
            <div className="z-surface p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-emerald-500/25">
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => setSelectedGroupId(null)}
                  className="z-btn-secondary !min-h-[36px] !px-3.5 text-xs uppercase tracking-wider"
                >
                  <ArrowLeft size={14} />
                  <span>Voltar aos Blocos</span>
                </button>
                <div className="border-l border-white/[0.08] pl-3.5">
                  <div className="flex items-center gap-2">
                    <span className="z-kicker !text-emerald-400 inline-flex items-center gap-1">
                      <Layers size={11} />
                      <span>Bloco de {displayTabName}</span>
                    </span>
                    <span className="z-num text-[10px] font-semibold px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[#A1A1AA]">
                      {currentGroupModules.length}{' '}
                      {currentGroupModules.length === 1 ? 'módulo' : 'módulos'}
                    </span>
                  </div>
                  <h3 className="text-[#F4F4F5] font-bold text-base uppercase mt-0.5">
                    {activeGroup?.title || 'Bloco Selecionado'}
                  </h3>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                {activeGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingGroup(activeGroup);
                      setIsGroupModalOpen(true);
                    }}
                    className="z-btn-secondary !min-h-[38px] !px-3.5 text-xs uppercase tracking-wider"
                  >
                    Editar Bloco
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingModule(null);
                    setIsModuleModalOpen(true);
                  }}
                  className="z-btn-primary !min-h-[38px] !px-4 text-xs uppercase tracking-wider"
                >
                  <Plus size={15} />
                  <span>Novo Módulo neste Bloco</span>
                </button>
              </div>
            </div>
          );
        })()
      ) : (
        <div className="z-surface p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="z-kicker !text-emerald-400 inline-flex items-center gap-1.5">
                <Sparkles size={11} />
                <span>ESTRUTURA ISOLADA — ABA {displayTabName}</span>
              </span>
              <span className="z-num text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[#A1A1AA]">
                {sections.length} sessões • {moduleGroups.length} blocos • {modules.length} módulos
              </span>
            </div>
            <p className="text-xs text-[#A1A1AA] max-w-2xl leading-relaxed">
              Gerencie sessões, blocos, módulos, pastas e aulas exclusivas da aba{' '}
              <strong className="text-[#F4F4F5]">{displayTabName}</strong>. Este conteúdo é
              armazenado separadamente, obedece à regra de liberação do Assistente Nexus e não
              interfere no progresso regular da turma.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="z-btn-secondary !min-h-[38px] !px-3.5 text-xs uppercase tracking-wider"
            >
              <Copy size={14} />
              <span>Importar Mentoria de outro Recurso</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingSection(null);
                setIsSectionModalOpen(true);
              }}
              className="z-btn-secondary !min-h-[38px] !px-3.5 text-xs uppercase tracking-wider"
            >
              <FolderPlus size={14} />
              <span>Nova Sessão</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingGroup(null);
                setTargetSectionIdForNewItem(null);
                setIsGroupModalOpen(true);
              }}
              className="z-btn-secondary !min-h-[38px] !px-3.5 text-xs uppercase tracking-wider"
            >
              <Layers size={14} />
              <span>Novo Bloco</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setEditingModule(null);
                setTargetSectionIdForNewItem(null);
                setIsModuleModalOpen(true);
              }}
              className="z-btn-primary !min-h-[38px] !px-4 text-xs uppercase tracking-wider"
            >
              <Plus size={15} />
              <span>Novo Módulo</span>
            </button>
          </div>
        </div>
      )}

      {/* Corpo */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-[#A1A1AA]">
          <Loader2 size={24} className="animate-spin text-emerald-400" />
          <span className="text-xs uppercase tracking-wider font-semibold">
            Carregando estrutura de {displayTabName}...
          </span>
        </div>
      ) : selectedGroupId ? (
        (() => {
          const groupModulesList = modules
            .filter((m) => m.groupId === selectedGroupId)
            .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

          if (groupModulesList.length === 0) {
            return (
              <div className="text-center py-16 border border-dashed border-white/[0.10] rounded-2xl bg-[#0C0D10]">
                <p className="text-[#F4F4F5] font-semibold text-sm">
                  Nenhum módulo cadastrado neste bloco de {displayTabName}.
                </p>
                <p className="text-[#71717A] text-xs mt-1">
                  Clique em &ldquo;Novo Módulo neste Bloco&rdquo; para adicionar o primeiro.
                </p>
              </div>
            );
          }

          return (
            <div className="flex gap-6 overflow-x-auto pb-4 z-scrollbar px-1">
              {groupModulesList.map((mod, index) => (
                <motion.div
                  key={mod.id}
                  layout
                  transition={{ type: 'spring', stiffness: 450, damping: 30, mass: 0.8 }}
                  className="flex-none"
                >
                  <CourseModuleCard
                    module={mod}
                    onEdit={(m) => {
                      setEditingModule(m);
                      setIsModuleModalOpen(true);
                    }}
                    onDelete={setModuleToDelete}
                    onMigrate={setModuleToMigrate}
                    onCopy={setModuleToCopy}
                    onMoveLeft={() => handleReorderGroupModules(groupModulesList, index, 'left')}
                    onMoveRight={() => handleReorderGroupModules(groupModulesList, index, 'right')}
                    onManageContent={setManagingModule}
                    isFirst={index === 0}
                    isLast={index === groupModulesList.length - 1}
                  />
                </motion.div>
              ))}
            </div>
          );
        })()
      ) : !hasExistingContent ? (
        <div className="text-center py-16 px-6 border border-dashed border-white/[0.10] rounded-2xl bg-[#0C0D10] space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#12141A] border border-white/[0.08] flex items-center justify-center mx-auto text-emerald-400">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="text-[#F4F4F5] font-semibold text-sm">
              Nenhum conteúdo cadastrado na aba {displayTabName} ainda.
            </p>
            <p className="text-[#A1A1AA] text-xs mt-1 max-w-md mx-auto">
              Crie sessões, blocos e módulos do zero ou importe a estrutura já montada em outro
              Curso Online, Plano ou Turma Presencial.
            </p>
          </div>
          <div className="pt-2 flex items-center justify-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIsImportModalOpen(true)}
              className="z-btn-secondary !min-h-[38px] !px-4 text-xs uppercase tracking-wider"
            >
              <Copy size={14} />
              <span>Importar Mentoria de outro Recurso</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingModule(null);
                setTargetSectionIdForNewItem(null);
                setIsModuleModalOpen(true);
              }}
              className="z-btn-primary !min-h-[38px] !px-4 text-xs uppercase tracking-wider"
            >
              <Plus size={15} />
              <span>Criar Primeiro Módulo</span>
            </button>
          </div>
        </div>
      ) : sections.length === 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <div className="flex items-center gap-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#F4F4F5] flex items-center gap-2">
                <Layers size={14} className="text-emerald-400" />
                <span>Blocos e Módulos — {displayTabName}</span>
              </h3>
              <span className="z-num text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[#A1A1AA]">
                {moduleGroups.length + rootModules.length} itens
              </span>
            </div>
          </div>
          {renderUnifiedRow(null)}
        </div>
      ) : (
        <div className="space-y-5">
          {sections.map((section, sIndex) => {
            const isCollapsed = !!collapsedSections[section.id];
            const secGroupsCount = moduleGroups.filter((g) => g.sectionId === section.id).length;
            const secModulesCount = rootModules.filter((m) => m.sectionId === section.id).length;
            const totalItems = secGroupsCount + secModulesCount;

            return (
              <motion.div
                key={section.id}
                layout
                className="z-surface p-4 sm:p-5 transition-colors"
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSection(section.id)}
                    className="flex items-center gap-3 text-left group cursor-pointer"
                  >
                    <div className="w-7 h-7 rounded-lg bg-[#050507] border border-white/[0.08] flex items-center justify-center text-[#A1A1AA] group-hover:text-[#F4F4F5] transition-colors">
                      {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                    </div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h4 className="text-sm font-bold uppercase tracking-tight text-[#F4F4F5]">
                        {section.title}
                      </h4>
                      <span className="z-num text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[#A1A1AA]">
                        {totalItems} {totalItems === 1 ? 'item' : 'itens'}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingGroup(null);
                        setTargetSectionIdForNewItem(section.id);
                        setIsGroupModalOpen(true);
                      }}
                      className="z-btn-secondary !min-h-[30px] !px-2.5 text-[10px] uppercase tracking-wider"
                    >
                      <Layers size={12} />
                      <span>+ Bloco</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingModule(null);
                        setTargetSectionIdForNewItem(section.id);
                        setIsModuleModalOpen(true);
                      }}
                      className="z-btn-secondary !min-h-[30px] !px-2.5 text-[10px] uppercase tracking-wider"
                    >
                      <Plus size={12} />
                      <span>+ Módulo</span>
                    </button>
                    <div className="w-px h-4 bg-white/[0.08] mx-1" />
                    <button
                      type="button"
                      disabled={sIndex === 0}
                      onClick={() => handleReorderSections(sIndex, 'up')}
                      title="Mover sessão para cima"
                      className="p-1.5 rounded-lg bg-[#050507] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={sIndex === sections.length - 1}
                      onClick={() => handleReorderSections(sIndex, 'down')}
                      title="Mover sessão para baixo"
                      className="p-1.5 rounded-lg bg-[#050507] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSection(section);
                        setIsSectionModalOpen(true);
                      }}
                      title="Editar sessão"
                      className="p-1.5 rounded-lg bg-[#050507] border border-white/[0.08] text-[#A1A1AA] hover:text-[#F4F4F5] cursor-pointer"
                    >
                      <Edit2 size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSectionToDelete(section)}
                      title="Excluir sessão"
                      className="p-1.5 rounded-lg bg-[#050507] border border-white/[0.08] text-[#A1A1AA] hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {!isCollapsed && (
                  <div className="mt-4 pt-4 border-t border-white/[0.08]">
                    {renderUnifiedRow(section.id)}
                  </div>
                )}
              </motion.div>
            );
          })}

          {(() => {
            const unassignedGroups = moduleGroups.filter((g) => !g.sectionId);
            const unassignedModules = rootModules.filter((m) => !m.sectionId);
            const totalUnassigned = unassignedGroups.length + unassignedModules.length;
            if (totalUnassigned === 0) return null;

            const isUnassignedCollapsed = !!collapsedSections['unassigned'];

            return (
              <div className="rounded-2xl border border-dashed border-white/[0.10] bg-[#0C0D10]/70 p-4 sm:p-5">
                <button
                  type="button"
                  onClick={() => toggleSection('unassigned')}
                  className="flex items-center gap-3 text-left cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-lg bg-[#12141A] border border-white/[0.08] flex items-center justify-center text-[#A1A1AA]">
                    {isUnassignedCollapsed ? (
                      <ChevronRight size={15} />
                    ) : (
                      <ChevronDown size={15} />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold uppercase text-[#A1A1AA]">
                      Itens Fora de Sessões Específicas ({totalUnassigned})
                    </h4>
                    <p className="text-[11px] text-[#71717A]">
                      Estes itens podem ser vinculados a uma sessão editando seus cadastros.
                    </p>
                  </div>
                </button>

                {!isUnassignedCollapsed && (
                  <div className="mt-4 pt-4 border-t border-white/[0.08]">
                    {renderUnifiedRow(null)}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Modais */}
      <CourseSectionModal
        isOpen={isSectionModalOpen}
        onClose={() => setIsSectionModalOpen(false)}
        onSave={handleSaveSection}
        initialData={editingSection}
      />

      <ConfirmationModal
        isOpen={!!sectionToDelete}
        title="Excluir Sessão de Mentoria?"
        message={`Deseja excluir a sessão "${sectionToDelete?.title}"? Os blocos e módulos contidos nela não serão apagados.`}
        onConfirm={handleDeleteSection}
        onCancel={() => setSectionToDelete(null)}
        isDanger
      />

      <CourseModuleModal
        isOpen={isModuleModalOpen}
        onClose={() => setIsModuleModalOpen(false)}
        onSave={handleSaveModule}
        initialData={editingModule}
        moduleGroups={moduleGroups}
        defaultGroupId={selectedGroupId}
        sections={sections}
        defaultSectionId={targetSectionIdForNewItem}
      />

      <ConfirmationModal
        isOpen={!!moduleToDelete}
        title="Excluir Módulo de Mentoria?"
        message={`Deseja excluir "${moduleToDelete?.title}"? Todo o conteúdo interno deste módulo será removido.`}
        onConfirm={handleDeleteModule}
        onCancel={() => setModuleToDelete(null)}
        isDanger
      />

      <CourseModuleGroupModal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        onSave={handleSaveGroup}
        initialData={editingGroup}
        sections={sections}
        defaultSectionId={targetSectionIdForNewItem}
      />

      <ConfirmationModal
        isOpen={!!groupToDelete}
        title="Excluir Bloco de Mentoria?"
        message={`Deseja excluir o bloco "${groupToDelete?.title}"? Os módulos internos retornarão para a visualização principal.`}
        onConfirm={handleDeleteGroup}
        onCancel={() => setGroupToDelete(null)}
        isDanger
      />

      <MigrateModuleModal
        isOpen={!!moduleToMigrate}
        onClose={() => setModuleToMigrate(null)}
        sourceModule={moduleToMigrate}
        availableModules={modules}
        onConfirm={handleMigrateModule}
      />

      <CopyModuleModal
        isOpen={!!moduleToCopy}
        onClose={() => setModuleToCopy(null)}
        sourceModule={moduleToCopy}
        onConfirm={handleCopyModule}
      />

      <ImportMentoriaModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        targetType={resourceType}
        targetId={resourceId}
        targetTitle={resourceTitle}
        hasExistingContent={hasExistingContent}
        onImported={() => loadData(true)}
      />
    </div>
  );
};

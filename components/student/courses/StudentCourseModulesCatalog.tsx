import React, { useState } from 'react';
import { CourseModule, CourseModuleGroup, CourseSection } from '../../../types/course';
import { StudentModuleCard } from './StudentModuleCard';
import { StudentModuleGroupCard } from './StudentModuleGroupCard';
import { ArrowLeft, Layers, ChevronDown, ChevronRight } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import toast from 'react-hot-toast';

interface StudentCourseModulesCatalogProps {
  modules: CourseModule[];
  moduleGroups: CourseModuleGroup[];
  sections: CourseSection[];
  selectedGroupId: string | null;
  onSelectGroup: (groupId: string | null) => void;
  onSelectModule: (module: CourseModule) => void;
  isMaintenance?: boolean;
  maintenanceMessage?: string;
  emptyMessage?: string;
  lockedClickable?: boolean;
  lockedLabel?: string;
  onLockedItemClick?: () => void;
}

export const StudentCourseModulesCatalog: React.FC<StudentCourseModulesCatalogProps> = ({
  modules,
  moduleGroups,
  sections,
  selectedGroupId,
  onSelectGroup,
  onSelectModule,
  isMaintenance = false,
  maintenanceMessage,
  emptyMessage = 'Nenhum módulo ou bloco disponível neste curso.',
  lockedClickable = false,
  lockedLabel,
  onLockedItemClick,
}) => {
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const toggleSectionCollapse = (sectionId: string) => {
    setCollapsedSections((prev) => ({
      ...prev,
      [sectionId]: !prev[sectionId]
    }));
  };

  const handleLockedOrSelectModule = (module: CourseModule) => {
    if (isMaintenance) {
      toast.error(maintenanceMessage || 'O conteúdo do curso foi trancado para atualização.');
      return;
    }
    onSelectModule(module);
  };

  const handleLockedOrSelectGroup = (group: CourseModuleGroup) => {
    if (isMaintenance) {
      toast.error(maintenanceMessage || 'O conteúdo do curso foi trancado para atualização.');
      return;
    }
    onSelectGroup(group.id);
  };

  // 1. VISÃO INTERNA DO BLOCO SELECIONADO
  if (selectedGroupId) {
    const activeGroup = moduleGroups.find((g) => g.id === selectedGroupId);
    const currentGroupModules = modules
      .filter((m) => m.groupId === selectedGroupId)
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

    return (
      <div className="space-y-6 animate-in fade-in">
        {/* Barra de Navegação do Bloco */}
        <div className="z-card flex items-center justify-between gap-4 p-4">
          <div className="flex items-center gap-3.5 flex-wrap">
            <button
              type="button"
              onClick={() => onSelectGroup(null)}
              className="z-btn-secondary !min-h-[36px] !px-3.5 text-xs uppercase tracking-wider"
            >
              <ArrowLeft size={14} />
              <span>Voltar aos Blocos</span>
            </button>
            <div className="border-l border-white/[0.08] pl-3.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="z-kicker !text-[#A1A1AA] inline-flex items-center gap-1.5">
                  <Layers size={11} className="text-[#A1A1AA]" />
                  <span>Bloco de Disciplinas</span>
                </span>
                <span className="z-num bg-black/65 backdrop-blur-md border border-white/15 text-zinc-200 text-[10px] font-medium tracking-wider px-2 py-0.5 rounded-md">
                  {currentGroupModules.length}{' '}
                  {currentGroupModules.length === 1 ? 'módulo' : 'módulos'}
                </span>
              </div>
              <h3 className="text-[#F4F4F5] font-bold text-base md:text-lg tracking-[-0.02em] uppercase mt-0.5">
                {activeGroup?.title || 'Bloco Selecionado'}
              </h3>
            </div>
          </div>
        </div>

        {/* Cards dos Módulos do Bloco */}
        {currentGroupModules.length === 0 ? (
          <div className="z-card px-5 py-6 text-[#A1A1AA] text-sm">
            Nenhum módulo disponível neste bloco no momento.
          </div>
        ) : (
          <div className="z-scrollbar flex items-stretch gap-4 md:gap-5 overflow-x-auto pt-1.5 pb-6 px-0.5">
            {currentGroupModules.map((module) => (
              <StudentModuleCard
                key={module.id}
                module={module}
                onClick={handleLockedOrSelectModule}
                isLocked={isMaintenance}
                lockedClickable={lockedClickable}
                lockedLabel={lockedLabel}
                onLockedClick={onLockedItemClick ? () => onLockedItemClick() : undefined}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  // 2. VISÃO GERAL (SESSÕES TEMÁTICAS COM ACORDEÃO E LINHAS UNIFICADAS DE BLOCOS + MÓDULOS AVULSOS)
  const rootModules = modules.filter((m) => !m.groupId);
  const hasSections = sections.length > 0;
  const hasGroups = moduleGroups.length > 0;
  const hasRootModules = rootModules.length > 0;

  if (!hasSections && !hasGroups && !hasRootModules) {
    return (
      <div className="z-card p-8 text-center text-[#71717A] text-sm">
        {emptyMessage}
      </div>
    );
  }

  const renderUnifiedRow = (sectionIdFilter: string | null) => {
    const rowGroups = moduleGroups.filter((g) => (g.sectionId || null) === sectionIdFilter);
    const rowModules = rootModules.filter((m) => (m.sectionId || null) === sectionIdFilter);

    const rowItems = [
      ...rowGroups.map((g) => ({
        type: 'group' as const,
        id: g.id,
        order: g.order ?? 999,
        group: g,
        moduleCount: modules.filter((m) => m.groupId === g.id).length
      })),
      ...rowModules.map((m) => ({
        type: 'module' as const,
        id: m.id,
        order: m.order ?? 999,
        module: m
      }))
    ].sort((a, b) => a.order - b.order);

    if (rowItems.length === 0) {
      return (
        <div className="py-4 text-[#71717A] italic text-xs pl-1">
          Nenhum conteúdo cadastrado nesta sessão.
        </div>
      );
    }

    return (
      <div className="z-scrollbar flex items-stretch gap-4 md:gap-5 overflow-x-auto pt-1.5 pb-4 px-0.5">
        {rowItems.map((item) => {
          if (item.type === 'group') {
            return (
              <StudentModuleGroupCard
                key={item.id}
                group={item.group}
                moduleCount={item.moduleCount}
                onClick={handleLockedOrSelectGroup}
                isMaintenanceLocked={isMaintenance}
                lockedClickable={lockedClickable}
                lockedLabel={lockedLabel}
                onLockedClick={onLockedItemClick ? () => onLockedItemClick() : undefined}
              />
            );
          }
          return (
            <StudentModuleCard
              key={item.id}
              module={item.module}
              onClick={handleLockedOrSelectModule}
              isLocked={isMaintenance}
              lockedClickable={lockedClickable}
              lockedLabel={lockedLabel}
              onLockedClick={onLockedItemClick ? () => onLockedItemClick() : undefined}
            />
          );
        })}
      </div>
    );
  };

  // Sem sessões temáticas: exibe todos os itens de primeiro nível (blocos e módulos avulsos) na mesma linha horizontal
  if (!hasSections) {
    const allRootItems = [
      ...moduleGroups.map((g) => ({
        type: 'group' as const,
        id: g.id,
        order: g.order ?? 999,
        group: g,
        moduleCount: modules.filter((m) => m.groupId === g.id).length
      })),
      ...rootModules.map((m) => ({
        type: 'module' as const,
        id: m.id,
        order: m.order ?? 999,
        module: m
      }))
    ].sort((a, b) => a.order - b.order);

    return (
      <div className="z-scrollbar flex items-stretch gap-4 md:gap-5 overflow-x-auto pt-1.5 pb-8 px-0.5">
        {allRootItems.map((item) => {
          if (item.type === 'group') {
            return (
              <StudentModuleGroupCard
                key={item.id}
                group={item.group}
                moduleCount={item.moduleCount}
                onClick={handleLockedOrSelectGroup}
                isMaintenanceLocked={isMaintenance}
                lockedClickable={lockedClickable}
                lockedLabel={lockedLabel}
                onLockedClick={onLockedItemClick ? () => onLockedItemClick() : undefined}
              />
            );
          }
          return (
            <StudentModuleCard
              key={item.id}
              module={item.module}
              onClick={handleLockedOrSelectModule}
              isLocked={isMaintenance}
              lockedClickable={lockedClickable}
              lockedLabel={lockedLabel}
              onLockedClick={onLockedItemClick ? () => onLockedItemClick() : undefined}
            />
          );
        })}
      </div>
    );
  }

  // Com sessões temáticas: exibe cada sessão com Acordeão Inteligente
  const unassignedGroups = moduleGroups.filter((g) => !g.sectionId);
  const unassignedModules = rootModules.filter((m) => !m.sectionId);
  const hasUnassigned = unassignedGroups.length > 0 || unassignedModules.length > 0;

  return (
    <div className="space-y-5">
      {sections.map((section) => {
        const isCollapsed = !!collapsedSections[section.id];
        const sectionGroups = moduleGroups.filter((g) => g.sectionId === section.id);
        const sectionModules = rootModules.filter((m) => m.sectionId === section.id);
        const totalItems = sectionGroups.length + sectionModules.length;

        return (
          <div key={section.id} className="z-card p-4 md:p-5 transition-colors">
            <button
              type="button"
              onClick={() => toggleSectionCollapse(section.id)}
              className="w-full flex items-center justify-between text-left group cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[#12141A] border border-white/10 flex items-center justify-center text-[#A1A1AA] group-hover:text-[#F4F4F5] group-hover:border-white/20 transition-colors shrink-0">
                  {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                </div>
                <h3 className="text-[#F4F4F5] font-bold text-sm md:text-[15px] uppercase tracking-[-0.01em] truncate">
                  {section.title}
                </h3>
                <span className="z-num text-[10px] font-medium px-2 py-0.5 rounded-md bg-white/[0.04] text-[#A1A1AA] border border-white/[0.08] shrink-0">
                  {totalItems} {totalItems === 1 ? 'item' : 'itens'}
                </span>
              </div>
              <span className="z-kicker group-hover:!text-[#F4F4F5] transition-colors shrink-0 ml-3">
                {isCollapsed ? 'Expandir' : 'Recolher'}
              </span>
            </button>

            <AnimatePresence initial={false}>
              {!isCollapsed && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="overflow-hidden mt-4 pt-4 border-t border-white/[0.08]"
                >
                  {renderUnifiedRow(section.id)}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}

      {hasUnassigned && (
        <div className="z-card p-4 md:p-5 transition-colors">
          <button
            type="button"
            onClick={() => toggleSectionCollapse('unassigned')}
            className="w-full flex items-center justify-between text-left group cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#12141A] border border-white/10 flex items-center justify-center text-[#A1A1AA] group-hover:text-[#F4F4F5] group-hover:border-white/20 transition-colors shrink-0">
                {collapsedSections['unassigned'] ? (
                  <ChevronRight size={15} />
                ) : (
                  <ChevronDown size={15} />
                )}
              </div>
              <h3 className="text-[#F4F4F5] font-bold text-sm md:text-[15px] uppercase tracking-[-0.01em] truncate">
                Disciplinas Gerais / Outros Módulos
              </h3>
              <span className="z-num text-[10px] font-medium px-2 py-0.5 rounded-md bg-white/[0.04] text-[#A1A1AA] border border-white/[0.08] shrink-0">
                {unassignedGroups.length + unassignedModules.length}{' '}
                {unassignedGroups.length + unassignedModules.length === 1 ? 'item' : 'itens'}
              </span>
            </div>
            <span className="z-kicker group-hover:!text-[#F4F4F5] transition-colors shrink-0 ml-3">
              {collapsedSections['unassigned'] ? 'Expandir' : 'Recolher'}
            </span>
          </button>

          <AnimatePresence initial={false}>
            {!collapsedSections['unassigned'] && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="overflow-hidden mt-4 pt-4 border-t border-white/[0.08]"
              >
                {renderUnifiedRow(null)}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};

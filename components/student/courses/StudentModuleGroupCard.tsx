import React from 'react';
import { CourseModuleGroup } from '../../../types/course';
import { Layers, Lock, ArrowRight } from 'lucide-react';

interface StudentModuleGroupCardProps {
  group: CourseModuleGroup;
  moduleCount: number;
  onClick: (group: CourseModuleGroup) => void;
  isMaintenanceLocked?: boolean;
}

export const StudentModuleGroupCard: React.FC<StudentModuleGroupCardProps> = ({
  group,
  moduleCount,
  onClick,
  isMaintenanceLocked,
}) => {
  // Lógica de Bloqueio (Data ou Manual ou Manutenção)
  const isDateLocked = group.releaseDate
    ? new Date(group.releaseDate + 'T00:00:00') > new Date()
    : false;

  const isLocked = isMaintenanceLocked || !!group.isLocked || isDateLocked;

  const formattedDate = group.releaseDate
    ? new Date(group.releaseDate + 'T00:00:00').toLocaleDateString('pt-BR')
    : '';

  const handleClick = () => {
    if (!isLocked) {
      onClick(group);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isLocked}
      aria-label={`Acessar bloco ${group.title}`}
      className={`relative block text-left w-44 sm:w-48 md:w-56 lg:w-60 shrink-0 aspect-[474/1000] rounded-xl overflow-hidden bg-[#0C0D10] border border-white/[0.10] transition-all duration-300 group
        ${
          isLocked
            ? 'cursor-not-allowed opacity-65 grayscale'
            : 'cursor-pointer hover:border-white/25 hover:-translate-y-1 hover:shadow-[0_18px_36px_-16px_rgba(0,0,0,0.9)]'
        }
      `}
    >
      <img
        src={group.coverUrl}
        alt={group.title}
        className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        loading="lazy"
        referrerPolicy="no-referrer"
      />

      {/* Reflexo hairline superior sutil */}
      <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/[0.05]" />

      {/* Pílulas discretas em vidro fosco escuro no topo */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-1.5 pointer-events-none z-10">
        <span className="bg-black/65 backdrop-blur-md border border-white/15 text-zinc-200 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md flex items-center gap-1">
          <Layers size={11} className="text-zinc-300 shrink-0" />
          <span>BLOCO</span>
        </span>
        <span className="z-num bg-black/65 backdrop-blur-md border border-white/15 text-zinc-200 text-[10px] font-medium tracking-wider px-2 py-0.5 rounded-md">
          {moduleCount} {moduleCount === 1 ? 'módulo' : 'módulos'}
        </span>
      </div>

      {/* Rodapé interno com gradiente escuro legível, kicker cinza claro e título branco nítido */}
      <div className="absolute inset-x-0 bottom-0 px-3.5 pb-3.5 pt-16 bg-gradient-to-t from-[#050507] via-[#050507]/85 to-transparent flex flex-col justify-end z-10">
        <span className="z-kicker !text-zinc-300 group-hover:!text-[#F4F4F5] transition-colors inline-flex items-center gap-1">
          <span>ACESSAR BLOCO</span>
          <ArrowRight
            size={11}
            className="transition-transform duration-200 group-hover:translate-x-0.5"
          />
        </span>
        <h4 className="text-[#F4F4F5] font-bold text-xs md:text-[13px] leading-snug tracking-[-0.01em] line-clamp-2 mt-1 uppercase">
          {group.title}
        </h4>
      </div>

      {/* Overlay de Bloqueio */}
      {isLocked && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#050507]/75 p-4 text-center backdrop-blur-[2px] z-20">
          <div className="w-11 h-11 rounded-full bg-[#12141A] border border-white/12 flex items-center justify-center mb-2.5 shadow-lg">
            <Lock size={18} className="text-[#DC2626]" />
          </div>
          <span className="text-[#F4F4F5] font-semibold text-xs uppercase tracking-wider mb-1">
            Bloco Bloqueado
          </span>
          {group.releaseDate && (
            <div className="bg-black/75 px-2.5 py-1 rounded-md text-[10px] text-[#A1A1AA] mt-2 border border-white/10">
              Disponível em:{' '}
              <span className="z-num text-[#F4F4F5] font-mono block mt-0.5">
                {formattedDate}
              </span>
            </div>
          )}
        </div>
      )}
    </button>
  );
};

import React from 'react';
import { CourseModule } from '../../../types/course';
import { Lock } from 'lucide-react';

interface StudentModuleCardProps {
  module: CourseModule;
  onClick: (module: CourseModule) => void;
  isLocked?: boolean;
  lockedClickable?: boolean;
  lockedLabel?: string;
  onLockedClick?: (module: CourseModule) => void;
}

export const StudentModuleCard: React.FC<StudentModuleCardProps> = ({
  module,
  onClick,
  isLocked: isMaintenanceLocked,
  lockedClickable = false,
  lockedLabel,
  onLockedClick,
}) => {
  // Lógica de Bloqueio (Data ou Manual ou Manutenção)
  const isDateLocked = module.releaseDate
    ? new Date(module.releaseDate + 'T00:00:00') > new Date()
    : false;

  const isLocked = isMaintenanceLocked || module.isLocked || isDateLocked;
  const canClickWhenLocked = Boolean(isMaintenanceLocked && lockedClickable && onLockedClick);

  const formattedDate = module.releaseDate
    ? new Date(module.releaseDate + 'T00:00:00').toLocaleDateString('pt-BR')
    : '';

  const handleClick = () => {
    if (canClickWhenLocked && onLockedClick) {
      onLockedClick(module);
      return;
    }
    if (!isLocked) {
      onClick(module);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isLocked && !canClickWhenLocked}
      aria-label={module.title}
      className={`relative block text-left w-44 sm:w-48 md:w-56 lg:w-60 shrink-0 aspect-[474/1000] rounded-xl overflow-hidden bg-[#0C0D10] border border-white/[0.10] transition-all duration-300 group
        ${
          canClickWhenLocked
            ? 'cursor-pointer hover:border-white/25 hover:-translate-y-1 hover:shadow-[0_18px_36px_-16px_rgba(0,0,0,0.9)]'
            : isLocked
              ? 'cursor-not-allowed opacity-65 grayscale'
              : 'cursor-pointer hover:border-white/25 hover:-translate-y-1 hover:shadow-[0_18px_36px_-16px_rgba(0,0,0,0.9)]'
        }
      `}
    >
      <img
        src={module.coverUrl}
        alt={module.title}
        className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] ${
          canClickWhenLocked ? 'brightness-[0.65] saturate-[0.75]' : ''
        }`}
        loading="lazy"
        referrerPolicy="no-referrer"
      />

      {/* Reflexo hairline superior sutil */}
      <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/[0.05]" />

      {/* Overlay de Bloqueio */}
      {isLocked && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center p-4 text-center z-20 transition-colors ${
            canClickWhenLocked
              ? 'bg-[#050507]/60 backdrop-blur-[3px] group-hover:bg-[#050507]/50'
              : 'bg-[#050507]/75 backdrop-blur-[2px]'
          }`}
        >
          <div className="w-11 h-11 rounded-full bg-[#12141A]/90 border border-white/15 flex items-center justify-center mb-2.5 shadow-lg group-hover:border-white/25 transition-colors">
            <Lock size={17} className="text-zinc-200" />
          </div>
          <span className="text-[#F4F4F5] font-semibold text-xs uppercase tracking-wider mb-1">
            {lockedLabel || 'Bloqueado'}
          </span>
          {canClickWhenLocked ? (
            <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A1A1AA] group-hover:text-[#F4F4F5] transition-colors">
              Clique para liberar
            </span>
          ) : (
            module.releaseDate && (
              <div className="bg-black/75 px-2.5 py-1 rounded-md text-[10px] text-[#A1A1AA] mt-2 border border-white/10">
                Disponível em:{' '}
                <span className="z-num text-[#F4F4F5] font-mono block mt-0.5">
                  {formattedDate}
                </span>
              </div>
            )
          )}
        </div>
      )}
    </button>
  );
};
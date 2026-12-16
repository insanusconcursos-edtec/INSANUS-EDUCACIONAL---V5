import React from 'react';
import { Lock, Sparkles, Maximize2 } from 'lucide-react';

interface ExpiredTurmaNexusBannerProps {
  resourceTitle?: string;
  onOpenNexus: () => void;
}

export const ExpiredTurmaNexusBanner: React.FC<ExpiredTurmaNexusBannerProps> = ({
  resourceTitle,
  onOpenNexus
}) => {
  return (
    <div className="bg-[#12141A] border border-white/[0.1] rounded-[14px] p-5 sm:p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_16px_40px_-20px_rgba(0,0,0,0.9)] mb-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-[10px] bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 shrink-0 mt-0.5">
            <Lock size={18} />
          </div>
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="z-kicker !text-amber-400">
                AULAS EXPIRADAS · ASSISTENTE NEXUS ATIVO
              </span>
              {resourceTitle && (
                <span className="text-[11px] text-zinc-500 truncate max-w-xs hidden sm:inline">
                  {resourceTitle}
                </span>
              )}
            </div>
            <p className="text-sm sm:text-[15px] font-medium text-[#F4F4F5] leading-relaxed">
              Seu acesso às aulas desta turma expirou. Renove para desbloquear os módulos — seu{' '}
              <span className="text-emerald-400 font-semibold">Assistente Nexus continua ativo!</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNexus}
          className="z-btn-nexus z-btn-nexus-emerald !min-h-[40px] !px-4 text-xs uppercase tracking-wider shrink-0 w-full md:w-auto"
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span>Abrir Assistente Nexus</span>
          <Maximize2 className="w-3 h-3 text-zinc-300 shrink-0" />
        </button>
      </div>
    </div>
  );
};

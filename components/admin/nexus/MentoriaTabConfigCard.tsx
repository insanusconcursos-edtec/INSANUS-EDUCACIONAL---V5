import React from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { DEFAULT_NEXUS_MENTORIA_TAB_NAME } from '../../../services/nexusService';

interface MentoriaTabConfigCardProps {
  acessoNexus: boolean;
  enabled: boolean;
  tabName: string;
  onChange: (updates: { mentoriaTabEnabled?: boolean; mentoriaTabName?: string }) => void;
  compact?: boolean;
}

export const MentoriaTabConfigCard: React.FC<MentoriaTabConfigCardProps> = ({
  acessoNexus,
  enabled,
  tabName,
  onChange,
  compact = false,
}) => {
  const isActive = acessoNexus && enabled;

  const handleToggle = () => {
    if (!acessoNexus) return;
    onChange({ mentoriaTabEnabled: !enabled });
  };

  return (
    <div
      className={`rounded-xl border transition-colors ${
        compact ? 'p-3.5' : 'p-4'
      } ${
        !acessoNexus
          ? 'bg-[#0C0D10]/70 border-white/[0.06] opacity-75'
          : isActive
            ? 'bg-[#12141A] border-emerald-500/35'
            : 'bg-[#0C0D10] border-white/[0.08] hover:border-white/[0.16]'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#F4F4F5]">
              {acessoNexus ? (
                <Sparkles size={12} className={isActive ? 'text-emerald-400' : 'text-zinc-400'} />
              ) : (
                <Lock size={12} className="text-zinc-500" />
              )}
              <span>{(tabName || DEFAULT_NEXUS_MENTORIA_TAB_NAME).toUpperCase()}</span>
            </span>

            <span
              className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                !acessoNexus
                  ? 'bg-white/[0.03] border-white/[0.08] text-zinc-500'
                  : isActive
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                    : 'bg-white/[0.03] border-white/[0.08] text-zinc-400'
              }`}
            >
              {!acessoNexus ? 'Requer Nexus' : isActive ? 'Visível' : 'Oculta'}
            </span>
          </div>

          <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
            {acessoNexus
              ? 'Aba condicional vinculada ao Assistente Nexus com módulos, blocos e vitrine bloqueada para conversão de upsell.'
              : 'Ative a integração com o Assistente Nexus para destravar a aba condicional de Mentoria neste recurso.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          disabled={!acessoNexus}
          aria-pressed={isActive}
          aria-label="Ativar ou ocultar aba de Mentoria Nexus"
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
            !acessoNexus
              ? 'cursor-not-allowed bg-zinc-900 border-white/[0.06]'
              : isActive
                ? 'cursor-pointer bg-emerald-600 border-emerald-400/50'
                : 'cursor-pointer bg-zinc-800 border-white/[0.12]'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              isActive ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {isActive && (
        <div className="mt-3 pt-3 border-t border-white/[0.08]">
          <label className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#A1A1AA] mb-1.5">
            Nome Exibido na Aba (Personalizável)
          </label>
          <input
            type="text"
            maxLength={40}
            value={tabName}
            onChange={(e) => onChange({ mentoriaTabName: e.target.value })}
            placeholder="Ex.: MENTORIA, MENTORIA NEXUS, SALA DE MENTORIA"
            className="w-full rounded-lg bg-[#050507] border border-white/[0.10] px-3 py-2 text-xs font-semibold uppercase tracking-wide text-[#F4F4F5] placeholder:text-zinc-600 placeholder:normal-case placeholder:font-normal focus:outline-none focus:border-emerald-500/60 transition-colors"
          />
        </div>
      )}
    </div>
  );
};

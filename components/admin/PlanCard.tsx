import React from 'react';
import { Edit, Trash2, Copy, ExternalLink, Layers, Lock, Sparkles, Image as ImageIcon } from 'lucide-react';
import { Plan } from '../../services/planService';
import { useNavigate } from 'react-router-dom';

interface PlanCardProps {
  plan: Plan;
  onEdit: (plan: Plan) => void;
  onDelete: (plan: Plan) => void;
  onDuplicate: (plan: Plan, e: React.MouseEvent) => void;
  className?: string;
}

const PlanCard: React.FC<PlanCardProps> = ({
  plan,
  onEdit,
  onDelete,
  onDuplicate,
  className = ''
}) => {
  const navigate = useNavigate();
  const isDraft = plan.published === false;
  const formattedUnlockDate = plan.unlockDate
    ? plan.unlockDate.split('-').reverse().join('/')
    : '';

  const metadataLine = [plan.organ, plan.subcategory].filter(Boolean).join(' · ');

  return (
    <div
      className={`group flex flex-col bg-[#0C0D10] border border-white/[0.09] hover:border-white/[0.24] rounded-[14px] overflow-hidden shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_14px_34px_-18px_rgba(0,0,0,0.85)] hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_24px_48px_-18px_rgba(0,0,0,0.95)] hover:-translate-y-1 transition-all duration-300 ${className}`}
    >
      {/* Capa Vertical Padrão Netflix 474x1000 — Clicável para abrir o editor do plano */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => navigate(`/admin/plans/${plan.id}`)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            navigate(`/admin/plans/${plan.id}`);
          }
        }}
        className="relative aspect-[474/1000] w-full overflow-hidden bg-[#08090C] cursor-pointer"
      >
        {plan.imageUrl ? (
          <img
            src={plan.imageUrl}
            alt={plan.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] ${
              plan.isBlocked || isDraft ? 'opacity-65 saturate-75' : ''
            }`}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2.5 px-4 text-center bg-gradient-to-b from-[#12141A] to-[#08090C] text-[#52525B]">
            <ImageIcon className="w-7 h-7" strokeWidth={1.5} />
            <span className="z-kicker !text-[#71717A]">Capa 474×1000</span>
          </div>
        )}

        {/* Scrim cinematográfico na base para garantia de contraste AA sobre qualquer arte */}
        <div className="absolute inset-x-0 bottom-0 h-[48%] bg-gradient-to-t from-[#050507] via-[#050507]/75 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/60 to-transparent pointer-events-none" />

        {/* Indicadores superiores discretos em vidro fosco (somente estados funcionais reais) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2 pointer-events-none z-10">
          <div className="flex flex-col items-start gap-1.5">
            {plan.isBlocked && (
              <span className="inline-flex items-center gap-1 bg-black/70 backdrop-blur-md border border-amber-500/35 text-amber-300 text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-[0.06em] z-num">
                <Lock className="w-2.5 h-2.5 shrink-0" />
                {formattedUnlockDate ? `Bloqueado · ${formattedUnlockDate}` : 'Bloqueado'}
              </span>
            )}
            {!plan.isBlocked && isDraft && (
              <span className="inline-flex items-center bg-black/70 backdrop-blur-md border border-white/15 text-[#D4D4D8] text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-[0.06em]">
                Rascunho
              </span>
            )}
          </div>

          {plan.acesso_nexus && (
            <span className="inline-flex items-center gap-1 bg-black/70 backdrop-blur-md border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-[0.06em] shrink-0">
              <Sparkles className="w-2.5 h-2.5 shrink-0" />
              Nexus
            </span>
          )}
        </div>

        {/* Overlay de ação no hover estilo estúdio Netflix */}
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-[1.5px] opacity-0 group-hover:opacity-100 transition-opacity duration-200 z-10">
          <span className="z-btn-hero !min-h-[36px] !px-4 !text-xs !rounded-lg transform scale-95 group-hover:scale-100 transition-transform duration-200">
            <Layers className="w-3.5 h-3.5" />
            <span>Gerenciar</span>
          </span>
        </div>

        {/* Metadados editoriais e título ancorados na base do pôster */}
        <div className="absolute bottom-3.5 left-3.5 right-3.5 z-10 pointer-events-none space-y-1">
          {metadataLine && (
            <p className="z-kicker !text-zinc-300 truncate" title={metadataLine}>
              {metadataLine}
            </p>
          )}
          <h3
            className="text-[14px] font-bold text-[#F4F4F5] tracking-[-0.015em] leading-snug line-clamp-2 drop-shadow-sm"
            title={plan.title}
          >
            {plan.title}
          </h3>
        </div>
      </div>

      {/* Barra de ações táticas enxuta no rodapé */}
      <div className="px-2.5 py-2 bg-[#0C0D10] border-t border-white/[0.08] flex items-center gap-1.5 mt-auto">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit(plan);
          }}
          className="flex-1 h-8 px-2.5 inline-flex items-center justify-center gap-1.5 bg-[#12141A] hover:bg-[#181B22] border border-white/[0.08] hover:border-white/[0.18] rounded-lg text-[11px] font-medium text-[#E4E4E7] hover:text-white transition-colors whitespace-nowrap"
        >
          <Edit className="w-3.5 h-3.5 text-[#A1A1AA]" strokeWidth={1.75} />
          <span>Metadados</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDuplicate(plan, e);
          }}
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#12141A] hover:bg-[#181B22] border border-white/[0.08] hover:border-white/[0.18] text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors shrink-0"
          title="Duplicar plano"
          aria-label={`Duplicar ${plan.title}`}
        >
          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>

        {plan.purchaseLink && (
          <a
            href={plan.purchaseLink}
            onClick={(e) => e.stopPropagation()}
            target="_blank"
            rel="noreferrer"
            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#12141A] hover:bg-[#181B22] border border-white/[0.08] hover:border-white/[0.18] text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors shrink-0"
            title="Abrir link de venda"
            aria-label={`Link de venda de ${plan.title}`}
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
          </a>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            if (plan.id) onDelete(plan);
          }}
          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#12141A] hover:bg-[#DC2626]/12 border border-white/[0.08] hover:border-[#DC2626]/35 text-[#71717A] hover:text-[#EF4444] transition-colors shrink-0"
          title="Excluir plano"
          aria-label={`Excluir ${plan.title}`}
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
        </button>
      </div>
    </div>
  );
};

export default PlanCard;

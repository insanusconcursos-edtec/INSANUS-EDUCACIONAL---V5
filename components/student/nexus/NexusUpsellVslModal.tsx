import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ArrowRight,
  Layers,
  Activity,
  BookOpen,
  FileCheck2,
  ShieldCheck,
  Clock,
  Infinity as InfinityIcon,
  Loader2,
  AlertCircle,
  Sparkles
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getProductById } from '../../../services/productService';
import { Product, ProductOffer } from '../../../types/product';
import { resolvePandaEmbedUrl } from '../../../utils/pandaUtils';
import CheckoutModal from '../checkout/CheckoutModal';
import { useAuth } from '../../../contexts/AuthContext';

interface NexusUpsellVslModalProps {
  isOpen: boolean;
  onClose: () => void;
  resourceTitle: string;
  upsellProductId?: string | null;
  vslPandaUrl?: string | null;
  onUnlocked?: () => void;
}

const NEXUS_PILLARS = [
  {
    id: 'planning',
    title: 'Planejamento em 4 Camadas',
    description: 'Distribuição inteligente por edital, disciplina, tópico e revisões calibradas ao seu ritmo.',
    icon: Layers
  },
  {
    id: 'diagnosis',
    title: 'Diagnóstico de Preparação',
    description: 'Leitura objetiva de desempenho, gargalos críticos e evolução real por disciplina.',
    icon: Activity
  },
  {
    id: 'materials',
    title: 'Materiais e Flashcards',
    description: 'Sínteses direcionadas e cartões de retenção ativa integrados ao conteúdo do projeto.',
    icon: BookOpen
  },
  {
    id: 'questions',
    title: 'Questões Inéditas do Projeto',
    description: 'Treinamento cirúrgico alinhado ao perfil da banca e aos tópicos de maior incidência.',
    icon: FileCheck2
  }
];

const formatBRL = (value: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);

const resolveActiveOffer = (product: Product | null): ProductOffer | null => {
  if (!product?.offers || product.offers.length === 0) return null;
  return (
    product.offers.find((o) => o.isDefault && o.isActive !== false) ||
    product.offers.find((o) => o.isActive !== false) ||
    product.offers[0] ||
    null
  );
};

export const NexusUpsellVslModal: React.FC<NexusUpsellVslModalProps> = ({
  isOpen,
  onClose,
  resourceTitle,
  upsellProductId,
  vslPandaUrl,
  onUnlocked
}) => {
  const { refreshUserData } = useAuth();
  const [product, setProduct] = useState<Product | null>(null);
  const [loadingProduct, setLoadingProduct] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  const pandaVideo = useMemo(() => resolvePandaEmbedUrl(vslPandaUrl), [vslPandaUrl]);
  const activeOffer = useMemo(() => resolveActiveOffer(product), [product]);

  // Fetch linked ADDON_NEXUS product details when modal opens
  useEffect(() => {
    if (!isOpen) return;
    if (!upsellProductId) {
      setProduct(null);
      setLoadingProduct(false);
      return;
    }

    let cancelled = false;
    setLoadingProduct(true);
    getProductById(upsellProductId)
      .then((loaded) => {
        if (!cancelled) {
          setProduct(loaded);
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar produto adicional do Assistente Nexus:', err);
        if (!cancelled) setProduct(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingProduct(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, upsellProductId]);

  // Close on Escape (only when CheckoutModal is not open on top)
  useEffect(() => {
    if (!isOpen || checkoutOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, checkoutOpen, onClose]);

  // Lock body scroll while open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  // Compute price and independent access duration from linked product / active offer
  const displayPrice =
    activeOffer?.price !== undefined && activeOffer?.price !== null
      ? Number(activeOffer.price)
      : product?.price !== undefined && product?.price !== null
      ? Number(product.price)
      : null;

  const anchorPrice =
    activeOffer?.originalPrice && displayPrice !== null && Number(activeOffer.originalPrice) > displayPrice
      ? Number(activeOffer.originalPrice)
      : null;

  const isLifetimeOffer =
    activeOffer?.accessType === 'indeterminate' ||
    (activeOffer && activeOffer.accessDays === null) ||
    (!activeOffer && product?.accessDays === null);

  const accessDaysValue = isLifetimeOffer
    ? null
    : activeOffer?.accessDays !== undefined && activeOffer?.accessDays !== null
    ? Number(activeOffer.accessDays)
    : product?.accessDays !== undefined && product?.accessDays !== null
    ? Number(product.accessDays)
    : 365;

  const maxInstallments = activeOffer?.maxInstallments || 12;

  const handleOpenCheckout = () => {
    if (!product) {
      toast.error('Produto adicional não encontrado. Entre em contato com o suporte.');
      return;
    }
    setCheckoutOpen(true);
  };

  const handleCheckoutSuccess = async () => {
    setCheckoutOpen(false);
    try {
      await refreshUserData();
    } catch {
      // Ignore refresh error; fallback callback/reload will reflect webhook
    }
    toast.success('Assistente Nexus desbloqueado! Preparando seu acesso...');
    onClose();
    if (onUnlocked) {
      onUnlocked();
    }
  };

  return createPortal(
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Desbloquear Assistente Nexus — ${resourceTitle}`}
        className="fixed inset-0 z-[9990] flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="relative w-full max-w-4xl my-auto bg-[#12141A] border border-white/[0.12] rounded-[18px] shadow-[0_28px_80px_-20px_rgba(0,0,0,0.95),inset_0_1px_0_rgba(255,255,255,0.08)] overflow-hidden text-[#F4F4F5]">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-white/[0.08]">
            <div className="space-y-1.5 min-w-0">
              <span className="z-kicker !text-zinc-400 block">
                UPGRADE DE PREPARAÇÃO // ASSISTENTE NEXUS
              </span>
              <h2 className="text-lg sm:text-2xl font-bold tracking-[-0.02em] text-[#F4F4F5] leading-tight text-balance">
                Desbloqueie o Assistente Nexus para{' '}
                <span className="text-red-500">{resourceTitle}</span>
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar janela de oferta"
              className="w-9 h-9 rounded-[10px] bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-white transition-colors shrink-0"
            >
              <X size={18} />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="px-5 sm:px-7 py-5 sm:py-6 space-y-5 max-h-[calc(92vh-140px)] overflow-y-auto z-scrollbar">
            {/* Stage: 16:9 Panda Video VSL OR Clean 4-Pillar Architectural Showcase */}
            {pandaVideo.isValid && pandaVideo.embedUrl ? (
              <div className="space-y-5">
                <div className="relative w-full aspect-video rounded-[14px] overflow-hidden bg-black border border-white/[0.1] shadow-[0_18px_45px_-16px_rgba(0,0,0,0.9)]">
                  <iframe
                    src={pandaVideo.embedUrl}
                    title={`Apresentação Assistente Nexus — ${resourceTitle}`}
                    className="w-full h-full border-0"
                    allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
                    allowFullScreen
                  />
                </div>

                {/* Objective 4-Pillar Summary */}
                <div className="space-y-2.5">
                  <span className="z-kicker text-zinc-500 block">
                    O QUE VOCÊ DESBLOQUEIA IMEDIATAMENTE
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {NEXUS_PILLARS.map((pillar) => {
                      const PillarIcon = pillar.icon;
                      return (
                        <div
                          key={pillar.id}
                          className="bg-[#0C0D10] border border-white/[0.08] rounded-[12px] p-3.5 flex items-start gap-3"
                        >
                          <div className="w-8 h-8 rounded-[8px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                            <PillarIcon size={15} />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-xs font-bold text-[#F4F4F5] tracking-[-0.01em]">
                              {pillar.title}
                            </h3>
                            <p className="text-[11px] text-[#A1A1AA] leading-relaxed mt-0.5">
                              {pillar.description}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              /* Clean Studio Fallback when no VSL video is configured */
              <div className="bg-[#0C0D10] border border-white/[0.08] rounded-[14px] p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-[10px] bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shrink-0">
                      <Sparkles size={18} />
                    </div>
                    <div>
                      <span className="z-kicker text-emerald-400/90 block">
                        OS 4 PILARES DO ASSISTENTE NEXUS
                      </span>
                      <p className="text-sm font-semibold text-[#F4F4F5] mt-0.5">
                        Inteligência aplicada ao edital e ao projeto desta turma
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {NEXUS_PILLARS.map((pillar, index) => {
                    const PillarIcon = pillar.icon;
                    return (
                      <div
                        key={pillar.id}
                        className="bg-[#12141A] border border-white/[0.08] rounded-[12px] p-4 flex items-start gap-3.5"
                      >
                        <div className="w-9 h-9 rounded-[9px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                          <PillarIcon size={16} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="z-num font-mono text-[10px] font-semibold text-zinc-500">
                              0{index + 1}.
                            </span>
                            <h3 className="text-sm font-bold text-[#F4F4F5] tracking-[-0.01em]">
                              {pillar.title}
                            </h3>
                          </div>
                          <p className="text-xs text-[#A1A1AA] leading-relaxed mt-1">
                            {pillar.description}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Offer & Checkout Footer Box */}
            <div className="bg-[#0C0D10] border border-white/[0.1] rounded-[14px] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              {loadingProduct ? (
                <div className="flex items-center gap-3 text-zinc-400 text-xs py-2">
                  <Loader2 size={16} className="animate-spin text-red-500" />
                  <span>Carregando condições da oferta oficial...</span>
                </div>
              ) : !product ? (
                <div className="flex items-center gap-3 text-amber-300 text-xs py-1">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>
                    Nenhum produto adicional vinculado a esta turma no momento. Fale com o suporte para liberar seu acesso.
                  </span>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400 flex-wrap">
                      <span className="font-semibold text-zinc-200 truncate">
                        {product.name}
                      </span>
                      <span aria-hidden="true" className="text-zinc-600">·</span>
                      <span className="z-num inline-flex items-center gap-1 text-emerald-400 font-semibold">
                        {isLifetimeOffer ? (
                          <>
                            <InfinityIcon size={13} />
                            Acesso Vitalício
                          </>
                        ) : (
                          <>
                            <Clock size={12} />
                            {accessDaysValue} dias de acesso
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      {anchorPrice !== null && (
                        <span className="z-num text-xs text-zinc-500 line-through">
                          {formatBRL(anchorPrice)}
                        </span>
                      )}
                      {displayPrice !== null ? (
                        <span className="z-num text-2xl sm:text-[26px] font-bold text-[#F4F4F5] tracking-[-0.02em]">
                          {formatBRL(displayPrice)}
                        </span>
                      ) : (
                        <span className="text-sm font-semibold text-zinc-300">
                          Consulte no checkout
                        </span>
                      )}
                      {displayPrice !== null && maxInstallments > 1 && (
                        <span className="z-num text-xs text-zinc-400">
                          em até {maxInstallments}x no cartão ou PIX
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
                      <span>
                        Liberação imediata após pagamento · Prazo independente da vigência da turma
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenCheckout}
                    className="z-btn-primary !min-h-[44px] !px-6 text-xs sm:text-[13px] uppercase tracking-wider shrink-0 w-full md:w-auto"
                  >
                    <span>Desbloquear Assistente Nexus Agora</span>
                    <ArrowRight size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Checkout Oficial Pagar.me */}
      {checkoutOpen && product && (
        <div className="relative z-[10050]">
          <CheckoutModal
            product={product}
            offerId={activeOffer?.id || null}
            onClose={() => setCheckoutOpen(false)}
            onSuccess={handleCheckoutSuccess}
          />
        </div>
      )}
    </>,
    document.body
  );
};

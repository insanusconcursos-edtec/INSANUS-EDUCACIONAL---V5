import React, { useEffect, useMemo, useState } from 'react';
import {
  Sparkles,
  Check,
  Plus,
  X,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Video,
  Eye,
  EyeOff,
  Loader2,
  ShieldAlert,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { getSimulatedClasses, SimulatedClass } from '../../../services/simulatedService';
import { getProducts } from '../../../services/productService';
import { Product } from '../../../types/product';
import {
  NEXUS_PRESET_PROJECTS,
  NexusAccessMode,
  getNexusAccessMode,
  getNexusProjectLabel,
  normalizeNexusProjectIds,
} from '../../../services/nexusService';
import { resolvePandaEmbedUrl } from '../../../utils/pandaUtils';

export interface NexusFieldsValue {
  acesso_nexus: boolean;
  nexus_projetos_ids: number[];
  turma_simulados_nexus_id: string | null;
  nexusAccessMode: NexusAccessMode;
  nexusUpsellProductId: string | null;
  nexusExcludeFromFreePass: boolean;
  nexusVslPandaUrl: string | null;
}

interface NexusIntegrationFieldsProps {
  acessoNexus?: boolean;
  nexusProjetosIds?: number[];
  turmaSimuladosNexusId?: string | null;
  nexusAccessMode?: NexusAccessMode;
  nexusUpsellProductId?: string | null;
  nexusExcludeFromFreePass?: boolean;
  nexusVslPandaUrl?: string | null;
  simulatedClasses?: SimulatedClass[];
  onChange: (updates: NexusFieldsValue) => void;
  className?: string;
}

const formatCurrencyBRL = (value: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const getProductSummary = (product: Product) => {
  const activeOffers = (product.offers || []).filter((o) => o.isActive !== false);
  const defaultOffer =
    product.offers?.find((o) => o.isDefault) || activeOffers[0] || product.offers?.[0];
  const price = defaultOffer?.price ?? product.price ?? 0;
  const isIndeterminate =
    defaultOffer?.accessType === 'indeterminate' ||
    defaultOffer?.accessDays === null ||
    product.accessDays === null;
  const accessDays = isIndeterminate ? null : defaultOffer?.accessDays || product.accessDays || 365;
  const splitCount = (product.coproduction || []).length;

  return {
    price,
    isIndeterminate,
    accessDays,
    offersCount: activeOffers.length || (product.offers?.length || 0),
    splitCount,
  };
};

export const NexusIntegrationFields: React.FC<NexusIntegrationFieldsProps> = ({
  acessoNexus = false,
  nexusProjetosIds = [],
  turmaSimuladosNexusId = null,
  nexusAccessMode,
  nexusUpsellProductId = null,
  nexusExcludeFromFreePass = false,
  nexusVslPandaUrl = null,
  simulatedClasses,
  onChange,
  className = '',
}) => {
  const [customProjectId, setCustomProjectId] = useState('');
  const [loadedSimClasses, setLoadedSimClasses] = useState<SimulatedClass[]>([]);
  const [addonProducts, setAddonProducts] = useState<Product[]>([]);
  const [loadingAddons, setLoadingAddons] = useState(false);
  const [addonsLoaded, setAddonsLoaded] = useState(false);
  const [showVslPreview, setShowVslPreview] = useState(false);

  const normalizedIds = normalizeNexusProjectIds(nexusProjetosIds);
  const effectiveSimClasses = simulatedClasses ?? loadedSimClasses;
  // Retrocompatibilidade (Regra R08): ausência de nexusAccessMode => 'included'
  const effectiveMode: NexusAccessMode = getNexusAccessMode({ nexusAccessMode });
  const vslInputValue = nexusVslPandaUrl || '';

  const resolvedPanda = useMemo(
    () => resolvePandaEmbedUrl(vslInputValue),
    [vslInputValue]
  );

  useEffect(() => {
    if (simulatedClasses !== undefined) return;
    let mounted = true;
    getSimulatedClasses()
      .then((list) => {
        if (mounted) setLoadedSimClasses(list);
      })
      .catch((err) => {
        console.error('[NexusIntegrationFields] Erro ao carregar turmas de simulados:', err);
      });
    return () => {
      mounted = false;
    };
  }, [simulatedClasses]);

  useEffect(() => {
    if (!acessoNexus || effectiveMode !== 'upsell' || addonsLoaded) return;
    let mounted = true;
    setLoadingAddons(true);
    getProducts()
      .then((allProducts) => {
        if (!mounted) return;
        const activeAddons = allProducts
          .filter((p) => p.type === 'ADDON_NEXUS' && p.active !== false && Boolean(p.id))
          .sort((a, b) => a.name.localeCompare(b.name));
        setAddonProducts(activeAddons);
        setAddonsLoaded(true);
      })
      .catch((err) => {
        console.error('[NexusIntegrationFields] Erro ao carregar produtos ADDON_NEXUS:', err);
      })
      .finally(() => {
        if (mounted) setLoadingAddons(false);
      });

    return () => {
      mounted = false;
    };
  }, [acessoNexus, effectiveMode, addonsLoaded]);

  useEffect(() => {
    if (!resolvedPanda.isValid && showVslPreview) {
      setShowVslPreview(false);
    }
  }, [resolvedPanda.isValid, showVslPreview]);

  const selectedAddonProduct = useMemo(
    () => addonProducts.find((p) => p.id === nexusUpsellProductId) || null,
    [addonProducts, nexusUpsellProductId]
  );

  const selectedAddonSummary = useMemo(
    () => (selectedAddonProduct ? getProductSummary(selectedAddonProduct) : null),
    [selectedAddonProduct]
  );

  const emitChange = (next: Partial<NexusFieldsValue>) => {
    const nextEnabled = next.acesso_nexus ?? acessoNexus;
    const nextIds = normalizeNexusProjectIds(next.nexus_projetos_ids ?? normalizedIds);
    const nextSimId =
      next.turma_simulados_nexus_id !== undefined
        ? next.turma_simulados_nexus_id
        : turmaSimuladosNexusId;
    const nextMode: NexusAccessMode = next.nexusAccessMode ?? effectiveMode;
    const nextUpsellProductId =
      next.nexusUpsellProductId !== undefined
        ? next.nexusUpsellProductId
        : nexusUpsellProductId;
    const nextExcludeFromFreePass =
      next.nexusExcludeFromFreePass !== undefined
        ? next.nexusExcludeFromFreePass
        : Boolean(nexusExcludeFromFreePass);
    const nextVslUrl =
      next.nexusVslPandaUrl !== undefined ? next.nexusVslPandaUrl : nexusVslPandaUrl;

    onChange({
      acesso_nexus: nextEnabled,
      nexus_projetos_ids: nextEnabled ? nextIds : [],
      turma_simulados_nexus_id: nextEnabled && nextSimId ? nextSimId : null,
      nexusAccessMode: nextEnabled ? nextMode : 'included',
      nexusUpsellProductId: nextEnabled ? nextUpsellProductId || null : null,
      nexusExcludeFromFreePass: nextEnabled ? nextExcludeFromFreePass : false,
      nexusVslPandaUrl: nextEnabled ? nextVslUrl ?? null : null,
    });
  };

  const handleToggleEnabled = () => {
    const nextEnabled = !acessoNexus;
    emitChange({ acesso_nexus: nextEnabled });
  };

  const handleToggleProjectId = (projectId: number) => {
    const nextIds = normalizedIds.includes(projectId)
      ? normalizedIds.filter((id) => id !== projectId)
      : [...normalizedIds, projectId].sort((a, b) => a - b);

    emitChange({ nexus_projetos_ids: nextIds });
  };

  const handleAddCustomProjectId = () => {
    const parsed = Number(customProjectId.trim());
    if (!Number.isInteger(parsed) || parsed <= 0) {
      toast.error('Informe um ID numérico inteiro positivo válido para o projeto NEXUS.');
      return;
    }
    if (!normalizedIds.includes(parsed)) {
      emitChange({ nexus_projetos_ids: [...normalizedIds, parsed].sort((a, b) => a - b) });
    }
    setCustomProjectId('');
  };

  return (
    <div
      className={`bg-[#0C0D10] p-5 rounded-[14px] border border-white/[0.08] space-y-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] ${className}`}
    >
      {/* Cabeçalho e Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-emerald-500/10 border border-emerald-500/25 rounded-lg text-emerald-400 shrink-0">
            <Sparkles size={16} />
          </div>
          <div>
            <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[#71717A] block">
              INTEGRAÇÃO // ASSISTENTE NEXUS
            </span>
            <h3 className="text-[#F4F4F5] font-bold text-sm tracking-[-0.015em] mt-0.5">
              Integração Assistente NEXUS
            </h3>
            <p className="text-[#A1A1AA] text-[11px] mt-0.5 leading-relaxed">
              Habilita a aba Assistente NEXUS com acesso SSO automático dentro deste recurso na Área do Aluno.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={acessoNexus}
          onClick={handleToggleEnabled}
          className="flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2 rounded-[10px] bg-[#12141A] border border-white/[0.12] hover:border-white/[0.2] transition-colors shrink-0"
        >
          <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#E4E4E7] text-left">
            {acessoNexus ? 'Ativado' : 'Desativado'}
          </span>
          <span
            className={`relative inline-flex h-5 w-10 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
              acessoNexus ? 'bg-red-600' : 'bg-zinc-800'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-200 ease-in-out ${
                acessoNexus ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </span>
        </button>
      </div>

      {acessoNexus && (
        <div className="space-y-5 pt-4 border-t border-white/[0.08] animate-in fade-in duration-200">
          {/* Seleção de Projetos NEXUS */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em]">
                Projetos do NEXUS Liberados (IDs)
              </label>
              <span className="text-[10px] font-mono font-bold text-[#71717A] uppercase tabular-nums">
                {normalizedIds.length}{' '}
                {normalizedIds.length === 1 ? 'selecionado' : 'selecionados'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {NEXUS_PRESET_PROJECTS.map((proj) => {
                const isSelected = normalizedIds.includes(proj.id);
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => handleToggleProjectId(proj.id)}
                    className={`flex items-center justify-between gap-2.5 p-3 rounded-[10px] border text-left transition-all ${
                      isSelected
                        ? 'bg-red-600/10 border-red-500/45 text-[#F4F4F5]'
                        : 'bg-[#12141A] border-white/[0.08] text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-mono font-bold text-red-400 block tabular-nums">
                        ID {proj.id}
                      </span>
                      <span className="text-xs font-semibold block truncate">{proj.label}</span>
                    </div>
                    <div
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'bg-[#0C0D10] border-white/[0.14] text-transparent'
                      }`}
                    >
                      <Check size={11} />
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Campo para adicionar outro ID numérico */}
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="number"
                min="1"
                step="1"
                value={customProjectId}
                onChange={(e) => setCustomProjectId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomProjectId();
                  }
                }}
                placeholder="Outro ID numérico do projeto NEXUS (ex: 7)"
                className="flex-1 bg-[#12141A] border border-white/[0.08] rounded-[10px] px-3.5 py-2.5 text-xs font-mono text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-red-500/70 transition-colors"
              />
              <button
                type="button"
                onClick={handleAddCustomProjectId}
                className="z-btn-secondary !min-h-[38px] text-[11px] uppercase tracking-wider shrink-0"
              >
                <Plus size={13} />
                Adicionar ID
              </button>
            </div>

            {/* Chips dos IDs selecionados */}
            {normalizedIds.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {normalizedIds.map((projId) => (
                  <div
                    key={projId}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#12141A] border border-white/[0.1] text-[11px] text-[#F4F4F5] font-medium tabular-nums"
                  >
                    <span>{getNexusProjectLabel(projId)}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleProjectId(projId)}
                      className="text-[#71717A] hover:text-red-400 transition-colors"
                      title="Remover projeto"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Modo de Acesso / Monetização do Assistente NEXUS */}
          <div className="pt-4 border-t border-white/[0.08] space-y-3">
            <div>
              <label className="block text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em]">
                Modelo de Acesso do Assistente NEXUS
              </label>
              <p className="text-[11px] text-[#71717A] mt-0.5">
                Defina se o Assistente Nexus é incluso para todos os alunos deste recurso ou ofertado como adicional pago.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Opção 1: Incluso na Turma */}
              <button
                type="button"
                onClick={() => emitChange({ nexusAccessMode: 'included' })}
                className={`p-3.5 rounded-[12px] border text-left transition-all flex items-start gap-3 ${
                  effectiveMode === 'included'
                    ? 'bg-[#12141A] border-emerald-500/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'bg-[#0C0D10] border-white/[0.08] hover:border-white/[0.16]'
                }`}
              >
                <div
                  className={`p-2 rounded-lg border shrink-0 mt-0.5 ${
                    effectiveMode === 'included'
                      ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                      : 'bg-[#12141A] border-white/[0.08] text-[#71717A]'
                  }`}
                >
                  <CheckCircle2 size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#F4F4F5] block">
                    Incluso na Turma
                  </span>
                  <span className="text-[11px] text-[#A1A1AA] leading-relaxed block mt-0.5">
                    Liberado para todos os alunos ativos deste recurso (padrão).
                  </span>
                </div>
              </button>

              {/* Opção 2: Upsell / Adicional Pago */}
              <button
                type="button"
                onClick={() => emitChange({ nexusAccessMode: 'upsell' })}
                className={`p-3.5 rounded-[12px] border text-left transition-all flex items-start gap-3 ${
                  effectiveMode === 'upsell'
                    ? 'bg-[#12141A] border-red-500/50 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'bg-[#0C0D10] border-white/[0.08] hover:border-white/[0.16]'
                }`}
              >
                <div
                  className={`p-2 rounded-lg border shrink-0 mt-0.5 ${
                    effectiveMode === 'upsell'
                      ? 'bg-red-600/15 border-red-500/35 text-red-400'
                      : 'bg-[#12141A] border-white/[0.08] text-[#71717A]'
                  }`}
                >
                  <Lock size={15} />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-bold text-[#F4F4F5] block">
                    Upsell / Adicional Pago
                  </span>
                  <span className="text-[11px] text-[#A1A1AA] leading-relaxed block mt-0.5">
                    Visível com cadeado para o aluno e desbloqueado após compra.
                  </span>
                </div>
              </button>
            </div>

            {/* Bloco .z-surface exclusivo do modo Upsell */}
            {effectiveMode === 'upsell' && (
              <div className="z-surface border border-white/[0.1] rounded-[12px] p-4 sm:p-5 space-y-5 animate-in fade-in duration-200">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#A1A1AA]">
                    MONETIZAÇÃO // CONFIGURAÇÃO DE UPSELL
                  </span>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-red-400">
                    ADDON_NEXUS
                  </span>
                </div>

                {/* 1. Seletor de Produto ADDON_NEXUS */}
                <div className="space-y-2">
                  <label className="block text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em]">
                    Produto Adicional Assistente Nexus (Checkout Pagar.me)
                  </label>

                  {loadingAddons ? (
                    <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-[10px] bg-[#0C0D10] border border-white/[0.08] text-xs text-[#A1A1AA]">
                      <Loader2 size={14} className="animate-spin text-red-500" />
                      <span>Carregando produtos ativos do tipo Adicional Assistente Nexus...</span>
                    </div>
                  ) : (
                    <select
                      value={nexusUpsellProductId || ''}
                      onChange={(e) =>
                        emitChange({ nexusUpsellProductId: e.target.value || null })
                      }
                      className="w-full bg-[#0C0D10] border border-white/[0.1] rounded-[10px] px-3.5 py-2.5 text-xs font-semibold text-[#F4F4F5] focus:outline-none focus:border-red-500/70 transition-colors"
                    >
                      <option value="">-- Selecione um produto Adicional Assistente Nexus --</option>
                      {addonProducts.map((prod) => {
                        const summary = getProductSummary(prod);
                        const daysLabel = summary.isIndeterminate
                          ? 'Vitalício'
                          : `${summary.accessDays} dias`;
                        return (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} — {formatCurrencyBRL(summary.price)} ({daysLabel})
                          </option>
                        );
                      })}
                    </select>
                  )}

                  {!loadingAddons && addonsLoaded && addonProducts.length === 0 && (
                    <div className="flex items-start gap-2.5 p-3 rounded-[10px] bg-amber-500/10 border border-amber-500/25 text-amber-300">
                      <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                      <p className="text-[11px] leading-relaxed">
                        Nenhum produto ativo do tipo <strong>Adicional Assistente Nexus</strong> encontrado. Cadastre um produto na <strong>Área Comercial → Produtos</strong> selecionando o tipo &quot;Adicional Assistente Nexus&quot;.
                      </p>
                    </div>
                  )}

                  {!loadingAddons &&
                    addonsLoaded &&
                    nexusUpsellProductId &&
                    !selectedAddonProduct && (
                      <div className="flex items-start gap-2.5 p-3 rounded-[10px] bg-amber-500/10 border border-amber-500/25 text-amber-300">
                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                        <p className="text-[11px] leading-relaxed">
                          O produto vinculado anteriormente está inativo ou foi removido. Selecione um produto ativo acima.
                        </p>
                      </div>
                    )}

                  {selectedAddonProduct && selectedAddonSummary && (
                    <div className="grid grid-cols-3 gap-2.5 p-3 rounded-[10px] bg-[#0C0D10] border border-white/[0.08]">
                      <div>
                        <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#71717A] block">
                          Preço Padrão
                        </span>
                        <span className="text-xs font-bold text-[#F4F4F5] tabular-nums mt-0.5 block">
                          {formatCurrencyBRL(selectedAddonSummary.price)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#71717A] block">
                          Prazo de Acesso
                        </span>
                        <span className="text-xs font-bold text-emerald-400 tabular-nums mt-0.5 block">
                          {selectedAddonSummary.isIndeterminate
                            ? 'Vitalício'
                            : `${selectedAddonSummary.accessDays} dias`}
                        </span>
                      </div>
                      <div>
                        <span className="text-[9px] font-mono uppercase tracking-[0.14em] text-[#71717A] block">
                          Checkout / Split
                        </span>
                        <span className="text-xs font-bold text-[#E4E4E7] tabular-nums mt-0.5 block">
                          {selectedAddonSummary.offersCount}{' '}
                          {selectedAddonSummary.offersCount === 1 ? 'oferta' : 'ofertas'}
                          {selectedAddonSummary.splitCount > 0
                            ? ` • ${selectedAddonSummary.splitCount} split`
                            : ''}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. Excluir do Free Pass */}
                <div className="p-3.5 rounded-[10px] bg-[#0C0D10] border border-white/[0.08] flex items-start justify-between gap-4">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ShieldAlert
                      size={15}
                      className={`shrink-0 mt-0.5 ${
                        nexusExcludeFromFreePass ? 'text-amber-400' : 'text-[#71717A]'
                      }`}
                    />
                    <div>
                      <span className="text-xs font-bold text-[#F4F4F5] block">
                        Excluir do Free Pass
                      </span>
                      <p className="text-[11px] text-[#A1A1AA] leading-relaxed mt-0.5">
                        {nexusExcludeFromFreePass
                          ? 'Ativado: mesmo alunos com Free Pass ativo precisarão comprar o adicional ou receber liberação manual.'
                          : 'Desativado (padrão): alunos com Free Pass ativo terão o Assistente Nexus liberado automaticamente.'}
                      </p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
                    <input
                      type="checkbox"
                      checked={Boolean(nexusExcludeFromFreePass)}
                      onChange={(e) =>
                        emitChange({ nexusExcludeFromFreePass: e.target.checked })
                      }
                      className="sr-only peer"
                    />
                    <div className="w-10 h-5 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-5 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
                  </label>
                </div>

                {/* 3. Vídeo VSL de Apresentação (Panda Video) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em] flex items-center gap-1.5">
                      <Video size={13} className="text-[#A1A1AA]" />
                      Vídeo VSL de Apresentação (Panda Video)
                    </label>
                    {vslInputValue.trim() && resolvedPanda.isValid && (
                      <button
                        type="button"
                        onClick={() => setShowVslPreview((prev) => !prev)}
                        className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400 hover:text-emerald-300 transition-colors"
                      >
                        {showVslPreview ? <EyeOff size={12} /> : <Eye size={12} />}
                        {showVslPreview ? 'Ocultar Preview' : 'Ver Preview'}
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={vslInputValue}
                    onChange={(e) =>
                      emitChange({ nexusVslPandaUrl: e.target.value })
                    }
                    placeholder="Cole a URL embed do Panda Video ou o ID do vídeo..."
                    className="w-full bg-[#0C0D10] border border-white/[0.1] rounded-[10px] px-3.5 py-2.5 text-xs font-mono text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-red-500/70 transition-colors"
                  />

                  {!vslInputValue.trim() ? (
                    <p className="text-[11px] text-[#71717A]">
                      Opcional: aceita link HTTPS do player Panda Video (ex.:{' '}
                      <span className="font-mono text-[#A1A1AA]">
                        https://player-...pandavideo.com.br/embed/?v=...
                      </span>
                      ) ou apenas o ID do vídeo.
                    </p>
                  ) : resolvedPanda.isValid ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 size={14} className="text-emerald-400 shrink-0" />
                          <span className="text-[11px] font-medium text-emerald-300 truncate">
                            Vídeo Panda válido
                            {resolvedPanda.videoId ? ` • ID: ${resolvedPanda.videoId}` : ''}
                          </span>
                        </div>
                      </div>

                      {showVslPreview && resolvedPanda.embedUrl && (
                        <div className="rounded-[10px] overflow-hidden border border-white/[0.12] bg-black aspect-video">
                          <iframe
                            src={resolvedPanda.embedUrl}
                            title="Preview VSL Assistente Nexus"
                            className="w-full h-full border-0"
                            allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                            allowFullScreen
                            referrerPolicy="no-referrer"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/25">
                      <AlertTriangle size={14} className="text-red-400 shrink-0" />
                      <span className="text-[11px] font-medium text-red-300">
                        Link ou ID do Panda Video inválido. Use uma URL HTTPS oficial do Panda Video ou o ID do vídeo.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Turma de Simulados de Nivelamento (Opcional) */}
          <div className="pt-4 border-t border-white/[0.08] space-y-1.5">
            <label className="block text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em]">
              Turma de Simulados de Nivelamento NEXUS (Opcional)
            </label>
            <select
              value={turmaSimuladosNexusId || ''}
              onChange={(e) =>
                emitChange({ turma_simulados_nexus_id: e.target.value || null })
              }
              className="w-full bg-[#12141A] border border-white/[0.08] rounded-[10px] px-3.5 py-2.5 text-xs font-semibold text-[#F4F4F5] focus:outline-none focus:border-red-500/70 transition-colors uppercase"
            >
              <option value="">-- Nenhuma Turma Vinculada --</option>
              {effectiveSimClasses.map((sim) => (
                <option key={sim.id} value={sim.id}>
                  {sim.title}
                  {sim.organization ? ` (${sim.organization})` : ''}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-[#71717A]">
              Opcional: vincule a Turma de Simulados do portal que contém o Simulado de Nivelamento deste recurso.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

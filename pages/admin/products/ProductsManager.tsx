import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  Image as ImageIcon,
  Copy,
  Check,
  Link2,
  X,
  Users,
  Package,
  AlertTriangle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Product, PRODUCT_TYPE_LABELS } from '../../../types/product';
import { getProducts, deleteProduct } from '../../../services/productService';
import ProductFormModal from './ProductFormModal';
import { presentialEventService } from '../../../services/presentialEventService';
import { PresentialEvent } from '../../../types/presentialEvent';
import { useAuth } from '../../../contexts/AuthContext';

const PRODUCT_TYPE_TABS = [
  { id: 'ALL', label: 'Todos' },
  { id: 'COMBO', label: 'Combo' },
  { id: 'PLANO', label: 'Plano' },
  { id: 'TURMA_ONLINE', label: 'Turma Online' },
  { id: 'CURSO_ISOLADO', label: 'Curso Isolado' },
  { id: 'SIMULADO', label: 'Simulado' },
  { id: 'EVENTO', label: 'Evento ao Vivo' },
  { id: 'EVENTO_PRESENCIAL', label: 'Evento Presencial' },
  { id: 'ADDON_NEXUS', label: 'Adicional Nexus' }
] as const;

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
});

export default function ProductsManager() {
  const [products, setProducts] = useState<Product[]>([]);
  const [events, setEvents] = useState<Record<string, PresentialEvent>>({});
  const [registrationsCounts, setRegistrationsCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState<'active' | 'inactive'>('active');
  const [selectedTypeTab, setSelectedTypeTab] = useState<string>('ALL');
  const [isFormView, setIsFormView] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [isWebhookOpen, setIsWebhookOpen] = useState(false);
  const [copiedPagarme, setCopiedPagarme] = useState(false);
  const [copiedGatewayId, setCopiedGatewayId] = useState<string | null>(null);

  const { currentUser, userRole } = useAuth();
  const isAdmin = userRole === 'ADMIN';

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pagarmeWebhookUrl = `${origin}/api/webhooks/pagarme`;

  const handleCopyPagarme = () => {
    navigator.clipboard.writeText(pagarmeWebhookUrl);
    setCopiedPagarme(true);
    setTimeout(() => setCopiedPagarme(false), 2000);
  };

  const handleCopyGatewayId = (gatewayId: string) => {
    if (!gatewayId) return;
    navigator.clipboard.writeText(gatewayId);
    setCopiedGatewayId(gatewayId);
    setTimeout(() => setCopiedGatewayId((prev) => (prev === gatewayId ? null : prev)), 1800);
  };

  const loadProducts = useCallback(async () => {
    try {
      setLoading(true);
      const [data, allEvents] = await Promise.all([
        getProducts(),
        presentialEventService.getEvents()
      ]);

      const eventsMap: Record<string, PresentialEvent> = {};
      allEvents.forEach((e) => {
        if (e.id) eventsMap[e.id] = e;
      });
      setEvents(eventsMap);

      const counts: Record<string, number> = {};
      await Promise.all(
        allEvents.map(async (e) => {
          if (e.id) {
            const regs = await presentialEventService.getRegistrationsByEvent(e.id);
            counts[e.id] = regs.length;
          }
        })
      );
      setRegistrationsCounts(counts);

      // Filtro de Role: Coprodutor vê apenas seus produtos. Admin e Vendedor veem tudo.
      let filteredData = data;
      if (userRole === 'COPRODUTOR' && currentUser) {
        filteredData = data.filter((p) => {
          const userUid = currentUser.uid;
          const userEmail = currentUser.email?.toLowerCase();

          const inTopLevel = (p.coproduction || []).some(
            (cp: Record<string, unknown>) =>
              (cp.coproducerId || cp.userId || cp.id || cp.uid) === userUid ||
              (userEmail &&
                String(cp.coproducerEmail || cp.email || '').toLowerCase() === userEmail)
          );

          const inOffers = (p.offers || []).some((off: Record<string, unknown>) => {
            const offerCopros = (off.coproducers || off.coproduction || []) as Record<
              string,
              unknown
            >[];
            return offerCopros.some(
              (cp) =>
                (cp.coproducerId || cp.userId || cp.id || cp.uid) === userUid ||
                (userEmail &&
                  String(cp.coproducerEmail || cp.email || '').toLowerCase() === userEmail)
            );
          });

          return inTopLevel || inOffers;
        });
      }

      setProducts(filteredData);
    } catch (error) {
      console.error('Failed to load products:', error);
    } finally {
      setLoading(false);
    }
  }, [currentUser, userRole]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleEdit = (product: Product) => {
    setSelectedProduct(product);
    setIsFormView(true);
  };

  const handleOpenDelete = (product: Product) => {
    setDeleteError(null);
    setProductToDelete(product);
  };

  const confirmDelete = async () => {
    if (!productToDelete?.id) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteProduct(productToDelete.id);
      setProducts((prev) => prev.filter((p) => p.id !== productToDelete.id));
      setProductToDelete(null);
    } catch (error) {
      console.error('Erro ao excluir produto:', error);
      setDeleteError('Não foi possível excluir o produto. Tente novamente.');
    } finally {
      setIsDeleting(false);
    }
  };

  const activeProductsCount = useMemo(
    () => products.filter((p) => p.active !== false).length,
    [products]
  );

  const inactiveProductsCount = useMemo(
    () => products.filter((p) => p.active === false).length,
    [products]
  );

  const statusScopedProducts = useMemo(
    () =>
      products.filter((product) =>
        activeTab === 'active' ? product.active !== false : product.active === false
      ),
    [products, activeTab]
  );

  const typeCounts = useMemo(() => {
    const counts: Record<string, number> = { ALL: statusScopedProducts.length };
    statusScopedProducts.forEach((p) => {
      counts[p.type] = (counts[p.type] || 0) + 1;
    });
    return counts;
  }, [statusScopedProducts]);

  const currentTabProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return statusScopedProducts.filter((product) => {
      const matchesType = selectedTypeTab === 'ALL' || product.type === selectedTypeTab;
      if (!matchesType) return false;
      if (!query) return true;
      const name = (product.name || '').toLowerCase();
      const gatewayId = (product.gatewayId || '').toLowerCase();
      return name.includes(query) || gatewayId.includes(query);
    });
  }, [statusScopedProducts, selectedTypeTab, searchTerm]);

  const generalProducts = useMemo(
    () => currentTabProducts.filter((p) => p.type !== 'EVENTO_PRESENCIAL'),
    [currentTabProducts]
  );

  const presentialEventProducts = useMemo(
    () => currentTabProducts.filter((p) => p.type === 'EVENTO_PRESENCIAL'),
    [currentTabProducts]
  );

  const hasActiveFilters = searchTerm.trim().length > 0 || selectedTypeTab !== 'ALL';
  const showGeneralTable = selectedTypeTab !== 'EVENTO_PRESENCIAL';
  const showPresentialTable =
    selectedTypeTab === 'EVENTO_PRESENCIAL' ||
    (selectedTypeTab === 'ALL' && presentialEventProducts.length > 0);

  if (isFormView) {
    return (
      <ProductFormModal
        product={selectedProduct}
        onClose={() => setIsFormView(false)}
        onSave={() => {
          setIsFormView(false);
          loadProducts();
        }}
      />
    );
  }

  return (
    <div className="space-y-5 pb-12 text-[#F4F4F5]">
      {/* 1. CABEÇALHO EDITORIAL + AÇÕES COMPACTAS (ACENTO RARO APENAS NO CTA PRINCIPAL) */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-1">
        <div className="space-y-1">
          <span className="z-kicker block">Comercial · Catálogo</span>
          <h1 className="text-2xl md:text-[28px] font-bold text-[#F4F4F5] tracking-[-0.025em] leading-tight">
            Produtos
          </h1>
          <p className="text-xs md:text-[13px] text-[#A1A1AA] z-num">
            {activeProductsCount} {activeProductsCount === 1 ? 'ativo' : 'ativos'}
            <span className="mx-2 text-white/20" aria-hidden="true">·</span>
            <span className="text-[#71717A]">
              {inactiveProductsCount} {inactiveProductsCount === 1 ? 'inativo' : 'inativos'}
            </span>
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Webhook Pagar.me recolhido em botão tático + popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsWebhookOpen((prev) => !prev)}
                className={`z-btn-secondary !min-h-[40px] !px-3.5 ${
                  isWebhookOpen ? '!border-white/25 !bg-[#181B22] !text-[#F4F4F5]' : ''
                }`}
              >
                <Link2 className="w-3.5 h-3.5 text-[#A1A1AA]" />
                <span>Webhook Pagar.me</span>
              </button>

              <AnimatePresence>
                {isWebhookOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setIsWebhookOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 6, scale: 0.98 }}
                      transition={{ duration: 0.14 }}
                      className="absolute right-0 mt-2 w-[360px] sm:w-[460px] max-w-[calc(100vw-2rem)] bg-[#12141A]/95 backdrop-blur-xl border border-white/[0.12] rounded-[14px] shadow-[0_20px_50px_-16px_rgba(0,0,0,0.9)] z-50 p-4 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <span className="z-kicker block">Integração de Checkout</span>
                          <h3 className="text-sm font-semibold text-[#F4F4F5] mt-0.5">
                            URL do Webhook Pagar.me
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => setIsWebhookOpen(false)}
                          aria-label="Fechar painel do webhook"
                          className="p-1 rounded-md text-[#71717A] hover:text-[#F4F4F5] hover:bg-white/[0.06] transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        Cole esta URL no painel da Pagar.me para ativar a liberação automática via
                        cartão de crédito e PIX.
                      </p>

                      <div className="flex items-center gap-2 bg-[#0C0D10] border border-white/[0.08] rounded-[10px] p-1.5">
                        <code className="text-xs text-[#E4E4E7] px-2 truncate flex-1 select-all font-mono">
                          {pagarmeWebhookUrl}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyPagarme}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors shrink-0 ${
                            copiedPagarme
                              ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                              : 'bg-[#181B22] hover:bg-[#222630] text-[#F4F4F5] border border-white/[0.12]'
                          }`}
                        >
                          {copiedPagarme ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedPagarme ? 'Copiado' : 'Copiar'}</span>
                        </button>
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedProduct(null);
                setIsFormView(true);
              }}
              className="z-btn-primary !min-h-[40px] !px-4"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Produto</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. CONTAINER UNIFICADO DO CATÁLOGO (STATUS + BUSCA + ABAS DE CATEGORIA + TABELA) */}
      <div className="z-card overflow-hidden">
        {/* Linha 1: Controle Segmentado Ativos/Inativos + Campo de Busca Largo */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 bg-[#12141A] p-1 rounded-[10px] border border-white/[0.08] self-start">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className={`h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-2 ${
                activeTab === 'active'
                  ? 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <span>Ativos</span>
              <span
                className={`z-num font-mono text-[11px] ${
                  activeTab === 'active' ? 'text-[#10B981]' : 'text-[#71717A]'
                }`}
              >
                {activeProductsCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('inactive')}
              className={`h-8 px-3.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors flex items-center gap-2 ${
                activeTab === 'inactive'
                  ? 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <span>Inativos</span>
              <span
                className={`z-num font-mono text-[11px] ${
                  activeTab === 'inactive' ? 'text-[#F4F4F5]' : 'text-[#71717A]'
                }`}
              >
                {inactiveProductsCount}
              </span>
            </button>
          </div>

          <div className="relative w-full md:w-80 lg:w-96">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Buscar por nome do produto ou Link ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 bg-[#12141A] border border-white/[0.1] hover:border-white/[0.18] focus:border-white/[0.26] rounded-[10px] pl-10 pr-9 text-xs md:text-[13px] text-[#F4F4F5] placeholder:text-[#71717A] outline-none transition-colors"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                aria-label="Limpar busca"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#F4F4F5] transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Linha 2: Abas horizontais limpas de Tipo de Produto (zero pílulas pesadas) */}
        <div className="px-5 border-b border-white/[0.08] bg-[#0C0D10] overflow-x-auto z-scrollbar">
          <div className="flex items-center gap-1 min-w-max">
            {PRODUCT_TYPE_TABS.map((tab) => {
              const count = typeCounts[tab.id] || 0;
              const isSelected = selectedTypeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedTypeTab(tab.id)}
                  className={`relative px-3 py-3 text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors ${
                    isSelected
                      ? 'text-[#F4F4F5]'
                      : 'text-[#71717A] hover:text-[#E4E4E7]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`z-num font-mono text-[11px] ${
                      isSelected
                        ? tab.id === 'ADDON_NEXUS'
                          ? 'text-[#10B981]'
                          : 'text-[#A1A1AA]'
                        : 'text-[#52525B]'
                    }`}
                  >
                    {count}
                  </span>
                  {isSelected && (
                    <span
                      className={`absolute inset-x-2 bottom-0 h-[2px] rounded-full ${
                        tab.id === 'ADDON_NEXUS' ? 'bg-[#10B981]' : 'bg-[#F4F4F5]'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tabela Principal de Produtos Gerais */}
        {showGeneralTable && (
          <div className="overflow-x-auto z-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#0C0D10]">
                  <th className="px-6 py-3.5 z-kicker font-semibold">Produto</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold">Tipo</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold">Link ID</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold text-right">Preço</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold text-right">Acesso</th>
                  {isAdmin && (
                    <th className="px-6 py-3.5 z-kicker font-semibold text-right">Ações</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {loading ? (
                  Array.from({ length: 5 }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="animate-pulse">
                      <td className="px-6 py-3">
                        <div className="flex items-center gap-3.5">
                          <div className="w-10 h-14 rounded-md bg-white/[0.06] shrink-0" />
                          <div className="space-y-2 flex-1 max-w-[280px]">
                            <div className="h-3.5 w-3/4 rounded bg-white/[0.08]" />
                            <div className="h-2.5 w-1/3 rounded bg-white/[0.05]" />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3 w-20 rounded bg-white/[0.06]" />
                      </td>
                      <td className="px-4 py-3">
                        <div className="h-3 w-16 rounded bg-white/[0.06]" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="h-3.5 w-20 rounded bg-white/[0.08] ml-auto" />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="h-3 w-16 rounded bg-white/[0.06] ml-auto" />
                      </td>
                      {isAdmin && (
                        <td className="px-6 py-3 text-right">
                          <div className="h-7 w-16 rounded bg-white/[0.06] ml-auto" />
                        </td>
                      )}
                    </tr>
                  ))
                ) : generalProducts.length === 0 ? (
                  <tr>
                    <td colSpan={isAdmin ? 6 : 5} className="px-6 py-14 text-center">
                      <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                        <Package className="w-8 h-8 text-[#52525B] mb-3" strokeWidth={1.5} />
                        <p className="text-sm font-medium text-[#E4E4E7]">
                          Nenhum produto encontrado
                        </p>
                        <p className="text-xs text-[#71717A] mt-1">
                          {hasActiveFilters
                            ? 'Ajuste a busca ou selecione outra categoria para visualizar o catálogo.'
                            : activeTab === 'active'
                              ? 'Cadastre seu primeiro produto comercial para gerar links de checkout.'
                              : 'Não há produtos inativos no momento.'}
                        </p>
                        {hasActiveFilters ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchTerm('');
                              setSelectedTypeTab('ALL');
                            }}
                            className="z-btn-secondary !min-h-[36px] !px-3.5 mt-4"
                          >
                            Limpar filtros
                          </button>
                        ) : (
                          isAdmin &&
                          activeTab === 'active' && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedProduct(null);
                                setIsFormView(true);
                              }}
                              className="z-btn-primary !min-h-[36px] !px-4 mt-4"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Novo Produto</span>
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  generalProducts.map((product) => {
                    const defaultOffer =
                      product.offers?.find((o) => o.isDefault) || product.offers?.[0];
                    const displayPrice = defaultOffer?.price ?? product.price ?? 0;
                    const isIndeterminate =
                      defaultOffer?.accessType === 'indeterminate' ||
                      defaultOffer?.accessDays === null;
                    const accessDays = defaultOffer?.accessDays || product.accessDays || 365;
                    const isAddonNexus = product.type === 'ADDON_NEXUS';

                    return (
                      <tr key={product.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3.5 min-w-[240px]">
                            {product.coverUrl ? (
                              <img
                                src={product.coverUrl}
                                alt={product.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-14 min-w-[40px] object-cover rounded-md border border-white/[0.1] bg-[#12141A]"
                              />
                            ) : (
                              <div className="w-10 h-14 min-w-[40px] bg-[#12141A] rounded-md border border-white/[0.08] flex items-center justify-center text-[#52525B]">
                                <ImageIcon className="w-4 h-4" strokeWidth={1.6} />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-[13px] font-semibold text-[#F4F4F5] line-clamp-2 leading-snug"
                                title={product.name}
                              >
                                {product.name}
                              </p>
                              {product.active === false && (
                                <span className="block text-[11px] font-medium text-[#EF4444] mt-0.5">
                                  Inativo · Suspenso
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              isAddonNexus ? 'text-[#10B981]' : 'text-[#A1A1AA]'
                            }`}
                          >
                            {PRODUCT_TYPE_LABELS[product.type] || product.type}
                          </span>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {product.gatewayId ? (
                            <button
                              type="button"
                              onClick={() => handleCopyGatewayId(product.gatewayId)}
                              title="Copiar Link ID"
                              className="inline-flex items-center gap-1.5 font-mono text-xs text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
                            >
                              <span className="truncate max-w-[140px]">{product.gatewayId}</span>
                              {copiedGatewayId === product.gatewayId ? (
                                <Check className="w-3 h-3 text-[#10B981] shrink-0" />
                              ) : (
                                <Copy className="w-3 h-3 text-[#52525B] shrink-0" />
                              )}
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-[#52525B]">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span className="z-num text-[13px] font-semibold text-[#F4F4F5]">
                            {currencyFormatter.format(displayPrice)}
                          </span>
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {isIndeterminate ? (
                            <span className="text-xs font-medium text-[#10B981]">
                              Indeterminado
                            </span>
                          ) : (
                            <span className="z-num text-xs font-medium text-[#A1A1AA]">
                              {accessDays} dias
                            </span>
                          )}
                        </td>

                        {isAdmin && (
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleEdit(product)}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.08] transition-colors"
                                title="Editar produto"
                                aria-label={`Editar ${product.name}`}
                              >
                                <Edit2 className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDelete(product)}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#71717A] hover:text-[#EF4444] hover:bg-[#DC2626]/10 transition-colors"
                                title="Excluir produto"
                                aria-label={`Excluir ${product.name}`}
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. SEÇÃO DE EVENTOS PRESENCIAIS (EXIBIDA SOMENTE QUANDO HÁ ITENS OU NA ABA EVENTO PRESENCIAL) */}
      {showPresentialTable && (
        <div className="z-card overflow-hidden">
          <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
            <div>
              <span className="z-kicker block">Ingressos & Lotes</span>
              <h2 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em] mt-0.5">
                Produtos de Eventos Presenciais
              </h2>
            </div>
            <span className="z-num font-mono text-xs text-[#71717A]">
              {presentialEventProducts.length}{' '}
              {presentialEventProducts.length === 1 ? 'evento' : 'eventos'}
            </span>
          </div>

          <div className="overflow-x-auto z-scrollbar">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-[#0C0D10]">
                  <th className="px-6 py-3.5 z-kicker font-semibold">Evento</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold">Link ID</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold text-right">Preço</th>
                  <th className="px-4 py-3.5 z-kicker font-semibold">Ingressos</th>
                  {isAdmin && (
                    <th className="px-6 py-3.5 z-kicker font-semibold text-right">Ações</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {loading ? (
                  <tr className="animate-pulse">
                    <td colSpan={isAdmin ? 5 : 4} className="px-6 py-8 text-center text-xs text-[#71717A]">
                      Carregando eventos presenciais...
                    </td>
                  </tr>
                ) : presentialEventProducts.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 5 : 4}
                      className="px-6 py-12 text-center text-xs text-[#71717A]"
                    >
                      Nenhum produto de evento presencial encontrado para este filtro.
                    </td>
                  </tr>
                ) : (
                  presentialEventProducts.map((product) => {
                    const eventId = product.linkedResources?.presentialEvents?.[0];
                    const event = eventId ? events[eventId] : null;
                    const sold = eventId ? registrationsCounts[eventId] || 0 : 0;
                    const total = event?.totalTickets || 0;
                    const available = Math.max(0, total - sold);
                    const soldPercent = total > 0 ? Math.min(100, (sold / total) * 100) : 0;

                    const defaultOffer =
                      product.offers?.find((o) => o.isDefault) || product.offers?.[0];
                    let activePrice = defaultOffer?.price || product.price || 0;

                    if (event && event.useLots && defaultOffer?.lotPrices) {
                      const activeLotId = presentialEventService.getActiveLot(event, sold);
                      if (activeLotId && defaultOffer.lotPrices[activeLotId]) {
                        activePrice = defaultOffer.lotPrices[activeLotId];
                      }
                    }

                    return (
                      <tr key={product.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="px-6 py-3">
                          <div className="flex items-center gap-3.5 min-w-[240px]">
                            {product.coverUrl ? (
                              <img
                                src={product.coverUrl}
                                alt={product.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-14 min-w-[40px] object-cover rounded-md border border-white/[0.1] bg-[#12141A]"
                              />
                            ) : (
                              <div className="w-10 h-14 min-w-[40px] bg-[#12141A] rounded-md border border-white/[0.08] flex items-center justify-center text-[#52525B]">
                                <ImageIcon className="w-4 h-4" strokeWidth={1.6} />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p
                                className="text-[13px] font-semibold text-[#F4F4F5] line-clamp-2 leading-snug"
                                title={product.name}
                              >
                                {product.name}
                              </p>
                              {product.active === false && (
                                <span className="block text-[11px] font-medium text-[#EF4444] mt-0.5">
                                  Inativo · Suspenso
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {product.gatewayId ? (
                            <button
                              type="button"
                              onClick={() => handleCopyGatewayId(product.gatewayId)}
                              title="Copiar Link ID"
                              className="inline-flex items-center gap-1.5 font-mono text-xs text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
                            >
                              <span className="truncate max-w-[140px]">{product.gatewayId}</span>
                              {copiedGatewayId === product.gatewayId ? (
                                <Check className="w-3 h-3 text-[#10B981] shrink-0" />
                              ) : (
                                <Copy className="w-3 h-3 text-[#52525B] shrink-0" />
                              )}
                            </button>
                          ) : (
                            <span className="font-mono text-xs text-[#52525B]">—</span>
                          )}
                        </td>

                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="flex flex-col items-end">
                            <span className="z-num text-[13px] font-semibold text-[#F4F4F5]">
                              {currencyFormatter.format(activePrice)}
                            </span>
                            {event && event.useLots && (
                              <span className="text-[11px] font-medium text-[#F59E0B] mt-0.5">
                                Lote atual
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          {event ? (
                            <div className="flex flex-col gap-1.5 min-w-[140px]">
                              <div className="flex items-center justify-between gap-3 text-xs z-num">
                                <span className="inline-flex items-center gap-1.5 font-medium text-[#E4E4E7]">
                                  <Users className="w-3.5 h-3.5 text-[#71717A]" />
                                  {sold} vendidos
                                </span>
                                <span className="text-[11px] text-[#71717A]">
                                  {available} restam
                                </span>
                              </div>
                              <div className="w-full max-w-[160px] h-1 bg-white/[0.08] rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#DC2626] rounded-full transition-all duration-300"
                                  style={{ width: `${soldPercent}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-[#71717A]">Sem evento vinculado</span>
                          )}
                        </td>

                        {isAdmin && (
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleEdit(product)}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.08] transition-colors"
                                title="Editar produto"
                                aria-label={`Editar ${product.name}`}
                              >
                                <Edit2 className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenDelete(product)}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#71717A] hover:text-[#EF4444] hover:bg-[#DC2626]/10 transition-colors"
                                title="Excluir produto"
                                aria-label={`Excluir ${product.name}`}
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. MODAL DE CONFIRMAÇÃO DE EXCLUSÃO (ESTILO VIDRO ZHEUS) */}
      <AnimatePresence>
        {productToDelete && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => !isDeleting && setProductToDelete(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.16 }}
              onClick={(e) => e.stopPropagation()}
              className="z-glass w-full max-w-md p-6 space-y-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-[10px] bg-[#DC2626]/12 border border-[#DC2626]/25 flex items-center justify-center shrink-0 text-[#EF4444]">
                  <AlertTriangle className="w-4 h-4" strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <span className="z-kicker block">Ação Irreversível</span>
                  <h3 className="text-lg font-semibold text-[#F4F4F5] tracking-[-0.015em] mt-0.5">
                    Excluir produto?
                  </h3>
                </div>
              </div>

              <p className="text-xs md:text-[13px] text-[#A1A1AA] leading-relaxed">
                Tem certeza que deseja excluir{' '}
                <strong className="text-[#F4F4F5] font-semibold">{productToDelete.name}</strong>? O
                pacote será removido do catálogo comercial, mas os acessos dos alunos que já
                compraram serão mantidos.
              </p>

              {deleteError && (
                <p className="text-xs text-[#EF4444] bg-[#DC2626]/10 border border-[#DC2626]/25 rounded-lg px-3 py-2">
                  {deleteError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setProductToDelete(null)}
                  disabled={isDeleting}
                  className="z-btn-secondary !min-h-[38px] !px-4"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={isDeleting}
                  className="z-btn-primary !min-h-[38px] !px-4"
                >
                  {isDeleting ? 'Excluindo...' : 'Excluir Produto'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

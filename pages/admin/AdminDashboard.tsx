import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Package,
  Filter,
  Check,
  ChevronDown,
  X,
  Wallet,
  RefreshCw,
  Lock,
  Search,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import { motion, AnimatePresence } from 'motion/react';
import { collection, query, getDocs, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../../services/firebase';
import { getProducts } from '../../services/productService';
import { toPlainObject } from '../../services/firestoreUtils';
import { TictoProduct } from '../../types/product';
import { format, subDays, startOfDay, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface SalesReport {
  id: string;
  orderId: string;
  courseId: string;
  courseName: string;
  grossValue: number;
  gatewayFee: number;
  affiliatePart: number;
  coproductionPart: number;
  netCompanyValue: number;
  customerData?: {
    name: string;
    email: string;
    phone: string;
    cpf?: string;
  };
  createdAt: string;
}

const AdminDashboard: React.FC = () => {
  const [reports, setReports] = useState<SalesReport[]>([]);
  const [products, setProducts] = useState<TictoProduct[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [balance, setBalance] = useState<{
    available: number;
    waiting_funds: number;
    transferred?: number;
    recipient_name?: string;
  } | null>(null);
  const [loadingBalance, setLoadingBalance] = useState(false);

  // Filtros avançados para as transações detalhadas
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilterType, setDateFilterType] = useState<
    'all' | 'today' | '7days' | '30days' | '90days' | 'custom'
  >('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [pageSize, setPageSize] = useState<number | 'all'>(15);
  const [currentPage, setCurrentPage] = useState(1);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [productsData, reportsSnapshot] = await Promise.all([
        getProducts(),
        getDocs(query(collection(db, 'admin_sales_report'), orderBy('createdAt', 'desc')))
      ]);

      setProducts(productsData);
      setReports(
        reportsSnapshot.docs.map(
          (doc) =>
            toPlainObject({
              id: doc.id,
              ...doc.data()
            }) as SalesReport
        )
      );
    } catch (error) {
      console.error('Error fetching dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchBalance = async () => {
    setLoadingBalance(true);
    try {
      // 1. Tenta a rota /api/payments/pagarme/balance?recipientId=master
      let response = await fetch('/api/payments/pagarme/balance?recipientId=master');
      let data = response.ok ? await response.json() : null;

      // 2. Fallback: rota /api/payments/pagarme/balance/master
      if (!data || !data.success || !data.balance) {
        response = await fetch('/api/payments/pagarme/balance/master');
        if (response.ok) {
          data = await response.json();
        }
      }

      // 3. Fallback adicional com o ID de recebedor mestre da Insanus
      if (!data || !data.success || !data.balance) {
        response = await fetch(
          '/api/payments/pagarme/balance?recipientId=re_cmouicmz204gz0l9tyr4jkmut'
        );
        if (response.ok) {
          data = await response.json();
        }
      }

      if (data && data.success && data.balance) {
        setBalance(data.balance);
      }
    } catch (err) {
      console.error('Error fetching master balance:', err);
    } finally {
      setLoadingBalance(false);
    }
  };

  useEffect(() => {
    fetchData();
    fetchBalance();

    // Listen to changes in reports for real-time updates
    const unsubscribe = onSnapshot(
      query(collection(db, 'admin_sales_report'), orderBy('createdAt', 'desc')),
      (snap) => {
        setReports(
          snap.docs.map(
            (doc) =>
              toPlainObject({
                id: doc.id,
                ...doc.data()
              }) as SalesReport
          )
        );
      }
    );

    return () => unsubscribe();
  }, []);

  const calculateDeductions = useCallback(
    (report: SalesReport) => {
      const safeGatewayFee = Number(report.gatewayFee) || 0;
      let safeCoproductionPart = 0;
      let safeAffiliatePart = 0;

      const baseCalculo = report.grossValue - safeGatewayFee;

      const product = products.find((p) => p.id === report.courseId);
      if (product) {
        // Cálculo de afiliado (sempre sobre baseCalculo)
        if (Number(report.affiliatePart) > 0) {
          const affiliateP = Math.round((Number(report.affiliatePart) / report.grossValue) * 100);
          if (affiliateP > 0 && affiliateP <= 100) {
            safeAffiliatePart = Math.floor(baseCalculo * (affiliateP / 100));
          } else {
            safeAffiliatePart = Number(report.affiliatePart);
          }
        }

        // Cálculo de coprodução em cascata (sobre baseCalculo - affiliate)
        const coproducers = (product as any).coproduction || (product as any).coproducers || [];
        const totalCoproPercentage = coproducers.reduce(
          (acc: number, copro: any) => acc + (Number(copro.percentage) || 0),
          0
        );
        if (totalCoproPercentage > 0) {
          const remainderForCopro = baseCalculo - safeAffiliatePart;
          safeCoproductionPart = Math.floor(remainderForCopro * (totalCoproPercentage / 100));
        }
      }

      return {
        gatewayFee: safeGatewayFee,
        coproductionPart: safeCoproductionPart,
        affiliatePart: safeAffiliatePart,
        totalDeductions: safeGatewayFee + safeCoproductionPart + safeAffiliatePart,
        netCompanyValue: baseCalculo - safeCoproductionPart - safeAffiliatePart
      };
    },
    [products]
  );

  // Filtered reports based on selection
  const filteredReports = useMemo(() => {
    if (selectedProductIds.length === 0) return reports;
    return reports.filter((r) => selectedProductIds.includes(r.courseId));
  }, [reports, selectedProductIds]);

  // Filtrado por produtos selecionados e período de data selecionado
  const filteredReportsByDate = useMemo(() => {
    let result = reports;
    if (selectedProductIds.length > 0) {
      result = result.filter((r) => selectedProductIds.includes(r.courseId));
    }

    const now = new Date();
    const todayStart = startOfDay(now);

    if (dateFilterType === 'today') {
      result = result.filter((r) => parseISO(r.createdAt) >= todayStart);
    } else if (dateFilterType === '7days') {
      const limit = subDays(todayStart, 7);
      result = result.filter((r) => parseISO(r.createdAt) >= limit);
    } else if (dateFilterType === '30days') {
      const limit = subDays(todayStart, 30);
      result = result.filter((r) => parseISO(r.createdAt) >= limit);
    } else if (dateFilterType === '90days') {
      const limit = subDays(todayStart, 90);
      result = result.filter((r) => parseISO(r.createdAt) >= limit);
    } else if (dateFilterType === 'custom') {
      if (startDate) {
        const start = startOfDay(parseISO(startDate));
        result = result.filter((r) => parseISO(r.createdAt) >= start);
      }
      if (endDate) {
        const end = startOfDay(subDays(parseISO(endDate), -1));
        result = result.filter((r) => parseISO(r.createdAt) < end);
      }
    }
    return result;
  }, [reports, selectedProductIds, dateFilterType, startDate, endDate]);

  // Filtrado pelo termo de busca (Nome, e-mail, CPF, orderId ou nome do produto)
  const searchFilteredReports = useMemo(() => {
    if (!searchTerm.trim()) return filteredReportsByDate;

    const cleanSearch = searchTerm.toLowerCase().trim();
    const cleanSearchNumbers = cleanSearch.replace(/\D/g, '');

    return filteredReportsByDate.filter((r) => {
      const customerName = (r.customerData?.name || (r as any).customer?.name || '').toLowerCase();
      const customerEmail = (
        r.customerData?.email ||
        (r as any).customer?.email ||
        ''
      ).toLowerCase();
      const customerPhone = (
        r.customerData?.phone ||
        (r as any).customer?.phone ||
        ''
      ).replace(/\D/g, '');
      const customerCpf = (
        r.customerData?.cpf ||
        (r as any).customer?.document ||
        (r as any).customer?.document_number ||
        ''
      ).replace(/\D/g, '');
      const rOrderId = (r.orderId || '').toLowerCase();
      const rProductName = (r.courseName || '').toLowerCase();

      return (
        customerName.includes(cleanSearch) ||
        customerEmail.includes(cleanSearch) ||
        rOrderId.includes(cleanSearch) ||
        rProductName.includes(cleanSearch) ||
        (cleanSearchNumbers &&
          (customerPhone.includes(cleanSearchNumbers) || customerCpf.includes(cleanSearchNumbers)))
      );
    });
  }, [filteredReportsByDate, searchTerm]);

  // Totais retornados para o filtro de busca atual
  const queryTotals = useMemo(() => {
    return searchFilteredReports.reduce(
      (acc, curr) => {
        const { netCompanyValue } = calculateDeductions(curr);
        return {
          gross: acc.gross + (curr.grossValue || 0),
          net: acc.net + netCompanyValue,
          count: acc.count + 1
        };
      },
      { gross: 0, net: 0, count: 0 }
    );
  }, [searchFilteredReports, calculateDeductions]);

  // Paginação
  const paginatedReports = useMemo(() => {
    if (pageSize === 'all') return searchFilteredReports;
    const startIndex = (currentPage - 1) * pageSize;
    return searchFilteredReports.slice(startIndex, startIndex + pageSize);
  }, [searchFilteredReports, currentPage, pageSize]);

  const totalPages = useMemo(() => {
    if (pageSize === 'all') return 1;
    return Math.ceil(searchFilteredReports.length / pageSize);
  }, [searchFilteredReports, pageSize]);

  // Resetar página ao mudar filtros ou busca
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedProductIds, dateFilterType, startDate, endDate, pageSize]);

  // Statistics calculations
  const stats = useMemo(() => {
    const now = new Date();
    const todayStart = startOfDay(now);
    const weekStart = subDays(todayStart, 7);
    const monthStart = subDays(todayStart, 30);

    const calculateTotal = (items: SalesReport[]) =>
      items.reduce((acc, curr) => {
        const { netCompanyValue } = calculateDeductions(curr);
        return acc + netCompanyValue;
      }, 0);

    const total = calculateTotal(filteredReports);

    const today = calculateTotal(
      filteredReports.filter((r) => {
        const date = parseISO(r.createdAt);
        return date >= todayStart;
      })
    );

    const week = calculateTotal(
      filteredReports.filter((r) => {
        const date = parseISO(r.createdAt);
        return date >= weekStart;
      })
    );

    const month = calculateTotal(
      filteredReports.filter((r) => {
        const date = parseISO(r.createdAt);
        return date >= monthStart;
      })
    );

    return { total, today, week, month };
  }, [filteredReports, calculateDeductions]);

  // Chart data Preparation
  const chartData = useMemo(() => {
    const last15Days = Array.from({ length: 15 }, (_, i) => {
      const day = subDays(new Date(), i);
      return format(day, 'yyyy-MM-dd');
    }).reverse();

    return last15Days.map((dayStr) => {
      const dayReports = filteredReports.filter((r) => {
        if (!r.createdAt) return false;
        try {
          return format(parseISO(r.createdAt || ''), 'yyyy-MM-dd') === dayStr;
        } catch {
          return r.createdAt.startsWith(dayStr);
        }
      });
      const value = dayReports.reduce((acc, curr) => {
        const { netCompanyValue } = calculateDeductions(curr);
        return acc + netCompanyValue;
      }, 0);
      return {
        date: format(parseISO(dayStr), 'dd/MM'),
        value: value / 100
      };
    });
  }, [filteredReports, calculateDeductions]);

  const peakChartValue = useMemo(
    () => chartData.reduce((max, entry) => (entry.value > max ? entry.value : max), 0),
    [chartData]
  );

  // Product Ranking
  const productRanking = useMemo(() => {
    const rankingMap = new Map<string, { name: string; net: number; count: number }>();

    filteredReports.forEach((r) => {
      const current = rankingMap.get(r.courseId) || { name: r.courseName, net: 0, count: 0 };
      const { netCompanyValue } = calculateDeductions(r);

      rankingMap.set(r.courseId, {
        name: r.courseName,
        net: current.net + netCompanyValue,
        count: current.count + 1
      });
    });

    return Array.from(rankingMap.values())
      .sort((a, b) => b.net - a.net)
      .slice(0, 5);
  }, [filteredReports, calculateDeductions]);

  const visibleFilterProducts = useMemo(() => {
    const term = productSearch.trim().toLowerCase();
    if (!term) return products;
    return products.filter((p) => (p?.name || '').toLowerCase().includes(term));
  }, [products, productSearch]);

  const toggleProductFilter = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const formatCurrency = (cents: number) => {
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    }).format(cents / 100);
  };

  const formatCompactAxis = (val: number) => {
    if (val === 0) return 'R$ 0';
    if (val >= 1000) {
      const k = val / 1000;
      return `R$ ${Number.isInteger(k) ? k : k.toFixed(1)}k`;
    }
    return `R$ ${Math.round(val)}`;
  };

  if (loading) {
    return (
      <div className="space-y-5 pb-12 animate-pulse">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
          <div className="space-y-2">
            <div className="h-3 w-44 rounded bg-white/[0.06]" />
            <div className="h-8 w-64 rounded bg-white/[0.08]" />
          </div>
          <div className="flex gap-2.5">
            <div className="h-10 w-44 rounded-[10px] bg-white/[0.06]" />
            <div className="h-10 w-36 rounded-[10px] bg-white/[0.06]" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="h-24 z-card" />
          <div className="h-24 z-card" />
        </div>
        <div className="h-28 z-card" />
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 h-[340px] z-card" />
          <div className="h-[340px] z-card" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-12 text-[#F4F4F5]">
      {/* 1. CABEÇALHO EDITORIAL + CONTROLES COMPACTOS NA MESMA LINHA */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-1">
        <div className="space-y-1">
          <span className="z-kicker block">Comercial · Inteligência Financeira</span>
          <h1 className="text-2xl md:text-[28px] font-bold text-[#F4F4F5] tracking-[-0.025em] leading-tight">
            Dashboard Empresa
          </h1>
          <p className="text-xs md:text-[13px] text-[#A1A1AA]">
            Lucratividade líquida consolidada da Insanus Concursos
            <span className="mx-2 text-white/20" aria-hidden="true">·</span>
            <span className="text-[#71717A]">
              {selectedProductIds.length > 0
                ? `${selectedProductIds.length} ${
                    selectedProductIds.length === 1 ? 'produto filtrado' : 'produtos filtrados'
                  }`
                : 'Todos os produtos consolidados'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Dropdown de Filtro de Produtos integrado ao cabeçalho */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsFilterOpen(!isFilterOpen)}
              className={`z-btn-secondary !min-h-[40px] !px-3.5 ${
                selectedProductIds.length > 0
                  ? '!border-white/25 !bg-[#181B22] !text-[#F4F4F5]'
                  : ''
              }`}
            >
              <Filter className="w-3.5 h-3.5 text-[#A1A1AA]" />
              <span>Escolher Produtos</span>
              {selectedProductIds.length > 0 && (
                <span className="z-num text-[11px] font-mono text-[#10B981] font-semibold">
                  ({selectedProductIds.length})
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#71717A] transition-transform duration-150 ${
                  isFilterOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {isFilterOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsFilterOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.98 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 mt-2 w-80 bg-[#12141A]/95 backdrop-blur-xl border border-white/[0.12] rounded-[14px] shadow-[0_20px_50px_-16px_rgba(0,0,0,0.9)] z-50 overflow-hidden"
                  >
                    <div className="p-3 border-b border-white/[0.08] space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="z-kicker">Produtos ({products.length})</span>
                        {selectedProductIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedProductIds([])}
                            className="text-[11px] font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
                          >
                            Limpar
                          </button>
                        )}
                      </div>
                      {products.length > 6 && (
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={productSearch}
                            onChange={(e) => setProductSearch(e.target.value)}
                            placeholder="Filtrar produto..."
                            className="w-full bg-[#0C0D10] border border-white/[0.08] focus:border-white/[0.2] rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder:text-[#71717A] outline-none"
                          />
                        </div>
                      )}
                    </div>

                    <div className="p-1.5 max-h-[340px] overflow-y-auto z-scrollbar">
                      {visibleFilterProducts.length > 0 ? (
                        <div className="space-y-0.5">
                          {visibleFilterProducts.map((product) => {
                            const isSelected = selectedProductIds.includes(product.id!);
                            return (
                              <button
                                key={product.id}
                                type="button"
                                onClick={() => toggleProductFilter(product.id!)}
                                className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-lg transition-colors text-left ${
                                  isSelected
                                    ? 'bg-[#181B22] text-[#F4F4F5]'
                                    : 'text-[#A1A1AA] hover:bg-white/[0.04] hover:text-[#F4F4F5]'
                                }`}
                              >
                                <span
                                  className={`text-xs truncate ${
                                    isSelected ? 'font-semibold' : 'font-medium'
                                  }`}
                                >
                                  {product?.name || 'Sem Nome'}
                                </span>
                                {isSelected && (
                                  <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="py-6 text-center text-xs text-[#71717A]">
                          Nenhum produto encontrado.
                        </p>
                      )}
                    </div>
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onClick={() => {
              fetchData();
              fetchBalance();
            }}
            className="z-btn-secondary !min-h-[40px] !px-3.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#A1A1AA] ${loadingBalance ? 'animate-spin' : ''}`} />
            <span>Atualizar Dados</span>
          </button>
        </div>
      </div>

      {/* Linha compacta de produtos filtrados (exibida apenas quando há filtro ativo) */}
      {selectedProductIds.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 py-2.5 px-3.5 bg-[#0C0D10] border border-white/[0.08] rounded-[10px]">
          <span className="z-kicker mr-1">Filtro ativo:</span>
          {selectedProductIds.map((id) => {
            const product = products.find((p) => p.id === id);
            return (
              <span
                key={id}
                className="inline-flex items-center gap-1.5 bg-[#181B22] border border-white/[0.12] px-2.5 py-1 rounded-md text-xs font-medium text-[#F4F4F5]"
              >
                <span className="truncate max-w-[220px]">{product?.name || 'Produto'}</span>
                <button
                  type="button"
                  onClick={() => toggleProductFilter(id)}
                  aria-label={`Remover filtro ${product?.name || 'produto'}`}
                  className="text-[#71717A] hover:text-[#F4F4F5] transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            );
          })}
          <button
            type="button"
            onClick={() => setSelectedProductIds([])}
            className="ml-auto text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
          >
            Limpar filtros
          </button>
        </div>
      )}

      {/* 2. CARTEIRA PAGAR.ME (ENXUTA, SEM BORDA NEON GROSSA OU HALO) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="z-card px-5 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="z-kicker truncate">
                {balance?.recipient_name
                  ? `Carteira · ${balance.recipient_name}`
                  : 'Disponível Empresa (Master)'}
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-3">
              {loadingBalance ? (
                <span className="inline-block w-36 h-8 bg-white/[0.06] animate-pulse rounded-md" />
              ) : (
                <span className="z-num text-2xl md:text-[28px] font-bold text-[#10B981] tracking-[-0.02em] leading-none">
                  {formatCurrency(balance?.available || 0)}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-[#71717A]">
              Saldo disponível para saque · Sincronizado com Pagar.me
            </p>
          </div>
          <div className="w-10 h-10 rounded-[10px] bg-[#12141A] border border-white/[0.08] flex items-center justify-center shrink-0 text-[#10B981]">
            <Wallet className="w-4 h-4" strokeWidth={1.8} />
          </div>
        </div>

        <div className="z-card px-5 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <span className="z-kicker block truncate">A Receber · Lançamentos Futuros</span>
            <div className="mt-1.5 flex items-baseline gap-3">
              {loadingBalance ? (
                <span className="inline-block w-36 h-8 bg-white/[0.06] animate-pulse rounded-md" />
              ) : (
                <span className="z-num text-2xl md:text-[28px] font-bold text-[#F59E0B] tracking-[-0.02em] leading-none">
                  {formatCurrency(balance?.waiting_funds || 0)}
                </span>
              )}
            </div>
            <p className="mt-2 text-[11px] text-[#71717A]">
              Valores em compensação bancária no recebedor master
            </p>
          </div>
          <div className="w-10 h-10 rounded-[10px] bg-[#12141A] border border-white/[0.08] flex items-center justify-center shrink-0 text-[#F59E0B]">
            <Lock className="w-4 h-4" strokeWidth={1.8} />
          </div>
        </div>
      </div>

      {/* 3. FAIXA UNIFICADA DE KPIs (PROTAGONISMO NO LUCRO LÍQUIDO TOTAL, ZERO ARCO-ÍRIS AZUL/ROXO) */}
      <div className="z-card grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-white/[0.08] overflow-hidden">
        <div className="px-5 py-4 bg-white/[0.015]">
          <span className="z-kicker block text-[#A1A1AA]">Lucro Líquido Total</span>
          <p className="z-num text-2xl md:text-[26px] font-bold text-[#F4F4F5] tracking-[-0.02em] mt-2 leading-none">
            {formatCurrency(stats.total)}
          </p>
          <p className="text-[11px] text-[#71717A] mt-2 z-num">
            {filteredReports.length}{' '}
            {filteredReports.length === 1 ? 'venda contabilizada' : 'vendas contabilizadas'}
          </p>
        </div>

        <div className="px-5 py-4">
          <span className="z-kicker block">Lucro Hoje</span>
          <p className="z-num text-xl md:text-2xl font-semibold text-[#F4F4F5] tracking-[-0.02em] mt-2 leading-none">
            {formatCurrency(stats.today)}
          </p>
          <p className="text-[11px] text-[#71717A] mt-2">Acumulado desde 00h00</p>
        </div>

        <div className="px-5 py-4">
          <span className="z-kicker block">Últimos 7 Dias</span>
          <p className="z-num text-xl md:text-2xl font-semibold text-[#F4F4F5] tracking-[-0.02em] mt-2 leading-none">
            {formatCurrency(stats.week)}
          </p>
          <p className="text-[11px] text-[#71717A] mt-2">Janela semanal móvel</p>
        </div>

        <div className="px-5 py-4">
          <span className="z-kicker block">Últimos 30 Dias</span>
          <p className="z-num text-xl md:text-2xl font-semibold text-[#F4F4F5] tracking-[-0.02em] mt-2 leading-none">
            {formatCurrency(stats.month)}
          </p>
          <p className="text-[11px] text-[#71717A] mt-2">Janela mensal móvel</p>
        </div>
      </div>

      {/* 4. EVOLUÇÃO DA LUCRATIVIDADE + RANKING DE LUCRO */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Evolution Chart */}
        <div className="lg:col-span-2 z-card p-6 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <span className="z-kicker block">01 · Fluxo Diário Líquido</span>
              <h2 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em] mt-1">
                Evolução da Lucratividade
              </h2>
            </div>
            <span className="z-kicker shrink-0 pt-0.5">Últimos 15 dias</span>
          </div>

          <div className="h-[310px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="rgba(255,255,255,0.06)"
                />
                <XAxis
                  dataKey="date"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#71717A', fontSize: 11, fontWeight: 500 }}
                  dy={8}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  width={56}
                  tickFormatter={formatCompactAxis}
                  tick={{ fill: '#71717A', fontSize: 11 }}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      return (
                        <div className="bg-[#12141A]/95 backdrop-blur-md border border-white/[0.12] px-3.5 py-2.5 rounded-[10px] shadow-[0_16px_36px_-12px_rgba(0,0,0,0.85)]">
                          <p className="z-kicker mb-1">{payload[0].payload.date}</p>
                          <p className="z-num text-sm font-bold text-[#10B981]">
                            {new Intl.NumberFormat('pt-BR', {
                              style: 'currency',
                              currency: 'BRL'
                            }).format(payload[0].value as number)}
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={28}>
                  {chartData.map((entry, index) => {
                    const isPeak = peakChartValue > 0 && entry.value === peakChartValue;
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.value > 0 ? '#10B981' : '#27272A'}
                        fillOpacity={entry.value > 0 ? (isPeak ? 0.95 : 0.58) : 0.4}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Product Ranking */}
        <div className="z-card p-6 flex flex-col">
          <div className="mb-6">
            <span className="z-kicker block">02 · Participação Top 5</span>
            <h2 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em] mt-1">
              Ranking de Lucro
            </h2>
          </div>

          <div className="space-y-5 flex-1">
            {productRanking.length > 0 ? (
              productRanking.map((item, idx) => {
                const pct = stats.total > 0 ? Math.max(0, (item.net / stats.total) * 100) : 0;
                return (
                  <div key={`${item.name}-${idx}`} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
                        <span className="z-num font-mono text-[11px] text-[#71717A] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className="text-[13px] font-medium text-[#E4E4E7] truncate"
                          title={item?.name || 'N/A'}
                        >
                          {item?.name || 'N/A'}
                        </span>
                      </div>
                      <span className="z-num text-[13px] font-semibold text-[#F4F4F5] shrink-0">
                        {formatCurrency(item.net)}
                      </span>
                    </div>

                    <div className="w-full bg-white/[0.06] h-1 rounded-full overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, pct)}%` }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                        className={`h-full rounded-full ${
                          idx === 0 ? 'bg-[#10B981]' : 'bg-[#10B981]/65'
                        }`}
                      />
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-[#71717A] z-num">
                      <span>
                        {item.count} {item.count === 1 ? 'venda' : 'vendas'}
                      </span>
                      <span className="text-[#A1A1AA]">{pct.toFixed(1)}% do lucro</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="flex flex-col items-center justify-center h-[260px] text-center p-6 border border-dashed border-white/[0.08] rounded-[10px]">
                <Package className="w-8 h-8 text-[#71717A] mb-3" strokeWidth={1.6} />
                <p className="text-xs text-[#A1A1AA]">
                  Nenhuma venda encontrada para os filtros selecionados.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 5. HISTÓRICO DE TRANSAÇÕES DETALHADAS */}
      <div className="z-card overflow-hidden">
        {/* Cabeçalho da Tabela */}
        <div className="px-6 py-5 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="z-kicker block">03 · Razão Financeiro</span>
            <h2 className="text-base font-semibold text-[#F4F4F5] tracking-[-0.015em] mt-1">
              Histórico de Transações Detalhadas
            </h2>
            <p className="text-xs text-[#71717A] mt-0.5">
              Busque e filtre por período, produto ou dados do comprador
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="z-kicker">Exibir</span>
            <select
              value={pageSize}
              onChange={(e) => {
                const val = e.target.value;
                setPageSize(val === 'all' ? 'all' : Number(val));
              }}
              aria-label="Itens por página"
              className="bg-[#12141A] border border-white/[0.12] hover:border-white/[0.2] text-[#F4F4F5] rounded-[10px] px-3 py-2 text-xs font-medium outline-none transition-colors cursor-pointer"
            >
              <option value={5} className="bg-[#12141A]">5 itens</option>
              <option value={10} className="bg-[#12141A]">10 itens</option>
              <option value={15} className="bg-[#12141A]">15 itens</option>
              <option value={30} className="bg-[#12141A]">30 itens</option>
              <option value={50} className="bg-[#12141A]">50 itens</option>
              <option value="all" className="bg-[#12141A]">
                Todas ({searchFilteredReports.length})
              </option>
            </select>
          </div>
        </div>

        {/* Controles de Busca e Período */}
        <div className="px-6 py-4 space-y-3 border-b border-white/[0.08]">
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {/* Busca */}
            <div className="relative">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Pesquisar por cliente, e-mail, CPF, produto ou ID..."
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

            {/* Filtro de Período Segmentado */}
            <div className="flex flex-wrap items-center gap-1 bg-[#12141A] p-1 rounded-[10px] border border-white/[0.08]">
              {[
                { value: 'all', label: 'Tudo' },
                { value: 'today', label: 'Hoje' },
                { value: '7days', label: '7 dias' },
                { value: '30days', label: '30 dias' },
                { value: '90days', label: '90 dias' },
                { value: 'custom', label: 'Personalizado' }
              ].map((opt) => {
                const isActive = dateFilterType === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setDateFilterType(opt.value as any)}
                    className={`flex-1 min-w-[64px] h-8 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                        : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Intervalo de Data Personalizado */}
          <AnimatePresence>
            {dateFilterType === 'custom' && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.16 }}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 overflow-hidden"
              >
                <div className="flex flex-col gap-1.5">
                  <label className="z-kicker">Data Inicial</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-10 bg-[#12141A] border border-white/[0.1] focus:border-white/[0.24] rounded-[10px] px-3.5 text-xs text-[#F4F4F5] outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="z-kicker">Data Final</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full h-10 bg-[#12141A] border border-white/[0.1] focus:border-white/[0.24] rounded-[10px] px-3.5 text-xs text-[#F4F4F5] outline-none"
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Faixa Resumo dos Resultados Filtrados (sem borda dupla/card dentro de card) */}
        <div className="px-6 py-3 bg-[#12141A]/50 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="flex items-baseline gap-2">
              <span className="z-kicker">Bruto</span>
              <span className="z-num text-sm font-semibold text-[#F4F4F5]">
                {formatCurrency(queryTotals.gross)}
              </span>
            </div>
            <div className="h-3.5 w-px bg-white/[0.1] hidden sm:block" />
            <div className="flex items-baseline gap-2">
              <span className="z-kicker">Líquido</span>
              <span
                className={`z-num text-sm font-semibold ${
                  queryTotals.net >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                }`}
              >
                {formatCurrency(queryTotals.net)}
              </span>
            </div>
            <div className="h-3.5 w-px bg-white/[0.1] hidden sm:block" />
            <div className="flex items-baseline gap-2">
              <span className="z-kicker">Volume</span>
              <span className="z-num text-sm font-medium text-[#A1A1AA]">
                {queryTotals.count} {queryTotals.count === 1 ? 'venda' : 'vendas'}
              </span>
            </div>
          </div>

          {(searchTerm || dateFilterType !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setDateFilterType('all');
                setStartDate('');
                setEndDate('');
              }}
              className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
            >
              Limpar filtros da tabela
            </button>
          )}
        </div>

        {/* Corpo da Tabela */}
        <div className="overflow-x-auto z-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-[#0C0D10]">
                <th className="px-6 py-3.5 z-kicker font-semibold">Produto</th>
                <th className="px-6 py-3.5 z-kicker font-semibold">Cliente</th>
                <th className="px-4 py-3.5 z-kicker font-semibold text-right">Bruto</th>
                <th className="px-4 py-3.5 z-kicker font-semibold text-right">Taxa Pagar.me</th>
                <th className="px-4 py-3.5 z-kicker font-semibold text-right">Comissão</th>
                <th className="px-4 py-3.5 z-kicker font-semibold text-right">Coprodução</th>
                <th className="px-4 py-3.5 z-kicker font-semibold text-right !text-[#10B981]">
                  Líquido Insanus
                </th>
                <th className="px-6 py-3.5 z-kicker font-semibold text-right">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {paginatedReports.map((r) => {
                const {
                  gatewayFee: safeGatewayFee,
                  coproductionPart: safeCoproductionPart,
                  affiliatePart: safeAffiliatePart,
                  netCompanyValue: finalNet
                } = calculateDeductions(r);

                const baseCalculo = r.grossValue - safeGatewayFee;
                const rawCpf =
                  r.customerData?.cpf ||
                  (r as any).customer?.document ||
                  (r as any).customer?.document_number ||
                  '';
                const formattedCpf = rawCpf
                  ? rawCpf
                      .replace(/\D/g, '')
                      .replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
                  : '';

                return (
                  <tr key={r.id} className="hover:bg-white/[0.025] transition-colors">
                    <td className="px-6 py-3.5 max-w-[260px]">
                      <p className="text-[13px] font-medium text-[#F4F4F5] truncate" title={r.courseName}>
                        {r.courseName}
                      </p>
                      <p className="text-[11px] font-mono text-[#71717A] truncate mt-0.5">
                        {r.orderId}
                      </p>
                    </td>

                    <td className="px-6 py-3.5 max-w-[240px]">
                      <p className="text-[13px] font-medium text-[#E4E4E7] truncate">
                        {r.customerData?.name || (r as any).customer?.name || 'N/A'}
                      </p>
                      <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                        {r.customerData?.email || (r as any).customer?.email || 'N/A'}
                        {formattedCpf ? ` · ${formattedCpf}` : ''}
                      </p>
                    </td>

                    <td className="px-4 py-3.5 text-right z-num text-[13px] text-[#A1A1AA] whitespace-nowrap">
                      {formatCurrency(r.grossValue)}
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="z-num text-xs font-medium text-[#A1A1AA]">
                        -{formatCurrency(safeGatewayFee)}
                      </div>
                      <div className="z-num text-[10px] text-[#71717A]">
                        {r.grossValue > 0
                          ? `${((safeGatewayFee / r.grossValue) * 100).toFixed(1)}%`
                          : '0.0%'}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div
                        className={`z-num text-xs font-medium ${
                          safeAffiliatePart > 0 ? 'text-[#F59E0B]' : 'text-[#71717A]'
                        }`}
                      >
                        -{formatCurrency(safeAffiliatePart)}
                      </div>
                      {safeAffiliatePart > 0 && baseCalculo > 0 && (
                        <div className="z-num text-[10px] text-[#71717A]">
                          {((safeAffiliatePart / baseCalculo) * 100).toFixed(1)}%
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div
                        className={`z-num text-xs font-medium ${
                          safeCoproductionPart > 0 ? 'text-[#EF4444]' : 'text-[#71717A]'
                        }`}
                      >
                        -{formatCurrency(safeCoproductionPart)}
                      </div>
                      {safeCoproductionPart > 0 && baseCalculo - safeAffiliatePart > 0 && (
                        <div className="z-num text-[10px] text-[#71717A]">
                          {((safeCoproductionPart / (baseCalculo - safeAffiliatePart)) * 100).toFixed(
                            1
                          )}
                          %
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <span
                        className={`z-num text-[13px] font-semibold ${
                          finalNet >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {finalNet > 0 ? '+' : ''}
                        {formatCurrency(finalNet)}
                      </span>
                    </td>

                    <td className="px-6 py-3.5 text-right z-num text-xs text-[#71717A] whitespace-nowrap">
                      {format(parseISO(r.createdAt), 'dd MMM, HH:mm', { locale: ptBR })}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {paginatedReports.length === 0 && (
            <div className="py-12 px-6 text-center text-xs text-[#71717A]">
              Nenhuma transação localizada para os filtros e busca atuais.
            </div>
          )}
        </div>

        {/* Paginação */}
        {totalPages > 1 && (
          <div className="px-6 py-4 border-t border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-xs text-[#71717A] z-num">
              Mostrando{' '}
              <span className="text-[#E4E4E7] font-medium">
                {Math.min(
                  searchFilteredReports.length,
                  (currentPage - 1) *
                    (pageSize === 'all' ? searchFilteredReports.length : pageSize) +
                    1
                )}
              </span>{' '}
              a{' '}
              <span className="text-[#E4E4E7] font-medium">
                {Math.min(
                  searchFilteredReports.length,
                  currentPage * (pageSize === 'all' ? searchFilteredReports.length : pageSize)
                )}
              </span>{' '}
              de{' '}
              <span className="text-[#F4F4F5] font-semibold">{searchFilteredReports.length}</span>{' '}
              compras
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                disabled={currentPage === 1}
                aria-label="Página anterior"
                className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#12141A] border border-white/[0.1] hover:border-white/[0.2] disabled:opacity-35 text-[#E4E4E7] transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1 px-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1)
                  .map((p, idx, arr) => {
                    const showEllipsisBefore = idx > 0 && p - arr[idx - 1] > 1;
                    return (
                      <React.Fragment key={p}>
                        {showEllipsisBefore && (
                          <span className="text-[#71717A] text-xs px-1">…</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setCurrentPage(p)}
                          className={`z-num min-w-[32px] h-8 px-2 rounded-lg text-xs font-medium transition-colors ${
                            currentPage === p
                              ? 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.16]'
                              : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
                          }`}
                        >
                          {p}
                        </button>
                      </React.Fragment>
                    );
                  })}
              </div>

              <button
                type="button"
                onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                disabled={currentPage === totalPages}
                aria-label="Próxima página"
                className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#12141A] border border-white/[0.1] hover:border-white/[0.2] disabled:opacity-35 text-[#E4E4E7] transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;

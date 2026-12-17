import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Plus,
  Settings,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Rows3,
  Layers
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  getPlans,
  getCategories,
  Plan,
  Category,
  deletePlan,
  duplicatePlan
} from '../../services/planService';
import PlanCard from '../../components/admin/PlanCard';
import PlanForm from '../../components/admin/PlanForm';
import CategoryManager from '../../components/admin/CategoryManager';
import ConfirmationModal from '../../components/ui/ConfirmationModal';

interface NetflixPlanRowProps {
  index: number;
  title: string;
  plans: Plan[];
  onEdit: (plan: Plan) => void;
  onDelete: (plan: Plan) => void;
  onDuplicate: (plan: Plan, e: React.MouseEvent) => void;
}

const NetflixPlanRow: React.FC<NetflixPlanRowProps> = ({
  index,
  title,
  plans,
  onEdit,
  onDelete,
  onDuplicate
}) => {
  const railRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [updateScrollButtons, plans.length]);

  const scrollRail = (direction: 'left' | 'right') => {
    const el = railRef.current;
    if (!el) return;
    const step = Math.max(el.clientWidth * 0.78, 280);
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth'
    });
  };

  return (
    <section className="space-y-3">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <span className="z-kicker block">
            {String(index + 1).padStart(2, '0')} · Categoria
          </span>
          <div className="flex items-baseline gap-2.5 mt-0.5">
            <h2 className="text-base md:text-lg font-semibold text-[#F4F4F5] tracking-[-0.015em] truncate">
              {title}
            </h2>
            <span className="z-num font-mono text-xs text-[#71717A] shrink-0">
              {plans.length} {plans.length === 1 ? 'plano' : 'planos'}
            </span>
          </div>
        </div>

        {(canScrollLeft || canScrollRight) && (
          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => scrollRail('left')}
              disabled={!canScrollLeft}
              aria-label={`Rolar ${title} para a esquerda`}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#12141A] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-30 disabled:cursor-not-allowed text-[#E4E4E7] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollRail('right')}
              disabled={!canScrollRight}
              aria-label={`Rolar ${title} para a direita`}
              className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#12141A] border border-white/[0.1] hover:border-white/[0.22] disabled:opacity-30 disabled:cursor-not-allowed text-[#E4E4E7] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className="relative group/rail">
        <div
          ref={railRef}
          onScroll={updateScrollButtons}
          className="flex items-stretch gap-4 overflow-x-auto scroll-smooth snap-x snap-mandatory pt-1 pb-3 z-scrollbar"
        >
          {plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              onEdit={onEdit}
              onDelete={onDelete}
              onDuplicate={onDuplicate}
              className="w-[205px] sm:w-[220px] lg:w-[232px] shrink-0 snap-start"
            />
          ))}
        </div>

        {/* Sombras laterais sutis de continuidade horizontal */}
        {canScrollLeft && (
          <div className="hidden sm:block pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#050507] to-transparent" />
        )}
        {canScrollRight && (
          <div className="hidden sm:block pointer-events-none absolute inset-y-0 right-0 w-14 bg-gradient-to-l from-[#050507] to-transparent" />
        )}
      </div>
    </section>
  );
};

const PlansPage: React.FC = () => {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'netflix' | 'grid'>('netflix');

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isCatManagerOpen, setIsCatManagerOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<Plan | null>(null);

  // Delete Modal State
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [planToDelete, setPlanToDelete] = useState<Plan | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Duplicate Modal State
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [planToDuplicate, setPlanToDuplicate] = useState<Plan | null>(null);
  const [isDuplicating, setIsDuplicating] = useState(false);

  // Filters
  const [filterCategory, setFilterCategory] = useState('');
  const [filterSubcategory, setFilterSubcategory] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const fetchData = useCallback(async () => {
    try {
      const [fetchedPlans, fetchedCats] = await Promise.all([getPlans(), getCategories()]);
      setPlans(fetchedPlans);
      setCategories(fetchedCats);
    } catch (error) {
      console.error('Error fetching data', error);
      toast.error('Não foi possível carregar os planos de estudo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleDeleteRequest = (plan: Plan) => {
    setPlanToDelete(plan);
    setIsDeleteModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!planToDelete?.id) return;

    setIsDeleting(true);
    try {
      await deletePlan(planToDelete.id);
      setPlans((current) => current.filter((p) => p.id !== planToDelete.id));
      toast.success('Plano excluído com sucesso.');
      setIsDeleteModalOpen(false);
      setPlanToDelete(null);
    } catch (error) {
      console.error('Erro ao excluir plano:', error);
      toast.error('Não foi possível excluir o plano.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleRequestDuplicate = (plan: Plan, e: React.MouseEvent) => {
    e.stopPropagation();
    setPlanToDuplicate(plan);
    setDuplicateModalOpen(true);
  };

  const handleConfirmDuplicate = async () => {
    if (!planToDuplicate?.id) return;

    setIsDuplicating(true);
    try {
      await duplicatePlan(planToDuplicate.id);
      await fetchData();
      toast.success('Plano duplicado com sucesso.');
      setDuplicateModalOpen(false);
      setPlanToDuplicate(null);
    } catch (error) {
      console.error('Erro ao duplicar:', error);
      toast.error('Erro ao duplicar o plano.');
    } finally {
      setIsDuplicating(false);
    }
  };

  const openNewPlan = () => {
    setEditingPlan(null);
    setIsFormOpen(true);
  };

  const openEditPlan = (plan: Plan) => {
    setEditingPlan(plan);
    setIsFormOpen(true);
  };

  const clearFilters = () => {
    setFilterCategory('');
    setFilterSubcategory('');
    setSearchTerm('');
  };

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.name === filterCategory),
    [categories, filterCategory]
  );

  const availableSubcategories = useMemo(
    () => (activeCategoryObj ? activeCategoryObj.subcategories : []),
    [activeCategoryObj]
  );

  const filteredPlans = useMemo(() => {
    const searchLower = searchTerm.trim().toLowerCase();
    return plans.filter((plan) => {
      const matchCat = filterCategory ? plan.category === filterCategory : true;
      const matchSub = filterSubcategory ? plan.subcategory === filterSubcategory : true;
      const matchSearch = searchLower
        ? (plan.title || '').toLowerCase().includes(searchLower) ||
          (plan.organ || '').toLowerCase().includes(searchLower)
        : true;
      return matchCat && matchSub && matchSearch;
    });
  }, [plans, filterCategory, filterSubcategory, searchTerm]);

  // Agrupamento em trilhos horizontais estilo Netflix por Categoria
  const netflixRows = useMemo(() => {
    const map = new Map<string, Plan[]>();

    // Preserva a ordem configurada das categorias primeiro
    categories.forEach((cat) => {
      if (cat.name) map.set(cat.name, []);
    });

    filteredPlans.forEach((plan) => {
      const key = (plan.category || '').trim() || 'Outros Planos';
      const existing = map.get(key) || [];
      existing.push(plan);
      map.set(key, existing);
    });

    return Array.from(map.entries())
      .filter(([, groupPlans]) => groupPlans.length > 0)
      .map(([categoryTitle, groupPlans]) => ({
        title: categoryTitle,
        plans: groupPlans
      }));
  }, [filteredPlans, categories]);

  const hasActiveFilters = Boolean(filterCategory || filterSubcategory || searchTerm.trim());

  if (loading && !isDeleting && !isDuplicating) {
    return (
      <div className="space-y-6 pb-12 animate-pulse">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="h-3 w-44 rounded bg-white/[0.06]" />
            <div className="h-8 w-60 rounded bg-white/[0.08]" />
          </div>
          <div className="flex gap-2.5">
            <div className="h-10 w-44 rounded-[10px] bg-white/[0.06]" />
            <div className="h-10 w-36 rounded-[10px] bg-white/[0.08]" />
          </div>
        </div>
        <div className="h-16 z-card" />
        <div className="space-y-3">
          <div className="h-5 w-48 rounded bg-white/[0.08]" />
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={`plan-skeleton-${idx}`}
                className="w-[220px] shrink-0 aspect-[474/1000] rounded-[14px] bg-[#0C0D10] border border-white/[0.08]"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12 text-[#F4F4F5]">
      {/* 1. CABEÇALHO EDITORIAL ZHEUS */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-1">
        <div className="space-y-1">
          <span className="z-kicker block">Pedagógico · Catálogo de Estudo</span>
          <h1 className="text-2xl md:text-[28px] font-bold text-[#F4F4F5] tracking-[-0.025em] leading-tight">
            Planos de Estudo
          </h1>
          <p className="text-xs md:text-[13px] text-[#A1A1AA] z-num">
            {plans.length} {plans.length === 1 ? 'plano cadastrado' : 'planos cadastrados'}
            <span className="mx-2 text-white/20" aria-hidden="true">·</span>
            <span className="text-[#71717A]">
              {categories.length} {categories.length === 1 ? 'categoria' : 'categorias'} · Capas
              474×1000
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsCatManagerOpen(true)}
            className="z-btn-secondary !min-h-[40px] !px-3.5"
          >
            <Settings className="w-3.5 h-3.5 text-[#A1A1AA]" />
            <span>Gerenciar Categorias</span>
          </button>

          <button
            type="button"
            onClick={openNewPlan}
            className="z-btn-primary !min-h-[40px] !px-4"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Plano</span>
          </button>
        </div>
      </div>

      {/* 2. BARRA UNIFICADA DE FILTROS, BUSCA E MODO DE VISUALIZAÇÃO */}
      <div className="z-card p-3.5 flex flex-col xl:flex-row xl:items-center gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <select
            value={filterCategory}
            onChange={(e) => {
              setFilterCategory(e.target.value);
              setFilterSubcategory('');
            }}
            aria-label="Filtrar por categoria"
            className="h-10 bg-[#12141A] border border-white/[0.1] hover:border-white/[0.18] focus:border-white/[0.26] rounded-[10px] px-3.5 text-xs font-medium text-[#F4F4F5] outline-none transition-colors sm:min-w-[200px] cursor-pointer"
          >
            <option value="" className="bg-[#12141A]">
              Todas as categorias
            </option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.name} className="bg-[#12141A]">
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={filterSubcategory}
            onChange={(e) => setFilterSubcategory(e.target.value)}
            disabled={!filterCategory}
            aria-label="Filtrar por subcategoria"
            className="h-10 bg-[#12141A] border border-white/[0.1] hover:border-white/[0.18] focus:border-white/[0.26] rounded-[10px] px-3.5 text-xs font-medium text-[#F4F4F5] outline-none transition-colors sm:min-w-[200px] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <option value="" className="bg-[#12141A]">
              Todas as subcategorias
            </option>
            {availableSubcategories.map((sub, idx) => (
              <option key={idx} value={sub} className="bg-[#12141A]">
                {sub}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por órgão ou título do plano..."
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

        <div className="flex items-center justify-between xl:justify-end gap-2.5 shrink-0">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-medium text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors px-2 whitespace-nowrap"
            >
              Limpar filtros
            </button>
          )}

          {/* Seletor de visualização: Estilo Netflix (padrão) ou Grade */}
          <div className="inline-flex items-center gap-1 bg-[#12141A] p-1 rounded-[10px] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setViewMode('netflix')}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                viewMode === 'netflix'
                  ? 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
              }`}
              title="Visualização por trilhos estilo Netflix"
            >
              <Rows3 className="w-3.5 h-3.5" />
              <span>Trilhos</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`h-8 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                viewMode === 'grid'
                  ? 'bg-[#181B22] text-[#F4F4F5] border border-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                  : 'text-[#A1A1AA] hover:text-[#F4F4F5] hover:bg-white/[0.04] border border-transparent'
              }`}
              title="Visualização em grade vertical"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grade</span>
            </button>
          </div>
        </div>
      </div>

      {/* 3. CATÁLOGO DE PLANOS (ESTILO NETFLIX 474x1000 OU GRADE) */}
      {filteredPlans.length === 0 ? (
        <div className="z-card py-16 px-6 text-center flex flex-col items-center justify-center">
          <div className="w-12 h-12 rounded-[12px] bg-[#12141A] border border-white/[0.08] flex items-center justify-center text-[#71717A] mb-4">
            <Layers className="w-5 h-5" strokeWidth={1.6} />
          </div>
          <h3 className="text-base font-semibold text-[#F4F4F5]">Nenhum plano encontrado</h3>
          <p className="text-xs text-[#71717A] mt-1 max-w-sm">
            {hasActiveFilters
              ? 'Ajuste a categoria, subcategoria ou termo de busca para localizar o plano desejado.'
              : 'Crie seu primeiro plano de estudos com capa vertical 474×1000.'}
          </p>
          <div className="mt-5 flex items-center gap-2.5">
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="z-btn-secondary !min-h-[38px] !px-4"
              >
                Limpar filtros
              </button>
            ) : (
              <button
                type="button"
                onClick={openNewPlan}
                className="z-btn-primary !min-h-[38px] !px-4"
              >
                <Plus className="w-4 h-4" />
                <span>Criar Novo Plano</span>
              </button>
            )}
          </div>
        </div>
      ) : viewMode === 'netflix' ? (
        <div className="space-y-8 pt-1">
          {netflixRows.map((row, index) => (
            <NetflixPlanRow
              key={row.title}
              index={index}
              title={row.title}
              plans={row.plans}
              onEdit={openEditPlan}
              onDelete={handleDeleteRequest}
              onDuplicate={handleRequestDuplicate}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-5 pt-1">
          {filteredPlans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              onEdit={openEditPlan}
              onDelete={handleDeleteRequest}
              onDuplicate={handleRequestDuplicate}
            />
          ))}
        </div>
      )}

      {/* Modals */}
      <PlanForm
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        planToEdit={editingPlan}
        categories={categories}
        refreshData={fetchData}
      />

      <CategoryManager
        isOpen={isCatManagerOpen}
        onClose={() => setIsCatManagerOpen(false)}
        categories={categories}
        refreshData={fetchData}
      />

      {/* Delete Modal */}
      <ConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={confirmDelete}
        title="Excluir Plano"
        message={`Você tem certeza que deseja excluir o plano "${planToDelete?.title}"? Esta ação é irreversível.`}
        confirmText="Excluir Plano"
        variant="danger"
        isLoading={isDeleting}
      />

      {/* Duplicate Modal */}
      <ConfirmationModal
        isOpen={duplicateModalOpen}
        onClose={() => setDuplicateModalOpen(false)}
        onConfirm={handleConfirmDuplicate}
        title="Duplicar Plano"
        message={`Você está prestes a criar uma cópia completa do plano "${planToDuplicate?.title}", incluindo todas as disciplinas, assuntos, pastas e configurações internas. Isso pode levar alguns segundos.`}
        confirmText="Duplicar Agora"
        variant="primary"
        isLoading={isDuplicating}
      />
    </div>
  );
};

export default PlansPage;

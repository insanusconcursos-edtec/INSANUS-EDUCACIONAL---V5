import React, { useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Search, Filter, Loader2, PlayCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../../contexts/AuthContext';
import { courseService } from '../../../services/courseService';
import { getCategories, Category } from '../../../services/planService';
import { getProducts } from '../../../services/productService';
import { OnlineCourse } from '../../../types/course';
import { Product } from '../../../types/product';
import { StudentCourseCard } from './StudentCourseCard';
import { CourseDetails } from './CourseDetails';
import CheckoutModal from '../checkout/CheckoutModal';
import { useStudyContext } from '../../../contexts/StudyContext';
import { checkUserHasFreePass, canAccessResource } from '@/utils/freePassUtils';
import {
  checkResourceAndNexusAccess,
  getUserActiveCrossNexusProjectIds
} from '../../../services/nexusService';

export function StudentCoursesTab() {
  const { courseId } = useParams<{ courseId: string }>();
  const [searchParams] = useSearchParams();
  const { userData } = useAuth();
  const { setCurrentProduct } = useStudyContext();
  
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedSubcategory, setSelectedSubcategory] = useState('');
  const [myCourses, setMyCourses] = useState<OnlineCourse[]>([]);
  const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
  const [filteredCourses, setFilteredCourses] = useState<OnlineCourse[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCourse, setSelectedCourse] = useState<OnlineCourse | null>(null);
  const [checkoutProduct, setCheckoutProduct] = useState<Product | null>(null);
  const [selectedOfferId, setSelectedOfferId] = useState<string | null>(null);

  // Update current product for support
  useEffect(() => {
    if (selectedCourse) {
      setCurrentProduct({
        type: 'curso_online',
        id: selectedCourse.id,
        name: selectedCourse.title
      });
    } else {
      setCurrentProduct(null);
    }
    return () => setCurrentProduct(null);
  }, [selectedCourse, setCurrentProduct]);

  // 1. Carregar e Filtrar Dados
  useEffect(() => {
    const loadData = async () => {
        if (!userData) {
            setLoading(false);
            return;
        }

        try {
            // Busca dados do sistema
            const [allCourses, allCategories, allProducts] = await Promise.all([
                courseService.getCourses(),
                getCategories(),
                getProducts()
            ]);

            const [hasFreePass, activeCrossProjectIds] = await Promise.all([
                checkUserHasFreePass({ uid: userData.uid, role: userData.role, email: userData.email, access: userData.access }, userData),
                getUserActiveCrossNexusProjectIds(userData).catch(() => [] as number[])
            ]);
            const freePassAccess = (userData.access || []).find((a: any) => (a.isFreePass || a.type === 'free_pass') && a.isActive);

            // Avalia acesso independente (Turma + Assistente Nexus + Desbloqueio Cruzado) para cada curso
            const evaluatedCourses = allCourses.map((course) => {
                const accessStatus = checkResourceAndNexusAccess(userData, course, {
                    resourceType: 'course',
                    hasFreePass,
                    activeCrossProjectIds
                });
                return { course, accessStatus };
            });

            // IDs com matrícula de turma ativa/vigente (para saber o que ainda pode ser renovado/comprado na loja)
            const activeTurmaCourseIds = evaluatedCourses
                .filter(({ accessStatus }) => accessStatus.acessoTurmaAtivo)
                .map(({ course }) => course.id);

            // Regra de Vitrine: o card só fica bloqueado/oculto se !acessoTurmaAtivo && !acessoNexusAtivo
            const allowedCourses = evaluatedCourses
                .filter(({ course, accessStatus }) => {
                    const hasAnyValidAccess = accessStatus.acessoTurmaAtivo || accessStatus.acessoNexusAtivo;
                    const accessCheck = canAccessResource(course, userData.email, userData.role, hasFreePass, hasAnyValidAccess);
                    return accessCheck.visible && hasAnyValidAccess;
                })
                .map(({ course, accessStatus }) => {
                    const accessIndex = (userData.access || []).findIndex((a: any) => 
                        a.targetId === course.id && a.type === 'course' && a.isActive
                    );
                    const access = accessIndex !== -1 ? userData.access[accessIndex] : freePassAccess;
                    const hasAnyValidAccess = accessStatus.acessoTurmaAtivo || accessStatus.acessoNexusAtivo;
                    const accessCheck = canAccessResource(course, userData.email, userData.role, hasFreePass, hasAnyValidAccess);
                    
                    // Fallback logic for dates
                    const startDate = accessStatus.acessoTurmaAtivo
                        ? (access?.diaInicio || access?.startDate || access?.grantedAt || access?.createdAt || access?.starts_at || access?.startsAt)
                        : undefined;
                    const endDate = accessStatus.acessoTurmaAtivo
                        ? (access?.diaFim || access?.endDate || access?.expiresAt || access?.expires_at || access?.finishedAt)
                        : undefined;
                    const grantedAt = access?.createdAt || access?.grantedAt || access?.diaInicio || access?.startsAt;

                    return { 
                        ...course, 
                        isBlocked: accessCheck.isBlocked || course.isBlocked || course.status === 'blocked',
                        unlockDate: accessCheck.unlockDate || course.unlockDate,
                        grantedAt,
                        startDate,
                        endDate,
                        orderIndex: access?.orderIndex || 0,
                        accessIndex: accessIndex !== -1 ? accessIndex : 999,
                        isScholarship: access?.isScholarship || false,
                        acessoTurmaAtivo: accessStatus.acessoTurmaAtivo,
                        acessoNexusAtivo: accessStatus.acessoNexusAtivo,
                        isNexusOnlyAccess: accessStatus.isNexusOnlyAccess
                    };
                })
                .sort((a, b) => a.accessIndex - b.accessIndex);

            // Filtrar produtos que o usuário ainda NÃO tem matrícula ativa de turma e que dão acesso a cursos
            const unownedProducts = hasFreePass ? [] : allProducts.filter(product => {
                if (product.type === 'ADDON_NEXUS') return false;
                const productCourseIds = product.linkedResources?.onlineCourses || [];
                return productCourseIds.length > 0 && productCourseIds.some(cid => !activeTurmaCourseIds.includes(cid));
            });

            setMyCourses(allowedCourses);
            setAvailableProducts(unownedProducts);
            setFilteredCourses(allowedCourses);
            setCategories(allCategories);
        } catch (error) {
            console.error("Erro ao carregar cursos do aluno:", error);
        } finally {
            setLoading(false);
        }
    };
    loadData();
  }, [userData]);

  // 1.1. Lógica para abrir curso via URL
  useEffect(() => {
    if (courseId && myCourses.length > 0) {
      const course = myCourses.find(c => c.id === courseId);
      if (course) {
        setSelectedCourse(course);
      }
    }

    // Checkout direto via link de oferta
    const productIdParam = searchParams.get('productId');
    const offerIdParam = searchParams.get('offerId');

    if (productIdParam && availableProducts.length > 0) {
      const product = availableProducts.find(p => p.id === productIdParam);
      if (product) {
        setCheckoutProduct(product);
        if (offerIdParam) {
          setSelectedOfferId(offerIdParam);
        }
      }
    }
  }, [courseId, myCourses, availableProducts, searchParams]);

  // 2. Lógica de Filtragem (Pesquisa/Categoria)
  useEffect(() => {
    const results = myCourses.filter(course => {
      // Filtro de Texto (Nome ou Órgão)
      const matchesSearch = 
        course.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (course.organization && course.organization.toLowerCase().includes(searchTerm.toLowerCase()));
      
      // Filtro de Categoria
      const matchesCategory = selectedCategory ? course.categoryId === selectedCategory : true;
      
      // Filtro de Subcategoria
      const matchesSubcategory = selectedSubcategory ? course.subcategoryId === selectedSubcategory : true;

      return matchesSearch && matchesCategory && matchesSubcategory;
    });
    setFilteredCourses(results);
  }, [searchTerm, selectedCategory, selectedSubcategory, myCourses]);

  // Helper para subcategorias do select
  const activeCategoryObj = categories.find(c => c.id === selectedCategory);
  const currentSubcategories = activeCategoryObj ? activeCategoryObj.subcategories : [];

    if (selectedCourse) {
      return (
          <CourseDetails 
              course={selectedCourse} 
              onBack={() => setSelectedCourse(null)} 
          />
      );
    }

  if (loading) {
    return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4">
            <Loader2 size={40} className="animate-spin text-red-600" />
            <p className="text-zinc-500 text-xs font-bold uppercase tracking-widest">Carregando seus cursos...</p>
        </div>
    );
  }

  // Grid de Resultados
  const regularCourses = filteredCourses.filter(c => c.type === 'REGULAR' || !c.type);
  const isolatedCourses = filteredCourses.filter(c => c.type === 'ISOLADO');

  return (
    <div className="max-w-[1600px] mx-auto p-6 md:p-8 space-y-8 animate-in fade-in pb-20">
      
      {/* Título */}
      <div className="flex flex-col gap-1.5">
        <span className="z-kicker">Acervo de Videoaulas</span>
        <h2 className="text-3xl md:text-4xl font-bold text-[#F4F4F5] tracking-[-0.025em] uppercase">
            Cursos <span className="text-red-600">Online</span>
        </h2>
        <p className="text-[#A1A1AA] text-sm">
            Acesse suas videoaulas e materiais exclusivos.
        </p>
      </div>

      {/* Barra de Filtros Unificada (.z-surface, sem bordas duplas) */}
      <div className="z-surface !bg-[#0C0D10] !bg-none rounded-xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_12px_32px_-16px_rgba(0,0,0,0.75)] flex flex-col md:flex-row md:items-center md:h-11 divide-y md:divide-y-0 md:divide-x divide-white/[0.08] overflow-hidden">
        
        <div className="flex items-center gap-2 px-3.5 h-10 md:h-full z-kicker !text-zinc-400 shrink-0 select-none">
            <Filter size={13} className="text-zinc-500" />
            <span>Filtros</span>
        </div>

        {/* Select Categoria */}
        <div className="relative w-full md:w-52 lg:w-56 h-10 md:h-full shrink-0">
            <select
                value={selectedCategory}
                onChange={(e) => { setSelectedCategory(e.target.value); setSelectedSubcategory(''); }}
                aria-label="Filtrar por categoria"
                className="w-full h-full bg-transparent px-3.5 pr-8 text-xs font-medium text-zinc-200 hover:text-white focus:bg-white/[0.03] outline-none appearance-none cursor-pointer transition-colors"
            >
                <option value="" className="bg-[#12141A] text-zinc-100">Todas as Categorias</option>
                {categories.map(cat => (
                    <option key={cat.id} value={cat.id} className="bg-[#12141A] text-zinc-100">{cat.name}</option>
                ))}
            </select>
            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-500">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
            </div>
        </div>

        {/* Select Subcategoria */}
        <div className="relative w-full md:w-52 lg:w-56 h-10 md:h-full shrink-0">
            <select
                value={selectedSubcategory}
                onChange={(e) => setSelectedSubcategory(e.target.value)}
                disabled={!selectedCategory}
                aria-label="Filtrar por subcategoria"
                className="w-full h-full bg-transparent px-3.5 pr-8 text-xs font-medium text-zinc-200 hover:text-white focus:bg-white/[0.03] outline-none appearance-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            >
                <option value="" className="bg-[#12141A] text-zinc-100">Todas as Subcategorias</option>
                {currentSubcategories.map((sub, idx) => (
                    <option key={idx} value={sub} className="bg-[#12141A] text-zinc-100">{sub}</option>
                ))}
            </select>
            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-500">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
            </div>
        </div>

        {/* Campo de Busca */}
        <div className="flex-1 w-full h-10 md:h-full relative flex items-center">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3.5 pointer-events-none" />
            <input 
                type="text" 
                placeholder="Buscar por nome ou órgão..." 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-full bg-transparent pl-9 pr-3.5 text-xs font-medium text-zinc-100 focus:bg-white/[0.03] outline-none placeholder:text-zinc-500 transition-colors"
            />
        </div>
      </div>

      {/* Grid de Resultados */}
      {filteredCourses.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 border border-dashed border-white/[0.1] rounded-2xl bg-[#0C0D10]/60 text-center">
            <div className="bg-[#12141A] border border-white/[0.08] p-4 rounded-full mb-4 text-zinc-400">
                <PlayCircle size={28} />
            </div>
            <h3 className="text-zinc-200 font-semibold uppercase tracking-wide text-sm">Nenhum curso encontrado</h3>
            <p className="text-zinc-500 text-xs mt-2 max-w-md">
                {myCourses.length === 0 
                    ? "Você ainda não possui cursos liberados em sua conta. Entre em contato com o suporte." 
                    : "Tente ajustar os filtros de busca para encontrar o que procura."}
            </p>
        </div>
      ) : (
        <div className="space-y-12">
            {/* Seção Cursos Regulares */}
            {regularCourses.length > 0 && (
                <div className="space-y-5">
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
                        <div className="flex items-center gap-3">
                            <div className="h-5 w-1 bg-red-600 rounded-full" />
                            <h3 className="text-lg font-bold text-[#F4F4F5] uppercase tracking-[-0.015em]">
                                Cursos <span className="text-red-600">Regulares</span>
                            </h3>
                        </div>
                        <span className="z-kicker z-num">
                            {regularCourses.length} {regularCourses.length === 1 ? 'curso' : 'cursos'}
                        </span>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
                        {regularCourses.map(course => {
                            const isMaintenance = course.maintenanceMode?.enabled && !course.maintenanceMode?.whitelistedUsers?.includes(userData?.email || '');
                            return (
                                <StudentCourseCard 
                                    key={course.id} 
                                    course={course} 
                                    isMaintenance={isMaintenance}
                                    isNexusOnlyAccess={Boolean((course as any).isNexusOnlyAccess)}
                                    onClick={() => setSelectedCourse(course)}
                                />
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Seção Cursos Isolados */}
            {isolatedCourses.length > 0 && (
                <div className="space-y-5">
                    <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
                        <div className="flex items-center gap-3">
                            <div className="h-5 w-1 bg-zinc-500 rounded-full" />
                            <h3 className="text-lg font-bold text-[#F4F4F5] uppercase tracking-[-0.015em]">
                                Cursos <span className="text-zinc-400">Isolados</span>
                            </h3>
                        </div>
                        <span className="z-kicker z-num">
                            {isolatedCourses.length} {isolatedCourses.length === 1 ? 'curso' : 'cursos'}
                        </span>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
                        {isolatedCourses.map(course => {
                            const isMaintenance = course.maintenanceMode?.enabled && !course.maintenanceMode?.whitelistedUsers?.includes(userData?.email || '');
                            return (
                                <StudentCourseCard 
                                    key={course.id} 
                                    course={course} 
                                    isMaintenance={isMaintenance}
                                    isNexusOnlyAccess={Boolean((course as any).isNexusOnlyAccess)}
                                    onClick={() => setSelectedCourse(course)}
                                />
                            );
                        })}
                    </div>
                </div>
            )}

            {/* SEÇÃO DA LOJA (Produtos não adquiridos) */}
            {availableProducts.length > 0 && (
                <div className="space-y-5 pt-8 border-t border-white/[0.07]">
                    <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <div className="h-5 w-1 bg-amber-500 rounded-full" />
                            <h3 className="text-lg font-bold text-[#F4F4F5] uppercase tracking-[-0.015em]">
                                Expandir <span className="text-amber-500">Biblioteca</span>
                            </h3>
                        </div>
                        <span className="bg-[#0C0D10] border border-white/[0.08] px-3 py-1 rounded-lg z-kicker z-num !text-zinc-300">
                            {availableProducts.length} pacotes disponíveis
                        </span>
                    </div>
                    
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
                        {availableProducts.map(product => {
                            const defaultOffer = product.offers?.find(o => o.isDefault);
                            return (
                                <StudentCourseCard 
                                    key={product.id} 
                                    course={product} 
                                    isLocked={true}
                                    price={defaultOffer?.price || product.price}
                                    onClick={(p) => {
                                        setCheckoutProduct(p);
                                        setSelectedOfferId(null);
                                    }}
                                />
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
      )}

      {/* MODAL DE CHECKOUT */}
      {checkoutProduct && (
          <CheckoutModal 
              product={checkoutProduct}
              offerId={selectedOfferId}
              onClose={() => {
                  setCheckoutProduct(null);
                  setSelectedOfferId(null);
              }}
              onSuccess={() => {
                  // O webhook vai liberar, mas podemos dar um feedback ou refresh
                  window.location.reload();
              }}
          />
      )}
    </div>
  );
}
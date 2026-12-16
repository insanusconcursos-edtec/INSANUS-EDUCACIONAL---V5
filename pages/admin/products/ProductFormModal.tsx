import React, { useState, useEffect } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { X, Save, AlertCircle, Upload, ChevronDown, ChevronUp, Search, Plus, Trash2, Copy, Check, Globe, ArrowLeft, QrCode, MapPin, CreditCard, Receipt, Timer, Users2, Sparkles } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { QRCodeCanvas } from 'qrcode.react';
import { Product, ProductType, ProductOffer, ProductSplit, PRODUCT_TYPE_LABELS } from '../../../types/product';
import { createProduct, updateProduct, uploadProductCover, getProducts } from '../../../services/productService';
import { syncProductResourcesForStudents } from '../../../services/userService';
import { getPlans } from '../../../services/planService';
import { Plan } from '../../../types/plan';
import { courseService } from '../../../services/courseService';
import { OnlineCourse } from '../../../types/course';
import { getSimulatedClasses, SimulatedExam } from '../../../services/simulatedService';
import { classService } from '../../../services/classService';
import { Class } from '../../../types/class';
import { liveEventService } from '../../../services/liveEventService';
import { LiveEvent } from '../../../types/liveEvent';
import { presentialEventService } from '../../../services/presentialEventService';
import { PresentialEvent } from '../../../types/presentialEvent';
import { coproducerService } from '../../../services/coproducerService';
import { Coproducer } from '../../../types/coproducer';
import { useAuth } from '../../../contexts/AuthContext';
import { Users, DollarSign } from 'lucide-react';
import { NEXUS_PRESET_PROJECTS, getNexusProjectLabel, normalizeNexusProjectIds } from '../../../services/nexusService';

interface ProductFormModalProps {
  product: Product | null;
  onClose: () => void;
  onSave: () => void;
}

export default function ProductFormModal({ product, onClose, onSave }: ProductFormModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { currentUser } = useAuth();

  // Form State
  const [name, setName] = useState(product?.name || '');
  const [offers, setOffers] = useState<ProductOffer[]>(
    product?.offers && product.offers.length > 0
      ? product.offers.map(o => ({
          ...o,
          accessType: o.accessType || (o.accessDays === null ? 'indeterminate' : 'days'),
          accessDays: o.accessDays !== undefined ? o.accessDays : (product?.accessDays || 365)
        }))
      : [{
          id: Math.random().toString(36).substr(2, 9),
          name: 'Oferta Padrão',
          price: product?.price || 0,
          originalPrice: 0,
          enrollmentFee: 0,
          isDefault: true,
          isActive: true,
          accessType: product?.accessDays === null ? 'indeterminate' : 'days',
          accessDays: product?.accessDays || 365
        }]
  );
  const [coproduction, setCoproduction] = useState<ProductSplit[]>(product?.coproduction || []);
  const [gatewayId, setGatewayId] = useState(product?.gatewayId || '');
  const [type, setType] = useState<ProductType>(product?.type || 'COMBO');
  const [accessDays, setAccessDays] = useState(product?.accessDays || 365);
  const [coverUrl, setCoverUrl] = useState(product?.coverUrl || '');
  const [checkoutCoverUrl, setCheckoutCoverUrl] = useState(product?.checkoutCoverUrl || '');
  const [active, setActive] = useState<boolean>(product?.active !== false);
  const [isFreePass, setIsFreePass] = useState<boolean>(product?.isFreePass || false);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadingCheckout, setIsUploadingCheckout] = useState(false);
  const [searchTerms] = useState({ plans: '', courses: '', classes: '', simulated: '', liveEvents: '', presentialEvents: '' });
  const [expanded, setExpanded] = useState({ plans: false, courses: false, classes: false, simulated: false, liveEvents: false, presentialEvents: false });
  const [qrCodeOffer, setQrCodeOffer] = useState<ProductOffer | null>(null);

  // Linked Resources State
  const [linkedPlans, setLinkedPlans] = useState<string[]>(product?.linkedResources?.plans || []);
  const [linkedCourses, setLinkedCourses] = useState<string[]>(product?.linkedResources?.onlineCourses || []);
  const [linkedClasses, setLinkedClasses] = useState<string[]>(product?.linkedResources?.presentialClasses || []);
  const [linkedSimulated, setLinkedSimulated] = useState<string[]>(product?.linkedResources?.simulated || []);
  const [linkedLiveEvents, setLinkedLiveEvents] = useState<string[]>(product?.linkedResources?.liveEvents || product?.liveEventIds || []);
  const [linkedPresentialEvents, setLinkedPresentialEvents] = useState<string[]>(product?.linkedResources?.presentialEvents || []);

  // ADDON_NEXUS State (mantido separado de linkedResources para não liberar matrícula cheia)
  const [nexusProjectIds, setNexusProjectIds] = useState<number[]>(
    normalizeNexusProjectIds(product?.nexus_projetos_ids)
  );
  const [customNexusProjectId, setCustomNexusProjectId] = useState('');
  const [nexusTargetPlans, setNexusTargetPlans] = useState<string[]>(
    product?.nexusTargetResources?.plans || []
  );
  const [nexusTargetCourses, setNexusTargetCourses] = useState<string[]>(
    product?.nexusTargetResources?.onlineCourses || []
  );
  const [nexusTargetClasses, setNexusTargetClasses] = useState<string[]>(
    product?.nexusTargetResources?.presentialClasses || []
  );

  // Available Resources State
  const [availablePlans, setAvailablePlans] = useState<Plan[]>([]);
  const [availableCourses, setAvailableCourses] = useState<OnlineCourse[]>([]);
  const [availableClasses, setAvailableClasses] = useState<Class[]>([]);
  const [availableSimulated, setAvailableSimulated] = useState<SimulatedExam[]>([]);
  const [availableLiveEvents, setAvailableLiveEvents] = useState<LiveEvent[]>([]);
  const [availablePresentialEvents, setAvailablePresentialEvents] = useState<PresentialEvent[]>([]);
  const [availableProducts, setAvailableProducts] = useState<Product[]>([]);
  const [availableCoproducers, setAvailableCoproducers] = useState<Coproducer[]>([]);
  const [activeTab, setActiveTab] = useState<'resources' | 'split'>('resources');

  useEffect(() => {
    const loadResources = async () => {
      try {
        const [plans, courses, classes, simulated, liveEvents, presentialEvents, coproducers, productsList] = await Promise.all([
          getPlans(),
          courseService.getCourses(),
          classService.getClasses(),
          getSimulatedClasses(),
          liveEventService.getLiveEvents(),
          presentialEventService.getEvents(),
          coproducerService.getAll(),
          getProducts()
        ]);
        setAvailablePlans(plans);
        setAvailableCourses(courses);
        setAvailableClasses(classes);
        setAvailableSimulated(simulated);
        setAvailableLiveEvents(liveEvents);
        setAvailablePresentialEvents(presentialEvents);
        setAvailableCoproducers(coproducers);
        setAvailableProducts(productsList);
      } catch (err) {
        console.error('Failed to load resources:', err);
        setError('Erro ao carregar recursos disponíveis.');
      }
    };
    loadResources();
  }, []);

  // Auto-fill name for Presential Events if empty
  useEffect(() => {
    if (type === 'EVENTO_PRESENCIAL' && linkedPresentialEvents.length === 1 && !name) {
      const event = availablePresentialEvents.find(e => e.id === linkedPresentialEvents[0]);
      if (event) {
        setName(event.title);
      }
    }
  }, [type, linkedPresentialEvents, availablePresentialEvents]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    if (!name || !type) {
      setError('Preencha todos os campos obrigatórios.');
      setLoading(false);
      return;
    }

    if (offers.length === 0) {
      setError('Adicione pelo menos uma oferta ao produto.');
      setLoading(false);
      return;
    }

    if (!offers.some(o => o.isDefault)) {
      setError('Selecione uma oferta como padrão (Default).');
      setLoading(false);
      return;
    }

    // Validação de Coprodução
    const totalPercentage = coproduction.reduce((acc, curr) => acc + curr.percentage, 0);
    if (totalPercentage > 100) {
      setError(`A soma das porcentagens (${totalPercentage}%) não pode ultrapassar 100%.`);
      setLoading(false);
      return;
    }

    const defaultOffer = offers.find(o => o.isDefault) || offers[0];
    const isNexusAddon = type === 'ADDON_NEXUS';
    const normalizedLinkedResources = isNexusAddon
      ? {
          plans: [],
          onlineCourses: [],
          presentialClasses: [],
          simulated: [],
          liveEvents: [],
          presentialEvents: []
        }
      : {
          plans: linkedPlans,
          onlineCourses: linkedCourses,
          presentialClasses: linkedClasses,
          simulated: linkedSimulated,
          liveEvents: linkedLiveEvents,
          presentialEvents: linkedPresentialEvents
        };

    const productData = {
      name,
      offers,
      coproduction,
      gatewayId,
      type,
      accessDays:
        defaultOffer?.accessType === 'indeterminate'
          ? null
          : defaultOffer?.accessDays || 365,
      coverUrl,
      checkoutCoverUrl,
      active,
      isFreePass: isNexusAddon ? false : isFreePass,
      linkedResources: normalizedLinkedResources,
      liveEventIds: isNexusAddon ? [] : linkedLiveEvents,
      nexus_projetos_ids: isNexusAddon ? normalizeNexusProjectIds(nexusProjectIds) : [],
      nexusProjectIds: isNexusAddon ? normalizeNexusProjectIds(nexusProjectIds) : [],
      nexusTargetResources: isNexusAddon
        ? {
            plans: nexusTargetPlans,
            onlineCourses: nexusTargetCourses,
            presentialClasses: nexusTargetClasses,
          }
        : undefined
    };

    try {
      if (product?.id) {
        await updateProduct(product.id, productData);
        // Sincroniza os acessos dos alunos se o produto já existir e não for add-on exclusivo do Nexus
        if (!isNexusAddon) {
          await syncProductResourcesForStudents(product.id, productData.linkedResources);
        }
      } else {
        await createProduct(productData);
      }
      onSave();
    } catch (err) {
      console.error('Failed to save product:', err);
      setError('Erro ao salvar produto. Verifique os dados e tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const addOffer = () => {
    const newOffer: ProductOffer = {
      id: Math.random().toString(36).substr(2, 9),
      name: '',
      price: 0,
      originalPrice: 0,
      enrollmentFee: 0,
      isDefault: offers.length === 0,
      isActive: true,
      isAffiliationEnabled: false,
      affiliateCommission: 0,
      pixDiscount: 0,
      boletoDiscount: 0,
      accessType: 'days',
      accessDays: 365
    };
    setOffers([...offers, newOffer]);
  };

  const removeOffer = (id: string) => {
    setOffers(offers.filter(o => o.id !== id));
  };

  const updateOffer = (id: string, updates: Partial<ProductOffer>) => {
    setOffers(offers.map(o => o.id === id ? { ...o, ...updates } : o));
  };

  const setDefaultOffer = (id: string) => {
    setOffers(offers.map(o => ({ ...o, isDefault: o.id === id })));
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyOfferLink = (offerId: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/checkout/${offerId}`;
    navigator.clipboard.writeText(link);
    setCopiedId(offerId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const addCoproducer = (coproducerId: string) => {
    const partner = availableCoproducers.find(c => c.id === coproducerId);
    if (!partner) return;
    
    if (coproduction.find(c => c.coproducerId === coproducerId)) {
      setError('Este coprodutor já foi adicionado.');
      return;
    }

    const newSplit: ProductSplit = {
      id: Math.random().toString(36).substr(2, 9),
      productId: product?.id || 'new',
      coproducerId: partner.id,
      coproducerName: partner.name,
      coproducerEmail: partner.email,
      percentage: 0,
      pagarmeRecipientId: partner.pagarmeRecipientId || '' // Agora automático
    };
    setCoproduction([...coproduction, newSplit]);
  };

  const removeCoproducer = (id: string) => {
    setCoproduction(coproduction.filter(c => c.id !== id));
  };

  const updateCoproducer = (id: string, updates: Partial<ProductSplit>) => {
    setCoproduction(coproduction.map(c => c.id === id ? { ...c, ...updates } : c));
  };

  const toggleNexusProjectId = (projectId: number) => {
    setNexusProjectIds((prev) =>
      prev.includes(projectId)
        ? prev.filter((id) => id !== projectId)
        : [...prev, projectId].sort((a, b) => a - b)
    );
  };

  const handleAddCustomNexusProjectId = () => {
    const parsed = Number(customNexusProjectId.trim());
    if (!Number.isInteger(parsed) || parsed <= 0) {
      toast.error('Informe um ID numérico inteiro positivo válido para o projeto NEXUS.');
      return;
    }
    if (!nexusProjectIds.includes(parsed)) {
      setNexusProjectIds((prev) => [...prev, parsed].sort((a, b) => a - b));
    }
    setCustomNexusProjectId('');
  };

  const productTypes: ProductType[] = [
    'COMBO',
    'PLANO',
    'TURMA_ONLINE',
    'CURSO_ISOLADO',
    'SIMULADO',
    'EVENTO',
    'EVENTO_PRESENCIAL',
    'ADDON_NEXUS',
  ];

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col">
      {/* Sticky Header */}
      <div className="sticky top-0 z-40 bg-zinc-900 border-b border-zinc-800 shadow-xl px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-6">
            <button
              onClick={onClose}
              className="p-2 hover:bg-zinc-800 rounded-full transition-colors text-zinc-400 hover:text-white"
            >
              <ArrowLeft size={24} />
            </button>
            <div>
              <h2 className="text-2xl font-bold text-white uppercase tracking-tighter">
                {product ? 'Editar Produto' : 'Novo Produto'}
              </h2>
              {product && <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">{product.name}</span>}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-6 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-black uppercase tracking-widest rounded-lg transition-all"
            >
              Cancelar
            </button>
            <button
              form="product-form"
              type="submit"
              disabled={loading}
              className="flex items-center gap-2 px-8 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-black uppercase tracking-widest rounded-lg transition-all shadow-lg shadow-red-600/20 disabled:opacity-50"
            >
              {loading ? (
                <>CARREGANDO...</>
              ) : (
                <>
                  <Save size={16} />
                  Salvar Produto
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 max-w-7xl mx-auto w-full p-8">
        {error && (
          <div className="mb-8 p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-start gap-4 animate-in fade-in slide-in-from-top-4">
            <AlertCircle className="text-red-500 shrink-0 mt-0.5" size={20} />
            <p className="text-red-400 text-sm font-medium">{error}</p>
          </div>
        )}

        <form id="product-form" onSubmit={handleSubmit} className="space-y-12">
          {/* Section: Basic Info */}
          <section className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
            <div className="px-8 py-6 border-b border-zinc-800/50 bg-zinc-900/30">
              <h3 className="text-sm font-black text-white uppercase tracking-[0.2em]">Informações Gerais</h3>
            </div>
            <div className="p-8">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8">
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2">
                    Nome Interno do Produto *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Combo Polícia Civil VIP"
                    className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl px-4 py-3 focus:outline-none focus:border-red-500 transition-colors"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2">
                    Tipo de Produto *
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as ProductType)}
                    className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl px-4 py-3 focus:outline-none focus:border-red-500 appearance-none transition-colors"
                    required
                  >
                    {productTypes.map(t => (
                      <option key={t} value={t}>{PRODUCT_TYPE_LABELS[t]}</option>
                    ))}
                  </select>
                </div>

                {type === 'EVENTO_PRESENCIAL' && linkedPresentialEvents.length > 0 && (
                  <div className="md:col-span-2 p-6 bg-zinc-950/50 border border-zinc-800 rounded-2xl space-y-6">
                    <div className="flex items-center gap-2 text-red-500 mb-2">
                      <MapPin size={18} />
                      <h3 className="text-sm font-black uppercase tracking-widest">Informações do Evento Presencial</h3>
                    </div>
                    
                    {linkedPresentialEvents.map(eventId => {
                      const event = availablePresentialEvents.find(e => e.id === eventId);
                      if (!event) return null;
                      return (
                        <div key={eventId} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                          <div className="space-y-1">
                            <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Ingressos</span>
                            <p className="text-sm font-bold text-white">{event.totalTickets} cadeiras</p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Data</span>
                            <p className="text-sm font-bold text-white">
                              {event.date ? formatInTimeZone(typeof event.date === 'object' && 'seconds' in event.date ? new Date(event.date.seconds * 1000) : new Date(event.date), 'UTC', 'dd/MM/yyyy') : 'A definir'}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Local</span>
                            <p className="text-sm font-bold text-white">
                              {event.locationType === 'POLO_RI' ? 'Polo INSANUS CONCURSOS (Rio Branco/AC)' : 
                               event.locationType === 'POLO_PV' ? 'Polo GABARITO CONCURSOS (Porto Velho/RO)' : 
                               event.customLocation || 'Não definido'}
                            </p>
                          </div>
                          <div className="space-y-1">
                            <span className="text-[10px] font-black text-zinc-500 uppercase tracking-widest">Início</span>
                            <p className="text-sm font-bold text-white">{event.startTime}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2">
                    Status de Vendas *
                  </label>
                  <select
                    value={active ? 'true' : 'false'}
                    onChange={(e) => setActive(e.target.value === 'true')}
                    className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl px-4 py-3 focus:outline-none focus:border-red-500 appearance-none transition-colors font-bold"
                  >
                    <option value="true">ATIVO (Liberado)</option>
                    <option value="false">INATIVO (Bloqueado)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-widest mb-2">
                    Passe Livre (Free Pass)
                  </label>
                  <label className="flex items-center gap-3 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 cursor-pointer hover:border-zinc-700 transition-colors">
                    <input
                      type="checkbox"
                      checked={isFreePass}
                      onChange={(e) => setIsFreePass(e.target.checked)}
                      className="w-4 h-4 rounded border-zinc-700 bg-zinc-900 text-red-600 focus:ring-red-500"
                    />
                    <span className="text-xs font-bold text-white">Garante Acesso Total (Free Pass) a todos os recursos</span>
                  </label>
                </div>
              </div>
            </div>
          </section>

          {/* Section: Offers */}
          <section className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
            <div className="px-8 py-6 border-b border-zinc-800/50 bg-zinc-900/30 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-white uppercase tracking-[0.2em]">Ofertas e Precificação</h3>
                <p className="text-[10px] text-zinc-500 uppercase font-black tracking-tight mt-1">Configure múltiplos checkouts e regras de afiliação.</p>
              </div>
              <button
                type="button"
                onClick={addOffer}
                className="flex items-center gap-2 bg-zinc-800 hover:bg-zinc-700 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border border-zinc-700"
              >
                <Plus size={14} />
                Adicionar Oferta
              </button>
            </div>
            
            <div className="p-8 space-y-6">
              {offers.map((offer) => (
                <div 
                  key={offer.id} 
                  className={`p-6 bg-zinc-950 border rounded-2xl transition-all ${
                    offer.isDefault ? 'border-red-600/40 shadow-2xl shadow-red-600/5' : 'border-zinc-800'
                  }`}
                >
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 xl:gap-10 items-start">
                    <div className="xl:col-span-4 space-y-6">
                      <div>
                        <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-2">Nome da Oferta</label>
                        <input
                          type="text"
                          value={offer.name}
                          onChange={(e) => updateOffer(offer.id, { name: e.target.value })}
                          placeholder="Ex: Preço Promocional"
                          className="w-full bg-zinc-900 border border-zinc-800 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-red-500 transition-all font-bold"
                        />
                      </div>

                      {/* Prazo de Acesso por Oferta */}
                      <div>
                        <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-2">Prazo de Acesso</label>
                        <div className="grid grid-cols-2 gap-2 mb-2">
                          <button
                            type="button"
                            onClick={() => updateOffer(offer.id, { accessType: 'days', accessDays: offer.accessDays || 365 })}
                            className={`py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                              (offer.accessType !== 'indeterminate') 
                                ? 'bg-red-600/10 text-red-500 border-red-500/40' 
                                : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                            }`}
                          >
                            Dias Específicos
                          </button>
                          <button
                            type="button"
                            onClick={() => updateOffer(offer.id, { accessType: 'indeterminate', accessDays: null })}
                            className={`py-2 rounded-xl text-[10px] font-black uppercase tracking-wider border transition-all ${
                              (offer.accessType === 'indeterminate') 
                                ? 'bg-emerald-600/10 text-emerald-500 border-emerald-500/40' 
                                : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                            }`}
                          >
                            Indeterminado (Vitalício)
                          </button>
                        </div>
                        {offer.accessType !== 'indeterminate' ? (
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600 font-bold text-[10px]">DIAS</span>
                            <input
                              type="number"
                              min="1"
                              value={offer.accessDays !== null && offer.accessDays !== undefined ? offer.accessDays : 365}
                              onChange={(e) => {
                                const val = parseInt(e.target.value);
                                updateOffer(offer.id, { accessDays: isNaN(val) ? 365 : val });
                              }}
                              className="w-full bg-zinc-900 border border-zinc-800 text-white rounded-xl pl-14 pr-4 py-3 text-sm focus:outline-none focus:border-red-500 transition-all font-mono font-bold"
                              placeholder="365"
                            />
                          </div>
                        ) : (
                          <div className="p-3 bg-emerald-500/5 border border-emerald-500/20 rounded-xl text-center">
                            <span className="text-[10px] font-bold text-emerald-400 uppercase tracking-wide">
                              Acesso vitalício / sem limite de tempo
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-2">Preço (R$)</label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600 font-bold text-[10px]">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={offer.price || ''}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                updateOffer(offer.id, { price: isNaN(val) ? 0 : val });
                              }}
                              className="w-full bg-zinc-900 border border-zinc-800 text-white rounded-xl pl-8 pr-2 py-3 text-sm focus:outline-none focus:border-red-500 transition-all font-mono font-bold"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-2">De (R$)</label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600 font-bold text-[10px]">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={offer.originalPrice || ''}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                updateOffer(offer.id, { originalPrice: isNaN(val) ? 0 : val });
                              }}
                              className="w-full bg-zinc-900 border border-zinc-800 text-zinc-500 rounded-xl pl-8 pr-2 py-3 text-sm focus:outline-none focus:border-red-500 transition-all font-mono font-bold"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-2">Matrícula (R$)</label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-600 font-bold text-[10px]">R$</span>
                            <input
                              type="number"
                              step="0.01"
                              value={offer.enrollmentFee || ''}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                updateOffer(offer.id, { enrollmentFee: isNaN(val) ? 0 : val });
                              }}
                              className="w-full bg-zinc-900 border border-zinc-800 text-emerald-500 rounded-xl pl-8 pr-2 py-3 text-sm focus:outline-none focus:border-emerald-500 transition-all font-mono font-bold"
                            />
                          </div>
                          {offer.enrollmentFee && offer.enrollmentFee > 0 && (
                            <button
                              type="button"
                              onClick={() => updateOffer(offer.id, { isEnrollmentFeeExempt: !offer.isEnrollmentFeeExempt })}
                              className={`mt-2 w-full flex items-center justify-center gap-2 py-1.5 rounded-lg border text-[8px] font-black uppercase tracking-widest transition-all ${
                                offer.isEnrollmentFeeExempt 
                                  ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/30' 
                                  : 'bg-zinc-900/50 text-zinc-600 border-zinc-800 hover:border-zinc-700'
                              }`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${offer.isEnrollmentFeeExempt ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-800'}`} />
                              {offer.isEnrollmentFeeExempt ? 'Taxa Isenta' : 'Conceder Isenção'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="xl:col-span-5 space-y-4">
                      <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                        <div className="flex items-center justify-between mb-4">
                          <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em]">Config. Afiliação</label>
                          <button
                            type="button"
                            onClick={() => updateOffer(offer.id, { isAffiliationEnabled: !offer.isAffiliationEnabled })}
                            className={`
                              relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none
                              ${offer.isAffiliationEnabled ? 'bg-emerald-500' : 'bg-zinc-800'}
                            `}
                          >
                            <span
                              className={`
                                pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out
                                ${offer.isAffiliationEnabled ? 'translate-x-5' : 'translate-x-0'}
                              `}
                            />
                          </button>
                        </div>
                        
                        <div className="flex items-center gap-2">
                          <div className="flex-1">
                            <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Comissão (%)</p>
                            <input 
                              type="number"
                              disabled={!offer.isAffiliationEnabled}
                              value={offer.affiliateCommission || 0}
                              onChange={(e) => updateOffer(offer.id, { affiliateCommission: Number(e.target.value) })}
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-emerald-500 disabled:opacity-20"
                            />
                          </div>
                          <div className="flex-1">
                            <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Valor Final</p>
                            <div className="px-2 py-1.5 bg-emerald-500/5 rounded-lg text-emerald-500 font-mono font-bold text-xs border border-emerald-500/10 truncate">
                              R$ {((offer.price * (offer.affiliateCommission || 0)) / 100).toFixed(2)}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                        <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em] block mb-3 text-center">Descontos Adicionais</label>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Desconto PIX (%)</p>
                            <input 
                              type="number"
                              value={offer.pixDiscount || 0}
                              onChange={(e) => updateOffer(offer.id, { pixDiscount: Number(e.target.value) })}
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-[10px] font-mono font-bold text-red-500 text-center"
                              placeholder="0"
                            />
                          </div>
                          <div>
                            <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Desconto Boleto (%)</p>
                            <input 
                              type="number"
                              value={offer.boletoDiscount || 0}
                              onChange={(e) => updateOffer(offer.id, { boletoDiscount: Number(e.target.value) })}
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-[10px] font-mono font-bold text-red-500 text-center"
                              placeholder="0"
                            />
                          </div>
                        </div>
                      </div>

                      {type === 'EVENTO_PRESENCIAL' && (
                        <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                          <div className="flex items-center justify-between mb-3">
                            <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em]">Desconto por Pessoa</label>
                            <div 
                              onClick={() => updateOffer(offer.id, { personDiscountEnabled: !offer.personDiscountEnabled })}
                              className={`w-10 h-5 rounded-full relative cursor-pointer transition-all ${offer.personDiscountEnabled ? 'bg-red-500' : 'bg-zinc-800'}`}
                            >
                              <div className={`absolute top-1 left-1 w-3 h-3 bg-white rounded-full transition-all ${offer.personDiscountEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Porcentagem (%)</p>
                            <input 
                              type="number"
                              disabled={!offer.personDiscountEnabled}
                              value={offer.personDiscountPercentage || 0}
                              onChange={(e) => updateOffer(offer.id, { personDiscountPercentage: Number(e.target.value) })}
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-red-500 disabled:opacity-20"
                              placeholder="50"
                            />
                          </div>
                        </div>
                      )}

                      <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                        <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em] block mb-3">Meios de Pagamento</label>
                        <div className="grid grid-cols-3 gap-2 mb-4">
                          {[
                            { id: 'creditCard', label: 'Cartão', icon: CreditCard },
                            { id: 'pix', label: 'PIX', icon: QrCode },
                            { id: 'boleto', label: 'Boleto', icon: Receipt }
                          ].map(method => (
                            <button
                              key={method.id}
                              type="button"
                              onClick={() => {
                                const methods = offer.paymentMethods || { creditCard: true, pix: true, boleto: true };
                                updateOffer(offer.id, { 
                                  paymentMethods: { ...methods, [method.id]: !methods[method.id as keyof typeof methods] } 
                                });
                              }}
                              className={`flex flex-col items-center gap-1 p-2 rounded-lg border transition-all ${
                                (offer.paymentMethods?.[method.id as keyof typeof offer.paymentMethods] ?? true)
                                  ? 'border-red-500/40 bg-red-500/5 text-red-500'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-600'
                              }`}
                            >
                              <method.icon size={12} />
                              <span className="text-[7px] font-black uppercase tracking-tighter">{method.label}</span>
                            </button>
                          ))}
                        </div>
                        
                        <div>
                          <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Parcelamento Máx.</p>
                          <select
                            value={offer.maxInstallments || 12}
                            onChange={(e) => updateOffer(offer.id, { maxInstallments: Number(e.target.value) })}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-red-500"
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => (
                              <option key={n} value={n}>{n}x</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {type === 'EVENTO_PRESENCIAL' && (
                        <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                          <div className="flex items-center justify-between mb-3">
                            <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em]">Urgência / Virada de Lote</label>
                            <div 
                              onClick={() => updateOffer(offer.id, { lotUrgencyEnabled: !offer.lotUrgencyEnabled })}
                              className={`w-10 h-5 rounded-full relative cursor-pointer transition-all ${offer.lotUrgencyEnabled ? 'bg-amber-500' : 'bg-zinc-800'}`}
                            >
                              <div className={`absolute top-1 left-1 w-3 h-3 bg-white rounded-full transition-all ${offer.lotUrgencyEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                            </div>
                          </div>
                          
                          {offer.lotUrgencyEnabled && (
                            <div className="space-y-4 animate-in fade-in duration-300">
                              <div>
                                <label className="block text-[8px] text-zinc-600 font-bold uppercase mb-2">Tipo de Gatilho</label>
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => updateOffer(offer.id, { lotUrgencyType: 'quantity' })}
                                    className={`flex items-center justify-center gap-2 p-2 rounded-lg border text-[9px] font-black uppercase transition-all ${
                                      offer.lotUrgencyType === 'quantity' ? 'bg-amber-500/10 border-amber-500 text-amber-500' : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                                    }`}
                                  >
                                    <Users2 size={12} />
                                    Por Vagas
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => updateOffer(offer.id, { lotUrgencyType: 'date' })}
                                    className={`flex items-center justify-center gap-2 p-2 rounded-lg border text-[9px] font-black uppercase transition-all ${
                                      offer.lotUrgencyType === 'date' ? 'bg-amber-500/10 border-amber-500 text-amber-500' : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                                    }`}
                                  >
                                    <Timer size={12} />
                                    Por Data
                                  </button>
                                </div>
                              </div>

                              {offer.lotUrgencyType === 'quantity' ? (
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1 text-center">Total de Vagas</p>
                                    <input 
                                      type="number"
                                      value={offer.lotQuantityLimit || ''}
                                      onChange={(e) => updateOffer(offer.id, { lotQuantityLimit: Number(e.target.value) })}
                                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white text-center"
                                      placeholder="Ex: 100"
                                    />
                                  </div>
                                  <div>
                                    <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1 text-center">Vendas Fictícias</p>
                                    <input 
                                      type="number"
                                      value={offer.lotFictitiousSoldAmount || ''}
                                      onChange={(e) => updateOffer(offer.id, { lotFictitiousSoldAmount: Number(e.target.value) })}
                                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs font-mono font-bold text-white text-center"
                                      placeholder="Ex: 85"
                                    />
                                  </div>
                                </div>
                              ) : (
                                <div>
                                  <p className="text-[8px] text-zinc-600 font-bold uppercase mb-1">Data/Hora da Virada</p>
                                  <input 
                                    type="datetime-local"
                                    value={offer.lotDateDeadline || ''}
                                    onChange={(e) => updateOffer(offer.id, { lotDateDeadline: e.target.value })}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs font-bold text-white"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {type === 'EVENTO_PRESENCIAL' && linkedPresentialEvents.length > 0 && (
                        <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                          <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em] block mb-3">Preços por Lote</label>
                          <div className="space-y-3">
                            {linkedPresentialEvents.flatMap(eventId => {
                              const event = availablePresentialEvents.find(e => e.id === eventId);
                              return event?.lots || [];
                            }).map(lot => (
                              <div key={lot.id} className="flex items-center justify-between gap-4 p-2 bg-zinc-950 rounded-lg border border-zinc-800">
                                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider">{lot.name}</span>
                                <div className="relative w-32">
                                  <span className="absolute left-2 top-1/2 -translate-y-1/2 text-zinc-600 font-bold text-[10px]">R$</span>
                                  <input 
                                    type="number"
                                    step="0.01"
                                    value={offer.lotPrices?.[lot.id] || ''}
                                    onChange={(e) => {
                                      const newLotPrices = { ...(offer.lotPrices || {}) };
                                      newLotPrices[lot.id] = parseFloat(e.target.value) || 0;
                                      updateOffer(offer.id, { lotPrices: newLotPrices });
                                    }}
                                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-7 pr-2 py-1.5 text-xs font-mono font-bold text-white focus:outline-none focus:border-red-500"
                                    placeholder="0,00"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="xl:col-span-3 flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => updateOffer(offer.id, { isActive: !offer.isActive })}
                          className={`flex-1 flex items-center justify-center gap-2 px-3 py-3 rounded-xl border font-bold text-[9px] tracking-widest transition-all ${
                            offer.isActive ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' : 'bg-zinc-900 text-zinc-600 border border-zinc-800'
                          }`}
                        >
                          <Globe size={14} />
                          {offer.isActive ? 'Visível' : 'Oculto'}
                        </button>

                        <button
                          type="button"
                          onClick={() => setDefaultOffer(offer.id)}
                          className={`flex-1 flex items-center justify-center gap-2 px-3 py-3 rounded-xl border font-bold text-[9px] tracking-widest transition-all ${
                            offer.isDefault ? 'bg-red-600 text-white shadow-xl shadow-red-600/20 border-red-600' : 'bg-zinc-900 text-zinc-500 border border-zinc-800'
                          }`}
                        >
                          <Check size={14} />
                          {offer.isDefault ? 'Favorito' : 'Padrão'}
                        </button>
                      </div>

                      <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                        <div className="flex items-center justify-between mb-4">
                          <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em]">Oferta Condicional</label>
                          <button
                            type="button"
                            onClick={() => updateOffer(offer.id, { isConditional: !offer.isConditional })}
                            className={`
                              relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none
                              ${offer.isConditional ? 'bg-amber-500' : 'bg-zinc-800'}
                            `}
                          >
                            <span
                              className={`
                                pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out
                                ${offer.isConditional ? 'translate-x-5' : 'translate-x-0'}
                              `}
                            />
                          </button>
                        </div>

                        {offer.isConditional && (
                          <div className="space-y-4">
                            <div>
                              <p className="text-[8px] text-zinc-600 font-bold uppercase mb-2">Produtos Requisitados</p>
                              <div className="flex flex-wrap gap-2 mb-2">
                                {(offer.requiredProductIds || []).map(id => {
                                  const p = availableProducts.find(ap => ap.id === id);
                                  return (
                                    <div key={id} className="flex items-center gap-2 bg-zinc-950 border border-zinc-800 px-2 py-1 rounded-lg">
                                      <span className="text-[9px] text-white font-bold">{p?.name || 'Produto Removido'}</span>
                                      <button
                                        type="button"
                                        onClick={() => updateOffer(offer.id, { requiredProductIds: (offer.requiredProductIds || []).filter(rid => rid !== id) })}
                                        className="text-red-500 hover:text-red-400"
                                      >
                                        <X size={10} />
                                      </button>
                                    </div>
                                  );
                                })}
                                {offer.requiredProductId && !offer.requiredProductIds?.includes(offer.requiredProductId) && (
                                  <div className="flex items-center gap-2 bg-zinc-950 border border-zinc-800 px-2 py-1 rounded-lg">
                                    <span className="text-[9px] text-white font-bold italic">
                                      {availableProducts.find(ap => ap.id === offer.requiredProductId)?.name || 'Produto Anterior'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const current = offer.requiredProductIds || [];
                                        updateOffer(offer.id, { 
                                          requiredProductIds: [...current, offer.requiredProductId!],
                                          requiredProductId: undefined 
                                        });
                                      }}
                                      className="text-amber-500 hover:text-amber-400"
                                      title="Migrar para lista múltipla"
                                    >
                                      <Plus size={10} />
                                    </button>
                                  </div>
                                )}
                              </div>
                              <select
                                value=""
                                onChange={(e) => {
                                  if (e.target.value) {
                                    const current = offer.requiredProductIds || [];
                                    if (!current.includes(e.target.value)) {
                                      updateOffer(offer.id, { requiredProductIds: [...current, e.target.value] });
                                    }
                                  }
                                }}
                                className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-[10px] font-bold text-white focus:outline-none focus:border-amber-500"
                              >
                                <option value="">Adicionar produto...</option>
                                {availableProducts
                                  .filter(p => p.id !== product?.id && !(offer.requiredProductIds || []).includes(p.id!))
                                  .map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                  ))}
                              </select>
                              <p className="text-[7px] text-amber-500/70 mt-1 uppercase font-black tracking-tighter">
                                O cliente deve possuir PELO MENOS UM destes produtos para liberar esta oferta.
                              </p>
                            </div>

                            <div className="pt-2 border-t border-zinc-800/50">
                              <p className="text-[8px] text-zinc-600 font-bold uppercase mb-2">Lista de Exceção (Acesso Direto)</p>
                              <div className="space-y-2 mb-3 max-h-40 overflow-y-auto pr-1 custom-scrollbar">
                                {(offer.exceptionList || []).map((exc, idx) => (
                                  <div key={idx} className="flex items-center justify-between bg-zinc-950 border border-zinc-800 px-2 py-1.5 rounded-lg group">
                                    <div className="flex flex-col">
                                      <span className="text-[9px] text-white font-bold">{exc.name}</span>
                                      <span className="text-[7px] text-zinc-500">{exc.email} • {exc.cpf}</span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => updateOffer(offer.id, { exceptionList: (offer.exceptionList || []).filter((_, i) => i !== idx) })}
                                      className="text-red-500 opacity-0 group-hover:opacity-100 transition-opacity"
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                ))}
                                {(!offer.exceptionList || offer.exceptionList.length === 0) && (
                                  <p className="text-[8px] text-zinc-700 italic text-center py-2">Nenhuma exceção cadastrada</p>
                                )}
                              </div>
                              
                              <div className="grid grid-cols-1 gap-2 p-2 bg-zinc-950/50 rounded-lg border border-zinc-800/30">
                                <input 
                                  type="text" 
                                  placeholder="NOME COMPLETO"
                                  id={`exc-name-${offer.id}`}
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[9px] font-bold text-white placeholder:text-zinc-700 focus:border-amber-500/50 outline-none"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input 
                                    type="email" 
                                    placeholder="E-MAIL"
                                    id={`exc-email-${offer.id}`}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[9px] font-bold text-white placeholder:text-zinc-700 focus:border-amber-500/50 outline-none"
                                  />
                                  <input 
                                    type="text" 
                                    placeholder="CPF"
                                    id={`exc-cpf-${offer.id}`}
                                    className="w-full bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-[9px] font-bold text-white placeholder:text-zinc-700 focus:border-amber-500/50 outline-none"
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nameEl = document.getElementById(`exc-name-${offer.id}`) as HTMLInputElement;
                                    const emailEl = document.getElementById(`exc-email-${offer.id}`) as HTMLInputElement;
                                    const cpfEl = document.getElementById(`exc-cpf-${offer.id}`) as HTMLInputElement;
                                    if (nameEl?.value && emailEl?.value && cpfEl?.value) {
                                      const current = offer.exceptionList || [];
                                      updateOffer(offer.id, { 
                                        exceptionList: [...current, { name: nameEl.value, email: emailEl.value, cpf: cpfEl.value }] 
                                      });
                                      nameEl.value = '';
                                      emailEl.value = '';
                                      cpfEl.value = '';
                                    } else {
                                      toast.error('Preencha todos os campos da exceção.');
                                    }
                                  }}
                                  className="w-full py-1.5 bg-zinc-800 hover:bg-amber-600/20 hover:text-amber-500 text-[8px] font-black uppercase text-zinc-400 rounded transition-all border border-zinc-700 hover:border-amber-500/30"
                                >
                                  Adicionar à Lista de Exceção
                                </button>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="bg-zinc-900/50 p-4 rounded-xl border border-zinc-800/50">
                        <label className="text-[9px] font-black text-zinc-500 uppercase tracking-[0.2em] block mb-3">Meios de Pagamento</label>
                        <div className="grid grid-cols-3 gap-2">
                          {[
                            { id: 'creditCard', label: 'Cartão', icon: CreditCard },
                            { id: 'pix', label: 'PIX', icon: QrCode },
                            { id: 'boleto', label: 'Boleto', icon: Receipt }
                          ].map(method => (
                            <button
                              key={method.id}
                              type="button"
                              onClick={() => {
                                const methods = offer.paymentMethods || { creditCard: true, pix: true, boleto: true };
                                updateOffer(offer.id, { 
                                  paymentMethods: { ...methods, [method.id]: !methods[method.id as keyof typeof methods] } 
                                });
                              }}
                              className={`flex flex-col items-center gap-1.5 p-2 rounded-lg border transition-all ${
                                (offer.paymentMethods?.[method.id as keyof typeof offer.paymentMethods] ?? true)
                                  ? 'border-red-500/40 bg-red-500/5 text-red-500 shadow-[0_0_10px_rgba(239,68,68,0.1)]'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-600'
                              }`}
                            >
                              <method.icon size={12} />
                              <span className="text-[7px] font-black uppercase tracking-tighter">{method.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {product?.id && (
                          <>
                            <button
                              type="button"
                              onClick={() => setQrCodeOffer(offer)}
                              title="Gerar QR Code"
                              className="flex-1 flex justify-center p-3 bg-zinc-900 text-zinc-400 border border-zinc-800 rounded-xl hover:text-white hover:border-zinc-700 transition-all"
                            >
                              <QrCode size={18} />
                            </button>
                            <button
                              type="button"
                              onClick={() => copyOfferLink(offer.id)}
                              className={`flex-1 flex justify-center p-3 rounded-xl transition-all ${
                                copiedId === offer.id ? 'bg-green-600 text-white' : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                              }`}
                            >
                              {copiedId === offer.id ? <Check size={18} /> : <Copy size={18} />}
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => removeOffer(offer.id)}
                          className="flex-1 flex justify-center p-3 bg-zinc-900 text-zinc-600 hover:text-red-500 hover:bg-red-500/10 border border-zinc-800 rounded-xl transition-all"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {offers.length === 0 && (
                <div className="p-12 text-center bg-zinc-950/30 border border-zinc-800 border-dashed rounded-3xl">
                  <DollarSign className="mx-auto text-zinc-800 mb-4" size={40} />
                  <h4 className="text-zinc-500 font-black uppercase tracking-widest">Nenhuma oferta definida</h4>
                  <p className="text-[10px] text-zinc-700 uppercase font-bold mt-1">Crie ofertas para gerar checkouts e definir a precificação do produto.</p>
                </div>
              )}
            </div>
          </section>

          {/* Section: Advanced Content */}
          <section className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
            <div className="px-8 py-6 border-b border-zinc-800/50 bg-zinc-900/30">
              <div className="flex bg-zinc-950 p-1.5 rounded-2xl border border-zinc-800 w-fit">
                <button
                  type="button"
                  onClick={() => setActiveTab('resources')}
                  className={`flex items-center gap-2 px-8 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                    activeTab === 'resources' 
                      ? 'bg-zinc-800 text-white shadow-2xl' 
                      : 'text-zinc-600 hover:text-zinc-400'
                  }`}
                >
                  <Users size={14} />
                  Conteúdo Entregue
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('split')}
                  className={`flex items-center gap-2 px-8 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${
                    activeTab === 'split' 
                      ? 'bg-zinc-800 text-white shadow-2xl' 
                      : 'text-zinc-600 hover:text-zinc-400'
                  }`}
                >
                  <DollarSign size={14} />
                  Coprodução / Split
                </button>
              </div>
            </div>

            <div className="p-8">
              {activeTab === 'resources' ? (
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-12">
                  <div className="lg:col-span-1 space-y-8">
                    <div>
                      <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-4">Capa do Produto (Vertical)</label>
                      <div className="relative group">
                        {coverUrl ? (
                          <div className="aspect-[3/4] rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl">
                            <img src={coverUrl} alt="Capa" className="w-full h-full object-cover transition-transform group-hover:scale-105" />
                          </div>
                        ) : (
                          <div className="aspect-[3/4] bg-zinc-950 rounded-2xl border border-zinc-800 flex items-center justify-center border-dashed">
                            <Upload className="text-zinc-800" size={40} />
                          </div>
                        )}
                        <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition-all rounded-2xl backdrop-blur-sm">
                          <div className="text-white flex flex-col items-center gap-2">
                             <Upload size={24} />
                             <span className="text-[10px] font-black uppercase">{coverUrl ? 'Trocar' : 'Enviar'}</span>
                          </div>
                          <input type="file" accept="image/*" className="hidden" disabled={isUploading} onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              if (!currentUser) {
                                toast.error('Você precisa estar logado para fazer upload.');
                                return;
                              }
                              setIsUploading(true);
                              try {
                                 const url = await uploadProductCover(file);
                                 setCoverUrl(url);
                                 toast.success('Capa carregada com sucesso!');
                              } catch (err: any) { 
                                 console.error("Upload Error:", err);
                                 toast.error('Erro no upload: ' + (err.message || 'Verifique as permissões do Storage')); 
                              }
                              setIsUploading(false);
                            }
                          }} />
                        </label>
                      </div>
                      <p className="text-[9px] text-zinc-700 italic mt-4 text-center">Formato recomendado: 474x1000px</p>
                    </div>

                    <div>
                      <label className="block text-[9px] font-black text-zinc-600 uppercase tracking-[0.2em] mb-4">Capa do Checkout (16:9)</label>
                      <div className="relative group">
                        {checkoutCoverUrl ? (
                          <div className="aspect-video rounded-2xl overflow-hidden border border-zinc-800 shadow-2xl">
                            <img src={checkoutCoverUrl} alt="Capa Checkout" className="w-full h-full object-cover transition-transform group-hover:scale-105" />
                          </div>
                        ) : (
                          <div className="aspect-video bg-zinc-950 rounded-2xl border border-zinc-800 flex items-center justify-center border-dashed">
                            <Upload className="text-zinc-800" size={40} />
                          </div>
                        )}
                        <label className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center cursor-pointer transition-all rounded-2xl backdrop-blur-sm">
                          <div className="text-white flex flex-col items-center gap-2">
                             <Upload size={24} />
                             <span className="text-[10px] font-black uppercase">{checkoutCoverUrl ? 'Trocar' : 'Enviar'}</span>
                          </div>
                          <input type="file" accept="image/*" className="hidden" disabled={isUploadingCheckout} onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              if (!currentUser) {
                                toast.error('Você precisa estar logado para fazer upload.');
                                return;
                              }
                              setIsUploadingCheckout(true);
                              try {
                                 const url = await uploadProductCover(file);
                                 setCheckoutCoverUrl(url);
                                 toast.success('Capa do checkout carregada!');
                              } catch (err: any) { 
                                 console.error("Upload Error (Checkout):", err);
                                 toast.error('Erro no upload: ' + (err.message || 'Verifique as permissões do Storage')); 
                              }
                              setIsUploadingCheckout(false);
                            }
                          }} />
                        </label>
                      </div>
                      <p className="text-[9px] text-zinc-700 italic mt-4 text-center">Formato recomendado: 1920x1080px (16:9)</p>
                    </div>
                  </div>

                  <div className="lg:col-span-4 grid grid-cols-1 md:grid-cols-2 gap-6 content-start">
                    {type === 'ADDON_NEXUS' ? (
                      <div className="md:col-span-2 z-surface border border-white/[0.08] rounded-2xl p-6 space-y-6">
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-white/[0.08]">
                          <div className="flex items-start gap-3">
                            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 shrink-0">
                              <Sparkles size={18} />
                            </div>
                            <div>
                              <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-emerald-400 block">
                                01 // ADICIONAL ASSISTENTE NEXUS
                              </span>
                              <h4 className="text-base font-bold text-[#F4F4F5] tracking-tight mt-0.5">
                                Projetos e Recursos Desbloqueados
                              </h4>
                              <p className="text-xs text-[#A1A1AA] mt-1 leading-relaxed max-w-2xl">
                                Este produto usa a estrutura comercial completa (ofertas, prazo em dias, checkout Pagar.me e split de coprodução) para liberar exclusivamente o acesso ao Assistente Nexus. Você pode indicar os projetos/recursos abaixo e também vincular este produto diretamente na aba do Curso, Plano ou Turma Presencial.
                              </p>
                            </div>
                          </div>
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wider shrink-0 tabular-nums">
                            {nexusProjectIds.length} {nexusProjectIds.length === 1 ? 'projeto' : 'projetos'}
                          </span>
                        </div>

                        {/* Projetos NEXUS */}
                        <div className="space-y-3">
                          <label className="block text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em]">
                            Projetos do Nexus Desbloqueados (Opcional — IDs)
                          </label>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            {NEXUS_PRESET_PROJECTS.map((proj) => {
                              const isSelected = nexusProjectIds.includes(proj.id);
                              return (
                                <button
                                  key={proj.id}
                                  type="button"
                                  onClick={() => toggleNexusProjectId(proj.id)}
                                  className={`flex items-center justify-between gap-2.5 p-3 rounded-xl border text-left transition-all ${
                                    isSelected
                                      ? 'bg-emerald-500/10 border-emerald-500/40 text-[#F4F4F5]'
                                      : 'bg-[#0C0D10] border-white/[0.08] text-[#A1A1AA] hover:border-white/[0.16] hover:text-[#F4F4F5]'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <span className="text-[10px] font-mono font-bold text-emerald-400 block tabular-nums">
                                      ID {proj.id}
                                    </span>
                                    <span className="text-xs font-semibold block truncate">{proj.label}</span>
                                  </div>
                                  <div
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                      isSelected
                                        ? 'bg-emerald-500 border-emerald-400 text-[#050507]'
                                        : 'bg-[#12141A] border-white/[0.14] text-transparent'
                                    }`}
                                  >
                                    <Check size={11} />
                                  </div>
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={customNexusProjectId}
                              onChange={(e) => setCustomNexusProjectId(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleAddCustomNexusProjectId();
                                }
                              }}
                              placeholder="Outro ID numérico de projeto Nexus (ex: 7)"
                              className="flex-1 bg-[#0C0D10] border border-white/[0.08] rounded-xl px-4 py-2.5 text-xs font-mono text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-emerald-500/60 transition-colors"
                            />
                            <button
                              type="button"
                              onClick={handleAddCustomNexusProjectId}
                              className="z-btn-secondary !min-h-[38px] text-[11px] uppercase tracking-wider shrink-0"
                            >
                              <Plus size={14} />
                              Adicionar ID
                            </button>
                          </div>

                          {nexusProjectIds.length > 0 && (
                            <div className="flex flex-wrap gap-2 pt-1">
                              {nexusProjectIds.map((projId) => (
                                <div
                                  key={projId}
                                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0C0D10] border border-white/[0.1] text-xs text-[#F4F4F5] font-medium tabular-nums"
                                >
                                  <span>{getNexusProjectLabel(projId)}</span>
                                  <button
                                    type="button"
                                    onClick={() => toggleNexusProjectId(projId)}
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

                        {/* Recursos do Portal onde este Add-on desbloqueia o Nexus */}
                        <div className="pt-5 border-t border-white/[0.08] space-y-3">
                          <div>
                            <label className="block text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-[0.14em]">
                              Recursos Vinculados ao Add-on (Opcional)
                            </label>
                            <p className="text-[11px] text-[#71717A] mt-0.5">
                              Opcional: indique os Cursos, Planos ou Turmas em que este add-on libera o Assistente Nexus (não libera matrícula no curso/turma, apenas o Assistente).
                            </p>
                          </div>

                          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {/* Cursos Online Alvo */}
                            <div className="bg-[#0C0D10] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
                              <span className="text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-wider block tabular-nums">
                                Cursos Online ({nexusTargetCourses.length})
                              </span>
                              <select
                                className="w-full bg-[#12141A] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#F4F4F5] focus:border-emerald-500/60 outline-none"
                                value=""
                                onChange={(e) => {
                                  const id = e.target.value;
                                  if (id && !nexusTargetCourses.includes(id)) {
                                    setNexusTargetCourses([...nexusTargetCourses, id]);
                                  }
                                }}
                              >
                                <option value="">Vincular curso...</option>
                                {availableCourses
                                  .filter((c) => !nexusTargetCourses.includes(c.id))
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.title}
                                    </option>
                                  ))}
                              </select>
                              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                {nexusTargetCourses.map((id) => (
                                  <div
                                    key={id}
                                    className="flex items-center justify-between gap-2 bg-[#12141A] px-2.5 py-1.5 rounded-lg border border-white/[0.06]"
                                  >
                                    <span className="text-[11px] text-[#E4E4E7] truncate">
                                      {availableCourses.find((c) => c.id === id)?.title || 'Curso'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setNexusTargetCourses(nexusTargetCourses.filter((x) => x !== id))
                                      }
                                      className="text-[#71717A] hover:text-red-400 shrink-0"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Planos Alvo */}
                            <div className="bg-[#0C0D10] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
                              <span className="text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-wider block tabular-nums">
                                Planos ({nexusTargetPlans.length})
                              </span>
                              <select
                                className="w-full bg-[#12141A] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#F4F4F5] focus:border-emerald-500/60 outline-none"
                                value=""
                                onChange={(e) => {
                                  const id = e.target.value;
                                  if (id && !nexusTargetPlans.includes(id)) {
                                    setNexusTargetPlans([...nexusTargetPlans, id]);
                                  }
                                }}
                              >
                                <option value="">Vincular plano...</option>
                                {availablePlans
                                  .filter((p) => p.id && !nexusTargetPlans.includes(p.id))
                                  .map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.title}
                                    </option>
                                  ))}
                              </select>
                              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                {nexusTargetPlans.map((id) => (
                                  <div
                                    key={id}
                                    className="flex items-center justify-between gap-2 bg-[#12141A] px-2.5 py-1.5 rounded-lg border border-white/[0.06]"
                                  >
                                    <span className="text-[11px] text-[#E4E4E7] truncate">
                                      {availablePlans.find((p) => p.id === id)?.title || 'Plano'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setNexusTargetPlans(nexusTargetPlans.filter((x) => x !== id))
                                      }
                                      className="text-[#71717A] hover:text-red-400 shrink-0"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Turmas Presenciais Alvo */}
                            <div className="bg-[#0C0D10] border border-white/[0.08] rounded-xl p-3.5 space-y-2.5">
                              <span className="text-[10px] font-mono font-bold text-[#A1A1AA] uppercase tracking-wider block tabular-nums">
                                Turmas Presenciais ({nexusTargetClasses.length})
                              </span>
                              <select
                                className="w-full bg-[#12141A] border border-white/[0.1] rounded-lg px-3 py-2 text-xs text-[#F4F4F5] focus:border-emerald-500/60 outline-none"
                                value=""
                                onChange={(e) => {
                                  const id = e.target.value;
                                  if (id && !nexusTargetClasses.includes(id)) {
                                    setNexusTargetClasses([...nexusTargetClasses, id]);
                                  }
                                }}
                              >
                                <option value="">Vincular turma...</option>
                                {availableClasses
                                  .filter((c) => !nexusTargetClasses.includes(c.id))
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                              </select>
                              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                                {nexusTargetClasses.map((id) => (
                                  <div
                                    key={id}
                                    className="flex items-center justify-between gap-2 bg-[#12141A] px-2.5 py-1.5 rounded-lg border border-white/[0.06]"
                                  >
                                    <span className="text-[11px] text-[#E4E4E7] truncate">
                                      {availableClasses.find((c) => c.id === id)?.name || 'Turma'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setNexusTargetClasses(nexusTargetClasses.filter((x) => x !== id))
                                      }
                                      className="text-[#71717A] hover:text-red-400 shrink-0"
                                    >
                                      <X size={12} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                    {/* Plans */}
                    <div className="border border-zinc-800 rounded-2xl bg-zinc-950/50 overflow-hidden h-fit">
                      <button type="button" onClick={() => setExpanded(prev => ({ ...prev, plans: !prev.plans }))} className="w-full flex items-center justify-between px-5 py-4 bg-zinc-900/50 hover:bg-zinc-800 transition text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>Planos de Estudo ({linkedPlans.length})</span>
                        {expanded.plans ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {expanded.plans && (
                        <div className="p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          <select
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-red-500 outline-none transition-all font-bold"
                            onChange={(e) => {
                              const id = e.target.value;
                              if (id && !linkedPlans.includes(id)) setLinkedPlans([...linkedPlans, id]);
                              e.target.value = "";
                            }}
                            value=""
                          >
                            <option value="">Adicionar plano...</option>
                            {availablePlans.filter(p => !linkedPlans.includes(p.id)).map(plan => (
                              <option key={plan.id} value={plan.id}>{plan.title || plan.name}</option>
                            ))}
                          </select>
                          <div className="space-y-2">
                            {linkedPlans.map((id) => (
                              <div key={id} className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-900 group">
                                <span className="text-xs text-zinc-400 font-bold">{availablePlans.find(p => p.id === id)?.title || 'Plano'}</span>
                                <button type="button" onClick={() => setLinkedPlans(linkedPlans.filter(p => p !== id))} className="text-zinc-600 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Courses */}
                    <div className="border border-zinc-800 rounded-2xl bg-zinc-950/50 overflow-hidden h-fit">
                      <button type="button" onClick={() => setExpanded(prev => ({ ...prev, courses: !prev.courses }))} className="w-full flex items-center justify-between px-5 py-4 bg-zinc-900/50 hover:bg-zinc-800 transition text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>Cursos Online ({linkedCourses.length})</span>
                        {expanded.courses ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {expanded.courses && (
                        <div className="p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          <select
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-red-500 outline-none transition-all font-bold"
                            onChange={(e) => {
                              const id = e.target.value;
                              if (id && !linkedCourses.includes(id)) setLinkedCourses([...linkedCourses, id]);
                              e.target.value = "";
                            }}
                            value=""
                          >
                            <option value="">Adicionar curso...</option>
                            {availableCourses.filter(p => !linkedCourses.includes(p.id)).map(c => (
                              <option key={c.id} value={c.id}>{c.title || c.name}</option>
                            ))}
                          </select>
                          <div className="space-y-2">
                            {linkedCourses.map((id) => (
                              <div key={id} className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-900 group">
                                <span className="text-xs text-zinc-400 font-bold">{availableCourses.find(p => p.id === id)?.title || 'Curso'}</span>
                                <button type="button" onClick={() => setLinkedCourses(linkedCourses.filter(p => p !== id))} className="text-zinc-600 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Turmas */}
                    <div className="border border-zinc-800 rounded-2xl bg-zinc-950/50 overflow-hidden h-fit">
                      <button type="button" onClick={() => setExpanded(prev => ({ ...prev, classes: !prev.classes }))} className="w-full flex items-center justify-between px-5 py-4 bg-zinc-900/50 hover:bg-zinc-800 transition text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>Turmas Presenciais ({linkedClasses.length})</span>
                        {expanded.classes ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {expanded.classes && (
                        <div className="p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          <select
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-red-500 outline-none transition-all font-bold"
                            onChange={(e) => {
                              const id = e.target.value;
                              if (id && !linkedClasses.includes(id)) setLinkedClasses([...linkedClasses, id]);
                              e.target.value = "";
                            }}
                            value=""
                          >
                            <option value="">Adicionar turma...</option>
                            {availableClasses.filter(p => !linkedClasses.includes(p.id)).map(c => (
                              <option key={c.id} value={c.id}>{c.title || c.name}</option>
                            ))}
                          </select>
                          <div className="space-y-2">
                            {linkedClasses.map((id) => (
                              <div key={id} className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-900 group">
                                <span className="text-xs text-zinc-400 font-bold">{availableClasses.find(p => p.id === id)?.title || 'Turma'}</span>
                                <button type="button" onClick={() => setLinkedClasses(linkedClasses.filter(p => p !== id))} className="text-zinc-600 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Simulados */}
                    <div className="border border-zinc-800 rounded-2xl bg-zinc-950/50 overflow-hidden h-fit">
                      <button type="button" onClick={() => setExpanded(prev => ({ ...prev, simulated: !prev.simulated }))} className="w-full flex items-center justify-between px-5 py-4 bg-zinc-900/50 hover:bg-zinc-800 transition text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>Simulados ({linkedSimulated.length})</span>
                        {expanded.simulated ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {expanded.simulated && (
                        <div className="p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          <select
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-red-500 outline-none transition-all font-bold"
                            onChange={(e) => {
                              const id = e.target.value;
                              if (id && !linkedSimulated.includes(id)) setLinkedSimulated([...linkedSimulated, id]);
                              e.target.value = "";
                            }}
                            value=""
                          >
                            <option value="">Adicionar simulado...</option>
                            {availableSimulated.filter(p => !linkedSimulated.includes(p.id)).map(c => (
                              <option key={c.id} value={c.id}>{c.title || c.name}</option>
                            ))}
                          </select>
                          <div className="space-y-2">
                            {linkedSimulated.map((id) => (
                              <div key={id} className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-900 group">
                                <span className="text-xs text-zinc-400 font-bold">{availableSimulated.find(p => p.id === id)?.title || 'Simulado'}</span>
                                <button type="button" onClick={() => setLinkedSimulated(linkedSimulated.filter(p => p !== id))} className="text-zinc-600 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Live Events */}
                    <div className="border border-zinc-800 rounded-2xl bg-zinc-950/50 overflow-hidden h-fit">
                      <button type="button" onClick={() => setExpanded(prev => ({ ...prev, liveEvents: !prev.liveEvents }))} className="w-full flex items-center justify-between px-5 py-4 bg-zinc-900/50 hover:bg-zinc-800 transition text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>Eventos ao Vivo ({linkedLiveEvents.length})</span>
                        {expanded.liveEvents ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {expanded.liveEvents && (
                        <div className="p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          <select
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-red-500 outline-none transition-all font-bold"
                            onChange={(e) => {
                              const id = e.target.value;
                              if (id && !linkedLiveEvents.includes(id)) setLinkedLiveEvents([...linkedLiveEvents, id]);
                              e.target.value = "";
                            }}
                            value=""
                          >
                            <option value="">Adicionar evento ao vivo...</option>
                            {availableLiveEvents.filter(p => !linkedLiveEvents.includes(p.id)).map(c => (
                              <option key={c.id} value={c.id}>{c.title || c.name}</option>
                            ))}
                          </select>
                          <div className="space-y-2">
                            {linkedLiveEvents.map((id) => (
                              <div key={id} className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-900 group">
                                <span className="text-xs text-zinc-400 font-bold">{availableLiveEvents.find(p => p.id === id)?.title || 'Evento ao Vivo'}</span>
                                <button type="button" onClick={() => setLinkedLiveEvents(linkedLiveEvents.filter(p => p !== id))} className="text-zinc-600 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Presential Events */}
                    <div className="border border-zinc-800 rounded-2xl bg-zinc-950/50 overflow-hidden h-fit">
                      <button type="button" onClick={() => setExpanded(prev => ({ ...prev, presentialEvents: !prev.presentialEvents }))} className="w-full flex items-center justify-between px-5 py-4 bg-zinc-900/50 hover:bg-zinc-800 transition text-[11px] font-black text-zinc-400 uppercase tracking-widest">
                        <span>Eventos Presenciais ({linkedPresentialEvents.length})</span>
                        {expanded.presentialEvents ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                      {expanded.presentialEvents && (
                        <div className="p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
                          <select
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-xs text-white focus:border-red-500 outline-none transition-all font-bold"
                            onChange={(e) => {
                              const id = e.target.value;
                              if (id && !linkedPresentialEvents.includes(id)) setLinkedPresentialEvents([...linkedPresentialEvents, id]);
                              e.target.value = "";
                            }}
                            value=""
                          >
                            <option value="">Adicionar evento presencial...</option>
                            {availablePresentialEvents.filter(p => !linkedPresentialEvents.includes(p.id!)).map(c => (
                              <option key={c.id} value={c.id}>{c.title}</option>
                            ))}
                          </select>
                          <div className="space-y-2">
                            {linkedPresentialEvents.map((id) => (
                              <div key={id} className="flex items-center justify-between bg-zinc-950 p-3 rounded-xl border border-zinc-900 group">
                                <span className="text-xs text-zinc-400 font-bold">{availablePresentialEvents.find(p => p.id === id)?.title || 'Evento Presencial'}</span>
                                <button type="button" onClick={() => setLinkedPresentialEvents(linkedPresentialEvents.filter(p => p !== id))} className="text-zinc-600 hover:text-red-500 transition-colors">
                                  <X size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <div className="animate-in fade-in slide-in-from-right-4 duration-300 space-y-12">
                  <div className="flex items-center justify-between max-w-4xl">
                    <div className="max-w-xl">
                       <h4 className="text-white font-black uppercase tracking-widest mb-2">Divisão de Receitas (Split)</h4>
                       <p className="text-[10px] text-zinc-500 uppercase font-black leading-relaxed">
                         Adicione parceiros de negócio para que o split ocorra automaticamente no momento da venda. O valor é transferido para a conta da Pagar.me do parceiro.
                       </p>
                    </div>
                     <div className="w-64">
                       <select
                         className="w-full bg-zinc-950 border border-zinc-800 text-white rounded-xl px-4 py-3 text-xs font-black uppercase tracking-widest focus:border-red-500 outline-none appearance-none transition-all"
                         onChange={(e) => {
                           if (e.target.value) addCoproducer(e.target.value);
                           e.target.value = "";
                         }}
                         value=""
                       >
                         <option value="">+ Add Parceiro</option>
                         {availableCoproducers.map(c => (
                           <option key={c.id} value={c.id}>{c.name}</option>
                         ))}
                       </select>
                     </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {coproduction.map((p) => (
                      <div key={p.id} className="bg-zinc-950 border border-zinc-800 rounded-2xl p-6 relative group overflow-hidden shadow-2xl">
                         <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500 opacity-30" />
                         <div className="flex items-center justify-between mb-6">
                            <div className="w-10 h-10 bg-zinc-900 rounded-full flex items-center justify-center border border-zinc-800 text-emerald-500">
                               <Users size={20} />
                            </div>
                            <button
                              type="button"
                              onClick={() => removeCoproducer(p.id)}
                              className="p-2 text-zinc-700 hover:text-red-500 hover:bg-red-500/10 rounded-xl transition-all opacity-0 group-hover:opacity-100"
                            >
                               <Trash2 size={16} />
                            </button>
                         </div>
                         
                         <h5 className="text-sm font-black text-white uppercase tracking-widest mb-1">{p.coproducerName}</h5>
                         <p className="text-[10px] text-zinc-600 font-medium mb-6 uppercase truncate">{p.coproducerEmail}</p>

                         <div className="space-y-4">
                            <div>
                               <div className="flex justify-between items-center mb-2">
                                  <label className="text-[9px] font-black text-zinc-500 uppercase tracking-widest">Porcentagem de Split</label>
                                  <span className="text-[10px] font-black text-emerald-500">{p.percentage}%</span>
                               </div>
                               <input 
                                 type="range"
                                 min="0"
                                 max="100"
                                 step="1"
                                 value={p.percentage}
                                 onChange={(e) => updateCoproducer(p.id, { percentage: Number(e.target.value) })}
                                 className="w-full h-1 bg-zinc-900 rounded-lg appearance-none cursor-pointer accent-emerald-500"
                               />
                            </div>
                            
                            <div className="pt-4 border-t border-zinc-900">
                               <p className="text-[9px] font-black text-zinc-700 uppercase tracking-widest mb-1">ID Pagar.me (Recipient)</p>
                               <code className="text-[11px] font-mono font-bold text-zinc-500 bg-zinc-900 px-2 py-1 rounded block border border-zinc-900">
                                 {p.pagarmeRecipientId || 'Não configurado'}
                               </code>
                            </div>
                         </div>
                      </div>
                    ))}

                    {coproduction.length === 0 && (
                      <div className="col-span-1 border-2 border-zinc-900 border-dashed rounded-3xl p-12 flex flex-col items-center justify-center opacity-40">
                         <p className="text-xs font-black text-zinc-600 uppercase tracking-[0.2em] text-center">Nenhum parceiro de split configurado para este produto.</p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </form>
      </div>

      {/* QR Code Modal */}
      {qrCodeOffer && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/90 backdrop-blur-sm animate-in fade-in duration-300">
          <div className="bg-zinc-900 border border-zinc-800 rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl animate-in zoom-in-95 duration-300">
            <div className="p-6 border-b border-zinc-800 flex items-center justify-between">
              <div>
                <h4 className="text-white font-black uppercase tracking-widest text-sm">QR Code da Oferta</h4>
                <p className="text-[10px] text-zinc-500 uppercase font-bold mt-0.5">{qrCodeOffer.name || 'Checkout'}</p>
              </div>
              <button
                onClick={() => setQrCodeOffer(null)}
                className="p-2 hover:bg-zinc-800 rounded-full text-zinc-400 hover:text-white transition-colors"
              >
                <X size={20} />
              </button>
            </div>
            
            <div className="p-10 flex flex-col items-center">
              <div className="p-4 bg-white rounded-2xl shadow-2xl">
                <QRCodeCanvas 
                  value={`${window.location.origin}/checkout/${qrCodeOffer.id}`}
                  size={200}
                  level="H"
                  includeMargin={true}
                  imageSettings={{
                    src: "/logo.png", // Assuming there's a logo
                    x: undefined,
                    y: undefined,
                    height: 40,
                    width: 40,
                    excavate: true,
                  }}
                />
              </div>
              
              <div className="mt-8 w-full space-y-3">
                <button
                  onClick={() => {
                    const canvas = document.querySelector('canvas');
                    if (canvas) {
                      const url = canvas.toDataURL("image/png");
                      const link = document.createElement("a");
                      link.download = `qrcode-${qrCodeOffer.id}.png`;
                      link.href = url;
                      link.click();
                      toast.success('QR Code baixado com sucesso!');
                    }
                  }}
                  className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all border border-zinc-700 flex items-center justify-center gap-2"
                >
                  Baixar Imagem
                </button>
                <button
                  onClick={() => {
                    const canvas = document.querySelector('canvas');
                    if (canvas) {
                      canvas.toBlob((blob) => {
                        if (blob) {
                          const item = new ClipboardItem({ "image/png": blob });
                          navigator.clipboard.write([item]);
                          toast.success('Copiado para a área de transferência!');
                        }
                      });
                    }
                  }}
                  className="w-full py-3 bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase tracking-widest rounded-xl transition-all shadow-lg shadow-red-600/20 flex items-center justify-center gap-2"
                >
                  Copiar Imagem
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

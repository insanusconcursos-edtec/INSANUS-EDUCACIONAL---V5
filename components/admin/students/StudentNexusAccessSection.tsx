import React, { useState, useEffect, useMemo } from 'react';
import {
  Sparkles,
  Plus,
  Clock,
  Infinity as InfinityIcon,
  Calendar,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  ShoppingBag,
  Gift,
  Ticket,
  Loader2,
  X,
  Lock
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import {
  Student,
  NexusAccessGrant,
  NexusAccessOrigin,
  NexusAccessResourceType,
  grantStudentNexusAccess,
  revokeStudentNexusAccess,
  extendStudentNexusAccess
} from '../../../services/userService';
import { Plan } from '../../../types/plan';
import { OnlineCourse } from '../../../types/course';
import { Class } from '../../../types/class';
import { Product } from '../../../types/product';
import { getNexusAccessMode } from '../../../services/nexusService';
import { checkUserHasFreePass } from '../../../src/utils/freePassUtils';
import ConfirmationModal from '../../ui/ConfirmationModal';

interface StudentNexusAccessSectionProps {
  student: Student;
  courses: OnlineCourse[];
  plans: Plan[];
  presentialClasses: Class[];
  availableProducts: Product[];
  onRefresh: () => Promise<void>;
}

interface SelectableNexusResource {
  key: string; // `${resourceType}:${resourceId}`
  resourceType: 'course' | 'plan' | 'presential_class';
  resourceId: string;
  title: string;
  mode: 'included' | 'upsell';
  excludeFromFreePass: boolean;
  nexusProjetosIds: number[];
}

interface DisplayNexusAccessRow {
  id: string;
  resourceType: NexusAccessResourceType;
  resourceId: string;
  resourceTitle: string;
  origin: NexusAccessOrigin;
  isLifetime: boolean;
  days: number | null;
  expiresAtDate: Date | null;
  grantedAtDate: Date | null;
  isRevoked: boolean;
  isExpiredByDate: boolean;
  isEffectiveActive: boolean;
  isDerivedFreePass: boolean;
  grantedBy?: string | null;
}

const PRESET_DAYS = [90, 180, 365];
const EXTEND_PRESETS = [30, 90, 180, 365];

const parseAnyDate = (val: any): Date | null => {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  if (typeof val.toDate === 'function') {
    const d = val.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : null;
  }
  if (typeof val === 'object') {
    if (typeof val.seconds === 'number') return new Date(val.seconds * 1000);
    if (typeof val._seconds === 'number') return new Date(val._seconds * 1000);
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const d = new Date(val);
    return isNaN(d.getTime()) ? null : d;
  }
  return null;
};

const formatBrDate = (date: Date | null): string => {
  if (!date) return '---';
  return date.toLocaleDateString('pt-BR');
};

const getRemainingDays = (date: Date | null): number => {
  if (!date) return 0;
  const diffMs = date.getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
};

const RESOURCE_TYPE_LABEL: Record<NexusAccessResourceType, string> = {
  course: 'Curso Online',
  plan: 'Plano',
  presential_class: 'Turma Presencial',
  product: 'Adicional Nexus'
};

const ORIGIN_META: Record<
  NexusAccessOrigin,
  { label: string; className: string; icon: React.ComponentType<{ size?: number; className?: string }> }
> = {
  upsell_purchase: {
    label: 'Compra Upsell',
    className: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
    icon: ShoppingBag
  },
  admin_courtesy: {
    label: 'Cortesia Admin',
    className: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
    icon: Gift
  },
  free_pass: {
    label: 'Free Pass',
    className: 'bg-zinc-800/80 text-zinc-200 border-white/10',
    icon: Ticket
  }
};

const StudentNexusAccessSection: React.FC<StudentNexusAccessSectionProps> = ({
  student,
  courses,
  plans,
  presentialClasses,
  availableProducts,
  onRefresh
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [selectedResourceKey, setSelectedResourceKey] = useState('');
  const [durationMode, setDurationMode] = useState<'days' | 'lifetime'>('days');
  const [daysInput, setDaysInput] = useState<string>('180');
  const [isGranting, setIsGranting] = useState(false);

  // Free Pass detection
  const [hasFreePass, setHasFreePass] = useState(false);

  // Filter for listing
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'expired'>('all');

  // Revoke modal state
  const [revokeTarget, setRevokeTarget] = useState<DisplayNexusAccessRow | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);

  // Extend modal state
  const [extendTarget, setExtendTarget] = useState<DisplayNexusAccessRow | null>(null);
  const [extendMode, setExtendMode] = useState<'days' | 'lifetime'>('days');
  const [extendDaysInput, setExtendDaysInput] = useState<string>('90');
  const [isExtending, setIsExtending] = useState(false);

  useEffect(() => {
    let mounted = true;
    const checkFP = async () => {
      try {
        const result = await checkUserHasFreePass(null, student);
        if (mounted) setHasFreePass(result);
      } catch {
        if (mounted) setHasFreePass(false);
      }
    };
    checkFP();
    return () => {
      mounted = false;
    };
  }, [student]);

  // All resources with active Nexus integration
  const nexusResources = useMemo<SelectableNexusResource[]>(() => {
    const list: SelectableNexusResource[] = [];

    courses.forEach((c) => {
      if (c.acesso_nexus) {
        list.push({
          key: `course:${c.id}`,
          resourceType: 'course',
          resourceId: c.id,
          title: c.title,
          mode: getNexusAccessMode(c),
          excludeFromFreePass: Boolean(c.nexusExcludeFromFreePass),
          nexusProjetosIds: Array.isArray(c.nexus_projetos_ids) ? c.nexus_projetos_ids : []
        });
      }
    });

    plans.forEach((p) => {
      if (p.acesso_nexus) {
        list.push({
          key: `plan:${p.id}`,
          resourceType: 'plan',
          resourceId: p.id,
          title: p.title,
          mode: getNexusAccessMode(p),
          excludeFromFreePass: Boolean(p.nexusExcludeFromFreePass),
          nexusProjetosIds: Array.isArray(p.nexus_projetos_ids) ? p.nexus_projetos_ids : []
        });
      }
    });

    presentialClasses.forEach((pc) => {
      if (pc.acesso_nexus) {
        list.push({
          key: `presential_class:${pc.id}`,
          resourceType: 'presential_class',
          resourceId: pc.id,
          title: pc.name,
          mode: getNexusAccessMode(pc),
          excludeFromFreePass: Boolean(pc.nexusExcludeFromFreePass),
          nexusProjetosIds: Array.isArray(pc.nexus_projetos_ids) ? pc.nexus_projetos_ids : []
        });
      }
    });

    return list;
  }, [courses, plans, presentialClasses]);

  const groupedResources = useMemo(() => {
    return {
      courses: nexusResources.filter((r) => r.resourceType === 'course'),
      plans: nexusResources.filter((r) => r.resourceType === 'plan'),
      presential: nexusResources.filter((r) => r.resourceType === 'presential_class')
    };
  }, [nexusResources]);

  const selectedResource = useMemo(
    () => nexusResources.find((r) => r.key === selectedResourceKey) || null,
    [nexusResources, selectedResourceKey]
  );

  // Determine Free Pass expiration date from student's Free Pass products/accesses (if any)
  const freePassExpirationDate = useMemo<Date | null>(() => {
    if (!hasFreePass) return null;
    const freePassProductIds = new Set(
      availableProducts
        .filter((p) => Boolean((p as any).isFreePass || (p as any).freePass))
        .map((p) => p.id)
        .filter(Boolean)
    );

    const allItems = [...(student.products || []), ...(student.access || [])];
    let latestDate: Date | null = null;

    allItems.forEach((item) => {
      if (item.isActive === false) return;
      const isFpItem =
        Boolean((item as any).isFreePass || (item as any).freePass) ||
        (item as any).type === 'free_pass' ||
        freePassProductIds.has(item.targetId);

      if (isFpItem) {
        const d = parseAnyDate(item.diaFim);
        if (d && (!latestDate || d > latestDate)) {
          latestDate = d;
        }
      }
    });

    return latestDate;
  }, [hasFreePass, availableProducts, student.products, student.access]);

  // Build unified display rows (explicit nexusAccesses + unmigrated addon_nexus + derived Free Pass)
  const displayRows = useMemo<DisplayNexusAccessRow[]>(() => {
    const now = new Date();
    const rows: DisplayNexusAccessRow[] = [];
    const coveredProductIds = new Set<string>();
    const activeExplicitResourceKeys = new Set<string>();

    const rawGrants: NexusAccessGrant[] = Array.isArray(student.nexusAccesses)
      ? student.nexusAccesses
      : [];

    rawGrants.forEach((grant) => {
      const expiresAtDate = grant.isLifetime ? null : parseAnyDate(grant.expiresAt);
      const grantedAtDate = parseAnyDate(grant.grantedAt);
      const isRevoked = grant.isActive === false;
      const isExpiredByDate = !grant.isLifetime && Boolean(expiresAtDate && expiresAtDate < now);
      const isEffectiveActive = !isRevoked && !isExpiredByDate;

      if (grant.productId) {
        coveredProductIds.add(grant.productId);
      }
      if (isEffectiveActive && grant.resourceType !== 'product') {
        activeExplicitResourceKeys.add(`${grant.resourceType}:${grant.resourceId}`);
      }

      rows.push({
        id: grant.id,
        resourceType: grant.resourceType,
        resourceId: grant.resourceId,
        resourceTitle: grant.resourceTitle || 'Recurso Nexus',
        origin: grant.origin || 'admin_courtesy',
        isLifetime: Boolean(grant.isLifetime),
        days: grant.days ?? null,
        expiresAtDate,
        grantedAtDate,
        isRevoked,
        isExpiredByDate,
        isEffectiveActive,
        isDerivedFreePass: false,
        grantedBy: grant.grantedBy
      });
    });

    // Include legacy/parallel 'addon_nexus' items from student.access not yet represented in nexusAccesses
    const legacyAddonItems = (student.access || []).filter((a) => a.type === 'addon_nexus');
    legacyAddonItems.forEach((item) => {
      if (coveredProductIds.has(item.targetId)) return;
      const expiresAtDate = item.days === -1 ? null : parseAnyDate(item.diaFim);
      const grantedAtDate = parseAnyDate(item.diaInicio);
      const isLifetime = item.days === -1;
      const isRevoked = item.isActive === false;
      const isExpiredByDate = !isLifetime && Boolean(expiresAtDate && expiresAtDate < now);
      const isEffectiveActive = !isRevoked && !isExpiredByDate;

      rows.push({
        id: item.id,
        resourceType: 'product',
        resourceId: item.targetId,
        resourceTitle: item.title || 'Adicional Assistente Nexus',
        origin: 'upsell_purchase',
        isLifetime,
        days: isLifetime ? null : item.days || null,
        expiresAtDate,
        grantedAtDate,
        isRevoked,
        isExpiredByDate,
        isEffectiveActive,
        isDerivedFreePass: false
      });
    });

    // Derived Free Pass rows for upsell resources where Free Pass is NOT excluded
    if (hasFreePass) {
      const fpExpired = Boolean(freePassExpirationDate && freePassExpirationDate < now);
      nexusResources.forEach((res) => {
        if (res.mode !== 'upsell' || res.excludeFromFreePass) return;
        if (activeExplicitResourceKeys.has(res.key)) return;

        rows.push({
          id: `freepass:${res.key}`,
          resourceType: res.resourceType,
          resourceId: res.resourceId,
          resourceTitle: res.title,
          origin: 'free_pass',
          isLifetime: !freePassExpirationDate,
          days: null,
          expiresAtDate: freePassExpirationDate,
          grantedAtDate: null,
          isRevoked: false,
          isExpiredByDate: fpExpired,
          isEffectiveActive: !fpExpired,
          isDerivedFreePass: true
        });
      });
    }

    // Sort: active first, then non-derived before derived, then newest grantedAt first
    return rows.sort((a, b) => {
      if (a.isEffectiveActive !== b.isEffectiveActive) return a.isEffectiveActive ? -1 : 1;
      if (a.isDerivedFreePass !== b.isDerivedFreePass) return a.isDerivedFreePass ? 1 : -1;
      const aTime = a.grantedAtDate?.getTime() || 0;
      const bTime = b.grantedAtDate?.getTime() || 0;
      return bTime - aTime;
    });
  }, [student.nexusAccesses, student.access, hasFreePass, freePassExpirationDate, nexusResources]);

  const filteredRows = useMemo(() => {
    if (statusFilter === 'active') return displayRows.filter((r) => r.isEffectiveActive);
    if (statusFilter === 'expired') return displayRows.filter((r) => !r.isEffectiveActive);
    return displayRows;
  }, [displayRows, statusFilter]);

  const activeCount = useMemo(
    () => displayRows.filter((r) => r.isEffectiveActive).length,
    [displayRows]
  );

  // Live preview of calculated independent expiration date
  const previewExpirationDate = useMemo(() => {
    if (durationMode === 'lifetime') return null;
    const parsed = Math.floor(Number(daysInput));
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 36500) return null;
    const d = new Date();
    d.setDate(d.getDate() + parsed);
    return d;
  }, [durationMode, daysInput]);

  // Handlers
  const handleGrantNexusAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedResource) {
      toast.error('Selecione um recurso com integração Assistente Nexus ativa.');
      return;
    }

    const isLifetime = durationMode === 'lifetime';
    const parsedDays = isLifetime ? null : Math.floor(Number(daysInput));

    if (!isLifetime && (!parsedDays || parsedDays < 1 || parsedDays > 36500)) {
      toast.error('Informe um prazo válido entre 1 e 36.500 dias.');
      return;
    }

    setIsGranting(true);
    try {
      await grantStudentNexusAccess(student.uid, {
        resourceType: selectedResource.resourceType,
        resourceId: selectedResource.resourceId,
        resourceTitle: selectedResource.title,
        days: parsedDays,
        isLifetime,
        origin: 'admin_courtesy',
        nexusProjetosIds: selectedResource.nexusProjetosIds
      });

      toast.success(
        isLifetime
          ? `Acesso vitalício ao Assistente Nexus concedido para "${selectedResource.title}".`
          : `Acesso ao Assistente Nexus concedido por ${parsedDays} dias.`
      );
      setSelectedResourceKey('');
      await onRefresh();
    } catch (error: any) {
      console.error('Erro ao conceder acesso Nexus:', error);
      toast.error(error?.message || 'Erro ao conceder acesso ao Assistente Nexus.');
    } finally {
      setIsGranting(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget || revokeTarget.isDerivedFreePass) return;
    setIsRevoking(true);
    try {
      await revokeStudentNexusAccess(student.uid, revokeTarget.id);
      toast.success('Acesso individual ao Assistente Nexus revogado.');
      setRevokeTarget(null);
      await onRefresh();
    } catch (error) {
      console.error('Erro ao revogar acesso Nexus:', error);
      toast.error('Erro ao revogar acesso ao Assistente Nexus.');
    } finally {
      setIsRevoking(false);
    }
  };

  const openExtendModal = (row: DisplayNexusAccessRow) => {
    setExtendTarget(row);
    setExtendMode('days');
    setExtendDaysInput('90');
  };

  const handleConfirmExtend = async () => {
    if (!extendTarget || extendTarget.isDerivedFreePass) return;

    const makeLifetime = extendMode === 'lifetime';
    const additionalDays = makeLifetime ? undefined : Math.floor(Number(extendDaysInput));

    if (!makeLifetime && (!additionalDays || additionalDays < 1 || additionalDays > 36500)) {
      toast.error('Informe um número válido de dias adicionais.');
      return;
    }

    setIsExtending(true);
    try {
      await extendStudentNexusAccess(student.uid, extendTarget.id, {
        additionalDays,
        makeLifetime
      });
      toast.success(
        makeLifetime
          ? 'Acesso ao Assistente Nexus convertido para Vitalício.'
          : `Prazo do Assistente Nexus estendido em +${additionalDays} dias.`
      );
      setExtendTarget(null);
      await onRefresh();
    } catch (error: any) {
      console.error('Erro ao estender acesso Nexus:', error);
      toast.error(error?.message || 'Erro ao estender prazo do Assistente Nexus.');
    } finally {
      setIsExtending(false);
    }
  };

  return (
    <section className="z-surface rounded-[14px] border border-white/[0.08] p-5 mb-6 shrink-0">
      {/* Section Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
            <Sparkles size={17} />
          </div>
          <div>
            <span className="z-kicker text-zinc-500 block">
              MONETIZAÇÃO NEXUS // LIBERAÇÃO INDIVIDUAL
            </span>
            <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
              <h3 className="text-base sm:text-lg font-extrabold text-zinc-50 tracking-tight">
                Acessos Diretos — Assistente Nexus
              </h3>
              <span className="z-num inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {activeCount} {activeCount === 1 ? 'ativo' : 'ativos'}
              </span>
              {hasFreePass && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-zinc-900 text-zinc-300 border border-white/[0.08]">
                  <Ticket size={11} className="text-zinc-400" />
                  Aluno com Free Pass
                </span>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="z-btn-ghost text-xs font-semibold text-zinc-400 hover:text-zinc-100 flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.08]"
        >
          {isExpanded ? (
            <>
              Ocultar painel <ChevronUp size={14} />
            </>
          ) : (
            <>
              Gerenciar acessos <ChevronDown size={14} />
            </>
          )}
        </button>
      </div>

      {isExpanded && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 mt-5 pt-5 border-t border-white/[0.08]">
          {/* LEFT: FORMULÁRIO DE CONCESSÃO MANUAL */}
          <form
            onSubmit={handleGrantNexusAccess}
            className="lg:col-span-5 bg-zinc-950/60 border border-white/[0.08] rounded-[12px] p-4 flex flex-col justify-between gap-4"
          >
            <div className="space-y-4">
              <div>
                <span className="z-kicker text-zinc-500 block mb-1">
                  CONCESSÃO MANUAL (CORTESIA ADMIN)
                </span>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Libere o Assistente Nexus individualmente para este aluno, mesmo em turmas configuradas como upsell pago ou excluídas do Free Pass. A validade é independente do prazo da turma.
                </p>
              </div>

              {/* Resource Selector */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Recurso com Integração Nexus Ativa
                </label>
                {nexusResources.length === 0 ? (
                  <div className="p-3 rounded-[10px] bg-zinc-900/70 border border-white/[0.08] text-xs text-zinc-400">
                    Nenhum curso, plano ou turma presencial está com a integração do Assistente Nexus ativada no momento.
                  </div>
                ) : (
                  <select
                    value={selectedResourceKey}
                    onChange={(e) => setSelectedResourceKey(e.target.value)}
                    className="w-full bg-zinc-900 border border-white/[0.1] rounded-[10px] px-3 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-red-500/60 transition-colors"
                    required
                  >
                    <option value="">Selecione um recurso...</option>
                    {groupedResources.courses.length > 0 && (
                      <optgroup label="Cursos Online">
                        {groupedResources.courses.map((res) => (
                          <option key={res.key} value={res.key}>
                            {res.title} [{res.mode === 'upsell' ? 'Upsell Pago' : 'Incluso'}
                            {res.excludeFromFreePass ? ' • Sem Free Pass' : ''}]
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {groupedResources.plans.length > 0 && (
                      <optgroup label="Planos de Estudo">
                        {groupedResources.plans.map((res) => (
                          <option key={res.key} value={res.key}>
                            {res.title} [{res.mode === 'upsell' ? 'Upsell Pago' : 'Incluso'}
                            {res.excludeFromFreePass ? ' • Sem Free Pass' : ''}]
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {groupedResources.presential.length > 0 && (
                      <optgroup label="Turmas Presenciais">
                        {groupedResources.presential.map((res) => (
                          <option key={res.key} value={res.key}>
                            {res.title} [{res.mode === 'upsell' ? 'Upsell Pago' : 'Incluso'}
                            {res.excludeFromFreePass ? ' • Sem Free Pass' : ''}]
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                )}

                {selectedResource && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <span className="px-2 py-0.5 rounded bg-zinc-900 border border-white/[0.08] text-zinc-300 font-medium">
                      {RESOURCE_TYPE_LABEL[selectedResource.resourceType]}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border font-medium ${
                        selectedResource.mode === 'upsell'
                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/20'
                          : 'bg-zinc-900 text-zinc-300 border-white/[0.08]'
                      }`}
                    >
                      {selectedResource.mode === 'upsell' ? 'Modo Upsell' : 'Modo Incluso'}
                    </span>
                    {selectedResource.excludeFromFreePass && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-500/10 text-red-300 border border-red-500/20 font-medium">
                        <Lock size={10} /> Excluído do Free Pass
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Duration Mode */}
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1.5">
                  Prazo de Acesso Independente
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-[10px] bg-zinc-900 border border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setDurationMode('days')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-[8px] text-xs font-semibold transition-colors ${
                      durationMode === 'days'
                        ? 'bg-zinc-800 text-zinc-50 border border-white/[0.1]'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <Clock size={13} />
                    Número de Dias
                  </button>
                  <button
                    type="button"
                    onClick={() => setDurationMode('lifetime')}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-[8px] text-xs font-semibold transition-colors ${
                      durationMode === 'lifetime'
                        ? 'bg-zinc-800 text-zinc-50 border border-white/[0.1]'
                        : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                    }`}
                  >
                    <InfinityIcon size={14} />
                    Vitalício
                  </button>
                </div>

                {durationMode === 'days' ? (
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-center gap-2">
                      {PRESET_DAYS.map((preset) => {
                        const isSelected = Number(daysInput) === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setDaysInput(String(preset))}
                            className={`z-num flex-1 py-1.5 rounded-[8px] text-xs font-semibold border transition-colors ${
                              isSelected
                                ? 'bg-red-600/15 text-red-300 border-red-500/40'
                                : 'bg-zinc-900/80 text-zinc-400 border-white/[0.08] hover:text-zinc-100 hover:border-white/[0.16]'
                            }`}
                          >
                            {preset} dias
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="relative flex-1">
                        <input
                          type="number"
                          min={1}
                          max={36500}
                          value={daysInput}
                          onChange={(e) => setDaysInput(e.target.value)}
                          placeholder="Ex.: 180"
                          className="z-num w-full bg-zinc-900 border border-white/[0.1] rounded-[10px] px-3 py-2 text-sm font-semibold text-zinc-100 focus:outline-none focus:border-red-500/60"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-zinc-500 font-medium">
                          dias
                        </span>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="block text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                          Expira em
                        </span>
                        <span className="z-num text-xs font-semibold text-zinc-200">
                          {formatBrDate(previewExpirationDate)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 p-3 rounded-[10px] bg-emerald-500/5 border border-emerald-500/20 flex items-center gap-2.5">
                    <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
                    <p className="text-xs text-zinc-300">
                      Liberação <strong className="text-zinc-100">vitalícia</strong> — sem data de expiração, independente da vigência da turma.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={isGranting || !selectedResource || nexusResources.length === 0}
              className="z-btn-primary w-full justify-center py-2.5 text-xs uppercase tracking-wider disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isGranting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Plus size={15} />
              )}
              Conceder Acesso Nexus
            </button>
          </form>

          {/* RIGHT: LISTAGEM E GERENCIAMENTO */}
          <div className="lg:col-span-7 bg-zinc-950/60 border border-white/[0.08] rounded-[12px] p-4 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-white/[0.08]">
              <div>
                <span className="z-kicker text-zinc-500 block">
                  REGISTROS DO ALUNO
                </span>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Histórico e validade independente dos acessos ao Assistente Nexus
                </p>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-[8px] bg-zinc-900 border border-white/[0.08] text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-2.5 py-1 rounded-[6px] transition-colors ${
                    statusFilter === 'all' ? 'bg-zinc-800 text-zinc-50' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Todos ({displayRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('active')}
                  className={`px-2.5 py-1 rounded-[6px] transition-colors ${
                    statusFilter === 'active' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Ativos ({activeCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('expired')}
                  className={`px-2.5 py-1 rounded-[6px] transition-colors ${
                    statusFilter === 'expired' ? 'bg-zinc-800 text-red-400' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Expirados ({displayRows.length - activeCount})
                </button>
              </div>
            </div>

            {filteredRows.length === 0 ? (
              <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center text-center px-4 py-8">
                <div className="w-11 h-11 rounded-[12px] bg-zinc-900 border border-white/[0.08] flex items-center justify-center text-zinc-500 mb-3">
                  <Sparkles size={20} />
                </div>
                <p className="text-sm font-semibold text-zinc-300">
                  {displayRows.length === 0
                    ? 'Nenhum acesso direto ao Assistente Nexus registrado'
                    : 'Nenhum registro corresponde ao filtro selecionado'}
                </p>
                <p className="text-xs text-zinc-500 mt-1 max-w-md">
                  Compras de adicionais Nexus via Pagar.me, liberações manuais de cortesia ou acessos elegíveis pelo Free Pass aparecem listados aqui.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1 custom-scrollbar">
                {filteredRows.map((row) => {
                  const originMeta = ORIGIN_META[row.origin];
                  const OriginIcon = originMeta.icon;
                  const remainingDays = getRemainingDays(row.expiresAtDate);

                  return (
                    <div
                      key={row.id}
                      className={`rounded-[10px] border p-3.5 transition-colors ${
                        row.isEffectiveActive
                          ? 'bg-zinc-900/50 border-white/[0.08] hover:border-white/[0.14]'
                          : 'bg-zinc-950/80 border-white/[0.05] opacity-75'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-zinc-100 truncate">
                              {row.resourceTitle}
                            </span>
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-zinc-900 text-zinc-400 border border-white/[0.08]">
                              {RESOURCE_TYPE_LABEL[row.resourceType]}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-[11px]">
                            {/* Origem */}
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${originMeta.className}`}
                            >
                              <OriginIcon size={11} />
                              {originMeta.label}
                            </span>

                            {/* Status */}
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-semibold ${
                                row.isEffectiveActive
                                  ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                  : 'bg-red-500/10 text-red-400 border-red-500/20'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  row.isEffectiveActive ? 'bg-emerald-400' : 'bg-red-400'
                                }`}
                              />
                              {row.isEffectiveActive
                                ? 'Ativo'
                                : row.isRevoked
                                ? 'Expirado (Revogado)'
                                : 'Expirado'}
                            </span>

                            {/* Validade (.z-num) */}
                            <span className="z-num inline-flex items-center gap-1.5 text-zinc-300 font-medium pl-1">
                              {row.isLifetime ? (
                                <>
                                  <InfinityIcon size={13} className="text-emerald-400" />
                                  Vitalício
                                </>
                              ) : (
                                <>
                                  <Calendar size={12} className="text-zinc-500" />
                                  Validade: {formatBrDate(row.expiresAtDate)}
                                  {row.isEffectiveActive && remainingDays > 0 && (
                                    <span className="text-zinc-500">({remainingDays}d)</span>
                                  )}
                                </>
                              )}
                            </span>
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-2 shrink-0">
                          {row.isDerivedFreePass ? (
                            <span className="text-[11px] font-medium text-zinc-500 px-2.5 py-1.5 rounded-lg bg-zinc-900/70 border border-white/[0.06]">
                              Vinculado ao Free Pass
                            </span>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openExtendModal(row)}
                                className="z-btn-secondary text-[11px] px-2.5 py-1.5 rounded-[8px] flex items-center gap-1.5"
                                title="Estender prazo ou converter para vitalício"
                              >
                                <RefreshCw size={12} />
                                Estender Prazo
                              </button>
                              <button
                                type="button"
                                disabled={row.isRevoked}
                                onClick={() => setRevokeTarget(row)}
                                className="px-2.5 py-1.5 rounded-[8px] text-[11px] font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 border border-red-500/20 transition-colors flex items-center gap-1 disabled:opacity-35 disabled:cursor-not-allowed"
                                title="Revogar apenas o acesso ao Assistente Nexus"
                              >
                                <Trash2 size={12} />
                                Revogar
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ESTENDER PRAZO NEXUS */}
      {extendTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="z-surface w-full max-w-md rounded-[14px] border border-white/[0.1] overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <span className="z-kicker text-zinc-500 block">ASSISTENTE NEXUS</span>
                <h4 className="text-base font-extrabold text-zinc-50 mt-0.5">
                  Estender Prazo de Acesso
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setExtendTarget(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-[10px] bg-zinc-950/70 border border-white/[0.08]">
                <span className="text-xs font-bold text-zinc-100 block">
                  {extendTarget.resourceTitle}
                </span>
                <span className="z-num text-[11px] text-zinc-400 mt-0.5 block">
                  Validade atual:{' '}
                  {extendTarget.isLifetime ? 'Vitalício' : formatBrDate(extendTarget.expiresAtDate)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 p-1 rounded-[10px] bg-zinc-900 border border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setExtendMode('days')}
                  className={`py-2 px-3 rounded-[8px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    extendMode === 'days'
                      ? 'bg-zinc-800 text-zinc-50 border border-white/[0.1]'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <Clock size={13} />
                  Adicionar Dias
                </button>
                <button
                  type="button"
                  onClick={() => setExtendMode('lifetime')}
                  className={`py-2 px-3 rounded-[8px] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    extendMode === 'lifetime'
                      ? 'bg-zinc-800 text-zinc-50 border border-white/[0.1]'
                      : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                  }`}
                >
                  <InfinityIcon size={14} />
                  Tornar Vitalício
                </button>
              </div>

              {extendMode === 'days' ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-4 gap-2">
                    {EXTEND_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setExtendDaysInput(String(preset))}
                        className={`z-num py-1.5 rounded-[8px] text-xs font-semibold border transition-colors ${
                          Number(extendDaysInput) === preset
                            ? 'bg-red-600/15 text-red-300 border-red-500/40'
                            : 'bg-zinc-900 text-zinc-400 border-white/[0.08] hover:text-zinc-100'
                        }`}
                      >
                        +{preset}d
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-1">
                      Dias adicionais
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={36500}
                      value={extendDaysInput}
                      onChange={(e) => setExtendDaysInput(e.target.value)}
                      className="z-num w-full bg-zinc-900 border border-white/[0.1] rounded-[10px] px-3 py-2 text-sm font-semibold text-zinc-100 focus:outline-none focus:border-red-500/60"
                    />
                    <p className="text-[11px] text-zinc-500 mt-1.5">
                      Se o acesso estiver expirado ou revogado, o novo prazo será contado a partir de hoje e o acesso será reativado.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-[10px] bg-emerald-500/5 border border-emerald-500/20 text-xs text-zinc-300">
                  Este acesso ao Assistente Nexus passará a ser <strong className="text-zinc-100">Vitalício</strong> e permanecerá ativo sem expiração.
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setExtendTarget(null)}
                  className="z-btn-secondary px-4 py-2 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isExtending}
                  onClick={handleConfirmExtend}
                  className="z-btn-primary px-4 py-2 text-xs"
                >
                  {isExtending && <Loader2 size={14} className="animate-spin" />}
                  Confirmar Extensão
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CONFIRMAR REVOGAÇÃO */}
      <ConfirmationModal
        isOpen={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        onConfirm={handleConfirmRevoke}
        title="Revogar Acesso ao Assistente Nexus?"
        message={`Deseja revogar o acesso individual ao Assistente Nexus referente a "${revokeTarget?.resourceTitle || ''}"? As matrículas regulares do aluno em cursos, planos e turmas permanecerão intactas.`}
        confirmText="Revogar Acesso Nexus"
        cancelText="Cancelar"
        isLoading={isRevoking}
        variant="danger"
      />
    </section>
  );
};

export default StudentNexusAccessSection;

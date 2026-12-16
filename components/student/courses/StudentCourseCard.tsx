import React from 'react';
import { Lock } from 'lucide-react';
import toast from 'react-hot-toast';

interface StudentCourseCardProps {
  course: any; // Mantendo any por flexibilidade com estrutura de produto do Ticto
  onClick?: (course: any) => void;
  isLocked?: boolean;
  isMaintenance?: boolean;
  isNexusOnlyAccess?: boolean;
  price?: number;
}

export const StudentCourseCard: React.FC<StudentCourseCardProps> = ({ course, onClick, isLocked, isMaintenance, isNexusOnlyAccess, price }) => {
  const isScholarship = course.isScholarship;
  const maintenanceMode = course.maintenanceMode;
  const isBlockedByAdmin = course.isBlocked === true;
  const effectiveLocked = isLocked || isBlockedByAdmin;
  const showNexusOnlyBadge = Boolean(isNexusOnlyAccess || course?.isNexusOnlyAccess);

  const formatDate = (date: any) => {
    if (!date) return 'N/A';
    
    // 1. Improved date parsing (extremely robust)
    const d = ensureDate(date);
    
    if (!d || isNaN(d.getTime())) return 'N/A';
    return d.toLocaleDateString('pt-BR');
  };

  const ensureDate = (val: any): Date | null => {
    if (!val) return null;

    // A. If already a Date
    if (val instanceof Date) return val;

    // B. If it's a Firestore Timestamp (Client or Admin SDK)
    if (typeof val.toDate === 'function') return val.toDate();
    
    // C. Object with seconds (Admin SDK / JSON)
    if (typeof val === 'object' && (val.seconds !== undefined || val._seconds !== undefined)) {
      const s = val.seconds ?? val._seconds;
      const n = val.nanoseconds ?? val._nanoseconds ?? 0;
      return new Date(s * 1000 + n / 1000000);
    }

    // D. String (ISO or other)
    if (typeof val === 'string' && val.trim() !== '') {
      const d = new Date(val);
      return isNaN(d.getTime()) ? null : d;
    }

    return null;
  };

  return (
    <div 
      onClick={() => {
        if (isBlockedByAdmin) {
          const dateStr = course.unlockDate ? course.unlockDate.split('-').reverse().join('/') : null;
          toast.error(dateStr ? `Este curso está bloqueado pelo administrador. Liberação prevista para ${dateStr}.` : 'Este curso está bloqueado pelo administrador.');
          return;
        }
        if (onClick) onClick(course);
      }}
      className="group relative aspect-[474/1000] rounded-[14px] overflow-hidden cursor-pointer bg-[#0C0D10] border border-white/[0.09] hover:border-white/25 hover:-translate-y-1.5 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.85)] hover:shadow-[0_24px_48px_-18px_rgba(0,0,0,0.95)] transition-all duration-300"
    >
      {/* --- BADGE BOLSISTA --- */}
      {isScholarship && (
        <div className="absolute top-2.5 left-2.5 z-10">
          <span className="inline-flex items-center gap-1.5 bg-black/65 backdrop-blur-md border border-white/15 text-zinc-100 text-[10px] font-semibold px-2.5 py-1 rounded-md shadow-sm uppercase tracking-[0.08em]">
            Bolsista
          </span>
        </div>
      )}

      {/* --- CADEADO / STATUS (Cursos Bloqueados, Trancados ou Manutenção) --- */}
      {(effectiveLocked || isMaintenance) && (
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1.5 items-end">
          <div className="bg-black/65 backdrop-blur-md border border-white/15 text-zinc-100 p-1.5 rounded-md shadow-sm">
            {isMaintenance ? (
              <svg className="w-3 h-3 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            ) : (
              <Lock size={12} />
            )}
          </div>
          {isBlockedByAdmin && (
            <div className="inline-flex items-center gap-1.5 bg-black/65 backdrop-blur-md border border-white/15 text-zinc-100 text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-[0.06em]">
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
              Bloqueado
            </div>
          )}
          {isBlockedByAdmin && course.unlockDate && (
            <div className="bg-black/65 backdrop-blur-md border border-white/15 text-zinc-200 text-[10px] font-medium px-2 py-0.5 rounded-md z-num">
              Libera {course.unlockDate.split('-').reverse().join('/')}
            </div>
          )}
          {isMaintenance && (
            <div className="inline-flex items-center gap-1.5 bg-black/65 backdrop-blur-md border border-white/15 text-zinc-100 text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase tracking-[0.06em]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
              Manutenção
            </div>
          )}
          {isLocked && !isBlockedByAdmin && price !== undefined && (
            <div className="bg-black/65 backdrop-blur-md border border-white/15 text-zinc-100 text-[10px] font-semibold px-2.5 py-1 rounded-md shadow-sm z-num">
              {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(price)}
            </div>
          )}
        </div>
      )}

      {/* --- IMAGEM DA CAPA (Micro-zoom cinematográfico) --- */}
      <img 
        src={course.coverUrl} 
        alt={course.title || course.name} 
        className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] ${(effectiveLocked || isMaintenance) ? 'grayscale opacity-60' : ''}`}
        loading="lazy"
      />

      {/* --- BADGE NEXUS ATIVO (Turma expirada + Assistente Nexus vigente) --- */}
      {!effectiveLocked && !isMaintenance && showNexusOnlyBadge && (
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1 items-end">
          <div className="bg-black/65 backdrop-blur-md border border-emerald-500/35 px-2.5 py-1 rounded-md shadow-lg">
            <span className="text-[10px] font-semibold text-emerald-300 uppercase tracking-[0.1em] leading-none block">
              NEXUS ATIVO
            </span>
          </div>
        </div>
      )}

      {/* --- DATAS DE ACESSO (Se liberado - Pílula vidro fosco escuro) --- */}
      {!effectiveLocked && !isMaintenance && !showNexusOnlyBadge && (course.startDate || course.endDate) && (
        <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1 items-end">
          <div className="bg-black/65 backdrop-blur-md border border-white/15 px-2.5 py-1.5 rounded-lg flex flex-col gap-0.5 items-end shadow-lg">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-zinc-100 tracking-[0.04em] leading-none">
              <span className="w-1.5 h-1.5 bg-[#10B981] rounded-full shrink-0" />
              <span>Acesso Ativo</span>
            </div>
            <div className="flex items-center gap-1 text-[9px] text-zinc-400 leading-none pt-0.5">
              <span>Expira</span>
              <span className="font-semibold text-zinc-200 z-num">{formatDate(course.endDate)}</span>
            </div>
          </div>
        </div>
      )}

      {/* --- OVERLAY DE INTERAÇÃO (Aparece no Hover) --- */}
      <div className={`absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col items-center justify-center backdrop-blur-[1.5px] ${(effectiveLocked || isMaintenance) ? 'bg-black/55' : ''}`}>
        
        {isBlockedByAdmin ? (
          <div className="flex flex-col items-center gap-2.5 px-5 text-center">
            <div className="bg-black/75 backdrop-blur-md text-zinc-200 rounded-full p-3.5 shadow-lg border border-white/15">
              <Lock size={20} />
            </div>
            <p className="text-zinc-100 text-[10px] font-semibold uppercase tracking-[0.1em] leading-tight">
              Curso Bloqueado pelo Administrador
            </p>
            {course.unlockDate && (
              <p className="text-zinc-300 text-[10px] font-medium z-num">
                Liberação: {course.unlockDate.split('-').reverse().join('/')}
              </p>
            )}
          </div>
        ) : isMaintenance ? (
          <div className="flex flex-col items-center gap-2.5 px-5 text-center">
            <div className="bg-black/75 backdrop-blur-md text-amber-400 rounded-full p-3.5 shadow-lg border border-white/15">
              <Lock size={20} />
            </div>
            <p className="text-zinc-100 text-[10px] font-semibold uppercase tracking-[0.1em] leading-tight">
              Curso em Manutenção
            </p>
            {maintenanceMode?.endDate && (
              <p className="text-zinc-300 text-[10px] font-medium z-num">
                Até: {new Date(maintenanceMode.endDate + 'T12:00:00').toLocaleDateString('pt-BR')}
              </p>
            )}
          </div>
        ) : isLocked ? (
          <div className="flex flex-col items-center gap-2.5">
            <div className="z-btn-hero !rounded-full !px-5 !min-h-[38px] text-[11px] uppercase tracking-[0.08em] transform scale-95 group-hover:scale-100 transition-transform duration-200">
              Comprar
            </div>
            <p className="text-zinc-200 text-[10px] font-medium uppercase tracking-[0.1em] px-4 text-center">Acesso Imediato</p>
          </div>
        ) : (
          <div className="bg-red-600/95 text-white rounded-full p-3.5 border border-white/20 shadow-[0_10px_28px_-6px_rgba(220,38,38,0.75)] transform scale-90 group-hover:scale-100 transition-transform duration-200 ease-out">
            <svg className="w-7 h-7 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z" />
            </svg>
          </div>
        )}

      </div>

      {/* Gradiente escuro reforçado nos 30%+ inferiores para leitura limpa */}
      <div className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-black/95 via-black/70 to-transparent pointer-events-none" />
      
      {/* Rótulo do Órgão (.z-kicker) e Título na base */}
      <div className="absolute bottom-3.5 left-3.5 right-3.5 z-10 space-y-1">
        {(course.organization || course.categoryName) && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {course.organization && (
              <span className="z-kicker !text-zinc-300 truncate max-w-full">
                {course.organization}
              </span>
            )}
            {course.organization && course.categoryName && (
              <span className="text-zinc-500 text-[10px]">·</span>
            )}
            {course.categoryName && (
              <span className="z-kicker !text-zinc-400 truncate max-w-full">
                {course.categoryName}
              </span>
            )}
          </div>
        )}

        <h3 className="text-[#F4F4F5] text-sm font-bold uppercase tracking-[-0.01em] line-clamp-2 leading-snug drop-shadow-sm">
          {course.title || course.name}
        </h3>
      </div>
    </div>
  );
};


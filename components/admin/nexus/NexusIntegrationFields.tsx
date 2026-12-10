import React, { useEffect, useState } from 'react';
import { Sparkles, Check, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { getSimulatedClasses, SimulatedClass } from '../../../services/simulatedService';
import {
  NEXUS_PRESET_PROJECTS,
  getNexusProjectLabel,
  normalizeNexusProjectIds,
} from '../../../services/nexusService';

export interface NexusFieldsValue {
  acesso_nexus: boolean;
  nexus_projetos_ids: number[];
  turma_simulados_nexus_id: string | null;
}

interface NexusIntegrationFieldsProps {
  acessoNexus?: boolean;
  nexusProjetosIds?: number[];
  turmaSimuladosNexusId?: string | null;
  simulatedClasses?: SimulatedClass[];
  onChange: (updates: NexusFieldsValue) => void;
  className?: string;
}

export const NexusIntegrationFields: React.FC<NexusIntegrationFieldsProps> = ({
  acessoNexus = false,
  nexusProjetosIds = [],
  turmaSimuladosNexusId = null,
  simulatedClasses,
  onChange,
  className = '',
}) => {
  const [customProjectId, setCustomProjectId] = useState('');
  const [loadedSimClasses, setLoadedSimClasses] = useState<SimulatedClass[]>([]);

  const normalizedIds = normalizeNexusProjectIds(nexusProjetosIds);
  const effectiveSimClasses = simulatedClasses ?? loadedSimClasses;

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

  const emitChange = (next: Partial<NexusFieldsValue>) => {
    const nextEnabled = next.acesso_nexus ?? acessoNexus;
    const nextIds = normalizeNexusProjectIds(next.nexus_projetos_ids ?? normalizedIds);
    const nextSimId =
      next.turma_simulados_nexus_id !== undefined
        ? next.turma_simulados_nexus_id
        : turmaSimuladosNexusId;

    onChange({
      acesso_nexus: nextEnabled,
      nexus_projetos_ids: nextEnabled ? nextIds : [],
      turma_simulados_nexus_id: nextEnabled && nextSimId ? nextSimId : null,
    });
  };

  const handleToggleEnabled = () => {
    const nextEnabled = !acessoNexus;
    onChange({
      acesso_nexus: nextEnabled,
      nexus_projetos_ids: nextEnabled ? normalizedIds : [],
      turma_simulados_nexus_id: nextEnabled && turmaSimuladosNexusId ? turmaSimuladosNexusId : null,
    });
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
      className={`bg-[#1a1d24] p-5 rounded-xl border border-zinc-800 space-y-5 ${className}`}
    >
      {/* Cabeçalho e Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-red-600/10 border border-red-500/20 rounded-lg text-red-500 shrink-0">
            <Sparkles size={18} />
          </div>
          <div>
            <h3 className="text-white font-bold text-xs uppercase tracking-wider">
              Integração Assistente NEXUS
            </h3>
            <p className="text-zinc-500 text-[10px] mt-0.5 leading-relaxed">
              Habilita a aba Assistente NEXUS com acesso SSO automático dentro deste recurso na Área do Aluno.
            </p>
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={acessoNexus}
          onClick={handleToggleEnabled}
          className="flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-700 transition-colors shrink-0"
        >
          <span className="text-[10px] font-black uppercase tracking-wider text-zinc-300 text-left">
            Integrar este recurso com o Assistente NEXUS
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
        <div className="space-y-5 pt-4 border-t border-zinc-800/80 animate-in fade-in duration-200">
          {/* Seleção de Projetos NEXUS */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-[10px] font-black text-zinc-400 uppercase tracking-widest">
                Projetos do NEXUS Liberados (IDs)
              </label>
              <span className="text-[10px] font-bold text-zinc-500 uppercase">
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
                    className={`flex items-center justify-between gap-2.5 p-3 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'bg-red-600/10 border-red-500/50 text-white'
                        : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[9px] font-mono font-black text-red-400 block">
                        ID {proj.id}
                      </span>
                      <span className="text-[11px] font-bold block truncate">{proj.label}</span>
                    </div>
                    <div
                      className={`w-4.5 h-4.5 rounded border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'bg-zinc-900 border-zinc-700 text-transparent'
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
                className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5 text-xs font-mono text-white placeholder-zinc-600 focus:outline-none focus:border-red-500 transition-colors"
              />
              <button
                type="button"
                onClick={handleAddCustomProjectId}
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] font-black uppercase tracking-widest rounded-lg border border-zinc-700 flex items-center justify-center gap-1.5 transition-colors shrink-0"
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
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px] text-zinc-200 font-bold"
                  >
                    <span>{getNexusProjectLabel(projId)}</span>
                    <button
                      type="button"
                      onClick={() => handleToggleProjectId(projId)}
                      className="text-zinc-500 hover:text-red-400 transition-colors"
                      title="Remover projeto"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Turma de Simulados de Nivelamento (Opcional) */}
          <div className="pt-4 border-t border-zinc-800/70 space-y-1.5">
            <label className="block text-[10px] font-black text-zinc-400 uppercase tracking-widest">
              Turma de Simulados de Nivelamento NEXUS (Opcional)
            </label>
            <select
              value={turmaSimuladosNexusId || ''}
              onChange={(e) =>
                emitChange({ turma_simulados_nexus_id: e.target.value || null })
              }
              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-red-500 transition-colors uppercase"
            >
              <option value="">-- Nenhuma Turma Vinculada --</option>
              {effectiveSimClasses.map((sim) => (
                <option key={sim.id} value={sim.id}>
                  {sim.title}
                  {sim.organization ? ` (${sim.organization})` : ''}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-zinc-500">
              Opcional: vincule a Turma de Simulados do portal que contém o Simulado de Nivelamento deste recurso.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

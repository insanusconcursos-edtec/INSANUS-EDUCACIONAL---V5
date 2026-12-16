import React, { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Layers,
  Loader2,
  Search,
  Sparkles,
  X,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  ImportableMentoriaResource,
  MENTORIA_RESOURCE_TYPE_LABELS,
  MentoriaResourceType,
  mentoriaNexusService,
} from '../../../services/mentoriaNexusService';

interface ImportMentoriaModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetType: MentoriaResourceType;
  targetId: string;
  targetTitle: string;
  hasExistingContent: boolean;
  onImported: () => Promise<void> | void;
}

export const ImportMentoriaModal: React.FC<ImportMentoriaModalProps> = ({
  isOpen,
  onClose,
  targetType,
  targetId,
  targetTitle,
  hasExistingContent,
  onImported,
}) => {
  const [loadingList, setLoadingList] = useState(false);
  const [importing, setImporting] = useState(false);
  const [resources, setResources] = useState<ImportableMentoriaResource[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedKey, setSelectedKey] = useState<string>('');
  const [importMode, setImportMode] = useState<'append' | 'replace'>('append');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoadingList(true);
    setSelectedKey('');
    setSearchTerm('');
    setImportMode('append');

    mentoriaNexusService
      .listImportableResources(targetType, targetId)
      .then((list) => {
        if (!active) return;
        setResources(list);
      })
      .catch((error) => {
        console.error('Erro ao listar mentorias importáveis:', error);
        if (active) {
          toast.error('Não foi possível listar recursos com Mentoria cadastrada.');
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, targetType, targetId]);

  const filteredResources = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return resources;
    return resources.filter((item) => {
      const typeLabel = MENTORIA_RESOURCE_TYPE_LABELS[item.resourceType].toLowerCase();
      return (
        item.title.toLowerCase().includes(term) ||
        typeLabel.includes(term) ||
        (item.tabName || '').toLowerCase().includes(term)
      );
    });
  }, [resources, searchTerm]);

  const selectedResource = useMemo(
    () => resources.find((r) => `${r.resourceType}:${r.resourceId}` === selectedKey) || null,
    [resources, selectedKey]
  );

  if (!isOpen) return null;

  const handleConfirmImport = async () => {
    if (!selectedResource || importing) return;
    setImporting(true);
    try {
      const summary = await mentoriaNexusService.importFromResource({
        sourceType: selectedResource.resourceType,
        sourceId: selectedResource.resourceId,
        targetType,
        targetId,
        mode: hasExistingContent ? importMode : 'append',
      });

      toast.success(
        `Mentoria importada: ${summary.sectionsImported} sessões, ${summary.groupsImported} blocos, ${summary.modulesImported} módulos e ${summary.lessonsImported} aulas.`
      );
      await onImported();
      onClose();
    } catch (error) {
      console.error('Erro ao importar mentoria:', error);
      const msg =
        error instanceof Error ? error.message : 'Falha ao importar estrutura de Mentoria.';
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#050507]/85 backdrop-blur-md p-4 animate-in fade-in duration-150">
      <div className="w-full max-w-2xl rounded-2xl bg-[#12141A] border border-white/[0.12] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.95)] overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-white/[0.08] bg-[#0C0D10]">
          <div className="space-y-1">
            <span className="z-kicker inline-flex items-center gap-1.5 !text-emerald-400">
              <Sparkles size={11} />
              <span>CLONAGEM DE ESTRUTURA — MENTORIA NEXUS</span>
            </span>
            <h3 className="text-lg font-bold text-[#F4F4F5] tracking-[-0.02em]">
              Importar Mentoria de outro Recurso
            </h3>
            <p className="text-xs text-[#A1A1AA]">
              Destino: <span className="text-[#F4F4F5] font-medium">{targetTitle}</span>. Sessões,
              blocos, módulos, pastas, aulas e anexos serão duplicados de forma independente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Fechar modal"
            className="w-9 h-9 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] flex items-center justify-center text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 overflow-y-auto z-scrollbar flex-1">
          {/* Busca */}
          <div className="relative">
            <Search
              size={15}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#71717A]"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por curso online, plano ou turma presencial..."
              className="w-full rounded-xl bg-[#050507] border border-white/[0.10] pl-10 pr-4 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#71717A] focus:outline-none focus:border-white/25 transition-colors"
            />
          </div>

          {/* Lista de Origens */}
          {loadingList ? (
            <div className="py-14 flex flex-col items-center justify-center gap-3 text-[#A1A1AA]">
              <Loader2 size={22} className="animate-spin text-emerald-400" />
              <span className="text-xs uppercase tracking-wider font-semibold">
                Buscando recursos com Mentoria cadastrada...
              </span>
            </div>
          ) : filteredResources.length === 0 ? (
            <div className="rounded-xl bg-[#0C0D10] border border-dashed border-white/[0.10] px-6 py-10 text-center space-y-2">
              <Layers size={22} className="mx-auto text-[#71717A]" />
              <p className="text-sm font-semibold text-[#F4F4F5]">
                Nenhum outro recurso com conteúdo de Mentoria encontrado
              </p>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Cadastre sessões, blocos ou módulos na aba de Mentoria de outro Curso Online, Plano
                ou Turma Presencial para poder cloná-los aqui com um clique.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredResources.map((item) => {
                const key = `${item.resourceType}:${item.resourceId}`;
                const isSelected = selectedKey === key;

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedKey(key)}
                    className={`w-full text-left rounded-xl p-4 border transition-all cursor-pointer flex items-center justify-between gap-4 ${
                      isSelected
                        ? 'bg-emerald-500/[0.08] border-emerald-500/50'
                        : 'bg-[#0C0D10] border-white/[0.08] hover:border-white/[0.18]'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[#A1A1AA]">
                          {MENTORIA_RESOURCE_TYPE_LABELS[item.resourceType]}
                        </span>
                        {item.tabName && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
                            Aba: {item.tabName}
                          </span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-[#F4F4F5] truncate">{item.title}</h4>
                      <div className="flex items-center gap-3 text-[11px] text-[#A1A1AA]">
                        <span className="z-num">
                          <strong className="text-[#F4F4F5]">{item.sectionsCount}</strong>{' '}
                          {item.sectionsCount === 1 ? 'sessão' : 'sessões'}
                        </span>
                        <span className="text-white/20">•</span>
                        <span className="z-num">
                          <strong className="text-[#F4F4F5]">{item.groupsCount}</strong>{' '}
                          {item.groupsCount === 1 ? 'bloco' : 'blocos'}
                        </span>
                        <span className="text-white/20">•</span>
                        <span className="z-num">
                          <strong className="text-[#F4F4F5]">{item.modulesCount}</strong>{' '}
                          {item.modulesCount === 1 ? 'módulo' : 'módulos'}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'bg-emerald-500 border-emerald-400 text-[#050507]'
                          : 'border-white/20 bg-transparent'
                      }`}
                    >
                      {isSelected && <CheckCircle2 size={14} />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Modo de importação (quando já há conteúdo no destino) */}
          {hasExistingContent && selectedResource && (
            <div className="rounded-xl bg-[#0C0D10] border border-white/[0.08] p-4 space-y-3">
              <span className="z-kicker block">MODO DE IMPORTAÇÃO</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setImportMode('append')}
                  className={`text-left rounded-lg p-3 border transition-colors cursor-pointer ${
                    importMode === 'append'
                      ? 'bg-[#12141A] border-emerald-500/50 text-[#F4F4F5]'
                      : 'bg-[#050507]/60 border-white/[0.07] text-[#A1A1AA] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="text-xs font-bold uppercase tracking-wide">
                    Adicionar ao existente
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                    Mantém as sessões e módulos atuais e anexa os itens importados ao final.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={`text-left rounded-lg p-3 border transition-colors cursor-pointer ${
                    importMode === 'replace'
                      ? 'bg-red-950/30 border-red-500/50 text-[#F4F4F5]'
                      : 'bg-[#050507]/60 border-white/[0.07] text-[#A1A1AA] hover:border-white/[0.15]'
                  }`}
                >
                  <div className="text-xs font-bold uppercase tracking-wide flex items-center gap-1.5">
                    <AlertTriangle size={12} className="text-red-400" />
                    <span>Substituir estrutura atual</span>
                  </div>
                  <p className="text-[11px] text-[#A1A1AA] mt-0.5">
                    Apaga a Mentoria atual deste recurso antes de clonar a nova estrutura.
                  </p>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/[0.08] bg-[#0C0D10] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            className="z-btn-secondary !min-h-[40px] !px-4 text-xs uppercase tracking-wider"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleConfirmImport}
            disabled={!selectedResource || importing}
            className="z-btn-primary !min-h-[40px] !px-5 text-xs uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {importing ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Clonando Mentoria...</span>
              </>
            ) : (
              <>
                <Copy size={14} />
                <span>Importar Estrutura</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

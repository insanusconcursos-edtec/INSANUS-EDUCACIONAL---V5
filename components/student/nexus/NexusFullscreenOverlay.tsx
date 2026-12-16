import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles,
  Maximize2,
  Minimize2,
  Loader2,
  AlertCircle,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import {
  normalizeNexusProjectIds,
  requestNexusSsoUrl,
} from '../../../services/nexusService';

interface NexusTriggerButtonProps {
  onClick: () => void;
  size?: 'sm' | 'md';
  locked?: boolean;
  className?: string;
}

export const NexusTriggerButton: React.FC<NexusTriggerButtonProps> = ({
  onClick,
  size = 'md',
  locked = false,
  className = '',
}) => {
  const sizeClasses =
    size === 'sm'
      ? '!min-h-[34px] !px-3 !text-[11px] !gap-1.5'
      : '!min-h-[38px] !px-4 !text-xs !gap-2';

  if (locked) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`z-btn-nexus group uppercase tracking-wider shrink-0 ${sizeClasses} ${className}`}
        title="Conheça e desbloqueie o Assistente Nexus para esta turma"
      >
        <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0 transition-transform duration-200 group-hover:scale-105" />
        <span>Assistente Nexus</span>
        <span className="ml-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[9px] font-bold tracking-[0.1em] leading-none">
          DESBLOQUEAR
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`z-btn-nexus group uppercase tracking-wider shrink-0 ${sizeClasses} ${className}`}
    >
      <Sparkles className="w-3.5 h-3.5 text-red-400 shrink-0 transition-transform duration-200 group-hover:scale-110" />
      <span>Assistente Nexus</span>
      <Maximize2 className="w-3 h-3 text-zinc-400 group-hover:text-white shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
    </button>
  );
};

interface NexusFullscreenOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  resourceTitle: string;
  projectIds: number[];
  minimizeLabel?: string;
}

export const NexusFullscreenOverlay: React.FC<NexusFullscreenOverlayProps> = ({
  isOpen,
  onClose,
  resourceTitle,
  projectIds,
  minimizeLabel = 'Minimizar / Voltar ao Curso',
}) => {
  const { currentUser, userData } = useAuth();
  const normalizedProjectIds = useMemo(
    () => normalizeNexusProjectIds(projectIds),
    [projectIds]
  );
  const projectIdsKey = normalizedProjectIds.join(',');

  // Mantém o iframe montado em memória após a primeira abertura
  const [hasOpenedOnce, setHasOpenedOnce] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [embedUrl, setEmbedUrl] = useState<string | null>(null);

  const loadedKeyRef = useRef<string | null>(null);
  const requestSeqRef = useRef(0);

  const fetchNexusSso = useCallback(async () => {
    const seq = ++requestSeqRef.current;

    if (!currentUser) {
      setLoading(false);
      setEmbedUrl(null);
      setErrorMsg('Sessão expirada. Faça login novamente para acessar o Assistente NEXUS.');
      return;
    }

    if (normalizedProjectIds.length === 0) {
      setLoading(false);
      setEmbedUrl(null);
      setErrorMsg('Nenhum projeto do Assistente NEXUS configurado para este recurso.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const email = currentUser.email || userData?.email || '';
      const nome =
        userData?.name ||
        currentUser.displayName ||
        (email ? email.split('@')[0] : 'Aluno');

      const url = await requestNexusSsoUrl({
        uid: currentUser.uid,
        nome,
        email,
        projetos_liberados: normalizedProjectIds,
      });

      if (seq !== requestSeqRef.current) return;

      if (!/^https?:\/\//i.test(url)) {
        throw new Error('URL de redirecionamento do Assistente NEXUS inválida.');
      }

      const finalEmbedUrl = url.includes('?') ? `${url}&embed=1` : `${url}?embed=1`;
      loadedKeyRef.current = `${currentUser.uid}:${projectIdsKey}`;
      setEmbedUrl(finalEmbedUrl);
    } catch (err: unknown) {
      if (seq !== requestSeqRef.current) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Erro ao conectar ao Assistente NEXUS. Tente novamente.';
      setEmbedUrl(null);
      setErrorMsg(msg);
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [currentUser, userData?.email, userData?.name, normalizedProjectIds, projectIdsKey]);

  // Se o aluno trocar de recurso/projetos, invalida a sessão em cache para recarregar no próximo acesso
  useEffect(() => {
    const targetKey = currentUser ? `${currentUser.uid}:${projectIdsKey}` : null;
    if (loadedKeyRef.current && loadedKeyRef.current !== targetKey) {
      loadedKeyRef.current = null;
      setEmbedUrl(null);
      setErrorMsg(null);
    }
  }, [currentUser, projectIdsKey]);

  // Na primeira abertura (ou quando os projetos mudarem), solicita o SSO; nas reaberturas preserva o iframe
  useEffect(() => {
    if (!isOpen) return;

    if (!hasOpenedOnce) {
      setHasOpenedOnce(true);
    }

    const targetKey = currentUser ? `${currentUser.uid}:${projectIdsKey}` : null;
    if (!embedUrl || loadedKeyRef.current !== targetKey) {
      fetchNexusSso();
    }
  }, [isOpen, hasOpenedOnce, embedUrl, currentUser, projectIdsKey, fetchNexusSso]);

  // Suporte à tecla ESC para minimizar quando o overlay estiver aberto
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  // Bloqueia o scroll da página de fundo enquanto o overlay maximizado estiver aberto
  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  if (!hasOpenedOnce) {
    return null;
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal={isOpen}
      aria-hidden={!isOpen}
      aria-label={`Assistente NEXUS - ${resourceTitle}`}
      className={`fixed inset-0 w-screen h-screen bg-black flex flex-col transition-opacity duration-200 ${
        isOpen
          ? 'z-[10000] opacity-100 visible pointer-events-auto'
          : '-z-50 opacity-0 invisible pointer-events-none'
      }`}
    >
      {/* Barra superior discreta com botão de minimizar à direita */}
      <div className="h-11 px-4 bg-zinc-950 border-b border-zinc-800/90 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-red-500 shrink-0" />
          <span className="text-[11px] font-black uppercase tracking-widest text-white shrink-0">
            Assistente Nexus
          </span>
          {resourceTitle && (
            <>
              <span className="text-zinc-700 hidden sm:inline">•</span>
              <span className="text-[11px] font-semibold text-zinc-400 truncate hidden sm:inline">
                {resourceTitle}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 hover:border-zinc-600 text-[11px] font-bold text-zinc-200 hover:text-white transition-colors shrink-0"
          title="Pressione ESC para minimizar"
        >
          <Minimize2 className="w-3.5 h-3.5 text-zinc-400" />
          <span>{minimizeLabel}</span>
          <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[9px] font-mono font-bold text-zinc-400 bg-zinc-950 border border-zinc-800 rounded">
            ESC
          </kbd>
        </button>
      </div>

      {/* Área principal ocupando 100% da altura restante */}
      <div className="relative flex-1 w-full bg-black overflow-hidden">
        {loading && !embedUrl ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-black">
            <div className="relative mb-5">
              <div className="w-16 h-16 rounded-2xl bg-red-600/10 border border-red-600/30 flex items-center justify-center">
                <Sparkles className="w-7 h-7 text-red-500" />
              </div>
              <Loader2 className="w-5 h-5 text-red-500 animate-spin absolute -bottom-1.5 -right-1.5 bg-black rounded-full p-0.5" />
            </div>
            <p className="text-sm font-black uppercase tracking-widest text-white">
              Conectando ao Assistente NEXUS
            </p>
            <p className="text-xs text-zinc-500 mt-1.5 max-w-sm">
              Autenticando seu acesso seguro para{' '}
              <span className="text-zinc-300 font-semibold">{resourceTitle}</span>...
            </p>
          </div>
        ) : errorMsg && !embedUrl ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-black">
            <div className="max-w-md w-full bg-zinc-900/80 border border-zinc-800 rounded-2xl p-6 space-y-4">
              <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6 text-red-400" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                  Não foi possível carregar o Assistente NEXUS
                </h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{errorMsg}</p>
              </div>
              <button
                type="button"
                onClick={fetchNexusSso}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-widest transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tentar novamente</span>
              </button>
            </div>
          </div>
        ) : embedUrl ? (
          <iframe
            key={embedUrl}
            src={embedUrl}
            title={`Assistente NEXUS - ${resourceTitle}`}
            allow="microphone; autoplay; clipboard-write; fullscreen"
            className="w-full h-full border-0 bg-black"
          />
        ) : null}
      </div>
    </div>,
    document.body
  );
};

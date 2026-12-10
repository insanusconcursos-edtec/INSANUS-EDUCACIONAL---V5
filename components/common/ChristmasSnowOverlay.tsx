import React, { useCallback, useEffect, useState } from 'react';

const CHRISTMAS_STORAGE_KEY = 'insanus_christmas_mode';
const CHRISTMAS_EVENT_NAME = 'insanus:christmas-toggle';
export const PLAYER_VISIBILITY_EVENT = 'insanus:player-visibility';

export const isChristmasSeason = (): boolean => {
  return new Date().getMonth() === 11;
};

const readStoredChristmasPreference = (): boolean => {
  try {
    const stored = window.localStorage.getItem(CHRISTMAS_STORAGE_KEY);
    if (stored === 'true') return true;
    if (stored === 'false') return false;
  } catch {
    // Ignore storage access errors in restricted iframe contexts
  }
  return isChristmasSeason();
};

export const useChristmasTheme = () => {
  const [enabled, setEnabled] = useState<boolean>(() => readStoredChristmasPreference());
  const isDecember = isChristmasSeason();

  useEffect(() => {
    const handleSync = (event: Event) => {
      const customEvent = event as CustomEvent<boolean>;
      if (typeof customEvent.detail === 'boolean') {
        setEnabled(customEvent.detail);
      } else {
        setEnabled(readStoredChristmasPreference());
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === CHRISTMAS_STORAGE_KEY) {
        setEnabled(readStoredChristmasPreference());
      }
    };

    window.addEventListener(CHRISTMAS_EVENT_NAME, handleSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(CHRISTMAS_EVENT_NAME, handleSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const toggle = useCallback(() => {
    const next = !enabled;
    try {
      window.localStorage.setItem(CHRISTMAS_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage write errors
    }
    setEnabled(next);
    window.dispatchEvent(new CustomEvent<boolean>(CHRISTMAS_EVENT_NAME, { detail: next }));
  }, [enabled]);

  return { enabled, toggle, isDecember };
};

interface SnowflakeSpec {
  left: string;
  size: number;
  opacity: number;
  duration: string;
  delay: string;
  drift: string;
  blur?: boolean;
}

const SNOWFLAKES: SnowflakeSpec[] = [
  { left: '3%', size: 2.5, opacity: 0.34, duration: '9.5s', delay: '-1.2s', drift: '10px' },
  { left: '8%', size: 3.5, opacity: 0.48, duration: '12s', delay: '-6.4s', drift: '-12px' },
  { left: '13%', size: 2, opacity: 0.28, duration: '8.5s', delay: '-3.1s', drift: '8px' },
  { left: '18%', size: 4, opacity: 0.42, duration: '13.5s', delay: '-9.0s', drift: '14px', blur: true },
  { left: '22%', size: 2.5, opacity: 0.32, duration: '10.2s', delay: '-2.5s', drift: '-9px' },
  { left: '27%', size: 3, opacity: 0.52, duration: '11.4s', delay: '-7.8s', drift: '11px' },
  { left: '32%', size: 2, opacity: 0.26, duration: '9s', delay: '-4.3s', drift: '-7px' },
  { left: '37%', size: 3.5, opacity: 0.45, duration: '12.8s', delay: '-10.1s', drift: '13px' },
  { left: '42%', size: 2.5, opacity: 0.35, duration: '9.8s', delay: '-0.8s', drift: '-10px' },
  { left: '47%', size: 4, opacity: 0.4, duration: '14s', delay: '-5.6s', drift: '12px', blur: true },
  { left: '52%', size: 2, opacity: 0.3, duration: '8.8s', delay: '-3.9s', drift: '-8px' },
  { left: '57%', size: 3, opacity: 0.5, duration: '11.2s', delay: '-8.2s', drift: '10px' },
  { left: '62%', size: 2.5, opacity: 0.28, duration: '10.5s', delay: '-1.7s', drift: '-11px' },
  { left: '67%', size: 3.5, opacity: 0.46, duration: '12.6s', delay: '-6.9s', drift: '14px' },
  { left: '72%', size: 2, opacity: 0.25, duration: '9.2s', delay: '-4.8s', drift: '-6px' },
  { left: '77%', size: 4, opacity: 0.44, duration: '13.2s', delay: '-9.4s', drift: '12px', blur: true },
  { left: '82%', size: 2.5, opacity: 0.36, duration: '10s', delay: '-2.1s', drift: '-9px' },
  { left: '87%', size: 3, opacity: 0.54, duration: '11.8s', delay: '-7.2s', drift: '11px' },
  { left: '92%', size: 2, opacity: 0.3, duration: '8.9s', delay: '-5.0s', drift: '-8px' },
  { left: '96%', size: 3.5, opacity: 0.42, duration: '12.4s', delay: '-10.5s', drift: '10px' },
  { left: '15%', size: 3, opacity: 0.38, duration: '11s', delay: '-5.2s', drift: '-10px' },
  { left: '49%', size: 2.5, opacity: 0.36, duration: '10.6s', delay: '-7.5s', drift: '9px' },
  { left: '74%', size: 3, opacity: 0.4, duration: '11.6s', delay: '-2.9s', drift: '-12px' },
  { left: '89%', size: 2.5, opacity: 0.32, duration: '9.6s', delay: '-8.6s', drift: '8px' },
];

const isMediaFullscreen = (): boolean => {
  const fsEl = document.fullscreenElement;
  if (!fsEl) return false;
  return fsEl !== document.documentElement && fsEl !== document.body;
};

export const ChristmasSnowOverlay: React.FC = () => {
  const { enabled } = useChristmasTheme();
  const [isElementFullscreen, setIsElementFullscreen] = useState<boolean>(() => isMediaFullscreen());
  const [isVideoPlayerOpen, setIsVideoPlayerOpen] = useState<boolean>(false);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsElementFullscreen(isMediaFullscreen());
    };

    const handlePlayerVisibility = (event: Event) => {
      const customEvent = event as CustomEvent<boolean>;
      setIsVideoPlayerOpen(Boolean(customEvent.detail));
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    window.addEventListener(PLAYER_VISIBILITY_EVENT, handlePlayerVisibility);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      window.removeEventListener(PLAYER_VISIBILITY_EVENT, handlePlayerVisibility);
    };
  }, []);

  if (!enabled || isElementFullscreen) return null;

  return (
    <div
      aria-hidden="true"
      className={`fixed top-0 left-0 right-0 pointer-events-none overflow-hidden z-[51] z-snow-stage transition-[height] duration-300 ${
        isVideoPlayerOpen ? 'h-16' : 'h-[214px]'
      }`}
    >
      {SNOWFLAKES.map((flake, index) => (
        <span
          key={index}
          className={`z-snowflake ${flake.blur ? 'blur-[0.6px]' : ''}`}
          style={
            {
              left: flake.left,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              animationDuration: flake.duration,
              animationDelay: flake.delay,
              '--z-snow-drift': flake.drift,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

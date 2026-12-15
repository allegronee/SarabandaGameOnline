import { useCallback, useEffect, useState } from 'react';

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

function getNativeFullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Manages browser native Fullscreen API with graceful fallback to an in-page
 * theater fullscreen state (e.g. on iOS Safari where requestFullscreen is unavailable).
 */
export function useFullscreen() {
  const [isNativeFullscreen, setIsNativeFullscreen] = useState<boolean>(() => Boolean(getNativeFullscreenElement()));
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);

  const isFullscreen = isNativeFullscreen || fallbackFullscreen;

  useEffect(() => {
    const syncNative = () => {
      const active = Boolean(getNativeFullscreenElement());
      setIsNativeFullscreen(active);
      if (!active) {
        setFallbackFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', syncNative);
    document.addEventListener('webkitfullscreenchange', syncNative);
    return () => {
      document.removeEventListener('fullscreenchange', syncNative);
      document.removeEventListener('webkitfullscreenchange', syncNative);
    };
  }, []);

  // Allow Esc key to exit fallback theater fullscreen as well
  useEffect(() => {
    if (!fallbackFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFallbackFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fallbackFullscreen]);

  const enterFullscreen = useCallback(async () => {
    const el = document.documentElement as FullscreenElement;
    try {
      if (typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
        return;
      }
      if (typeof el.webkitRequestFullscreen === 'function') {
        await el.webkitRequestFullscreen();
        return;
      }
    } catch {
      // Fall through to theater fullscreen if browser rejects native fullscreen
    }
    setFallbackFullscreen(true);
  }, []);

  const exitFullscreen = useCallback(async () => {
    setFallbackFullscreen(false);
    const doc = document as FullscreenDocument;
    if (getNativeFullscreenElement()) {
      try {
        if (typeof doc.exitFullscreen === 'function') {
          await doc.exitFullscreen();
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          await doc.webkitExitFullscreen();
        }
      } catch {
        // ignore
      }
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      void exitFullscreen();
    } else {
      void enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  return {
    isFullscreen,
    isNativeFullscreen,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
  };
}


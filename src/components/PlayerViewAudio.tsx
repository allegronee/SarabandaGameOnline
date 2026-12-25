import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Music2, Volume2, VolumeX } from 'lucide-react';
import type { PlaybackSyncState } from '../types/game';
import { loadYouTubeIframeAPI, type YTPlayer } from '../audio/youtube';

interface PlayerViewAudioProps {
  playbackSync: PlaybackSyncState | null | undefined;
}

const STORAGE_KEY = 'sarabanda_view_audio_enabled';

const NORMALIZED_YT_VOLUME = 82; // Matches Host's normalized -14 LUFS headroom baseline

function loadAudioPref(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function PlayerViewAudio({ playbackSync }: PlayerViewAudioProps) {
  const [audioEnabled, setAudioEnabled] = useState<boolean>(loadAudioPref);
  const [ytReady, setYtReady] = useState(false);
  const [ytState, setYtState] = useState<'idle' | 'buffering' | 'playing' | 'paused'>('idle');
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [hasUserUnlocked, setHasUserUnlocked] = useState(false);
  const [ytError, setYtError] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const loadedKeyRef = useRef<string>('');
  const loadedVideoIdRef = useRef<string>('');
  const syncRef = useRef<PlaybackSyncState | null | undefined>(playbackSync);
  const syncReceivedAtRef = useRef<number>(Date.now());
  const audioEnabledRef = useRef(audioEnabled);
  audioEnabledRef.current = audioEnabled;
  const blockWatchdogRef = useRef<number | null>(null);
  const ytStateRef = useRef(ytState);
  ytStateRef.current = ytState;

  // Record exact local receipt time whenever sync snapshot meaningfully changes (clock-skew proof!)
  const prevSyncSigRef = useRef<string>('');
  const currentSyncSig = playbackSync
    ? `${playbackSync.trackId}:${playbackSync.seq}:${playbackSync.isPlaying}:${playbackSync.positionSec}`
    : 'none';
  if (currentSyncSig !== prevSyncSigRef.current) {
    prevSyncSigRef.current = currentSyncSig;
    syncReceivedAtRef.current = Date.now();
  }
  syncRef.current = playbackSync;

  const getTargetSec = useCallback((sync: PlaybackSyncState): number => {
    if (!sync.isPlaying) return Math.max(0, sync.positionSec);
    const elapsed = Math.max(0, (Date.now() - syncReceivedAtRef.current) / 1000);
    return Math.max(0, sync.positionSec + elapsed);
  }, []);

  const clearBlockWatchdog = useCallback(() => {
    if (blockWatchdogRef.current !== null) {
      window.clearTimeout(blockWatchdogRef.current);
      blockWatchdogRef.current = null;
    }
  }, []);

  const scheduleBlockWatchdog = useCallback(() => {
    clearBlockWatchdog();
    blockWatchdogRef.current = window.setTimeout(() => {
      const s = syncRef.current;
      if (
        audioEnabledRef.current &&
        s?.isPlaying &&
        s.source === 'youtube' &&
        ytStateRef.current !== 'playing' &&
        ytStateRef.current !== 'buffering'
      ) {
        setAutoplayBlocked(true);
      }
    }, 1500);
  }, [clearBlockWatchdog]);

  // Mount hidden anti-spoiler YouTube player (offscreen 240x135 so iOS/Android never blocks it!)
  useEffect(() => {
    let cancelled = false;
    const container = containerRef.current;
    if (!container) return;

    loadYouTubeIframeAPI()
      .then((YT) => {
        if (cancelled || !containerRef.current) return;
        containerRef.current.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.style.width = '100%';
        mountEl.style.height = '100%';
        containerRef.current.appendChild(mountEl);

        const player = new YT.Player(mountEl, {
          width: '240',
          height: '135',
          playerVars: {
            autoplay: 0,
            controls: 0,
            disablekb: 1,
            fs: 0,
            iv_load_policy: 3,
            modestbranding: 1,
            playsinline: 1,
            rel: 0,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              e.target.setVolume(NORMALIZED_YT_VOLUME);
              setYtReady(true);
            },
            onStateChange: (e) => {
              if (cancelled) return;
              const S = YT.PlayerState;
              if (e.data === S.PLAYING) {
                setYtState('playing');
                setYtError(null);
                setAutoplayBlocked(false);
                setHasUserUnlocked(true);
                clearBlockWatchdog();
              } else if (e.data === S.BUFFERING) {
                setYtState('buffering');
                setYtError(null);
              } else if (e.data === S.PAUSED || e.data === S.ENDED || e.data === S.CUED) {
                setYtState('paused');
              }
            },
            onError: () => {
              if (cancelled) return;
              setYtState('paused');
              setYtError('Brano non riproducibile su questo dispositivo');
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => {
        if (!cancelled) setYtError('Player audio non disponibile');
      });

    return () => {
      cancelled = true;
      clearBlockWatchdog();
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
      loadedKeyRef.current = '';
      setYtReady(false);
    };
  }, [clearBlockWatchdog]);

  // Synchronize hidden YouTube player with Host's playbackSync
  useEffect(() => {
    const player = playerRef.current;
    if (!ytReady || !player) return;

    if (!audioEnabled || !playbackSync || playbackSync.source !== 'youtube' || !playbackSync.youtubeId) {
      clearBlockWatchdog();
      setAutoplayBlocked(false);
      try {
        player.pauseVideo();
      } catch {
        // ignore
      }
      return;
    }

    const key = `${playbackSync.trackId}:${playbackSync.seq}`;
    const targetSec = getTargetSec(playbackSync);
    const seqChanged = loadedKeyRef.current !== key;
    const sameVideoLoaded = loadedVideoIdRef.current === playbackSync.youtubeId;

    if (seqChanged) {
      loadedKeyRef.current = key;
      loadedVideoIdRef.current = playbackSync.youtubeId;
      setYtError(null);
      try {
        player.unMute();
        player.setVolume(NORMALIZED_YT_VOLUME);
        if (sameVideoLoaded && playbackSync.isPlaying) {
          // Instant seek on already-loaded video when Director scrubs timeline
          player.seekTo(targetSec, true);
          player.playVideo();
          scheduleBlockWatchdog();
        } else if (playbackSync.isPlaying) {
          player.loadVideoById({
            videoId: playbackSync.youtubeId,
            startSeconds: Math.floor(targetSec),
          });
          scheduleBlockWatchdog();
        } else {
          // Pre-cue silently so starting on Host Play is near-instant!
          player.cueVideoById({
            videoId: playbackSync.youtubeId,
            startSeconds: Math.floor(targetSec),
          });
        }
      } catch {
        // ignore
      }
      return;
    }

    if (playbackSync.isPlaying) {
      try {
        player.unMute();
        player.setVolume(NORMALIZED_YT_VOLUME);
        const cur = player.getCurrentTime();
        if (Number.isFinite(cur) && Math.abs(cur - targetSec) > 2.2) {
          player.seekTo(targetSec, true);
        }
        player.playVideo();
        scheduleBlockWatchdog();
      } catch {
        // ignore
      }
    } else {
      clearBlockWatchdog();
      setAutoplayBlocked(false);
      try {
        player.pauseVideo();
      } catch {
        // ignore
      }
    }
  }, [
    ytReady,
    audioEnabled,
    playbackSync?.trackId,
    playbackSync?.seq,
    playbackSync?.isPlaying,
    playbackSync?.source,
    playbackSync?.youtubeId,
    playbackSync?.positionSec,
    getTargetSec,
    clearBlockWatchdog,
    scheduleBlockWatchdog,
  ]);

  // Direct user-gesture unlock & play (required once on iOS Safari & Android Chrome)
  const handleEnableOrUnlock = () => {
    setAudioEnabled(true);
    setAutoplayBlocked(false);
    setHasUserUnlocked(true);
    setYtError(null);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // ignore
    }

    const player = playerRef.current;
    const sync = syncRef.current;
    if (!ytReady || !player || !sync || sync.source !== 'youtube' || !sync.youtubeId) return;

    try {
      player.unMute();
      player.setVolume(NORMALIZED_YT_VOLUME);
      const targetSec = getTargetSec(sync);
      const key = `${sync.trackId}:${sync.seq}`;
      if (loadedKeyRef.current !== key) {
        loadedKeyRef.current = key;
        if (sync.isPlaying) {
          player.loadVideoById({ videoId: sync.youtubeId, startSeconds: Math.floor(targetSec) });
        } else {
          player.cueVideoById({ videoId: sync.youtubeId, startSeconds: Math.floor(targetSec) });
        }
      } else if (sync.isPlaying) {
        player.seekTo(targetSec, true);
        player.playVideo();
      }
    } catch {
      // ignore
    }
  };

  const handleToggleMute = () => {
    if (!audioEnabled) {
      handleEnableOrUnlock();
      return;
    }
    setAudioEnabled(false);
    setAutoplayBlocked(false);
    clearBlockWatchdog();
    try {
      localStorage.setItem(STORAGE_KEY, '0');
    } catch {
      // ignore
    }
    try {
      playerRef.current?.pauseVideo();
    } catch {
      // ignore
    }
  };

  const isLocalTrack = playbackSync?.source === 'local';
  const showUnlockPrompt =
    audioEnabled &&
    !isLocalTrack &&
    (autoplayBlocked || (!hasUserUnlocked && Boolean(playbackSync?.isPlaying) && ytState !== 'playing'));

  return (
    <>
      {/* Hidden offscreen YouTube audio player (ZERO spoilers — never visible!) */}
      <div
        ref={containerRef}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 w-[240px] h-[135px] opacity-0 pointer-events-none select-none overflow-hidden"
      />

      {/* Compact Audio Control Pill + One-Tap Mobile Unlock Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-black/30 px-3 py-2">
        <div className="flex items-center gap-2 min-w-0 text-xs">
          {isLocalTrack ? (
            <>
              <Music2 className="w-4 h-4 text-amber-300 shrink-0" />
              <span className="text-amber-200 font-semibold truncate">
                Audio DSP / locale: riprodotto dallo schermo principale
              </span>
            </>
          ) : !audioEnabled ? (
            <>
              <VolumeX className="w-4 h-4 text-white/45 shrink-0" />
              <span className="text-white/60 font-semibold">Audio dispositivo disattivato</span>
            </>
          ) : ytError ? (
            <>
              <VolumeX className="w-4 h-4 text-rose-300 shrink-0" />
              <span className="text-rose-200 font-semibold truncate">{ytError}</span>
            </>
          ) : ytState === 'playing' && playbackSync?.isPlaying ? (
            <>
              <Volume2 className="w-4 h-4 text-emerald-400 shrink-0 animate-pulse" />
              <span className="text-emerald-200 font-bold">Audio sincronizzato attivo</span>
            </>
          ) : ytState === 'buffering' && playbackSync?.isPlaying ? (
            <>
              <Loader2 className="w-4 h-4 text-cyan-300 shrink-0 animate-spin" />
              <span className="text-cyan-200 font-semibold">Caricamento audio...</span>
            </>
          ) : (
            <>
              <Volume2 className="w-4 h-4 text-cyan-300 shrink-0" />
              <span className="text-white/75 font-semibold">Audio View pronto</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showUnlockPrompt && (
            <button
              type="button"
              onClick={handleEnableOrUnlock}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-fuchsia-500 text-slate-950 px-3 py-1.5 text-xs font-extrabold shadow-lg animate-pulse cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" /> Tocca per ascoltare
            </button>
          )}
          {!isLocalTrack && (
            <button
              type="button"
              onClick={handleToggleMute}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                audioEnabled
                  ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  : 'border-white/15 bg-white/8 text-white/65 hover:text-white'
              }`}
              title={audioEnabled ? 'Silenzia audio su questo dispositivo' : 'Attiva audio della canzone su questo dispositivo'}
            >
              {audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              {audioEnabled ? 'Audio ON' : 'Muto'}
            </button>
          )}
        </div>
      </div>
    </>
  );
}

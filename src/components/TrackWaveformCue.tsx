import { useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Check, FastForward, Loader2, Minus, Play, Plus, Rewind, Square } from 'lucide-react';
import type { PlaybackSyncState, TrackSource } from '../types/game';
import { analyzeLocalAudioTrack } from '../audio/autoCue';
import { describeYouTubeError, loadYouTubeIframeAPI, type YTPlayer } from '../audio/youtube';

export interface WaveformCueTrack {
  id: string;
  title: string;
  source: TrackSource;
  startTime: number;
  youtubeId?: string;
  localUrl?: string;
  durationSec?: number;
}

interface TrackWaveformCueProps {
  track: WaveformCueTrack;
  onChangeStartTime: (seconds: number) => void;
  compact?: boolean;
  /** When provided (Regia Live), scrubbing immediately seeks the live TV/Host audio track */
  liveSync?: PlaybackSyncState | null;
  onSeekLive?: (seconds: number) => void;
}

const BAR_COUNT = 84;

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Deterministic musical spectrum envelope for YouTube tracks (real PCM isn't exposed cross-origin) */
function buildSyntheticSpectrum(seedStr: string): number[] {
  let seed = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    seed ^= seedStr.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const nextRand = () => {
    seed = Math.imul(seed ^ (seed >>> 15), 2246822507);
    seed ^= seed >>> 13;
    return ((seed >>> 0) % 1000) / 1000;
  };

  const bars: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const pos = i / BAR_COUNT;
    let envelope = 0.55;
    if (pos < 0.08) envelope = 0.22 + pos * 4;
    else if (pos < 0.24) envelope = 0.48 + Math.sin(pos * 28) * 0.1;
    else if (pos < 0.42) envelope = 0.85 + Math.sin(pos * 40) * 0.1;
    else if (pos < 0.58) envelope = 0.58 + Math.sin(pos * 30) * 0.12;
    else if (pos < 0.86) envelope = 0.9 + Math.sin(pos * 42) * 0.08;
    else envelope = Math.max(0.15, (1 - pos) * 5.2);

    const jitter = (nextRand() - 0.5) * 0.28;
    bars.push(Math.min(1, Math.max(0.1, Number((envelope + jitter).toFixed(3)))));
  }
  return bars;
}

export function TrackWaveformCue({
  track,
  onChangeStartTime,
  compact = false,
  liveSync = null,
  onSeekLive,
}: TrackWaveformCueProps) {
  const isLiveMode = Boolean(onSeekLive);
  const [peaks, setPeaks] = useState<number[]>(() => buildSyntheticSpectrum(track.youtubeId || track.id));
  const [isRealSpectrum, setIsRealSpectrum] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [durationSec, setDurationSec] = useState<number>(() => {
    if (liveSync?.durationSec && liveSync.durationSec > 10) return liveSync.durationSec;
    return track.durationSec && track.durationSec > 10 ? track.durationSec : 210;
  });
  // Optimistic local start time so dragging stays 60fps even over remote WebRTC
  const [displayStartTime, setDisplayStartTime] = useState<number>(() => Math.max(0, Math.round(track.startTime || 0)));
  // Optimistic live playhead position (in live timeline mode)
  const [livePosSec, setLivePosSec] = useState<number>(() =>
    liveSync ? Math.max(0, liveSync.positionSec) : Math.max(0, track.startTime || 0)
  );
  const livePosRef = useRef(livePosSec);
  livePosRef.current = livePosSec;
  const liveAnchorPosRef = useRef<number>(liveSync?.positionSec ?? track.startTime ?? 0);
  const liveAnchorAtRef = useRef<number>(Date.now());
  const lastLiveEmitAtRef = useRef(0);

  // Preview playback state
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastEmitAtRef = useRef(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const startTimeRef = useRef(displayStartTime);
  startTimeRef.current = displayStartTime;

  const canPlayPreview =
    (track.source === 'local' && Boolean(track.localUrl)) ||
    (track.source === 'youtube' && Boolean(track.youtubeId));

  // Sync external startTime prop whenever user isn't actively dragging
  useEffect(() => {
    if (!draggingRef.current) {
      const next = Math.max(0, Math.round(track.startTime || 0));
      setDisplayStartTime(next);
      startTimeRef.current = next;
    }
  }, [track.startTime, track.id]);

  // Sync live playback anchor & duration from Host playbackSync
  useEffect(() => {
    if (!isLiveMode) return;
    if (liveSync?.durationSec && liveSync.durationSec > 10) {
      setDurationSec(Math.round(liveSync.durationSec));
    }
    if (!draggingRef.current) {
      const base = liveSync ? Math.max(0, liveSync.positionSec) : Math.max(0, track.startTime || 0);
      liveAnchorPosRef.current = base;
      liveAnchorAtRef.current = Date.now();
      setLivePosSec(base);
      livePosRef.current = base;
    }
  }, [isLiveMode, liveSync?.trackId, liveSync?.seq, liveSync?.positionSec, liveSync?.isPlaying, liveSync?.durationSec, track.id, track.startTime]);

  // Smoothly advance live playhead on Regia while Host audio is playing
  useEffect(() => {
    if (!isLiveMode || !liveSync?.isPlaying) return;
    const timer = window.setInterval(() => {
      if (draggingRef.current) return;
      const elapsed = Math.max(0, (Date.now() - liveAnchorAtRef.current) / 1000);
      const next = Math.min(Math.max(10, durationSec), liveAnchorPosRef.current + elapsed);
      setLivePosSec(next);
      livePosRef.current = next;
    }, 150);
    return () => window.clearInterval(timer);
  }, [isLiveMode, liveSync?.isPlaying, durationSec]);

  // Stop & destroy any active preview cleanly
  const stopPreview = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = '';
      } catch {
        // ignore
      }
      audioRef.current = null;
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.stopVideo();
        ytPlayerRef.current.destroy();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    }
    if (ytHostRef.current) {
      ytHostRef.current.remove();
      ytHostRef.current = null;
    }
    setIsPreviewing(false);
    setIsLoadingPreview(false);
    setPlayheadSec(null);
  };

  // Load real Web Audio spectrum for local tracks, or deterministic spectrum for YouTube
  useEffect(() => {
    stopPreview();
    setPreviewError(null);
    setDurationSec(track.durationSec && track.durationSec > 10 ? track.durationSec : 210);

    if (track.source === 'local' && track.localUrl) {
      let cancelled = false;
      setAnalyzing(true);
      analyzeLocalAudioTrack(track.localUrl).then((res) => {
        if (cancelled) return;
        setAnalyzing(false);
        if (res && res.peaks.length > 0) {
          const nextBars: number[] = [];
          for (let i = 0; i < BAR_COUNT; i++) {
            const idx = Math.min(res.peaks.length - 1, Math.floor((i / BAR_COUNT) * res.peaks.length));
            nextBars.push(res.peaks[idx]);
          }
          setPeaks(nextBars);
          setIsRealSpectrum(true);
          if (res.durationSec > 0) setDurationSec(res.durationSec);
        } else {
          setPeaks(buildSyntheticSpectrum(track.id));
          setIsRealSpectrum(false);
        }
      });
      return () => {
        cancelled = true;
      };
    }

    setPeaks(buildSyntheticSpectrum(track.youtubeId || track.id));
    setIsRealSpectrum(false);
    setAnalyzing(false);
  }, [track.id, track.source, track.localUrl, track.youtubeId, track.durationSec]);

  // Cleanup preview on unmount
  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, []);

  const safeDuration = Math.max(10, durationSec);
  const maxSelectableSec = Math.max(1, safeDuration - 2);

  const seekLivePreview = (sec: number) => {
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = sec;
        setPlayheadSec(sec);
      } catch {
        // ignore
      }
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(sec, true);
        setPlayheadSec(sec);
      } catch {
        // ignore
      }
    }
  };

  const commitStartTime = (sec: number, immediate: boolean) => {
    const clamped = Math.max(0, Math.min(maxSelectableSec, Math.round(sec)));
    setDisplayStartTime(clamped);
    startTimeRef.current = clamped;
    seekLivePreview(clamped);

    const now = Date.now();
    if (immediate || now - lastEmitAtRef.current >= 70) {
      lastEmitAtRef.current = now;
      onChangeStartTime(clamped);
    }
  };

  const commitLiveSeek = (sec: number, immediate: boolean) => {
    const clamped = Math.max(0, Math.min(maxSelectableSec, Math.round(sec)));
    setLivePosSec(clamped);
    livePosRef.current = clamped;
    liveAnchorPosRef.current = clamped;
    liveAnchorAtRef.current = Date.now();

    const now = Date.now();
    if (immediate || now - lastLiveEmitAtRef.current >= 110) {
      lastLiveEmitAtRef.current = now;
      onSeekLive?.(clamped);
    }
  };

  const commitScrub = (sec: number, immediate: boolean) => {
    if (isLiveMode) {
      commitLiveSeek(sec, immediate);
    } else {
      commitStartTime(sec, immediate);
    }
  };

  const startPreview = async () => {
    if (!canPlayPreview) return;
    stopPreview();
    setPreviewError(null);
    const startSec = Math.max(0, Math.min(maxSelectableSec, startTimeRef.current || 0));

    if (track.source === 'local' && track.localUrl) {
      const audio = new Audio(track.localUrl);
      audioRef.current = audio;
      audio.volume = 0.85;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDurationSec(Math.round(audio.duration));
        }
      };
      audio.currentTime = startSec;
      audio.onended = () => stopPreview();
      setIsPreviewing(true);
      setPlayheadSec(startSec);
      audio.play().catch(() => {
        setPreviewError('Impossibile avviare anteprima audio.');
        stopPreview();
      });
      pollTimerRef.current = window.setInterval(() => {
        if (audioRef.current) {
          setPlayheadSec(audioRef.current.currentTime);
        }
      }, 90);
      return;
    }

    if (track.source === 'youtube' && track.youtubeId) {
      setIsLoadingPreview(true);
      try {
        const YT = await loadYouTubeIframeAPI();
        const wrapper = document.createElement('div');
        wrapper.style.position = 'fixed';
        wrapper.style.left = '-9999px';
        wrapper.style.top = '-9999px';
        wrapper.style.width = '200px';
        wrapper.style.height = '120px';
        wrapper.style.opacity = '0.01';
        wrapper.style.pointerEvents = 'none';
        const inner = document.createElement('div');
        wrapper.appendChild(inner);
        document.body.appendChild(wrapper);
        ytHostRef.current = wrapper;

        const player = new YT.Player(inner, {
          width: 200,
          height: 120,
          videoId: track.youtubeId,
          playerVars: {
            autoplay: 1,
            controls: 0,
            start: Math.floor(startSec),
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (e) => {
              e.target.setVolume(85);
              e.target.unMute();
              e.target.seekTo(startTimeRef.current, true);
              e.target.playVideo();
              const d = e.target.getDuration?.();
              if (typeof d === 'number' && Number.isFinite(d) && d > 10) {
                setDurationSec(Math.round(d));
              }
              setIsLoadingPreview(false);
              setIsPreviewing(true);
              setPlayheadSec(startTimeRef.current);

              pollTimerRef.current = window.setInterval(() => {
                if (!ytPlayerRef.current) return;
                try {
                  const cur = ytPlayerRef.current.getCurrentTime();
                  if (Number.isFinite(cur)) setPlayheadSec(cur);
                  const dur = ytPlayerRef.current.getDuration?.();
                  if (typeof dur === 'number' && Number.isFinite(dur) && dur > 10) {
                    setDurationSec(Math.round(dur));
                  }
                } catch {
                  // ignore
                }
              }, 150);
            },
            onStateChange: (e) => {
              if (e.data === YT.PlayerState.ENDED) {
                stopPreview();
              }
            },
            onError: (e) => {
              setPreviewError(describeYouTubeError(e.data));
              stopPreview();
            },
          },
        });
        ytPlayerRef.current = player;
      } catch (err) {
        setPreviewError(err instanceof Error ? err.message : 'Errore anteprima YouTube');
        stopPreview();
      }
    }
  };

  const secFromClientX = (clientX: number): number | null => {
    const el = waveformRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    return Math.round(ratio * maxSelectableSec);
  };

  const startPct = Math.min(100, Math.max(0, (displayStartTime / safeDuration) * 100));
  const activePlayheadSec = isPreviewing && playheadSec !== null ? playheadSec : isLiveMode ? livePosSec : playheadSec;
  const playheadPct =
    activePlayheadSec !== null ? Math.min(100, Math.max(0, (activePlayheadSec / safeDuration) * 100)) : null;

  const tickMarks = useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((r) => ({
      ratio: r,
      label: formatSec(r * safeDuration),
    }));
  }, [safeDuration]);

  return (
    <div
      data-no-drag="true"
      draggable={false}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="rounded-xl border border-fuchsia-400/30 bg-black/45 p-3 space-y-2.5 select-none"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-bold text-fuchsia-200">
          <AudioLines className="w-3.5 h-3.5 text-fuchsia-400" />
          <span>{isLiveMode ? 'Timeline Audio Live' : 'Spettro Audio & Punto d’Inizio'}</span>
          {isLiveMode && liveSync?.isPlaying && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] uppercase font-extrabold text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" /> In onda
            </span>
          )}
          {!isLiveMode &&
            (analyzing ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                <Loader2 className="w-3 h-3 animate-spin" /> Analisi...
              </span>
            ) : isRealSpectrum ? (
              <span className="rounded bg-emerald-500/20 border border-emerald-400/35 px-1.5 py-0.5 text-[9px] uppercase text-emerald-300">
                Reale
              </span>
            ) : (
              <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] uppercase text-white/55">
                Timeline YT
              </span>
            ))}
        </div>

        <div className="font-mono text-xs font-extrabold tabular-nums">
          {isLiveMode ? (
            <>
              <span className="text-cyan-300">{formatSec(livePosSec)}</span>
              <span className="text-white/40"> / {formatSec(safeDuration)}</span>
              <span className="text-[10px] text-amber-300/80 ml-2">(inizio {formatSec(displayStartTime)})</span>
            </>
          ) : (
            <span className="text-amber-300">
              Inizio: {formatSec(displayStartTime)} <span className="text-white/40">/ {formatSec(safeDuration)}</span>
            </span>
          )}
        </div>
      </div>

      {/* Interactive Waveform / Spectrum Scrubber */}
      <div
        ref={waveformRef}
        draggable={false}
        onDragStart={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          draggingRef.current = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          const sec = secFromClientX(e.clientX);
          if (sec !== null) commitScrub(sec, true);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          e.preventDefault();
          e.stopPropagation();
          const sec = secFromClientX(e.clientX);
          if (sec !== null) commitScrub(sec, false);
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          const sec = secFromClientX(e.clientX);
          if (sec !== null) commitScrub(sec, true);
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          if (isLiveMode) {
            onSeekLive?.(Math.round(livePosRef.current));
          } else {
            onChangeStartTime(startTimeRef.current);
          }
        }}
        className={`relative w-full rounded-xl bg-[#07041a] border border-white/10 px-1.5 py-2 cursor-ew-resize touch-none overflow-hidden ${
          compact ? 'h-16' : 'h-20'
        }`}
        title={
          isLiveMode
            ? 'Tocca o trascina per portare avanti o indietro la traccia in tempo reale'
            : "Clicca o trascina sullo spettro per impostare il punto d'inizio"
        }
      >
        {/* Dimmed skipped-intro overlay region */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/45 border-r border-amber-400/80 z-10"
          style={{ width: `${startPct}%` }}
        />

        {/* Spectrum Bars */}
        <div className="pointer-events-none relative z-0 flex items-center justify-between gap-[1.5px] w-full h-full">
          {peaks.map((amp, idx) => {
            const barPct = ((idx + 0.5) / peaks.length) * 100;
            const isBeforeStart = !isLiveMode && barPct < startPct;
            const isPlayed = isLiveMode
              ? playheadPct !== null && barPct <= playheadPct
              : playheadPct !== null && barPct >= startPct && barPct <= playheadPct;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full ${
                  isBeforeStart
                    ? 'bg-white/20'
                    : isPlayed
                    ? 'bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.65)]'
                    : 'bg-gradient-to-t from-fuchsia-600 via-pink-400 to-amber-300 opacity-75'
                }`}
                style={{ height: `${Math.max(12, Math.round(amp * 100))}%` }}
              />
            );
          })}
        </div>

        {/* Amber Start Marker Handle */}
        <div
          className="pointer-events-none absolute top-0 bottom-0 z-20 flex flex-col items-center -translate-x-1/2"
          style={{ left: `${startPct}%` }}
        >
          {!isLiveMode && (
            <span className="rounded bg-amber-400 text-slate-950 px-1 py-0.5 text-[9px] font-mono font-black leading-none shadow">
              {formatSec(displayStartTime)}
            </span>
          )}
          <div className="w-0.5 flex-1 bg-amber-400/80 shadow-[0_0_6px_rgba(251,191,36,0.7)]" />
        </div>

        {/* Live / Preview Playhead */}
        {playheadPct !== null && (
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-30 flex flex-col items-center -translate-x-1/2"
            style={{ left: `${playheadPct}%` }}
          >
            {isLiveMode && (
              <span className="rounded bg-cyan-300 text-slate-950 px-1 py-0.5 text-[9px] font-mono font-black leading-none shadow">
                {formatSec(activePlayheadSec ?? 0)}
              </span>
            )}
            <div className="w-0.5 flex-1 bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,1)]" />
          </div>
        )}
      </div>

      {/* Precision Range Scrubber synced with waveform */}
      <input
        type="range"
        min={0}
        max={maxSelectableSec}
        value={Math.min(maxSelectableSec, Math.round(isLiveMode ? livePosSec : displayStartTime))}
        onChange={(e) => commitScrub(Number(e.target.value), true)}
        aria-label={isLiveMode ? 'Posizione live della traccia in secondi' : 'Punto di inizio del brano in secondi'}
        className={`w-full h-2 cursor-pointer ${isLiveMode ? 'accent-cyan-400' : 'accent-amber-400'}`}
      />

      {/* Time axis labels */}
      <div className="flex items-center justify-between text-[9px] font-mono text-white/40 px-0.5 -mt-1.5">
        {tickMarks.map((t) => (
          <span key={t.ratio}>{t.label}</span>
        ))}
      </div>

      {/* Live Jump Controls OR Cue Preview Controls */}
      {isLiveMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec - 10, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2.5 py-1.5 text-xs font-extrabold text-white cursor-pointer transition"
              title="Indietro di 10 secondi"
            >
              <Rewind className="w-3.5 h-3.5 text-cyan-300" /> -10s
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec - 5, true)}
              className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2 py-1.5 text-xs font-bold text-white/90 cursor-pointer transition"
              title="Indietro di 5 secondi"
            >
              -5s
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec + 5, true)}
              className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2 py-1.5 text-xs font-bold text-white/90 cursor-pointer transition"
              title="Avanti di 5 secondi"
            >
              +5s
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec + 10, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2.5 py-1.5 text-xs font-extrabold text-white cursor-pointer transition"
              title="Avanti di 10 secondi"
            >
              +10s <FastForward className="w-3.5 h-3.5 text-cyan-300" />
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(0, true)}
              className="rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1.5 text-[11px] font-bold text-white/65 hover:text-white cursor-pointer transition"
              title="Torna a 0:00"
            >
              0:00
            </button>
          </div>

          <button
            type="button"
            onClick={() => commitStartTime(Math.round(livePosSec), true)}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-200 cursor-pointer transition"
            title="Salva la posizione attuale come punto di partenza predefinito del brano"
          >
            <Check className="w-3 h-3" /> Salva inizio ({formatSec(livePosSec)})
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {canPlayPreview ? (
              <button
                type="button"
                disabled={isLoadingPreview}
                onClick={() => (isPreviewing ? stopPreview() : void startPreview())}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                  isPreviewing
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-cyan-100'
                }`}
              >
                {isLoadingPreview ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isPreviewing ? (
                  <Square className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {isLoadingPreview
                  ? 'Caricamento...'
                  : isPreviewing
                  ? `Stop (${formatSec(playheadSec ?? displayStartTime)})`
                  : `Preview da ${formatSec(displayStartTime)}`}
              </button>
            ) : (
              <span className="text-[10px] text-white/45">
                Preview audio su PC (file MP3 locale)
              </span>
            )}

            {isPreviewing && playheadSec !== null && (
              <button
                type="button"
                onClick={() => commitStartTime(Math.floor(playheadSec), true)}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-200 cursor-pointer transition"
                title="Salva il secondo attuale come punto di partenza"
              >
                <Check className="w-3 h-3" /> Imposta qui ({formatSec(playheadSec)})
              </button>
            )}
          </div>

          {/* Fine-tune -5s / +5s / 0s */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => commitStartTime(displayStartTime - 5, true)}
              className="inline-flex items-center gap-0.5 rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/80 cursor-pointer"
              title="Indietro di 5 secondi"
            >
              <Minus className="w-3 h-3" /> 5s
            </button>
            <button
              type="button"
              onClick={() => commitStartTime(displayStartTime + 5, true)}
              className="inline-flex items-center gap-0.5 rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/80 cursor-pointer"
              title="Avanti di 5 secondi"
            >
              <Plus className="w-3 h-3" /> 5s
            </button>
            {displayStartTime > 0 && (
              <button
                type="button"
                onClick={() => commitStartTime(0, true)}
                className="rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/60 hover:text-white cursor-pointer"
                title="Torna a 0:00"
              >
                0s
              </button>
            )}
          </div>
        </div>
      )}

      {previewError && (
        <div className="text-[11px] text-rose-300 font-semibold">{previewError}</div>
      )}
    </div>
  );
}

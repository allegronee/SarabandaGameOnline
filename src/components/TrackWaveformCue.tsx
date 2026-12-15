import { useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Check, Loader2, Minus, Play, Plus, Square } from 'lucide-react';
import type { TrackSource } from '../types/game';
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
    // Typical song energy curve: gentle intro -> verse -> chorus 1 -> verse 2 -> chorus 2 -> fade out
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

export function TrackWaveformCue({ track, onChangeStartTime, compact = false }: TrackWaveformCueProps) {
  const [peaks, setPeaks] = useState<number[]>(() => buildSyntheticSpectrum(track.youtubeId || track.id));
  const [isRealSpectrum, setIsRealSpectrum] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [durationSec, setDurationSec] = useState<number>(() =>
    track.durationSec && track.durationSec > 10 ? track.durationSec : 210
  );

  // Preview playback state
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [playheadSec, setPlayheadSec] = useState<number | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ytPlayerRef = useRef<YTPlayer | null>(null);
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const startTimeRef = useRef(track.startTime);
  startTimeRef.current = track.startTime;

  const canPlayPreview =
    (track.source === 'local' && Boolean(track.localUrl)) ||
    (track.source === 'youtube' && Boolean(track.youtubeId));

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
          // Resample to BAR_COUNT cleanly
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

  const seekLivePreview = (sec: number) => {
    if (!isPreviewing) return;
    setPlayheadSec(sec);
    if (audioRef.current) {
      try {
        audioRef.current.currentTime = sec;
      } catch {
        // ignore
      }
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.seekTo(sec, true);
      } catch {
        // ignore
      }
    }
  };

  const startPreview = async () => {
    if (!canPlayPreview) return;
    stopPreview();
    setPreviewError(null);
    const startSec = Math.max(0, Math.min(durationSec - 1, track.startTime || 0));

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

  const applyClientX = (clientX: number) => {
    const el = waveformRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const maxSec = Math.max(1, durationSec - 2);
    const chosenSec = Math.round(ratio * maxSec);
    onChangeStartTime(chosenSec);
    seekLivePreview(chosenSec);
  };

  const safeDuration = Math.max(10, durationSec);
  const startPct = Math.min(100, Math.max(0, (track.startTime / safeDuration) * 100));
  const playheadPct =
    playheadSec !== null ? Math.min(100, Math.max(0, (playheadSec / safeDuration) * 100)) : null;

  const nudgeStart = (delta: number) => {
    const next = Math.max(0, Math.min(safeDuration - 2, (track.startTime || 0) + delta));
    onChangeStartTime(next);
    seekLivePreview(next);
  };

  const tickMarks = useMemo(() => {
    return [0, 0.25, 0.5, 0.75, 1].map((r) => ({
      ratio: r,
      label: formatSec(r * safeDuration),
    }));
  }, [safeDuration]);

  return (
    <div className="rounded-xl border border-fuchsia-400/30 bg-black/45 p-3 space-y-2.5 select-none">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 font-bold text-fuchsia-200">
          <AudioLines className="w-3.5 h-3.5 text-fuchsia-400" />
          <span>Spettro Audio & Punto d’Inizio</span>
          {analyzing ? (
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
          )}
        </div>

        <div className="font-mono text-xs font-extrabold text-amber-300 tabular-nums">
          Inizio: {formatSec(track.startTime)} <span className="text-white/40">/ {formatSec(safeDuration)}</span>
        </div>
      </div>

      {/* Interactive Waveform / Spectrum Scrubber */}
      <div
        ref={waveformRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          applyClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          applyClientX(e.clientX);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
        }}
        className={`relative w-full rounded-xl bg-[#07041a] border border-white/10 px-1.5 py-2 cursor-ew-resize touch-none overflow-hidden ${
          compact ? 'h-16' : 'h-20'
        }`}
        title="Clicca o trascina sullo spettro per impostare il punto d'inizio"
      >
        {/* Dimmed skipped-intro overlay region */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/50 border-r-2 border-amber-400 z-10"
          style={{ width: `${startPct}%` }}
        />

        {/* Spectrum Bars */}
        <div className="relative z-0 flex items-center justify-between gap-[1.5px] w-full h-full">
          {peaks.map((amp, idx) => {
            const barPct = ((idx + 0.5) / peaks.length) * 100;
            const isBeforeStart = barPct < startPct;
            const isPlayed = playheadPct !== null && barPct >= startPct && barPct <= playheadPct;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors duration-75 ${
                  isBeforeStart
                    ? 'bg-white/20'
                    : isPlayed
                    ? 'bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.65)]'
                    : 'bg-gradient-to-t from-fuchsia-600 via-pink-400 to-amber-300'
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
          <span className="rounded bg-amber-400 text-slate-950 px-1 py-0.2 text-[9px] font-mono font-black leading-tight shadow">
            {formatSec(track.startTime)}
          </span>
          <div className="w-0.5 flex-1 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]" />
        </div>

        {/* Live Preview Playhead */}
        {playheadPct !== null && (
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-cyan-300 shadow-[0_0_10px_rgba(34,211,238,1)] z-30"
            style={{ left: `${playheadPct}%` }}
          />
        )}
      </div>

      {/* Time axis labels */}
      <div className="flex items-center justify-between text-[9px] font-mono text-white/40 px-0.5 -mt-1">
        {tickMarks.map((t) => (
          <span key={t.ratio}>{t.label}</span>
        ))}
      </div>

      {/* Preview & Fine-Tune Controls */}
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
                ? `Stop (${formatSec(playheadSec ?? track.startTime)})`
                : `Preview da ${formatSec(track.startTime)}`}
            </button>
          ) : (
            <span className="text-[10px] text-white/45">
              Preview audio su PC (file MP3 locale)
            </span>
          )}

          {isPreviewing && playheadSec !== null && (
            <button
              type="button"
              onClick={() => onChangeStartTime(Math.floor(playheadSec))}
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
            onClick={() => nudgeStart(-5)}
            className="inline-flex items-center gap-0.5 rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/80 cursor-pointer"
            title="Indietro di 5 secondi"
          >
            <Minus className="w-3 h-3" /> 5s
          </button>
          <button
            type="button"
            onClick={() => nudgeStart(5)}
            className="inline-flex items-center gap-0.5 rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/80 cursor-pointer"
            title="Avanti di 5 secondi"
          >
            <Plus className="w-3 h-3" /> 5s
          </button>
          {track.startTime > 0 && (
            <button
              type="button"
              onClick={() => {
                onChangeStartTime(0);
                seekLivePreview(0);
              }}
              className="rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/60 hover:text-white cursor-pointer"
              title="Torna a 0:00"
            >
              0s
            </button>
          )}
        </div>
      </div>

      {previewError && (
        <div className="text-[11px] text-rose-300 font-semibold">{previewError}</div>
      )}
    </div>
  );
}

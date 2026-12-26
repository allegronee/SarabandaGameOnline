import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  FastForward,
  Minus,
  Plus,
  Rewind,
  Video,
  VideoOff,
} from 'lucide-react';
import { YouTubeOfficialPlayer, type YouTubeOfficialPlayerHandle } from './YouTubeOfficialPlayer';

export interface WaveformCueTrack {
  id: string;
  title: string;
  startTime: number;
  youtubeId: string;
  videoDurationSec?: number;
}

interface TrackWaveformCueProps {
  track: WaveformCueTrack;
  onChangeStartTime: (seconds: number) => void;
  compact?: boolean;
  /** Live Regia timeline props — controls the single visible Regia YouTubeOfficialPlayer */
  livePositionSec?: number;
  liveDurationSec?: number;
  liveIsPlaying?: boolean;
  onSeekLive?: (seconds: number) => void;
  /** Optional callback when visible preview player reports embed error (101/150) */
  onEmbedError?: (code: number, message: string, blocked: boolean) => void;
}

const BAR_COUNT = 72;

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Deterministic visual timeline bars (pure UI graphic, zero audio extraction) */
function buildVisualTimelineBars(seedStr: string): number[] {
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
    bars.push(Math.min(1, Math.max(0.12, Number((envelope + jitter).toFixed(3)))));
  }
  return bars;
}

export function TrackWaveformCue({
  track,
  onChangeStartTime,
  compact = false,
  livePositionSec,
  liveDurationSec,
  liveIsPlaying = false,
  onSeekLive,
  onEmbedError,
}: TrackWaveformCueProps) {
  const isLiveMode = Boolean(onSeekLive);
  const bars = useMemo(() => buildVisualTimelineBars(track.youtubeId || track.id), [track.youtubeId, track.id]);

  const [durationSec, setDurationSec] = useState<number>(() => {
    if (liveDurationSec && liveDurationSec > 10) return Math.round(liveDurationSec);
    return track.videoDurationSec && track.videoDurationSec > 10 ? Math.round(track.videoDurationSec) : 210;
  });

  const [displayStartTime, setDisplayStartTime] = useState<number>(() => Math.max(0, Math.round(track.startTime || 0)));
  const [livePosSec, setLivePosSec] = useState<number>(() =>
    typeof livePositionSec === 'number' ? Math.max(0, livePositionSec) : Math.max(0, track.startTime || 0)
  );

  // Visible official YouTube preview player state (Playlist Editor only — strictly visible >= 200x200px!)
  const [showVisiblePreview, setShowVisiblePreview] = useState(false);
  const [previewPlayheadSec, setPreviewPlayheadSec] = useState<number | null>(null);
  const previewPlayerRef = useRef<YouTubeOfficialPlayerHandle | null>(null);

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastEmitAtRef = useRef(0);
  const startTimeRef = useRef(displayStartTime);
  startTimeRef.current = displayStartTime;
  const livePosRef = useRef(livePosSec);
  livePosRef.current = livePosSec;

  // Sync external startTime when not dragging
  useEffect(() => {
    if (!draggingRef.current) {
      const next = Math.max(0, Math.round(track.startTime || 0));
      setDisplayStartTime(next);
      startTimeRef.current = next;
    }
  }, [track.startTime, track.id]);

  // Reset visible preview on track switch
  useEffect(() => {
    setShowVisiblePreview(false);
    setPreviewPlayheadSec(null);
    setDurationSec(
      liveDurationSec && liveDurationSec > 10
        ? Math.round(liveDurationSec)
        : track.videoDurationSec && track.videoDurationSec > 10
        ? Math.round(track.videoDurationSec)
        : 210
    );
  }, [track.id, track.videoDurationSec, liveDurationSec]);

  // Sync live playhead & duration from Regia YouTubeOfficialPlayer
  useEffect(() => {
    if (!isLiveMode) return;
    if (liveDurationSec && liveDurationSec > 10) {
      setDurationSec(Math.round(liveDurationSec));
    }
    if (!draggingRef.current && typeof livePositionSec === 'number') {
      setLivePosSec(Math.max(0, livePositionSec));
      livePosRef.current = Math.max(0, livePositionSec);
    }
  }, [isLiveMode, livePositionSec, liveDurationSec]);

  const safeDuration = Math.max(10, durationSec);
  const maxSelectableSec = Math.max(1, safeDuration - 2);

  const commitStartTime = (sec: number, immediate: boolean) => {
    const clamped = Math.max(0, Math.min(maxSelectableSec, Math.round(sec)));
    setDisplayStartTime(clamped);
    startTimeRef.current = clamped;
    if (showVisiblePreview) {
      previewPlayerRef.current?.seekTo(clamped);
      setPreviewPlayheadSec(clamped);
    }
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
    const now = Date.now();
    if (immediate || now - lastEmitAtRef.current >= 90) {
      lastEmitAtRef.current = now;
      onSeekLive?.(clamped);
    }
  };

  const commitScrub = (sec: number, immediate: boolean) => {
    if (isLiveMode) commitLiveSeek(sec, immediate);
    else commitStartTime(sec, immediate);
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
  const activePlayheadSec = isLiveMode ? livePosSec : previewPlayheadSec;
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
          <span>{isLiveMode ? 'Timeline Player Regia' : 'Punto d’Inizio & Anteprima YouTube'}</span>
          {isLiveMode && liveIsPlaying && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-500/20 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] uppercase font-extrabold text-emerald-300">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" /> In onda
            </span>
          )}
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

      {/* Interactive Timeline Scrubber */}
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
          if (isLiveMode) onSeekLive?.(Math.round(livePosRef.current));
          else onChangeStartTime(startTimeRef.current);
        }}
        className={`relative w-full rounded-xl bg-[#07041a] border border-white/10 px-1.5 py-2 cursor-ew-resize touch-none overflow-hidden ${
          compact ? 'h-14' : 'h-16'
        }`}
        title={
          isLiveMode
            ? 'Tocca o trascina per portare avanti o indietro il player della Regia'
            : "Clicca o trascina per impostare il punto d'inizio"
        }
      >
        <div
          className="pointer-events-none absolute inset-y-0 left-0 bg-black/45 border-r border-amber-400/80 z-10"
          style={{ width: `${startPct}%` }}
        />

        <div className="pointer-events-none relative z-0 flex items-center justify-between gap-[1.5px] w-full h-full">
          {bars.map((amp, idx) => {
            const barPct = ((idx + 0.5) / bars.length) * 100;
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

        {/* Amber Start Marker */}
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

        {/* Playhead */}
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

      {/* Precision Range Scrubber */}
      <input
        type="range"
        min={0}
        max={maxSelectableSec}
        value={Math.min(maxSelectableSec, Math.round(isLiveMode ? livePosSec : displayStartTime))}
        onChange={(e) => commitScrub(Number(e.target.value), true)}
        aria-label={isLiveMode ? 'Posizione live della traccia in secondi' : 'Punto di inizio del brano in secondi'}
        className={`w-full h-2 cursor-pointer ${isLiveMode ? 'accent-cyan-400' : 'accent-amber-400'}`}
      />

      <div className="flex items-center justify-between text-[9px] font-mono text-white/40 px-0.5 -mt-1.5">
        {tickMarks.map((t) => (
          <span key={t.ratio}>{t.label}</span>
        ))}
      </div>

      {/* Live Seek Controls OR Official Visible Preview Player */}
      {isLiveMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec - 10, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2.5 py-1.5 text-xs font-extrabold text-white cursor-pointer transition"
            >
              <Rewind className="w-3.5 h-3.5 text-cyan-300" /> -10s
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec - 5, true)}
              className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2 py-1.5 text-xs font-bold text-white/90 cursor-pointer transition"
            >
              -5s
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec + 5, true)}
              className="inline-flex items-center gap-0.5 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2 py-1.5 text-xs font-bold text-white/90 cursor-pointer transition"
            >
              +5s
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(livePosSec + 10, true)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-cyan-500/25 border border-white/10 px-2.5 py-1.5 text-xs font-extrabold text-white cursor-pointer transition"
            >
              +10s <FastForward className="w-3.5 h-3.5 text-cyan-300" />
            </button>
            <button
              type="button"
              onClick={() => commitLiveSeek(0, true)}
              className="rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1.5 text-[11px] font-bold text-white/65 hover:text-white cursor-pointer transition"
            >
              0:00
            </button>
          </div>

          <button
            type="button"
            onClick={() => commitStartTime(Math.round(livePosSec), true)}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/45 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-200 cursor-pointer transition"
            title="Salva la posizione attuale come punto di partenza del brano"
          >
            <Check className="w-3 h-3" /> Salva inizio ({formatSec(livePosSec)})
          </button>
        </div>
      ) : (
        <div className="space-y-2.5 pt-0.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {track.youtubeId && (
                <button
                  type="button"
                  onClick={() => {
                    setShowVisiblePreview((v) => !v);
                    setPreviewPlayheadSec(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                    showVisiblePreview
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-cyan-100'
                  }`}
                >
                  {showVisiblePreview ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
                  {showVisiblePreview ? 'Chiudi Player Anteprima' : `Anteprima Video da ${formatSec(displayStartTime)}`}
                </button>
              )}

              {showVisiblePreview && previewPlayheadSec !== null && (
                <button
                  type="button"
                  onClick={() => commitStartTime(Math.floor(previewPlayheadSec), true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 border border-emerald-400/50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-200 cursor-pointer transition"
                >
                  <Check className="w-3 h-3" /> Imposta qui ({formatSec(previewPlayheadSec)})
                </button>
              )}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => commitStartTime(displayStartTime - 5, true)}
                className="inline-flex items-center gap-0.5 rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/80 cursor-pointer"
              >
                <Minus className="w-3 h-3" /> 5s
              </button>
              <button
                type="button"
                onClick={() => commitStartTime(displayStartTime + 5, true)}
                className="inline-flex items-center gap-0.5 rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/80 cursor-pointer"
              >
                <Plus className="w-3 h-3" /> 5s
              </button>
              {displayStartTime > 0 && (
                <button
                  type="button"
                  onClick={() => commitStartTime(0, true)}
                  className="rounded-lg bg-white/8 hover:bg-white/15 px-2 py-1 text-[11px] font-bold text-white/60 hover:text-white cursor-pointer"
                >
                  0s
                </button>
              )}
            </div>
          </div>

          {/* 100% Visible Uncovered Official YouTube Player for Editor Preview (min 200x200px, zero overlays!) */}
          {showVisiblePreview && track.youtubeId && (
            <div className="max-w-md">
              <YouTubeOfficialPlayer
                ref={previewPlayerRef}
                videoId={track.youtubeId}
                startSeconds={displayStartTime}
                playbackRate={1}
                autoPlay
                controls
                onStatusChange={(st) => {
                  setPreviewPlayheadSec(st.currentTime);
                  if (st.duration > 10) setDurationSec(Math.round(st.duration));
                }}
                onEmbedError={(code, msg, blocked) => {
                  onEmbedError?.(code, msg, blocked);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

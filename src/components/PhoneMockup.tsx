import type { ReactNode } from 'react';
import {
  AudioLines,
  BatteryFull,
  CheckCircle2,
  Eye,
  Flame,
  ListMusic,
  Mic,
  Play,
  Radio,
  Search,
  Shuffle,
  Signal,
  SkipForward,
  Sliders,
  Sparkles,
  Trophy,
  Tv,
  Users,
  Volume2,
  Wifi,
  XCircle,
  Zap,
} from 'lucide-react';

export type SongshotPhoneScreenId =
  | 'buzzer'
  | 'view'
  | 'director'
  | 'playlist'
  | 'quiz'
  | 'finale7x30';

export type DemoModePreset = 'classic' | 'progressive' | 'slow' | 'turbo' | 'roulette';

const EQ_BASE = [30, 62, 86, 54, 94, 48, 82, 98, 68, 56, 90, 74, 44, 70];
const PROGRESSIVE_STEPS = [1, 2, 4, 8, 15] as const;

interface PhoneMockupProps {
  children: ReactNode;
  tilt?: 'left' | 'right' | 'none';
  active?: boolean;
  label?: string;
  onClick?: () => void;
  className?: string;
}

/**
 * Uniform full-height realistic smartphone chassis (always 256×524px)
 * with physical side buttons, top earpiece notch, status bar, rounded display and gesture bar.
 */
export function PhoneMockup({
  children,
  tilt = 'none',
  active = false,
  label,
  onClick,
  className = '',
}: PhoneMockupProps) {
  const tiltClasses =
    tilt === 'left'
      ? '-rotate-[7deg] hover:-rotate-[2deg]'
      : tilt === 'right'
      ? 'rotate-[6deg] hover:rotate-[2deg]'
      : '';

  return (
    <div className={`inline-flex flex-col items-center select-none ${className}`}>
      {/* Fixed Uniform Chassis Box (256x524px everywhere!) */}
      <div
        onClick={onClick}
        className={`relative w-[256px] h-[524px] shrink-0 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${tiltClasses} ${
          onClick ? 'cursor-pointer' : ''
        }`}
      >
        {/* Ground 3D Shadow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-4 left-6 right-6 h-6 rounded-full bg-black/75 blur-xl"
        />

        {/* Left Physical Buttons (Mute + Volume Up/Down) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[3px] top-[86px] w-[3px] h-5 rounded-l-sm bg-zinc-600/90"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[3px] top-[120px] w-[3px] h-10 rounded-l-sm bg-zinc-600/90"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-[3px] top-[168px] w-[3px] h-10 rounded-l-sm bg-zinc-600/90"
        />

        {/* Right Physical Power Button */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-[3px] top-[134px] w-[3px] h-14 rounded-r-sm bg-zinc-600/90"
        />

        {/* Outer Metallic Chassis */}
        <div
          className={`relative w-full h-full rounded-[2.6rem] p-[9px] bg-gradient-to-b from-zinc-700 via-zinc-900 to-black shadow-[0_22px_50px_rgba(0,0,0,0.72)] ring-1 ${
            active ? 'ring-cyan-300/65' : 'ring-white/20'
          }`}
        >
          {/* Subtle outer metallic gloss highlight */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-[1px] rounded-[2.55rem] border border-white/15"
          />

          {/* Inner Display Glass */}
          <div className="relative w-full h-full rounded-[2.05rem] bg-[#07051a] overflow-hidden flex flex-col border border-black/80">
            {/* Top Notch + Status Bar */}
            <div className="relative shrink-0 h-7 px-4 pt-1 flex items-center justify-between text-[9px] font-bold text-white/80 bg-[#060416] z-10">
              <span className="tabular-nums tracking-tight">10:30</span>

              {/* Realistic Top Notch with speaker & camera */}
              <div className="absolute left-1/2 -translate-x-1/2 top-0 w-[94px] h-[20px] bg-black rounded-b-[14px] flex items-center justify-center gap-2 px-2">
                <span className="w-8 h-[3px] rounded-full bg-zinc-800" />
                <span className="w-2 h-2 rounded-full bg-indigo-950 ring-1 ring-white/15" />
              </div>

              <div className="flex items-center gap-1 text-white/80">
                <Signal className="w-2.5 h-2.5" />
                <Wifi className="w-2.5 h-2.5" />
                <BatteryFull className="w-3.5 h-3.5 text-emerald-400" />
              </div>
            </div>

            {/* Full Smartphone Screen Content */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-gradient-to-b from-[#0d072b] via-[#09051f] to-[#060416]">
              {children}
            </div>

            {/* Bottom Home Indicator Bar */}
            <div className="shrink-0 h-4 bg-[#060416] flex items-center justify-center">
              <div className="w-24 h-1 rounded-full bg-white/30" />
            </div>
          </div>
        </div>
      </div>

      {/* Optional Caption in normal document flow */}
      {label && (
        <div className="mt-4 text-center">
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/60 backdrop-blur px-3 py-1 text-[11px] font-extrabold text-white/85">
            {label}
          </span>
        </div>
      )}
    </div>
  );
}

interface SongshotPhoneScreenProps {
  screen: SongshotPhoneScreenId;
  demoPreset: DemoModePreset;
  demoBuzzMs: number | null;
  demoQuizPick: string | null;
  demoTimelinePct: number;
  demoProgressiveStep?: number;
  demo7x30Slot?: number;
  onBuzz: () => void;
  onQuizPick: (id: string) => void;
  onTimelineChange: (pct: number) => void;
  onAdvanceProgressiveStep?: () => void;
  onPass7x30?: () => void;
}

const QUIZ_OPTIONS = [
  { id: 'A', label: 'Bohemian Rhapsody', artist: 'Queen', color: 'bg-rose-600 border-rose-300/60 text-white' },
  { id: 'B', label: 'Blinding Lights', artist: 'The Weeknd', color: 'bg-blue-600 border-blue-300/60 text-white' },
  { id: 'C', label: 'Albachiara', artist: 'Vasco Rossi', color: 'bg-amber-500 border-amber-200/70 text-slate-950' },
  { id: 'D', label: 'Take On Me', artist: 'a-ha', color: 'bg-emerald-500 border-emerald-200/70 text-slate-950' },
] as const;

function SmoothEqBars({
  count,
  gradientClass,
  heightClass,
  tempoMultiplier = 1,
}: {
  count: number;
  gradientClass: string;
  heightClass: string;
  tempoMultiplier?: number;
}) {
  return (
    <div className={`${heightClass} flex items-end justify-center gap-1 px-1`}>
      {EQ_BASE.slice(0, count).map((baseH, idx) => (
        <div
          key={idx}
          className={`flex-1 rounded-full bg-gradient-to-t ${gradientClass} eq-bar-smooth`}
          style={{
            height: `${baseH}%`,
            animationDuration: `${((1.12 + (idx % 5) * 0.22) * tempoMultiplier).toFixed(2)}s`,
            animationDelay: `${-(idx * 0.14).toFixed(2)}s`,
          }}
        />
      ))}
    </div>
  );
}

function getDemoMeta(preset: DemoModePreset, progressiveStep: number) {
  switch (preset) {
    case 'progressive':
      return {
        badge: `📈 Step ${progressiveStep + 1}/5 • ${PROGRESSIVE_STEPS[progressiveStep]}s`,
        speedTag: '1x',
        clipTag: `${PROGRESSIVE_STEPS[progressiveStep]}s`,
        statusLine: `📈 Progressiva • Step ${PROGRESSIVE_STEPS[progressiveStep]}s`,
        eqGrad: 'from-cyan-500 via-fuchsia-400 to-amber-300',
        tempoMultiplier: 1,
      };
    case 'slow':
      return {
        badge: '🐢 0.5x Slow • ⏱️ 15s',
        speedTag: '0.5x',
        clipTag: '15s',
        statusLine: '🐢 Slow Motion 0.5x dalla Regia...',
        eqGrad: 'from-violet-500 to-cyan-300',
        tempoMultiplier: 1.85,
      };
    case 'turbo':
      return {
        badge: '🚀 1.5x Turbo • ⏱️ 15s',
        speedTag: '1.5x',
        clipTag: '15s',
        statusLine: '🚀 Turbo 1.5x in onda!',
        eqGrad: 'from-pink-500 to-amber-300',
        tempoMultiplier: 0.65,
      };
    case 'roulette':
      return {
        badge: '🎲 Roulette • 🚀 2x • ⚡ x3',
        speedTag: '2x',
        clipTag: '5s',
        statusLine: '🎲 Caos: 2x • Clip 5s • Punti x3!',
        eqGrad: 'from-fuchsia-500 via-cyan-400 to-amber-300',
        tempoMultiplier: 0.55,
      };
    default:
      return {
        badge: '🎵 Classica 1x • ⏱️ 15s',
        speedTag: '1x',
        clipTag: '15s',
        statusLine: '🔴 Buzzer aperti sul palco!',
        eqGrad: 'from-fuchsia-500 to-amber-300',
        tempoMultiplier: 1,
      };
  }
}

export function SongshotPhoneScreen({
  screen,
  demoPreset,
  demoBuzzMs,
  demoQuizPick,
  demoTimelinePct,
  demoProgressiveStep = 2,
  demo7x30Slot = 3,
  onBuzz,
  onQuizPick,
  onTimelineChange,
  onAdvanceProgressiveStep,
  onPass7x30,
}: SongshotPhoneScreenProps) {
  const safeProgStep = Math.max(0, Math.min(PROGRESSIVE_STEPS.length - 1, demoProgressiveStep));
  const meta = getDemoMeta(demoPreset, safeProgStep);

  if (screen === 'buzzer') {
    return (
      <div key="scr-buzzer" className="animate-screen-swap flex-1 min-h-0 flex flex-col justify-between p-3 text-center">
        {/* Player Top Header */}
        <div className="flex items-center justify-between gap-1 border-b border-white/10 pb-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-7 h-7 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/60 flex items-center justify-center text-sm shrink-0">
              🦊
            </span>
            <div className="text-left leading-tight min-w-0">
              <div className="text-[11px] font-extrabold text-white truncate">Marco</div>
              <div className="text-[8px] text-emerald-300 font-bold">● SONGSHOT K7M2</div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[8px] font-bold text-white/75">View</span>
            <span className="rounded-md bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-black text-amber-300 inline-flex items-center gap-0.5">
              <Trophy className="w-2.5 h-2.5" /> 650
            </span>
          </div>
        </div>

        {/* Status Message */}
        <div className="space-y-1 pt-1 shrink-0">
          <div className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 px-2 py-0.5 text-[8px] font-black uppercase text-fuchsia-200">
            Brano 4/12 • {meta.badge}
          </div>
          <div className="font-display text-base font-black text-emerald-300 leading-tight">
            {demoBuzzMs ? 'TOCCA A TE!' : 'ASCOLTA E PRENOTATI!'}
          </div>
          <div className="text-[9px] text-white/60">
            {demoBuzzMs ? 'Di’ titolo e artista della canzone!' : 'Solo buzzer • audio dalla Regia'}
          </div>
        </div>

        {/* Giant 3D Buzzer */}
        <div className="relative flex items-center justify-center py-2">
          {!demoBuzzMs && (
            <>
              <div className="absolute w-40 h-40 rounded-full border-2 border-fuchsia-400/50 animate-pulse-ring pointer-events-none" />
              <div
                className="absolute w-40 h-40 rounded-full border-2 border-cyan-400/35 animate-pulse-ring pointer-events-none"
                style={{ animationDelay: '0.85s' }}
              />
            </>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onBuzz();
            }}
            className={`buzzer-3d w-36 h-36 rounded-full border-[5px] flex flex-col items-center justify-center gap-1 font-display font-black cursor-pointer transition ${
              demoBuzzMs
                ? 'border-amber-200 bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 text-slate-950 scale-105'
                : 'border-pink-200 bg-gradient-to-b from-fuchsia-500 via-pink-600 to-rose-700 text-white'
            }`}
          >
            {demoBuzzMs ? (
              <>
                <CheckCircle2 className="w-8 h-8" />
                <span className="text-lg">PRIMO!</span>
              </>
            ) : (
              <>
                <Radio className="w-8 h-8" />
                <span className="text-xl tracking-wider">BUZZ!</span>
                <span className="text-[8px] font-sans uppercase tracking-widest opacity-85">LA SO!</span>
              </>
            )}
          </button>
        </div>

        {/* Bottom Reaction / Outcome Card */}
        <div className="shrink-0">
          {demoBuzzMs ? (
            <div className="animate-pop-in rounded-xl border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-2 text-[10px] font-black text-emerald-100 flex items-center justify-between">
              <span>⚡ Foto-Finish</span>
              <span className="font-display text-amber-300 tabular-nums">{demoBuzzMs} ms</span>
            </div>
          ) : (
            <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2.5 py-2 text-[9px] text-white/65 flex items-center justify-between">
              <span>#1 🦊 Marco • 650</span>
              <span className="text-cyan-300 font-bold">14ms ping</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (screen === 'view') {
    return (
      <div key="scr-view" className="animate-screen-swap flex-1 min-h-0 flex flex-col justify-between p-2.5 gap-2">
        {/* Top Bar with View Active */}
        <div className="flex items-center justify-between border-b border-white/10 pb-1.5 shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="w-6 h-6 rounded-full bg-cyan-500/25 border border-cyan-400/60 flex items-center justify-center text-xs">
              ⚡
            </span>
            <div className="leading-tight">
              <div className="text-[10px] font-extrabold text-white">Giulia</div>
              <div className="text-[8px] text-cyan-300 font-bold">K7M2 • 520 pt</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md border border-cyan-400/50 bg-cyan-500/20 px-1.5 py-0.5 text-[8px] font-black text-cyan-200">
            <Tv className="w-2.5 h-2.5" /> View ON
          </span>
        </div>

        {/* Live Stage Sync Pill (zero audio on player phone!) */}
        <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1.5 flex items-center justify-between text-[9px] font-extrabold text-cyan-200 shrink-0">
          <span className="inline-flex items-center gap-1">
            <Volume2 className="w-3 h-3" /> Audio dalla Regia
          </span>
          <span className="rounded bg-emerald-400 text-slate-950 px-1.5 py-0.5 text-[8px] font-black">LIVE</span>
        </div>

        {/* Mirrored TV Stage Card */}
        <div className="rounded-2xl border border-fuchsia-400/35 bg-[#060417] p-2.5 flex-1 min-h-0 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[8px] font-black gap-1">
            <span className="text-fuchsia-200 inline-flex items-center gap-1 truncate">
              <Eye className="w-2.5 h-2.5 shrink-0" /> BRANO 4/12
            </span>
            <span className="rounded bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[8px] shrink-0">
              {demoPreset === 'roulette' ? '🎲 x3' : `${meta.speedTag} • ${meta.clipTag}`}
            </span>
          </div>

          {demoPreset === 'progressive' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdvanceProgressiveStep?.();
              }}
              className="grid grid-cols-5 gap-1 pt-1 cursor-pointer"
              title="Tocca per simulare lo step successivo"
            >
              {PROGRESSIVE_STEPS.map((sec, idx) => (
                <span
                  key={sec}
                  className={`rounded py-0.5 text-center font-mono text-[8px] font-black border ${
                    idx === safeProgStep
                      ? 'border-amber-300 bg-amber-400 text-slate-950 animate-step-glow'
                      : idx < safeProgStep
                      ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-white/35'
                  }`}
                >
                  {sec}s
                </span>
              ))}
            </button>
          )}

          <div className="my-1">
            <SmoothEqBars
              count={14}
              gradientClass={meta.eqGrad}
              heightClass={demoPreset === 'progressive' ? 'h-20' : 'h-24'}
              tempoMultiplier={meta.tempoMultiplier}
            />
          </div>

          <div className="text-center text-[9px] font-bold text-white/80 truncate">
            {demoBuzzMs ? `⚡ Prenotato in ${demoBuzzMs} ms!` : meta.statusLine}
          </div>
        </div>

        {/* Mini Scoreboard */}
        <div className="grid grid-cols-3 gap-1 text-center text-[8px] shrink-0">
          {[
            { p: '#1 🦊', s: '650', cls: 'border-amber-400/40 bg-amber-500/12 text-amber-200' },
            { p: '#2 ⚡', s: '520', cls: 'border-cyan-400/40 bg-cyan-500/12 text-cyan-200' },
            { p: '#3 🎸', s: '400', cls: 'border-white/15 bg-white/5 text-white/75' },
          ].map((x) => (
            <div key={x.p} className={`rounded-lg border py-1 px-1 font-bold ${x.cls}`}>
              <div>{x.p}</div>
              <div className="font-display font-black">{x.s}</div>
            </div>
          ))}
        </div>

        {/* Docked Bottom Buzzer */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onBuzz();
          }}
          className="shrink-0 w-full rounded-2xl border-b-4 border-rose-900 bg-gradient-to-r from-rose-500 via-fuchsia-600 to-amber-500 py-3 font-display text-sm font-black text-white shadow-lg active:translate-y-0.5 cursor-pointer flex items-center justify-center gap-1.5"
        >
          <Zap className="w-4 h-4 fill-current" />
          {demoBuzzMs ? `PRENOTATO (${demoBuzzMs} ms)` : 'PRENOTATI ORA!'}
        </button>
      </div>
    );
  }

  if (screen === 'director') {
    return (
      <div key="scr-director" className="animate-screen-swap flex-1 min-h-0 flex flex-col justify-between p-2.5 gap-1.5">
        {/* Regia Top Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-1 shrink-0">
          <div className="flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5 text-amber-400" />
            <div className="leading-tight">
              <div className="font-display text-[10px] font-black text-amber-300">REGIA AUDIO • K7M2</div>
              <div className="text-[8px] text-emerald-300">● Sorgente YouTube</div>
            </div>
          </div>
          <span className="rounded bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[8px] font-black text-amber-200">
            {meta.speedTag} • {meta.clipTag}
          </span>
        </div>

        {/* Visible Uncovered Mini Official YouTube Player Preview */}
        <div className="rounded-xl border border-white/15 bg-black overflow-hidden shrink-0">
          <div className="relative aspect-video w-full bg-gradient-to-br from-[#1b0e42] via-[#0d0724] to-black flex flex-col items-center justify-center p-2">
            <div className="w-full px-3">
              <SmoothEqBars
                count={10}
                gradientClass={meta.eqGrad}
                heightClass="h-10"
                tempoMultiplier={meta.tempoMultiplier}
              />
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[8px] font-bold text-white/75">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>YouTube IFrame API • {meta.speedTag}</span>
            </div>
            {/* Official YouTube Red Progress Track */}
            <div className="absolute bottom-0 inset-x-0 h-[3px] bg-white/20">
              <div className="h-full w-full bg-red-500 animate-yt-bar" />
            </div>
          </div>
        </div>

        {/* Secret Solution Card (strictly below player!) */}
        <div className="rounded-xl border border-amber-400/50 bg-gradient-to-br from-amber-500/18 to-fuchsia-950/45 px-2.5 py-1.5 text-left shrink-0">
          <div className="flex items-center justify-between text-[7.5px] font-black uppercase text-amber-300">
            <span>SOLUZIONE • BRANO 4/12</span>
            <span className="rounded bg-cyan-500/25 text-cyan-200 px-1">Audio→TV OFF</span>
          </div>
          <div className="font-display text-xs font-black text-white leading-tight truncate">Bohemian Rhapsody</div>
          <div className="text-[9px] font-bold text-amber-200 truncate">Queen • {meta.badge}</div>
        </div>

        {/* Live Interactive Timeline */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="rounded-xl border border-white/12 bg-black/45 px-2 py-1.5 space-y-0.5 shrink-0"
        >
          <div className="flex items-center justify-between text-[8px] font-bold text-cyan-200">
            <span className="inline-flex items-center gap-1">
              <AudioLines className="w-2.5 h-2.5 text-fuchsia-400" /> Timeline
            </span>
            <span className="font-mono">
              0:{String(Math.round((demoTimelinePct / 100) * 180)).padStart(2, '0')} / 3:00
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={demoTimelinePct}
            onChange={(e) => onTimelineChange(Number(e.target.value))}
            aria-label="Timeline Regia anteprima"
            className="w-full accent-fuchsia-500 h-1 cursor-pointer"
          />
        </div>

        {/* Judge + Transport Controls */}
        <div className="space-y-1 shrink-0">
          {demoPreset === 'progressive' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAdvanceProgressiveStep?.();
              }}
              className="w-full rounded-lg bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 py-1.5 font-black text-[9px] cursor-pointer flex items-center justify-center gap-1"
            >
              <Play className="w-2.5 h-2.5 fill-current" /> Sblocca Step {Math.min(5, safeProgStep + 2)}/5 (
              {PROGRESSIVE_STEPS[Math.min(4, safeProgStep + 1)]}s)
            </button>
          )}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="rounded-xl bg-emerald-500 text-slate-950 py-1.5 font-black text-[9.5px] flex items-center justify-center gap-1 shadow">
              <CheckCircle2 className="w-3 h-3" /> ESATTO
            </div>
            <div className="rounded-xl bg-rose-600 text-white py-1.5 font-black text-[9.5px] flex items-center justify-center gap-1 shadow">
              <XCircle className="w-3 h-3" /> ERRORE
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[8.5px] font-extrabold">
            <div className="rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white py-1.5 flex items-center justify-center gap-1">
              <Play className="w-2.5 h-2.5 fill-current" /> Play Round
            </div>
            <div className="rounded-xl bg-white/10 text-white py-1.5 flex items-center justify-center gap-1">
              <SkipForward className="w-2.5 h-2.5" /> Prossimo
            </div>
          </div>
        </div>

        {/* Bottom Mobile Nav Bar */}
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-black/55 border border-white/10 p-1 text-[8px] font-extrabold shrink-0">
          <div className="rounded-lg bg-amber-400 text-slate-950 py-1 flex flex-col items-center gap-0.5">
            <Mic className="w-2.5 h-2.5" /> Live
          </div>
          <div className="rounded-lg text-white/60 py-1 flex flex-col items-center gap-0.5">
            <ListMusic className="w-2.5 h-2.5" /> Brani
          </div>
          <div className="rounded-lg text-white/60 py-1 flex flex-col items-center gap-0.5">
            <Users className="w-2.5 h-2.5" /> Punti
          </div>
          <div className="rounded-lg text-white/60 py-1 flex flex-col items-center gap-0.5">
            <Sliders className="w-2.5 h-2.5" /> Partita
          </div>
        </div>
      </div>
    );
  }

  if (screen === 'playlist') {
    return (
      <div key="scr-playlist" className="animate-screen-swap flex-1 min-h-0 flex flex-col justify-between p-2.5 gap-2 text-left">
        {/* Section Switcher */}
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-black/50 p-1 border border-white/10 text-[9px] font-black shrink-0">
          <div className="rounded-lg bg-fuchsia-600 text-white py-1.5 text-center">✨ Crea tu (12)</div>
          <div className="rounded-lg text-white/65 py-1.5 text-center">🌍 Community</div>
        </div>

        {/* Search & Quick Toolbar */}
        <div className="space-y-1.5 shrink-0">
          <div className="flex items-center gap-1.5 rounded-xl bg-black/45 border border-white/15 px-2.5 py-1.5 text-[9px] text-white/50">
            <Search className="w-3 h-3 text-fuchsia-300 shrink-0" />
            <span className="truncate">Cerca brano YouTube...</span>
          </div>

          <div className="flex items-center gap-1 text-[8px] font-extrabold">
            <span className="rounded-lg bg-violet-600/80 text-white px-2 py-1 inline-flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5" /> Mix
            </span>
            <span className="rounded-lg bg-white/10 text-white/85 px-2 py-1 inline-flex items-center gap-1">
              <Shuffle className="w-2.5 h-2.5" /> Mescola
            </span>
            <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 px-2 py-1 ml-auto">
              + Aggiungi
            </span>
          </div>
        </div>

        {/* Mobile Track Cards (Metadata-only YouTube cards with Speed + Clip + Multiplier) */}
        <div className="space-y-1.5 flex-1 min-h-0 flex flex-col justify-center">
          {[
            { n: 1, title: 'Bohemian Rhapsody', artist: 'Queen', speed: '🐢 0.5x', clip: '⏱️ 15s', mult: '⚡ x2', cue: '42s', active: true },
            { n: 2, title: 'Blinding Lights', artist: 'The Weeknd', speed: '🚀 1.5x', clip: '⏱️ 5s', mult: '1x', cue: '18s', active: false },
            { n: 3, title: 'Albachiara', artist: 'Vasco Rossi', speed: '🎵 1x', clip: '⏱️ Libera', mult: '🔥 x3', cue: '26s', active: false },
          ].map((tr) => (
            <div
              key={tr.n}
              className={`rounded-xl border p-2 space-y-1 transition ${
                tr.active
                  ? 'border-amber-400/60 bg-amber-500/15 animate-step-glow'
                  : 'border-white/10 bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-5 h-5 rounded-md font-display text-[9px] font-black flex items-center justify-center shrink-0 ${
                    tr.active ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/75'
                  }`}
                >
                  {tr.n}
                </span>
                <div className="min-w-0 flex-1 leading-tight">
                  <div className="text-[10px] font-extrabold text-white truncate">{tr.title}</div>
                  <div className="text-[8px] text-white/55 truncate">{tr.artist} • YT</div>
                </div>
                <span className="text-[8px] font-mono text-amber-300 shrink-0">{tr.cue}</span>
              </div>
              <div className="flex items-center gap-1 text-[8px] font-extrabold">
                <span className="rounded bg-white/10 px-1.5 py-0.5 text-white/85">{tr.speed}</span>
                <span className="rounded bg-cyan-500/20 text-cyan-200 px-1.5 py-0.5">{tr.clip}</span>
                <span className="rounded bg-amber-500/20 text-amber-200 px-1.5 py-0.5">{tr.mult}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Bottom CTA */}
        <div className="shrink-0 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 py-2.5 text-center font-display text-[10px] font-black uppercase tracking-wider shadow">
          ▶ AVVIA PARTITA (12 BRANI)
        </div>
      </div>
    );
  }

  if (screen === 'quiz') {
    return (
      <div key="scr-quiz" className="animate-screen-swap flex-1 min-h-0 flex flex-col justify-between p-2.5 gap-2">
        <div className="flex items-center justify-between border-b border-white/10 pb-1.5 text-[9px] shrink-0">
          <span className="font-extrabold text-cyan-300">🤖 QUIZ AUTO • 4/12</span>
          <span className="rounded bg-amber-400/20 px-1.5 py-0.5 font-black text-amber-300">650 pt</span>
        </div>

        <div className="text-center space-y-1 shrink-0">
          <div className="text-[8.5px] font-extrabold uppercase tracking-wider text-amber-300">
            {meta.badge}
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
            <div className="h-full w-full bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-amber-400 animate-yt-bar" />
          </div>
          <div className="px-3 pt-1">
            <SmoothEqBars
              count={12}
              gradientClass={meta.eqGrad}
              heightClass="h-8"
              tempoMultiplier={meta.tempoMultiplier}
            />
          </div>
        </div>

        <div className="space-y-1.5 flex-1 min-h-0 flex flex-col justify-center">
          {QUIZ_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onQuizPick(opt.id);
              }}
              className={`w-full rounded-xl border border-b-2 px-2.5 py-2 text-left flex items-center gap-2 cursor-pointer active:scale-95 transition ${opt.color}`}
            >
              <span className="w-5 h-5 rounded-md bg-black/25 font-display text-[10px] font-black flex items-center justify-center shrink-0">
                {opt.id}
              </span>
              <div className="min-w-0 leading-tight">
                <div className="text-[10px] font-black truncate">{opt.label}</div>
                <div className="text-[8px] opacity-80 truncate">{opt.artist}</div>
              </div>
            </button>
          ))}
        </div>

        <div
          className={`shrink-0 rounded-xl border px-2 py-2 text-center text-[9px] font-extrabold ${
            demoQuizPick === 'A'
              ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-200'
              : demoQuizPick
              ? 'border-rose-400/55 bg-rose-500/20 text-rose-200'
              : 'border-white/10 bg-white/5 text-white/75'
          }`}
        >
          {demoQuizPick === 'A'
            ? '✅ ESATTO! +200 pt (x2)'
            : demoQuizPick
            ? '❌ Sbagliato — prova la A!'
            : 'Tocca una risposta per provarla!'}
        </div>
      </div>
    );
  }

  // finale7x30
  const activeSlotNum = (demo7x30Slot % 4) + 4; // Cycles interactively between #4, #5, #6, #7
  return (
    <div key="scr-7x30" className="animate-screen-swap flex-1 min-h-0 flex flex-col justify-between p-3 text-center">
      <div className="flex items-center justify-between text-[9px] border-b border-white/10 pb-1.5 shrink-0">
        <span className="inline-flex items-center gap-1 font-black text-amber-300">
          <Flame className="w-3 h-3" /> FINALE 7x30
        </span>
        <span className="text-white/65 font-bold">🦊 Marco</span>
      </div>

      <div className="space-y-2 py-1 shrink-0">
        <div className="font-display text-4xl font-black text-white neon-gold tabular-nums leading-none">18.4s</div>
        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
          <div className="w-full h-full rounded-full bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-amber-400 animate-yt-bar" />
        </div>
        <div className="text-[9px] font-bold text-amber-200">3 / 7 indovinate • Brano #{activeSlotNum} in onda</div>
      </div>

      {/* 7 Slot Grid */}
      <div className="grid grid-cols-4 gap-1.5 shrink-0">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <div
            key={n}
            className={`rounded-xl border py-2.5 flex flex-col items-center justify-center font-display text-xs font-black transition ${
              n <= 3
                ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                : n === activeSlotNum
                ? 'border-amber-300 bg-amber-400 text-slate-950 animate-step-glow'
                : 'border-white/12 bg-white/5 text-white/40'
            }`}
          >
            {n <= 3 ? '✓' : `#${n}`}
          </div>
        ))}
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 py-2.5 flex items-center justify-center text-[9px] font-black text-amber-200">
          +500
        </div>
      </div>

      {/* Mini Live Equalizer */}
      <div className="px-1 shrink-0">
        <SmoothEqBars count={12} gradientClass="from-amber-500 to-rose-400" heightClass="h-10" />
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (onPass7x30) onPass7x30();
          else onBuzz();
        }}
        className="shrink-0 w-full rounded-2xl border-b-4 border-fuchsia-900 bg-gradient-to-r from-fuchsia-600 to-pink-600 py-3 font-display text-sm font-black text-white shadow-lg active:translate-y-0.5 cursor-pointer flex items-center justify-center gap-1.5"
      >
        <SkipForward className="w-4 h-4" /> PASSO! (PROSSIMO)
      </button>
    </div>
  );
}

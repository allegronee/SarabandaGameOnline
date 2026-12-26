interface EqualizerProps {
  isPlaying: boolean;
  isBuffering: boolean;
}

const BAR_HEIGHTS = [
  34, 62, 84, 52, 92, 46, 78, 98, 66, 54, 88, 72, 42, 68, 94, 58, 82, 48, 76, 90, 60, 44, 70, 38,
];

/**
 * Pure visual GPU-accelerated equalizer animation for the TV/Game screen.
 * Zero audio stream processing or hidden YouTube player required.
 */
export function Equalizer({ isPlaying, isBuffering }: EqualizerProps) {
  return (
    <div className="w-full h-full flex items-end justify-center gap-1.5 sm:gap-2 px-3 py-2">
      {BAR_HEIGHTS.map((baseH, idx) => (
        <div
          key={idx}
          className={`flex-1 rounded-t-full origin-bottom will-change-transform transition-colors duration-300 ${
            isBuffering
              ? 'bg-gradient-to-t from-amber-500/70 to-amber-300/80 animate-pulse'
              : isPlaying
              ? 'bg-gradient-to-t from-fuchsia-600 via-pink-400 to-cyan-300 eq-bar-smooth'
              : 'bg-white/15'
          }`}
          style={{
            height: isPlaying ? `${baseH}%` : isBuffering ? '30%' : '14%',
            animationDuration: isPlaying ? `${0.95 + (idx % 6) * 0.18}s` : undefined,
            animationDelay: isPlaying ? `${-(idx * 0.11).toFixed(2)}s` : undefined,
          }}
        />
      ))}
    </div>
  );
}

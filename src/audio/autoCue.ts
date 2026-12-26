import type { Track } from '../types/game';

export type AutoStartStrategy = 'skip_intro' | 'chorus' | 'random' | 'reset';

/**
 * Computes a smart automatic start offset (in seconds) purely from lightweight YouTube track metadata.
 * Zero audio file downloading or decoding.
 */
export async function computeAutoStartTime(track: Track, strategy: AutoStartStrategy): Promise<number> {
  if (strategy === 'reset') return 0;

  const dur = track.videoDurationSec && track.videoDurationSec > 30 ? track.videoDurationSec : 210;

  if (strategy === 'skip_intro') {
    return Math.min(28, Math.max(10, Math.round(dur * 0.08)));
  }

  if (strategy === 'chorus') {
    return Math.min(95, Math.max(25, Math.round(dur * 0.32)));
  }

  // random surprise offset
  const min = Math.max(12, Math.round(dur * 0.14));
  const max = Math.max(min + 10, Math.round(dur * 0.62));
  return Math.floor(min + Math.random() * Math.max(1, max - min));
}

import type { Track } from '../types/game';

export type AutoStartStrategy = 'skip_intro' | 'chorus' | 'random' | 'reset';

export interface AudioCueAnalysis {
  firstSoundSec: number;
  climaxSec: number;
  durationSec: number;
  /** 96 normalized waveform amplitude bars (0..1) for visual spectrum scrubbing */
  peaks: number[];
}

const analysisCache = new Map<string, AudioCueAnalysis>();

/**
 * Uses the browser's Web Audio API to decode a local audio ObjectURL and find:
 * 1) firstSoundSec: exact moment where silence/quiet intro ends
 * 2) climaxSec: highest-energy musical section (usually chorus / main riff)
 */
export async function analyzeLocalAudioTrack(localUrl: string): Promise<AudioCueAnalysis | null> {
  const cached = analysisCache.get(localUrl);
  if (cached) return cached;

  let ctx: AudioContext | null = null;
  try {
    const res = await fetch(localUrl);
    const arrayBuffer = await res.arrayBuffer();
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    ctx = new AudioCtx();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));

    const durationSec = audioBuffer.duration || 0;
    if (durationSec <= 2) {
      const trivial = { firstSoundSec: 0, climaxSec: 0, durationSec, peaks: Array(96).fill(0.25) };
      analysisCache.set(localUrl, trivial);
      return trivial;
    }

    const channel = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate;
    const stepSec = 0.5;
    const stepSamples = Math.max(1, Math.floor(sampleRate * stepSec));
    const totalSteps = Math.floor(channel.length / stepSamples);

    const energies: number[] = new Array(totalSteps);
    let maxEnergy = 0;

    for (let i = 0; i < totalSteps; i++) {
      const start = i * stepSamples;
      let sumSq = 0;
      // Sample every 4th frame for speed without losing RMS accuracy
      let count = 0;
      for (let j = start; j < start + stepSamples; j += 4) {
        const s = channel[j];
        sumSq += s * s;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
      energies[i] = rms;
      if (rms > maxEnergy) maxEnergy = rms;
    }

    // 1) First non-silent music start (sustained >= 12% of peak energy)
    let firstSoundSec = 0;
    const silenceThreshold = Math.max(0.015, maxEnergy * 0.14);
    for (let i = 0; i < totalSteps - 1; i++) {
      if (energies[i] >= silenceThreshold && energies[i + 1] >= silenceThreshold * 0.85) {
        firstSoundSec = Math.max(0, Math.floor(i * stepSec));
        break;
      }
    }

    // 2) Peak energy 8-second rolling window inside 20%..72% of song (typical chorus/drop)
    const windowSteps = Math.max(2, Math.floor(8 / stepSec));
    const minStep = Math.floor(totalSteps * 0.2);
    const maxStep = Math.max(minStep + 1, Math.floor(totalSteps * 0.72) - windowSteps);

    let bestAvg = -1;
    let bestStep = minStep;
    for (let i = minStep; i <= maxStep; i++) {
      let sum = 0;
      for (let k = 0; k < windowSteps && i + k < totalSteps; k++) {
        sum += energies[i + k];
      }
      const avg = sum / windowSteps;
      if (avg > bestAvg) {
        bestAvg = avg;
        bestStep = i;
      }
    }

    // 3) Downsample RMS envelope into 96 visual spectrum bars (normalized 0.08..1)
    const BAR_COUNT = 96;
    const peaks: number[] = new Array(BAR_COUNT);
    const safeMax = Math.max(0.001, maxEnergy);
    for (let b = 0; b < BAR_COUNT; b++) {
      const from = Math.floor((b / BAR_COUNT) * totalSteps);
      const to = Math.max(from + 1, Math.floor(((b + 1) / BAR_COUNT) * totalSteps));
      let sum = 0;
      let n = 0;
      for (let k = from; k < to && k < totalSteps; k++) {
        sum += energies[k];
        n++;
      }
      const norm = n > 0 ? sum / n / safeMax : 0;
      peaks[b] = Math.min(1, Math.max(0.08, Number(norm.toFixed(3))));
    }

    const climaxSec = Math.max(firstSoundSec, Math.floor(bestStep * stepSec));
    const result: AudioCueAnalysis = {
      firstSoundSec,
      climaxSec,
      durationSec: Math.round(durationSec),
      peaks,
    };
    analysisCache.set(localUrl, result);
    return result;
  } catch {
    return null;
  } finally {
    if (ctx) {
      ctx.close().catch(() => {});
    }
  }
}

/**
 * Computes a smart automatic start time (in seconds) for any Track (Local MP3 or YouTube).
 */
export async function computeAutoStartTime(track: Track, strategy: AutoStartStrategy): Promise<number> {
  if (strategy === 'reset') return 0;

  // For local audio files, analyze actual waveform with Web Audio API!
  if (track.source === 'local' && track.localUrl) {
    const analysis = await analyzeLocalAudioTrack(track.localUrl);
    if (analysis) {
      if (strategy === 'skip_intro') {
        return analysis.firstSoundSec;
      }
      if (strategy === 'chorus') {
        return analysis.climaxSec;
      }
      if (strategy === 'random') {
        const min = Math.max(analysis.firstSoundSec, Math.floor(analysis.durationSec * 0.15));
        const max = Math.max(min + 5, Math.floor(analysis.durationSec * 0.65));
        return Math.floor(min + Math.random() * Math.max(1, max - min));
      }
    }
  }

  // For YouTube tracks (or fallback), use known duration if available or smart pop-song heuristics
  const dur = track.durationSec && track.durationSec > 30 ? track.durationSec : 210;

  if (strategy === 'skip_intro') {
    // Skip typical 12-22s official video intro / studio logos
    return Math.min(28, Math.max(10, Math.round(dur * 0.08)));
  }

  if (strategy === 'chorus') {
    // Typical first chorus hits around ~30-35% of track length (clamped 35s..80s)
    return Math.min(80, Math.max(30, Math.round(dur * 0.32)));
  }

  // Random exciting drop between 15% and 62% of track
  const minSec = Math.max(12, Math.round(dur * 0.15));
  const maxSec = Math.min(Math.max(minSec + 15, Math.round(dur * 0.62)), Math.max(minSec + 15, dur - 25));
  return Math.floor(minSec + Math.random() * Math.max(1, maxSec - minSec));
}

/**
 * Client-side Web Audio DSP Processor for Sarabanda.
 * Generates 100% locally in the browser:
 *  1. True PCM Reverse AudioBuffer (sample-exact reversal of every channel)
 *  2. STFT Spectral Stereo Center-Channel Vocal Remover (Bass-Preserved Instrumental)
 */

const FFT_SIZE = 2048;
const HOP_SIZE = 512; // 75% overlap -> exact COLA with squared Hann window (sum = 1.5)
const COLA_NORM = 1 / 1.5;

// Precomputed Hann window & bit-reversal + twiddle tables for ultra-fast Radix-2 FFT
const HANN_WINDOW = new Float32Array(FFT_SIZE);
const BIT_REV = new Uint16Array(FFT_SIZE);
const COS_TABLE = new Float32Array(FFT_SIZE / 2);
const SIN_TABLE = new Float32Array(FFT_SIZE / 2);

(() => {
  const bits = Math.log2(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / FFT_SIZE));
    let rev = 0;
    let x = i;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    BIT_REV[i] = rev;
  }
  for (let i = 0; i < FFT_SIZE / 2; i++) {
    const angle = (-2 * Math.PI * i) / FFT_SIZE;
    COS_TABLE[i] = Math.cos(angle);
    SIN_TABLE[i] = Math.sin(angle);
  }
})();

/** In-place Radix-2 Cooley-Tukey FFT (inverse = true computes IFFT scaled by 1/N) */
function fftInPlace(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = FFT_SIZE;
  for (let i = 0; i < n; i++) {
    const j = BIT_REV[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < half; j++) {
        const k = j * step;
        const wr = COS_TABLE[k];
        const wi = inverse ? -SIN_TABLE[k] : SIN_TABLE[k];
        const idx1 = i + j;
        const idx2 = idx1 + half;
        const tRe = re[idx2] * wr - im[idx2] * wi;
        const tIm = re[idx2] * wi + im[idx2] * wr;
        re[idx2] = re[idx1] - tRe;
        im[idx2] = im[idx1] - tIm;
        re[idx1] += tRe;
        im[idx1] += tIm;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

/**
 * Generates a 100% true sample-reversed copy of an AudioBuffer.
 * Applies a subtle 15ms anti-click fade at both edges.
 */
export function createReversedAudioBuffer(ctx: AudioContext, src: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(src.numberOfChannels, src.length, src.sampleRate);
  const fadeSamples = Math.min(Math.floor(src.sampleRate * 0.015), Math.floor(src.length / 4));

  for (let ch = 0; ch < src.numberOfChannels; ch++) {
    const input = src.getChannelData(ch);
    const output = out.getChannelData(ch);
    const last = input.length - 1;
    for (let i = 0; i < input.length; i++) {
      output[i] = input[last - i];
    }
    for (let i = 0; i < fadeSamples; i++) {
      const g = i / fadeSamples;
      output[i] *= g;
      output[last - i] *= g;
    }
  }
  return out;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

/**
 * Pure-DSP Stereo STFT Spectral Vocal Remover (Bass-Preserved Instrumental Generator).
 * Keeps <180 Hz bass/kick intact, removes center-panned lead vocals in 180 Hz – 5.2 kHz,
 * tames center sibilance in 5.2 – 9 kHz, preserves wide stereo instruments, and matches loudness.
 * Yields periodically so the browser UI remains 60fps smooth while processing.
 */
export async function createInstrumentalAudioBufferAsync(
  ctx: AudioContext,
  src: AudioBuffer,
  signal?: AbortSignal
): Promise<AudioBuffer> {
  const len = src.length;
  const sr = src.sampleRate;
  const isStereo = src.numberOfChannels >= 2;
  const out = ctx.createBuffer(isStereo ? 2 : 1, len, sr);

  const inL = src.getChannelData(0);
  const inR = isStereo ? src.getChannelData(1) : inL;
  const outL = out.getChannelData(0);
  const outR = isStereo ? out.getChannelData(1) : outL;

  // Measure source RMS (sampled sparsely for speed) so we can match playback loudness cleanly
  let srcEnergy = 0;
  let srcCount = 0;
  for (let i = 0; i < len; i += 8) {
    const v = 0.5 * (inL[i] + inR[i]);
    srcEnergy += v * v;
    srcCount++;
  }
  const srcRms = Math.sqrt(srcEnergy / Math.max(1, srcCount));

  const lRe = new Float32Array(FFT_SIZE);
  const lIm = new Float32Array(FFT_SIZE);
  const rRe = new Float32Array(FFT_SIZE);
  const rIm = new Float32Array(FFT_SIZE);

  const binHz = sr / FFT_SIZE;
  const halfBins = FFT_SIZE / 2;

  // Precompute per-bin band weights so inner loop has zero transcendental math
  const vocalWeights = new Float32Array(halfBins + 1);
  const sibilanceWeights = new Float32Array(halfBins + 1);
  const bassBoost = new Float32Array(halfBins + 1);

  for (let k = 0; k <= halfBins; k++) {
    const f = k * binHz;
    if (f < 180) {
      bassBoost[k] = 1.12;
      vocalWeights[k] = 0;
    } else if (f < 300) {
      const t = (f - 180) / 120;
      bassBoost[k] = 1.12 - 0.12 * t;
      vocalWeights[k] = t;
    } else if (f <= 3800) {
      bassBoost[k] = 1.0;
      vocalWeights[k] = 1.0;
    } else if (f <= 5400) {
      const t = 1 - (f - 3800) / 1600;
      bassBoost[k] = 1.0;
      vocalWeights[k] = t;
      sibilanceWeights[k] = 1 - t;
    } else if (f <= 9000) {
      bassBoost[k] = 1.0;
      sibilanceWeights[k] = 1 - (f - 5400) / 3600;
    } else {
      bassBoost[k] = 1.0;
    }
  }

  let frameCounter = 0;
  for (let pos = 0; pos < len; pos += HOP_SIZE) {
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    // Window analysis
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = pos + i;
      const w = HANN_WINDOW[i];
      if (idx < len) {
        lRe[i] = inL[idx] * w;
        rRe[i] = inR[idx] * w;
      } else {
        lRe[i] = 0;
        rRe[i] = 0;
      }
      lIm[i] = 0;
      rIm[i] = 0;
    }

    fftInPlace(lRe, lIm, false);
    if (isStereo) {
      fftInPlace(rRe, rIm, false);
    }

    // Spectral center-channel vocal suppression (process bins 0..N/2 and mirror conjugate symmetry)
    for (let k = 0; k <= halfBins; k++) {
      const mirror = k === 0 || k === halfBins ? k : FFT_SIZE - k;
      const vw = vocalWeights[k];
      const sw = sibilanceWeights[k];
      const bb = bassBoost[k];

      if (!isStereo) {
        // Mono fallback: sculpt vocal formant band cleanly while keeping bass & highs
        const gain = vw > 0 ? 1 - 0.72 * vw : bb;
        lRe[k] *= gain;
        lIm[k] *= gain;
        if (mirror !== k) {
          lRe[mirror] *= gain;
          lIm[mirror] *= gain;
        }
        continue;
      }

      if (vw === 0 && sw === 0) {
        // Bass (<180 Hz) or high air (>9 kHz): keep original stereo intact
        lRe[k] *= bb;
        lIm[k] *= bb;
        rRe[k] *= bb;
        rIm[k] *= bb;
        if (mirror !== k) {
          lRe[mirror] *= bb;
          lIm[mirror] *= bb;
          rRe[mirror] *= bb;
          rIm[mirror] *= bb;
        }
        continue;
      }

      const lr = lRe[k];
      const li = lIm[k];
      const rr = rRe[k];
      const ri = rIm[k];

      const mRe = 0.5 * (lr + rr);
      const mIm = 0.5 * (li + ri);
      const sRe = 0.5 * (lr - rr);
      const sIm = 0.5 * (li - ri);

      const mMag = Math.hypot(mRe, mIm);
      const sMag = Math.hypot(sRe, sIm);
      const centerRatio = mMag / (mMag + sMag + 1e-9);

      // Smooth center-panning suppression mask:
      //  - Dead-center vocals (centerRatio ~ 0.8-1.0) get suppressed down to ~0.02
      //  - Wide stereo instruments (sMag strong) stay wide & punchy (sideGain ~ 1.25)
      let midKeep = 1.0;
      if (vw > 0) {
        const stereoPresence = Math.max(0, 1 - centerRatio);
        // Strong vocal notch in core band
        const vocalMask = Math.min(1, stereoPresence * stereoPresence * 3.4);
        const targetMid = 0.015 + 0.38 * vocalMask;
        midKeep = 1 - vw * (1 - targetMid);
      }
      if (sw > 0 && centerRatio > 0.65) {
        // De-ess centered vocal sibilants without hurting stereo hi-hats
        const sibAtten = 1 - sw * 0.62 * ((centerRatio - 0.65) / 0.35);
        midKeep = Math.min(midKeep, sibAtten);
      }

      const sideGain = 1.0 + 0.28 * vw;

      const outLRe = mRe * midKeep + sRe * sideGain;
      const outLIm = mIm * midKeep + sIm * sideGain;
      const outRRe = mRe * midKeep - sRe * sideGain;
      const outRIm = mIm * midKeep - sIm * sideGain;

      lRe[k] = outLRe;
      lIm[k] = outLIm;
      rRe[k] = outRRe;
      rIm[k] = outRIm;

      if (mirror !== k) {
        lRe[mirror] = outLRe;
        lIm[mirror] = -outLIm;
        rRe[mirror] = outRRe;
        rIm[mirror] = -outRIm;
      }
    }

    fftInPlace(lRe, lIm, true);
    if (isStereo) {
      fftInPlace(rRe, rIm, true);
    }

    // Overlap-add synthesis with Hann window + exact COLA normalization
    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = pos + i;
      if (idx >= len) break;
      const w = HANN_WINDOW[i] * COLA_NORM;
      outL[idx] += lRe[i] * w;
      if (isStereo) {
        outR[idx] += rRe[i] * w;
      }
    }

    frameCounter++;
    if (frameCounter % 220 === 0) {
      await yieldToMainThread();
    }
  }

  // Loudness match + gentle soft peak limiter so instrumental sounds full and never clips
  let outEnergy = 0;
  let outCount = 0;
  for (let i = 0; i < len; i += 8) {
    const v = isStereo ? 0.5 * (outL[i] + outR[i]) : outL[i];
    outEnergy += v * v;
    outCount++;
  }
  const outRms = Math.sqrt(outEnergy / Math.max(1, outCount));
  const targetGain = outRms > 1e-5 ? Math.min(2.4, Math.max(0.8, (srcRms * 0.95) / outRms)) : 1.0;

  for (let i = 0; i < len; i++) {
    let vl = outL[i] * targetGain;
    if (vl > 0.92 || vl < -0.92) vl = Math.tanh(vl);
    outL[i] = vl;
    if (isStereo) {
      let vr = outR[i] * targetGain;
      if (vr > 0.92 || vr < -0.92) vr = Math.tanh(vr);
      outR[i] = vr;
    }
  }

  return out;
}

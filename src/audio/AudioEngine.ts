import type { Track, TrackPlayStyle } from '../types/game';
import { describeYouTubeError, loadYouTubeIframeAPI, type YTPlayer } from './youtube';
import {
  createInstrumentalAudioBufferAsync,
  createReversedAudioBuffer,
  measureActiveRms,
  TARGET_LOUDNESS_RMS,
} from './dspProcessor';
import { fetchTrackPcmBuffer } from './trackAudioFetcher';

const AUTO_NORM_STORAGE_KEY = 'sarabanda_auto_normalize_v1';
const NORMALIZED_YT_HEADROOM = 0.82; // Leaves +1.7dB headroom on YouTube so quiet tracks can be boosted
const DSP_REFERENCE_TRIM = 0.84; // Aligns TARGET_LOUDNESS_RMS (0.16) to match YouTube -14 LUFS @ 82%

function loadAutoNormalizePref(): boolean {
  try {
    return localStorage.getItem(AUTO_NORM_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

export interface AudioEngineState {
  isPlaying: boolean;
  isBuffering: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  source: 'local' | 'youtube' | null;
  /** True when the program's own Web Audio DSP (PCM Reverse or STFT Instrumental) is actively playing */
  dspActive: boolean;
  dspStyle: TrackPlayStyle;
}

type StateListener = (state: AudioEngineState) => void;

export interface LoadTrackOptions {
  playStyle?: TrackPlayStyle;
  /** Backwards-compatible alias for playStyle: 'instrumental' */
  instrumental?: boolean;
  startOverrideSec?: number;
}

interface CachedDspBuffer {
  buffer: AudioBuffer;
  isHighlightClip: boolean;
  origin: 'local' | 'itunes_master' | 'youtube_stream';
}

export class AudioEngine {
  private localAudio: HTMLAudioElement;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterUserGain: GainNode | null = null;
  private localAutoGain: GainNode | null = null;
  private normalGain: GainNode | null = null;
  private vocalCancelGain: GainNode | null = null;
  private dspGain: GainNode | null = null;
  private vocalRemovalEnabled = false;
  private localSourceConnected = false;

  // Automatic Loudness Normalization across ALL tracks & versions (Normal / Reverse / Instrumental / YT / MP3)
  private autoNormalize = loadAutoNormalizePref();
  private trackLoudnessCompCache = new Map<string, number>();
  private currentTrackLoudnessComp = 1.0;
  private localAgcTimer: number | null = null;
  private localTimeDomainBuf: Float32Array<ArrayBuffer> | null = null;

  // Unified Program-Generated DSP PCM Buffer Engine (for BOTH YouTube & Local Reverse + Instrumental!)
  private processedBufferCache = new Map<string, CachedDspBuffer>();
  private processedInflight = new Map<string, Promise<CachedDspBuffer | null>>();
  private activeDspEntry: CachedDspBuffer | null = null;
  private activeDspSource: AudioBufferSourceNode | null = null;
  private dspOffsetSec = 0;
  private dspStartedAtCtxTime = 0;
  private dspLoadSeq = 0;
  private dspAbortCtrl: AbortController | null = null;

  // YouTube IFrame Player + emergency Reverse-Step fallback timer
  private ytPlayer: YTPlayer | null = null;
  private ytReady = false;
  private ytInitPromise: Promise<void> | null = null;
  private pendingYtCommand: (() => void) | null = null;
  private ytContainer: HTMLElement | null = null;
  private reverseStepTimer: number | null = null;
  private reverseStepActive = false;
  private reverseStepCursorSec = 60;

  private currentTrack: Track | null = null;
  private activeBackend: 'local' | 'pcm_dsp' | 'youtube' | null = null;
  private activeYoutubeVideoId: string | null = null;
  private activePlayStyle: TrackPlayStyle = 'normal';
  private volume = 85;
  private state: AudioEngineState = {
    isPlaying: false,
    isBuffering: false,
    error: null,
    currentTime: 0,
    duration: 0,
    source: null,
    dspActive: false,
    dspStyle: 'normal',
  };
  private listeners = new Set<StateListener>();

  constructor() {
    this.localAudio = new Audio();
    this.localAudio.crossOrigin = 'anonymous';
    this.localAudio.preload = 'auto';
    this.localAudio.volume = this.volume / 100;

    this.localAudio.addEventListener('loadedmetadata', () => {
      if (this.activeBackend !== 'local') return;
      const dur = this.getDuration();
      if (dur > 0) this.emit({ duration: dur });
    });
    this.localAudio.addEventListener('playing', () => {
      if (this.activeBackend !== 'local') return;
      this.emit({
        isPlaying: true,
        isBuffering: false,
        error: null,
        currentTime: this.getCurrentTime(),
        duration: this.getDuration(),
      });
    });
    this.localAudio.addEventListener('pause', () => {
      if (this.activeBackend !== 'local') return;
      this.emit({
        isPlaying: false,
        isBuffering: false,
        currentTime: this.getCurrentTime(),
        duration: this.getDuration(),
      });
    });
    this.localAudio.addEventListener('waiting', () => {
      if (this.activeBackend !== 'local') return;
      this.emit({ isBuffering: true });
    });
    this.localAudio.addEventListener('ended', () => {
      if (this.activeBackend !== 'local') return;
      this.emit({ isPlaying: false, isBuffering: false });
    });
    this.localAudio.addEventListener('error', () => {
      if (this.activeBackend !== 'local') return;
      this.emit({
        isPlaying: false,
        isBuffering: false,
        error: 'Errore nella riproduzione del file audio locale.',
      });
    });
  }

  public subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => this.listeners.delete(listener);
  }

  public getState(): AudioEngineState {
    return this.state;
  }

  private emit(patch: Partial<AudioEngineState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  public setVocalRemoval(enabled: boolean) {
    this.vocalRemovalEnabled = enabled;
    if (!this.audioCtx || !this.normalGain || !this.vocalCancelGain) return;
    const now = this.audioCtx.currentTime;
    try {
      this.normalGain.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.02);
      this.vocalCancelGain.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.02);
    } catch {
      this.normalGain.gain.value = enabled ? 0 : 1;
      this.vocalCancelGain.gain.value = enabled ? 1 : 0;
    }
  }

  public isVocalRemovalEnabled(): boolean {
    return this.vocalRemovalEnabled;
  }

  public isAutoNormalizeEnabled(): boolean {
    return this.autoNormalize;
  }

  public setAutoNormalize(enabled: boolean) {
    this.autoNormalize = enabled;
    try {
      localStorage.setItem(AUTO_NORM_STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
    this.applyNormalizedOutputVolume();
  }

  private getEffectiveYoutubeVolume(): number {
    if (this.volume <= 0) return 0;
    if (!this.autoNormalize) return Math.round(this.volume);
    const scaled = this.volume * NORMALIZED_YT_HEADROOM * this.currentTrackLoudnessComp;
    return Math.round(Math.max(1, Math.min(100, scaled)));
  }

  /** Fixed pre-compressor trim that aligns TARGET_LOUDNESS_RMS with YouTube's -14 LUFS ceiling */
  private getPreCompressorDspTrim(): number {
    return this.autoNormalize ? DSP_REFERENCE_TRIM : 1.0;
  }

  /** Smooth perceptual manual volume curve (0% = true mute, 100% = full 1.0) applied AFTER compressor */
  private getUserMasterGainValue(): number {
    if (this.volume <= 0) return 0;
    const norm = Math.max(0, Math.min(1, this.volume / 100));
    return Math.pow(norm, 1.35);
  }

  private applyNormalizedOutputVolume() {
    const userGain = this.getUserMasterGainValue();

    // If localAudio is connected to Web Audio, keep HTMLAudioElement at 1.0 so masterUserGain
    // (post-compressor!) has 100% clean, linear-to-ear control from 0% to 100%.
    this.localAudio.volume = this.localSourceConnected ? 1.0 : userGain;

    if (this.localAutoGain) {
      const targetLocalGain = this.autoNormalize ? this.currentTrackLoudnessComp : 1.0;
      if (this.audioCtx) {
        try {
          this.localAutoGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
          this.localAutoGain.gain.setTargetAtTime(targetLocalGain, this.audioCtx.currentTime, 0.1);
        } catch {
          this.localAutoGain.gain.value = targetLocalGain;
        }
      } else {
        this.localAutoGain.gain.value = targetLocalGain;
      }
    }

    if (this.dspGain) {
      const trim = this.getPreCompressorDspTrim();
      if (this.audioCtx) {
        try {
          this.dspGain.gain.cancelScheduledValues(this.audioCtx.currentTime);
          this.dspGain.gain.setTargetAtTime(trim, this.audioCtx.currentTime, 0.04);
        } catch {
          this.dspGain.gain.value = trim;
        }
      } else {
        this.dspGain.gain.value = trim;
      }
    }

    // Master manual volume fader sits AFTER the compressor so dragging the slider ALWAYS works immediately!
    if (this.masterUserGain) {
      if (this.audioCtx) {
        try {
          const now = this.audioCtx.currentTime;
          this.masterUserGain.gain.cancelScheduledValues(now);
          this.masterUserGain.gain.setValueAtTime(this.masterUserGain.gain.value, now);
          this.masterUserGain.gain.linearRampToValueAtTime(userGain, now + 0.03);
        } catch {
          this.masterUserGain.gain.value = userGain;
        }
      } else {
        this.masterUserGain.gain.value = userGain;
      }
    }

    if (this.ytReady && this.ytPlayer) {
      try {
        const ytVol = this.getEffectiveYoutubeVolume();
        if (ytVol <= 0) {
          this.ytPlayer.setVolume(0);
          this.ytPlayer.mute();
        } else {
          this.ytPlayer.unMute();
          this.ytPlayer.setVolume(ytVol);
        }
      } catch {
        // ignore
      }
    }
  }

  private getLoudnessCacheKey(track: Track): string {
    if (track.source === 'local' && track.localUrl) return `local:${track.localUrl}`;
    if (track.youtubeId) return `yt:${track.youtubeId}`;
    return `meta:${track.artist.toLowerCase()}|${track.title.toLowerCase()}`;
  }

  /**
   * Measures a track's real active RMS in the background (cached per session) so even normal
   * YouTube and local MP3 tracks get exact loudness compensation matching DSP Reverse & Instrumental!
   */
  private calibrateTrackLoudnessAsync(track: Track) {
    const key = this.getLoudnessCacheKey(track);
    const cached = this.trackLoudnessCompCache.get(key);
    if (cached !== undefined) {
      this.currentTrackLoudnessComp = cached;
      this.applyNormalizedOutputVolume();
      return;
    }

    this.currentTrackLoudnessComp = 1.0;
    this.applyNormalizedOutputVolume();

    if (!this.autoNormalize) return;
    const ctx = this.ensureAudioContext();
    if (!ctx) return;

    const targetTrackId = track.id;
    void fetchTrackPcmBuffer(ctx, track)
      .then((decoded) => {
        if (!decoded) return;
        const activeRms = measureActiveRms(decoded.buffer);
        // For local files we can apply wider gain leveling (0.45..2.2); for YouTube keep smooth range (0.74..1.22)
        // because YouTube already caps very loud tracks to -14 LUFS.
        const rawRatio = activeRms > 1e-4 ? TARGET_LOUDNESS_RMS / activeRms : 1.0;
        const comp =
          track.source === 'local'
            ? Math.min(2.2, Math.max(0.45, rawRatio))
            : Math.min(1.22, Math.max(0.74, rawRatio));
        this.trackLoudnessCompCache.set(key, comp);
        if (this.currentTrack?.id === targetTrackId) {
          this.currentTrackLoudnessComp = comp;
          this.applyNormalizedOutputVolume();
        }
      })
      .catch(() => {
        // Non-blocking calibration
      });
  }

  private startLocalAgcLoop() {
    this.stopLocalAgcLoop();
    this.localAgcTimer = window.setInterval(() => {
      if (
        !this.autoNormalize ||
        this.activeBackend !== 'local' ||
        !this.state.isPlaying ||
        !this.analyser ||
        !this.localAutoGain ||
        !this.audioCtx
      ) {
        return;
      }
      if (!this.localTimeDomainBuf || this.localTimeDomainBuf.length !== this.analyser.fftSize) {
        this.localTimeDomainBuf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
      }
      this.analyser.getFloatTimeDomainData(this.localTimeDomainBuf);
      let sumSq = 0;
      for (let i = 0; i < this.localTimeDomainBuf.length; i++) {
        const s = this.localTimeDomainBuf[i];
        sumSq += s * s;
      }
      const instantRms = Math.sqrt(sumSq / this.localTimeDomainBuf.length);
      if (instantRms < 0.015) return; // Ignore silence / quiet pauses
      // Analyser sits BEFORE masterUserGain, so AGC targets fixed reference loudness independent of manual slider!
      const targetPreFader = TARGET_LOUDNESS_RMS * DSP_REFERENCE_TRIM;
      const errRatio = targetPreFader / instantRms;
      const curGain = this.localAutoGain.gain.value || 1.0;
      // Gentle slow slew toward target loudness (zero pumping!)
      const nextGain = Math.min(2.2, Math.max(0.45, curGain * (1 + (errRatio - 1) * 0.14)));
      try {
        this.localAutoGain.gain.setTargetAtTime(nextGain, this.audioCtx.currentTime, 0.35);
      } catch {
        this.localAutoGain.gain.value = nextGain;
      }
    }, 220);
  }

  private stopLocalAgcLoop() {
    if (this.localAgcTimer !== null) {
      window.clearInterval(this.localAgcTimer);
      this.localAgcTimer = null;
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (!this.audioCtx) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.audioCtx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    // Post-compressor manual user volume fader -> speakers (ALWAYS responds smoothly 0%..100%!)
    if (!this.masterUserGain && this.audioCtx) {
      this.masterUserGain = this.audioCtx.createGain();
      this.masterUserGain.gain.value = this.getUserMasterGainValue();
      this.masterUserGain.connect(this.audioCtx.destination);
    }
    // Pre-fader analyser so equalizer & AGC stay accurate even when volume is turned low
    if (!this.analyser && this.audioCtx && this.masterUserGain) {
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.78;
      this.analyser.connect(this.masterUserGain);
    }
    // Studio Broadcast Loudness Compressor right before analyser & manual master fader
    if (!this.masterCompressor && this.audioCtx && this.analyser) {
      this.masterCompressor = this.audioCtx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -16;
      this.masterCompressor.knee.value = 12;
      this.masterCompressor.ratio.value = 4;
      this.masterCompressor.attack.value = 0.008;
      this.masterCompressor.release.value = 0.22;
      this.masterCompressor.connect(this.analyser);
    }
    if (!this.dspGain && this.audioCtx && this.masterCompressor) {
      this.dspGain = this.audioCtx.createGain();
      this.dspGain.gain.value = this.getPreCompressorDspTrim();
      this.dspGain.connect(this.masterCompressor);
    }
    return this.audioCtx;
  }

  private ensureLocalAnalyser() {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.masterCompressor) return;

    if (this.localSourceConnected) {
      this.setVocalRemoval(this.vocalRemovalEnabled);
      return;
    }

    try {
      const src = ctx.createMediaElementSource(this.localAudio);

      // Adaptive loudness leveling gain node for local MP3/WAV tracks
      this.localAutoGain = ctx.createGain();
      this.localAutoGain.gain.value = this.autoNormalize ? this.currentTrackLoudnessComp : 1.0;
      this.localAutoGain.connect(this.masterCompressor);

      this.normalGain = ctx.createGain();
      this.normalGain.gain.value = this.vocalRemovalEnabled ? 0 : 1;
      src.connect(this.normalGain);
      this.normalGain.connect(this.localAutoGain);

      // Real-time fallback vocal remover for local media element
      this.vocalCancelGain = ctx.createGain();
      this.vocalCancelGain.gain.value = this.vocalRemovalEnabled ? 1 : 0;

      const splitter = ctx.createChannelSplitter(2);
      src.connect(splitter);

      const leftGain = ctx.createGain();
      leftGain.gain.value = 0.92;
      const rightInvertGain = ctx.createGain();
      rightInvertGain.gain.value = -0.92;

      const sideBus = ctx.createGain();
      splitter.connect(leftGain, 0);
      splitter.connect(rightInvertGain, 1);
      leftGain.connect(sideBus);
      rightInvertGain.connect(sideBus);

      const sideHighPass = ctx.createBiquadFilter();
      sideHighPass.type = 'highpass';
      sideHighPass.frequency.value = 175;
      sideBus.connect(sideHighPass);
      sideHighPass.connect(this.vocalCancelGain);

      const bassLowPass = ctx.createBiquadFilter();
      bassLowPass.type = 'lowpass';
      bassLowPass.frequency.value = 170;
      const bassGain = ctx.createGain();
      bassGain.gain.value = 0.85;
      src.connect(bassLowPass);
      bassLowPass.connect(bassGain);
      bassGain.connect(this.vocalCancelGain);

      this.vocalCancelGain.connect(this.localAutoGain);
      this.localSourceConnected = true;
      this.localAudio.volume = 1.0;
    } catch {
      // Fallback gracefully without FFT graph
    }
  }

  private getDspCacheKey(track: Track, style: 'instrumental' | 'reverse'): string {
    const base =
      track.source === 'local' && track.localUrl
        ? `local:${track.localUrl}`
        : track.youtubeId
        ? `yt:${track.youtubeId}`
        : `meta:${track.artist.toLowerCase()}|${track.title.toLowerCase()}`;
    return `${base}::${style}`;
  }

  /**
   * Acquires the track's real PCM stereo audio and synthesizes the Reverse or Instrumental
   * AudioBuffer 100% locally via our Web Audio DSP engine. Cached per session.
   */
  public async precomputeDspTrack(
    track: Track,
    style: 'instrumental' | 'reverse',
    signal?: AbortSignal
  ): Promise<CachedDspBuffer | null> {
    const key = this.getDspCacheKey(track, style);
    const cached = this.processedBufferCache.get(key);
    if (cached) return cached;

    const inflight = this.processedInflight.get(key);
    if (inflight) return inflight;

    const ctx = this.ensureAudioContext();
    if (!ctx) return null;

    const task = (async (): Promise<CachedDspBuffer | null> => {
      const decoded = await fetchTrackPcmBuffer(ctx, track, signal);
      if (!decoded || signal?.aborted) return null;

      try {
        const processed =
          style === 'reverse'
            ? createReversedAudioBuffer(ctx, decoded.buffer)
            : await createInstrumentalAudioBufferAsync(ctx, decoded.buffer, signal);

        if (signal?.aborted) return null;
        const entry: CachedDspBuffer = {
          buffer: processed,
          isHighlightClip: decoded.isHighlightClip,
          origin: decoded.origin,
        };
        // Keep cache bounded
        if (this.processedBufferCache.size >= 16) {
          const oldest = this.processedBufferCache.keys().next().value;
          if (oldest) this.processedBufferCache.delete(oldest);
        }
        this.processedBufferCache.set(key, entry);
        return entry;
      } catch {
        return null;
      }
    })();

    this.processedInflight.set(key, task);
    try {
      return await task;
    } finally {
      this.processedInflight.delete(key);
    }
  }

  public hasPrecomputedDsp(track: Track, style: 'instrumental' | 'reverse'): boolean {
    return this.processedBufferCache.has(this.getDspCacheKey(track, style));
  }

  private stopDspSourceNode() {
    if (this.activeDspSource) {
      try {
        this.activeDspSource.onended = null;
        this.activeDspSource.stop();
        this.activeDspSource.disconnect();
      } catch {
        // ignore
      }
      this.activeDspSource = null;
    }
  }

  private stopReverseStepLoop() {
    if (this.reverseStepTimer !== null) {
      window.clearInterval(this.reverseStepTimer);
      this.reverseStepTimer = null;
    }
  }

  private startReverseStepLoop() {
    this.stopReverseStepLoop();
    if (!this.reverseStepActive || this.activeBackend !== 'youtube') return;

    this.reverseStepTimer = window.setInterval(() => {
      if (!this.reverseStepActive || this.activeBackend !== 'youtube' || !this.state.isPlaying) {
        this.stopReverseStepLoop();
        return;
      }
      if (!this.ytReady || !this.ytPlayer) return;
      try {
        const dur = this.getDuration();
        const wrapPoint = dur > 50 ? Math.max(40, Math.floor(dur * 0.65)) : 80;
        this.reverseStepCursorSec =
          this.reverseStepCursorSec > 4 ? this.reverseStepCursorSec - 2.6 : wrapPoint;
        this.ytPlayer.seekTo(this.reverseStepCursorSec, true);
      } catch {
        // ignore
      }
    }, 1700);
  }

  private startDspBufferAt(offsetSec: number) {
    const ctx = this.ensureAudioContext();
    const entry = this.activeDspEntry;
    if (!ctx || !entry || !this.dspGain) return;

    this.stopDspSourceNode();
    const buf = entry.buffer;
    const safeOffset = Math.max(0, Math.min(Math.max(0, buf.duration - 0.15), offsetSec));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // Loop short 30s highlight clips smoothly so the music never stops mid-round while players think
    src.loop = entry.isHighlightClip;
    src.connect(this.dspGain);
    this.dspGain.gain.value = this.getPreCompressorDspTrim();
    if (this.masterUserGain) {
      this.masterUserGain.gain.value = this.getUserMasterGainValue();
    }

    this.dspOffsetSec = safeOffset;
    this.dspStartedAtCtxTime = ctx.currentTime;
    this.activeDspSource = src;

    src.onended = () => {
      if (this.activeDspSource === src && !src.loop) {
        this.activeDspSource = null;
        this.dspOffsetSec = 0;
        this.emit({ isPlaying: false, isBuffering: false, currentTime: 0 });
      }
    };

    try {
      src.start(0, safeOffset);
      this.emit({
        isPlaying: true,
        isBuffering: false,
        error: null,
        currentTime: safeOffset,
        duration: buf.duration,
        dspActive: true,
        dspStyle: this.activePlayStyle,
      });
    } catch {
      this.emit({
        isPlaying: false,
        isBuffering: false,
        error: 'Clicca Play sull’Host per sbloccare l’audio elaborato.',
      });
    }
  }

  private loadWithProgramDsp(
    track: Track,
    style: 'instrumental' | 'reverse',
    startSec: number,
    autoPlay: boolean
  ) {
    this.dspAbortCtrl?.abort();
    const ctrl = new AbortController();
    this.dspAbortCtrl = ctrl;

    this.activeBackend = 'pcm_dsp';
    this.activeYoutubeVideoId = null;
    this.reverseStepActive = false;
    this.stopReverseStepLoop();
    this.stopDspSourceNode();
    this.localAudio.pause();
    try {
      if (this.ytReady && this.ytPlayer) this.ytPlayer.pauseVideo();
    } catch {
      // ignore
    }

    const seq = ++this.dspLoadSeq;

    // Fast path: if already precomputed in memory, start synchronously (0ms latency!)
    const cached = this.processedBufferCache.get(this.getDspCacheKey(track, style));
    if (cached) {
      this.activeDspEntry = cached;
      const effectiveStart = this.computeDspStartOffset(cached, startSec, style);
      this.dspOffsetSec = effectiveStart;
      this.emit({
        duration: cached.buffer.duration,
        currentTime: effectiveStart,
        isBuffering: false,
        dspActive: true,
        dspStyle: style,
      });
      if (autoPlay) {
        this.startDspBufferAt(effectiveStart);
      } else {
        this.emit({ isPlaying: false, isBuffering: false });
      }
      return;
    }

    this.activeDspEntry = null;
    this.emit({ isBuffering: true, error: null, dspActive: true, dspStyle: style });

    void this.precomputeDspTrack(track, style, ctrl.signal).then((entry) => {
      if (seq !== this.dspLoadSeq || this.activeBackend !== 'pcm_dsp' || ctrl.signal.aborted) return;

      if (!entry) {
        // Graceful fallback if audio stream could not be acquired for this specific track
        if (track.source === 'local' && track.localUrl) {
          this.loadLocalUrl(track.localUrl, startSec, autoPlay, style === 'instrumental');
          return;
        }
        if (track.youtubeId) {
          this.loadYouTubeById(track.youtubeId, startSec, autoPlay, style === 'reverse');
          return;
        }
        this.emit({
          isPlaying: false,
          isBuffering: false,
          dspActive: false,
          error: 'Impossibile decodificare l’audio del brano.',
        });
        return;
      }

      this.activeDspEntry = entry;
      const effectiveStart = this.computeDspStartOffset(entry, startSec, style);
      this.dspOffsetSec = effectiveStart;
      this.emit({
        duration: entry.buffer.duration,
        currentTime: effectiveStart,
        isBuffering: false,
        dspActive: true,
        dspStyle: style,
      });

      if (autoPlay) {
        this.startDspBufferAt(effectiveStart);
      } else {
        this.emit({ isPlaying: false, isBuffering: false });
      }
    });
  }

  private computeDspStartOffset(
    entry: CachedDspBuffer,
    requestedStartSec: number,
    style: 'instrumental' | 'reverse'
  ): number {
    const dur = entry.buffer.duration;
    if (entry.isHighlightClip) {
      // 30s studio highlight clip is already centered on the recognizable chorus/hook: start at 0s
      // (unless user explicitly scrubbed inside the 0..dur-3s window)
      return requestedStartSec > 0 && requestedStartSec < dur - 3 ? requestedStartSec : 0;
    }
    if (style === 'reverse' && requestedStartSec > 0 && requestedStartSec < dur - 2) {
      // Map forward cue point to corresponding reversed position if full track
      return Math.max(0, Math.min(dur - 2, dur - requestedStartSec));
    }
    return Math.max(0, Math.min(Math.max(0, dur - 2), requestedStartSec));
  }

  public mountYouTubeContainer(container: HTMLElement | null) {
    if (!container) return;
    if (this.ytContainer === container && (this.ytPlayer || this.ytInitPromise)) {
      return;
    }
    this.ytContainer = container;
    this.initYouTubePlayer(container);
  }

  private initYouTubePlayer(container: HTMLElement) {
    this.ytInitPromise = loadYouTubeIframeAPI()
      .then((YT) => {
        if (this.ytPlayer) return;
        container.innerHTML = '';
        const mountEl = document.createElement('div');
        mountEl.style.width = '100%';
        mountEl.style.height = '100%';
        container.appendChild(mountEl);

        this.ytPlayer = new YT.Player(mountEl, {
          width: '100%',
          height: '100%',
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
              this.ytReady = true;
              const ytVol = this.getEffectiveYoutubeVolume();
              if (ytVol <= 0) {
                e.target.setVolume(0);
                e.target.mute();
              } else {
                e.target.unMute();
                e.target.setVolume(ytVol);
              }
              if (this.pendingYtCommand) {
                const cmd = this.pendingYtCommand;
                this.pendingYtCommand = null;
                cmd();
              }
            },
            onStateChange: (e) => {
              if (this.activeBackend !== 'youtube') return;
              const S = YT.PlayerState;
              const dur = this.getDuration();
              if (e.data === S.PLAYING) {
                this.emit({
                  isPlaying: true,
                  isBuffering: false,
                  error: null,
                  currentTime: this.getCurrentTime(),
                  ...(dur > 0 ? { duration: dur } : {}),
                });
                if (this.reverseStepActive) {
                  this.startReverseStepLoop();
                }
              } else if (e.data === S.BUFFERING) {
                this.emit({ isBuffering: true });
              } else if (e.data === S.PAUSED || e.data === S.ENDED || e.data === S.CUED) {
                this.stopReverseStepLoop();
                this.emit({
                  isPlaying: false,
                  isBuffering: false,
                  currentTime: this.getCurrentTime(),
                  ...(dur > 0 ? { duration: dur } : {}),
                });
              }
            },
            onError: (e) => {
              if (this.activeBackend !== 'youtube') return;
              this.emit({
                isPlaying: false,
                isBuffering: false,
                error: describeYouTubeError(e.data),
              });
            },
          },
        });
      })
      .catch((err) => {
        this.emit({
          isPlaying: false,
          isBuffering: false,
          error: err instanceof Error ? err.message : 'Errore inizializzazione YouTube',
        });
      });
  }

  private runWhenYtReady(fn: () => void) {
    if (this.ytReady && this.ytPlayer) {
      fn();
    } else {
      this.pendingYtCommand = fn;
      if (!this.ytInitPromise && this.ytContainer) {
        this.initYouTubePlayer(this.ytContainer);
      }
    }
  }

  private loadLocalUrl(url: string, startSec: number, autoPlay: boolean, vocalRemoval: boolean) {
    this.dspAbortCtrl?.abort();
    this.dspLoadSeq += 1;
    this.stopDspSourceNode();
    this.reverseStepActive = false;
    this.stopReverseStepLoop();

    this.activeBackend = 'local';
    this.activeYoutubeVideoId = null;
    try {
      if (this.ytReady && this.ytPlayer) {
        this.ytPlayer.pauseVideo();
      }
    } catch {
      // ignore
    }

    this.setVocalRemoval(vocalRemoval);
    this.ensureLocalAnalyser();
    this.applyNormalizedOutputVolume();
    if (this.autoNormalize) this.startLocalAgcLoop();
    const needsLoad = this.localAudio.src !== url;
    if (needsLoad) {
      this.localAudio.src = url;
      this.localAudio.load();
    }

    const seekAndPlay = () => {
      try {
        this.localAudio.currentTime = startSec;
      } catch {
        // ignore if duration unknown
      }
      if (autoPlay) {
        this.localAudio.play().catch(() => {
          this.emit({
            isPlaying: false,
            isBuffering: false,
            error: 'Clicca Play sull’Host per sbloccare l’audio del browser.',
          });
        });
      } else {
        this.localAudio.pause();
        this.emit({ isPlaying: false, isBuffering: false });
      }
    };

    if (this.localAudio.readyState >= 1 && !needsLoad) {
      seekAndPlay();
    } else {
      const onMeta = () => {
        this.localAudio.removeEventListener('loadedmetadata', onMeta);
        seekAndPlay();
      };
      this.localAudio.addEventListener('loadedmetadata', onMeta);
    }
  }

  private loadYouTubeById(videoId: string, startSeconds: number, autoPlay: boolean, reverseStep = false) {
    this.dspAbortCtrl?.abort();
    this.dspLoadSeq += 1;
    this.stopDspSourceNode();
    this.stopReverseStepLoop();

    this.activeBackend = 'youtube';
    this.activeYoutubeVideoId = videoId;
    this.reverseStepActive = reverseStep;
    const effectiveStart = reverseStep ? Math.max(45, startSeconds || 60) : startSeconds;
    this.reverseStepCursorSec = effectiveStart;

    this.localAudio.pause();
    this.setVocalRemoval(false);

    this.runWhenYtReady(() => {
      if (!this.ytPlayer) return;
      const ytVol = this.getEffectiveYoutubeVolume();
      if (ytVol <= 0) {
        this.ytPlayer.setVolume(0);
        this.ytPlayer.mute();
      } else {
        this.ytPlayer.unMute();
        this.ytPlayer.setVolume(ytVol);
      }
      if (autoPlay) {
        this.ytPlayer.loadVideoById({ videoId, startSeconds: effectiveStart });
      } else {
        this.ytPlayer.cueVideoById({ videoId, startSeconds: effectiveStart });
        this.emit({ isPlaying: false, isBuffering: false });
      }
    });
  }

  public loadTrack(track: Track, autoPlay: boolean, options?: LoadTrackOptions) {
    this.currentTrack = track;
    const playStyle: TrackPlayStyle =
      options?.playStyle ?? (options?.instrumental ? 'instrumental' : 'normal');
    this.activePlayStyle = playStyle;
    const startSec = Math.max(0, options?.startOverrideSec ?? track.startTime ?? 0);

    this.emit({
      error: null,
      source: track.source,
      isBuffering: autoPlay,
      currentTime: startSec,
      duration: track.durationSec && track.durationSec > 0 ? track.durationSec : 0,
      dspActive: playStyle !== 'normal',
      dspStyle: playStyle,
    });

    if (track.source === 'local' && !track.localUrl) {
      this.emit({
        isPlaying: false,
        isBuffering: false,
        dspActive: false,
        error: 'File locale mancante (ricarica il file dal PC nella scaletta).',
      });
      return;
    }

    // Program-Generated DSP for BOTH Reverse and Instrumental (Local MP3/WAV AND YouTube!)
    if (playStyle === 'reverse' || playStyle === 'instrumental') {
      this.loadWithProgramDsp(track, playStyle, startSec, autoPlay);
      return;
    }

    // Normal Forward Playback (original track / Reveal video) — calibrate loudness automatically!
    this.calibrateTrackLoudnessAsync(track);

    if (track.source === 'local' && track.localUrl) {
      this.loadLocalUrl(track.localUrl, startSec, autoPlay, false);
      return;
    }

    if (!track.youtubeId) {
      this.emit({ isPlaying: false, isBuffering: false, dspActive: false, error: 'ID YouTube mancante.' });
      return;
    }
    this.loadYouTubeById(track.youtubeId, startSec, autoPlay, false);
  }

  public play() {
    if (!this.currentTrack) return;
    if (this.activeBackend === 'pcm_dsp') {
      if (this.activeDspEntry) {
        this.startDspBufferAt(this.dspOffsetSec);
      } else if (this.activePlayStyle === 'reverse' || this.activePlayStyle === 'instrumental') {
        this.loadWithProgramDsp(this.currentTrack, this.activePlayStyle, this.dspOffsetSec, true);
      }
      return;
    }
    if (this.activeBackend === 'local') {
      this.ensureLocalAnalyser();
      this.applyNormalizedOutputVolume();
      if (this.autoNormalize) this.startLocalAgcLoop();
      this.localAudio.play().catch(() => {
        this.emit({ error: 'Interazione richiesta dal browser: ripremi Play.' });
      });
    } else {
      this.runWhenYtReady(() => {
        const ytVol = this.getEffectiveYoutubeVolume();
        if (ytVol <= 0) {
          this.ytPlayer?.setVolume(0);
          this.ytPlayer?.mute();
        } else {
          this.ytPlayer?.unMute();
          this.ytPlayer?.setVolume(ytVol);
        }
        this.ytPlayer?.playVideo();
      });
    }
  }

  public pause() {
    const pos = this.getCurrentTime();
    this.stopReverseStepLoop();
    this.stopLocalAgcLoop();
    if (this.activeBackend === 'pcm_dsp') {
      this.dspOffsetSec = pos;
      this.stopDspSourceNode();
    } else if (this.activeBackend === 'local') {
      this.localAudio.pause();
    } else if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.pauseVideo();
      } catch {
        // ignore
      }
    }
    this.emit({ isPlaying: false, isBuffering: false, currentTime: pos });
  }

  public getDuration(): number {
    if (this.activeBackend === 'pcm_dsp') {
      return this.activeDspEntry?.buffer.duration || this.currentTrack?.durationSec || 0;
    }
    if (this.activeBackend === 'local') {
      return Number.isFinite(this.localAudio.duration) && this.localAudio.duration > 0
        ? this.localAudio.duration
        : this.currentTrack?.durationSec || 0;
    }
    if (this.activeBackend === 'youtube' && this.ytReady && this.ytPlayer) {
      try {
        const d = this.ytPlayer.getDuration?.();
        if (typeof d === 'number' && Number.isFinite(d) && d > 0) return d;
      } catch {
        // ignore
      }
    }
    return this.currentTrack?.durationSec || 0;
  }

  public seekTo(
    seconds: number,
    fallbackTrack?: Track | null,
    options?: { playStyle?: TrackPlayStyle; instrumental?: boolean }
  ) {
    if (!this.currentTrack && fallbackTrack) {
      this.loadTrack(fallbackTrack, false, {
        playStyle: options?.playStyle ?? (options?.instrumental ? 'instrumental' : 'normal'),
      });
    }
    const track = this.currentTrack;
    if (!track) return;

    const dur = this.getDuration();
    const maxSec = dur > 2 ? dur - 0.5 : 3600;
    const safeSec = Math.max(0, Math.min(maxSec, seconds));
    const wasPlaying = this.state.isPlaying;

    if (this.activeBackend === 'pcm_dsp') {
      this.dspOffsetSec = safeSec;
      if (wasPlaying && this.activeDspEntry) {
        this.startDspBufferAt(safeSec);
      } else {
        this.emit({ currentTime: safeSec, ...(dur > 0 ? { duration: dur } : {}) });
      }
      return;
    }

    if (this.activeBackend === 'local') {
      try {
        this.localAudio.currentTime = safeSec;
      } catch {
        // ignore
      }
      this.emit({ currentTime: safeSec, ...(dur > 0 ? { duration: dur } : {}) });
      return;
    }

    const activeVid = this.activeYoutubeVideoId || track.youtubeId;
    if (activeVid) {
      this.reverseStepCursorSec = safeSec;
      this.runWhenYtReady(() => {
        if (!this.ytPlayer) return;
        try {
          if (wasPlaying) {
            this.ytPlayer.seekTo(safeSec, true);
          } else {
            this.ytPlayer.cueVideoById({ videoId: activeVid, startSeconds: Math.floor(safeSec) });
          }
        } catch {
          // ignore
        }
      });
      this.emit({ currentTime: safeSec, ...(dur > 0 ? { duration: dur } : {}) });
    }
  }

  public getCurrentTime(): number {
    if (this.activeBackend === 'pcm_dsp') {
      const dur = this.activeDspEntry?.buffer.duration ?? 0;
      if (this.activeDspSource && this.audioCtx && this.state.isPlaying) {
        const elapsed = Math.max(0, this.audioCtx.currentTime - this.dspStartedAtCtxTime);
        const raw = this.dspOffsetSec + elapsed;
        if (dur > 0) {
          return this.activeDspSource.loop ? raw % dur : Math.min(dur, raw);
        }
        return raw;
      }
      return this.dspOffsetSec;
    }
    if (this.activeBackend === 'local') {
      return Number.isFinite(this.localAudio.currentTime) ? this.localAudio.currentTime : 0;
    }
    if (this.activeBackend === 'youtube' && this.ytReady && this.ytPlayer) {
      try {
        const t = this.ytPlayer.getCurrentTime();
        return Number.isFinite(t) ? t : 0;
      } catch {
        return 0;
      }
    }
    return 0;
  }

  public restart() {
    if (!this.currentTrack) return;
    this.loadTrack(this.currentTrack, true, { playStyle: this.activePlayStyle });
  }

  public stopAll() {
    this.dspAbortCtrl?.abort();
    this.dspLoadSeq += 1;
    this.stopDspSourceNode();
    this.stopReverseStepLoop();
    this.stopLocalAgcLoop();
    this.reverseStepActive = false;
    this.localAudio.pause();
    try {
      if (this.ytReady && this.ytPlayer) {
        this.ytPlayer.stopVideo();
      }
    } catch {
      // ignore
    }
    this.emit({ isPlaying: false, isBuffering: false, error: null });
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(100, vol));
    this.applyNormalizedOutputVolume();
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if ((this.activeBackend === 'local' || this.activeBackend === 'pcm_dsp') && this.analyser) {
      this.analyser.getByteFrequencyData(target);
      return true;
    }
    return false;
  }

  public destroy() {
    this.stopAll();
    try {
      this.ytPlayer?.destroy();
    } catch {
      // ignore
    }
    this.ytPlayer = null;
    this.ytReady = false;
    this.ytInitPromise = null;
    this.processedBufferCache.clear();
    this.processedInflight.clear();
    this.listeners.clear();
  }
}

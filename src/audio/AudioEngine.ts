import type { Track, TrackPlayStyle } from '../types/game';
import { describeYouTubeError, loadYouTubeIframeAPI, type YTPlayer } from './youtube';

export interface AudioEngineState {
  isPlaying: boolean;
  isBuffering: boolean;
  error: string | null;
  currentTime: number;
  duration: number;
  source: 'local' | 'youtube' | null;
}

type StateListener = (state: AudioEngineState) => void;

export interface LoadTrackOptions {
  playStyle?: TrackPlayStyle;
  /** Backwards-compatible alias for playStyle: 'instrumental' */
  instrumental?: boolean;
  startOverrideSec?: number;
}

export class AudioEngine {
  private localAudio: HTMLAudioElement;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private normalGain: GainNode | null = null;
  private vocalCancelGain: GainNode | null = null;
  private reverseGain: GainNode | null = null;
  private vocalRemovalEnabled = false;
  private localSourceConnected = false;

  // True PCM Reverse engine (Web Audio AudioBufferSourceNode) for local MP3/WAV tracks
  private reversedBufferCache = new Map<string, AudioBuffer>();
  private activeReverseBuffer: AudioBuffer | null = null;
  private activeReverseSource: AudioBufferSourceNode | null = null;
  private reverseOffsetSec = 0;
  private reverseStartedAtCtxTime = 0;
  private reverseLoadSeq = 0;

  // YouTube IFrame Player + Reverse-Step fallback timer
  private ytPlayer: YTPlayer | null = null;
  private ytReady = false;
  private ytInitPromise: Promise<void> | null = null;
  private pendingYtCommand: (() => void) | null = null;
  private ytContainer: HTMLElement | null = null;
  private reverseStepTimer: number | null = null;
  private reverseStepActive = false;
  private reverseStepCursorSec = 60;

  private currentTrack: Track | null = null;
  private activeBackend: 'local' | 'local_reverse' | 'youtube' | null = null;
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
    if (!this.analyser && this.audioCtx) {
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.78;
      this.analyser.connect(this.audioCtx.destination);
    }
    if (!this.reverseGain && this.audioCtx && this.analyser) {
      this.reverseGain = this.audioCtx.createGain();
      this.reverseGain.gain.value = this.volume / 100;
      this.reverseGain.connect(this.analyser);
    }
    return this.audioCtx;
  }

  private ensureLocalAnalyser() {
    const ctx = this.ensureAudioContext();
    if (!ctx || !this.analyser) return;

    if (this.localSourceConnected) {
      this.setVocalRemoval(this.vocalRemovalEnabled);
      return;
    }

    try {
      const src = ctx.createMediaElementSource(this.localAudio);

      // Path 1: Normal untouched stereo playback
      this.normalGain = ctx.createGain();
      this.normalGain.gain.value = this.vocalRemovalEnabled ? 0 : 1;
      src.connect(this.normalGain);
      this.normalGain.connect(this.analyser);

      // Path 2: Real-time Bass-Preserved Mid-Side Vocal Remover DSP (L - R above 170Hz + low-passed bass below 165Hz)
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
      sideHighPass.frequency.value = 170;
      sideBus.connect(sideHighPass);
      sideHighPass.connect(this.vocalCancelGain);

      // Preserve kick & bassline below 165Hz so the instrumental stays punchy
      const bassLowPass = ctx.createBiquadFilter();
      bassLowPass.type = 'lowpass';
      bassLowPass.frequency.value = 165;
      const bassGain = ctx.createGain();
      bassGain.gain.value = 0.78;
      src.connect(bassLowPass);
      bassLowPass.connect(bassGain);
      bassGain.connect(this.vocalCancelGain);

      this.vocalCancelGain.connect(this.analyser);
      this.localSourceConnected = true;
    } catch {
      // Fallback gracefully without FFT/DSP graph
    }
  }

  private stopReverseSourceNode() {
    if (this.activeReverseSource) {
      try {
        this.activeReverseSource.onended = null;
        this.activeReverseSource.stop();
        this.activeReverseSource.disconnect();
      } catch {
        // ignore
      }
      this.activeReverseSource = null;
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

  private async getOrBuildReversedBuffer(url: string): Promise<AudioBuffer | null> {
    const cached = this.reversedBufferCache.get(url);
    if (cached) return cached;

    const ctx = this.ensureAudioContext();
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr);

      const rev = ctx.createBuffer(decoded.numberOfChannels, decoded.length, decoded.sampleRate);
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        const srcData = decoded.getChannelData(ch);
        const dstData = rev.getChannelData(ch);
        const len = srcData.length;
        for (let i = 0; i < len; i++) {
          dstData[i] = srcData[len - 1 - i];
        }
      }
      this.reversedBufferCache.set(url, rev);
      return rev;
    } catch {
      return null;
    }
  }

  private startReverseBufferAt(offsetSec: number) {
    const ctx = this.ensureAudioContext();
    const buf = this.activeReverseBuffer;
    if (!ctx || !buf || !this.reverseGain) return;

    this.stopReverseSourceNode();
    const safeOffset = Math.max(0, Math.min(Math.max(0, buf.duration - 0.1), offsetSec));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.reverseGain);
    this.reverseGain.gain.value = this.volume / 100;

    this.reverseOffsetSec = safeOffset;
    this.reverseStartedAtCtxTime = ctx.currentTime;
    this.activeReverseSource = src;

    src.onended = () => {
      if (this.activeReverseSource === src) {
        this.activeReverseSource = null;
        this.reverseOffsetSec = 0;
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
      });
    } catch {
      this.emit({
        isPlaying: false,
        isBuffering: false,
        error: 'Clicca Play sull’Host per sbloccare l’audio reverse.',
      });
    }
  }

  private loadLocalReversed(url: string, startSec: number, autoPlay: boolean) {
    this.activeBackend = 'local_reverse';
    this.activeYoutubeVideoId = null;
    this.reverseStepActive = false;
    this.stopReverseStepLoop();
    this.stopReverseSourceNode();
    this.localAudio.pause();
    try {
      if (this.ytReady && this.ytPlayer) this.ytPlayer.pauseVideo();
    } catch {
      // ignore
    }

    const seq = ++this.reverseLoadSeq;
    this.emit({ isBuffering: true, error: null });

    void this.getOrBuildReversedBuffer(url).then((buf) => {
      if (seq !== this.reverseLoadSeq || this.activeBackend !== 'local_reverse') return;
      if (!buf) {
        // Fallback to normal local playback if decode failed
        this.loadLocalUrl(url, startSec, autoPlay, false);
        return;
      }
      this.activeReverseBuffer = buf;
      const clampedStart = Math.max(0, Math.min(Math.max(0, buf.duration - 1), startSec));
      this.reverseOffsetSec = clampedStart;
      this.emit({ duration: buf.duration, currentTime: clampedStart, isBuffering: false });
      if (autoPlay) {
        this.startReverseBufferAt(clampedStart);
      } else {
        this.emit({ isPlaying: false, isBuffering: false });
      }
    });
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
              e.target.setVolume(this.volume);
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
              // If an auto-extracted instrumental/reverse YouTube video has embed blocked, fall back smoothly to original video!
              if (
                this.activePlayStyle !== 'normal' &&
                this.currentTrack?.youtubeId &&
                this.activeYoutubeVideoId &&
                this.activeYoutubeVideoId !== this.currentTrack.youtubeId
              ) {
                const useStep = this.activePlayStyle === 'reverse';
                this.loadYouTubeById(
                  this.currentTrack.youtubeId,
                  Math.max(0, this.currentTrack.startTime || 0),
                  true,
                  useStep
                );
                return;
              }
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
    this.reverseLoadSeq += 1;
    this.stopReverseSourceNode();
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
    this.reverseLoadSeq += 1;
    this.stopReverseSourceNode();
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
      this.ytPlayer.unMute();
      this.ytPlayer.setVolume(this.volume);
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
    });

    if (track.source === 'local') {
      if (!track.localUrl) {
        this.emit({
          isPlaying: false,
          isBuffering: false,
          error: 'File locale mancante (ricarica il file dal PC nella scaletta).',
        });
        return;
      }
      if (playStyle === 'reverse') {
        this.loadLocalReversed(track.localUrl, startSec, autoPlay);
        return;
      }
      this.loadLocalUrl(track.localUrl, startSec, autoPlay, playStyle === 'instrumental');
      return;
    }

    // YouTube track routing by playStyle
    if (playStyle === 'instrumental' && track.instrumentalYoutubeId) {
      this.loadYouTubeById(track.instrumentalYoutubeId, startSec, autoPlay, false);
      return;
    }

    if (playStyle === 'reverse') {
      if (track.reverseYoutubeId) {
        this.loadYouTubeById(track.reverseYoutubeId, startSec, autoPlay, false);
        return;
      }
      if (track.youtubeId) {
        // Automatic rhythmic Reverse-Step fallback when no reversed upload exists on YouTube
        this.loadYouTubeById(track.youtubeId, startSec, autoPlay, true);
        return;
      }
    }

    if (!track.youtubeId) {
      this.emit({ isPlaying: false, isBuffering: false, error: 'ID YouTube mancante.' });
      return;
    }
    this.loadYouTubeById(track.youtubeId, startSec, autoPlay, false);
  }

  public play() {
    if (!this.currentTrack) return;
    if (this.activeBackend === 'local_reverse') {
      if (this.activeReverseBuffer) {
        this.startReverseBufferAt(this.reverseOffsetSec);
      } else if (this.currentTrack.localUrl) {
        this.loadLocalReversed(this.currentTrack.localUrl, this.reverseOffsetSec, true);
      }
      return;
    }
    if (this.activeBackend === 'local') {
      this.ensureLocalAnalyser();
      this.localAudio.play().catch(() => {
        this.emit({ error: 'Interazione richiesta dal browser: ripremi Play.' });
      });
    } else {
      this.runWhenYtReady(() => {
        this.ytPlayer?.unMute();
        this.ytPlayer?.setVolume(this.volume);
        this.ytPlayer?.playVideo();
      });
    }
  }

  public pause() {
    const pos = this.getCurrentTime();
    this.stopReverseStepLoop();
    if (this.activeBackend === 'local_reverse') {
      this.reverseOffsetSec = pos;
      this.stopReverseSourceNode();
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
    if (this.activeBackend === 'local_reverse') {
      return this.activeReverseBuffer?.duration || this.currentTrack?.durationSec || 0;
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

  public seekTo(seconds: number, fallbackTrack?: Track | null, options?: { playStyle?: TrackPlayStyle; instrumental?: boolean }) {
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

    if (this.activeBackend === 'local_reverse') {
      this.reverseOffsetSec = safeSec;
      if (wasPlaying && this.activeReverseBuffer) {
        this.startReverseBufferAt(safeSec);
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
    if (this.activeBackend === 'local_reverse') {
      if (this.activeReverseSource && this.audioCtx && this.state.isPlaying) {
        const elapsed = Math.max(0, this.audioCtx.currentTime - this.reverseStartedAtCtxTime);
        const dur = this.activeReverseBuffer?.duration ?? 0;
        return dur > 0 ? Math.min(dur, this.reverseOffsetSec + elapsed) : this.reverseOffsetSec + elapsed;
      }
      return this.reverseOffsetSec;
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
    this.reverseLoadSeq += 1;
    this.stopReverseSourceNode();
    this.stopReverseStepLoop();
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
    this.localAudio.volume = this.volume / 100;
    if (this.reverseGain) {
      this.reverseGain.gain.value = this.volume / 100;
    }
    try {
      if (this.ytReady && this.ytPlayer) {
        this.ytPlayer.setVolume(this.volume);
      }
    } catch {
      // ignore
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  /** Populates frequency bins when playing local / reversed PCM audio; returns false for YouTube/idle */
  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if ((this.activeBackend === 'local' || this.activeBackend === 'local_reverse') && this.analyser && this.state.isPlaying) {
      this.analyser.getByteFrequencyData(target);
      return true;
    }
    return false;
  }

  public destroy() {
    this.stopAll();
    this.reversedBufferCache.clear();
    try {
      this.ytPlayer?.destroy();
    } catch {
      // ignore
    }
    this.ytPlayer = null;
    this.ytReady = false;
    this.listeners.clear();
  }
}

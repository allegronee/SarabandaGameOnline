import type { Track } from '../types/game';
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

export class AudioEngine {
  private localAudio: HTMLAudioElement;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private localSourceConnected = false;

  private ytPlayer: YTPlayer | null = null;
  private ytReady = false;
  private ytInitPromise: Promise<void> | null = null;
  private pendingYtCommand: (() => void) | null = null;
  private ytContainer: HTMLElement | null = null;

  private currentTrack: Track | null = null;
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
      if (this.currentTrack?.source !== 'local') return;
      const dur = this.getDuration();
      if (dur > 0) this.emit({ duration: dur });
    });
    this.localAudio.addEventListener('playing', () => {
      if (this.currentTrack?.source !== 'local') return;
      this.emit({
        isPlaying: true,
        isBuffering: false,
        error: null,
        currentTime: this.getCurrentTime(),
        duration: this.getDuration(),
      });
    });
    this.localAudio.addEventListener('pause', () => {
      if (this.currentTrack?.source !== 'local') return;
      this.emit({
        isPlaying: false,
        isBuffering: false,
        currentTime: this.getCurrentTime(),
        duration: this.getDuration(),
      });
    });
    this.localAudio.addEventListener('waiting', () => {
      if (this.currentTrack?.source !== 'local') return;
      this.emit({ isBuffering: true });
    });
    this.localAudio.addEventListener('ended', () => {
      if (this.currentTrack?.source !== 'local') return;
      this.emit({ isPlaying: false, isBuffering: false });
    });
    this.localAudio.addEventListener('error', () => {
      if (this.currentTrack?.source !== 'local') return;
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

  private ensureLocalAnalyser() {
    if (this.localSourceConnected) {
      if (this.audioCtx?.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx();
      const src = this.audioCtx.createMediaElementSource(this.localAudio);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.78;
      src.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.localSourceConnected = true;
    } catch {
      // Fallback gracefully without FFT analyser
    }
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
              if (this.currentTrack?.source !== 'youtube') return;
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
              } else if (e.data === S.BUFFERING) {
                this.emit({ isBuffering: true });
              } else if (e.data === S.PAUSED || e.data === S.ENDED || e.data === S.CUED) {
                this.emit({
                  isPlaying: false,
                  isBuffering: false,
                  currentTime: this.getCurrentTime(),
                  ...(dur > 0 ? { duration: dur } : {}),
                });
              }
            },
            onError: (e) => {
              if (this.currentTrack?.source !== 'youtube') return;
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

  public loadTrack(track: Track, autoPlay: boolean) {
    this.currentTrack = track;
    this.emit({
      error: null,
      source: track.source,
      isBuffering: autoPlay,
      currentTime: Math.max(0, track.startTime || 0),
      duration: track.durationSec && track.durationSec > 0 ? track.durationSec : 0,
    });

    if (track.source === 'local') {
      // Silence YouTube
      try {
        if (this.ytReady && this.ytPlayer) {
          this.ytPlayer.pauseVideo();
        }
      } catch {
        // ignore
      }

      if (!track.localUrl) {
        this.emit({
          isPlaying: false,
          isBuffering: false,
          error: 'File locale mancante (ricarica il file dal PC nella scaletta).',
        });
        return;
      }

      this.ensureLocalAnalyser();
      const needsLoad = this.localAudio.src !== track.localUrl;
      if (needsLoad) {
        this.localAudio.src = track.localUrl;
        this.localAudio.load();
      }

      const startSec = Math.max(0, track.startTime || 0);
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

      if (this.localAudio.readyState >= 1) {
        seekAndPlay();
      } else {
        const onMeta = () => {
          this.localAudio.removeEventListener('loadedmetadata', onMeta);
          seekAndPlay();
        };
        this.localAudio.addEventListener('loadedmetadata', onMeta);
      }
      return;
    }

    // YouTube track
    this.localAudio.pause();
    if (!track.youtubeId) {
      this.emit({ isPlaying: false, isBuffering: false, error: 'ID YouTube mancante.' });
      return;
    }

    const videoId = track.youtubeId;
    const startSeconds = Math.max(0, track.startTime || 0);

    this.runWhenYtReady(() => {
      if (!this.ytPlayer) return;
      this.ytPlayer.unMute();
      this.ytPlayer.setVolume(this.volume);
      if (autoPlay) {
        this.ytPlayer.loadVideoById({ videoId, startSeconds });
      } else {
        this.ytPlayer.cueVideoById({ videoId, startSeconds });
        this.emit({ isPlaying: false, isBuffering: false });
      }
    });
  }

  public play() {
    if (!this.currentTrack) return;
    if (this.currentTrack.source === 'local') {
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
    if (this.currentTrack?.source === 'local') {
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
    if (this.currentTrack?.source === 'local') {
      return Number.isFinite(this.localAudio.duration) && this.localAudio.duration > 0
        ? this.localAudio.duration
        : this.currentTrack.durationSec || 0;
    }
    if (this.currentTrack?.source === 'youtube' && this.ytReady && this.ytPlayer) {
      try {
        const d = this.ytPlayer.getDuration?.();
        if (typeof d === 'number' && Number.isFinite(d) && d > 0) return d;
      } catch {
        // ignore
      }
    }
    return this.currentTrack?.durationSec || 0;
  }

  public seekTo(seconds: number, fallbackTrack?: Track | null) {
    if (!this.currentTrack && fallbackTrack) {
      this.loadTrack(fallbackTrack, false);
    }
    const track = this.currentTrack;
    if (!track) return;

    const dur = this.getDuration();
    const maxSec = dur > 2 ? dur - 0.5 : 3600;
    const safeSec = Math.max(0, Math.min(maxSec, seconds));
    const wasPlaying = this.state.isPlaying;

    if (track.source === 'local') {
      try {
        this.localAudio.currentTime = safeSec;
      } catch {
        // ignore if metadata not yet loaded
      }
      this.emit({ currentTime: safeSec, ...(dur > 0 ? { duration: dur } : {}) });
      return;
    }

    if (track.source === 'youtube' && track.youtubeId) {
      const videoId = track.youtubeId;
      this.runWhenYtReady(() => {
        if (!this.ytPlayer) return;
        try {
          if (wasPlaying) {
            this.ytPlayer.seekTo(safeSec, true);
          } else {
            // Re-cue at the new timestamp when paused so YouTube never accidentally auto-resumes during buzz/pause
            this.ytPlayer.cueVideoById({ videoId, startSeconds: Math.floor(safeSec) });
          }
        } catch {
          // ignore
        }
      });
      this.emit({ currentTime: safeSec, ...(dur > 0 ? { duration: dur } : {}) });
    }
  }

  public getCurrentTime(): number {
    if (this.currentTrack?.source === 'local') {
      return Number.isFinite(this.localAudio.currentTime) ? this.localAudio.currentTime : 0;
    }
    if (this.currentTrack?.source === 'youtube' && this.ytReady && this.ytPlayer) {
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
    this.loadTrack(this.currentTrack, true);
  }

  public stopAll() {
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

  /** Populates frequency bins when playing local audio; returns false for YouTube/idle */
  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (this.currentTrack?.source === 'local' && this.analyser && this.state.isPlaying) {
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
    this.listeners.clear();
  }
}

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  describeYouTubeError,
  isYouTubeEmbedBlockedCode,
  loadYouTubeIframeAPI,
  type YTPlayer,
} from '../audio/youtube';
import type { PlaybackRate } from '../types/game';

export interface YouTubeOfficialPlayerHandle {
  /** Must be called from an explicit user click to satisfy mobile autoplay policies */
  playFromUserGesture: (startSec?: number, rate?: PlaybackRate) => void;
  pause: () => void;
  stop: () => void;
  seekTo: (seconds: number) => void;
  setPlaybackRate: (rate: PlaybackRate) => void;
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  /** Resets speed to 1x BEFORE continuing playback on REVEAL */
  resetSpeedForReveal: (continuePlaying: boolean) => number;
  getCurrentTime: () => number;
  getDuration: () => number;
}

interface YouTubeOfficialPlayerProps {
  /** Official 11-character YouTube video ID */
  videoId: string;
  /** Initial start seconds when cued/loaded */
  startSeconds?: number;
  /** Playback rate during guessing (0.5 | 0.75 | 1 | 1.25 | 1.5 | 2). Always 1 on Reveal! */
  playbackRate?: PlaybackRate;
  /** Optional clip duration limit in seconds — monitored strictly ONLY while YT.PlayerState.PLAYING */
  durationSeconds?: number;
  /** Whether to auto-play upon mount (used ONLY for muted Reveal TV sync or after explicit user click) */
  autoPlay?: boolean;
  /** Start muted (required for TV Reveal when Regia remains the uninterrupted audio source) */
  muted?: boolean;
  /** Initial volume 0..100 */
  volume?: number;
  /** Show native YouTube player controls */
  controls?: boolean;
  /** Optional extra height/class for the container (always >= 200x200 and completely uncovered!) */
  className?: string;
  onStatusChange?: (status: {
    isPlaying: boolean;
    isBuffering: boolean;
    currentTime: number;
    duration: number;
  }) => void;
  onDurationReached?: (currentTime: number) => void;
  onEmbedError?: (code: number, message: string, isEmbedBlocked: boolean) => void;
}

/**
 * 100% YouTube IFrame API Compliant Official Player:
 * - Always visible and completely uncovered (minimum 200x200px, zero overlays, zero blur, zero opacity:0).
 * - Monitors durationSeconds auto-stop ONLY after YT.PlayerState.PLAYING.
 * - Intercepts error codes 101 & 150 with clear replacement guidance.
 */
export const YouTubeOfficialPlayer = forwardRef<YouTubeOfficialPlayerHandle, YouTubeOfficialPlayerProps>(
  function YouTubeOfficialPlayer(
    {
      videoId,
      startSeconds = 0,
      playbackRate = 1,
      durationSeconds,
      autoPlay = false,
      muted = false,
      volume = 85,
      controls = true,
      className = '',
      onStatusChange,
      onDurationReached,
      onEmbedError,
    },
    ref
  ) {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const playerRef = useRef<YTPlayer | null>(null);
    const readyRef = useRef(false);
    const loadedVideoRef = useRef<string>('');
    const isPlayingRef = useRef(false);
    const isBufferingRef = useRef(false);
    const clipStartAnchorRef = useRef<number | null>(null);
    const clipTriggeredRef = useRef(false);

    const [errorInfo, setErrorInfo] = useState<{ code: number; message: string; blocked: boolean } | null>(null);

    const propsRef = useRef({
      videoId,
      startSeconds,
      playbackRate,
      durationSeconds,
      autoPlay,
      muted,
      volume,
      onStatusChange,
      onDurationReached,
      onEmbedError,
    });
    propsRef.current = {
      videoId,
      startSeconds,
      playbackRate,
      durationSeconds,
      autoPlay,
      muted,
      volume,
      onStatusChange,
      onDurationReached,
      onEmbedError,
    };

    const safeApplyRate = (player: YTPlayer, rate: PlaybackRate) => {
      try {
        player.setPlaybackRate(rate);
      } catch {
        // ignore unsupported rate
      }
    };

    const safeGetTime = (): number => {
      try {
        const t = playerRef.current?.getCurrentTime();
        return typeof t === 'number' && Number.isFinite(t) ? Math.max(0, t) : 0;
      } catch {
        return 0;
      }
    };

    const safeGetDuration = (): number => {
      try {
        const d = playerRef.current?.getDuration();
        return typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : 0;
      } catch {
        return 0;
      }
    };

    useImperativeHandle(ref, () => ({
      playFromUserGesture: (overrideStartSec?: number, overrideRate?: PlaybackRate) => {
        const player = playerRef.current;
        if (!player || !readyRef.current) return;
        setErrorInfo(null);
        clipTriggeredRef.current = false;
        const rate = overrideRate ?? propsRef.current.playbackRate ?? 1;
        try {
          if (propsRef.current.muted) player.mute();
          else {
            player.unMute();
            player.setVolume(propsRef.current.volume);
          }
          if (typeof overrideStartSec === 'number') {
            clipStartAnchorRef.current = Math.max(0, overrideStartSec);
            player.seekTo(Math.max(0, overrideStartSec), true);
          } else if (clipStartAnchorRef.current === null) {
            clipStartAnchorRef.current = safeGetTime();
          }
          safeApplyRate(player, rate);
          player.playVideo();
        } catch {
          // ignore
        }
      },
      pause: () => {
        try {
          playerRef.current?.pauseVideo();
        } catch {
          // ignore
        }
      },
      stop: () => {
        clipStartAnchorRef.current = null;
        clipTriggeredRef.current = false;
        try {
          playerRef.current?.stopVideo();
        } catch {
          // ignore
        }
      },
      seekTo: (seconds: number) => {
        const target = Math.max(0, seconds);
        clipStartAnchorRef.current = target;
        clipTriggeredRef.current = false;
        try {
          playerRef.current?.seekTo(target, true);
        } catch {
          // ignore
        }
      },
      setPlaybackRate: (rate: PlaybackRate) => {
        if (playerRef.current && readyRef.current) {
          safeApplyRate(playerRef.current, rate);
        }
      },
      setVolume: (vol: number) => {
        if (!playerRef.current || !readyRef.current) return;
        try {
          if (vol <= 0) {
            playerRef.current.setVolume(0);
            playerRef.current.mute();
          } else {
            playerRef.current.unMute();
            playerRef.current.setVolume(Math.round(Math.max(0, Math.min(100, vol))));
          }
        } catch {
          // ignore
        }
      },
      mute: () => {
        try {
          playerRef.current?.mute();
        } catch {
          // ignore
        }
      },
      unMute: () => {
        try {
          playerRef.current?.unMute();
          playerRef.current?.setVolume(propsRef.current.volume);
        } catch {
          // ignore
        }
      },
      resetSpeedForReveal: (continuePlaying: boolean): number => {
        const player = playerRef.current;
        const nowTime = safeGetTime();
        clipStartAnchorRef.current = null;
        clipTriggeredRef.current = true;
        if (player && readyRef.current) {
          // Mandatory ToS/UX rule: ALWAYS reset playbackRate back to 1 before continuing at REVEAL
          safeApplyRate(player, 1);
          try {
            if (continuePlaying) {
              if (!propsRef.current.muted) {
                player.unMute();
                player.setVolume(propsRef.current.volume);
              }
              player.playVideo();
            } else {
              player.pauseVideo();
            }
          } catch {
            // ignore
          }
        }
        return nowTime;
      },
      getCurrentTime: safeGetTime,
      getDuration: safeGetDuration,
    }));

    // Mount official visible YouTube IFrame API player once
    useEffect(() => {
      let cancelled = false;
      const container = hostRef.current;
      if (!container) return;

      loadYouTubeIframeAPI()
        .then((YT) => {
          if (cancelled || !hostRef.current) return;
          hostRef.current.innerHTML = '';
          const mountNode = document.createElement('div');
          mountNode.style.width = '100%';
          mountNode.style.height = '100%';
          hostRef.current.appendChild(mountNode);

          const initialVideoId = propsRef.current.videoId;
          loadedVideoRef.current = initialVideoId;

          const player = new YT.Player(mountNode, {
            width: '100%',
            height: '100%',
            videoId: initialVideoId,
            playerVars: {
              autoplay: propsRef.current.autoPlay ? 1 : 0,
              mute: propsRef.current.muted ? 1 : 0,
              start: Math.max(0, Math.floor(propsRef.current.startSeconds || 0)),
              controls: controls ? 1 : 0,
              playsinline: 1,
              rel: 0,
              modestbranding: 1,
              origin: window.location.origin,
            },
            events: {
              onReady: (e) => {
                if (cancelled) return;
                readyRef.current = true;
                try {
                  if (propsRef.current.muted) e.target.mute();
                  else {
                    e.target.unMute();
                    e.target.setVolume(propsRef.current.volume);
                  }
                  safeApplyRate(e.target, propsRef.current.playbackRate ?? 1);
                  if (propsRef.current.autoPlay) {
                    if (propsRef.current.startSeconds > 0) {
                      e.target.seekTo(propsRef.current.startSeconds, true);
                    }
                    e.target.playVideo();
                  }
                } catch {
                  // ignore
                }
              },
              onStateChange: (e) => {
                if (cancelled) return;
                const st = e.data;
                const playing = st === YT.PlayerState.PLAYING;
                const buffering = st === YT.PlayerState.BUFFERING;
                isPlayingRef.current = playing;
                isBufferingRef.current = buffering;

                if (playing) {
                  setErrorInfo(null);
                  safeApplyRate(e.target, propsRef.current.playbackRate ?? 1);
                  if (clipStartAnchorRef.current === null) {
                    clipStartAnchorRef.current = safeGetTime();
                  }
                }

                propsRef.current.onStatusChange?.({
                  isPlaying: playing,
                  isBuffering: buffering,
                  currentTime: safeGetTime(),
                  duration: safeGetDuration(),
                });
              },
              onError: (e) => {
                if (cancelled) return;
                const code = Number(e.data) || 0;
                const message = describeYouTubeError(code);
                const blocked = isYouTubeEmbedBlockedCode(code);
                isPlayingRef.current = false;
                isBufferingRef.current = false;
                setErrorInfo({ code, message, blocked });
                propsRef.current.onEmbedError?.(code, message, blocked);
                propsRef.current.onStatusChange?.({
                  isPlaying: false,
                  isBuffering: false,
                  currentTime: safeGetTime(),
                  duration: safeGetDuration(),
                });
              },
            },
          });

          playerRef.current = player;
        })
        .catch(() => {
          if (!cancelled) {
            const msg = 'Impossibile caricare la YouTube IFrame API. Verifica la connessione.';
            setErrorInfo({ code: 0, message: msg, blocked: false });
            propsRef.current.onEmbedError?.(0, msg, false);
          }
        });

      return () => {
        cancelled = true;
        readyRef.current = false;
        isPlayingRef.current = false;
        isBufferingRef.current = false;
        try {
          playerRef.current?.stopVideo();
          playerRef.current?.destroy();
        } catch {
          // ignore
        }
        playerRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Switch video cleanly whenever videoId changes (cue by default so Regia click triggers mobile play!)
    useEffect(() => {
      const player = playerRef.current;
      if (!player || !readyRef.current || !videoId) return;
      if (loadedVideoRef.current === videoId) return;

      loadedVideoRef.current = videoId;
      setErrorInfo(null);
      clipStartAnchorRef.current = startSeconds;
      clipTriggeredRef.current = false;

      try {
        if (muted) player.mute();
        else {
          player.unMute();
          player.setVolume(volume);
        }
        if (autoPlay) {
          player.loadVideoById({ videoId, startSeconds: Math.max(0, startSeconds) });
        } else {
          player.cueVideoById({ videoId, startSeconds: Math.max(0, startSeconds) });
        }
        safeApplyRate(player, playbackRate);
      } catch {
        // ignore
      }
    }, [videoId, startSeconds, autoPlay, muted, volume, playbackRate]);

    // Sync mute/volume changes live
    useEffect(() => {
      const player = playerRef.current;
      if (!player || !readyRef.current) return;
      try {
        if (muted || volume <= 0) {
          player.mute();
        } else {
          player.unMute();
          player.setVolume(Math.round(Math.max(0, Math.min(100, volume))));
        }
      } catch {
        // ignore
      }
    }, [muted, volume]);

    // Sync playbackRate live
    useEffect(() => {
      const player = playerRef.current;
      if (!player || !readyRef.current) return;
      safeApplyRate(player, playbackRate);
    }, [playbackRate]);

    // Reset clip stop trigger whenever durationSeconds changes (e.g. Progressive step 1s -> 2s -> 4s -> 8s -> 15s)
    useEffect(() => {
      clipTriggeredRef.current = false;
    }, [durationSeconds]);

    // Accurate currentTime reporting & durationSeconds auto-stop (monitored ONLY while YT.PlayerState.PLAYING!)
    useEffect(() => {
      const timer = window.setInterval(() => {
        if (!readyRef.current || !playerRef.current || !isPlayingRef.current) return;
        const cur = safeGetTime();
        const dur = safeGetDuration();
        propsRef.current.onStatusChange?.({
          isPlaying: true,
          isBuffering: false,
          currentTime: cur,
          duration: dur,
        });

        const limitSec = propsRef.current.durationSeconds;
        if (
          limitSec &&
          limitSec > 0 &&
          !clipTriggeredRef.current &&
          clipStartAnchorRef.current !== null
        ) {
          const mediaElapsed = cur - clipStartAnchorRef.current;
          if (mediaElapsed >= limitSec) {
            clipTriggeredRef.current = true;
            try {
              playerRef.current.pauseVideo();
            } catch {
              // ignore
            }
            propsRef.current.onDurationReached?.(cur);
          }
        }
      }, 60);

      return () => window.clearInterval(timer);
    }, []);

    return (
      <div className="w-full space-y-2">
        {/* Strictly visible, uncovered official YouTube IFrame container (min 200x200px, zero overlays!) */}
        <div
          className={`w-full min-w-[200px] min-h-[200px] aspect-video rounded-2xl overflow-hidden border border-white/15 bg-black shadow-xl ${className}`}
        >
          <div ref={hostRef} className="w-full h-full min-h-[200px]" />
        </div>

        {/* Error banner sits strictly BELOW the player (never overlapping the YouTube iframe!) */}
        {errorInfo && (
          <div className="rounded-xl border border-rose-400/50 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-extrabold">
                {errorInfo.blocked
                  ? `Video non incorporabile (errore ${errorInfo.code})`
                  : 'Errore riproduzione YouTube'}
              </div>
              <div className="text-rose-200/90 leading-snug">{errorInfo.message}</div>
            </div>
          </div>
        )}
      </div>
    );
  }
);

/**
 * Utilities for parsing YouTube URLs, fetching oEmbed titles (no API key needed!),
 * loading the YouTube IFrame API, and testing embed availability.
 */

export interface ParsedYouTubeLink {
  videoId: string;
  startTime: number;
  canonicalUrl: string;
  playlistId?: string;
}

/** Extracts a YouTube playlist ID (e.g. PL..., OLAK5uy_..., UU...) from a playlist or watch URL, or bare ID */
export function parseYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare playlist ID (typical prefixes: PL, OLAK5uy_, UU, FL, LL)
  if (/^(PL|OLAK5uy_|UU|FL|LL|RD)[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }

  let url: URL;
  try {
    url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  if (
    host !== 'youtube.com' &&
    host !== 'm.youtube.com' &&
    host !== 'music.youtube.com' &&
    host !== 'youtu.be' &&
    host !== 'youtube-nocookie.com'
  ) {
    return null;
  }

  const list = url.searchParams.get('list');
  if (list && /^[a-zA-Z0-9_-]{10,}$/.test(list)) {
    return list;
  }
  return null;
}

/** Returns true if the URL is explicitly a YouTube playlist page (/playlist?list=...) */
export function isExplicitPlaylistUrl(input: string): boolean {
  const trimmed = input.trim();
  if (/^(PL|OLAK5uy_|UU|FL)[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return true;
  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    return url.pathname.startsWith('/playlist') && Boolean(url.searchParams.get('list'));
  } catch {
    return false;
  }
}

/** Parses watch?v=, youtu.be/, shorts/, embed/, music.youtube.com/ URLs and optional t= start seconds */
export function parseYouTubeUrl(input: string): ParsedYouTubeLink | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare 11-char ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return {
      videoId: trimmed,
      startTime: 0,
      canonicalUrl: `https://www.youtube.com/watch?v=${trimmed}`,
    };
  }

  let url: URL;
  try {
    url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  let videoId: string | null = null;

  if (host === 'youtu.be') {
    videoId = url.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v');
    } else if (url.pathname.startsWith('/embed/') || url.pathname.startsWith('/shorts/') || url.pathname.startsWith('/live/')) {
      videoId = url.pathname.split('/')[2] ?? null;
    }
  }

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return null;
  }

  const startParam = url.searchParams.get('t') || url.searchParams.get('start') || '';
  const startTime = parseYouTubeTimeParam(startParam);
  const playlistId = url.searchParams.get('list') || undefined;

  return {
    videoId,
    startTime,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    playlistId,
  };
}

function parseYouTubeTimeParam(raw: string): number {
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return parseInt(raw, 10);
  let total = 0;
  const h = raw.match(/(\d+)h/i);
  const m = raw.match(/(\d+)m/i);
  const s = raw.match(/(\d+)s/i);
  if (h) total += parseInt(h[1], 10) * 3600;
  if (m) total += parseInt(m[1], 10) * 60;
  if (s) total += parseInt(s[1], 10);
  return total;
}

/** Splits a typical YouTube video title like "Vasco Rossi - Albachiara (Official Video)" into artist & title */
export function guessArtistAndTitle(rawTitle: string, channelName = ''): { artist: string; title: string } {
  // Strip common YouTube noise tags
  const cleaned = rawTitle
    .replace(/\((official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip)[^)]*\)/gi, '')
    .replace(/\[(official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip)[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  const separators = [' - ', ' – ', ' — ', ' | '];
  for (const sep of separators) {
    const idx = cleaned.indexOf(sep);
    if (idx > 0 && idx < cleaned.length - sep.length) {
      const left = cleaned.slice(0, idx).trim();
      const right = cleaned.slice(idx + sep.length).trim();
      if (left && right) {
        return { artist: left, title: right };
      }
    }
  }

  const cleanChannel = channelName.replace(/\s*-\s*Topic$/i, '').replace(/VEVO$/i, '').trim();
  return {
    artist: cleanChannel || 'Artista sconosciuto',
    title: cleaned || rawTitle,
  };
}

/** Uses public YouTube oEmbed endpoint (CORS-friendly, no API key) to fetch video metadata */
export async function fetchYouTubeMetadata(videoId: string): Promise<{ artist: string; title: string } | null> {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { title?: string; author_name?: string };
    if (!data.title) return null;
    return guessArtistAndTitle(data.title, data.author_name ?? '');
  } catch {
    return null;
  }
}

// Global YouTube IFrame API types
export interface YTPlayer {
  loadVideoById(options: { videoId: string; startSeconds?: number } | string): void;
  cueVideoById(options: { videoId: string; startSeconds?: number } | string): void;
  cuePlaylist(options: { listType: 'playlist'; list: string; index?: number }): void;
  getPlaylist(): string[] | null;
  playVideo(): void;
  pauseVideo(): void;
  stopVideo(): void;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  setVolume(volume: number): void;
  mute(): void;
  unMute(): void;
  setPlaybackRate(rate: number): void;
  getPlayerState(): number;
  getCurrentTime(): number;
  destroy(): void;
}

interface YTGlobal {
  Player: new (
    element: HTMLElement | string,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayer }) => void;
        onStateChange?: (event: { data: number; target: YTPlayer }) => void;
        onError?: (event: { data: number; target: YTPlayer }) => void;
      };
    }
  ) => YTPlayer;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTGlobal;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTGlobal> | null = null;

export function loadYouTubeIframeAPI(): Promise<YTGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No window'));
  }
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTGlobal>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
    const timeout = window.setTimeout(() => {
      reject(new Error('Timeout caricamento YouTube IFrame API'));
    }, 12000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevCallback) prevCallback();
      if (window.YT) resolve(window.YT);
      else reject(new Error('YouTube API non disponibile'));
    };

    if (!existing) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Impossibile caricare YouTube IFrame API'));
      };
      document.head.appendChild(tag);
    }
  });

  return ytApiPromise;
}

export function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return 'ID video non valido';
    case 5:
      return 'Errore player HTML5';
    case 100:
      return 'Video rimosso o privato';
    case 101:
    case 150:
      return 'Embed bloccato dal proprietario (usa un altro link/versione lyrics)';
    default:
      return `Errore YouTube (${code})`;
  }
}

/**
 * Extracts all video IDs from a public/unlisted YouTube playlist directly in the browser
 * using YouTube's official IFrame Player API (cuePlaylist + getPlaylist) — no backend or API key needed!
 */
export async function fetchYouTubePlaylistVideoIds(playlistId: string): Promise<string[]> {
  const YT = await loadYouTubeIframeAPI();
  return await new Promise<string[]>((resolve, reject) => {
    const wrapper = document.createElement('div');
    wrapper.style.position = 'fixed';
    wrapper.style.left = '-9999px';
    wrapper.style.top = '-9999px';
    wrapper.style.width = '240px';
    wrapper.style.height = '135px';
    wrapper.style.opacity = '0.01';
    wrapper.style.pointerEvents = 'none';
    const inner = document.createElement('div');
    wrapper.appendChild(inner);
    document.body.appendChild(wrapper);

    let settled = false;
    let player: YTPlayer | null = null;
    let pollTimer: number | null = null;
    let cuedCalled = false;

    const cleanup = () => {
      window.clearTimeout(timeoutTimer);
      if (pollTimer !== null) window.clearInterval(pollTimer);
      try {
        player?.stopVideo();
        player?.destroy();
      } catch {
        // ignore
      }
      wrapper.remove();
    };

    const finishOk = (ids: string[]) => {
      if (settled) return;
      settled = true;
      cleanup();
      // Deduplicate while preserving playlist order
      const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.length === 11)));
      resolve(unique);
    };

    const finishErr = (msg: string) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(msg));
    };

    const tryReadPlaylist = () => {
      if (!player || settled) return false;
      try {
        const list = player.getPlaylist();
        if (Array.isArray(list) && list.length > 0) {
          finishOk(list);
          return true;
        }
      } catch {
        // wait for cue
      }
      return false;
    };

    const timeoutTimer = window.setTimeout(() => {
      if (!tryReadPlaylist()) {
        finishErr('Impossibile leggere la playlist YouTube: verifica che sia Pubblica o Non in elenco.');
      }
    }, 12000);

    player = new YT.Player(inner, {
      width: 240,
      height: 135,
      playerVars: {
        listType: 'playlist',
        list: playlistId,
        autoplay: 0,
        mute: 1,
        controls: 0,
        playsinline: 1,
        origin: window.location.origin,
      },
      events: {
        onReady: (e) => {
          if (tryReadPlaylist()) return;
          if (!cuedCalled) {
            cuedCalled = true;
            try {
              e.target.cuePlaylist({ listType: 'playlist', list: playlistId, index: 0 });
            } catch {
              // ignore
            }
          }
          pollTimer = window.setInterval(() => {
            tryReadPlaylist();
          }, 250);
        },
        onStateChange: () => {
          tryReadPlaylist();
        },
        onError: (e) => {
          // Some playlists have 1 blocked/deleted video inside — still try reading the playlist IDs first!
          if (!tryReadPlaylist()) {
            finishErr(
              `Errore caricamento playlist (${describeYouTubeError(e.data)}). Assicurati che sia pubblica o non in elenco.`
            );
          }
        },
      },
    });
  });
}

/**
 * Tests whether a YouTube video can be embedded and played inside an iframe.
 * Spawns a tiny muted hidden iframe, cues & plays briefly, resolves with ok/error, and destroys it.
 */
export async function testYouTubeEmbed(videoId: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const YT = await loadYouTubeIframeAPI();
    return await new Promise((resolve) => {
      const wrapper = document.createElement('div');
      wrapper.style.position = 'fixed';
      wrapper.style.left = '-9999px';
      wrapper.style.top = '-9999px';
      wrapper.style.width = '240px';
      wrapper.style.height = '135px';
      wrapper.style.opacity = '0.01';
      wrapper.style.pointerEvents = 'none';
      const inner = document.createElement('div');
      wrapper.appendChild(inner);
      document.body.appendChild(wrapper);

      let settled = false;
      let player: YTPlayer | null = null;

      const finish = (result: { ok: boolean; error?: string }) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        try {
          player?.stopVideo();
          player?.destroy();
        } catch {
          // ignore
        }
        wrapper.remove();
        resolve(result);
      };

      const timer = window.setTimeout(() => {
        // If no embed error occurred within 6s, assume ok (e.g. autoplay blocked but embed valid)
        finish({ ok: true });
      }, 6000);

      player = new YT.Player(inner, {
        width: 240,
        height: 135,
        videoId,
        playerVars: {
          autoplay: 1,
          mute: 1,
          controls: 0,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (e) => {
            e.target.mute();
            e.target.playVideo();
          },
          onStateChange: (e) => {
            if (e.data === YT.PlayerState.PLAYING) {
              finish({ ok: true });
            }
          },
          onError: (e) => {
            finish({ ok: false, error: describeYouTubeError(e.data) });
          },
        },
      });
    });
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Errore verifica YouTube',
    };
  }
}

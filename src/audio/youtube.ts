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

export interface YouTubeSearchResult {
  videoId: string;
  rawTitle: string;
  title: string;
  artist: string;
  channel: string;
  thumbnailUrl: string;
  durationSec: number;
  viewCount?: number;
}

export function formatVideoDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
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

// === CLIENT-SIDE YOUTUBE SEARCH (NO BACKEND REQUIRED) ===

const YT_API_KEY_STORAGE = 'sarabanda_yt_api_key_v1';

export function getSavedYouTubeApiKey(): string {
  try {
    return (localStorage.getItem(YT_API_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function saveYouTubeApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) localStorage.setItem(YT_API_KEY_STORAGE, clean);
    else localStorage.removeItem(YT_API_KEY_STORAGE);
  } catch {
    // ignore storage errors
  }
}

type SearchProvider =
  | { kind: 'invidious'; baseUrl: string }
  | { kind: 'piped'; baseUrl: string };

const DEFAULT_SEARCH_PROVIDERS: SearchProvider[] = [
  { kind: 'invidious', baseUrl: 'https://invidious.f5.si' },
  { kind: 'invidious', baseUrl: 'https://yt.chocolatemoo53.com' },
  { kind: 'invidious', baseUrl: 'https://invidious.nikkosphere.com' },
  { kind: 'piped', baseUrl: 'https://api.piped.private.coffee' },
];

let lastWorkingProvider: SearchProvider | null = null;
let cachedRegistryProviders: SearchProvider[] | null = null;

function decodeHtmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  const el = document.createElement('textarea');
  el.innerHTML = input;
  return el.value;
}

function buildSearchResult(
  videoId: string,
  rawTitle: string,
  channel: string,
  durationSec: number,
  viewCount?: number
): YouTubeSearchResult {
  const decodedTitle = decodeHtmlEntities(rawTitle).trim();
  const decodedChannel = decodeHtmlEntities(channel).trim();
  const guessed = guessArtistAndTitle(decodedTitle, decodedChannel);
  return {
    videoId,
    rawTitle: decodedTitle,
    title: guessed.title,
    artist: guessed.artist,
    channel: decodedChannel || 'YouTube',
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.floor(durationSec) : 0,
    viewCount: typeof viewCount === 'number' && Number.isFinite(viewCount) ? viewCount : undefined,
  };
}

async function fetchWithTimeout(url: string, timeoutMs: number, externalSignal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

async function searchViaYouTubeDataApi(
  query: string,
  apiKey: string,
  maxResults: number,
  signal?: AbortSignal
): Promise<YouTubeSearchResult[]> {
  const params = new URLSearchParams({
    part: 'snippet',
    type: 'video',
    videoEmbeddable: 'true',
    maxResults: String(Math.min(20, Math.max(5, maxResults))),
    q: query,
    key: apiKey,
  });
  const res = await fetchWithTimeout(
    `https://www.googleapis.com/youtube/v3/search?${params.toString()}`,
    7000,
    signal
  );
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 400 || res.status === 403) {
      throw new Error(`API Key YouTube non valida o quota esaurita (${res.status}). ${errText.slice(0, 80)}`);
    }
    throw new Error(`Errore YouTube Data API (${res.status})`);
  }
  const data = (await res.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: { title?: string; channelTitle?: string };
    }>;
  };
  const items = Array.isArray(data.items) ? data.items : [];
  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const videoId = item.id?.videoId;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
    seen.add(videoId);
    results.push(buildSearchResult(videoId, item.snippet?.title || videoId, item.snippet?.channelTitle || '', 0));
  }
  return results;
}

async function queryPublicProvider(
  provider: SearchProvider,
  query: string,
  musicOnly: boolean,
  maxResults: number,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<YouTubeSearchResult[]> {
  if (provider.kind === 'invidious') {
    const searchQuery = musicOnly && !/\b(audio|lyrics|official|song|canzone|music)\b/i.test(query)
      ? `${query} audio`
      : query;
    const url = `${provider.baseUrl}/api/v1/search?q=${encodeURIComponent(searchQuery)}&type=video`;
    const res = await fetchWithTimeout(url, timeoutMs, signal);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) throw new Error('Invalid Invidious JSON');

    const results: YouTubeSearchResult[] = [];
    const seen = new Set<string>();
    for (const raw of data) {
      const item = raw as {
        type?: string;
        videoId?: string;
        title?: string;
        author?: string;
        lengthSeconds?: number;
        viewCount?: number;
        liveNow?: boolean;
      };
      if (item.type && item.type !== 'video') continue;
      if (item.liveNow) continue;
      const vid = item.videoId;
      if (!vid || !/^[a-zA-Z0-9_-]{11}$/.test(vid) || seen.has(vid)) continue;
      seen.add(vid);
      results.push(
        buildSearchResult(vid, item.title || vid, item.author || '', item.lengthSeconds ?? 0, item.viewCount)
      );
      if (results.length >= maxResults) break;
    }
    if (results.length === 0) throw new Error('Empty results');
    return results;
  }

  // Piped API
  const filter = musicOnly ? 'music_songs' : 'videos';
  const url = `${provider.baseUrl}/search?q=${encodeURIComponent(query)}&filter=${filter}`;
  const res = await fetchWithTimeout(url, timeoutMs, signal);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as {
    items?: Array<{
      url?: string;
      type?: string;
      title?: string;
      uploaderName?: string;
      duration?: number;
      views?: number;
    }>;
  };
  if (!data || !Array.isArray(data.items)) throw new Error('Invalid Piped JSON');

  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of data.items) {
    if (!item.url) continue;
    const match = item.url.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
    const vid = match?.[1];
    if (!vid || seen.has(vid)) continue;
    if (typeof item.duration === 'number' && item.duration <= 0) continue; // skip live streams
    seen.add(vid);
    results.push(
      buildSearchResult(vid, item.title || vid, item.uploaderName || '', item.duration ?? 0, item.views)
    );
    if (results.length >= maxResults) break;
  }
  if (results.length === 0) throw new Error('Empty results');
  return results;
}

async function discoverDynamicInvidiousProviders(signal?: AbortSignal): Promise<SearchProvider[]> {
  if (cachedRegistryProviders) return cachedRegistryProviders;
  try {
    const res = await fetchWithTimeout(
      'https://api.invidious.io/instances.json?sort_by=type,health',
      5000,
      signal
    );
    if (!res.ok) return [];
    const list = (await res.json()) as Array<[string, { type?: string; api?: boolean; cors?: boolean; uri?: string }]>;
    if (!Array.isArray(list)) return [];
    const existingUrls = new Set(DEFAULT_SEARCH_PROVIDERS.map((p) => p.baseUrl));
    const discovered: SearchProvider[] = [];
    for (const entry of list) {
      const info = entry?.[1];
      if (info?.type === 'https' && info.api && info.cors && info.uri && !existingUrls.has(info.uri)) {
        discovered.push({ kind: 'invidious', baseUrl: info.uri.replace(/\/$/, '') });
      }
    }
    cachedRegistryProviders = discovered;
    return discovered;
  } catch {
    return [];
  }
}

async function raceProviders(
  providers: SearchProvider[],
  query: string,
  musicOnly: boolean,
  maxResults: number,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<YouTubeSearchResult[]> {
  return new Promise<YouTubeSearchResult[]>((resolve, reject) => {
    if (providers.length === 0) {
      reject(new Error('Nessun server di ricerca disponibile.'));
      return;
    }
    let settled = false;
    let failures = 0;

    providers.forEach((provider) => {
      queryPublicProvider(provider, query, musicOnly, maxResults, timeoutMs, signal)
        .then((results) => {
          if (settled) return;
          settled = true;
          lastWorkingProvider = provider;
          resolve(results);
        })
        .catch(() => {
          failures += 1;
          if (!settled && failures >= providers.length) {
            settled = true;
            reject(new Error('I server di ricerca YouTube non rispondono al momento. Riprova tra qualche secondo.'));
          }
        });
    });
  });
}

/**
 * Searches YouTube songs directly from the browser without any backend.
 * Uses an optional saved YouTube Data API v3 key if provided, otherwise races fast
 * CORS-enabled public Invidious/Piped search instances with dynamic fallback discovery.
 */
export async function searchYouTubeVideos(
  query: string,
  options?: { signal?: AbortSignal; maxResults?: number; musicOnly?: boolean }
): Promise<YouTubeSearchResult[]> {
  const cleanQuery = query.trim();
  if (!cleanQuery) return [];

  const maxResults = options?.maxResults ?? 12;
  const musicOnly = Boolean(options?.musicOnly);
  const signal = options?.signal;

  const apiKey = getSavedYouTubeApiKey();
  if (apiKey) {
    return searchViaYouTubeDataApi(cleanQuery, apiKey, maxResults, signal);
  }

  // Fast path: reuse last working provider first
  if (lastWorkingProvider) {
    try {
      return await queryPublicProvider(lastWorkingProvider, cleanQuery, musicOnly, maxResults, 4500, signal);
    } catch {
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      lastWorkingProvider = null;
    }
  }

  // Race curated CORS-enabled public endpoints so the fastest responds in <1s
  try {
    return await raceProviders(DEFAULT_SEARCH_PROVIDERS, cleanQuery, musicOnly, maxResults, 6500, signal);
  } catch {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }

  // Dynamic fallback: discover fresh CORS+API instances from api.invidious.io
  const extraProviders = await discoverDynamicInvidiousProviders(signal);
  if (extraProviders.length > 0) {
    return await raceProviders(extraProviders.slice(0, 4), cleanQuery, musicOnly, maxResults, 7000, signal);
  }

  throw new Error(
    'Ricerca YouTube temporaneamente non raggiungibile. Puoi riprovare, incollare un link diretto oppure inserire una YouTube API Key gratuita nelle opzioni.'
  );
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

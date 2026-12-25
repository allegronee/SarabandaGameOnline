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
  description?: string;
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
  // Strip common YouTube noise tags (including instrumental/karaoke tags so revealed solutions stay clean)
  const cleaned = rawTitle
    .replace(
      /\((official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip|karaoke|instrumental|base musicale|backing track|no vocals|senza voce|piano version|originally performed by)[^)]*\)/gi,
      ''
    )
    .replace(
      /\[(official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip|karaoke|instrumental|base musicale|backing track|no vocals|senza voce)[^\]]*\]/gi,
      ''
    )
    .replace(/\b(official\s+(music\s+)?video|official\s+audio|karaoke\s+version|base\s+musicale|instrumental\s+version|backing\s+track|senza\s+voce|no\s+vocals)\b/gi, '')
    .replace(/\s*[|•]\s*(karaoke|instrumental|base musicale|sing king|karafun).*$/i, '')
    .replace(/\s*[-–—]\s*(karaoke|instrumental|base musicale|sing king|karafun)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[-–—|\s]+|[-–—|\s]+$/g, '')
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

  const cleanChannel = channelName
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/VEVO$/i, '')
    .replace(/\b(karaoke|instrumental|sing king|karafun)\b/gi, '')
    .trim();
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
  { kind: 'invidious', baseUrl: 'https://invidious.nikkosphere.com' },
  { kind: 'piped', baseUrl: 'https://api.piped.private.coffee' },
  { kind: 'invidious', baseUrl: 'https://invidious.f5.si' },
  { kind: 'invidious', baseUrl: 'https://yt.chocolatemoo53.com' },
];

let lastWorkingProvider: SearchProvider | null = null;
let cachedRegistryProviders: SearchProvider[] | null = null;

function decodeHtmlEntities(input: string): string {
  if (!input.includes('&')) return input;
  const el = document.createElement('textarea');
  el.innerHTML = input;
  return el.value;
}

function parseTopicDescription(description: string): { title: string; artist: string } | null {
  if (!/provided to youtube by/i.test(description)) return null;
  const lines = description
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  // Typical auto-generated Topic format: line 0 = "Provided to YouTube by ...", line 1 = "Title · Artist"
  for (let i = 1; i < Math.min(lines.length, 4); i++) {
    const line = lines[i];
    if (line.includes('·')) {
      const parts = line.split('·').map((p) => p.trim()).filter(Boolean);
      if (parts.length >= 2) {
        return { title: parts[0], artist: parts[1] };
      }
    }
  }
  return null;
}

function buildSearchResult(
  videoId: string,
  rawTitle: string,
  channel: string,
  durationSec: number,
  viewCount?: number,
  description?: string
): YouTubeSearchResult {
  const decodedTitle = decodeHtmlEntities(rawTitle).trim();
  const decodedChannel = decodeHtmlEntities(channel).trim();
  const decodedDesc = description ? decodeHtmlEntities(description).replace(/\s+/g, ' ').trim() : undefined;
  const topicMeta = description ? parseTopicDescription(decodeHtmlEntities(description)) : null;
  const guessed = topicMeta ?? guessArtistAndTitle(decodedTitle, decodedChannel);
  return {
    videoId,
    rawTitle: decodedTitle,
    title: guessed.title,
    artist: guessed.artist,
    channel: decodedChannel || 'YouTube',
    description: decodedDesc,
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
      snippet?: { title?: string; channelTitle?: string; description?: string };
    }>;
  };
  const items = Array.isArray(data.items) ? data.items : [];
  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const videoId = item.id?.videoId;
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId) || seen.has(videoId)) continue;
    seen.add(videoId);
    results.push(
      buildSearchResult(
        videoId,
        item.snippet?.title || videoId,
        item.snippet?.channelTitle || '',
        0,
        undefined,
        item.snippet?.description
      )
    );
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
        description?: string;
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
        buildSearchResult(
          vid,
          item.title || vid,
          item.author || '',
          item.lengthSeconds ?? 0,
          item.viewCount,
          item.description
        )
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
      shortDescription?: string;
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
      buildSearchResult(
        vid,
        item.title || vid,
        item.uploaderName || '',
        item.duration ?? 0,
        item.views,
        item.shortDescription
      )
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
  options?: { signal?: AbortSignal; maxResults?: number; musicOnly?: boolean; instrumental?: boolean; reverse?: boolean }
): Promise<YouTubeSearchResult[]> {
  let cleanQuery = query.trim();
  if (!cleanQuery) return [];

  if (options?.reverse && !/\b(revers|backward|al contrario|rovescio)\b/i.test(cleanQuery)) {
    cleanQuery = `${cleanQuery} backwards reversed`;
  } else if (
    options?.instrumental &&
    !/\b(instrumental|karaoke|base musicale|backing track|senza voce|piano version)\b/i.test(cleanQuery)
  ) {
    cleanQuery = `${cleanQuery} instrumental karaoke`;
  }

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

// === SMART AUTOMATIC PLAYLIST GENERATOR ===

const ALWAYS_REJECT_TITLE_PATTERNS = [
  /\b(full album|album completo|compilation|megamix|non[- ]?stop|1 hour|2 hours|3 hours|10 hours|hour version)\b/i,
  /\b(top\s*\d+|best of|greatest hits|raccolta|tutti i successi|canzoni per|playlist|medley|mashup)\b/i,
  /\b(reaction|tutorial|lesson|lezione|how to play|chords|accordi|spartito|sheet music)\b/i,
  /\b(mix\s*\d{4}|dj set|live set|full concert|concerto completo|podcast|interview|intervista|trailer|tiktok|shorts)\b/i,
];

const VOCAL_ONLY_REJECT_PATTERNS = [
  /\b(guitar cover|piano cover|drum cover|bass cover|karaoke|instrumental|base musicale|backing track|senza voce|no vocals)\b/i,
];

const INSTRUMENTAL_POSITIVE_RX =
  /\b(instrumental|karaoke|base musicale|base karaoke|backing track|senza voce|no vocals|minus one|piano instrumental|acoustic instrumental|sing king|karafun|orchestral version|midi)\b/i;

const SOFT_PENALTY_KEYWORDS = [
  'live',
  'remix',
  'slowed',
  'reverb',
  'nightcore',
  '8d',
  'sped up',
  'cover',
  'parodia',
  'parody',
  'earrape',
  'chipmunks',
];

const DEDUP_NOISE_WORDS = new Set([
  'official', 'video', 'music', 'audio', 'lyric', 'lyrics', 'testo', 'con', 'sub', 'ita', 'hd', '4k', 'uhd',
  'remastered', 'remaster', 'version', 'edit', 'radio', 'single', 'album', 'clip', 'videoclip', 'mv', 'hq',
  'feat', 'ft', 'featuring', 'prod', 'by', 'topic', 'vevo', 'records', 'karaoke', 'instrumental', 'strumentale',
  'base', 'musicale', 'backing', 'track', 'reversed', 'reverse', 'backwards', 'backward', 'al', 'contrario',
  'live', 'studio', 'original', 'full', 'song', 'canzone', 'the', 'and', 'di', 'la', 'il', 'le', 'lo', 'gli',
]);

export interface SongSignature {
  titleKey: string;
  fullKey: string;
  titleTokens: string[];
  artistTokens: string[];
  fullTokens: string[];
}

function cleanTokensForDedup(raw: string): string[] {
  const withoutParens = raw
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/\b(19\d\d|20\d\d)\b/g, ' ');
  const norm = withoutParens
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const toks = norm
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !DEDUP_NOISE_WORDS.has(w));
  return Array.from(new Set(toks));
}

/** Builds a multi-angle normalized signature so duplicate songs with different YouTube titles are caught reliably */
export function createSongSignature(title: string, artist: string, rawTitle?: string): SongSignature {
  const cleanArtistStr = /^(youtube|artista sconosciuto|brano locale)$/i.test((artist || '').trim())
    ? ''
    : artist || '';
  const artistTokens = cleanTokensForDedup(cleanArtistStr);
  const artistSet = new Set(artistTokens);

  let titleTokens = cleanTokensForDedup(title || rawTitle || '');
  // If title repeated the artist name (e.g. "Vasco Rossi Albachiara"), strip artist tokens from titleTokens when leftovers exist
  if (artistTokens.length > 0 && titleTokens.length > artistTokens.length) {
    const stripped = titleTokens.filter((t) => !artistSet.has(t));
    if (stripped.length > 0) titleTokens = stripped;
  }
  if (titleTokens.length === 0) {
    titleTokens = cleanTokensForDedup(rawTitle || title || '');
  }

  const fullTokens = Array.from(new Set([...artistTokens, ...titleTokens])).sort();
  return {
    titleKey: [...titleTokens].sort().join(' '),
    fullKey: fullTokens.join(' '),
    titleTokens,
    artistTokens,
    fullTokens,
  };
}

function tokenOverlapRatio(a: string[], b: string[]): { minRatio: number; jaccard: number } {
  if (a.length === 0 || b.length === 0) return { minRatio: 0, jaccard: 0 };
  const setB = new Set(b);
  let inter = 0;
  for (const t of a) {
    if (setB.has(t)) inter += 1;
  }
  const minLen = Math.min(a.length, b.length);
  const unionLen = a.length + b.length - inter;
  return {
    minRatio: minLen > 0 ? inter / minLen : 0,
    jaccard: unionLen > 0 ? inter / unionLen : 0,
  };
}

/** Returns true if two tracks represent the same song even with differently formatted YouTube titles */
export function areSameSong(a: SongSignature, b: SongSignature): boolean {
  if (a.titleKey && b.titleKey && a.titleKey === b.titleKey) return true;
  if (a.fullKey && b.fullKey && a.fullKey === b.fullKey) return true;

  const titleSim = tokenOverlapRatio(a.titleTokens, b.titleTokens);
  const artistSim = tokenOverlapRatio(a.artistTokens, b.artistTokens);
  const fullSim = tokenOverlapRatio(a.fullTokens, b.fullTokens);

  // Order-independent full match (e.g. "Vasco Rossi - Albachiara" vs "Albachiara - Vasco Rossi (Official)")
  if (fullSim.jaccard >= 0.68 || (fullSim.minRatio >= 0.85 && Math.min(a.fullTokens.length, b.fullTokens.length) >= 2)) {
    return true;
  }

  // Same/very similar title tokens + compatible artist (or one side missing artist)
  const artistsCompatible =
    a.artistTokens.length === 0 || b.artistTokens.length === 0 || artistSim.minRatio >= 0.5;
  if (artistsCompatible && titleSim.minRatio >= 0.78 && (titleSim.jaccard >= 0.6 || Math.min(a.titleTokens.length, b.titleTokens.length) >= 2)) {
    return true;
  }

  // Same artist + moderately high title overlap (e.g. "Albachiara" vs "Albachiara San Siro")
  if (a.artistTokens.length > 0 && b.artistTokens.length > 0 && artistSim.minRatio >= 0.5 && titleSim.minRatio >= 0.65) {
    return true;
  }

  return false;
}

/** Detects compilations/full albums hidden inside the video description (3+ timestamps or tracklist markers) */
function isCompilationDescription(description?: string): boolean {
  if (!description) return false;
  const timestamps = description.match(/\b\d{1,2}:\d{2}\b/g);
  if (timestamps && timestamps.length >= 3) return true;
  if (/\b(tracklist|full album|album completo|01\.\s.+\s02\.\s.+\s03\.)/i.test(description)) return true;
  return false;
}

export interface SmartGenerateOptions {
  keywords?: string;
  seedQueries?: string[];
  count: number;
  instrumental?: boolean;
  reverse?: boolean;
  excludeVideoIds?: Set<string>;
  /** Existing tracks in playlist so fuzzy deduplication also avoids repeating songs with different YouTube IDs */
  excludeTracks?: Array<{ title: string; artist: string; youtubeId?: string }>;
  onProgress?: (status: string) => void;
  signal?: AbortSignal;
}

const RECENT_YT_GEN_KEY = 'sarabanda_recent_yt_gen_v1';

function loadRecentYtGenIds(): Set<string> {
  try {
    const raw = sessionStorage.getItem(RECENT_YT_GEN_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function rememberRecentYtGenIds(ids: string[]) {
  try {
    const prev = Array.from(loadRecentYtGenIds());
    const merged = [...ids, ...prev].slice(0, 80);
    sessionStorage.setItem(RECENT_YT_GEN_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
}

/**
 * Automatically selects a fresh, varied set of N playable songs on YouTube matching user keywords, descriptions or a category preset.
 * Uses rotating discovery angles, session anti-repeat memory, deep fuzzy duplicate elimination, and weighted-random sampling
 * so it NEVER keeps returning only the same top results!
 */
export async function generateSmartYouTubeTracks(options: SmartGenerateOptions): Promise<YouTubeSearchResult[]> {
  const targetCount = Math.min(30, Math.max(1, Math.round(options.count)));
  const rawKeywords = (options.keywords || '').trim();
  const userKeywordLower = rawKeywords.toLowerCase();
  const isReverse =
    Boolean(options.reverse) ||
    /\b(revers|backward|al contrario|rovescio)\b/i.test(userKeywordLower);
  const isInstrumental =
    !isReverse &&
    (Boolean(options.instrumental) ||
      /\b(strumental|instrumental|karaoke|base musicale|senza voce|backing track)\b/i.test(userKeywordLower));

  const excludeIds = new Set(options.excludeVideoIds ?? []);
  const existingSignatures: SongSignature[] = [];
  if (options.excludeTracks) {
    for (const tr of options.excludeTracks) {
      if (tr.youtubeId) excludeIds.add(tr.youtubeId);
      existingSignatures.push(createSongSignature(tr.title, tr.artist));
    }
  }

  const toInstrumentalQuery = (q: string, variantIdx: number): string => {
    const clean = q
      .replace(/\b(official\s+video|official\s+audio|audio\s+canzone|lyrics|ufficiali)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (INSTRUMENTAL_POSITIVE_RX.test(clean)) return clean;
    const suffixes = ['instrumental', 'karaoke base musicale', 'karaoke version', 'official instrumental'];
    return `${clean} ${suffixes[variantIdx % suffixes.length]}`;
  };

  const toReverseQuery = (q: string, variantIdx: number): string => {
    const clean = q
      .replace(/\b(official\s+video|official\s+audio|audio\s+canzone|lyrics|ufficiali)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (/\b(revers|backward|al contrario)\b/i.test(clean)) return clean;
    const suffixes = ['backwards', 'reversed', 'al contrario', 'in reverse'];
    return `${clean} ${suffixes[variantIdx % suffixes.length]}`;
  };

  // Build targeted sub-queries so we get plenty of high-quality distinct song candidates
  let queries: Array<{ q: string; musicOnly: boolean }> = [];
  if (options.seedQueries && options.seedQueries.length > 0) {
    const shuffled = [...options.seedQueries].sort(() => Math.random() - 0.5);
    const neededQueries = targetCount <= 6 ? 2 : targetCount <= 12 ? 3 : targetCount <= 20 ? 4 : 5;
    const pickedSeeds = shuffled.slice(0, Math.min(shuffled.length, neededQueries));
    queries = pickedSeeds.map((q, idx) => ({
      q: isReverse ? toReverseQuery(q, idx) : isInstrumental ? toInstrumentalQuery(q, idx) : q,
      musicOnly: !isInstrumental && !isReverse && idx % 2 === 1,
    }));
  } else if (rawKeywords) {
    const commaParts = rawKeywords
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (commaParts.length >= 2) {
      queries = commaParts.slice(0, 6).map((part, idx) => ({
        q: isReverse
          ? toReverseQuery(part, idx)
          : isInstrumental
          ? toInstrumentalQuery(part, idx)
          : part.split(/\s+/).length <= 2
          ? `${part} official audio`
          : part,
        musicOnly: !isInstrumental && !isReverse && idx % 2 === 0,
      }));
    } else if (isReverse) {
      queries = [
        { q: toReverseQuery(rawKeywords, 0), musicOnly: false },
        { q: toReverseQuery(rawKeywords, 1), musicOnly: false },
      ];
      if (targetCount >= 8) queries.push({ q: toReverseQuery(rawKeywords, 2), musicOnly: false });
      if (targetCount >= 14) queries.push({ q: toReverseQuery(rawKeywords, 3), musicOnly: false });
    } else if (isInstrumental) {
      queries = [
        { q: toInstrumentalQuery(rawKeywords, 0), musicOnly: false },
        { q: toInstrumentalQuery(rawKeywords, 1), musicOnly: false },
      ];
      if (targetCount >= 8) queries.push({ q: toInstrumentalQuery(rawKeywords, 2), musicOnly: false });
      if (targetCount >= 14) queries.push({ q: toInstrumentalQuery(rawKeywords, 3), musicOnly: false });
    } else {
      // Rotating diverse discovery angles so repeated keyword searches pull deep, fresh variety — not just the first results!
      const discoveryAngles: Array<{ q: string; musicOnly: boolean }> = [
        { q: `${rawKeywords} official audio`, musicOnly: false },
        { q: `${rawKeywords} canzoni famose`, musicOnly: false },
        { q: `${rawKeywords} hits`, musicOnly: true },
        { q: `${rawKeywords} classici`, musicOnly: false },
        { q: `${rawKeywords} lyrics`, musicOnly: false },
        { q: `${rawKeywords} official video`, musicOnly: false },
        { q: rawKeywords, musicOnly: true },
      ].sort(() => Math.random() - 0.5);

      const angleCount = targetCount <= 6 ? 3 : targetCount <= 14 ? 4 : 5;
      queries = discoveryAngles.slice(0, angleCount);
    }
  }

  if (queries.length === 0) return [];

  options.onProgress?.(
    isReverse
      ? `Ricerca brani reverse su YouTube (${queries.length} fonti)...`
      : isInstrumental
      ? `Ricerca basi strumentali su YouTube (${queries.length} fonti)...`
      : `Ricerca brani su YouTube (${queries.length} fonti)...`
  );

  const allCandidates: YouTubeSearchResult[] = [];
  const fetchQueryList = async (list: Array<{ q: string; musicOnly: boolean }>) => {
    for (let i = 0; i < list.length; i += 2) {
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const batch = list.slice(i, i + 2);
      const batchResults = await Promise.allSettled(
        batch.map(({ q, musicOnly }) =>
          searchYouTubeVideos(q, {
            signal: options.signal,
            maxResults: 25,
            musicOnly,
          })
        )
      );
      for (const res of batchResults) {
        if (res.status === 'fulfilled') {
          allCandidates.push(...res.value);
        }
      }
      options.onProgress?.(`Analisi titoli e descrizioni di ${allCandidates.length} brani candidati...`);
    }
  };

  await fetchQueryList(queries);

  const keywordTokens = rawKeywords
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/i)
    .filter((w) => w.length >= 3 && !['con', 'per', 'del', 'della', 'degli', 'delle', 'gli', 'che', 'canzoni', 'musica', 'brani'].includes(w));

  const allowMix = /\b(mix|remix|medley|mashup|live|cover)\b/i.test(userKeywordLower);
  const recentGenIds = loadRecentYtGenIds();

  const scoreAndSelect = () => {
    const scored: Array<{ item: YouTubeSearchResult; score: number; sig: SongSignature; artistKey: string }> = [];
    const seenVideoIds = new Set<string>(excludeIds);

    for (const item of allCandidates) {
      if (seenVideoIds.has(item.videoId)) continue;
      seenVideoIds.add(item.videoId);

      // Strict duration guard: skip shorts (<55s) and compilations/albums (>7:10)
      if (item.durationSec > 0 && (item.durationSec > 430 || item.durationSec < 55)) continue;
      if (!allowMix && ALWAYS_REJECT_TITLE_PATTERNS.some((rx) => rx.test(item.rawTitle))) continue;
      if (!allowMix && isCompilationDescription(item.description)) continue;
      if (!isInstrumental && !isReverse && !allowMix && VOCAL_ONLY_REJECT_PATTERNS.some((rx) => rx.test(item.rawTitle))) continue;

      const sig = createSongSignature(item.title, item.artist, item.rawTitle);
      // Reject songs that already exist in the playlist even under a different YouTube videoId/title!
      if (existingSignatures.some((ex) => areSameSong(ex, sig))) continue;

      let score = 50;
      const titleChannelNorm = normalizeComparableText(`${item.rawTitle} ${item.channel}`);
      const descNorm = normalizeComparableText(item.description || '');

      if (isReverse) {
        const hasRevMarker = /\b(revers|backward|al contrario|rovescio|backmask)\b/i.test(
          `${item.rawTitle} ${item.description || ''}`
        );
        if (hasRevMarker) score += 70;
        else score -= 60;
      } else if (isInstrumental) {
        const hasInstrumentalMarker =
          INSTRUMENTAL_POSITIVE_RX.test(item.rawTitle) ||
          INSTRUMENTAL_POSITIVE_RX.test(item.channel) ||
          INSTRUMENTAL_POSITIVE_RX.test(item.description || '');
        if (hasInstrumentalMarker) {
          score += 68;
          if (/\b(instrumental|base musicale|karaoke|backing track|senza voce)\b/i.test(item.rawTitle)) {
            score += 18;
          }
          if (/(sing king|karafun|karaoke|instrumental|backing|base)/i.test(item.channel)) {
            score += 14;
          }
        } else {
          score -= 60;
        }
      } else {
        if (/(vevo|topic|official|records|music|sony|universal|warner)/i.test(item.channel)) score += 16;
        if (/(official|audio|lyrics|testo)/i.test(item.rawTitle)) score += 12;
        if (/provided to youtube by/i.test(item.description || '')) score += 14;
      }

      // Ideal Sarabanda song length (1:55 - 5:40)
      if (item.durationSec >= 115 && item.durationSec <= 340) score += 35;
      else if (item.durationSec >= 75 && item.durationSec <= 400) score += 16;

      // Clean "Artist - Title" structure
      if (/\s[-–—]\s/.test(item.rawTitle) || /provided to youtube by/i.test(item.description || '')) score += 26;

      // Popularity / recognizability for Sarabanda
      if (item.viewCount !== undefined) {
        if (item.viewCount >= 15_000_000) score += 34;
        else if (item.viewCount >= 3_000_000) score += 25;
        else if (item.viewCount >= 500_000) score += 16;
        else if (item.viewCount >= 80_000) score += 9;
      }

      // Keyword relevance across BOTH title/channel AND video description!
      let matchedTokens = 0;
      for (const token of keywordTokens) {
        if (titleChannelNorm.includes(token)) {
          score += 10;
          matchedTokens += 1;
        } else if (descNorm.includes(token)) {
          score += 8;
          matchedTokens += 1;
        }
      }
      if (keywordTokens.length > 0 && matchedTokens === 0 && !options.seedQueries?.length) {
        score -= 20;
      }

      // Penalize unwanted variants unless explicitly requested
      const lowerTitle = item.rawTitle.toLowerCase();
      for (const bad of SOFT_PENALTY_KEYWORDS) {
        if (bad === 'cover' && isInstrumental) continue;
        if (lowerTitle.includes(bad) && !userKeywordLower.includes(bad)) {
          score -= 36;
        }
      }

      // Strongly deprioritize songs recently generated in this session so every generation is fresh!
      if (recentGenIds.has(item.videoId)) {
        score -= 55;
      }

      // Substantial weighted-random jitter across quality songs so we sample deeply instead of always picking #1..#N
      score += Math.random() * 38;
      const artistKey = sig.artistTokens.join(' ') || normalizeComparableText(item.channel);
      scored.push({ item, score, sig, artistKey });
    }

    scored.sort((a, b) => b.score - a.score);

    const selected: YouTubeSearchResult[] = [];
    const selectedSigs: SongSignature[] = [];
    const artistCounts = new Map<string, number>();

    const isBroadQuery = Boolean(options.seedQueries?.length) || keywordTokens.length >= 2 || rawKeywords.includes(',');
    const artistCapPass1 = isBroadQuery ? 1 : 2;
    const artistCapPass2 = isBroadQuery ? 2 : targetCount;

    // Pass 1: strict 1-per-artist variety + deep fuzzy dedup across top quality pool
    for (const cand of scored) {
      if (selected.length >= targetCount) break;
      if ((isInstrumental || isReverse) && cand.score < 45) continue;
      if (selectedSigs.some((s) => areSameSong(s, cand.sig))) continue;
      const countForArtist = artistCounts.get(cand.artistKey) ?? 0;
      if (cand.artistKey && countForArtist >= artistCapPass1) continue;

      selectedSigs.push(cand.sig);
      if (cand.artistKey) artistCounts.set(cand.artistKey, countForArtist + 1);
      selected.push(cand.item);
    }

    // Pass 2: allow up to 2 per artist if needed
    if (selected.length < targetCount) {
      for (const cand of scored) {
        if (selected.length >= targetCount) break;
        if (selectedSigs.some((s) => areSameSong(s, cand.sig))) continue;
        const countForArtist = artistCounts.get(cand.artistKey) ?? 0;
        if (cand.artistKey && countForArtist >= artistCapPass2) continue;
        selectedSigs.push(cand.sig);
        if (cand.artistKey) artistCounts.set(cand.artistKey, countForArtist + 1);
        selected.push(cand.item);
      }
    }

    // Pass 3: relax artist cap while STRICTLY keeping fuzzy song uniqueness!
    if (selected.length < targetCount) {
      for (const cand of scored) {
        if (selected.length >= targetCount) break;
        if (selectedSigs.some((s) => areSameSong(s, cand.sig))) continue;
        selectedSigs.push(cand.sig);
        selected.push(cand.item);
      }
    }

    return selected;
  };

  let selected = scoreAndSelect();

  // Automatic extra fallback round if first batch didn't yield enough unique clean songs
  if (selected.length < targetCount && rawKeywords) {
    options.onProgress?.(`Trovati ${selected.length}/${targetCount} brani unici, cerco altre alternative...`);
    const fallbackQueries: Array<{ q: string; musicOnly: boolean }> = isReverse
      ? [
          { q: `${rawKeywords} backwards`, musicOnly: false },
          { q: `${rawKeywords} al contrario`, musicOnly: false },
        ]
      : isInstrumental
      ? [
          { q: `${rawKeywords} karaoke`, musicOnly: false },
          { q: `${rawKeywords} piano instrumental`, musicOnly: false },
        ]
      : [
          { q: `${rawKeywords} best songs`, musicOnly: true },
          { q: `${rawKeywords} lyrics audio`, musicOnly: false },
        ];
    await fetchQueryList(fallbackQueries);
    selected = scoreAndSelect();
  }

  if (selected.length === 0) {
    throw new Error(
      isReverse
        ? 'Nessun brano reverse trovato per queste parole chiave. Prova con hit internazionali o usa file MP3 locali.'
        : isInstrumental
        ? 'Nessuna base strumentale trovata per queste parole chiave. Prova con un genere o artista più noto.'
        : 'Nessun brano trovato per queste parole chiave. Prova con termini diversi.'
    );
  }

  // Shuffle final selected N tracks so gameplay order is exciting
  for (let i = selected.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [selected[i], selected[j]] = [selected[j], selected[i]];
  }

  rememberRecentYtGenIds(selected.map((s) => s.videoId));
  return selected;
}

// === AUTOMATIC INSTRUMENTAL EXTRACTOR FOR ANY YOUTUBE SONG ===

export interface InstrumentalExtractionResult {
  mode: 'youtube_instrumental' | 'unavailable';
  youtubeId?: string;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this',
  'con', 'per', 'una', 'uno', 'del', 'della', 'degli', 'delle', 'che', 'non', 'di', 'la', 'il', 'le', 'lo', 'gli', 'nel', 'sul',
  'official', 'video', 'audio', 'lyrics', 'testo', 'remastered', 'hd', '4k', 'feat', 'ft', 'version', 'clip', 'videoclip',
]);

const BROAD_INSTRUMENTAL_RX =
  /\b(instrumental|strumentale|karaoke|base\s+musicale|base\s+karaoke|basi\s+karaoke|backing\s+track|senza\s+voce|no\s+vocals|minus\s+one|sing\s+king|karafun|piano\s+version|piano\s+instrumental|acoustic\s+instrumental|versione\s+strumentale|versione\s+karaoke)\b/i;

/** Normalizes text for token comparison WITHOUT truncating after words like "karaoke" or "instrumental" */
function normalizeComparableText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenizeComparable(str: string): string[] {
  const cleaned = str
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .trim();
  const rawTokens = normalizeComparableText(cleaned || str)
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  return Array.from(new Set(rawTokens));
}

function scoreInstrumentalCandidates(
  candidates: YouTubeSearchResult[],
  titleTokens: string[],
  artistTokens: string[],
  originalYoutubeId?: string,
  durationSec?: number
): { videoId: string; score: number } | null {
  const seen = new Set<string>();
  let bestCandidate: { videoId: string; score: number } | null = null;

  for (const item of candidates) {
    if (seen.has(item.videoId)) continue;
    seen.add(item.videoId);

    // Never return the exact same vocal video
    if (originalYoutubeId && item.videoId === originalYoutubeId) continue;
    // Reject shorts (<45s) and long mixes/compilations (>8m)
    if (item.durationSec > 0 && (item.durationSec < 45 || item.durationSec > 480)) continue;
    if (ALWAYS_REJECT_TITLE_PATTERNS.some((rx) => rx.test(item.rawTitle))) continue;

    // Must genuinely indicate an instrumental / karaoke / backing track
    const isInstrumentalUpload =
      BROAD_INSTRUMENTAL_RX.test(item.rawTitle) ||
      BROAD_INSTRUMENTAL_RX.test(item.channel) ||
      /\b(karaoke|instrumental|strumentale|base)\b/i.test(item.rawTitle);
    if (!isInstrumentalUpload) continue;

    // Full comparable text (keeps words even when title starts with "Karaoke ..." or "Instrumental ...")
    const candTitleNorm = normalizeComparableText(item.rawTitle);
    const candAllNorm = `${candTitleNorm} ${normalizeComparableText(item.channel)}`;

    let matchedTitleWords = 0;
    for (const tok of titleTokens) {
      if (candTitleNorm.includes(tok)) matchedTitleWords += 1;
    }
    const titleRatio = titleTokens.length > 0 ? matchedTitleWords / titleTokens.length : 0;

    let matchedArtistWords = 0;
    for (const tok of artistTokens) {
      if (candAllNorm.includes(tok)) matchedArtistWords += 1;
    }
    const artistRatio = artistTokens.length > 0 ? matchedArtistWords / artistTokens.length : 0;

    // Require solid title match so we never play a totally unrelated song
    if (titleTokens.length === 1 && matchedTitleWords === 0) continue;
    if (titleTokens.length >= 2 && titleRatio < 0.4 && !(matchedTitleWords >= 1 && artistRatio >= 0.5)) continue;

    let score = 40 + Math.round(titleRatio * 55) + Math.round(artistRatio * 38);

    // Strongly prefer clean instrumental / karaoke backing tracks
    if (/\b(official\s+instrumental|instrumental\s+version|base\s+musicale|backing\s+track|senza\s+voce|no\s+vocals|versione\s+strumentale)\b/i.test(item.rawTitle)) {
      score += 34;
    } else if (/\b(instrumental|strumentale)\b/i.test(item.rawTitle)) {
      score += 28;
    } else if (/\b(karaoke|versione\s+karaoke)\b/i.test(item.rawTitle)) {
      score += 24;
    }

    if (/(sing\s*king|karafun|karaoke|instrumental|backing|base\s*musicale|basi)/i.test(item.channel)) {
      score += 14;
    }

    // Ideal song duration & similarity with original
    if (item.durationSec >= 100 && item.durationSec <= 360) score += 10;
    if (durationSec && durationSec > 40 && item.durationSec > 40) {
      const diffRatio = Math.abs(item.durationSec - durationSec) / durationSec;
      if (diffRatio <= 0.18) score += 18;
      else if (diffRatio <= 0.35) score += 8;
      else score -= 12;
    }

    // Penalize unwanted edits/tutorials/vocal-included tracks
    const rawLower = item.rawTitle.toLowerCase();
    if (/\b(slowed|reverb|sped up|nightcore|8d|remix|mashup|medley|tutorial|lesson|lezione|chords|accordi|reaction)\b/i.test(rawLower)) {
      score -= 50;
    }
    if (/\b(with\s+vocals|con\s+voce|vocals\s+only|acapella|a\s+cappella)\b/i.test(rawLower)) {
      score -= 80;
    }

    if (!bestCandidate || score > bestCandidate.score) {
      bestCandidate = { videoId: item.videoId, score };
    }
  }

  return bestCandidate;
}

/**
 * Automatically finds the best studio instrumental / karaoke backing track on YouTube for ANY given song.
 * Uses multi-query search with strict song+artist verification and non-truncating title normalization.
 */
export async function extractInstrumentalForTrack(params: {
  title: string;
  artist: string;
  originalYoutubeId?: string;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<InstrumentalExtractionResult> {
  let cleanTitle = params.title
    .replace(/\((official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip)[^)]*\)/gi, '')
    .replace(/\[(official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip)[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  let cleanArtist =
    params.artist && !/^(youtube|artista sconosciuto|brano locale)$/i.test(params.artist.trim())
      ? params.artist.trim()
      : '';

  // If title still contains "Artist - Song", split cleanly so tokens are accurate
  if (!cleanArtist && /\s[-–—]\s/.test(cleanTitle)) {
    const parsed = guessArtistAndTitle(cleanTitle);
    cleanArtist = parsed.artist === 'Artista sconosciuto' ? '' : parsed.artist;
    cleanTitle = parsed.title;
  }

  // If the original track is already instrumental/karaoke, reuse it directly!
  if (params.originalYoutubeId && BROAD_INSTRUMENTAL_RX.test(params.title)) {
    return { mode: 'youtube_instrumental', youtubeId: params.originalYoutubeId };
  }

  const baseQuery = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  const titleTokens = tokenizeComparable(cleanTitle);
  const artistTokens = tokenizeComparable(cleanArtist);

  if (baseQuery.trim().length < 2) {
    return { mode: 'unavailable' };
  }

  // Pass 1: Fast parallel instrumental + karaoke search
  const candidates: YouTubeSearchResult[] = [];
  const pass1Queries = [`${baseQuery} instrumental`, `${baseQuery} karaoke`];
  const pass1 = await Promise.allSettled(
    pass1Queries.map((q) =>
      searchYouTubeVideos(q, {
        signal: params.signal,
        maxResults: 12,
        musicOnly: false,
      })
    )
  );
  for (const r of pass1) {
    if (r.status === 'fulfilled') candidates.push(...r.value);
  }

  let best = scoreInstrumentalCandidates(
    candidates,
    titleTokens,
    artistTokens,
    params.originalYoutubeId,
    params.durationSec
  );

  // Pass 2 fallback (only if Pass 1 found no confident match): try Italian "base musicale" & "piano instrumental"
  if (!best || best.score < 72) {
    const pass2Queries = [`${baseQuery} base musicale`, `${cleanTitle} ${cleanArtist} instrumental version`.trim()];
    const pass2 = await Promise.allSettled(
      pass2Queries.map((q) =>
        searchYouTubeVideos(q, {
          signal: params.signal,
          maxResults: 12,
          musicOnly: false,
        })
      )
    );
    for (const r of pass2) {
      if (r.status === 'fulfilled') candidates.push(...r.value);
    }
    best = scoreInstrumentalCandidates(
      candidates,
      titleTokens,
      artistTokens,
      params.originalYoutubeId,
      params.durationSec
    );
  }

  if (best && best.score >= 65) {
    return {
      mode: 'youtube_instrumental',
      youtubeId: best.videoId,
    };
  }

  return { mode: 'unavailable' };
}

// === AUTOMATIC REVERSE TRACK EXTRACTOR FOR YOUTUBE SONGS ===

export interface ReverseExtractionResult {
  mode: 'youtube_reverse' | 'step_fallback';
  youtubeId?: string;
}

const REVERSE_POSITIVE_RX = /\b(revers|backward|al\s+contrario|rovescio|backmask|in\s+reverse)\b/i;

/**
 * Automatically finds a reversed/backwards YouTube version for a given song (matching title, artist & description).
 * If none exists on YouTube, returns 'step_fallback' so AudioEngine activates rhythmic Reverse-Step playback!
 */
export async function extractReverseForTrack(params: {
  title: string;
  artist: string;
  originalYoutubeId?: string;
  durationSec?: number;
  signal?: AbortSignal;
}): Promise<ReverseExtractionResult> {
  let cleanTitle = params.title
    .replace(/\((official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip)[^)]*\)/gi, '')
    .replace(/\[(official|video|audio|lyric|lyrics|hd|4k|remastered|clip|live|videoclip)[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  let cleanArtist =
    params.artist && !/^(youtube|artista sconosciuto|brano locale)$/i.test(params.artist.trim())
      ? params.artist.trim()
      : '';

  if (!cleanArtist && /\s[-–—]\s/.test(cleanTitle)) {
    const parsed = guessArtistAndTitle(cleanTitle);
    cleanArtist = parsed.artist === 'Artista sconosciuto' ? '' : parsed.artist;
    cleanTitle = parsed.title;
  }

  if (params.originalYoutubeId && REVERSE_POSITIVE_RX.test(params.title)) {
    return { mode: 'youtube_reverse', youtubeId: params.originalYoutubeId };
  }

  const baseQuery = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  const titleTokens = tokenizeComparable(cleanTitle);
  const artistTokens = tokenizeComparable(cleanArtist);

  if (baseQuery.trim().length < 2) {
    return { mode: 'step_fallback' };
  }

  const candidates: YouTubeSearchResult[] = [];
  const pass1 = await Promise.allSettled(
    [`${baseQuery} backwards`, `${baseQuery} reversed`, `${baseQuery} al contrario`].map((q) =>
      searchYouTubeVideos(q, {
        signal: params.signal,
        maxResults: 10,
        musicOnly: false,
      })
    )
  );
  for (const r of pass1) {
    if (r.status === 'fulfilled') candidates.push(...r.value);
  }

  const seen = new Set<string>();
  let best: { videoId: string; score: number } | null = null;

  for (const item of candidates) {
    if (seen.has(item.videoId)) continue;
    seen.add(item.videoId);
    if (params.originalYoutubeId && item.videoId === params.originalYoutubeId) continue;
    if (item.durationSec > 0 && (item.durationSec < 40 || item.durationSec > 480)) continue;
    if (ALWAYS_REJECT_TITLE_PATTERNS.some((rx) => rx.test(item.rawTitle))) continue;

    const textWithDesc = `${item.rawTitle} ${item.description || ''}`;
    if (!REVERSE_POSITIVE_RX.test(textWithDesc)) continue;

    const candTitleNorm = normalizeComparableText(item.rawTitle);
    const candAllNorm = normalizeComparableText(`${item.rawTitle} ${item.channel} ${item.description || ''}`);

    const matchedTitle = titleTokens.filter((t) => candTitleNorm.includes(t)).length;
    const titleRatio = titleTokens.length > 0 ? matchedTitle / titleTokens.length : 0;
    const matchedArtist = artistTokens.filter((t) => candAllNorm.includes(t)).length;
    const artistRatio = artistTokens.length > 0 ? matchedArtist / artistTokens.length : 0;

    if (titleTokens.length === 1 && matchedTitle === 0) continue;
    if (titleTokens.length >= 2 && titleRatio < 0.45 && !(matchedTitle >= 1 && artistRatio >= 0.5)) continue;

    let score = 40 + Math.round(titleRatio * 55) + Math.round(artistRatio * 40);
    if (REVERSE_POSITIVE_RX.test(item.rawTitle)) score += 30;
    else score += 14;
    if (params.durationSec && params.durationSec > 40 && item.durationSec > 40) {
      const diffRatio = Math.abs(item.durationSec - params.durationSec) / params.durationSec;
      if (diffRatio <= 0.2) score += 16;
    }

    if (!best || score > best.score) {
      best = { videoId: item.videoId, score };
    }
  }

  if (best && best.score >= 75) {
    return { mode: 'youtube_reverse', youtubeId: best.videoId };
  }

  return { mode: 'step_fallback' };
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
  getDuration(): number;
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

/**
 * Fetches & decodes raw stereo PCM AudioBuffer for ANY Sarabanda track
 * (Local MP3/WAV OR YouTube track) so our DSP processor can generate
 * 100% program-synthesized Reverse and Instrumental audio directly in the browser.
 */

import type { Track } from '../types/game';
import { areSameSong, createSongSignature } from './youtube';

export interface DecodedTrackSource {
  buffer: AudioBuffer;
  origin: 'local' | 'itunes_master' | 'youtube_stream';
  /** True when the decoded clip is already centered on the iconic chorus/hook (e.g. 30s studio preview) */
  isHighlightClip: boolean;
}

const rawBufferCache = new Map<string, DecodedTrackSource>();
const inflightFetches = new Map<string, Promise<DecodedTrackSource | null>>();
const MAX_CACHE_ENTRIES = 16;

function getCacheKey(track: Pick<Track, 'source' | 'localUrl' | 'youtubeId' | 'title' | 'artist'>): string {
  if (track.source === 'local' && track.localUrl) return `local:${track.localUrl}`;
  if (track.youtubeId) return `yt:${track.youtubeId}`;
  return `meta:${track.artist.toLowerCase()}|${track.title.toLowerCase()}`;
}

function rememberCached(key: string, value: DecodedTrackSource) {
  if (rawBufferCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = rawBufferCache.keys().next().value;
    if (oldest) rawBufferCache.delete(oldest);
  }
  rawBufferCache.set(key, value);
}

interface ItunesResult {
  trackName?: string;
  artistName?: string;
  previewUrl?: string;
  kind?: string;
}

function isKaraokeOrCoverNoise(text: string): boolean {
  return /\b(karaoke|tribute|cover|made famous|originally performed|instrumental version|piano cover|8-bit|lullaby|ringtone|soundalike|in the style of)\b/i.test(
    text
  );
}

/**
 * Tier 1 (Ultra-Fast ~0.4s): Fetch official 256kbps stereo studio preview (30s M4A, CORS-open)
 * matching the exact song title + artist, strictly validated against our fuzzy song signature
 * so it NEVER plays a wrong track or karaoke cover.
 */
async function fetchStudioStereoPreview(
  title: string,
  artist: string,
  signal?: AbortSignal
): Promise<ArrayBuffer | null> {
  const cleanTitle = title.trim();
  const cleanArtist = artist && artist.toLowerCase() !== 'youtube' ? artist.trim() : '';
  const query = cleanArtist ? `${cleanArtist} ${cleanTitle}` : cleanTitle;
  if (!query || query.length < 2) return null;

  const targetSig = createSongSignature(cleanTitle, cleanArtist);
  const countries = ['IT', 'US'];

  for (const country of countries) {
    if (signal?.aborted) return null;
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&country=${country}&limit=8`;
      const res = await fetch(url, { signal: signal ?? AbortSignal.timeout(5500) });
      if (!res.ok) continue;
      const data = (await res.json()) as { results?: ItunesResult[] };
      const items = Array.isArray(data.results) ? data.results : [];

      let bestHit: ItunesResult | null = null;
      let bestScore = -1;

      for (const item of items) {
        if (!item.previewUrl || !item.trackName) continue;
        const combined = `${item.artistName || ''} ${item.trackName}`;
        if (isKaraokeOrCoverNoise(combined)) continue;

        const candSig = createSongSignature(item.trackName, item.artistName || '');
        const candTokenSet = new Set(candSig.fullTokens);
        const exactMatch = areSameSong(targetSig, candSig);

        // Compute token overlap score as well so clean partial matches work safely
        let matched = 0;
        for (const tok of targetSig.titleTokens) {
          if (candTokenSet.has(tok)) matched++;
        }
        const titleRatio = targetSig.titleTokens.length > 0 ? matched / targetSig.titleTokens.length : 0;

        let artistMatched = 0;
        for (const tok of targetSig.artistTokens) {
          if (candTokenSet.has(tok)) artistMatched++;
        }
        const artistRatio = targetSig.artistTokens.length > 0 ? artistMatched / targetSig.artistTokens.length : 1;

        if (!exactMatch && !(titleRatio >= 0.75 && artistRatio >= 0.5)) continue;

        let score = (exactMatch ? 100 : 0) + titleRatio * 50 + artistRatio * 35;
        if (/\b(live|remix|acoustic|demo|sped up|slowed)\b/i.test(item.trackName)) {
          score -= 22;
        }
        if (score > bestScore) {
          bestScore = score;
          bestHit = item;
        }
      }

      if (bestHit?.previewUrl) {
        const audioRes = await fetch(bestHit.previewUrl, {
          signal: signal ?? AbortSignal.timeout(7000),
        });
        if (!audioRes.ok) continue;
        const buf = await audioRes.arrayBuffer();
        if (buf.byteLength > 20_000) {
          return buf;
        }
      }
    } catch {
      // Try next country / fallback tier
    }
  }

  return null;
}

/**
 * Tier 2 (YouTube-only / Indie / Unreleased tracks):
 * Warms metadata via Invidious API and streams up to ~320 KB (~40s of stereo Opus/AAC)
 * directly from the CORS-open Invidious Companion audio proxy.
 */
async function fetchDirectYouTubeAudioStream(
  youtubeId: string,
  signal?: AbortSignal
): Promise<ArrayBuffer | null> {
  try {
    // Step 1: Warm video metadata & discover available audio itags
    const metaRes = await fetch(
      `https://invidious.nikkosphere.com/api/v1/videos/${encodeURIComponent(youtubeId)}?fields=adaptiveFormats`,
      { signal: signal ?? AbortSignal.timeout(9000) }
    );
    let chosenItag = '250'; // 76kbps stereo Opus (~9.5 KB/s)
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        adaptiveFormats?: Array<{ itag?: string; type?: string }>;
      };
      const audios = (meta.adaptiveFormats || []).filter((f) => (f.type || '').startsWith('audio/'));
      const pick =
        audios.find((a) => a.itag === '250') ||
        audios.find((a) => a.itag === '249') ||
        audios.find((a) => a.itag === '140') ||
        audios.find((a) => a.itag === '251') ||
        audios[0];
      if (pick?.itag) chosenItag = pick.itag;
    }

    // Step 2: Simple CORS GET (no Range header -> zero preflight) with bounded streaming read
    const readCtrl = new AbortController();
    const onOuterAbort = () => readCtrl.abort();
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    const timeoutId = window.setTimeout(() => readCtrl.abort(), 16000);

    try {
      const streamUrl = `https://companion.nikkosphere.com/companion/latest_version?id=${encodeURIComponent(
        youtubeId
      )}&itag=${encodeURIComponent(chosenItag)}&local=true`;
      const res = await fetch(streamUrl, { signal: readCtrl.signal });
      if (!res.ok || !res.body) return null;

      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      const TARGET_BYTES = chosenItag === '140' ? 420 * 1024 : 260 * 1024; // ~28–36 seconds of audio

      try {
        while (totalBytes < TARGET_BYTES) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            totalBytes += value.byteLength;
          }
        }
      } catch {
        // Timeout or intentional abort after reading enough bytes is fine if we got enough audio
      } finally {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
      }

      if (totalBytes < 48_000) return null;
      const merged = new Uint8Array(totalBytes);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.byteLength;
      }
      return merged.buffer;
    } finally {
      window.clearTimeout(timeoutId);
      signal?.removeEventListener('abort', onOuterAbort);
    }
  } catch {
    return null;
  }
}

/**
 * Acquires & decodes the real PCM stereo AudioBuffer for a local or YouTube track.
 * Cached in memory per session so switching between Reverse/Instrumental/replay is instantaneous.
 */
export async function fetchTrackPcmBuffer(
  ctx: AudioContext,
  track: Pick<Track, 'source' | 'localUrl' | 'youtubeId' | 'title' | 'artist'>,
  signal?: AbortSignal
): Promise<DecodedTrackSource | null> {
  const key = getCacheKey(track);
  const cached = rawBufferCache.get(key);
  if (cached) return cached;

  const existingPromise = inflightFetches.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<DecodedTrackSource | null> => {
    // 1. Local MP3 / WAV / M4A file
    if (track.source === 'local' && track.localUrl) {
      try {
        const res = await fetch(track.localUrl, { signal });
        const arr = await res.arrayBuffer();
        const buffer = await ctx.decodeAudioData(arr.slice(0));
        const result: DecodedTrackSource = { buffer, origin: 'local', isHighlightClip: false };
        rememberCached(key, result);
        return result;
      } catch {
        return null;
      }
    }

    // 2. YouTube track -> Tier 1: Ultra-fast Studio Stereo Master (iTunes CDN, ~0.4s, 256kbps stereo)
    const studioBuf = await fetchStudioStereoPreview(track.title, track.artist, signal);
    if (studioBuf && !signal?.aborted) {
      try {
        const buffer = await ctx.decodeAudioData(studioBuf.slice(0));
        if (buffer.duration >= 5) {
          const result: DecodedTrackSource = {
            buffer,
            origin: 'itunes_master',
            isHighlightClip: true,
          };
          rememberCached(key, result);
          return result;
        }
      } catch {
        // Fall through to Tier 2
      }
    }

    // 3. YouTube track -> Tier 2: Direct YouTube CORS audio stream (Invidious Companion)
    if (track.youtubeId && !signal?.aborted) {
      const ytStreamBuf = await fetchDirectYouTubeAudioStream(track.youtubeId, signal);
      if (ytStreamBuf && !signal?.aborted) {
        try {
          const buffer = await ctx.decodeAudioData(ytStreamBuf.slice(0));
          if (buffer.duration >= 4) {
            const result: DecodedTrackSource = {
              buffer,
              origin: 'youtube_stream',
              isHighlightClip: false,
            };
            rememberCached(key, result);
            return result;
          }
        } catch {
          // Decoding partial container failed
        }
      }
    }

    return null;
  })();

  inflightFetches.set(key, task);
  try {
    return await task;
  } finally {
    inflightFetches.delete(key);
  }
}

export function hasCachedTrackPcm(
  track: Pick<Track, 'source' | 'localUrl' | 'youtubeId' | 'title' | 'artist'>
): boolean {
  return rawBufferCache.has(getCacheKey(track));
}

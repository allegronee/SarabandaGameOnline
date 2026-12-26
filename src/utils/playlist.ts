import type { PlaybackRate, QuizChoice, Track } from '../types/game';
import { SUPPORTED_PLAYBACK_RATES } from '../types/game';

const STORAGE_KEY = 'sarabanda_playlist_v1';

export function createTrackId(): string {
  return `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizePlaybackRate(val: unknown): PlaybackRate {
  const num = Number(val);
  if ((SUPPORTED_PLAYBACK_RATES as readonly number[]).includes(num)) {
    return num as PlaybackRate;
  }
  return 1;
}

export interface CategoryPreset {
  id: string;
  name: string;
  emoji: string;
  description: string;
  accentClass: string;
  queries: string[];
  defaultKeywords: string;
  defaultPlaybackRate?: PlaybackRate;
  defaultDurationSeconds?: number;
}

export const CATEGORY_PRESETS: CategoryPreset[] = [
  {
    id: 'italiani_sanremo',
    name: 'Classici Italiani & Sanremo',
    emoji: '🇮🇹',
    description: 'Vasco, Battisti, 883, Celentano, Rino Gaetano, Sanremo',
    accentClass: 'border-emerald-400/40 bg-emerald-950/25 hover:border-emerald-400/75',
    queries: [
      'classici musica italiana canzone',
      'canzoni sanremo famose',
      'vasco rossi battisti 883 celentano',
      'rino gaetano lucio dalla ligabue',
    ],
    defaultKeywords: 'classici musica italiana sanremo',
  },
  {
    id: 'anni_80_90',
    name: "Hit Anni '80 & '90",
    emoji: '🪩',
    description: 'Queen, a-ha, Michael Jackson, Madonna, Eurodance',
    accentClass: 'border-fuchsia-400/40 bg-fuchsia-950/25 hover:border-fuchsia-400/75',
    queries: [
      '80s pop hits official video',
      '90s biggest hits official video',
      'musica anni 80 90 italiana',
      '90s eurodance hits official',
    ],
    defaultKeywords: 'hit anni 80 90 pop dance',
  },
  {
    id: 'rock_leggende',
    name: 'Rock & Leggende',
    emoji: '🎸',
    description: "Queen, AC/DC, Nirvana, Guns N' Roses, Coldplay, Måneskin",
    accentClass: 'border-rose-400/40 bg-rose-950/25 hover:border-rose-400/75',
    queries: [
      'classic rock songs official video',
      'queen acdc nirvana guns n roses',
      'rock hits 2000s official video',
      'rock italiano vasco ligabue maneskin',
    ],
    defaultKeywords: 'rock classico e moderno',
  },
  {
    id: 'pop_tormentoni',
    name: 'Pop & Tormentoni Oggi',
    emoji: '🔥',
    description: 'Hit radio italiane e internazionali recenti',
    accentClass: 'border-amber-400/40 bg-amber-950/25 hover:border-amber-400/75',
    queries: [
      'tormentoni estivi italiani ufficiali',
      'hit italiane 2024 2025 official video',
      'pop hits official video dua lipa weeknd',
      'mahmood blanco annalisa lazza elodie',
    ],
    defaultKeywords: 'pop tormentoni hit attuali',
  },
  {
    id: 'sigle_tv_anime',
    name: 'Sigle TV, Anime & Film',
    emoji: '🎬',
    description: 'Dragon Ball, Pokémon, Lupin, Cristina D’Avena, Cinema',
    accentClass: 'border-cyan-400/40 bg-cyan-950/25 hover:border-cyan-400/75',
    queries: [
      'sigle cartoni animati italiani cristina d avena',
      'sigle anime dragon ball pokemon lupin italiano',
      'famous movie soundtrack main theme',
      'colonne sonore film famosi',
    ],
    defaultKeywords: 'sigle anime cartoni e colonne sonore',
  },
  {
    id: 'dance_party',
    name: 'Dance, Club & Party',
    emoji: '🎧',
    description: "Gigi D'Agostino, Gabry Ponte, Avicii, Daft Punk, Guetta",
    accentClass: 'border-indigo-400/40 bg-indigo-950/25 hover:border-indigo-400/75',
    queries: [
      'dance party hits official video',
      'gigi d agostino gabry ponte eiffel 65',
      'avicii david guetta calvin harris daft punk',
      'disco dance hits 2000s official',
    ],
    defaultKeywords: 'dance party club elettronica',
  },
  {
    id: 'rap_trap_italia',
    name: 'Rap & Trap Italia',
    emoji: '🎤',
    description: 'Marracash, Fabri Fibra, Sfera, Geolier, Lazza, Salmo',
    accentClass: 'border-purple-400/40 bg-purple-950/25 hover:border-purple-400/75',
    queries: [
      'rap italiano classici fabri fibra marracash salmo',
      'trap italiana sfera ebbasta geolier lazza',
      'hip hop italiano club dogo gue tedua',
    ],
    defaultKeywords: 'rap e trap italiana',
  },
  {
    id: 'disney_cartoni',
    name: 'Disney & Musical',
    emoji: '🏰',
    description: 'Il Re Leone, Frozen, Aladdin, La Sirenetta in italiano',
    accentClass: 'border-sky-400/40 bg-sky-950/25 hover:border-sky-400/75',
    queries: [
      'canzoni disney italiano ufficiali',
      're leone frozen aladdin canzone italiano',
      'sirenetta bella e la bestia mulan italiano',
    ],
    defaultKeywords: 'canzoni disney italiano',
  },
  {
    id: 'indie_italia',
    name: 'Indie & Cantautori',
    emoji: '🌟',
    description: 'Pinguini Tattici Nucleari, Calcutta, Gazzelle, Cremonini',
    accentClass: 'border-teal-400/40 bg-teal-950/25 hover:border-teal-400/75',
    queries: [
      'pinguini tattici nucleari calcutta gazzelle',
      'cesare cremonini brunori sas coez',
      'indie italiano hit famose official',
    ],
    defaultKeywords: 'indie italiano cantautori',
  },
  {
    id: 'slow_motion_hits',
    name: 'Sfida Slow Motion (0.5x)',
    emoji: '🐢',
    description: 'Grandi hit riprodotte a metà velocità (0.5x) per una sfida super tecnica',
    accentClass: 'border-violet-400/50 bg-violet-950/30 hover:border-violet-400/80',
    queries: [
      'hit anni 80 90 famose official video',
      'canzoni italiane famosissime official',
      'classic rock pop hits official video',
      'tormentoni pop famosi official video',
    ],
    defaultKeywords: 'grandi classici pop rock italiani e internazionali',
    defaultPlaybackRate: 0.5,
  },
  {
    id: 'turbo_hits',
    name: 'Sfida Turbo (1.5x)',
    emoji: '🚀',
    description: 'Successi pop e rock accelerati a 1.5x: chi ha i riflessi migliori?',
    accentClass: 'border-pink-400/50 bg-pink-950/30 hover:border-pink-400/80',
    queries: [
      'Queen Michael Jackson Coldplay official video',
      'Vasco Rossi 883 Ligabue Lucio Battisti official',
      'pop rock hits famose official audio',
      'sanremo successi famosi official video',
    ],
    defaultKeywords: 'grandi hit pop rock italiani e internazionali',
    defaultPlaybackRate: 1.5,
  },
];

/** Built-in Italian & international classics (lightweight YouTube metadata only) */
export function getDemoPlaylist(): Track[] {
  return [
    {
      id: createTrackId(),
      title: 'Nel blu dipinto di blu (Volare)',
      artist: 'Domenico Modugno',
      youtubeId: 'Z-DVi0ugelc',
      youtubeUrl: 'https://www.youtube.com/watch?v=Z-DVi0ugelc',
      startTime: 18,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Azzurro',
      artist: 'Adriano Celentano',
      youtubeId: 'Q1VGoKBKR3I',
      youtubeUrl: 'https://www.youtube.com/watch?v=Q1VGoKBKR3I',
      startTime: 14,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Sarà perché ti amo',
      artist: 'Ricchi e Poveri',
      youtubeId: 'Nn1Ie17J7A0',
      youtubeUrl: 'https://www.youtube.com/watch?v=Nn1Ie17J7A0',
      startTime: 12,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Ma il cielo è sempre più blu',
      artist: 'Rino Gaetano',
      youtubeId: 'K2m3x8l4R8Y',
      youtubeUrl: 'https://www.youtube.com/watch?v=K2m3x8l4R8Y',
      startTime: 10,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Gloria',
      artist: 'Umberto Tozzi',
      youtubeId: 'n4RjJKxsamQ',
      youtubeUrl: 'https://www.youtube.com/watch?v=n4RjJKxsamQ',
      startTime: 15,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Take On Me',
      artist: 'a-ha',
      youtubeId: 'djV11Xbc914',
      youtubeUrl: 'https://www.youtube.com/watch?v=djV11Xbc914',
      startTime: 18,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Billie Jean',
      artist: 'Michael Jackson',
      youtubeId: 'Zi_XLOBDo_Y',
      youtubeUrl: 'https://www.youtube.com/watch?v=Zi_XLOBDo_Y',
      startTime: 28,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Never Gonna Give You Up',
      artist: 'Rick Astley',
      youtubeId: 'dQw4w9WgXcQ',
      youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      startTime: 18,
      playbackRate: 1,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Bohemian Rhapsody',
      artist: 'Queen',
      youtubeId: 'fJ9rUzIMcZQ',
      youtubeUrl: 'https://www.youtube.com/watch?v=fJ9rUzIMcZQ',
      startTime: 50,
      playbackRate: 1,
      embedStatus: 'untested',
    },
  ];
}

/** Extra fallback distractors for Auto-Mode multiple choice when the playlist has fewer than 4 songs */
const FALLBACK_DISTRACTORS: Array<{ title: string; artist: string }> = [
  { title: 'Albachiara', artist: 'Vasco Rossi' },
  { title: 'L’italiano', artist: 'Toto Cutugno' },
  { title: 'La canzone del sole', artist: 'Lucio Battisti' },
  { title: 'Felicità', artist: 'Al Bano & Romina Power' },
  { title: '50 Special', artist: 'Lùnapop' },
  { title: 'Hanno ucciso l’Uomo Ragno', artist: '883' },
  { title: 'Vita spericolata', artist: 'Vasco Rossi' },
  { title: 'Certe notti', artist: 'Ligabue' },
  { title: 'Brividi', artist: 'Mahmood & Blanco' },
  { title: 'Zitti e buoni', artist: 'Måneskin' },
  { title: 'Il ragazzo della via Gluck', artist: 'Adriano Celentano' },
  { title: 'Caruso', artist: 'Lucio Dalla' },
  { title: 'Sweet Child O’ Mine', artist: 'Guns N’ Roses' },
  { title: 'Dancing Queen', artist: 'ABBA' },
];

export function buildQuizChoices(correctTrack: Track, allTracks: Track[]): QuizChoice[] {
  const pool: Array<{ id: string; label: string; sublabel: string }> = [];
  const usedTitles = new Set<string>([correctTrack.title.toLowerCase().trim()]);

  // Prefer other tracks from the playlist first
  const others = allTracks
    .filter((t) => t.id !== correctTrack.id)
    .sort(() => Math.random() - 0.5);

  for (const t of others) {
    const key = t.title.toLowerCase().trim();
    if (!usedTitles.has(key)) {
      usedTitles.add(key);
      pool.push({ id: t.id, label: t.title, sublabel: t.artist });
    }
    if (pool.length === 3) break;
  }

  // Top up with built-in distractors if playlist has < 4 tracks
  if (pool.length < 3) {
    const shuffledFallback = [...FALLBACK_DISTRACTORS].sort(() => Math.random() - 0.5);
    for (let i = 0; i < shuffledFallback.length && pool.length < 3; i++) {
      const f = shuffledFallback[i];
      const key = f.title.toLowerCase().trim();
      if (!usedTitles.has(key)) {
        usedTitles.add(key);
        pool.push({ id: `fake_${i}`, label: f.title, sublabel: f.artist });
      }
    }
  }

  const choices: QuizChoice[] = [
    { id: correctTrack.id, label: correctTrack.title, sublabel: correctTrack.artist },
    ...pool,
  ];

  // Fisher-Yates shuffle
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

export function savePlaylistToStorage(tracks: Track[]) {
  try {
    // Store ONLY lightweight metadata (youtubeId, startTime, durationSeconds, playbackRate, title, artist, pointsMultiplier)
    const serializable = tracks
      .filter((t) => Boolean(t.youtubeId))
      .map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        youtubeId: t.youtubeId,
        youtubeUrl: t.youtubeUrl || `https://www.youtube.com/watch?v=${t.youtubeId}`,
        startTime: Math.max(0, Math.round(Number(t.startTime) || 0)),
        durationSeconds:
          t.durationSeconds && t.durationSeconds > 0 ? Math.round(t.durationSeconds) : undefined,
        videoDurationSec:
          t.videoDurationSec && t.videoDurationSec > 0 ? Math.round(t.videoDurationSec) : undefined,
        playbackRate: normalizePlaybackRate(t.playbackRate),
        pointsMultiplier: t.pointsMultiplier === 2 || t.pointsMultiplier === 3 ? t.pointsMultiplier : undefined,
        year: t.year,
      }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // ignore quota errors
  }
}

export function loadPlaylistFromStorage(): Track[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Array<Partial<Track>>;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is Partial<Track> & { youtubeId: string } => Boolean(t && typeof t.youtubeId === 'string' && t.youtubeId.length === 11))
      .map((t) => ({
        id: t.id || createTrackId(),
        title: String(t.title || 'Senza titolo'),
        artist: String(t.artist || 'Artista'),
        youtubeId: t.youtubeId,
        youtubeUrl: t.youtubeUrl || `https://www.youtube.com/watch?v=${t.youtubeId}`,
        startTime: Number.isFinite(t.startTime) ? Math.max(0, Math.round(t.startTime!)) : 0,
        durationSeconds:
          t.durationSeconds && Number(t.durationSeconds) > 0 ? Math.round(Number(t.durationSeconds)) : undefined,
        videoDurationSec:
          t.videoDurationSec && Number(t.videoDurationSec) > 0 ? Math.round(Number(t.videoDurationSec)) : undefined,
        playbackRate: normalizePlaybackRate(t.playbackRate),
        pointsMultiplier: t.pointsMultiplier === 2 || t.pointsMultiplier === 3 ? t.pointsMultiplier : undefined,
        year: t.year,
        embedStatus: 'untested',
      }));
  } catch {
    return [];
  }
}

export function exportPlaylistJson(tracks: Track[]): string {
  const payload = {
    app: 'SONGSHOT',
    version: 3,
    exportedAt: new Date().toISOString(),
    tracks: tracks.map((t) => ({
      title: t.title,
      artist: t.artist,
      youtubeVideoId: t.youtubeId,
      youtubeId: t.youtubeId,
      youtubeUrl: t.youtubeUrl || `https://www.youtube.com/watch?v=${t.youtubeId}`,
      startSeconds: t.startTime,
      startTime: t.startTime,
      durationSeconds: t.durationSeconds,
      playbackRate: normalizePlaybackRate(t.playbackRate),
      pointsMultiplier: t.pointsMultiplier,
      year: t.year,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function importPlaylistJson(rawJson: string): Track[] {
  const parsed = JSON.parse(rawJson) as
    | { tracks?: Array<Partial<Track> & { youtubeVideoId?: string; startSeconds?: number }> }
    | Array<Partial<Track> & { youtubeVideoId?: string; startSeconds?: number }>;
  const list = Array.isArray(parsed) ? parsed : parsed.tracks;
  if (!Array.isArray(list)) {
    throw new Error('Formato JSON non valido.');
  }

  return list
    .map((item) => {
      const vid = item?.youtubeVideoId || item?.youtubeId;
      if (!vid || typeof vid !== 'string' || vid.length !== 11) return null;
      const startSec = Number(item.startSeconds ?? item.startTime) || 0;
      const track: Track = {
        id: createTrackId(),
        title: String(item.title || 'Senza titolo'),
        artist: String(item.artist || 'Artista sconosciuto'),
        youtubeId: vid,
        youtubeUrl: item.youtubeUrl || `https://www.youtube.com/watch?v=${vid}`,
        startTime: Math.max(0, Math.round(startSec)),
        durationSeconds:
          item.durationSeconds && Number(item.durationSeconds) > 0
            ? Math.round(Number(item.durationSeconds))
            : undefined,
        playbackRate: normalizePlaybackRate(item.playbackRate),
        pointsMultiplier:
          item.pointsMultiplier === 2 || item.pointsMultiplier === 3 ? item.pointsMultiplier : undefined,
        year: item.year,
        embedStatus: 'untested',
      };
      return track;
    })
    .filter((t): t is Track => t !== null);
}

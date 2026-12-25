import type { QuizChoice, Track } from '../types/game';
import { guessArtistAndTitle } from '../audio/youtube';

const STORAGE_KEY = 'sarabanda_playlist_v1';

export function createTrackId(): string {
  return `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface CategoryPreset {
  id: string;
  name: string;
  emoji: string;
  description: string;
  accentClass: string;
  queries: string[];
  defaultKeywords: string;
  instrumentalOnly?: boolean;
  reverseOnly?: boolean;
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
    id: 'strumentali_karaoke',
    name: 'Hit in Strumentale (DSP)',
    emoji: '🎹',
    description: 'Grandi hit originali a cui il programma rimuove la voce in DSP',
    accentClass: 'border-pink-400/50 bg-pink-950/30 hover:border-pink-400/80',
    queries: [
      'Queen Michael Jackson Coldplay official video',
      'Vasco Rossi 883 Ligabue Lucio Battisti official',
      'pop rock hits famose official audio',
      'sanremo successi famosi official video',
    ],
    defaultKeywords: 'grandi hit pop rock italiani e internazionali',
    instrumentalOnly: true,
  },
  {
    id: 'reverse_hits',
    name: 'Hit al Contrario (Reverse)',
    emoji: '⏪',
    description: 'Grandi classici originali riprodotti in Reverse PCM dal programma',
    accentClass: 'border-violet-400/50 bg-violet-950/30 hover:border-violet-400/80',
    queries: [
      'hit anni 80 90 famose official video',
      'canzoni italiane famosissime official',
      'classic rock pop hits official video',
      'tormentoni pop famosi official video',
    ],
    defaultKeywords: 'grandi classici pop rock italiani e internazionali',
    reverseOnly: true,
  },
];

/** Parse a local audio filename like "01 - Vasco Rossi - Albachiara.mp3" */
export function parseLocalFileName(fileName: string): { artist: string; title: string } {
  const withoutExt = fileName.replace(/\.[^/.]+$/, '').replace(/^\d+[\s._-]+/, '').trim();
  return guessArtistAndTitle(withoutExt, 'Brano Locale');
}

/** Built-in Italian & international classics (embed-friendly YouTube audio/lyrics/official links) */
export function getDemoPlaylist(): Track[] {
  return [
    {
      id: createTrackId(),
      title: 'Nel blu dipinto di blu (Volare)',
      artist: 'Domenico Modugno',
      source: 'youtube',
      youtubeId: 'Z-DVi0ugelc',
      youtubeUrl: 'https://www.youtube.com/watch?v=Z-DVi0ugelc',
      startTime: 18,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Azzurro',
      artist: 'Adriano Celentano',
      source: 'youtube',
      youtubeId: 'Q1VGoKBKR3I',
      youtubeUrl: 'https://www.youtube.com/watch?v=Q1VGoKBKR3I',
      startTime: 14,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Sarà perché ti amo',
      artist: 'Ricchi e Poveri',
      source: 'youtube',
      youtubeId: 'Nn1Ie17J7A0',
      youtubeUrl: 'https://www.youtube.com/watch?v=Nn1Ie17J7A0',
      startTime: 12,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Ma il cielo è sempre più blu',
      artist: 'Rino Gaetano',
      source: 'youtube',
      youtubeId: 'K2m3x8l4R8Y',
      youtubeUrl: 'https://www.youtube.com/watch?v=K2m3x8l4R8Y',
      startTime: 10,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Gloria',
      artist: 'Umberto Tozzi',
      source: 'youtube',
      youtubeId: 'n4RjJKxsamQ',
      youtubeUrl: 'https://www.youtube.com/watch?v=n4RjJKxsamQ',
      startTime: 15,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Take On Me',
      artist: 'a-ha',
      source: 'youtube',
      youtubeId: 'djV11Xbc914',
      youtubeUrl: 'https://www.youtube.com/watch?v=djV11Xbc914',
      startTime: 18,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Billie Jean',
      artist: 'Michael Jackson',
      source: 'youtube',
      youtubeId: 'Zi_XLOBDo_Y',
      youtubeUrl: 'https://www.youtube.com/watch?v=Zi_XLOBDo_Y',
      startTime: 28,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Never Gonna Give You Up',
      artist: 'Rick Astley',
      source: 'youtube',
      youtubeId: 'dQw4w9WgXcQ',
      youtubeUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      startTime: 18,
      embedStatus: 'untested',
    },
    {
      id: createTrackId(),
      title: 'Bohemian Rhapsody',
      artist: 'Queen',
      source: 'youtube',
      youtubeId: 'fJ9rUzIMcZQ',
      youtubeUrl: 'https://www.youtube.com/watch?v=fJ9rUzIMcZQ',
      startTime: 50,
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
    // Persist YouTube tracks cleanly (keep cached instrumental/reverse IDs + custom round modifiers, strip volatile runtime fields)
    const serializable = tracks
      .filter((t) => t.source === 'youtube')
      .map(
        ({
          localUrl: _l,
          embedStatus: _s,
          embedError: _e,
          instrumentalStatus: _ist,
          reverseStatus: _rst,
          ...rest
        }) => rest
      );
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // ignore quota errors
  }
}

export function loadPlaylistFromStorage(): Track[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Track[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t) => t && t.source === 'youtube' && t.youtubeId)
      .map((t) => ({
        ...t,
        id: t.id || createTrackId(),
        startTime: Number.isFinite(t.startTime) ? t.startTime : 0,
        embedStatus: 'untested',
        instrumentalStatus: t.instrumentalYoutubeId ? 'ready' : undefined,
        reverseStatus: t.reverseYoutubeId ? 'ready' : undefined,
      }));
  } catch {
    return [];
  }
}

export function exportPlaylistJson(tracks: Track[]): string {
  const payload = {
    app: 'SarabandaGameOnline',
    version: 2,
    exportedAt: new Date().toISOString(),
    tracks: tracks.map((t) => ({
      title: t.title,
      artist: t.artist,
      source: t.source,
      youtubeId: t.youtubeId,
      youtubeUrl: t.youtubeUrl,
      fileName: t.fileName,
      startTime: t.startTime,
      playStyle: t.playStyle,
      pointsMultiplier: t.pointsMultiplier,
      year: t.year,
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function importPlaylistJson(rawJson: string): Track[] {
  const parsed = JSON.parse(rawJson) as { tracks?: Array<Partial<Track>> } | Array<Partial<Track>>;
  const list = Array.isArray(parsed) ? parsed : parsed.tracks;
  if (!Array.isArray(list)) {
    throw new Error('Formato JSON non valido.');
  }

  return list
    .filter((item) => item && (item.youtubeId || item.source === 'local'))
    .map((item) => ({
      id: createTrackId(),
      title: String(item.title || 'Senza titolo'),
      artist: String(item.artist || 'Artista sconosciuto'),
      source: item.source === 'local' ? 'local' : 'youtube',
      youtubeId: item.youtubeId,
      youtubeUrl: item.youtubeUrl || (item.youtubeId ? `https://www.youtube.com/watch?v=${item.youtubeId}` : undefined),
      fileName: item.fileName,
      startTime: Number(item.startTime) || 0,
      playStyle:
        item.playStyle === 'instrumental' || item.playStyle === 'reverse' ? item.playStyle : undefined,
      pointsMultiplier:
        item.pointsMultiplier === 2 || item.pointsMultiplier === 3 ? item.pointsMultiplier : undefined,
      year: item.year,
      embedStatus: 'untested',
    }));
}

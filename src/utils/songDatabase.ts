/**
 * Internal Curated Song Database + Community / Player-Creatable Songs & Custom Presets.
 * - Instant 0ms randomized song generation by keywords/tags without repeating top results
 * - Players & hosts can add their own songs with tags and create reusable Custom Presets
 * - Export/Import JSON bundle to share custom databases & presets between devices
 */

import type { Track, TrackPlayStyle } from '../types/game';
import { areSameSong, createSongSignature } from '../audio/youtube';

export interface DatabaseSong {
  id: string;
  title: string;
  artist: string;
  youtubeId: string;
  tags: string[];
  startTime?: number;
  isCustom?: boolean;
  addedBy?: string;
  createdAt?: number;
}

export interface CustomCategoryPreset {
  id: string;
  name: string;
  emoji: string;
  description: string;
  keywords: string;
  authorName: string;
  createdAt: number;
  playStyle?: TrackPlayStyle;
  /** Optional explicit curated track list; when empty, samples dynamically by keywords/tags */
  tracks: Array<{
    title: string;
    artist: string;
    youtubeId: string;
    startTime: number;
    playStyle?: TrackPlayStyle;
    pointsMultiplier?: 1 | 2 | 3;
  }>;
}

const CUSTOM_SONGS_KEY = 'sarabanda_custom_song_db_v1';
const CUSTOM_PRESETS_KEY = 'sarabanda_custom_presets_v1';
const RECENT_DB_PICKS_KEY = 'sarabanda_recent_db_picks_v1';

/** Curated, embed-friendly catalog spanning Italian classics, Sanremo, 80s/90s, Rock, Pop, Dance, Rap, Anime & Disney */
export const BUILT_IN_SONG_DB: DatabaseSong[] = [
  // Classici Italiani & Sanremo
  { id: 'db_it_1', title: 'Albachiara', artist: 'Vasco Rossi', youtubeId: 'Er2tKUSv1CY', tags: ['italiani', 'classici', 'rock', 'vasco', 'anni 70', 'anni 80', 'cantautori'], startTime: 22 },
  { id: 'db_it_2', title: "L'Italiano", artist: 'Toto Cutugno', youtubeId: 'TYtdYslLY9I', tags: ['italiani', 'sanremo', 'classici', 'anni 80', 'party'], startTime: 18 },
  { id: 'db_it_3', title: 'Volare (Nel Blu Dipinto Di Blu)', artist: 'Domenico Modugno', youtubeId: 'Z-DVi0ugelc', tags: ['italiani', 'sanremo', 'classici', 'anni 50', 'anni 60', 'party'], startTime: 15 },
  { id: 'db_it_4', title: 'Sarà Perché Ti Amo', artist: 'Ricchi e Poveri', youtubeId: 'Nn1Ie3_xS_I', tags: ['italiani', 'sanremo', 'anni 80', 'party', 'dance', 'classici'], startTime: 16 },
  { id: 'db_it_5', title: "Hanno Ucciso l'Uomo Ragno", artist: '883', youtubeId: 'Y69kWH2y3OM', tags: ['italiani', 'anni 90', 'pop', '883', 'max pezzali', 'classici'], startTime: 14 },
  { id: 'db_it_6', title: 'Ma Il Cielo È Sempre Più Blu', artist: 'Rino Gaetano', youtubeId: 'k7q2yH0P2p0', tags: ['italiani', 'cantautori', 'classici', 'anni 70', 'party'], startTime: 12 },
  { id: 'db_it_7', title: 'Azzurro', artist: 'Adriano Celentano', youtubeId: 'Q1VGoKBKR3I', tags: ['italiani', 'classici', 'anni 60', 'party'], startTime: 15 },
  { id: 'db_it_8', title: 'La Canzone del Sole', artist: 'Lucio Battisti', youtubeId: 'L_qD62fB6I8', tags: ['italiani', 'cantautori', 'classici', 'anni 70', 'battisti'], startTime: 18 },
  { id: 'db_it_9', title: 'Felicità', artist: 'Al Bano & Romina Power', youtubeId: 'Q0wZQbK938Y', tags: ['italiani', 'sanremo', 'anni 80', 'classici', 'party'], startTime: 14 },
  { id: 'db_it_10', title: 'Gloria', artist: 'Umberto Tozzi', youtubeId: 'vJ3xTjvj9tw', tags: ['italiani', 'anni 70', 'anni 80', 'pop', 'party', 'classici'], startTime: 18 },
  { id: 'db_it_11', title: 'Ti Amo', artist: 'Umberto Tozzi', youtubeId: 'X4Y5W4E7R0o', tags: ['italiani', 'anni 70', 'classici', 'romantiche'], startTime: 14 },
  { id: 'db_it_12', title: 'Gianna', artist: 'Rino Gaetano', youtubeId: 'mG2b-Y70xO8', tags: ['italiani', 'sanremo', 'anni 70', 'cantautori', 'party'], startTime: 15 },
  { id: 'db_it_13', title: 'Vita Spericolata', artist: 'Vasco Rossi', youtubeId: '9W8gL1P3mX8', tags: ['italiani', 'sanremo', 'rock', 'vasco', 'anni 80'], startTime: 20 },
  { id: 'db_it_14', title: 'Sei Un Mito', artist: '883', youtubeId: '7kM9pW1qP2M', tags: ['italiani', 'anni 90', 'pop', '883', 'party'], startTime: 16 },
  { id: 'db_it_15', title: '50 Special', artist: 'Lùnapop', youtubeId: 'x8qY8o2b3fM', tags: ['italiani', 'anni 90', 'anni 2000', 'pop', 'cremonini', 'party', 'estate'], startTime: 14 },
  { id: 'db_it_16', title: 'Certe Notti', artist: 'Ligabue', youtubeId: 'jH7V8e2hK4U', tags: ['italiani', 'rock', 'anni 90', 'ligabue', 'classici'], startTime: 18 },
  { id: 'db_it_17', title: 'Il Ballo del Qua Qua', artist: 'Romina Power', youtubeId: 'f4Y9K8zQ3L0', tags: ['italiani', 'party', 'anni 80', 'trash'], startTime: 10 },
  { id: 'db_it_18', title: 'Laura Non C’è', artist: 'Nek', youtubeId: '6lM6S0t_N3w', tags: ['italiani', 'sanremo', 'anni 90', 'pop', 'rock'], startTime: 16 },
  { id: 'db_it_19', title: 'Destinazione Paradiso', artist: 'Gianluca Grignani', youtubeId: 'Q3F1vW2y7sQ', tags: ['italiani', 'sanremo', 'anni 90', 'rock'], startTime: 18 },
  { id: 'db_it_20', title: 'Zitti e Buoni', artist: 'Måneskin', youtubeId: 'QN1odfjtMoo', tags: ['italiani', 'sanremo', 'rock', 'eurovision', 'oggi', 'pop'], startTime: 16 },
  { id: 'db_it_21', title: 'Soldi', artist: 'Mahmood', youtubeId: '22lISUXgSUw', tags: ['italiani', 'sanremo', 'pop', 'oggi', 'urban'], startTime: 14 },
  { id: 'db_it_22', title: 'Sinceramente', artist: 'Annalisa', youtubeId: '6l7yB0X0g7Q', tags: ['italiani', 'sanremo', 'pop', 'dance', 'oggi', 'tormentoni'], startTime: 15 },
  { id: 'db_it_23', title: 'La Noia', artist: 'Angelina Mango', youtubeId: 'TO8n_3d_5rM', tags: ['italiani', 'sanremo', 'pop', 'oggi', 'tormentoni'], startTime: 15 },
  { id: 'db_it_24', title: 'Ricordi', artist: 'Pinguini Tattici Nucleari', youtubeId: 'pY2F4h7C1bU', tags: ['italiani', 'indie', 'pop', 'oggi', 'cantautori'], startTime: 18 },
  { id: 'db_it_25', title: 'Pastello Bianco', artist: 'Pinguini Tattici Nucleari', youtubeId: '2h9J6y1E8L8', tags: ['italiani', 'indie', 'pop', 'oggi'], startTime: 16 },
  { id: 'db_it_26', title: 'Cosa Mi Manchi a Fare', artist: 'Calcutta', youtubeId: 'J1s5Q6W9kZ4', tags: ['italiani', 'indie', 'cantautori'], startTime: 18 },

  // Anni '80 & '90 Internazionali
  { id: 'db_80_1', title: 'Take On Me', artist: 'a-ha', youtubeId: 'djV11Xbc914', tags: ['anni 80', 'pop', 'synth', 'hit', 'party', 'internazionali'], startTime: 18 },
  { id: 'db_80_2', title: 'Billie Jean', artist: 'Michael Jackson', youtubeId: 'Zi_XLOBDo_Y', tags: ['anni 80', 'pop', 'dance', 'michael jackson', 'classici', 'internazionali'], startTime: 28 },
  { id: 'db_80_3', title: 'Thriller', artist: 'Michael Jackson', youtubeId: 'sOnqjkJTMaA', tags: ['anni 80', 'pop', 'dance', 'halloween', 'classici'], startTime: 62 },
  { id: 'db_80_4', title: 'Like a Prayer', artist: 'Madonna', youtubeId: '79fzeNUqQbQ', tags: ['anni 80', 'pop', 'madonna', 'classici', 'party'], startTime: 22 },
  { id: 'db_80_5', title: 'Girls Just Want to Have Fun', artist: 'Cyndi Lauper', youtubeId: 'PIb6AZdTr-A', tags: ['anni 80', 'pop', 'party', 'classici'], startTime: 18 },
  { id: 'db_80_6', title: 'Never Gonna Give You Up', artist: 'Rick Astley', youtubeId: 'dQw4w9WgXcQ', tags: ['anni 80', 'pop', 'dance', 'meme', 'party'], startTime: 18 },
  { id: 'db_80_7', title: 'Sweet Dreams (Are Made of This)', artist: 'Eurythmics', youtubeId: 'qeMFqkcPYcg', tags: ['anni 80', 'synth', 'pop', 'rock', 'dance'], startTime: 14 },
  { id: 'db_80_8', title: 'Africa', artist: 'Toto', youtubeId: 'FTQbiNvZqaY', tags: ['anni 80', 'rock', 'pop', 'classici'], startTime: 22 },
  { id: 'db_80_9', title: 'Every Breath You Take', artist: 'The Police', youtubeId: 'OMOGaugKpzs', tags: ['anni 80', 'rock', 'pop', 'classici'], startTime: 16 },
  { id: 'db_80_10', title: 'Wake Me Up Before You Go-Go', artist: 'Wham!', youtubeId: 'pIgZ7gMze7A', tags: ['anni 80', 'pop', 'party', 'dance'], startTime: 15 },
  { id: 'db_90_1', title: 'Wannabe', artist: 'Spice Girls', youtubeId: 'gJLIiF15wjQ', tags: ['anni 90', 'pop', 'party', 'dance'], startTime: 16 },
  { id: 'db_90_2', title: '...Baby One More Time', artist: 'Britney Spears', youtubeId: 'C-u5WLJ9Yk4', tags: ['anni 90', 'pop', 'party', 'classici'], startTime: 16 },
  { id: 'db_90_3', title: 'I Want It That Way', artist: 'Backstreet Boys', youtubeId: '4fndeDfaWCg', tags: ['anni 90', 'pop', 'boyband', 'party'], startTime: 16 },
  { id: 'db_90_4', title: 'Barbie Girl', artist: 'Aqua', youtubeId: 'ZyhrYis509A', tags: ['anni 90', 'dance', 'pop', 'party', 'trash'], startTime: 14 },
  { id: 'db_90_5', title: 'Rhythm Is a Dancer', artist: 'Snap!', youtubeId: 'JYIaWeVL1JM', tags: ['anni 90', 'dance', 'club', 'eurodance', 'party'], startTime: 18 },

  // Rock & Leggende
  { id: 'db_rk_1', title: 'Bohemian Rhapsody', artist: 'Queen', youtubeId: 'fJ9rUzIMcZQ', tags: ['rock', 'leggende', 'queen', 'anni 70', 'classici'], startTime: 50 },
  { id: 'db_rk_2', title: "Don't Stop Me Now", artist: 'Queen', youtubeId: 'HgzGwKwLmgM', tags: ['rock', 'leggende', 'queen', 'anni 70', 'party'], startTime: 35 },
  { id: 'db_rk_3', title: 'We Will Rock You', artist: 'Queen', youtubeId: '-tJYN-eG1zk', tags: ['rock', 'leggende', 'queen', 'stadio', 'classici'], startTime: 10 },
  { id: 'db_rk_4', title: 'Smells Like Teen Spirit', artist: 'Nirvana', youtubeId: 'hTWKbfoikeg', tags: ['rock', 'grunge', 'anni 90', 'leggende', 'nirvana'], startTime: 14 },
  { id: 'db_rk_5', title: "Sweet Child O' Mine", artist: "Guns N' Roses", youtubeId: '1w7OgIMMRc4', tags: ['rock', 'anni 80', 'leggende', 'chitarra'], startTime: 10 },
  { id: 'db_rk_6', title: 'Back In Black', artist: 'AC/DC', youtubeId: 'pAgnJDJN4VA', tags: ['rock', 'hard rock', 'anni 80', 'leggende'], startTime: 12 },
  { id: 'db_rk_7', title: 'Highway to Hell', artist: 'AC/DC', youtubeId: 'l482T0yNkeo', tags: ['rock', 'hard rock', 'anni 70', 'leggende'], startTime: 10 },
  { id: 'db_rk_8', title: "Livin' On A Prayer", artist: 'Bon Jovi', youtubeId: 'lDK9QqIzhwk', tags: ['rock', 'anni 80', 'leggende', 'party'], startTime: 35 },
  { id: 'db_rk_9', title: 'Eye of the Tiger', artist: 'Survivor', youtubeId: 'btPJPFnesV4', tags: ['rock', 'anni 80', 'film', 'colonne sonore', 'sport'], startTime: 14 },
  { id: 'db_rk_10', title: 'Viva La Vida', artist: 'Coldplay', youtubeId: 'dvgZkm1xWPE', tags: ['rock', 'pop', 'anni 2000', 'coldplay'], startTime: 14 },
  { id: 'db_rk_11', title: 'In The End', artist: 'Linkin Park', youtubeId: 'eVTXPUF4Oz4', tags: ['rock', 'nu metal', 'anni 2000', 'linkin park'], startTime: 16 },
  { id: 'db_rk_12', title: 'Seven Nation Army', artist: 'The White Stripes', youtubeId: '0J2QdDbelmY', tags: ['rock', 'anni 2000', 'stadio', 'calcio', 'party'], startTime: 8 },
  { id: 'db_rk_13', title: 'Wonderwall', artist: 'Oasis', youtubeId: 'bx1Bh8ZvH84', tags: ['rock', 'britpop', 'anni 90', 'oasis'], startTime: 16 },

  // Pop & Tormentoni Oggi / 2010s-2020s
  { id: 'db_pop_1', title: 'Blinding Lights', artist: 'The Weeknd', youtubeId: '4NRXx6U8ABQ', tags: ['pop', 'oggi', 'dance', 'synth', 'hit', 'tormentoni'], startTime: 26 },
  { id: 'db_pop_2', title: 'Levitating', artist: 'Dua Lipa', youtubeId: 'TUVcZfQe-Kw', tags: ['pop', 'oggi', 'dance', 'party', 'hit'], startTime: 18 },
  { id: 'db_pop_3', title: 'Uptown Funk', artist: 'Mark Ronson ft. Bruno Mars', youtubeId: 'OPf0YbXqDm0', tags: ['pop', 'funk', 'dance', 'party', 'tormentoni'], startTime: 20 },
  { id: 'db_pop_4', title: 'Shape of You', artist: 'Ed Sheeran', youtubeId: 'JGwWNGJdvx8', tags: ['pop', 'oggi', 'hit', 'tormentoni'], startTime: 16 },
  { id: 'db_pop_5', title: 'Flowers', artist: 'Miley Cyrus', youtubeId: 'G7KNmW9a75Y', tags: ['pop', 'oggi', 'hit', 'radio'], startTime: 18 },
  { id: 'db_pop_6', title: 'As It Was', artist: 'Harry Styles', youtubeId: 'H5v3kku4y6Q', tags: ['pop', 'oggi', 'hit', 'radio'], startTime: 15 },
  { id: 'db_pop_7', title: 'Bad Guy', artist: 'Billie Eilish', youtubeId: 'DyDfgMOUjCI', tags: ['pop', 'oggi', 'hit'], startTime: 15 },
  { id: 'db_pop_8', title: 'Shake It Off', artist: 'Taylor Swift', youtubeId: 'nfWlot6h_JM', tags: ['pop', 'party', 'hit', 'dance'], startTime: 16 },
  { id: 'db_pop_9', title: 'Despacito', artist: 'Luis Fonsi ft. Daddy Yankee', youtubeId: 'kJQP7kiw5Fk', tags: ['pop', 'latino', 'estate', 'tormentoni', 'party'], startTime: 26 },
  { id: 'db_pop_10', title: 'Waka Waka', artist: 'Shakira', youtubeId: 'pRpeEdMmmQ0', tags: ['pop', 'estate', 'party', 'calcio', 'tormentoni'], startTime: 18 },

  // Dance, Club & Party
  { id: 'db_dn_1', title: "L'Amour Toujours", artist: "Gigi D'Agostino", youtubeId: 'w15oWDh02K4', tags: ['dance', 'club', 'party', 'anni 90', 'anni 2000', 'italiani', 'gigi'], startTime: 26 },
  { id: 'db_dn_2', title: 'Blue (Da Ba Dee)', artist: 'Eiffel 65', youtubeId: '68ugkg9RePc', tags: ['dance', 'club', 'party', 'anni 90', 'italiani', 'eurodance'], startTime: 22 },
  { id: 'db_dn_3', title: 'Freed From Desire', artist: 'Gala', youtubeId: 'p3l7fgvrEKM', tags: ['dance', 'club', 'party', 'anni 90', 'stadio'], startTime: 18 },
  { id: 'db_dn_4', title: 'Get Lucky', artist: 'Daft Punk ft. Pharrell', youtubeId: '5NV6Rdv1a3I', tags: ['dance', 'funk', 'club', 'party', 'pop'], startTime: 18 },
  { id: 'db_dn_5', title: 'One More Time', artist: 'Daft Punk', youtubeId: 'FGBhQbmPwH8', tags: ['dance', 'club', 'party', 'anni 2000', 'elettronica'], startTime: 18 },
  { id: 'db_dn_6', title: 'Wake Me Up', artist: 'Avicii', youtubeId: 'IcrbM1l_BoI', tags: ['dance', 'club', 'edm', 'party', 'pop'], startTime: 22 },
  { id: 'db_dn_7', title: 'Levels', artist: 'Avicii', youtubeId: '_ovdm2yX4MA', tags: ['dance', 'club', 'edm', 'party'], startTime: 25 },
  { id: 'db_dn_8', title: 'Titanium', artist: 'David Guetta ft. Sia', youtubeId: 'JRfuAukYTKg', tags: ['dance', 'club', 'edm', 'pop', 'party'], startTime: 22 },
  { id: 'db_dn_9', title: 'Sandstorm', artist: 'Darude', youtubeId: 'y6120QOlsfU', tags: ['dance', 'club', 'trance', 'meme', 'party'], startTime: 18 },
  { id: 'db_dn_10', title: 'La Danza delle Streghe', artist: 'Gabry Ponte', youtubeId: '3k7wL0aP9b8', tags: ['dance', 'italiani', 'anni 2000', 'party', 'club'], startTime: 16 },

  // Rap & Hip Hop
  { id: 'db_rp_1', title: 'Lose Yourself', artist: 'Eminem', youtubeId: '_Yhyp-_hX2s', tags: ['rap', 'hip hop', 'film', 'anni 2000', 'eminem'], startTime: 35 },
  { id: 'db_rp_2', title: 'Without Me', artist: 'Eminem', youtubeId: 'YVkUvmDQ3HY', tags: ['rap', 'hip hop', 'anni 2000', 'party'], startTime: 22 },
  { id: 'db_rp_3', title: 'Applausi per Fibra', artist: 'Fabri Fibra', youtubeId: 'M3C2v3Q9h2M', tags: ['rap', 'italiani', 'hip hop', 'anni 2000', 'fibra'], startTime: 18 },
  { id: 'db_rp_4', title: 'Tranne Te', artist: 'Fabri Fibra', youtubeId: 'l2p5qW7b6Q4', tags: ['rap', 'italiani', 'party', 'hip hop'], startTime: 16 },
  { id: 'db_rp_5', title: 'Cenere', artist: 'Lazza', youtubeId: 'p0vL6y8L1vA', tags: ['rap', 'trap', 'italiani', 'sanremo', 'oggi'], startTime: 16 },
  { id: 'db_rp_6', title: "I P' Me, Tu P' Te", artist: 'Geolier', youtubeId: 'r6yE2m7W4sE', tags: ['rap', 'trap', 'italiani', 'sanremo', 'oggi'], startTime: 16 },

  // Sigle TV, Anime, Film & Disney
  { id: 'db_tv_1', title: 'What’s My Destiny Dragon Ball', artist: 'Giorgio Vanni', youtubeId: 'c3F7rP6e0zM', tags: ['sigle', 'anime', 'cartoni', 'dragon ball', 'giorgio vanni', 'italiani'], startTime: 14 },
  { id: 'db_tv_2', title: 'Pokémon (Oltre i Cieli dell’Avventura)', artist: 'Giorgio Vanni', youtubeId: 'eR8v2P5y4jQ', tags: ['sigle', 'anime', 'cartoni', 'pokemon', 'giorgio vanni', 'italiani'], startTime: 12 },
  { id: 'db_tv_3', title: 'Occhi di Gatto', artist: "Cristina D'Avena", youtubeId: 'Q5L0dK7w6gM', tags: ['sigle', 'anime', 'cartoni', 'cristina d avena', 'anni 80', 'italiani'], startTime: 12 },
  { id: 'db_tv_4', title: 'Kiss Me Licia', artist: "Cristina D'Avena", youtubeId: '4x5fB7pL2sE', tags: ['sigle', 'anime', 'cartoni', 'cristina d avena', 'anni 80', 'italiani'], startTime: 12 },
  { id: 'db_tv_5', title: 'All’Arrembaggio (One Piece)', artist: 'Cristina D’Avena & Giorgio Vanni', youtubeId: '6nY5kC2r1wA', tags: ['sigle', 'anime', 'cartoni', 'one piece', 'italiani'], startTime: 12 },
  { id: 'db_tv_6', title: 'All’Alba Sorgerò (Frozen)', artist: 'Serena Autieri', youtubeId: '6jWsHlA2sQ4', tags: ['disney', 'cartoni', 'musical', 'film', 'frozen', 'italiani'], startTime: 18 },
  { id: 'db_tv_7', title: 'Hakuna Matata (Il Re Leone)', artist: 'Disney Italia', youtubeId: 'n3B7yK2m5pQ', tags: ['disney', 'cartoni', 'musical', 'film', 're leone', 'italiani'], startTime: 14 },
  { id: 'db_tv_8', title: 'In Fondo al Mar (La Sirenetta)', artist: 'Disney Italia', youtubeId: 'w9F4jM3t2bE', tags: ['disney', 'cartoni', 'musical', 'film', 'sirenetta', 'italiani'], startTime: 14 },
  { id: 'db_tv_9', title: 'My Heart Will Go On (Titanic)', artist: 'Céline Dion', youtubeId: 'FHG2oizTlpY', tags: ['film', 'colonne sonore', 'anni 90', 'classici', 'romantiche'], startTime: 22 },
  { id: 'db_tv_10', title: 'Ghostbusters', artist: 'Ray Parker Jr.', youtubeId: 'Fe93CLbHjxQ', tags: ['film', 'colonne sonore', 'anni 80', 'party', 'sigle'], startTime: 18 },
];

export function loadCustomDatabaseSongs(): DatabaseSong[] {
  try {
    const raw = localStorage.getItem(CUSTOM_SONGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomDatabaseSongs(songs: DatabaseSong[]) {
  try {
    localStorage.setItem(CUSTOM_SONGS_KEY, JSON.stringify(songs));
  } catch {
    // ignore quota
  }
}

export function getAllDatabaseSongs(): DatabaseSong[] {
  return [...loadCustomDatabaseSongs(), ...BUILT_IN_SONG_DB];
}

export function addSongToDatabase(input: {
  title: string;
  artist: string;
  youtubeId: string;
  tags: string[];
  startTime?: number;
  addedBy?: string;
}): { added: boolean; song?: DatabaseSong; reason?: string } {
  const cleanTitle = input.title.trim();
  const cleanArtist = input.artist.trim() || 'Artista';
  const cleanYtId = input.youtubeId.trim();
  if (!cleanTitle || !cleanYtId) {
    return { added: false, reason: 'Titolo e ID YouTube obbligatori.' };
  }

  const all = getAllDatabaseSongs();
  const candSig = createSongSignature(cleanTitle, cleanArtist);
  for (const existing of all) {
    if (
      existing.youtubeId === cleanYtId ||
      areSameSong(createSongSignature(existing.title, existing.artist), candSig)
    ) {
      return { added: false, reason: `"${cleanTitle}" è già presente nel database.` };
    }
  }

  const cleanTags = Array.from(
    new Set(
      input.tags
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length >= 2)
    )
  );
  if (cleanTags.length === 0) cleanTags.push('community');

  const newSong: DatabaseSong = {
    id: `db_usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    title: cleanTitle,
    artist: cleanArtist,
    youtubeId: cleanYtId,
    tags: cleanTags,
    startTime: Math.max(0, Math.round(input.startTime ?? 0)),
    isCustom: true,
    addedBy: input.addedBy?.trim() || 'Giocatore',
    createdAt: Date.now(),
  };

  const current = loadCustomDatabaseSongs();
  saveCustomDatabaseSongs([newSong, ...current]);
  return { added: true, song: newSong };
}

export function removeCustomSongFromDatabase(songId: string): DatabaseSong[] {
  const next = loadCustomDatabaseSongs().filter((s) => s.id !== songId);
  saveCustomDatabaseSongs(next);
  return next;
}

export function loadCustomPresets(): CustomCategoryPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomPresets(presets: CustomCategoryPreset[]) {
  try {
    localStorage.setItem(CUSTOM_PRESETS_KEY, JSON.stringify(presets));
  } catch {
    // ignore quota
  }
}

export function createCustomPreset(input: {
  name: string;
  emoji?: string;
  description?: string;
  keywords?: string;
  authorName?: string;
  playStyle?: TrackPlayStyle;
  tracks?: Track[];
}): CustomCategoryPreset {
  const ytTracks = (input.tracks || [])
    .filter((t) => t.source === 'youtube' && t.youtubeId)
    .map((t) => ({
      title: t.title,
      artist: t.artist,
      youtubeId: t.youtubeId!,
      startTime: Math.max(0, Math.round(t.startTime || 0)),
      playStyle: t.playStyle,
      pointsMultiplier: t.pointsMultiplier,
    }));

  const preset: CustomCategoryPreset = {
    id: `preset_usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim().slice(0, 40) || 'Preset Personalizzato',
    emoji: input.emoji?.trim() || '⭐',
    description:
      input.description?.trim().slice(0, 90) ||
      (ytTracks.length > 0
        ? `${ytTracks.length} brani creati da ${input.authorName || 'Giocatore'}`
        : `Parole chiave: ${input.keywords || 'mix'}`),
    keywords: input.keywords?.trim() || input.name.trim(),
    authorName: input.authorName?.trim() || 'Giocatore',
    createdAt: Date.now(),
    playStyle: input.playStyle,
    tracks: ytTracks,
  };

  const current = loadCustomPresets();
  saveCustomPresets([preset, ...current]);
  return preset;
}

export function deleteCustomPreset(presetId: string): CustomCategoryPreset[] {
  const next = loadCustomPresets().filter((p) => p.id !== presetId);
  saveCustomPresets(next);
  return next;
}

function getRecentDbPicks(): Set<string> {
  try {
    const raw = sessionStorage.getItem(RECENT_DB_PICKS_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function recordRecentDbPicks(videoIds: string[]) {
  try {
    const prev = Array.from(getRecentDbPicks());
    const merged = [...videoIds, ...prev].slice(0, 60);
    sessionStorage.setItem(RECENT_DB_PICKS_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
}

function normalizeToken(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Samples N diverse, non-duplicate songs from the Internal + Player-Created Song Database
 * matching freeform keywords/tags, avoiding recently picked tracks so every draw is fresh!
 */
export function sampleSongsFromDatabase(options: {
  keywords?: string;
  count: number;
  excludeVideoIds?: Set<string>;
  excludeTracks?: Array<{ title: string; artist: string }>;
}): DatabaseSong[] {
  const all = getAllDatabaseSongs();
  const excludeIds = new Set(options.excludeVideoIds ?? []);
  const existingSigs = (options.excludeTracks ?? []).map((t) => createSongSignature(t.title, t.artist));
  const recentPicks = getRecentDbPicks();

  const rawKw = normalizeToken(options.keywords || '');
  const kwTokens = rawKw
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['canzoni', 'brani', 'musica', 'song', 'songs', 'music', 'hit', 'hits'].includes(w));

  const scored: Array<{ song: DatabaseSong; score: number }> = [];

  for (const song of all) {
    if (excludeIds.has(song.youtubeId)) continue;
    const sig = createSongSignature(song.title, song.artist);
    if (existingSigs.some((es) => areSameSong(es, sig))) continue;

    const hay = normalizeToken(`${song.title} ${song.artist} ${song.tags.join(' ')}`);
    let score = 0;

    if (kwTokens.length === 0) {
      // No keyword filter -> every song is eligible with random variety!
      score = 20 + Math.random() * 40;
    } else {
      let matched = 0;
      for (const tok of kwTokens) {
        if (song.tags.some((t) => normalizeToken(t).includes(tok))) {
          score += 30;
          matched++;
        } else if (hay.includes(tok)) {
          score += 22;
          matched++;
        }
      }
      if (matched === 0) continue;
      // Bonus for custom player-added songs that match keywords!
      if (song.isCustom) score += 12;
      // Randomize within matched songs so we don't always return the same top items
      score += Math.random() * 28;
    }

    // Strongly deprioritize songs already picked recently in this session
    if (recentPicks.has(song.youtubeId)) {
      score -= 45;
    }

    scored.push({ song, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const picked: DatabaseSong[] = [];
  const pickedSigs: ReturnType<typeof createSongSignature>[] = [];
  const artistCount = new Map<string, number>();

  for (const passLimit of [1, 2, 4]) {
    for (const entry of scored) {
      if (picked.length >= options.count) break;
      if (picked.some((p) => p.youtubeId === entry.song.youtubeId)) continue;
      const sig = createSongSignature(entry.song.title, entry.song.artist);
      if (pickedSigs.some((ps) => areSameSong(ps, sig))) continue;
      const aKey = normalizeToken(entry.song.artist);
      const count = artistCount.get(aKey) ?? 0;
      if (count >= passLimit) continue;

      picked.push(entry.song);
      pickedSigs.push(sig);
      artistCount.set(aKey, count + 1);
    }
    if (picked.length >= options.count) break;
  }

  if (picked.length > 0) {
    recordRecentDbPicks(picked.map((p) => p.youtubeId));
  }
  return picked;
}

export function exportDatabaseJson(): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      customSongs: loadCustomDatabaseSongs(),
      customPresets: loadCustomPresets(),
    },
    null,
    2
  );
}

export function importDatabaseJson(raw: string): { addedSongs: number; addedPresets: number } {
  const parsed = JSON.parse(raw) as {
    customSongs?: DatabaseSong[];
    customPresets?: CustomCategoryPreset[];
  };
  let addedSongs = 0;
  let addedPresets = 0;

  if (Array.isArray(parsed.customSongs)) {
    for (const s of parsed.customSongs) {
      if (s && s.title && s.youtubeId) {
        const res = addSongToDatabase({
          title: s.title,
          artist: s.artist || 'Artista',
          youtubeId: s.youtubeId,
          tags: Array.isArray(s.tags) ? s.tags : ['import'],
          startTime: s.startTime,
          addedBy: s.addedBy,
        });
        if (res.added) addedSongs++;
      }
    }
  }

  if (Array.isArray(parsed.customPresets)) {
    const existing = loadCustomPresets();
    const existingNames = new Set(existing.map((p) => p.name.toLowerCase()));
    const toAdd: CustomCategoryPreset[] = [];
    for (const p of parsed.customPresets) {
      if (!p || !p.name || existingNames.has(p.name.toLowerCase())) continue;
      toAdd.push({
        ...p,
        id: `preset_usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      });
      existingNames.add(p.name.toLowerCase());
      addedPresets++;
    }
    if (toAdd.length > 0) {
      saveCustomPresets([...toAdd, ...existing]);
    }
  }

  return { addedSongs, addedPresets };
}

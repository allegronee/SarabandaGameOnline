import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  AudioLines,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Dices,
  Download,
  Eye,
  FileAudio,
  Flame,
  FolderHeart,
  Globe,
  GripVertical,
  Heart,
  KeyRound,
  Link2,
  ListVideo,
  Loader2,
  Music,
  Play,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Square,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import type { Track, TrackPlayStyle } from '../types/game';
import { computeAutoStartTime, type AutoStartStrategy } from '../audio/autoCue';
import { TrackWaveformCue } from './TrackWaveformCue';
import { telemetryRecordYouTubeSearch } from '../utils/telemetry';
import { buildRandomCustomMix } from '../utils/gameModes';
import {
  areSameSong,
  createSongSignature,
  fetchYouTubeMetadata,
  fetchYouTubePlaylistVideoIds,
  formatVideoDuration,
  generateSmartYouTubeTracks,
  getSavedYouTubeApiKey,
  isExplicitPlaylistUrl,
  parseYouTubePlaylistId,
  parseYouTubeUrl,
  saveYouTubeApiKey,
  searchYouTubeVideos,
  testYouTubeEmbed,
  type YouTubeSearchResult,
} from '../audio/youtube';
import {
  CATEGORY_PRESETS,
  createTrackId,
  exportPlaylistJson,
  getDemoPlaylist,
  importPlaylistJson,
  parseLocalFileName,
  type CategoryPreset,
} from '../utils/playlist';
import {
  deletePlaylistFromActiveAccount,
  savePlaylistToActiveAccount,
  type UserProfile,
} from '../utils/accounts';
import {
  addSongToDatabase,
  COMMUNITY_CATEGORY_LABELS,
  createCustomPreset,
  deleteCustomPreset,
  deleteUserCommunityPlaylist,
  exportDatabaseJson,
  getAllCommunityPlaylists,
  getAllDatabaseSongs,
  getLikedCommunityIds,
  importDatabaseJson,
  loadCustomPresets,
  publishCommunityPlaylist,
  recordCommunityPlaylistPlay,
  removeCustomSongFromDatabase,
  sampleSongsFromDatabase,
  toggleCommunityPlaylistLike,
  type CommunityCategoryId,
  type CommunityPlaylist,
  type CustomCategoryPreset,
  type DatabaseSong,
} from '../utils/songDatabase';

interface PlaylistEditorProps {
  tracks: Track[];
  currentTrackIndex: number;
  onChange: (tracks: Track[]) => void;
  onSelectTrack?: (index: number) => void;
  account?: UserProfile | null;
  onRequestLogin?: () => void;
  defaultInstrumental?: boolean;
  defaultReverse?: boolean;
  isCustomMixMode?: boolean;
  onEnableCustomMix?: () => void;
  defaultAutoCueStrategy?: AutoStartStrategy;
}

type AddHubTab = 'auto' | 'database' | 'search' | 'links' | 'local';

function cyclePlayStyle(current?: TrackPlayStyle): TrackPlayStyle {
  if (current === 'instrumental') return 'reverse';
  if (current === 'reverse') return 'normal';
  return 'instrumental';
}

function cycleMultiplier(current?: 1 | 2 | 3): 1 | 2 | 3 {
  if (current === 2) return 3;
  if (current === 3) return 1;
  return 2;
}

export function PlaylistEditor({
  tracks,
  currentTrackIndex,
  onChange,
  onSelectTrack,
  account,
  onRequestLogin,
  defaultInstrumental = false,
  defaultReverse = false,
  isCustomMixMode = false,
  onEnableCustomMix,
  defaultAutoCueStrategy = 'skip_intro',
}: PlaylistEditorProps) {
  // Top-level 2-section switcher: "Crea tu" vs "Community"
  const [playlistSection, setPlaylistSection] = useState<'create' | 'community'>('create');

  // Community Playlists Gallery state
  const [communityPlaylists, setCommunityPlaylists] = useState<CommunityPlaylist[]>(() => getAllCommunityPlaylists());
  const [likedCommunityIds, setLikedCommunityIds] = useState<Set<string>>(() => getLikedCommunityIds());
  const [communityCategory, setCommunityCategory] = useState<'all' | 'mine' | CommunityCategoryId>('all');
  const [communitySort, setCommunitySort] = useState<'popular' | 'likes' | 'newest'>('popular');
  const [communitySearch, setCommunitySearch] = useState('');
  const [previewCommunityPl, setPreviewCommunityPl] = useState<CommunityPlaylist | null>(null);
  const [showPublishCommunityForm, setShowPublishCommunityForm] = useState(false);
  const [pubName, setPubName] = useState('');
  const [pubEmoji, setPubEmoji] = useState('🌟');
  const [pubAuthor, setPubAuthor] = useState(() => account?.displayName || '');
  const [pubCategory, setPubCategory] = useState<CommunityCategoryId>('italiane');
  const [pubDifficulty, setPubDifficulty] = useState<CommunityPlaylist['difficulty']>('Media');
  const [pubDesc, setPubDesc] = useState('');

  // Collapsible 5-tab "Aggiungi Brani" hub inside "Crea tu" (starts open when playlist is empty)
  const [addPanelOpen, setAddPanelOpen] = useState(() => tracks.length === 0);
  const [addTab, setAddTab] = useState<AddHubTab>('auto');

  const [ytInput, setYtInput] = useState('');
  const [addingYt, setAddingYt] = useState(false);
  const [ytProgress, setYtProgress] = useState<string | null>(null);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const dbJsonInputRef = useRef<HTMLInputElement | null>(null);

  // Internal Song Database & Player-Creatable Presets state
  const [dbSongs, setDbSongs] = useState<DatabaseSong[]>(() => getAllDatabaseSongs());
  const [customPresets, setCustomPresets] = useState<CustomCategoryPreset[]>(() => loadCustomPresets());
  const [dbFilter, setDbFilter] = useState('');
  const [showAddDbSongForm, setShowAddDbSongForm] = useState(false);
  const [newDbUrl, setNewDbUrl] = useState('');
  const [newDbTitle, setNewDbTitle] = useState('');
  const [newDbArtist, setNewDbArtist] = useState('');
  const [newDbTags, setNewDbTags] = useState('');
  const [newDbAuthor, setNewDbAuthor] = useState(() => account?.displayName || '');
  const [showCreatePresetForm, setShowCreatePresetForm] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [newPresetEmoji, setNewPresetEmoji] = useState('⭐');
  const [newPresetKeywords, setNewPresetKeywords] = useState('');
  const [newPresetAuthor, setNewPresetAuthor] = useState(() => account?.displayName || '');

  // YouTube Direct Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingYt, setSearchingYt] = useState(false);
  const [searchMusicOnly, setSearchMusicOnly] = useState(false);
  const [searchStyle, setSearchStyle] = useState<TrackPlayStyle>(
    defaultReverse ? 'reverse' : defaultInstrumental ? 'instrumental' : 'normal'
  );
  const [searchResults, setSearchResults] = useState<YouTubeSearchResult[]>([]);
  const [lastSearchedQuery, setLastSearchedQuery] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [previewSearchResult, setPreviewSearchResult] = useState<YouTubeSearchResult | null>(null);
  const [showApiKeyBox, setShowApiKeyBox] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(() => getSavedYouTubeApiKey());
  const [hasCustomApiKey, setHasCustomApiKey] = useState(() => Boolean(getSavedYouTubeApiKey()));

  // Profile & utility drawers
  const [showSaveProfileBox, setShowSaveProfileBox] = useState(false);
  const [profilePlaylistName, setProfilePlaylistName] = useState('');
  const [showSavedPlaylistsDrawer, setShowSavedPlaylistsDrawer] = useState(false);
  const [showAutoStartMenu, setShowAutoStartMenu] = useState(false);
  const [autoCueBusyId, setAutoCueBusyId] = useState<string | null>(null);
  const [autoCueAllBusy, setAutoCueAllBusy] = useState(false);
  const [expandedSpectrumId, setExpandedSpectrumId] = useState<string | null>(null);

  // Smart Auto-Generator & Category Presets state
  const [genKeywords, setGenKeywords] = useState('');
  const [genCount, setGenCount] = useState(10);
  const [genMode, setGenMode] = useState<'append' | 'replace'>('append');
  const [genAutoSkipIntro, setGenAutoSkipIntro] = useState(true);
  const [genStyleFilter, setGenStyleFilter] = useState<TrackPlayStyle>(
    defaultReverse ? 'reverse' : defaultInstrumental ? 'instrumental' : 'normal'
  );
  const [generating, setGenerating] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [genProgress, setGenProgress] = useState<string | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const genAbortRef = useRef<AbortController | null>(null);

  // Drag & Drop Reorder + Quick Filter inside Playlist
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);
  const [playlistFilter, setPlaylistFilter] = useState('');

  const searchAbortRef = useRef<AbortController | null>(null);
  const liveDebounceRef = useRef<number | null>(null);
  const lastTelemetryQueryRef = useRef<string>('');

  useEffect(() => {
    const nextStyle: TrackPlayStyle = defaultReverse
      ? 'reverse'
      : defaultInstrumental
      ? 'instrumental'
      : 'normal';
    setGenStyleFilter(nextStyle);
    setSearchStyle(nextStyle);
  }, [defaultInstrumental, defaultReverse]);

  useEffect(() => {
    if (tracks.length === 0) {
      setAddPanelOpen(true);
    }
  }, [tracks.length]);

  useEffect(() => {
    return () => {
      searchAbortRef.current?.abort();
      genAbortRef.current?.abort();
      if (liveDebounceRef.current !== null) {
        window.clearTimeout(liveDebounceRef.current);
      }
    };
  }, []);

  // Precompute song signatures for fuzzy duplicate detection in manual search
  const existingSignatures = useMemo(
    () => tracks.map((t) => createSongSignature(t.title, t.artist)),
    [tracks]
  );

  // Dynamic live YouTube search while typing (450ms debounce)
  useEffect(() => {
    if (liveDebounceRef.current !== null) {
      window.clearTimeout(liveDebounceRef.current);
      liveDebounceRef.current = null;
    }

    const q = searchQuery.trim();
    if (!q) {
      searchAbortRef.current?.abort();
      setSearchingYt(false);
      setSearchError(null);
      setSearchResults([]);
      setLastSearchedQuery(null);
      setPreviewSearchResult(null);
      return;
    }

    if (q.length < 2) return;
    if (parseYouTubeUrl(q) || parseYouTubePlaylistId(q)) return;

    liveDebounceRef.current = window.setTimeout(() => {
      void runYouTubeSearch(q, searchMusicOnly, true);
    }, 450);

    return () => {
      if (liveDebounceRef.current !== null) {
        window.clearTimeout(liveDebounceRef.current);
        liveDebounceRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, searchMusicOnly, searchStyle]);

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 4200);
  };

  const formatViews = (views?: number): string | null => {
    if (!views || !Number.isFinite(views) || views <= 0) return null;
    if (views >= 1_000_000) {
      return `${(views / 1_000_000).toFixed(views >= 10_000_000 ? 0 : 1).replace('.', ',')}M views`;
    }
    if (views >= 1_000) return `${Math.round(views / 1_000)}K views`;
    return `${views} views`;
  };

  const runYouTubeSearch = async (queryOverride?: string, musicOnlyOverride?: boolean, isLiveTyping = false) => {
    const q = (queryOverride ?? searchQuery).trim();
    if (!q) return;

    if (parseYouTubeUrl(q) || parseYouTubePlaylistId(q)) {
      if (!isLiveTyping) {
        setYtInput(q);
        setSearchQuery('');
        setAddTab('links');
        flash('Link YouTube rilevato: premi "Aggiungi alla Scaletta" nella scheda Link / Playlist.');
      }
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setSearchingYt(true);
    setSearchError(null);
    if (!isLiveTyping) {
      setPreviewSearchResult(null);
    }

    try {
      // Always search the REAL original song on YouTube — Reverse & Instrumental are generated by our DSP!
      const results = await searchYouTubeVideos(q, {
        signal: controller.signal,
        maxResults: 12,
        musicOnly: musicOnlyOverride ?? searchMusicOnly,
      });
      if (controller.signal.aborted) return;
      setSearchResults(results);
      setLastSearchedQuery(q);
      if (q.toLowerCase() !== lastTelemetryQueryRef.current) {
        lastTelemetryQueryRef.current = q.toLowerCase();
        telemetryRecordYouTubeSearch(q);
      }
      if (results.length === 0) {
        setSearchError(`Nessun video trovato per "${q}". Prova con altre parole chiave.`);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setSearchError(err instanceof Error ? err.message : 'Errore durante la ricerca su YouTube.');
    } finally {
      if (!controller.signal.aborted) {
        setSearchingYt(false);
      }
    }
  };

  const handleAddSearchResult = (item: YouTubeSearchResult) => {
    if (tracks.some((t) => t.youtubeId === item.videoId)) {
      flash(`"${item.title}" è già presente nella scaletta!`);
      return;
    }
    const candidateSig = createSongSignature(item.title, item.artist);
    const fuzzyDup = existingSignatures.some((sig) => areSameSong(sig, candidateSig));

    const newTrack: Track = {
      id: createTrackId(),
      title: item.title,
      artist: item.artist,
      source: 'youtube',
      youtubeId: item.videoId,
      youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
      startTime: 0,
      durationSec: item.durationSec > 0 ? item.durationSec : undefined,
      embedStatus: previewSearchResult?.videoId === item.videoId ? 'ok' : 'untested',
      playStyle: searchStyle !== 'normal' ? searchStyle : undefined,
    };
    onChange([...tracks, newTrack]);
    flash(
      fuzzyDup
        ? `Aggiunto "${item.title}" (nota: un brano simile era già in scaletta).`
        : `Aggiunto "${item.title}" — ${item.artist} alla scaletta!`
    );
  };

  const handleAutoStartSingle = async (track: Track, strategy: AutoStartStrategy) => {
    setAutoCueBusyId(track.id);
    try {
      const sec = await computeAutoStartTime(track, strategy);
      updateTrack(track.id, { startTime: sec });
      const label =
        strategy === 'chorus'
          ? 'ritornello/picco'
          : strategy === 'skip_intro'
          ? 'salta intro'
          : strategy === 'random'
          ? 'punto casuale'
          : 'inizio';
      flash(`"${track.title}": inizio automatico (${label}) impostato a ${sec}s!`);
    } finally {
      setAutoCueBusyId((cur) => (cur === track.id ? null : cur));
    }
  };

  const handleAutoStartAll = async (strategy: AutoStartStrategy) => {
    if (tracks.length === 0) return;
    setShowAutoStartMenu(false);
    setAutoCueAllBusy(true);
    try {
      const updated = await Promise.all(
        tracks.map(async (tr) => {
          const sec = await computeAutoStartTime(tr, strategy);
          return { ...tr, startTime: sec };
        })
      );
      onChange(updated);
      const labels: Record<AutoStartStrategy, string> = {
        skip_intro: 'Salta Intro applicato a tutti i brani!',
        chorus: 'Auto-Ritornello / Picco applicato a tutti i brani!',
        random: 'Punto di partenza casuale impostato su tutti i brani!',
        reset: 'Tutti i brani riportati a 0s!',
      };
      flash(labels[strategy]);
    } finally {
      setAutoCueAllBusy(false);
    }
  };

  const reorderTracks = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= tracks.length || toIdx >= tracks.length) {
      return;
    }
    const copy = [...tracks];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    onChange(copy);
  };

  const handleGeneratePlaylist = async (params: { keywords?: string; preset?: CategoryPreset }) => {
    const safeCount = Math.min(30, Math.max(1, Math.round(genCount || 10)));
    const kw = (params.keywords ?? genKeywords).trim();
    if (!params.preset && !kw) return;

    genAbortRef.current?.abort();
    const controller = new AbortController();
    genAbortRef.current = controller;

    setGenerating(true);
    setActivePresetId(params.preset?.id ?? null);
    setGenError(null);
    setGenProgress(
      params.preset
        ? `Selezione di ${safeCount} brani unici per "${params.preset.name}"...`
        : `Selezione di ${safeCount} brani unici per "${kw}"...`
    );

    try {
      const isReplace = genMode === 'replace' || tracks.length === 0;
      const existingIds = isReplace
        ? new Set<string>()
        : new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);

      const useReverse = Boolean(params.preset?.reverseOnly || genStyleFilter === 'reverse');
      const useInstrumental = Boolean(
        !useReverse && (params.preset?.instrumentalOnly || genStyleFilter === 'instrumental')
      );
      const effectiveStyle: TrackPlayStyle | undefined = useReverse
        ? 'reverse'
        : useInstrumental
        ? 'instrumental'
        : undefined;

      // 1. Sample instant diverse hits from the Internal + Player-Created Song Database (up to ~45% of requested count)
      const dbKeywords = params.preset ? `${params.preset.name} ${params.preset.defaultKeywords}` : kw;
      const dbQuota = Math.max(1, Math.min(safeCount, Math.floor(safeCount * 0.45)));
      const dbSampled = sampleSongsFromDatabase({
        keywords: dbKeywords,
        count: dbQuota,
        excludeVideoIds: existingIds,
        excludeTracks: isReplace ? [] : tracks.map((t) => ({ title: t.title, artist: t.artist })),
      });

      const dbTracks: Track[] = dbSampled.map((s) => ({
        id: createTrackId(),
        title: s.title,
        artist: s.artist,
        source: 'youtube',
        youtubeId: s.youtubeId,
        youtubeUrl: `https://www.youtube.com/watch?v=${s.youtubeId}`,
        startTime: genAutoSkipIntro ? s.startTime ?? 16 : 0,
        embedStatus: 'untested',
        playStyle: effectiveStyle,
      }));

      const combinedExcludeIds = new Set(existingIds);
      const combinedExcludeTracks = isReplace ? [] : tracks.map((t) => ({ title: t.title, artist: t.artist }));
      for (const dt of dbTracks) {
        if (dt.youtubeId) combinedExcludeIds.add(dt.youtubeId);
        combinedExcludeTracks.push({ title: dt.title, artist: dt.artist });
      }

      const remainingNeed = Math.max(0, safeCount - dbTracks.length);
      let ytPicked: YouTubeSearchResult[] = [];
      if (remainingNeed > 0) {
        try {
          // 2. Always fetch ORIGINAL songs from YouTube (deep randomized pool — never just the first results!)
          ytPicked = await generateSmartYouTubeTracks({
            keywords: params.preset ? params.preset.defaultKeywords : kw,
            seedQueries: params.preset?.queries,
            count: remainingNeed,
            excludeVideoIds: combinedExcludeIds,
            excludeTracks: combinedExcludeTracks,
            onProgress: (msg) => setGenProgress(msg),
            signal: controller.signal,
          });
        } catch (err) {
          if (controller.signal.aborted) return;
          // If YouTube had a hiccup, top up from the Internal Database so generation NEVER fails!
          if (dbTracks.length === 0) {
            throw err;
          }
        }
      }

      if (controller.signal.aborted) return;

      const ytTracks: Track[] = await Promise.all(
        ytPicked.map(async (item) => {
          const baseTrack: Track = {
            id: createTrackId(),
            title: item.title,
            artist: item.artist,
            source: 'youtube',
            youtubeId: item.videoId,
            youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
            startTime: 0,
            durationSec: item.durationSec > 0 ? item.durationSec : undefined,
            embedStatus: 'untested',
            playStyle: effectiveStyle,
          };
          if (genAutoSkipIntro) {
            baseTrack.startTime = await computeAutoStartTime(baseTrack, defaultAutoCueStrategy);
          }
          return baseTrack;
        })
      );

      const generatedTracks = [...dbTracks, ...ytTracks].sort(() => Math.random() - 0.5);

      if (generatedTracks.length === 0) {
        setGenError('Nessun nuovo brano trovato senza duplicati. Prova con parole chiave diverse o Sostituisci.');
        return;
      }

      telemetryRecordYouTubeSearch(params.preset ? `Preset: ${params.preset.name}` : `Auto(${safeCount}): ${kw}`);

      if (isReplace) {
        onChange(generatedTracks);
      } else {
        onChange([...tracks, ...generatedTracks]);
      }

      const label = params.preset ? params.preset.name : `"${kw}"`;
      const styleNote = useReverse ? ' al contrario' : useInstrumental ? ' strumentali' : '';
      flash(
        `Selezionati ${generatedTracks.length} brani unici${styleNote} per ${label}${
          genAutoSkipIntro ? ' (con Auto-Inizio)' : ''
        }!`
      );
    } catch (err) {
      if (controller.signal.aborted) return;
      setGenError(err instanceof Error ? err.message : 'Errore durante la generazione della scaletta.');
    } finally {
      if (!controller.signal.aborted) {
        setGenerating(false);
        setActivePresetId(null);
        setGenProgress(null);
      }
    }
  };

  const handleSaveApiKey = () => {
    const clean = apiKeyInput.trim();
    saveYouTubeApiKey(clean);
    setHasCustomApiKey(Boolean(clean));
    setShowApiKeyBox(false);
    flash(clean ? 'YouTube API Key salvata nel browser!' : 'YouTube API Key rimossa (ricerca pubblica attiva).');
  };

  const handleSaveToProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!account) {
      onRequestLogin?.();
      return;
    }
    try {
      const saved = savePlaylistToActiveAccount(profilePlaylistName, tracks);
      if (saved) {
        setProfilePlaylistName('');
        setShowSaveProfileBox(false);
        flash(`Scaletta "${saved.name}" (${saved.tracks.length} brani) salvata nel tuo profilo!`);
      }
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Impossibile salvare la scaletta.');
    }
  };

  const importPlaylistById = async (playlistId: string, existingIds: Set<string>): Promise<Track[]> => {
    setYtProgress('Lettura elenco video della playlist YouTube...');
    const allIds = await fetchYouTubePlaylistVideoIds(playlistId);
    const MAX_IMPORT = 100;
    const filteredIds = allIds.filter((id) => !existingIds.has(id)).slice(0, MAX_IMPORT);

    if (filteredIds.length === 0) return [];

    const imported: Track[] = new Array(filteredIds.length);
    let completed = 0;
    const BATCH_SIZE = 6;

    for (let i = 0; i < filteredIds.length; i += BATCH_SIZE) {
      const slice = filteredIds.slice(i, i + BATCH_SIZE);
      await Promise.all(
        slice.map(async (videoId, offset) => {
          const meta = await fetchYouTubeMetadata(videoId);
          existingIds.add(videoId);
          imported[i + offset] = {
            id: createTrackId(),
            title: meta?.title || `Brano YouTube (${videoId})`,
            artist: meta?.artist || 'YouTube',
            source: 'youtube',
            youtubeId: videoId,
            youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
            startTime: 0,
            embedStatus: 'untested',
          };
          completed++;
          setYtProgress(`Importazione playlist: ${completed} / ${filteredIds.length} brani...`);
        })
      );
    }

    return imported.filter(Boolean);
  };

  const handleAddYouTube = async (forcePlaylist = false) => {
    const lines = ytInput
      .split(/[\n\r]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    setAddingYt(true);
    setYtProgress(null);
    const added: Track[] = [];
    const existingIds = new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);
    let invalid = 0;
    const playlistErrors: string[] = [];

    for (const line of lines) {
      const playlistId = parseYouTubePlaylistId(line);
      const shouldImportAsPlaylist = Boolean(playlistId && (forcePlaylist || isExplicitPlaylistUrl(line)));

      if (shouldImportAsPlaylist && playlistId) {
        try {
          const plTracks = await importPlaylistById(playlistId, existingIds);
          added.push(...plTracks);
        } catch (err) {
          playlistErrors.push(err instanceof Error ? err.message : 'Errore lettura playlist YouTube.');
        }
        continue;
      }

      const parsed = parseYouTubeUrl(line);
      if (!parsed) {
        if (playlistId) {
          try {
            const plTracks = await importPlaylistById(playlistId, existingIds);
            added.push(...plTracks);
          } catch (err) {
            playlistErrors.push(err instanceof Error ? err.message : 'Errore lettura playlist YouTube.');
          }
        } else {
          invalid++;
        }
        continue;
      }

      setYtProgress('Recupero titolo brano...');
      const meta = await fetchYouTubeMetadata(parsed.videoId);
      existingIds.add(parsed.videoId);
      added.push({
        id: createTrackId(),
        title: meta?.title || `Brano YouTube (${parsed.videoId})`,
        artist: meta?.artist || 'YouTube',
        source: 'youtube',
        youtubeId: parsed.videoId,
        youtubeUrl: parsed.canonicalUrl,
        startTime: parsed.startTime,
        embedStatus: 'untested',
      });
    }

    setAddingYt(false);
    setYtProgress(null);

    if (added.length > 0) {
      onChange([...tracks, ...added]);
      setYtInput('');
      flash(
        `Aggiunt${added.length === 1 ? 'o 1 brano' : `i ${added.length} brani`} YouTube${
          invalid ? ` (${invalid} link non validi ignorati)` : ''
        }${playlistErrors.length ? ` • ${playlistErrors[0]}` : ''}.`
      );
    } else if (playlistErrors.length > 0) {
      flash(playlistErrors[0]);
    } else if (invalid > 0) {
      flash('Nessun link o playlist YouTube valido trovato.');
    } else {
      flash('Tutti i brani di questa playlist erano già presenti nella scaletta.');
    }
  };

  const detectedMixedPlaylistId = (() => {
    const firstLine = ytInput.trim().split(/[\n\r]+/)[0]?.trim() || '';
    if (!firstLine) return null;
    const plId = parseYouTubePlaylistId(firstLine);
    if (!plId || isExplicitPlaylistUrl(firstLine)) return null;
    return plId;
  })();

  const handleLocalFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(f.name)
    );
    if (files.length === 0) {
      flash('Seleziona file audio validi (MP3, WAV, M4A, OGG, FLAC).');
      return;
    }

    let relinkedCount = 0;
    const updated = [...tracks];
    const newTracks: Track[] = [];

    for (const file of files) {
      const objectUrl = URL.createObjectURL(file);
      const existingIdx = updated.findIndex(
        (t) => t.source === 'local' && !t.localUrl && t.fileName?.toLowerCase() === file.name.toLowerCase()
      );
      if (existingIdx >= 0) {
        updated[existingIdx] = { ...updated[existingIdx], localUrl: objectUrl };
        relinkedCount++;
      } else {
        const parsed = parseLocalFileName(file.name);
        newTracks.push({
          id: createTrackId(),
          title: parsed.title,
          artist: parsed.artist,
          source: 'local',
          localUrl: objectUrl,
          fileName: file.name,
          startTime: 0,
        });
      }
    }

    onChange([...updated, ...newTracks]);
    const parts: string[] = [];
    if (newTracks.length > 0) parts.push(`${newTracks.length} nuovi file audio aggiunti`);
    if (relinkedCount > 0) parts.push(`${relinkedCount} file ricollegati`);
    flash(parts.join(' • '));
  };

  const handleVerifySingle = async (trackId: string) => {
    const target = tracks.find((t) => t.id === trackId);
    if (!target || target.source !== 'youtube' || !target.youtubeId) return;

    onChange(tracks.map((t) => (t.id === trackId ? { ...t, embedStatus: 'testing', embedError: undefined } : t)));
    const result = await testYouTubeEmbed(target.youtubeId);
    onChange(
      tracks.map((t) =>
        t.id === trackId
          ? { ...t, embedStatus: result.ok ? 'ok' : 'error', embedError: result.error }
          : t
      )
    );
  };

  const handleVerifyAllYouTube = async () => {
    const ytTracks = tracks.filter((t) => t.source === 'youtube' && t.youtubeId);
    if (ytTracks.length === 0) return;

    setVerifyingAll(true);
    let working = [...tracks];

    for (const tr of ytTracks) {
      working = working.map((t) => (t.id === tr.id ? { ...t, embedStatus: 'testing', embedError: undefined } : t));
      onChange(working);
      const res = await testYouTubeEmbed(tr.youtubeId!);
      working = working.map((t) =>
        t.id === tr.id ? { ...t, embedStatus: res.ok ? 'ok' : 'error', embedError: res.error } : t
      );
      onChange(working);
    }

    setVerifyingAll(false);
    const failed = working.filter((t) => t.embedStatus === 'error').length;
    flash(
      failed === 0
        ? 'Tutti i link YouTube sono riproducibili!'
        : `Verifica completata: ${failed} link con embed bloccato (sostituiscili con un’altra versione).`
    );
  };

  const updateTrack = (id: string, patch: Partial<Track>) => {
    onChange(tracks.map((t) => (t.id === id ? { ...t, ...patch } : t)));
  };

  const removeTrack = (id: string) => {
    if (previewId === id) {
      previewAudioRef.current?.pause();
      setPreviewId(null);
    }
    onChange(tracks.filter((t) => t.id !== id));
  };

  const moveTrack = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= tracks.length) return;
    const copy = [...tracks];
    [copy[index], copy[nextIdx]] = [copy[nextIdx], copy[index]];
    onChange(copy);
  };

  const shuffleTracks = () => {
    const copy = [...tracks];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    onChange(copy);
    flash('Ordine dei brani mescolato!');
  };

  const handleApplyRandomMix = () => {
    if (tracks.length === 0) return;
    onChange(buildRandomCustomMix(tracks));
    onEnableCustomMix?.();
    flash('🎲 Mix Personalizzato distribuito (Normale, Punti x2, Strumentale e Reverse)! Modalità Personalizzata attiva.');
  };

  const handleResetCustomStyles = () => {
    if (tracks.length === 0) return;
    onChange(tracks.map((t) => ({ ...t, playStyle: 'normal', pointsMultiplier: 1 })));
    flash('Tutti i brani riportati a Normale (1x).');
  };

  const handleExportJson = () => {
    const json = exportPlaylistJson(tracks);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `songuess-scaletta-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const imported = importPlaylistJson(text);
      if (imported.length === 0) {
        flash('Il file JSON non contiene brani validi.');
        return;
      }
      onChange([...tracks, ...imported]);
      flash(`Importati ${imported.length} brani dalla scaletta JSON!`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Errore importazione JSON.');
    }
  };

  const toggleLocalPreview = (track: Track) => {
    if (!track.localUrl) return;
    if (previewId === track.id) {
      previewAudioRef.current?.pause();
      setPreviewId(null);
      return;
    }
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
    }
    const audio = previewAudioRef.current;
    audio.src = track.localUrl;
    audio.currentTime = track.startTime || 0;
    audio.play().catch(() => {});
    audio.onended = () => setPreviewId(null);
    setPreviewId(track.id);
  };

  const captureCurrentPreviewTime = (trackId: string) => {
    if (previewId !== trackId || !previewAudioRef.current) return;
    const sec = Math.floor(previewAudioRef.current.currentTime);
    updateTrack(trackId, { startTime: sec });
    flash(`Punto di partenza impostato a ${sec}s!`);
  };

  const handleSampleFromDatabase = (keywordsOverride?: string) => {
    const safeCount = Math.min(30, Math.max(1, Math.round(genCount || 10)));
    const isReplace = genMode === 'replace' || tracks.length === 0;
    const existingIds = isReplace
      ? new Set<string>()
      : new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);
    const picked = sampleSongsFromDatabase({
      keywords: keywordsOverride ?? dbFilter,
      count: safeCount,
      excludeVideoIds: existingIds,
      excludeTracks: isReplace ? [] : tracks.map((t) => ({ title: t.title, artist: t.artist })),
    });
    if (picked.length === 0) {
      flash('Nessun nuovo brano corrispondente nel Database interno (prova altri tag o Sostituisci).');
      return;
    }
    const effectiveStyle: TrackPlayStyle | undefined =
      genStyleFilter === 'reverse' ? 'reverse' : genStyleFilter === 'instrumental' ? 'instrumental' : undefined;
    const nextTracks: Track[] = picked.map((s) => ({
      id: createTrackId(),
      title: s.title,
      artist: s.artist,
      source: 'youtube',
      youtubeId: s.youtubeId,
      youtubeUrl: `https://www.youtube.com/watch?v=${s.youtubeId}`,
      startTime: genAutoSkipIntro ? s.startTime ?? 15 : 0,
      embedStatus: 'untested',
      playStyle: effectiveStyle,
    }));
    onChange(isReplace ? nextTracks : [...tracks, ...nextTracks]);
    flash(`⚡ Pescati ${nextTracks.length} brani unici dal Database Interno!`);
  };

  const handleLoadCustomPreset = (preset: CustomCategoryPreset) => {
    const isReplace = genMode === 'replace' || tracks.length === 0;
    if (preset.tracks.length > 0) {
      const existingIds = isReplace
        ? new Set<string>()
        : new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);
      const loaded: Track[] = preset.tracks
        .filter((t) => !existingIds.has(t.youtubeId))
        .map((t) => ({
          id: createTrackId(),
          title: t.title,
          artist: t.artist,
          source: 'youtube',
          youtubeId: t.youtubeId,
          youtubeUrl: `https://www.youtube.com/watch?v=${t.youtubeId}`,
          startTime: t.startTime,
          playStyle: t.playStyle ?? preset.playStyle,
          pointsMultiplier: t.pointsMultiplier,
          embedStatus: 'untested',
        }));
      if (loaded.length === 0) {
        flash(`I brani di "${preset.name}" sono già in scaletta!`);
        return;
      }
      onChange(isReplace ? loaded : [...tracks, ...loaded]);
      flash(`⭐ Caricato preset "${preset.name}" (${loaded.length} brani di ${preset.authorName})!`);
    } else {
      setGenKeywords(preset.keywords);
      void handleGeneratePlaylist({ keywords: preset.keywords });
    }
  };

  const handleAddCustomDbSong = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseYouTubeUrl(newDbUrl.trim());
    const ytId = parsed?.videoId || (/^[a-zA-Z0-9_-]{11}$/.test(newDbUrl.trim()) ? newDbUrl.trim() : '');
    if (!ytId) {
      flash('Inserisci un link YouTube o un ID video valido (11 caratteri).');
      return;
    }
    let title = newDbTitle.trim();
    let artist = newDbArtist.trim();
    if (!title) {
      const meta = await fetchYouTubeMetadata(ytId);
      title = meta?.title || `Brano (${ytId})`;
      artist = artist || meta?.artist || 'Artista';
    }
    const tags = newDbTags
      .split(/[,;#]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const res = addSongToDatabase({
      title,
      artist: artist || 'Artista',
      youtubeId: ytId,
      tags,
      startTime: parsed?.startTime ?? 15,
      addedBy: newDbAuthor.trim() || account?.displayName || 'Giocatore',
    });
    if (!res.added) {
      flash(res.reason || 'Brano già presente nel database.');
      return;
    }
    setDbSongs(getAllDatabaseSongs());
    setNewDbUrl('');
    setNewDbTitle('');
    setNewDbArtist('');
    setNewDbTags('');
    setShowAddDbSongForm(false);
    flash(`📚 "${title}" salvato nel Database Brani!`);
  };

  const handleCreateCustomPreset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim()) return;
    const created = createCustomPreset({
      name: newPresetName,
      emoji: newPresetEmoji || '⭐',
      keywords: newPresetKeywords || newPresetName,
      authorName: newPresetAuthor.trim() || account?.displayName || 'Giocatore',
      tracks: tracks.filter((t) => t.source === 'youtube' && t.youtubeId),
    });
    setCustomPresets(loadCustomPresets());
    setNewPresetName('');
    setNewPresetKeywords('');
    setShowCreatePresetForm(false);
    flash(
      `⭐ Preset "${created.name}" creato${created.tracks.length > 0 ? ` con ${created.tracks.length} brani` : ''}!`
    );
  };

  const handleQuickSaveToDb = (item: { title: string; artist: string; videoId: string }) => {
    const res = addSongToDatabase({
      title: item.title,
      artist: item.artist,
      youtubeId: item.videoId,
      tags: (lastSearchedQuery || item.artist || 'community').split(/\s+/).slice(0, 4),
      addedBy: account?.displayName || 'Giocatore',
    });
    if (res.added) {
      setDbSongs(getAllDatabaseSongs());
      flash(`📚 "${item.title}" aggiunto al Database Brani!`);
    } else {
      flash(res.reason || 'Già presente nel database.');
    }
  };

  const handleExportDbJson = () => {
    const json = exportDatabaseJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `songuess-database-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportDbJson = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const { addedSongs, addedPresets } = importDatabaseJson(text);
      setDbSongs(getAllDatabaseSongs());
      setCustomPresets(loadCustomPresets());
      setCommunityPlaylists(getAllCommunityPlaylists());
      flash(`Importati ${addedSongs} brani e ${addedPresets} preset/playlist nel Database!`);
    } catch {
      flash('File Database JSON non valido.');
    }
  };

  const handleUseCommunityPlaylist = (pl: CommunityPlaylist, mode: 'replace' | 'append') => {
    const existingIds =
      mode === 'replace'
        ? new Set<string>()
        : new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);

    const incoming: Track[] = pl.tracks
      .filter((t) => !existingIds.has(t.youtubeId))
      .map((t) => ({
        id: createTrackId(),
        title: t.title,
        artist: t.artist,
        source: 'youtube',
        youtubeId: t.youtubeId,
        youtubeUrl: `https://www.youtube.com/watch?v=${t.youtubeId}`,
        startTime: t.startTime,
        playStyle: t.playStyle,
        pointsMultiplier: t.pointsMultiplier,
        embedStatus: 'untested',
      }));

    if (incoming.length === 0) {
      flash(`Tutti i brani di "${pl.name}" sono già nella tua scaletta!`);
      return;
    }

    onChange(mode === 'replace' ? incoming : [...tracks, ...incoming]);
    recordCommunityPlaylistPlay(pl.id);
    setCommunityPlaylists(getAllCommunityPlaylists());

    const hasCustomMix = incoming.some(
      (t) => (t.playStyle && t.playStyle !== 'normal') || (t.pointsMultiplier ?? 1) > 1
    );
    if (hasCustomMix && mode === 'replace') {
      onEnableCustomMix?.();
    }

    flash(
      mode === 'replace'
        ? `🌍 Playlist "${pl.name}" (${incoming.length} brani di ${pl.author}) caricata!`
        : `🌍 Aggiunti ${incoming.length} brani da "${pl.name}" alla tua scaletta!`
    );
  };

  const handlePublishToCommunity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pubName.trim()) return;
    const created = publishCommunityPlaylist({
      name: pubName,
      emoji: pubEmoji,
      description: pubDesc,
      author: pubAuthor || account?.displayName || 'Giocatore',
      category: pubCategory,
      difficulty: pubDifficulty,
      tracks,
    });
    if (!created) {
      flash('Aggiungi almeno un brano YouTube alla scaletta prima di pubblicarla nella Community!');
      return;
    }
    setCommunityPlaylists(getAllCommunityPlaylists());
    setPubName('');
    setPubDesc('');
    setShowPublishCommunityForm(false);
    setPlaylistSection('community');
    setCommunityCategory('all');
    flash(`🌍 "${created.name}" pubblicata nella Community con ${created.tracks.length} brani!`);
  };

  const filteredCommunityPlaylists = useMemo(() => {
    const q = communitySearch.trim().toLowerCase();
    const list = communityPlaylists.filter((pl) => {
      if (communityCategory === 'mine' && !pl.isUserPublished) return false;
      if (communityCategory !== 'all' && communityCategory !== 'mine' && pl.category !== communityCategory) {
        return false;
      }
      if (!q) return true;
      const hay = `${pl.name} ${pl.description} ${pl.author} ${pl.tags.join(' ')} ${pl.tracks
        .map((t) => `${t.title} ${t.artist}`)
        .join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
    return [...list].sort((a, b) => {
      if (communitySort === 'likes') return b.likes - a.likes;
      if (communitySort === 'newest') return (b.createdAt ?? 0) - (a.createdAt ?? 0);
      return b.plays - a.plays;
    });
  }, [communityPlaylists, communityCategory, communitySearch, communitySort]);

  const filteredDbSongs = useMemo(() => {
    const q = dbFilter.trim().toLowerCase();
    if (!q) return dbSongs;
    const toks = q.split(/\s+/).filter(Boolean);
    return dbSongs.filter((s) => {
      const hay = `${s.title} ${s.artist} ${s.tags.join(' ')} ${s.addedBy || ''}`.toLowerCase();
      return toks.every((tok) => hay.includes(tok));
    });
  }, [dbSongs, dbFilter]);

  const ytCount = tracks.filter((t) => t.source === 'youtube').length;
  const existingYoutubeIds = new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);

  const customCounts = useMemo(() => {
    let instrumental = 0;
    let reverse = 0;
    let bonus = 0;
    for (const t of tracks) {
      if (t.playStyle === 'instrumental') instrumental++;
      if (t.playStyle === 'reverse') reverse++;
      if ((t.pointsMultiplier ?? 1) > 1) bonus++;
    }
    return { instrumental, reverse, bonus, total: instrumental + reverse + bonus };
  }, [tracks]);

  return (
    <div className="space-y-4">
      {/* TOP-LEVEL 2-SECTION SWITCHER: "Crea tu" vs "Community" */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => setPlaylistSection('create')}
          className={`rounded-2xl border border-b-4 px-4 py-3 text-left transition cursor-pointer flex items-center justify-between gap-2 ${
            playlistSection === 'create'
              ? 'border-fuchsia-300 border-b-fuchsia-800 bg-gradient-to-r from-fuchsia-600/90 to-indigo-600/90 text-white shadow-lg shadow-fuchsia-600/25'
              : 'border-white/12 border-b-black/40 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-black/25 flex items-center justify-center shrink-0">
              <Wand2 className="w-5 h-5 text-amber-300" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-black leading-tight">Crea tu</div>
              <div className={`text-[11px] truncate ${playlistSection === 'create' ? 'text-white/85' : 'text-white/55'}`}>
                Preset, Database, YouTube & MP3
              </div>
            </div>
          </div>
          <span className="rounded-lg bg-black/30 px-2 py-0.5 text-[11px] font-extrabold shrink-0">
            {tracks.length} brani
          </span>
        </button>

        <button
          type="button"
          onClick={() => setPlaylistSection('community')}
          className={`rounded-2xl border border-b-4 px-4 py-3 text-left transition cursor-pointer flex items-center justify-between gap-2 ${
            playlistSection === 'community'
              ? 'border-emerald-300 border-b-emerald-800 bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 shadow-lg shadow-emerald-500/25'
              : 'border-white/12 border-b-black/40 bg-white/[0.04] hover:bg-white/[0.08] text-white/80'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                playlistSection === 'community' ? 'bg-black/15 text-slate-950' : 'bg-emerald-500/20 text-emerald-300'
              }`}
            >
              <Globe className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-black leading-tight">Community</div>
              <div
                className={`text-[11px] truncate ${
                  playlistSection === 'community' ? 'text-slate-950/80 font-semibold' : 'text-white/55'
                }`}
              >
                Playlist già pronte dai giocatori
              </div>
            </div>
          </div>
          <span
            className={`rounded-lg px-2 py-0.5 text-[11px] font-black shrink-0 ${
              playlistSection === 'community' ? 'bg-black/15 text-slate-950' : 'bg-emerald-500/20 text-emerald-200'
            }`}
          >
            {communityPlaylists.length} playlist
          </span>
        </button>
      </div>

      {/* SECTION B: COMMUNITY PLAYLISTS GALLERY */}
      {playlistSection === 'community' && (
        <div className="space-y-4">
          {feedback && (
            <div className="rounded-xl border border-pink-400/40 bg-pink-500/15 px-3.5 py-2.5 text-xs font-semibold text-pink-100 flex flex-wrap items-center justify-between gap-2">
              <span>{feedback}</span>
              {tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPlaylistSection('create')}
                  className="rounded-lg bg-white text-slate-950 px-2.5 py-1 text-[11px] font-black cursor-pointer"
                >
                  Modifica in Crea tu ({tracks.length})
                </button>
              )}
            </div>
          )}

          {/* Discovery Header: Sort Tabs + Search + Publish CTA */}
          <div className="rounded-2xl border border-white/12 bg-[#120b2e]/90 p-3.5 sm:p-4 space-y-3 shadow-xl">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              {/* Sort Tabs */}
              <div className="inline-flex items-center rounded-xl bg-black/45 border border-white/10 p-1 gap-1 self-start">
                {(
                  [
                    { id: 'popular', label: 'Trending', icon: Flame },
                    { id: 'likes', label: 'Più amate', icon: Heart },
                    { id: 'newest', label: 'Recenti', icon: Sparkles },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setCommunitySort(id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                      communitySort === id
                        ? 'bg-gradient-to-r from-pink-500 to-fuchsia-600 text-white shadow'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" /> {label}
                  </button>
                ))}
              </div>

              {/* Search + Publish */}
              <div className="flex flex-col sm:flex-row gap-2 flex-1 lg:max-w-2xl">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={communitySearch}
                    onChange={(e) => setCommunitySearch(e.target.value)}
                    placeholder="Cerca playlist, @autore o brano..."
                    className="w-full rounded-xl bg-black/50 border border-white/15 pl-9 pr-8 py-2 text-xs sm:text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-pink-400"
                  />
                  {communitySearch && (
                    <button
                      type="button"
                      onClick={() => setCommunitySearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowPublishCommunityForm((v) => !v)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 via-fuchsia-500 to-amber-500 hover:brightness-110 text-white font-black text-xs px-4 py-2 cursor-pointer shrink-0 shadow-lg shadow-pink-500/20"
                >
                  <Plus className="w-4 h-4" /> Pubblica ({ytCount})
                </button>
              </div>
            </div>

            {/* Category Tag Strip (swipeable on mobile) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap">
              {COMMUNITY_CATEGORY_LABELS.map((cat) => {
                const active = communityCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCommunityCategory(cat.id)}
                    className={`shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-extrabold cursor-pointer transition ${
                      active
                        ? 'border-pink-400 bg-pink-500 text-white shadow shadow-pink-500/30'
                        : 'border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <span>{cat.emoji}</span>
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Inline Publish Playlist Form */}
            {showPublishCommunityForm && (
              <form
                onSubmit={handlePublishToCommunity}
                className="rounded-xl border border-pink-400/45 bg-black/55 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between text-xs font-extrabold text-pink-200">
                  <span>✨ Pubblica la tua scaletta ({ytCount} brani YouTube) nella Community</span>
                  <button
                    type="button"
                    onClick={() => setShowPublishCommunityForm(false)}
                    className="text-white/55 hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {ytCount === 0 ? (
                  <div className="text-xs text-rose-200 flex items-center justify-between gap-2">
                    <span>Aggiungi prima qualche canzone YouTube in "Crea tu" per pubblicarla qui!</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowPublishCommunityForm(false);
                        setPlaylistSection('create');
                      }}
                      className="rounded-lg bg-white text-slate-950 px-3 py-1 text-[11px] font-black cursor-pointer"
                    >
                      Vai a Crea tu
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={pubEmoji}
                      onChange={(e) => setPubEmoji(e.target.value.slice(0, 4))}
                      placeholder="🌟"
                      className="sm:col-span-1 rounded-lg bg-black/50 border border-white/15 px-2 py-1.5 text-center text-sm"
                    />
                    <input
                      type="text"
                      value={pubName}
                      onChange={(e) => setPubName(e.target.value)}
                      placeholder="Titolo playlist (es. Top Hit Italiane) *"
                      required
                      className="sm:col-span-5 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-400"
                    />
                    <input
                      type="text"
                      value={pubAuthor}
                      onChange={(e) => setPubAuthor(e.target.value)}
                      placeholder="@TuoNome"
                      className="sm:col-span-3 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-400"
                    />
                    <select
                      value={pubCategory}
                      onChange={(e) => setPubCategory(e.target.value as CommunityCategoryId)}
                      className="sm:col-span-3 rounded-lg bg-[#140d35] border border-white/15 px-2 py-1.5 text-xs text-white"
                    >
                      <option value="italiane">🇮🇹 Italiane & Sanremo</option>
                      <option value="anni8090">📼 Anni '80 & '90</option>
                      <option value="rock">🎸 Rock & Leggende</option>
                      <option value="party">🎉 Party & Dance</option>
                      <option value="anime_cinema">📺 Anime, TV & Disney</option>
                      <option value="sfida_mix">🎛️ Mix / Reverse / Strum.</option>
                    </select>
                    <input
                      type="text"
                      value={pubDesc}
                      onChange={(e) => setPubDesc(e.target.value)}
                      placeholder="Descrizione della sfida (opzionale)"
                      className="sm:col-span-7 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-400"
                    />
                    <select
                      value={pubDifficulty}
                      onChange={(e) => setPubDifficulty(e.target.value as CommunityPlaylist['difficulty'])}
                      className="sm:col-span-2 rounded-lg bg-[#140d35] border border-white/15 px-2 py-1.5 text-xs text-white"
                    >
                      <option value="Facile">Facile</option>
                      <option value="Media">Media</option>
                      <option value="Difficile">Difficile</option>
                      <option value="Mix Speciale">Mix Speciale</option>
                    </select>
                    <button
                      type="submit"
                      className="sm:col-span-3 rounded-lg bg-pink-500 hover:bg-pink-400 text-white font-black text-xs py-1.5 px-3 cursor-pointer"
                    >
                      Pubblica ora
                    </button>
                  </div>
                )}
              </form>
            )}
          </div>

          {/* 3-Column Visual Split-Cover Card Grid */}
          {filteredCommunityPlaylists.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-10 text-center text-xs text-white/60 space-y-2.5">
              <Globe className="w-9 h-9 text-pink-300/50 mx-auto" />
              <div className="font-bold text-sm text-white/85">
                {communityCategory === 'mine'
                  ? 'Non hai ancora pubblicato nessuna playlist nella Community.'
                  : 'Nessuna playlist trovata con questi filtri.'}
              </div>
              {communityCategory === 'mine' && (
                <button
                  type="button"
                  onClick={() => setShowPublishCommunityForm(true)}
                  className="rounded-xl bg-pink-500 hover:bg-pink-400 text-white px-4 py-2 text-xs font-black cursor-pointer"
                >
                  Pubblica la tua prima playlist
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredCommunityPlaylists.map((pl) => {
                const isLiked = likedCommunityIds.has(pl.id);
                const revCount = pl.tracks.filter((t) => t.playStyle === 'reverse').length;
                const instCount = pl.tracks.filter((t) => t.playStyle === 'instrumental').length;
                const multCount = pl.tracks.filter((t) => (t.pointsMultiplier ?? 1) > 1).length;
                const coverTracks = pl.tracks.slice(0, 2);

                return (
                  <div
                    key={pl.id}
                    className="group rounded-2xl border border-white/12 bg-[#140e30] hover:border-pink-400/60 hover:-translate-y-1 transition-all duration-200 overflow-hidden flex flex-col shadow-xl shadow-black/40"
                  >
                    {/* Split-Screen YouTube Cover Thumbnail */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setPreviewCommunityPl(pl)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') setPreviewCommunityPl(pl);
                      }}
                      className="relative aspect-[16/9] w-full bg-black overflow-hidden cursor-pointer select-none"
                    >
                      <div className="grid grid-cols-2 w-full h-full">
                        {coverTracks.map((ct, idx) => (
                          <div key={`${pl.id}-cov-${idx}`} className="relative w-full h-full overflow-hidden bg-slate-900">
                            <img
                              src={`https://i.ytimg.com/vi/${encodeURIComponent(ct.youtubeId)}/hqdefault.jpg`}
                              alt={ct.title}
                              loading="lazy"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                        ))}
                        {coverTracks.length === 1 && (
                          <div className="w-full h-full bg-gradient-to-br from-fuchsia-900 to-indigo-950 flex items-center justify-center text-4xl">
                            {pl.emoji}
                          </div>
                        )}
                      </div>

                      {/* Signature Center VS/Split Divider Badge */}
                      <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-[2px] bg-white/35 pointer-events-none" />
                      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#120a2e]/90 border-2 border-pink-400/80 shadow-lg flex items-center justify-center text-base pointer-events-none">
                        {pl.emoji}
                      </div>

                      {/* Bottom dark vignette for crisp text readability */}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#140e30] via-black/15 to-black/35 pointer-events-none" />

                      {/* Top-Left Category / Difficulty Pill */}
                      <div className="absolute top-2 left-2 flex items-center gap-1">
                        <span className="rounded-lg bg-black/75 backdrop-blur-sm border border-white/15 px-2 py-0.5 text-[10px] font-black text-white">
                          {pl.difficulty}
                        </span>
                        {pl.isUserPublished && (
                          <span className="rounded-lg bg-amber-400 text-slate-950 px-2 py-0.5 text-[10px] font-black">
                            TUA
                          </span>
                        )}
                      </div>

                      {/* Top-Right Round Count Pill */}
                      <div className="absolute top-2 right-2 rounded-lg bg-pink-600/95 px-2 py-0.5 text-[10px] font-black text-white shadow">
                        {pl.tracks.length} ROUND
                      </div>

                      {/* Bottom Overlay Stats (Plays & Interactive Like) */}
                      <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-2 text-[11px] font-extrabold">
                        <span className="inline-flex items-center gap-1 rounded-md bg-black/65 backdrop-blur-sm px-2 py-0.5 text-white/90">
                          <Play className="w-3 h-3 fill-current text-pink-400" />
                          {pl.plays.toLocaleString('it-IT')}
                        </span>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const nextLikes = toggleCommunityPlaylistLike(pl.id);
                            setLikedCommunityIds(new Set(nextLikes));
                            setCommunityPlaylists(getAllCommunityPlaylists());
                          }}
                          className={`inline-flex items-center gap-1 rounded-md backdrop-blur-sm px-2 py-0.5 cursor-pointer transition ${
                            isLiked
                              ? 'bg-rose-500 text-white shadow'
                              : 'bg-black/65 text-white/85 hover:bg-rose-500/80 hover:text-white'
                          }`}
                          title="Metti Mi piace"
                        >
                          <Heart className={`w-3 h-3 ${isLiked ? 'fill-white' : ''}`} />
                          {pl.likes}
                        </button>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewCommunityPl(pl)}
                            className="font-display text-sm sm:text-base font-black text-white hover:text-pink-300 text-left line-clamp-1 cursor-pointer transition"
                          >
                            {pl.name}
                          </button>
                          {pl.isUserPublished && (
                            <button
                              type="button"
                              onClick={() => {
                                deleteUserCommunityPlaylist(pl.id);
                                setCommunityPlaylists(getAllCommunityPlaylists());
                                flash(`Playlist "${pl.name}" rimossa dalla Community.`);
                              }}
                              className="p-1 rounded-md text-white/40 hover:text-rose-300 hover:bg-rose-500/20 cursor-pointer shrink-0"
                              title="Elimina la tua playlist"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <p className="text-[11px] text-white/65 line-clamp-2 leading-snug">{pl.description}</p>

                        {/* Author + Special Mode Mini-Badges */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/8 px-2 py-0.5 font-bold text-cyan-200">
                            <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-br from-pink-500 to-indigo-500 inline-flex items-center justify-center text-[8px] font-black text-white">
                              {pl.author.replace('@', '').slice(0, 1).toUpperCase()}
                            </span>
                            {pl.author}
                          </span>
                          {revCount > 0 && (
                            <span className="rounded-full bg-violet-500/25 border border-violet-400/40 px-1.5 py-0.5 font-extrabold text-violet-100">
                              ⏪ {revCount}
                            </span>
                          )}
                          {instCount > 0 && (
                            <span className="rounded-full bg-pink-500/25 border border-pink-400/40 px-1.5 py-0.5 font-extrabold text-pink-100">
                              🎹 {instCount}
                            </span>
                          )}
                          {multCount > 0 && (
                            <span className="rounded-full bg-amber-500/25 border border-amber-400/40 px-1.5 py-0.5 font-extrabold text-amber-200">
                              ⚡ x2/x3
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Bottom Action Buttons */}
                      <div className="flex items-center gap-1.5 pt-2 border-t border-white/8">
                        <button
                          type="button"
                          onClick={() => handleUseCommunityPlaylist(pl, 'replace')}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-pink-500 to-fuchsia-600 hover:brightness-110 active:scale-[0.98] text-white py-2 px-3 text-xs font-black cursor-pointer transition shadow-md shadow-pink-500/20"
                        >
                          <Play className="w-3.5 h-3.5 fill-current" /> Gioca
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewCommunityPl(pl)}
                          className="inline-flex items-center justify-center gap-1 rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-2.5 py-2 text-xs font-bold text-white/85 cursor-pointer transition"
                          title="Vedi tutti i brani della playlist"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        {tracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleUseCommunityPlaylist(pl, 'append')}
                            className="inline-flex items-center justify-center rounded-xl bg-white/8 hover:bg-white/15 border border-white/12 px-2.5 py-2 text-xs font-bold text-white/85 cursor-pointer transition"
                            title="Aggiungi questi brani in coda alla tua scaletta"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Playlist Detail Preview Modal */}
          {previewCommunityPl && (
            <div
              className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
              onClick={() => setPreviewCommunityPl(null)}
            >
              <div
                className="rounded-3xl border border-white/15 bg-[#120b2e] max-w-xl w-full max-h-[88dvh] overflow-hidden flex flex-col shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Modal Split Cover Header */}
                <div className="relative h-40 w-full bg-black shrink-0 overflow-hidden">
                  <div className="grid grid-cols-3 w-full h-full">
                    {previewCommunityPl.tracks.slice(0, 3).map((tr, i) => (
                      <img
                        key={`mod-${tr.youtubeId}-${i}`}
                        src={`https://i.ytimg.com/vi/${encodeURIComponent(tr.youtubeId)}/hqdefault.jpg`}
                        alt={tr.title}
                        className="w-full h-full object-cover"
                      />
                    ))}
                  </div>
                  <div className="absolute inset-0 bg-gradient-to-t from-[#120b2e] via-[#120b2e]/45 to-black/30" />
                  <button
                    type="button"
                    onClick={() => setPreviewCommunityPl(null)}
                    className="absolute top-3 right-3 p-2 rounded-full bg-black/70 hover:bg-black text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-pink-300">
                        <span>{previewCommunityPl.author}</span>
                        <span>•</span>
                        <span>{previewCommunityPl.difficulty}</span>
                        <span>•</span>
                        <span>{previewCommunityPl.tracks.length} round</span>
                      </div>
                      <h3 className="font-display text-xl sm:text-2xl font-black text-white leading-tight truncate">
                        {previewCommunityPl.emoji} {previewCommunityPl.name}
                      </h3>
                    </div>
                  </div>
                </div>

                {/* Modal Body: Description + Visual Tracklist */}
                <div className="p-4 space-y-3 overflow-y-auto flex-1">
                  <p className="text-xs text-white/75 leading-relaxed">{previewCommunityPl.description}</p>
                  <div className="space-y-1.5">
                    {previewCommunityPl.tracks.map((tr, idx) => (
                      <div
                        key={`prev-tr-${tr.youtubeId}-${idx}`}
                        className="rounded-xl border border-white/8 bg-black/35 p-2 flex items-center gap-2.5"
                      >
                        <span className="w-6 text-center font-display text-xs font-black text-white/45 shrink-0">
                          {idx + 1}
                        </span>
                        <img
                          src={`https://i.ytimg.com/vi/${encodeURIComponent(tr.youtubeId)}/mqdefault.jpg`}
                          alt={tr.title}
                          loading="lazy"
                          className="w-14 aspect-video rounded-md object-cover bg-black shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{tr.title}</div>
                          <div className="text-[11px] text-white/60 truncate">{tr.artist}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 text-[10px] font-black">
                          {tr.playStyle === 'reverse' && (
                            <span className="rounded-md bg-violet-500/30 border border-violet-400/50 px-1.5 py-0.5 text-violet-100">
                              ⏪ Reverse
                            </span>
                          )}
                          {tr.playStyle === 'instrumental' && (
                            <span className="rounded-md bg-pink-500/30 border border-pink-400/50 px-1.5 py-0.5 text-pink-100">
                              🎹 Strum.
                            </span>
                          )}
                          {(tr.pointsMultiplier ?? 1) > 1 && (
                            <span className="rounded-md bg-amber-400 text-slate-950 px-1.5 py-0.5">
                              ⚡ x{tr.pointsMultiplier}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Modal Footer Actions */}
                <div className="p-4 border-t border-white/10 bg-black/35 flex flex-wrap items-center justify-end gap-2">
                  {tracks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        handleUseCommunityPlaylist(previewCommunityPl, 'append');
                        setPreviewCommunityPl(null);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/18 px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer transition"
                    >
                      <Plus className="w-4 h-4" /> Aggiungi in coda
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      handleUseCommunityPlaylist(previewCommunityPl, 'replace');
                      setPreviewCommunityPl(null);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-pink-500 to-fuchsia-600 hover:brightness-110 text-white px-5 py-2.5 text-xs sm:text-sm font-black shadow-lg shadow-pink-500/30 cursor-pointer transition"
                  >
                    <Play className="w-4 h-4 fill-current" /> GIOCA QUESTA PLAYLIST!
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* SECTION A: "CREA TU" — PERSONAL PLAYLIST BUILDER */}
      {playlistSection === 'create' && (
      <>
      {/* Collapsible 5-Tab "Aggiungi Brani" Hub */}
      <div className="rounded-2xl border border-white/12 bg-black/25 overflow-hidden">
        {/* Hub Header & Tab Bar */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-white/[0.03] border-b border-white/10">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap min-w-0 flex-1">
            {(
              [
                { id: 'auto', label: 'Auto & Preset', icon: Sparkles, accent: 'bg-amber-500 text-slate-950' },
                { id: 'database', label: `Database (${dbSongs.length})`, icon: Database, accent: 'bg-emerald-500 text-slate-950' },
                { id: 'search', label: 'Cerca YouTube', icon: Search, accent: 'bg-fuchsia-600 text-white' },
                { id: 'links', label: 'Link / Playlist', icon: Link2, accent: 'bg-rose-600 text-white' },
                { id: 'local', label: 'MP3 Locali', icon: FileAudio, accent: 'bg-cyan-500 text-slate-950' },
              ] as const
            ).map(({ id, label, icon: Icon, accent }) => {
              const active = addPanelOpen && addTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (addPanelOpen && addTab === id && tracks.length > 0) {
                      setAddPanelOpen(false);
                    } else {
                      setAddTab(id);
                      setAddPanelOpen(true);
                    }
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                    active ? `${accent} shadow` : 'bg-white/6 text-white/75 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {label}
                </button>
              );
            })}
          </div>

          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => setAddPanelOpen((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg bg-white/8 hover:bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white/75 cursor-pointer transition"
            >
              {addPanelOpen ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" /> Nascondi aggiunta
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" /> Aggiungi brani
                </>
              )}
            </button>
          )}
        </div>

        {/* Tab 1: Auto & Category Presets */}
        {addPanelOpen && addTab === 'auto' && (
          <div className="p-4 space-y-3.5 bg-gradient-to-br from-amber-950/20 via-fuchsia-950/15 to-indigo-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* 3-way Style Filter Pill */}
              <div className="inline-flex items-center rounded-xl border border-white/12 bg-black/40 p-0.5 text-[11px] font-extrabold">
                {(
                  [
                    { id: 'normal', label: '🎵 Normali', activeClass: 'bg-white/20 text-white' },
                    { id: 'instrumental', label: '🎹 Strumentali', activeClass: 'bg-pink-500 text-white' },
                    { id: 'reverse', label: '⏪ Reverse', activeClass: 'bg-violet-500 text-white' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setGenStyleFilter(s.id)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                      genStyleFilter === s.id ? s.activeClass : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setGenAutoSkipIntro((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                    genAutoSkipIntro
                      ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-white/55 hover:text-white'
                  }`}
                  title="Salta automaticamente le intro/silenzi sui brani generati"
                >
                  <Zap className="w-3 h-3" /> Auto-Inizio {genAutoSkipIntro ? 'ON' : 'OFF'}
                </button>

                {tracks.length > 0 && (
                  <div className="inline-flex rounded-lg border border-white/10 bg-black/35 p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      onClick={() => setGenMode('append')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                        genMode === 'append' ? 'bg-fuchsia-600 text-white' : 'text-white/60 hover:text-white'
                      }`}
                    >
                      Aggiungi
                    </button>
                    <button
                      type="button"
                      onClick={() => setGenMode('replace')}
                      className={`px-2 py-0.5 rounded-md cursor-pointer transition ${
                        genMode === 'replace' ? 'bg-amber-500 text-slate-950' : 'text-white/60 hover:text-white'
                      }`}
                    >
                      Sostituisci
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Keyword + Description Input & Count Selector */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleGeneratePlaylist({ keywords: genKeywords });
              }}
              className="flex flex-col md:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Wand2 className="w-4 h-4 text-amber-300/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={genKeywords}
                  onChange={(e) => setGenKeywords(e.target.value)}
                  placeholder={
                    genStyleFilter === 'reverse'
                      ? 'Parole chiave o descrizione per brani al contrario (es. rock anni 80, pop, sanremo...)'
                      : genStyleFilter === 'instrumental'
                      ? 'Parole chiave o descrizione per basi strumentali (es. queen, vasco, sanremo...)'
                      : 'Scrivi genere, artisti, decennio o parole nella descrizione (deduplica automatica attiva)'
                  }
                  className="w-full rounded-xl bg-black/45 border border-white/15 pl-10 pr-3 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center gap-1.5 rounded-xl bg-black/40 border border-white/15 px-2.5 py-1.5 shrink-0">
                <span className="text-[11px] font-bold text-white/60 mr-0.5">Brani:</span>
                {[5, 10, 15, 20].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setGenCount(n)}
                    className={`px-2 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                      genCount === n ? 'bg-amber-400 text-slate-950' : 'bg-white/8 text-white/75 hover:bg-white/15'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={genCount}
                  onChange={(e) => setGenCount(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
                  aria-label="Numero di brani da generare"
                  className="w-12 rounded-lg bg-black/50 border border-white/15 px-1.5 py-1 text-xs font-mono font-bold text-amber-300 text-center focus:outline-none focus:border-amber-400"
                />
              </div>

              <button
                type="submit"
                disabled={generating || !genKeywords.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-indigo-600 hover:brightness-110 disabled:opacity-45 px-4 py-2.5 text-sm font-extrabold shadow-lg cursor-pointer transition shrink-0"
              >
                {generating && !activePresetId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                Genera {genCount}
              </button>
            </form>

            {/* Category Presets Grid (11 Presets including Strumentali & Reverse) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2">
              {CATEGORY_PRESETS.map((preset) => {
                const isBusy = generating && activePresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={generating}
                    onClick={() => {
                      setGenKeywords(preset.defaultKeywords);
                      void handleGeneratePlaylist({ preset });
                    }}
                    className={`rounded-xl border p-2.5 text-left transition cursor-pointer disabled:opacity-55 ${preset.accentClass}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-lg leading-none">{preset.emoji}</span>
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                      ) : (
                        <span className="text-[10px] font-extrabold text-white/60 bg-black/30 rounded px-1.5 py-0.5">
                          +{genCount}
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-xs text-white mt-1.5 leading-snug">{preset.name}</div>
                    <div className="text-[10px] text-white/55 line-clamp-2 mt-0.5 leading-tight">
                      {preset.description}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Player-Created Custom Presets Shelf */}
            <div className="pt-2 border-t border-white/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-extrabold text-amber-200 flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-amber-400" /> Preset Creati dai Giocatori ({customPresets.length})
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreatePresetForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-500/20 hover:bg-amber-500/30 px-2.5 py-1 text-[11px] font-extrabold text-amber-100 cursor-pointer transition"
                >
                  <Plus className="w-3 h-3" /> {tracks.length > 0 ? 'Salva scaletta come Preset' : 'Crea Preset'}
                </button>
              </div>

              {showCreatePresetForm && (
                <form
                  onSubmit={handleCreateCustomPreset}
                  className="rounded-xl border border-amber-400/40 bg-black/45 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                >
                  <input
                    type="text"
                    value={newPresetEmoji}
                    onChange={(e) => setNewPresetEmoji(e.target.value.slice(0, 4))}
                    placeholder="⭐"
                    className="sm:col-span-1 rounded-lg bg-black/50 border border-white/15 px-2 py-1.5 text-center text-sm"
                    title="Emoji"
                  />
                  <input
                    type="text"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    placeholder="Nome preset (es. Serata Trash 2000)"
                    required
                    className="sm:col-span-4 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={newPresetKeywords}
                    onChange={(e) => setNewPresetKeywords(e.target.value)}
                    placeholder="Parole chiave / tag"
                    className="sm:col-span-3 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="text"
                    value={newPresetAuthor}
                    onChange={(e) => setNewPresetAuthor(e.target.value)}
                    placeholder="Creato da..."
                    className="sm:col-span-2 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="submit"
                    className="sm:col-span-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs py-1.5 px-2 cursor-pointer"
                  >
                    Salva
                  </button>
                </form>
              )}

              {customPresets.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {customPresets.map((cp) => (
                    <div
                      key={cp.id}
                      className="rounded-xl border border-amber-400/40 bg-amber-500/12 p-2.5 flex flex-col justify-between gap-1.5 group"
                    >
                      <div className="flex items-start justify-between gap-1">
                        <button
                          type="button"
                          onClick={() => handleLoadCustomPreset(cp)}
                          className="text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="text-base leading-none">{cp.emoji}</span>
                            <span className="font-bold text-xs text-white truncate">{cp.name}</span>
                          </div>
                          <div className="text-[10px] text-amber-200/80 truncate mt-0.5">
                            di {cp.authorName} • {cp.tracks.length > 0 ? `${cp.tracks.length} brani` : cp.keywords}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomPresets(deleteCustomPreset(cp.id))}
                          className="p-1 rounded-md text-white/40 hover:text-rose-300 hover:bg-rose-500/20 cursor-pointer shrink-0"
                          title="Elimina preset"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {genProgress && (
              <div className="rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-100 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-amber-300" /> {genProgress}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    genAbortRef.current?.abort();
                    setGenerating(false);
                    setActivePresetId(null);
                    setGenProgress(null);
                  }}
                  className="text-[11px] font-bold underline text-white/75 hover:text-white cursor-pointer"
                >
                  Annulla
                </button>
              </div>
            )}

            {genError && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200">
                {genError}
              </div>
            )}
          </div>
        )}

        {/* Tab 1B: Internal & Player-Creatable Song Database */}
        {addPanelOpen && addTab === 'database' && (
          <div className="p-4 space-y-3 bg-gradient-to-br from-emerald-950/25 via-teal-950/20 to-indigo-950/20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-emerald-200 flex items-center gap-1.5">
                  <Database className="w-4 h-4 text-emerald-400" /> Database Brani Interno & Community ({dbSongs.length})
                </div>
                <p className="text-[11px] text-white/60">
                  Pesca brani casuali in 0ms per keyword/tag senza ripetere sempre gli stessi risultati, oppure aggiungi
                  nuove canzoni permanenti al database!
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowAddDbSongForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1.5 text-[11px] font-black cursor-pointer transition"
                >
                  <Plus className="w-3.5 h-3.5" /> Aggiungi brano al DB
                </button>
                <input
                  ref={dbJsonInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    void handleImportDbJson(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => dbJsonInputRef.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1.5 text-[11px] font-bold text-white/80 cursor-pointer"
                  title="Importa brani e preset condivisi da file JSON"
                >
                  <Upload className="w-3 h-3" /> Importa DB
                </button>
                <button
                  type="button"
                  onClick={handleExportDbJson}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 px-2 py-1.5 text-[11px] font-bold text-white/80 cursor-pointer"
                  title="Esporta i tuoi brani e preset custom per condividerli"
                >
                  <Download className="w-3 h-3" /> Esporta DB
                </button>
              </div>
            </div>

            {showAddDbSongForm && (
              <form
                onSubmit={handleAddCustomDbSong}
                className="rounded-xl border border-emerald-400/40 bg-black/45 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2"
              >
                <input
                  type="text"
                  value={newDbUrl}
                  onChange={(e) => setNewDbUrl(e.target.value)}
                  placeholder="Link YouTube o ID video *"
                  required
                  className="sm:col-span-4 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={newDbTitle}
                  onChange={(e) => setNewDbTitle(e.target.value)}
                  placeholder="Titolo (auto se vuoto)"
                  className="sm:col-span-3 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={newDbArtist}
                  onChange={(e) => setNewDbArtist(e.target.value)}
                  placeholder="Artista"
                  className="sm:col-span-2 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={newDbTags}
                  onChange={(e) => setNewDbTags(e.target.value)}
                  placeholder="Tag (es. rock, anni 90)"
                  className="sm:col-span-3 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={newDbAuthor}
                  onChange={(e) => setNewDbAuthor(e.target.value)}
                  placeholder="Aggiunto da (nome giocatore)"
                  className="sm:col-span-4 rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-400"
                />
                <div className="sm:col-span-8 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddDbSongForm(false)}
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold text-white/75 cursor-pointer"
                  >
                    Annulla
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs px-4 py-1.5 cursor-pointer"
                  >
                    Salva nel Database
                  </button>
                </div>
              </form>
            )}

            {/* Filter + Instant Random Draw Bar */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={dbFilter}
                  onChange={(e) => setDbFilter(e.target.value)}
                  placeholder="Filtra per genere, decennio, artista o tag (es. sanremo, anni 80, rock, anime, party...)"
                  className="w-full rounded-xl bg-black/45 border border-white/15 pl-9 pr-8 py-2 text-xs sm:text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-emerald-400"
                />
                {dbFilter && (
                  <button
                    type="button"
                    onClick={() => setDbFilter('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => handleSampleFromDatabase()}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:brightness-110 text-slate-950 px-4 py-2 text-xs font-black cursor-pointer shrink-0 shadow"
              >
                <Dices className="w-4 h-4" /> Pesca {genCount} casuali
              </button>
            </div>

            {/* Quick Tag Chips */}
            <div className="flex flex-wrap gap-1.5">
              {['italiani', 'sanremo', 'anni 80', 'anni 90', 'rock', 'pop', 'dance', 'rap', 'anime', 'disney', 'party', 'community'].map(
                (tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setDbFilter((cur) => (cur.toLowerCase() === tag ? '' : tag))}
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold cursor-pointer transition border ${
                      dbFilter.toLowerCase() === tag
                        ? 'border-emerald-300 bg-emerald-400 text-slate-950'
                        : 'border-white/12 bg-white/5 text-white/70 hover:bg-white/12 hover:text-white'
                    }`}
                  >
                    #{tag}
                  </button>
                )
              )}
            </div>

            {/* Filtered Song List */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 max-h-[260px] overflow-y-auto pr-1">
              {filteredDbSongs.slice(0, 60).map((song) => {
                const already = existingYoutubeIds.has(song.youtubeId);
                return (
                  <div
                    key={song.id}
                    className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                      already
                        ? 'border-emerald-400/35 bg-emerald-950/25'
                        : 'border-white/10 bg-black/35 hover:border-white/25'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">{song.title}</span>
                        {song.isCustom && (
                          <span className="rounded bg-amber-500/25 border border-amber-400/40 px-1 text-[9px] font-extrabold text-amber-200 shrink-0">
                            di {song.addedBy}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-white/60 truncate">
                        {song.artist} • {song.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {song.isCustom && (
                        <button
                          type="button"
                          onClick={() => {
                            removeCustomSongFromDatabase(song.id);
                            setDbSongs(getAllDatabaseSongs());
                          }}
                          className="p-1 rounded-md text-white/40 hover:text-rose-300 cursor-pointer"
                          title="Rimuovi dal database"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={already}
                        onClick={() => {
                          const newTrack: Track = {
                            id: createTrackId(),
                            title: song.title,
                            artist: song.artist,
                            source: 'youtube',
                            youtubeId: song.youtubeId,
                            youtubeUrl: `https://www.youtube.com/watch?v=${song.youtubeId}`,
                            startTime: genAutoSkipIntro ? song.startTime ?? 15 : 0,
                            embedStatus: 'untested',
                            playStyle:
                              genStyleFilter !== 'normal' ? genStyleFilter : undefined,
                          };
                          onChange([...tracks, newTrack]);
                          flash(`Aggiunto "${song.title}" dal Database!`);
                        }}
                        className={`rounded-lg px-2 py-1 text-[11px] font-extrabold ${
                          already
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                        }`}
                      >
                        {already ? '✓' : '+ Aggiungi'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Tab 2: Live YouTube Search */}
        {addPanelOpen && addTab === 'search' && (
          <div className="p-4 space-y-3 bg-gradient-to-br from-fuchsia-950/25 via-indigo-950/20 to-rose-950/15">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center rounded-xl border border-white/12 bg-black/40 p-0.5 text-[11px] font-extrabold">
                {(
                  [
                    { id: 'normal', label: '🎵 Originale', activeClass: 'bg-white/20 text-white' },
                    { id: 'instrumental', label: '🎹 Strumentale', activeClass: 'bg-pink-500 text-white' },
                    { id: 'reverse', label: '⏪ Reverse', activeClass: 'bg-violet-500 text-white' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSearchStyle(s.id)}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                      searchStyle === s.id ? s.activeClass : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchMusicOnly((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                    searchMusicOnly
                      ? 'border-fuchsia-400/60 bg-fuchsia-500/25 text-fuchsia-100'
                      : 'border-white/10 bg-white/5 text-white/60 hover:text-white'
                  }`}
                >
                  <Music className="w-3 h-3" /> Solo Musica
                </button>
                <button
                  type="button"
                  onClick={() => setShowApiKeyBox((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition ${
                    hasCustomApiKey
                      ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200'
                      : 'border-white/10 bg-white/5 text-white/55 hover:text-white'
                  }`}
                >
                  <KeyRound className="w-3 h-3" /> {hasCustomApiKey ? 'API Key attiva' : 'API Key'}
                </button>
              </div>
            </div>

            {showApiKeyBox && (
              <div className="rounded-xl border border-white/15 bg-black/40 p-3 space-y-2 text-xs">
                <div className="text-white/70">
                  <strong>Opzionale:</strong> la ricerca funziona già gratis senza chiave. Se vuoi usare la tua YouTube
                  Data API v3 Key (salvata solo in questo browser), incollala qui:
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIzaSy..."
                    className="flex-1 min-w-[180px] rounded-lg bg-black/50 border border-white/15 px-3 py-1.5 text-xs text-white focus:outline-none focus:border-fuchsia-400"
                  />
                  <button
                    type="button"
                    onClick={handleSaveApiKey}
                    className="rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 px-3 py-1.5 font-bold text-white cursor-pointer"
                  >
                    Salva
                  </button>
                  {hasCustomApiKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setApiKeyInput('');
                        saveYouTubeApiKey('');
                        setHasCustomApiKey(false);
                        setShowApiKeyBox(false);
                        flash('API Key rimossa.');
                      }}
                      className="rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 font-semibold text-white/80 cursor-pointer"
                    >
                      Rimuovi
                    </button>
                  )}
                </div>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runYouTubeSearch();
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cerca titolo, artista o parole nella descrizione (risultati live)..."
                  className="w-full rounded-xl bg-black/45 border border-white/15 pl-10 pr-9 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-fuchsia-400"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchError(null);
                    }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-white/50 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={searchingYt || !searchQuery.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-rose-600 hover:brightness-110 disabled:opacity-45 px-5 py-2.5 text-sm font-extrabold shadow-lg cursor-pointer transition shrink-0"
              >
                {searchingYt ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                {searchingYt ? 'Cerco...' : 'Cerca'}
              </button>
            </form>

            {searchError && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200 flex flex-wrap items-center justify-between gap-2">
                <span>{searchError}</span>
                <button
                  type="button"
                  onClick={() => void runYouTubeSearch()}
                  className="rounded-lg bg-rose-500/30 hover:bg-rose-500/45 px-2.5 py-1 font-bold text-white cursor-pointer shrink-0"
                >
                  Riprova
                </button>
              </div>
            )}

            {previewSearchResult && (
              <div className="rounded-xl border border-cyan-400/40 bg-black/55 p-3 flex flex-col sm:flex-row items-center gap-3">
                <div className="w-full sm:w-56 aspect-video rounded-lg overflow-hidden bg-black shrink-0 border border-white/15">
                  <iframe
                    key={previewSearchResult.videoId}
                    src={`https://www.youtube.com/embed/${encodeURIComponent(previewSearchResult.videoId)}?autoplay=1&rel=0`}
                    title={previewSearchResult.rawTitle}
                    allow="autoplay; encrypted-media"
                    className="w-full h-full border-0"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2 w-full">
                  <div>
                    <div className="text-[10px] font-extrabold uppercase tracking-widest text-cyan-300">
                      Anteprima YouTube
                    </div>
                    <div className="font-bold text-sm text-white truncate">{previewSearchResult.title}</div>
                    <div className="text-xs text-amber-200 truncate">{previewSearchResult.artist}</div>
                    {previewSearchResult.description && (
                      <div className="text-[11px] text-white/55 line-clamp-2 mt-1">
                        {previewSearchResult.description}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {existingYoutubeIds.has(previewSearchResult.videoId) ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-3 py-1.5 text-xs font-bold text-emerald-200">
                        <Check className="w-3.5 h-3.5" /> Già in scaletta
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleAddSearchResult(previewSearchResult)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer transition"
                      >
                        <Plus className="w-3.5 h-3.5" /> Aggiungi alla scaletta
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPreviewSearchResult(null)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-semibold text-white/80 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" /> Chiudi anteprima
                    </button>
                  </div>
                </div>
              </div>
            )}

            {searchResults.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-white/60">
                  <span>
                    {searchResults.length} risultati per <strong className="text-white">“{lastSearchedQuery}”</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchResults([]);
                      setLastSearchedQuery(null);
                      setPreviewSearchResult(null);
                    }}
                    className="text-white/55 hover:text-white underline cursor-pointer"
                  >
                    Chiudi risultati
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[340px] overflow-y-auto pr-1">
                  {searchResults.map((item) => {
                    const alreadyAdded = existingYoutubeIds.has(item.videoId);
                    const fuzzyDuplicate =
                      !alreadyAdded &&
                      existingSignatures.some((sig) =>
                        areSameSong(sig, createSongSignature(item.title, item.artist))
                      );
                    const isPreviewing = previewSearchResult?.videoId === item.videoId;
                    const dur = formatVideoDuration(item.durationSec);
                    const views = formatViews(item.viewCount);

                    return (
                      <div
                        key={item.videoId}
                        className={`rounded-xl border p-2 flex items-center gap-2.5 transition ${
                          alreadyAdded
                            ? 'border-emerald-400/35 bg-emerald-950/20'
                            : fuzzyDuplicate
                            ? 'border-amber-400/35 bg-amber-950/15'
                            : isPreviewing
                            ? 'border-cyan-400/50 bg-cyan-950/25'
                            : 'border-white/10 bg-black/35 hover:border-white/25'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewSearchResult(isPreviewing ? null : item)}
                          className="relative w-24 aspect-video rounded-lg overflow-hidden bg-black shrink-0 group cursor-pointer"
                          title={isPreviewing ? 'Ferma anteprima' : 'Ascolta anteprima YouTube'}
                        >
                          <img
                            src={item.thumbnailUrl}
                            alt={item.rawTitle}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition"
                          />
                          <div className="absolute inset-0 bg-black/35 group-hover:bg-black/50 flex items-center justify-center transition">
                            <div className="w-7 h-7 rounded-full bg-black/70 border border-white/40 flex items-center justify-center text-white">
                              {isPreviewing ? (
                                <Square className="w-3 h-3 fill-current" />
                              ) : (
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              )}
                            </div>
                          </div>
                          {dur && (
                            <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 text-[10px] font-mono font-bold text-white leading-none">
                              {dur}
                            </span>
                          )}
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-xs sm:text-sm text-white truncate" title={item.rawTitle}>
                            {item.title}
                          </div>
                          <div className="text-[11px] text-amber-200/90 font-medium truncate">
                            {item.artist}
                            {fuzzyDuplicate && (
                              <span className="ml-1.5 rounded bg-amber-500/25 border border-amber-400/40 px-1 text-[9px] font-extrabold text-amber-200">
                                Simile in scaletta
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-white/45 truncate mt-0.5">
                            {item.channel}
                            {views ? ` • ${views}` : ''}
                          </div>
                          {item.description && (
                            <div className="text-[10px] text-white/40 truncate mt-0.5" title={item.description}>
                              {item.description}
                            </div>
                          )}
                        </div>

                        {/* 1-Click Add & Save-to-DB Buttons */}
                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={alreadyAdded}
                            onClick={() => handleAddSearchResult(item)}
                            className={`inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                              alreadyAdded
                                ? 'bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 cursor-default'
                                : 'bg-fuchsia-600 hover:bg-fuchsia-500 text-white shadow cursor-pointer'
                            }`}
                          >
                            {alreadyAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5" /> Aggiunto
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" /> Aggiungi
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickSaveToDb(item)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/35 px-2 py-0.5 text-[10px] font-bold text-emerald-200 cursor-pointer transition"
                            title="Salva questo brano nel Database Interno"
                          >
                            <Database className="w-2.5 h-2.5" /> + DB
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Direct YouTube Links & Full Playlists */}
        {addPanelOpen && addTab === 'links' && (
          <div className="p-4 space-y-2.5 bg-rose-950/15">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold text-sm text-rose-200">
                <Youtube className="w-4 h-4 text-rose-400" /> Importa Link o Playlist YouTube
              </div>
              <span className="text-[11px] text-white/50">Uno o più link (uno per riga)</span>
            </div>
            <textarea
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              rows={3}
              placeholder="Incolla uno o più link YouTube (video o youtube.com/playlist?list=PL...)"
              className="w-full rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-rose-400 resize-none"
            />
            {ytProgress && (
              <div className="text-[11px] font-semibold text-amber-200 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> {ytProgress}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={addingYt || !ytInput.trim()}
                onClick={() => handleAddYouTube(false)}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 px-4 py-2 text-sm font-bold transition cursor-pointer"
              >
                {addingYt ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isExplicitPlaylistUrl(ytInput.trim().split(/[\n\r]+/)[0] || '') ? (
                  <ListVideo className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                {addingYt
                  ? 'Importazione...'
                  : isExplicitPlaylistUrl(ytInput.trim().split(/[\n\r]+/)[0] || '')
                  ? 'Importa Playlist YouTube'
                  : 'Aggiungi alla Scaletta'}
              </button>

              {detectedMixedPlaylistId && (
                <button
                  type="button"
                  disabled={addingYt}
                  onClick={() => handleAddYouTube(true)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 disabled:opacity-40 px-3 py-2 text-xs font-extrabold transition cursor-pointer"
                >
                  <ListVideo className="w-4 h-4" /> Intera Playlist
                </button>
              )}
            </div>
          </div>
        )}

        {/* Tab 4: Local MP3 / WAV Files */}
        {addPanelOpen && addTab === 'local' && (
          <div className="p-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleLocalFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed p-6 flex flex-col items-center justify-center text-center cursor-pointer transition ${
                dragOver
                  ? 'border-cyan-400 bg-cyan-500/20'
                  : 'border-cyan-400/35 bg-cyan-950/15 hover:border-cyan-400/70 hover:bg-cyan-950/25'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleLocalFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <FileAudio className="w-9 h-9 text-cyan-300 mb-2" />
              <div className="font-bold text-sm text-cyan-100">Trascina qui i tuoi file audio MP3 / WAV / M4A</div>
              <p className="text-xs text-white/60 mt-1 max-w-md">
                Riproduzione 100% locale senza caricamenti online — con supporto nativo per{' '}
                <strong className="text-violet-300">Reverse PCM reale</strong> e{' '}
                <strong className="text-pink-300">Strumentale DSP</strong>!
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Compact Playlist Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={handleApplyRandomMix}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600/80 to-fuchsia-600/80 hover:brightness-110 border border-fuchsia-400/40 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer transition shadow-sm"
              title="Distribuisce automaticamente brani Normali, Punti x2, Strumentali e Reverse"
            >
              <Dices className="w-3.5 h-3.5" /> Mix Casuale
            </button>
          )}

          {tracks.length > 0 && (
            <div className="relative">
              <button
                type="button"
                disabled={autoCueAllBusy}
                onClick={() => setShowAutoStartMenu((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/45 px-3 py-1.5 text-xs font-bold text-fuchsia-100 disabled:opacity-50 cursor-pointer transition"
              >
                {autoCueAllBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                Auto-Inizio
              </button>

              {showAutoStartMenu && (
                <div className="absolute left-0 top-full mt-1.5 z-30 w-64 rounded-2xl border border-white/15 bg-[#100b2e] shadow-2xl p-2 space-y-1">
                  <button
                    type="button"
                    onClick={() => void handleAutoStartAll('skip_intro')}
                    className="w-full text-left rounded-xl px-3 py-2 hover:bg-white/10 transition cursor-pointer"
                  >
                    <div className="text-xs font-bold text-cyan-200 flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5" /> Salta Intro / Silenzio
                    </div>
                    <div className="text-[10px] text-white/55">Salta silenzi reali (MP3) e intro (~15s su YouTube)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAutoStartAll('chorus')}
                    className="w-full text-left rounded-xl px-3 py-2 hover:bg-white/10 transition cursor-pointer"
                  >
                    <div className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> Auto Ritornello / Picco
                    </div>
                    <div className="text-[10px] text-white/55">Analisi picco audio (MP3) o ~32% (YouTube)</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAutoStartAll('random')}
                    className="w-full text-left rounded-xl px-3 py-2 hover:bg-white/10 transition cursor-pointer"
                  >
                    <div className="text-xs font-bold text-fuchsia-200 flex items-center gap-1.5">
                      <Dices className="w-3.5 h-3.5" /> Punto Casuale (Sorpresa!)
                    </div>
                    <div className="text-[10px] text-white/55">Secondo casuale diverso per ogni brano</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAutoStartAll('reset')}
                    className="w-full text-left rounded-xl px-3 py-1.5 hover:bg-white/10 text-[11px] font-semibold text-white/65 border-t border-white/10 mt-1 pt-2 cursor-pointer"
                  >
                    ↺ Riporta tutti a 0s
                  </button>
                </div>
              )}
            </div>
          )}

          {tracks.length > 1 && (
            <button
              type="button"
              onClick={shuffleTracks}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition"
            >
              <Shuffle className="w-3.5 h-3.5" /> Mescola
            </button>
          )}

          {ytCount > 0 && (
            <button
              type="button"
              disabled={verifyingAll}
              onClick={handleVerifyAllYouTube}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 px-2.5 py-1.5 text-xs font-bold text-emerald-200 disabled:opacity-50 cursor-pointer transition"
            >
              {verifyingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
              Verifica ({ytCount})
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onChange([...tracks, ...getDemoPlaylist()]);
              flash('Scaletta demo di 9 brani aggiunta!');
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 px-2.5 py-1.5 text-xs font-bold text-amber-200 cursor-pointer transition"
          >
            <Sparkles className="w-3.5 h-3.5" /> Demo
          </button>

          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Svuotare tutti i ${tracks.length} brani dalla scaletta?`)) {
                  onChange([]);
                  setPlaylistFilter('');
                  flash('Scaletta svuotata.');
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 px-2.5 py-1.5 text-xs font-bold text-rose-200 cursor-pointer transition"
            >
              <Trash2 className="w-3.5 h-3.5" /> Svuota
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {account && account.savedPlaylists.length > 0 && (
            <button
              type="button"
              onClick={() => setShowSavedPlaylistsDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/40 px-2.5 py-1.5 text-xs font-bold text-fuchsia-100 cursor-pointer transition"
            >
              <FolderHeart className="w-3.5 h-3.5" /> Salvate ({account.savedPlaylists.length})
            </button>
          )}
          {ytCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setPlaylistSection('community');
                setShowPublishCommunityForm(true);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 px-2.5 py-1.5 text-xs font-bold text-emerald-200 cursor-pointer transition"
              title="Pubblica la tua scaletta nella sezione Community"
            >
              <Globe className="w-3.5 h-3.5" /> Pubblica
            </button>
          )}
          {ytCount > 0 && (
            <button
              type="button"
              onClick={() => {
                if (!account) {
                  onRequestLogin?.();
                } else {
                  setShowSaveProfileBox((v) => !v);
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 px-2.5 py-1.5 text-xs font-bold text-cyan-100 cursor-pointer transition"
            >
              <Bookmark className="w-3.5 h-3.5" /> Salva
            </button>
          )}
          <input
            ref={jsonInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              handleImportJson(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-xl bg-white/8 hover:bg-white/15 px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition"
            title="Importa scaletta da file JSON"
          >
            <Upload className="w-3.5 h-3.5" /> JSON
          </button>
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded-xl bg-white/8 hover:bg-white/15 px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition"
              title="Esporta scaletta in file JSON"
            >
              <Download className="w-3.5 h-3.5" /> JSON
            </button>
          )}
        </div>
      </div>

      {/* Custom Per-Track Modifiers Summary Strip */}
      {tracks.length > 0 && (isCustomMixMode || customCounts.total > 0) && (
        <div className="rounded-xl border border-violet-400/35 bg-gradient-to-r from-violet-950/35 via-fuchsia-950/25 to-amber-950/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-white/85">
            <span className="font-extrabold text-violet-200">🎨 Personalizzazione brani:</span>
            <span>
              <strong>{customCounts.bonus}</strong> Bonus x2/x3
            </span>
            <span>•</span>
            <span>
              <strong>{customCounts.instrumental}</strong> Strumentali
            </span>
            <span>•</span>
            <span>
              <strong>{customCounts.reverse}</strong> Reverse
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {!isCustomMixMode && onEnableCustomMix && (
              <button
                type="button"
                onClick={onEnableCustomMix}
                className="rounded-lg bg-violet-500 hover:bg-violet-400 text-white px-2.5 py-1 text-[10px] font-extrabold cursor-pointer transition"
              >
                Attiva Modalità Personalizzata
              </button>
            )}
            {customCounts.total > 0 && (
              <button
                type="button"
                onClick={handleResetCustomStyles}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/15 text-white/75 px-2 py-1 text-[10px] font-bold cursor-pointer transition"
              >
                <RotateCcw className="w-3 h-3" /> Reset 1x
              </button>
            )}
          </div>
        </div>
      )}

      {/* Save Current Playlist to User Profile Inline Box */}
      {showSaveProfileBox && account && (
        <form
          onSubmit={handleSaveToProfile}
          className="rounded-xl border border-cyan-400/35 bg-cyan-950/25 p-3 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={profilePlaylistName}
            onChange={(e) => setProfilePlaylistName(e.target.value.slice(0, 40))}
            placeholder="Nome scaletta (es. Anni 80, Sanremo, Rock...)"
            required
            className="flex-1 min-w-[200px] rounded-lg bg-black/45 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={!profilePlaylistName.trim()}
            className="rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-extrabold text-xs px-3.5 py-1.5 cursor-pointer"
          >
            Salva ({ytCount} brani YT)
          </button>
          <button
            type="button"
            onClick={() => setShowSaveProfileBox(false)}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white/70 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </form>
      )}

      {/* User Saved Playlists Shelf */}
      {showSavedPlaylistsDrawer && account && account.savedPlaylists.length > 0 && (
        <div className="rounded-xl border border-fuchsia-400/35 bg-fuchsia-950/25 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold text-fuchsia-200">
            <span>Scalette salvate di {account.displayName}</span>
            <button
              type="button"
              onClick={() => setShowSavedPlaylistsDrawer(false)}
              className="text-white/60 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {account.savedPlaylists.map((pl) => (
              <div
                key={pl.id}
                className="rounded-lg border border-white/10 bg-black/35 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{pl.name}</div>
                  <div className="text-[10px] text-white/50">{pl.tracks.length} brani</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      onChange(pl.tracks.map((t) => ({ ...t, id: createTrackId() })));
                      setShowSavedPlaylistsDrawer(false);
                      flash(`Scaletta "${pl.name}" caricata!`);
                    }}
                    className="rounded-md bg-fuchsia-600 hover:bg-fuchsia-500 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                  >
                    Carica
                  </button>
                  <button
                    type="button"
                    onClick={() => deletePlaylistFromActiveAccount(pl.id)}
                    className="p-1 rounded-md bg-white/8 hover:bg-rose-500/30 text-white/55 hover:text-rose-200 cursor-pointer"
                    title="Elimina"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {feedback && (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-2 text-xs font-medium text-cyan-200">
          {feedback}
        </div>
      )}

      {/* Track List Filter & Quick Bulk Style Bar */}
      {tracks.length > 0 && (
        <div className="rounded-2xl border border-white/10 bg-black/30 p-2.5 sm:p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={playlistFilter}
              onChange={(e) => setPlaylistFilter(e.target.value)}
              placeholder={`Cerca nei ${tracks.length} brani della scaletta...`}
              className="w-full rounded-xl bg-black/45 border border-white/12 pl-8 pr-7 py-1.5 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-fuchsia-400"
            />
            {playlistFilter && (
              <button
                type="button"
                onClick={() => setPlaylistFilter('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar text-[10px] font-extrabold shrink-0">
            <span className="text-white/50 mr-0.5 hidden md:inline">Applica a tutti:</span>
            <button
              type="button"
              onClick={() => {
                onChange(tracks.map((t) => ({ ...t, playStyle: 'normal' })));
                flash('Tutti i brani impostati su 🎵 Normale.');
              }}
              className="shrink-0 rounded-lg border border-white/12 bg-white/6 hover:bg-white/15 px-2 py-1 text-white/80 cursor-pointer transition"
            >
              🎵 Tutti
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(tracks.map((t) => ({ ...t, playStyle: 'instrumental' })));
                flash('Tutti i brani impostati su 🎹 Strumentale DSP!');
              }}
              className="shrink-0 rounded-lg border border-pink-400/35 bg-pink-500/15 hover:bg-pink-500/25 px-2 py-1 text-pink-200 cursor-pointer transition"
            >
              🎹 Tutti
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(tracks.map((t) => ({ ...t, playStyle: 'reverse' })));
                flash('Tutti i brani impostati su ⏪ Reverse PCM!');
              }}
              className="shrink-0 rounded-lg border border-violet-400/35 bg-violet-500/15 hover:bg-violet-500/25 px-2 py-1 text-violet-200 cursor-pointer transition"
            >
              ⏪ Tutti
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(tracks.map((t) => ({ ...t, pointsMultiplier: 2 })));
                flash('Moltiplicatore ⚡ x2 applicato a tutta la scaletta!');
              }}
              className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1 text-amber-200 cursor-pointer transition"
            >
              ⚡ Tutti x2
            </button>
          </div>
        </div>
      )}

      {/* Track List */}
      {tracks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
          <Music className="w-10 h-10 text-white/25 mx-auto mb-2" />
          <p className="text-sm font-semibold text-white/75">La scaletta è vuota</p>
          <p className="text-xs text-white/45 mt-1">
            Usa le schede qui sopra per generare <strong>{genCount} brani unici</strong> da un preset o parole chiave,
            cercare su YouTube, incollare link o caricare MP3 locali.
          </p>
        </div>
      ) : (
        <div className="space-y-2 max-h-[65dvh] sm:max-h-[540px] overflow-y-auto pr-1">
          {tracks
            .map((track, idx) => ({ track, idx }))
            .filter(({ track, idx }) => {
              const q = playlistFilter.trim().toLowerCase();
              if (!q) return true;
              return (
                track.title.toLowerCase().includes(q) ||
                track.artist.toLowerCase().includes(q) ||
                String(idx + 1) === q
              );
            })
            .map(({ track, idx }) => {
            const isActive = idx === currentTrackIndex;
            const missingLocal = track.source === 'local' && !track.localUrl;
            const isDragged = draggedIdx === idx;
            const isDropTarget = dropTargetIdx === idx && draggedIdx !== null && draggedIdx !== idx;
            const isSpectrumOpen = expandedSpectrumId === track.id;
            const style: TrackPlayStyle = track.playStyle ?? 'normal';
            const mult: 1 | 2 | 3 = track.pointsMultiplier ?? 1;

            return (
              <div
                key={track.id}
                draggable={!isSpectrumOpen && !playlistFilter}
                onDragStart={(e) => {
                  const targetEl = e.target as HTMLElement | null;
                  const activeTag = document.activeElement?.tagName;
                  if (
                    isSpectrumOpen ||
                    playlistFilter ||
                    activeTag === 'INPUT' ||
                    activeTag === 'TEXTAREA' ||
                    targetEl?.closest('[data-no-drag="true"]')
                  ) {
                    e.preventDefault();
                    return;
                  }
                  setDraggedIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  if (draggedIdx === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetIdx !== idx) setDropTargetIdx(idx);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedIdx !== null && draggedIdx !== idx) {
                    reorderTracks(draggedIdx, idx);
                  }
                  setDraggedIdx(null);
                  setDropTargetIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDropTargetIdx(null);
                }}
                className={`rounded-2xl border p-2.5 sm:p-3 transition space-y-2 ${
                  isDragged
                    ? 'opacity-45 border-fuchsia-400 ring-2 ring-fuchsia-400/50 bg-fuchsia-500/10'
                    : isDropTarget
                    ? 'border-cyan-400 bg-cyan-500/15 ring-2 ring-cyan-400/50'
                    : isActive
                    ? 'border-fuchsia-400/70 bg-fuchsia-500/15'
                    : track.embedStatus === 'error' || missingLocal
                    ? 'border-rose-500/45 bg-rose-950/25'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/20'
                }`}
              >
                {/* Row 1: Identity (Drag, Index, Title/Artist Inputs, Reorder/Duplicate/Delete) */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    {/* Drag Handle (Desktop) */}
                    <span
                      className="hidden sm:inline-flex p-1 -ml-1 rounded text-white/40 hover:text-white/85 cursor-grab active:cursor-grabbing shrink-0"
                      title="Trascina per riordinare il brano"
                    >
                      <GripVertical className="w-4 h-4" />
                    </span>

                    {/* Index Button */}
                    <button
                      type="button"
                      onClick={() => onSelectTrack?.(idx)}
                      title="Seleziona questo brano"
                      className={`w-7 h-7 rounded-lg font-display text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer ${
                        isActive ? 'bg-fuchsia-500 text-white' : 'bg-white/10 text-white/75 hover:bg-white/20'
                      }`}
                    >
                      {idx + 1}
                    </button>

                    {track.source === 'youtube' ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/20 text-rose-300 px-1.5 py-0.5 text-[10px] font-bold uppercase shrink-0">
                        <Youtube className="w-3 h-3" /> YT
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 text-cyan-300 px-1.5 py-0.5 text-[10px] font-bold uppercase shrink-0">
                        <FileAudio className="w-3 h-3" /> MP3
                      </span>
                    )}

                    {/* Editable Title & Artist (Stacked on mobile, inline on sm+) */}
                    <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-12 gap-1.5">
                      <input
                        type="text"
                        value={track.title}
                        onChange={(e) =>
                          updateTrack(track.id, {
                            title: e.target.value,
                            instrumentalYoutubeId: undefined,
                            instrumentalStatus: undefined,
                            reverseYoutubeId: undefined,
                            reverseStatus: undefined,
                          })
                        }
                        placeholder="Titolo canzone"
                        className="sm:col-span-7 w-full rounded-lg bg-black/35 border border-white/10 px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-white focus:outline-none focus:border-fuchsia-400"
                      />
                      <input
                        type="text"
                        value={track.artist}
                        onChange={(e) =>
                          updateTrack(track.id, {
                            artist: e.target.value,
                            instrumentalYoutubeId: undefined,
                            instrumentalStatus: undefined,
                            reverseYoutubeId: undefined,
                            reverseStatus: undefined,
                          })
                        }
                        placeholder="Artista"
                        className="sm:col-span-5 w-full rounded-lg bg-black/35 border border-white/10 px-2.5 py-1.5 text-xs sm:text-sm text-white/85 focus:outline-none focus:border-fuchsia-400"
                      />
                    </div>
                  </div>

                  {/* Row 1 Right Actions: Top, Up, Down, Duplicate, Delete */}
                  <div className="flex items-center justify-end gap-1 shrink-0" data-no-drag="true">
                    {idx > 1 && (
                      <button
                        type="button"
                        onClick={() => reorderTracks(idx, 0)}
                        className="p-1.5 rounded-lg bg-white/6 hover:bg-cyan-500/25 text-white/60 hover:text-cyan-200 cursor-pointer transition"
                        title="Sposta in cima alla scaletta"
                      >
                        <ArrowUpToLine className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveTrack(idx, -1)}
                      className="p-1.5 rounded-lg bg-white/6 hover:bg-white/15 disabled:opacity-25 cursor-pointer"
                      title="Sposta su"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === tracks.length - 1}
                      onClick={() => moveTrack(idx, 1)}
                      className="p-1.5 rounded-lg bg-white/6 hover:bg-white/15 disabled:opacity-25 cursor-pointer"
                      title="Sposta giù"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const clone: Track = { ...track, id: createTrackId() };
                        const next = [...tracks];
                        next.splice(idx + 1, 0, clone);
                        onChange(next);
                        flash(`Brano "${track.title}" duplicato!`);
                      }}
                      className="p-1.5 rounded-lg bg-white/6 hover:bg-white/15 text-white/60 hover:text-white cursor-pointer"
                      title="Duplica brano"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTrack(track.id)}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                      title="Elimina brano"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Modifiers, Start Time Cue, Spectrum & Test */}
                <div
                  className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-white/8"
                  data-no-drag="true"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Per-Track Play Style Toggle */}
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, { playStyle: cyclePlayStyle(track.playStyle) })}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold cursor-pointer transition shrink-0 ${
                        style === 'reverse'
                          ? 'border-violet-400/70 bg-violet-500/25 text-violet-100'
                          : style === 'instrumental'
                          ? 'border-pink-400/70 bg-pink-500/25 text-pink-100'
                          : 'border-white/12 bg-white/5 text-white/65 hover:text-white hover:border-white/25'
                      }`}
                      title="Clicca per cambiare stile del brano: Normale → Strumentale → Reverse"
                    >
                      {style === 'reverse'
                        ? '⏪ Reverse'
                        : style === 'instrumental'
                        ? '🎹 Strum.'
                        : '🎵 Norm.'}
                    </button>

                    {/* Per-Track Points Multiplier Toggle */}
                    <button
                      type="button"
                      onClick={() => updateTrack(track.id, { pointsMultiplier: cycleMultiplier(track.pointsMultiplier) })}
                      className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-1 text-[10px] font-black cursor-pointer transition shrink-0 ${
                        mult === 3
                          ? 'border-rose-400/75 bg-rose-500/30 text-rose-100 shadow-sm'
                          : mult === 2
                          ? 'border-amber-400/75 bg-amber-500/25 text-amber-200 shadow-sm'
                          : 'border-white/12 bg-white/5 text-white/55 hover:text-white hover:border-white/25'
                      }`}
                      title="Clicca per cambiare moltiplicatore punti: 1x → x2 → x3"
                    >
                      {mult === 3 ? '🔥 x3' : mult === 2 ? '⚡ x2' : '1x'}
                    </button>

                    {/* Extraction Status Pills */}
                    {track.instrumentalStatus === 'searching' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 border border-amber-400/35 text-amber-200 px-1.5 py-0.5 text-[10px] font-bold shrink-0">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" /> 🎹
                      </span>
                    )}
                    {track.reverseStatus === 'searching' && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-violet-500/20 border border-violet-400/35 text-violet-200 px-1.5 py-0.5 text-[10px] font-bold shrink-0">
                        <Loader2 className="w-2.5 h-2.5 animate-spin" /> ⏪
                      </span>
                    )}
                    {(track.instrumentalStatus === 'dsp' || track.instrumentalStatus === 'ready') &&
                      style === 'instrumental' && (
                        <span
                          className="inline-flex items-center rounded-md bg-pink-500/15 border border-pink-400/30 text-pink-200 px-1.5 py-0.5 text-[9px] font-bold shrink-0"
                          title="Base strumentale DSP pronta"
                        >
                          ✓ DSP
                        </span>
                      )}
                    {track.reverseStatus === 'pcm' && style === 'reverse' && (
                      <span
                        className="inline-flex items-center rounded-md bg-violet-500/15 border border-violet-400/30 text-violet-200 px-1.5 py-0.5 text-[9px] font-bold shrink-0"
                        title="Traccia reverse PCM pronta"
                      >
                        ✓ PCM
                      </span>
                    )}
                  </div>

                  {/* Start Time + Auto-Cue + Spectrum + Preview/Test */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label
                      className="inline-flex items-center gap-1 text-[11px] text-white/60"
                      title="Secondo di partenza del brano"
                    >
                      <input
                        type="number"
                        min={0}
                        max={600}
                        value={track.startTime}
                        onChange={(e) =>
                          updateTrack(track.id, { startTime: Math.max(0, Number(e.target.value) || 0) })
                        }
                        className="w-12 rounded-lg bg-black/40 border border-white/10 px-1.5 py-1 text-xs font-mono text-amber-300 text-center focus:outline-none focus:border-amber-400"
                      />
                      <span>s</span>
                    </label>

                    <button
                      type="button"
                      disabled={autoCueBusyId === track.id}
                      onClick={() => void handleAutoStartSingle(track, 'chorus')}
                      className="inline-flex items-center gap-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/35 px-2 py-1 text-[10px] font-extrabold text-amber-200 cursor-pointer transition"
                      title="Auto-Inizio intelligente (ritornello/picco)"
                    >
                      {autoCueBusyId === track.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Wand2 className="w-3 h-3" />
                      )}
                      Auto
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        previewAudioRef.current?.pause();
                        setPreviewId(null);
                        setExpandedSpectrumId((cur) => (cur === track.id ? null : track.id));
                      }}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-extrabold cursor-pointer transition ${
                        expandedSpectrumId === track.id
                          ? 'border-fuchsia-400 bg-fuchsia-500/30 text-fuchsia-100'
                          : 'border-white/15 bg-white/8 text-white/75 hover:bg-white/15 hover:text-white'
                      }`}
                      title="Apri spettro audio per scegliere visivamente il punto di inizio"
                    >
                      <AudioLines className="w-3 h-3" /> Spettro
                    </button>

                    {track.source === 'local' && track.localUrl && (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => toggleLocalPreview(track)}
                          className="p-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/35 text-cyan-200 cursor-pointer"
                          title={previewId === track.id ? 'Ferma anteprima' : 'Ascolta anteprima locale'}
                        >
                          {previewId === track.id ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        </button>
                        {previewId === track.id && (
                          <button
                            type="button"
                            onClick={() => captureCurrentPreviewTime(track.id)}
                            className="px-2 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-[10px] font-bold text-amber-200 cursor-pointer"
                          >
                            Qui
                          </button>
                        )}
                      </div>
                    )}

                    {track.source === 'youtube' && (
                      <button
                        type="button"
                        onClick={() => handleVerifySingle(track.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/5 hover:bg-white/15 px-2 py-1 text-[11px] cursor-pointer"
                        title={track.embedError || 'Verifica embed YouTube'}
                      >
                        {track.embedStatus === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />}
                        {track.embedStatus === 'ok' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                        {track.embedStatus === 'error' && <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />}
                        {(!track.embedStatus || track.embedStatus === 'untested') && (
                          <span className="text-white/55">Test</span>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {expandedSpectrumId === track.id && (
                  <div className="mt-2">
                    <TrackWaveformCue
                      track={track}
                      onChangeStartTime={(sec) => updateTrack(track.id, { startTime: sec })}
                    />
                  </div>
                )}

                {track.embedStatus === 'error' && track.embedError && (
                  <div className="mt-1.5 text-[11px] text-rose-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {track.embedError}
                  </div>
                )}

                {missingLocal && (
                  <div className="mt-1.5 text-[11px] text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> File locale "{track.fileName}" da ricollegare:
                    caricalo di nuovo dalla scheda MP3 Locali.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      </>
      )}
    </div>
  );
}

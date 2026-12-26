import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Check,
  Database,
  Dices,
  Edit3,
  Globe,
  GripVertical,
  ListEnd,
  Loader2,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import {
  SUPPORTED_PLAYBACK_RATES,
  type DirectorSecretState,
  type PlaybackRate,
} from '../types/game';
import type { DirectorAction } from '../net/protocol';
import {
  fetchYouTubeMetadata,
  fetchYouTubePlaylistVideoIds,
  formatVideoDuration,
  generateSmartYouTubeTracks,
  isExplicitPlaylistUrl,
  parseYouTubePlaylistId,
  parseYouTubeUrl,
  searchYouTubeVideos,
  type YouTubeSearchResult,
} from '../audio/youtube';
import { computeAutoStartTime } from '../audio/autoCue';
import { CATEGORY_PRESETS, type CategoryPreset } from '../utils/playlist';
import { getAllCommunityPlaylists, getAllDatabaseSongs } from '../utils/songDatabase';
import { TrackWaveformCue } from './TrackWaveformCue';

interface DirectorPlaylistTabProps {
  tracks: DirectorSecretState['upcomingTracks'];
  currentTrackIndex: number;
  defaultPlaybackRate?: PlaybackRate;
  onAction: (action: DirectorAction) => void;
  onSelectTrackAndGoLive: (index: number) => void;
}

function nextPlaybackRate(cur?: PlaybackRate): PlaybackRate {
  const idx = SUPPORTED_PLAYBACK_RATES.indexOf(cur ?? 1);
  return SUPPORTED_PLAYBACK_RATES[(idx + 1) % SUPPORTED_PLAYBACK_RATES.length];
}

function nextClipDuration(cur?: number): number | null {
  if (!cur) return 10;
  if (cur <= 10) return 15;
  if (cur <= 15) return 30;
  return null;
}

function nextMultiplier(cur?: 1 | 2 | 3): 1 | 2 | 3 {
  if (cur === 2) return 3;
  if (cur === 3) return 1;
  return 2;
}

export function DirectorPlaylistTab({
  tracks,
  currentTrackIndex,
  defaultPlaybackRate = 1,
  onAction,
  onSelectTrackAndGoLive,
}: DirectorPlaylistTabProps) {
  const [showAddPanel, setShowAddPanel] = useState(() => tracks.length === 0);
  const [addModeTab, setAddModeTab] = useState<'youtube' | 'presets' | 'community'>('youtube');
  const [trackFilter, setTrackFilter] = useState('');

  // YouTube Search state
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  // Preset & Smart Auto-Gen state
  const [presetCount, setPresetCount] = useState(10);
  const [genKeywords, setGenKeywords] = useState('');
  const [newTrackRate, setNewTrackRate] = useState<PlaybackRate>(defaultPlaybackRate);
  const [generatingPresetId, setGeneratingPresetId] = useState<string | null>(null);

  // Internal DB & Community quick browser inside Regia
  const [dbQuickSearch, setDbQuickSearch] = useState('');
  const dbSongs = useMemo(() => getAllDatabaseSongs(), []);
  const communityPlaylists = useMemo(() => getAllCommunityPlaylists(), []);

  useEffect(() => {
    setNewTrackRate(defaultPlaybackRate);
  }, [defaultPlaybackRate]);

  // Inline track edit state
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropTargetIdx, setDropTargetIdx] = useState<number | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    };
  }, []);

  const flash = (msg: string) => {
    setStatusNote(msg);
    window.setTimeout(() => setStatusNote((cur) => (cur === msg ? null : cur)), 3500);
  };

  // Dynamic live YouTube search while typing
  useEffect(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }

    const q = query.trim();
    if (!q) {
      abortRef.current?.abort();
      setSearching(false);
      setResults([]);
      setErrorNote(null);
      return;
    }
    if (q.length < 2) return;
    if (parseYouTubeUrl(q) || parseYouTubePlaylistId(q)) {
      setResults([]);
      return;
    }

    debounceRef.current = window.setTimeout(() => {
      void runSearch(q);
    }, 450);

    return () => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [query]);

  const runSearch = async (q: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setSearching(true);
    setErrorNote(null);
    try {
      const found = await searchYouTubeVideos(q, {
        signal: ctrl.signal,
        maxResults: 8,
      });
      if (ctrl.signal.aborted) return;
      setResults(found);
      if (found.length === 0) setErrorNote('Nessun risultato trovato.');
    } catch (err) {
      if (ctrl.signal.aborted) return;
      setErrorNote(err instanceof Error ? err.message : 'Errore ricerca YouTube.');
    } finally {
      if (!ctrl.signal.aborted) setSearching(false);
    }
  };

  const handleDirectInputSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;

    const playlistId = parseYouTubePlaylistId(q);
    const parsedVideo = parseYouTubeUrl(q);

    if (playlistId && (isExplicitPlaylistUrl(q) || !parsedVideo)) {
      setSearching(true);
      setErrorNote(null);
      try {
        const ids = (await fetchYouTubePlaylistVideoIds(playlistId)).slice(0, 40);
        const imported: Array<{
          title: string;
          artist: string;
          youtubeId: string;
          youtubeUrl: string;
          startTime: number;
        }> = [];
        for (let i = 0; i < ids.length; i += 5) {
          const slice = ids.slice(i, i + 5);
          await Promise.all(
            slice.map(async (vid) => {
              const meta = await fetchYouTubeMetadata(vid);
              imported.push({
                title: meta?.title || `Brano YouTube (${vid})`,
                artist: meta?.artist || 'YouTube',
                youtubeId: vid,
                youtubeUrl: `https://www.youtube.com/watch?v=${vid}`,
                startTime: 0,
              });
            })
          );
        }
        if (imported.length > 0) {
          onAction({ type: 'add_tracks', tracks: imported });
          setQuery('');
          flash(`Aggiunti ${imported.length} brani dalla playlist!`);
        }
      } catch (err) {
        setErrorNote(err instanceof Error ? err.message : 'Impossibile leggere la playlist.');
      } finally {
        setSearching(false);
      }
      return;
    }

    if (parsedVideo) {
      setSearching(true);
      setErrorNote(null);
      try {
        const meta = await fetchYouTubeMetadata(parsedVideo.videoId);
        onAction({
          type: 'add_tracks',
          tracks: [
            {
              title: meta?.title || `Brano YouTube (${parsedVideo.videoId})`,
              artist: meta?.artist || 'YouTube',
              youtubeId: parsedVideo.videoId,
              youtubeUrl: parsedVideo.canonicalUrl,
              startTime: parsedVideo.startTime,
            },
          ],
        });
        setQuery('');
        flash(`Brano "${meta?.title || parsedVideo.videoId}" aggiunto alla TV!`);
      } finally {
        setSearching(false);
      }
      return;
    }

    void runSearch(q);
  };

  const handleAddResult = (item: YouTubeSearchResult) => {
    onAction({
      type: 'add_tracks',
      tracks: [
        {
          title: item.title,
          artist: item.artist,
          youtubeId: item.videoId,
          youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
          startTime: 0,
          videoDurationSec: item.durationSec > 0 ? item.durationSec : undefined,
          playbackRate: newTrackRate !== 1 ? newTrackRate : undefined,
        },
      ],
    });
    flash(`Aggiunto "${item.title}" alla scaletta!`);
  };

  const handleGenerateSmart = async (params: { preset?: CategoryPreset; keywords?: string }) => {
    const busyKey = params.preset?.id ?? '__keywords__';
    const kw = (params.keywords ?? genKeywords).trim();
    if (!params.preset && !kw) return;

    setGeneratingPresetId(busyKey);
    setErrorNote(null);
    try {
      const existingIds = new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);
      const picked = await generateSmartYouTubeTracks({
        keywords: params.preset ? params.preset.defaultKeywords : kw,
        seedQueries: params.preset?.queries,
        count: presetCount,
        excludeVideoIds: existingIds,
        excludeTracks: tracks.map((t) => ({ title: t.title, artist: t.artist })),
      });
      if (picked.length === 0) {
        setErrorNote('Nessun nuovo brano trovato per questa ricerca.');
        return;
      }
      const prepared = await Promise.all(
        picked.map(async (item) => {
          const startTime = await computeAutoStartTime(
            {
              id: item.videoId,
              title: item.title,
              artist: item.artist,
              youtubeId: item.videoId,
              startTime: 0,
              videoDurationSec: item.durationSec,
            },
            'skip_intro'
          );
          return {
            title: item.title,
            artist: item.artist,
            youtubeId: item.videoId,
            youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
            startTime,
            videoDurationSec: item.durationSec > 0 ? item.durationSec : undefined,
            playbackRate: newTrackRate !== 1 ? newTrackRate : undefined,
          };
        })
      );
      onAction({ type: 'add_tracks', tracks: prepared });
      flash(`Aggiunti ${prepared.length} brani (${params.preset ? params.preset.name : kw})!`);
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Errore generazione brani.');
    } finally {
      setGeneratingPresetId(null);
    }
  };

  const existingYoutubeIds = useMemo(
    () => new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]),
    [tracks]
  );

  const filteredTracks = useMemo(() => {
    const q = trackFilter.trim().toLowerCase();
    if (!q) return tracks;
    return tracks.filter(
      (tr) =>
        tr.title.toLowerCase().includes(q) ||
        tr.artist.toLowerCase().includes(q) ||
        String(tr.index + 1) === q
    );
  }, [tracks, trackFilter]);

  const filteredDbSongs = useMemo(() => {
    const q = dbQuickSearch.trim().toLowerCase();
    if (!q) return dbSongs.slice(0, 12);
    return dbSongs
      .filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.artist.toLowerCase().includes(q) ||
          s.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 15);
  }, [dbSongs, dbQuickSearch]);

  const isUrlInput = Boolean(parseYouTubeUrl(query.trim()) || parseYouTubePlaylistId(query.trim()));

  return (
    <div className="space-y-3">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowAddPanel((v) => !v)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold cursor-pointer transition ${
            showAddPanel
              ? 'bg-fuchsia-600 text-white shadow'
              : 'bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white shadow'
          }`}
        >
          {showAddPanel ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showAddPanel ? 'Chiudi pannello' : 'Aggiungi brani'}
        </button>

        <div className="flex items-center gap-1.5">
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onAction({ type: 'apply_custom_mix' });
                flash('🎲 Mix Casuale applicato (Velocità 0.5x/1.5x, Clip 10s, Punti x2/x3)!');
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-violet-600/80 to-fuchsia-600/80 hover:brightness-110 px-2.5 py-2 text-xs font-extrabold text-white cursor-pointer"
              title="Applica Mix Personalizzato casuale sui brani"
            >
              <Dices className="w-3.5 h-3.5" /> Mix
            </button>
          )}
          {tracks.length > 1 && (
            <button
              type="button"
              onClick={() => {
                onAction({ type: 'shuffle_tracks' });
                flash('Ordine scaletta mescolato!');
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-2.5 py-2 text-xs font-bold cursor-pointer"
            >
              <Shuffle className="w-3.5 h-3.5" /> Mescola
            </button>
          )}
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Svuotare tutta la scaletta sulla TV?')) {
                  onAction({ type: 'clear_tracks' });
                  setEditingTrackId(null);
                  setShowAddPanel(true);
                  flash('Scaletta svuotata.');
                }
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 px-2.5 py-2 text-xs font-bold text-rose-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {statusNote && (
        <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-100">
          {statusNote}
        </div>
      )}

      {/* Add / Search / Presets / Community Panel */}
      {showAddPanel && (
        <div className="stage-card rounded-2xl p-3 space-y-3">
          {/* 3 Clean Mobile Sub-Tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/45 p-1 border border-white/10 text-[11px] font-extrabold">
            <button
              type="button"
              onClick={() => setAddModeTab('youtube')}
              className={`rounded-lg py-2 px-1.5 flex items-center justify-center gap-1 cursor-pointer transition ${
                addModeTab === 'youtube' ? 'bg-fuchsia-600 text-white shadow' : 'text-white/65 hover:text-white'
              }`}
            >
              <Youtube className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">YouTube</span>
            </button>
            <button
              type="button"
              onClick={() => setAddModeTab('presets')}
              className={`rounded-lg py-2 px-1.5 flex items-center justify-center gap-1 cursor-pointer transition ${
                addModeTab === 'presets' ? 'bg-amber-400 text-slate-950 shadow' : 'text-white/65 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">Preset</span>
            </button>
            <button
              type="button"
              onClick={() => setAddModeTab('community')}
              className={`rounded-lg py-2 px-1.5 flex items-center justify-center gap-1 cursor-pointer transition ${
                addModeTab === 'community' ? 'bg-cyan-400 text-slate-950 shadow' : 'text-white/65 hover:text-white'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">DB & Comm.</span>
            </button>
          </div>

          {/* Playback Rate Selector for newly added tracks */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-white/60 font-bold">Velocità nuovi brani:</span>
            <div className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[10px] font-extrabold">
              {SUPPORTED_PLAYBACK_RATES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setNewTrackRate(r)}
                  className={`px-2 py-1 rounded cursor-pointer transition ${
                    newTrackRate === r
                      ? r < 1
                        ? 'bg-violet-500 text-white'
                        : r > 1
                        ? 'bg-pink-500 text-white'
                        : 'bg-white/25 text-white'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>
          </div>

          {errorNote && (
            <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {errorNote}
            </div>
          )}

          {/* SUB-TAB 1: YOUTUBE SEARCH & URL IMPORT */}
          {addModeTab === 'youtube' && (
            <div className="space-y-2.5">
              <form onSubmit={handleDirectInputSubmit} className="flex gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Cerca canzone su YouTube o incolla link..."
                    className="w-full rounded-xl bg-black/45 border border-white/15 pl-9 pr-8 py-2.5 text-xs sm:text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-fuchsia-400"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/50 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={searching || !query.trim()}
                  className="rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-45 px-3.5 py-2.5 text-xs font-extrabold text-white cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  {searching ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isUrlInput ? (
                    <>
                      <Plus className="w-4 h-4" /> Importa
                    </>
                  ) : (
                    'Cerca'
                  )}
                </button>
              </form>

              {results.length > 0 && (
                <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                  {results.map((item) => {
                    const added = existingYoutubeIds.has(item.videoId);
                    const dur = formatVideoDuration(item.durationSec);
                    return (
                      <div
                        key={item.videoId}
                        className="rounded-xl border border-white/10 bg-black/35 p-2 flex items-center gap-2.5"
                      >
                        <div className="relative w-14 aspect-video rounded-md overflow-hidden bg-black shrink-0">
                          <img src={item.thumbnailUrl} alt={item.rawTitle} className="w-full h-full object-cover" />
                          {dur && (
                            <span className="absolute bottom-0.5 right-0.5 rounded bg-black/80 px-1 text-[9px] font-mono font-bold text-white">
                              {dur}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-white truncate">{item.title}</div>
                          <div className="text-[11px] text-amber-200/85 truncate">{item.artist}</div>
                        </div>
                        <button
                          type="button"
                          disabled={added}
                          onClick={() => handleAddResult(item)}
                          className={`shrink-0 rounded-lg px-2.5 py-2 text-[11px] font-extrabold inline-flex items-center gap-1 ${
                            added
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : 'bg-fuchsia-600 active:bg-fuchsia-500 text-white cursor-pointer'
                          }`}
                        >
                          {added ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                          {added ? 'OK' : 'Aggiungi'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SUB-TAB 2: PRESETS & KEYWORD AUTO-GENERATOR */}
          {addModeTab === 'presets' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-amber-200">Quanti brani generare:</span>
                <div className="flex items-center gap-1">
                  {[5, 10, 15, 20].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setPresetCount(n)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                        presetCount === n ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/70'
                      }`}
                    >
                      +{n}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleGenerateSmart({ keywords: genKeywords });
                }}
                className="flex gap-1.5"
              >
                <input
                  type="text"
                  value={genKeywords}
                  onChange={(e) => setGenKeywords(e.target.value)}
                  placeholder="Parole chiave (es. pop 2000, rock anni 80...)"
                  className="flex-1 rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  disabled={generatingPresetId !== null || !genKeywords.trim()}
                  className="rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 px-3 py-2 text-xs font-extrabold cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  {generatingPresetId === '__keywords__' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  +{presetCount}
                </button>
              </form>

              <div className="grid grid-cols-2 gap-1.5">
                {CATEGORY_PRESETS.map((preset) => {
                  const busy = generatingPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={generatingPresetId !== null}
                      onClick={() => void handleGenerateSmart({ preset })}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 disabled:opacity-50 px-2.5 py-2 text-[11px] font-bold text-white cursor-pointer transition text-left"
                    >
                      {busy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300 shrink-0" />
                      ) : (
                        <span className="shrink-0">{preset.emoji}</span>
                      )}
                      <span className="truncate">{preset.name.split('&')[0].trim()}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* SUB-TAB 3: INSTANT INTERNAL DATABASE & COMMUNITY PLAYLISTS */}
          {addModeTab === 'community' && (
            <div className="space-y-3">
              {/* Instant Community Playlists Strip */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-extrabold text-pink-200 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-pink-400" /> Carica Playlist Community (istantaneo)
                </div>
                <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                  {communityPlaylists.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        const fresh = pl.tracks
                          .filter((t) => !existingYoutubeIds.has(t.youtubeId))
                          .map((t) => ({
                            title: t.title,
                            artist: t.artist,
                            youtubeId: t.youtubeId,
                            youtubeUrl: `https://www.youtube.com/watch?v=${t.youtubeId}`,
                            startTime: t.startTime ?? 0,
                            durationSeconds: t.durationSeconds,
                            playbackRate: t.playbackRate ?? (newTrackRate !== 1 ? newTrackRate : undefined),
                            pointsMultiplier: t.pointsMultiplier,
                          }));
                        if (fresh.length === 0) {
                          flash('Tutti i brani di questa playlist sono già presenti!');
                          return;
                        }
                        onAction({ type: 'add_tracks', tracks: fresh });
                        flash(`Aggiunti ${fresh.length} brani da "${pl.name}"!`);
                      }}
                      className="shrink-0 w-44 rounded-xl border border-pink-400/35 bg-black/45 hover:bg-pink-500/15 p-2.5 text-left space-y-1 cursor-pointer transition"
                    >
                      <div className="flex items-center justify-between text-xs font-extrabold text-white">
                        <span className="truncate">
                          {pl.emoji} {pl.name}
                        </span>
                      </div>
                      <div className="text-[10px] text-white/55 flex items-center justify-between">
                        <span>{pl.author}</span>
                        <span className="text-pink-300 font-bold">+{pl.tracks.length} brani</span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Instant Internal DB Song Picker */}
              <div className="space-y-1.5 pt-2 border-t border-white/10">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={dbQuickSearch}
                    onChange={(e) => setDbQuickSearch(e.target.value)}
                    placeholder={`Filtra ${dbSongs.length} brani verificati del Database...`}
                    className="w-full rounded-xl bg-black/45 border border-white/15 pl-8 pr-7 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400"
                  />
                  {dbQuickSearch && (
                    <button
                      type="button"
                      onClick={() => setDbQuickSearch('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
                  {filteredDbSongs.map((s) => {
                    const added = existingYoutubeIds.has(s.youtubeId);
                    return (
                      <div
                        key={s.id}
                        className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{s.title}</div>
                          <div className="text-[10px] text-white/55 truncate">
                            {s.artist} {s.tags[0] ? `• #${s.tags[0]}` : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={added}
                          onClick={() => {
                            onAction({
                              type: 'add_tracks',
                              tracks: [
                                {
                                  title: s.title,
                                  artist: s.artist,
                                  youtubeId: s.youtubeId,
                                  youtubeUrl: `https://www.youtube.com/watch?v=${s.youtubeId}`,
                                  startTime: s.startTime ?? 15,
                                  playbackRate: newTrackRate !== 1 ? newTrackRate : undefined,
                                },
                              ],
                            });
                            flash(`Aggiunto "${s.title}" alla scaletta TV!`);
                          }}
                          className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-extrabold inline-flex items-center gap-1 ${
                            added
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                              : 'bg-cyan-500 text-slate-950 cursor-pointer'
                          }`}
                        >
                          {added ? <Check className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
                          {added ? 'OK' : 'Aggiungi'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Search / Filter Active TV Playlist */}
      {tracks.length >= 4 && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={trackFilter}
            onChange={(e) => setTrackFilter(e.target.value)}
            placeholder={`Filtra nei ${tracks.length} brani in scaletta (titolo, artista, #)...`}
            className="w-full rounded-xl bg-black/40 border border-white/12 pl-8 pr-8 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-amber-400"
          />
          {trackFilter && (
            <button
              type="button"
              onClick={() => setTrackFilter('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Playlist Items (Clean 2-Row Mobile-First Cards) */}
      {tracks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
          Scaletta vuota. Usa YouTube, Preset Auto o DB & Community qui sopra per aggiungere brani alla TV!
        </div>
      ) : filteredTracks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-5 text-center text-xs text-white/55">
          Nessun brano corrisponde a "{trackFilter}".
        </div>
      ) : (
        <div className="space-y-2">
          {filteredTracks.map((tr) => {
            const active = tr.index === currentTrackIndex;
            const isNextUp = tr.index === currentTrackIndex + 1;
            const isEditing = editingTrackId === tr.id;
            const isDragged = draggedIdx === tr.index;
            const isDropTarget = dropTargetIdx === tr.index && draggedIdx !== null && draggedIdx !== tr.index;

            return (
              <div
                key={tr.id}
                draggable={!isEditing && !trackFilter}
                onDragStart={(e) => {
                  const targetEl = e.target as HTMLElement | null;
                  if (isEditing || trackFilter || targetEl?.closest('[data-no-drag="true"]')) {
                    e.preventDefault();
                    return;
                  }
                  setDraggedIdx(tr.index);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(tr.index));
                }}
                onDragOver={(e) => {
                  if (draggedIdx === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dropTargetIdx !== tr.index) setDropTargetIdx(tr.index);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedIdx !== null && draggedIdx !== tr.index) {
                    onAction({ type: 'move_track', fromIndex: draggedIdx, toIndex: tr.index });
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
                    ? 'opacity-45 border-fuchsia-400 ring-2 ring-fuchsia-400/50'
                    : isDropTarget
                    ? 'border-cyan-400 bg-cyan-500/15 ring-2 ring-cyan-400/50'
                    : active
                    ? 'border-amber-400 bg-amber-500/15 shadow-lg shadow-amber-500/10'
                    : 'border-white/10 bg-white/[0.04]'
                }`}
              >
                {/* Row 1: Play Index + Full Readable Title/Artist */}
                <div className="flex items-center gap-2">
                  <span
                    className="hidden sm:inline-flex p-0.5 text-white/35 hover:text-white/80 cursor-grab active:cursor-grabbing shrink-0"
                    title="Trascina per riordinare"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectTrackAndGoLive(tr.index)}
                    className={`w-8 h-8 rounded-xl font-display text-xs font-black flex items-center justify-center shrink-0 cursor-pointer transition ${
                      active
                        ? 'bg-amber-400 text-slate-950 shadow'
                        : 'bg-white/10 hover:bg-fuchsia-600 text-white'
                    }`}
                    title="Carica questo brano sulla TV"
                  >
                    {active ? <Play className="w-3.5 h-3.5 fill-current" /> : tr.index + 1}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTrackAndGoLive(tr.index)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm truncate text-white">{tr.title}</span>
                      {active && (
                        <span className="shrink-0 rounded bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[9px] font-black uppercase">
                          In onda
                        </span>
                      )}
                      {isNextUp && (
                        <span className="shrink-0 rounded bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                          Prossimo
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-white/60 truncate">
                      {tr.artist} • YouTube • Inizio {tr.startTime}s
                      {tr.durationSeconds ? ` • Clip ${tr.durationSeconds}s` : ''}
                    </div>
                    {tr.embedStatus === 'error' && (
                      <div className="mt-1 inline-flex items-center gap-1 rounded bg-rose-500/20 border border-rose-400/40 px-1.5 py-0.5 text-[10px] font-bold text-rose-200">
                        <AlertTriangle className="w-3 h-3 text-amber-300" /> Video non incorporabile — sostituisci link
                      </div>
                    )}
                  </button>
                </div>

                {/* Row 2: Touch-Friendly Speed, Clip Duration, Multiplier, Queue-Next & Reorder Controls */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-white/8" data-no-drag="true">
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onAction({
                          type: 'update_track_meta',
                          trackId: tr.id,
                          playbackRate: nextPlaybackRate(tr.playbackRate),
                        })
                      }
                      className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold cursor-pointer transition ${
                        (tr.playbackRate ?? 1) < 1
                          ? 'border-violet-400/70 bg-violet-500/25 text-violet-100'
                          : (tr.playbackRate ?? 1) > 1
                          ? 'border-pink-400/70 bg-pink-500/25 text-pink-100'
                          : 'border-white/12 bg-white/5 text-white/70'
                      }`}
                      title="Velocità YouTube: 0.5x → 0.75x → 1x → 1.25x → 1.5x → 2x"
                    >
                      {(tr.playbackRate ?? 1) < 1 ? '🐢' : (tr.playbackRate ?? 1) > 1 ? '🚀' : '🎵'}{' '}
                      {tr.playbackRate ?? 1}x
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAction({
                          type: 'update_track_meta',
                          trackId: tr.id,
                          durationSeconds: nextClipDuration(tr.durationSeconds),
                        })
                      }
                      className={`rounded-lg border px-2 py-1 text-[10px] font-bold cursor-pointer transition ${
                        tr.durationSeconds
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-white/12 bg-white/5 text-white/60'
                      }`}
                      title="Durata clip: Intera → 10s → 15s → 30s"
                    >
                      ⏱️ {tr.durationSeconds ? `${tr.durationSeconds}s` : 'Intera'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onAction({
                          type: 'update_track_meta',
                          trackId: tr.id,
                          pointsMultiplier: nextMultiplier(tr.pointsMultiplier),
                        })
                      }
                      className={`rounded-lg border px-2 py-1 text-[10px] font-black cursor-pointer transition ${
                        tr.pointsMultiplier === 3
                          ? 'border-rose-400/75 bg-rose-500/30 text-rose-100'
                          : tr.pointsMultiplier === 2
                          ? 'border-amber-400/75 bg-amber-500/25 text-amber-200'
                          : 'border-white/12 bg-white/5 text-white/60'
                      }`}
                      title="Moltiplicatore punti: 1x → x2 → x3"
                    >
                      {tr.pointsMultiplier === 3 ? '🔥 x3' : tr.pointsMultiplier === 2 ? '⚡ x2' : '1x'}
                    </button>

                    {!active && !isNextUp && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetIdx = Math.min(
                            tracks.length - 1,
                            tr.index > currentTrackIndex ? currentTrackIndex + 1 : currentTrackIndex
                          );
                          if (targetIdx !== tr.index) {
                            onAction({ type: 'move_track', fromIndex: tr.index, toIndex: targetIdx });
                            flash(`"${tr.title}" impostato come prossimo brano!`);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 hover:bg-cyan-500/25 px-2 py-1 text-[10px] font-bold text-cyan-200 cursor-pointer transition"
                        title="Metti subito come prossimo brano in coda"
                      >
                        <ListEnd className="w-3 h-3" /> Prossimo
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) {
                          setEditingTrackId(null);
                        } else {
                          setEditingTrackId(tr.id);
                          setEditTitle(tr.title);
                          setEditArtist(tr.artist);
                        }
                      }}
                      className={`px-2 py-1.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                        isEditing ? 'bg-fuchsia-600 text-white' : 'bg-white/8 text-white/75 hover:bg-white/15'
                      }`}
                      title="Modifica titolo, artista e spettro"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span className="hidden xs:inline">Cue</span>
                    </button>
                    <button
                      type="button"
                      disabled={tr.index === 0}
                      onClick={() => onAction({ type: 'move_track', fromIndex: tr.index, toIndex: tr.index - 1 })}
                      className="p-1.5 rounded-lg bg-white/8 disabled:opacity-25 text-white/80 cursor-pointer"
                      title="Sposta su"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={tr.index === tracks.length - 1}
                      onClick={() => onAction({ type: 'move_track', fromIndex: tr.index, toIndex: tr.index + 1 })}
                      className="p-1.5 rounded-lg bg-white/8 disabled:opacity-25 text-white/80 cursor-pointer"
                      title="Sposta giù"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditing) setEditingTrackId(null);
                        onAction({ type: 'remove_track', trackId: tr.id });
                      }}
                      className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 cursor-pointer"
                      title="Rimuovi brano"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Edit Form + Quick Cue Nudge + Audio Spectrum Cue */}
                {isEditing && (
                  <div className="pt-2 border-t border-white/10 space-y-2.5" data-no-drag="true">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Titolo"
                        className="rounded-lg bg-black/45 border border-white/15 px-2.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-fuchsia-400"
                      />
                      <input
                        type="text"
                        value={editArtist}
                        onChange={(e) => setEditArtist(e.target.value)}
                        placeholder="Artista"
                        className="rounded-lg bg-black/45 border border-white/15 px-2.5 py-2 text-xs text-white/90 focus:outline-none focus:border-fuchsia-400"
                      />
                    </div>

                    {/* Quick Cue Adjustment Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl bg-black/35 border border-white/10 px-2.5 py-2">
                      <span className="text-[11px] font-bold text-amber-200">Inizio rapido ({tr.startTime}s):</span>
                      <div className="flex items-center gap-1">
                        {[-10, -5, 5, 10].map((delta) => (
                          <button
                            key={delta}
                            type="button"
                            onClick={() =>
                              onAction({
                                type: 'set_track_start_time',
                                trackId: tr.id,
                                startTime: Math.max(0, tr.startTime + delta),
                              })
                            }
                            className="rounded-lg bg-white/10 hover:bg-white/20 px-2 py-1 text-[10px] font-mono font-bold text-white cursor-pointer"
                          >
                            {delta > 0 ? `+${delta}s` : `${delta}s`}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {tr.index > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            onAction({ type: 'move_track', fromIndex: tr.index, toIndex: 0 });
                            flash('Brano spostato in cima alla scaletta!');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 px-2.5 py-1.5 text-[11px] font-bold text-cyan-200 cursor-pointer"
                        >
                          <ArrowUpToLine className="w-3 h-3" /> In cima
                        </button>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTrackId(null)}
                          className="rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white/75 cursor-pointer"
                        >
                          Chiudi
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onAction({
                              type: 'update_track_meta',
                              trackId: tr.id,
                              title: editTitle.trim() || tr.title,
                              artist: editArtist.trim() || tr.artist,
                            });
                            flash('Brano aggiornato sulla TV!');
                          }}
                          className="rounded-lg bg-emerald-500 text-slate-950 px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
                        >
                          Salva
                        </button>
                      </div>
                    </div>

                    <TrackWaveformCue
                      compact
                      track={tr}
                      onChangeStartTime={(sec) =>
                        onAction({ type: 'set_track_start_time', trackId: tr.id, startTime: sec })
                      }
                      onEmbedError={(_code, msg, blocked) => {
                        if (blocked) {
                          onAction({
                            type: 'update_track_meta',
                            trackId: tr.id,
                            embedStatus: 'error',
                            embedError: msg,
                          });
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

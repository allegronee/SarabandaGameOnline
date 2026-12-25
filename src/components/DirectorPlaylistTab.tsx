import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Check,
  Dices,
  Edit3,
  GripVertical,
  Loader2,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { DirectorSecretState, TrackPlayStyle } from '../types/game';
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
import { TrackWaveformCue } from './TrackWaveformCue';

interface DirectorPlaylistTabProps {
  tracks: DirectorSecretState['upcomingTracks'];
  currentTrackIndex: number;
  defaultInstrumental?: boolean;
  defaultReverse?: boolean;
  onAction: (action: DirectorAction) => void;
  onSelectTrackAndGoLive: (index: number) => void;
}

function nextPlayStyle(cur?: TrackPlayStyle): TrackPlayStyle {
  if (cur === 'instrumental') return 'reverse';
  if (cur === 'reverse') return 'normal';
  return 'instrumental';
}

function nextMultiplier(cur?: 1 | 2 | 3): 1 | 2 | 3 {
  if (cur === 2) return 3;
  if (cur === 3) return 1;
  return 2;
}

export function DirectorPlaylistTab({
  tracks,
  currentTrackIndex,
  defaultInstrumental = false,
  defaultReverse = false,
  onAction,
  onSelectTrackAndGoLive,
}: DirectorPlaylistTabProps) {
  const [showAddPanel, setShowAddPanel] = useState(() => tracks.length === 0);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<YouTubeSearchResult[]>([]);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);
  const [presetCount, setPresetCount] = useState(10);
  const [genKeywords, setGenKeywords] = useState('');
  const [styleFilter, setStyleFilter] = useState<TrackPlayStyle>(
    defaultReverse ? 'reverse' : defaultInstrumental ? 'instrumental' : 'normal'
  );
  const [generatingPresetId, setGeneratingPresetId] = useState<string | null>(null);

  useEffect(() => {
    setStyleFilter(defaultReverse ? 'reverse' : defaultInstrumental ? 'instrumental' : 'normal');
  }, [defaultInstrumental, defaultReverse]);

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
  }, [query, styleFilter]);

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
        instrumental: styleFilter === 'instrumental',
        reverse: styleFilter === 'reverse',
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

    // Import full YouTube playlist if explicit playlist URL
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

    // Import single YouTube URL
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
          durationSec: item.durationSec > 0 ? item.durationSec : undefined,
        },
      ],
    });
    flash(`Aggiunto "${item.title}" alla scaletta TV!`);
  };

  const handleGenerateSmart = async (params: { preset?: CategoryPreset; keywords?: string }) => {
    const busyKey = params.preset?.id ?? '__keywords__';
    const kw = (params.keywords ?? genKeywords).trim();
    if (!params.preset && !kw) return;

    setGeneratingPresetId(busyKey);
    setErrorNote(null);
    try {
      const existingIds = new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);
      const useReverse = Boolean(params.preset?.reverseOnly || styleFilter === 'reverse');
      const useInstrumental = Boolean(
        !useReverse && (params.preset?.instrumentalOnly || styleFilter === 'instrumental')
      );
      const picked = await generateSmartYouTubeTracks({
        keywords: params.preset ? params.preset.defaultKeywords : kw,
        seedQueries: params.preset?.queries,
        count: presetCount,
        instrumental: useInstrumental,
        reverse: useReverse,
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
              source: 'youtube',
              youtubeId: item.videoId,
              startTime: 0,
              durationSec: item.durationSec,
            },
            'skip_intro'
          );
          return {
            title: item.title,
            artist: item.artist,
            youtubeId: item.videoId,
            youtubeUrl: `https://www.youtube.com/watch?v=${item.videoId}`,
            startTime,
            durationSec: item.durationSec > 0 ? item.durationSec : undefined,
          };
        })
      );
      onAction({ type: 'add_tracks', tracks: prepared });
      flash(
        `Aggiunti ${prepared.length} brani unici${useReverse ? ' reverse' : useInstrumental ? ' strumentali' : ''} (${
          params.preset ? params.preset.name : kw
        })!`
      );
    } catch (err) {
      setErrorNote(err instanceof Error ? err.message : 'Errore generazione brani.');
    } finally {
      setGeneratingPresetId(null);
    }
  };

  const existingYoutubeIds = new Set(tracks.map((t) => t.youtubeId).filter(Boolean) as string[]);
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
          {showAddPanel ? 'Chiudi ricerca' : 'Aggiungi brani'}
        </button>

        <div className="flex items-center gap-1.5">
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={() => {
                onAction({ type: 'apply_custom_mix' });
                flash('🎲 Mix Casuale applicato (Normale, x2, Strumentale, Reverse)!');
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
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/15 px-3 py-2 text-xs font-bold cursor-pointer"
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
              className="inline-flex items-center gap-1 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/35 px-3 py-2 text-xs font-bold text-rose-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Svuota
            </button>
          )}
        </div>
      </div>

      {statusNote && (
        <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-100">
          {statusNote}
        </div>
      )}

      {/* Add / Search / Presets Panel */}
      {showAddPanel && (
        <div className="stage-card rounded-2xl p-3.5 space-y-3">
          <form onSubmit={handleDirectInputSubmit} className="flex gap-2">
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

          {errorNote && (
            <div className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              {errorNote}
            </div>
          )}

          {/* Live YouTube Results */}
          {results.length > 0 && (
            <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
              {results.map((item) => {
                const added = existingYoutubeIds.has(item.videoId);
                const dur = formatVideoDuration(item.durationSec);
                return (
                  <div
                    key={item.videoId}
                    className="rounded-xl border border-white/10 bg-black/35 p-2 flex items-center gap-2.5"
                  >
                    <div className="relative w-16 aspect-video rounded-md overflow-hidden bg-black shrink-0">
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
                      {item.description && (
                        <div className="text-[10px] text-white/40 truncate">{item.description}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => handleAddResult(item)}
                      className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold inline-flex items-center gap-1 ${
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

          {/* Quick Category Presets & Smart Keyword Auto-Generator */}
          <div className="pt-2 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-amber-200 inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Generatore Auto & Preset
              </span>
              <div className="flex items-center gap-1">
                <div className="inline-flex rounded-lg border border-white/15 bg-black/40 p-0.5 text-[10px] font-extrabold">
                  {(
                    [
                      { id: 'normal', label: '🎵', title: 'Brani normali', active: 'bg-white/20 text-white' },
                      { id: 'instrumental', label: '🎹', title: 'Strumentali', active: 'bg-pink-500 text-white' },
                      { id: 'reverse', label: '⏪', title: 'Reverse', active: 'bg-violet-500 text-white' },
                    ] as const
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStyleFilter(s.id)}
                      title={s.title}
                      className={`px-1.5 py-0.5 rounded cursor-pointer transition ${
                        styleFilter === s.id ? s.active : 'text-white/55 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                {[5, 10, 15].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPresetCount(n)}
                    className={`px-2 py-0.5 rounded text-[10px] font-extrabold cursor-pointer ${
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
                placeholder={
                  styleFilter === 'reverse'
                    ? 'Genera brani reverse (es. rock anni 80, pop...)'
                    : styleFilter === 'instrumental'
                    ? 'Genera basi strumentali (es. rock anni 80, sanremo...)'
                    : 'Parole chiave o descrizione (es. pop 2000, vasco...)'
                }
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

            <div className="flex flex-wrap gap-1.5">
              {CATEGORY_PRESETS.map((preset) => {
                const busy = generatingPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={generatingPresetId !== null}
                    onClick={() => void handleGenerateSmart({ preset })}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer transition"
                  >
                    {busy ? <Loader2 className="w-3 h-3 animate-spin text-amber-300" /> : <span>{preset.emoji}</span>}
                    <span>{preset.name.split('&')[0].trim()}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Playlist Items */}
      {tracks.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
          Scaletta vuota. Cerca una canzone o scegli un Preset Rapido qui sopra per aggiungerla subito alla TV!
        </div>
      ) : (
        <div className="space-y-2">
          {tracks.map((tr) => {
            const active = tr.index === currentTrackIndex;
            const isEditing = editingTrackId === tr.id;
            const isDragged = draggedIdx === tr.index;
            const isDropTarget = dropTargetIdx === tr.index && draggedIdx !== null && draggedIdx !== tr.index;

            return (
              <div
                key={tr.id}
                draggable={!isEditing}
                onDragStart={(e) => {
                  const targetEl = e.target as HTMLElement | null;
                  if (isEditing || targetEl?.closest('[data-no-drag="true"]')) {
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
                className={`rounded-xl border p-2.5 transition space-y-2 ${
                  isDragged
                    ? 'opacity-45 border-fuchsia-400 ring-2 ring-fuchsia-400/50'
                    : isDropTarget
                    ? 'border-cyan-400 bg-cyan-500/15 ring-2 ring-cyan-400/50'
                    : active
                    ? 'border-amber-400 bg-amber-500/15'
                    : 'border-white/10 bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <span
                    className="p-0.5 text-white/35 hover:text-white/80 cursor-grab active:cursor-grabbing shrink-0"
                    title="Trascina per riordinare"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectTrackAndGoLive(tr.index)}
                    className={`w-7 h-7 rounded-lg font-display text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer ${
                      active ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white/75'
                    }`}
                    title="Carica questo brano sulla TV"
                  >
                    {tr.index + 1}
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectTrackAndGoLive(tr.index)}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <div className="font-bold text-sm truncate text-white">{tr.title}</div>
                    <div className="text-[11px] text-white/60 truncate">
                      {tr.artist} • {tr.source === 'youtube' ? 'YT' : 'MP3'} • Inizio {tr.startTime}s
                    </div>
                  </button>

                  {/* Per-Track Style & Multiplier Pills */}
                  <div className="flex items-center gap-1 shrink-0" data-no-drag="true">
                    <button
                      type="button"
                      onClick={() =>
                        onAction({
                          type: 'update_track_meta',
                          trackId: tr.id,
                          playStyle: nextPlayStyle(tr.playStyle),
                        })
                      }
                      className={`rounded-lg border px-1.5 py-1 text-[10px] font-extrabold cursor-pointer transition ${
                        tr.playStyle === 'reverse'
                          ? 'border-violet-400/70 bg-violet-500/25 text-violet-100'
                          : tr.playStyle === 'instrumental'
                          ? 'border-pink-400/70 bg-pink-500/25 text-pink-100'
                          : 'border-white/12 bg-white/5 text-white/60'
                      }`}
                      title="Stile brano: Normale → Strumentale → Reverse"
                    >
                      {tr.playStyle === 'reverse' ? '⏪' : tr.playStyle === 'instrumental' ? '🎹' : '🎵'}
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
                      className={`rounded-lg border px-1.5 py-1 text-[10px] font-black cursor-pointer transition ${
                        tr.pointsMultiplier === 3
                          ? 'border-rose-400/75 bg-rose-500/30 text-rose-100'
                          : tr.pointsMultiplier === 2
                          ? 'border-amber-400/75 bg-amber-500/25 text-amber-200'
                          : 'border-white/12 bg-white/5 text-white/55'
                      }`}
                      title="Moltiplicatore punti: 1x → x2 → x3"
                    >
                      {tr.pointsMultiplier === 3 ? 'x3' : tr.pointsMultiplier === 2 ? 'x2' : '1x'}
                    </button>
                  </div>

                  {/* Row Actions: Edit, Up, Down, Delete */}
                  <div className="flex items-center gap-1 shrink-0">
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
                      className={`p-1.5 rounded-lg cursor-pointer transition ${
                        isEditing ? 'bg-fuchsia-600 text-white' : 'bg-white/8 text-white/70 hover:bg-white/15'
                      }`}
                      title="Modifica titolo, artista e spettro"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={tr.index === 0}
                      onClick={() => onAction({ type: 'move_track', fromIndex: tr.index, toIndex: tr.index - 1 })}
                      className="p-1.5 rounded-lg bg-white/8 disabled:opacity-25 text-white/75 cursor-pointer"
                      title="Sposta su"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={tr.index === tracks.length - 1}
                      onClick={() => onAction({ type: 'move_track', fromIndex: tr.index, toIndex: tr.index + 1 })}
                      className="p-1.5 rounded-lg bg-white/8 disabled:opacity-25 text-white/75 cursor-pointer"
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

                {/* Inline Edit Form + Audio Spectrum Cue */}
                {isEditing && (
                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Titolo"
                        className="rounded-lg bg-black/45 border border-white/15 px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-fuchsia-400"
                      />
                      <input
                        type="text"
                        value={editArtist}
                        onChange={(e) => setEditArtist(e.target.value)}
                        placeholder="Artista"
                        className="rounded-lg bg-black/45 border border-white/15 px-2.5 py-1.5 text-xs text-white/90 focus:outline-none focus:border-fuchsia-400"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {tr.index > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            onAction({ type: 'move_track', fromIndex: tr.index, toIndex: 0 });
                            flash('Brano spostato in cima alla scaletta!');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 px-2.5 py-1 text-[11px] font-bold text-cyan-200 cursor-pointer"
                        >
                          <ArrowUpToLine className="w-3 h-3" /> Sposta in cima
                        </button>
                      ) : (
                        <span />
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingTrackId(null)}
                          className="rounded-lg bg-white/10 px-3 py-1 text-[11px] font-bold text-white/75 cursor-pointer"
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
                          className="rounded-lg bg-emerald-500 text-slate-950 px-3 py-1 text-[11px] font-extrabold cursor-pointer"
                        >
                          Salva titolo/artista
                        </button>
                      </div>
                    </div>

                    <TrackWaveformCue
                      compact
                      track={tr}
                      onChangeStartTime={(sec) =>
                        onAction({ type: 'set_track_start_time', trackId: tr.id, startTime: sec })
                      }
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

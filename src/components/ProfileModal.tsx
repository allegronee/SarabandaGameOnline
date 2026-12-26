import { useRef, useState } from 'react';
import {
  Award,
  Camera,
  Check,
  Clock,
  Crown,
  Download,
  Edit3,
  Flame,
  History,
  KeyRound,
  ListMusic,
  LogOut,
  Mail,
  Play,
  ShieldCheck,
  Timer,
  Trash2,
  Trophy,
  X,
  Zap,
} from 'lucide-react';
import type { Track } from '../types/game';
import { PLAYER_AVATARS } from '../utils/room';
import { processAvatarPhoto } from '../utils/avatarImage';
import { PlayerAvatar } from './PlayerAvatar';
import {
  changeActiveAccountPassword,
  computeLevelInfo,
  computeUserBadges,
  deletePlaylistFromActiveAccount,
  exportActiveAccountBackup,
  logoutAccount,
  updateActiveAccountProfile,
  type UserProfile,
} from '../utils/accounts';

interface ProfileModalProps {
  profile: UserProfile;
  onClose: () => void;
  onProfileChange: (next: UserProfile | null) => void;
  onLoadPlaylist?: (tracks: Track[], name: string) => void;
}

export function ProfileModal({ profile, onClose, onProfileChange, onLoadPlaylist }: ProfileModalProps) {
  const [tab, setTab] = useState<'stats' | 'history' | 'playlists'>('stats');
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(profile.displayName);
  const [editEmail, setEditEmail] = useState(profile.email);
  const [editAvatar, setEditAvatar] = useState(profile.avatar);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSavedMsg, setEditSavedMsg] = useState<string | null>(null);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const levelInfo = computeLevelInfo(profile.stats.xp);
  const badges = computeUserBadges(profile);
  const totalAttempts = profile.stats.correctAnswers + profile.stats.wrongAnswers;
  const accuracyPct = totalAttempts > 0 ? Math.round((profile.stats.correctAnswers / totalAttempts) * 100) : 0;

  const handleSaveProfileEdit = () => {
    setEditError(null);
    setEditSavedMsg(null);
    try {
      const updated = updateActiveAccountProfile({
        displayName: editName,
        email: editEmail,
        avatar: editAvatar,
      });
      if (updated) onProfileChange(updated);
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Errore nel salvataggio del profilo.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    setEditSavedMsg(null);
    setPwBusy(true);
    try {
      await changeActiveAccountPassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      setEditSavedMsg('Password aggiornata con successo!');
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Impossibile cambiare la password.');
    } finally {
      setPwBusy(false);
    }
  };

  const handleExportBackup = () => {
    const json = exportActiveAccountBackup();
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `songuess-profilo-${profile.username}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogout = () => {
    logoutAccount();
    onProfileChange(null);
    onClose();
  };

  const handleDeletePlaylist = (id: string) => {
    deletePlaylistFromActiveAccount(id);
    onProfileChange({
      ...profile,
      savedPlaylists: profile.savedPlaylists.filter((p) => p.id !== id),
    });
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="stage-card animate-modal-panel rounded-3xl p-5 sm:p-6 max-w-xl w-full space-y-5 relative max-h-[90dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
          title="Chiudi"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Profile Header & XP Progress */}
        <div className="space-y-3 pr-8">
          <div className="flex items-center gap-3.5">
            <PlayerAvatar
              avatar={profile.avatar}
              name={profile.displayName}
              className="w-14 h-14 text-3xl border-2 border-fuchsia-400/60 bg-gradient-to-br from-fuchsia-500/30 to-amber-500/30"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="font-display text-2xl font-extrabold text-white truncate">{profile.displayName}</h2>
                <button
                  type="button"
                  onClick={() => setEditing((v) => !v)}
                  className="p-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-white/65 hover:text-white cursor-pointer"
                  title="Modifica nome o avatar"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-white/65">
                <span>@{profile.username}</span>
                {profile.role === 'admin' && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-fuchsia-500/25 border border-fuchsia-400/50 px-2 py-0.5 text-[10px] font-black uppercase text-fuchsia-200">
                    <ShieldCheck className="w-3 h-3" /> Admin
                  </span>
                )}
                <span>•</span>
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[11px] font-extrabold text-amber-200">
                  <Crown className="w-3 h-3" /> Lv. {levelInfo.level} — {levelInfo.title}
                </span>
              </div>
              <div className="text-[11px] text-white/50 inline-flex items-center gap-1 mt-0.5 truncate max-w-full">
                <Mail className="w-3 h-3 shrink-0" /> {profile.email}
              </div>
            </div>
          </div>

          {/* Inline Edit Panel */}
          {editing && (
            <div className="rounded-2xl border border-white/15 bg-black/40 p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value.slice(0, 18))}
                  placeholder="Nome visualizzato"
                  className="rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-sm font-bold text-white focus:outline-none focus:border-fuchsia-400"
                />
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value.trim().slice(0, 120))}
                  placeholder="Email univoca"
                  className="rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-cyan-400"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      try {
                        const dataUrl = await processAvatarPhoto(f);
                        setEditAvatar(dataUrl);
                      } catch {
                        // ignore invalid image
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-fuchsia-600/30 hover:bg-fuchsia-600/45 border border-fuchsia-400/45 px-2.5 py-1 text-[11px] font-bold text-fuchsia-100 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" /> Carica Foto
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleSaveProfileEdit}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs px-3.5 py-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" /> Salva Profilo
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setEditAvatar(av)}
                    className={`h-8 rounded-lg text-base flex items-center justify-center border cursor-pointer ${
                      editAvatar === av
                        ? 'border-fuchsia-400 bg-fuchsia-500/25'
                        : 'border-white/10 bg-white/5 hover:bg-white/15'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>

              {/* Password Change Sub-form */}
              <form onSubmit={handleChangePassword} className="pt-2 border-t border-white/10 space-y-2">
                <div className="text-[11px] font-bold text-white/70 flex items-center gap-1">
                  <KeyRound className="w-3.5 h-3.5 text-amber-300" /> Cambia Password
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <input
                    type="password"
                    value={currentPw}
                    onChange={(e) => setCurrentPw(e.target.value)}
                    placeholder="Password attuale"
                    required
                    className="rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <input
                    type="password"
                    value={newPw}
                    onChange={(e) => setNewPw(e.target.value)}
                    placeholder="Nuova password (min. 6)"
                    minLength={6}
                    required
                    className="rounded-lg bg-black/50 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
                <button
                  type="submit"
                  disabled={pwBusy || !currentPw || newPw.length < 6}
                  className="rounded-lg bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-slate-950 font-extrabold text-[11px] px-3 py-1.5 cursor-pointer"
                >
                  Aggiorna Password
                </button>
              </form>

              {editError && (
                <div className="rounded-lg bg-rose-500/20 border border-rose-400/40 px-2.5 py-1.5 text-[11px] font-bold text-rose-200">
                  {editError}
                </div>
              )}
              {editSavedMsg && (
                <div className="rounded-lg bg-emerald-500/20 border border-emerald-400/40 px-2.5 py-1.5 text-[11px] font-bold text-emerald-200">
                  {editSavedMsg}
                </div>
              )}
            </div>
          )}

          {/* XP Bar */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px] text-white/65">
              <span className="font-bold text-cyan-200">{levelInfo.currentXp.toLocaleString('it-IT')} XP</span>
              <span>Prossimo livello: {levelInfo.nextLevelXp.toLocaleString('it-IT')} XP</span>
            </div>
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-amber-400 transition-all duration-500"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-white/5 border border-white/10 p-1">
          {[
            { id: 'stats', label: 'Progressi', icon: Award },
            { id: 'history', label: `Partite (${profile.history.length})`, icon: History },
            { id: 'playlists', label: `Scalette (${profile.savedPlaylists.length})`, icon: ListMusic },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as typeof tab)}
              className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                tab === id ? 'bg-fuchsia-600 text-white shadow' : 'text-white/65 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* Scrollable Tab Body */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {tab === 'stats' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-200/80 flex items-center gap-1">
                    <Trophy className="w-3 h-3" /> Punti Carriera
                  </div>
                  <div className="font-display text-2xl font-extrabold text-amber-300 tabular-nums mt-0.5">
                    {profile.stats.totalScore.toLocaleString('it-IT')}
                  </div>
                  <div className="text-[11px] text-white/55">Record: {profile.stats.bestScore} pt</div>
                </div>

                <div className="rounded-2xl border border-cyan-400/30 bg-cyan-500/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-200/80 flex items-center gap-1">
                    <Timer className="w-3 h-3" /> Record Reazione
                  </div>
                  <div className="font-display text-2xl font-extrabold text-cyan-200 tabular-nums mt-0.5">
                    {profile.stats.fastestReactionMs !== null
                      ? `${profile.stats.fastestReactionMs.toLocaleString('it-IT')} ms`
                      : '—'}
                  </div>
                  <div className="text-[11px] text-white/55">
                    {profile.stats.fastestReactionMs !== null
                      ? `${(profile.stats.fastestReactionMs / 1000).toFixed(2).replace('.', ',')} s`
                      : 'Ancora nessun buzz'}
                  </div>
                </div>

                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-200/80 flex items-center gap-1">
                    <Zap className="w-3 h-3" /> Indovinate
                  </div>
                  <div className="font-display text-2xl font-extrabold text-emerald-300 tabular-nums mt-0.5">
                    {profile.stats.correctAnswers}
                  </div>
                  <div className="text-[11px] text-white/55">Precisione: {accuracyPct}%</div>
                </div>

                <div className="rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-fuchsia-200/80 flex items-center gap-1">
                    <Flame className="w-3 h-3" /> Serie Migliore
                  </div>
                  <div className="font-display text-2xl font-extrabold text-fuchsia-200 tabular-nums mt-0.5">
                    {profile.stats.bestStreak}
                  </div>
                  <div className="text-[11px] text-white/55">Attuale: {profile.stats.currentStreak}</div>
                </div>

                <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-rose-200/80 flex items-center gap-1">
                    <Crown className="w-3 h-3" /> Finali 7x30
                  </div>
                  <div className="font-display text-2xl font-extrabold text-rose-200 tabular-nums mt-0.5">
                    {profile.stats.won7x30} / {profile.stats.played7x30}
                  </div>
                  <div className="text-[11px] text-white/55">Vittorie 7x30</div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-white/5 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-white/65 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Partite Giocate
                  </div>
                  <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-0.5">
                    {profile.stats.gamesPlayed}
                  </div>
                  <div className="text-[11px] text-white/55">Sessioni salvate</div>
                </div>
              </div>

              {/* Badges */}
              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-white/70">
                  Badge Sbloccati ({badges.filter((b) => b.unlocked).length}/{badges.length})
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {badges.map((b) => (
                    <div
                      key={b.id}
                      className={`rounded-xl border p-2.5 flex items-start gap-2.5 transition ${
                        b.unlocked
                          ? 'border-amber-400/45 bg-amber-500/10'
                          : 'border-white/10 bg-white/[0.02] opacity-45 grayscale'
                      }`}
                    >
                      <span className="text-xl shrink-0">{b.icon}</span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">{b.label}</div>
                        <div className="text-[10px] text-white/60 leading-snug">{b.description}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'history' && (
            <div className="space-y-2">
              {profile.history.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
                  Nessuna partita registrata ancora. Entra in una stanza e inizia a giocare per salvare i tuoi progressi!
                </div>
              ) : (
                profile.history.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-display text-xs font-bold tracking-widest text-cyan-200">
                          STANZA {m.roomCode}
                        </span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white/75">
                          {m.role === 'host' ? 'Host TV' : 'Buzzer'}
                        </span>
                        {m.won7x30 && (
                          <span className="rounded bg-amber-500/25 border border-amber-400/50 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                            7x30 ✓
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-white/55 mt-0.5">
                        {new Date(m.date).toLocaleString('it-IT', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {m.role === 'player' && (
                          <>
                            {' '}
                            • {m.correctCount} esatte / {m.wrongCount} errori
                            {m.bestReactionMs !== null && ` • ⚡ ${m.bestReactionMs} ms`}
                          </>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-display text-lg font-extrabold text-amber-300 tabular-nums">
                        {m.score} pt
                      </div>
                      {m.rank && m.totalPlayers && (
                        <div className="text-[10px] text-white/50">
                          #{m.rank} su {m.totalPlayers}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'playlists' && (
            <div className="space-y-2">
              {profile.savedPlaylists.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
                  Nessuna scaletta salvata nel profilo. Apri lo Studio TV e usa il pulsante{' '}
                  <strong className="text-white">Salva nel Profilo</strong> nell’editor scaletta!
                </div>
              ) : (
                profile.savedPlaylists.map((pl) => (
                  <div
                    key={pl.id}
                    className="rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-white truncate">{pl.name}</div>
                      <div className="text-[11px] text-white/55">
                        {pl.tracks.length} brani YouTube •{' '}
                        {new Date(pl.updatedAt).toLocaleDateString('it-IT')}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onLoadPlaylist && (
                        <button
                          type="button"
                          onClick={() => {
                            onLoadPlaylist(pl.tracks, pl.name);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 px-3 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                        >
                          <Play className="w-3 h-3 fill-current" /> Carica
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeletePlaylist(pl.id)}
                        className="p-1.5 rounded-lg bg-white/8 hover:bg-rose-500/30 text-white/60 hover:text-rose-200 cursor-pointer"
                        title="Elimina scaletta"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/35 px-3.5 py-2 text-xs font-bold text-cyan-200 cursor-pointer transition"
          >
            <Download className="w-3.5 h-3.5" /> Esporta Backup (.json)
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 px-3.5 py-2 text-xs font-bold text-rose-200 cursor-pointer transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Esci
          </button>
        </div>
      </div>
    </div>
  );
}


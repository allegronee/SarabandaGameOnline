import { useEffect, useState } from 'react';
import { Crown, Flame, LogIn, Mic, Music2, RotateCcw, Shield, Smartphone, Tv, X, Youtube, Zap } from 'lucide-react';
import {
  clearDirectorSession,
  clearHostSession,
  clearPlayerSession,
  getResumableSessions,
  type AnySavedSession,
} from '../utils/session';
import {
  computeLevelInfo,
  getActiveAccount,
  subscribeAccountChanges,
  type UserProfile,
} from '../utils/accounts';
import { AuthModal } from '../components/AuthModal';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { ProfileModal } from '../components/ProfileModal';

interface HomeViewProps {
  onSelectMode: (mode: 'host' | 'play' | 'director') => void;
  onResumeSession: (session: AnySavedSession) => void;
  onOpenAdmin: () => void;
}

function formatTimeAgo(ts: number): string {
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'pochi secondi fa';
  if (diffMin === 1) return '1 minuto fa';
  if (diffMin < 60) return `${diffMin} minuti fa`;
  const hours = Math.floor(diffMin / 60);
  return hours === 1 ? '1 ora fa' : `${hours} ore fa`;
}

export function HomeView({ onSelectMode, onResumeSession, onOpenAdmin }: HomeViewProps) {
  const [resumable, setResumable] = useState<AnySavedSession[]>(() => getResumableSessions());
  const [account, setAccount] = useState<UserProfile | null>(() => getActiveAccount());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  useEffect(() => {
    return subscribeAccountChanges(() => setAccount(getActiveAccount()));
  }, []);

  const levelInfo = account ? computeLevelInfo(account.stats.xp) : null;

  const handleDismissSession = (session: AnySavedSession) => {
    if (session.role === 'host') clearHostSession();
    else if (session.role === 'player') clearPlayerSession();
    else clearDirectorSession();
    setResumable(getResumableSessions());
  };

  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 sm:px-6 lg:px-10 py-6 sm:py-10">
      <div className="max-w-6xl 2xl:max-w-7xl w-full space-y-6 sm:space-y-8">
        {/* Top Account Bar */}
        <div className="flex items-center justify-end">
          {account && levelInfo ? (
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-2.5 rounded-2xl border border-fuchsia-400/40 bg-white/[0.06] hover:bg-white/12 px-3.5 py-2 text-left transition cursor-pointer shadow-lg"
            >
              <PlayerAvatar
                avatar={account.avatar}
                name={account.displayName}
                className="w-9 h-9 text-xl border border-fuchsia-400/50 bg-fuchsia-500/20"
              />
              <div className="leading-tight">
                <div className="text-sm font-extrabold text-white flex items-center gap-1.5">
                  {account.displayName}
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/25 border border-amber-400/40 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                    <Crown className="w-2.5 h-2.5" /> Lv.{levelInfo.level}
                  </span>
                </div>
                <div className="text-[11px] text-white/60">
                  {account.stats.totalScore.toLocaleString('it-IT')} pt • {account.stats.xp} XP • Profilo
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowAuthModal(true)}
              className="inline-flex items-center gap-2 rounded-2xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-4 py-2 text-xs sm:text-sm font-extrabold text-cyan-100 transition cursor-pointer shadow-lg"
            >
              <LogIn className="w-4 h-4 text-cyan-300" /> Accedi / Registrati
            </button>
          )}
        </div>

        {/* TV Show Logo Hero */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.22em] text-fuchsia-200">
            <Music2 className="w-4 h-4 text-amber-300" /> Il Quiz Musicale da Salotto
          </div>

          <h1 className="font-display text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent drop-shadow-[0_6px_30px_rgba(236,72,153,0.35)]">
            SARABANDA
          </h1>
          <p className="text-sm sm:text-base lg:text-lg text-white/75 max-w-2xl mx-auto">
            Trasforma il PC o la TV nel palco di Enrico Papi e usa gli smartphone come{' '}
            <strong className="text-white">buzzer in tempo reale</strong> — con i tuoi MP3 locali e link YouTube!
          </p>
        </div>

        {/* Resumable Active Sessions Banner */}
        {resumable.length > 0 && (
          <div className="space-y-2.5">
            {resumable.map((session) => {
              const isHost = session.role === 'host';
              const isPlayer = session.role === 'player';
              const accentClass = isHost
                ? 'border-fuchsia-400/60 bg-gradient-to-r from-fuchsia-950/80 via-indigo-950/75 to-amber-950/50'
                : isPlayer
                ? 'border-cyan-400/60 bg-gradient-to-r from-cyan-950/80 via-indigo-950/75 to-fuchsia-950/50'
                : 'border-amber-400/60 bg-gradient-to-r from-amber-950/80 via-indigo-950/75 to-rose-950/50';

              return (
                <div
                  key={`${session.role}-${session.roomCode}`}
                  className={`rounded-2xl border-2 p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl ${accentClass}`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-xl overflow-hidden">
                      {isPlayer ? (
                        <PlayerAvatar avatar={session.avatar} name={session.name} className="w-11 h-11 text-xl rounded-xl" />
                      ) : isHost ? (
                        <Tv className="w-5 h-5 text-fuchsia-300" />
                      ) : (
                        <Mic className="w-5 h-5 text-amber-300" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest rounded-md bg-white/15 px-2 py-0.5 text-white/90">
                          Partita interrotta
                        </span>
                        <span className="font-display text-sm font-extrabold tracking-widest text-cyan-200">
                          STANZA {session.roomCode}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {isPlayer && (
                          <>
                            Buzzer: {session.name}
                            {typeof session.lastScore === 'number' && (
                              <span className="text-amber-300 ml-1.5">({session.lastScore} pt)</span>
                            )}
                          </>
                        )}
                        {isHost && (
                          <>
                            Schermo TV / Host • {session.players.length}{' '}
                            {session.players.length === 1 ? 'giocatore' : 'giocatori'}
                          </>
                        )}
                        {session.role === 'director' && <>Regia Conduttore (PIN salvato)</>}
                      </div>
                      <div className="text-[11px] text-white/55">Aggiornata {formatTimeAgo(session.updatedAt)}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResumeSession(session)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-slate-950 font-extrabold text-sm px-4 py-2.5 shadow-lg cursor-pointer transition"
                    >
                      <RotateCcw className="w-4 h-4" />
                      {isHost ? 'Riapri Stanza' : 'Riconnetti'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissSession(session)}
                      className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white cursor-pointer transition"
                      title="Scarta sessione salvata"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 3 Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 lg:gap-5">
          <button
            type="button"
            onClick={() => onSelectMode('host')}
            className="group stage-card rounded-3xl p-6 text-left flex flex-col justify-between gap-5 hover:border-fuchsia-400/70 hover:-translate-y-1 transition-all cursor-pointer"
          >
            <div className="space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-amber-500 flex items-center justify-center shadow-lg shadow-fuchsia-500/30 group-hover:scale-105 transition">
                <Tv className="w-7 h-7 text-white" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Crea Stanza (TV / PC)</h2>
                <p className="text-xs sm:text-sm text-white/65 mt-1.5 leading-relaxed">
                  Schermo principale con audio, QR Code per i giocatori, scaletta YouTube + MP3, classifica e finale{' '}
                  <strong>7x30</strong>.
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-sm font-extrabold text-amber-300">
              Apri lo Studio →
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('play')}
            className="group stage-card rounded-3xl p-6 text-left flex flex-col justify-between gap-5 hover:border-cyan-400/70 hover:-translate-y-1 transition-all cursor-pointer"
          >
            <div className="space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 group-hover:scale-105 transition">
                <Smartphone className="w-7 h-7 text-white" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Entra come Buzzer</h2>
                <p className="text-xs sm:text-sm text-white/65 mt-1.5 leading-relaxed">
                  Inserisci il codice stanza dal telefono per prenotarti al volo o rispondere al quiz a scelta multipla.
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-sm font-extrabold text-cyan-300">
              Collega Buzzer →
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('director')}
            className="group stage-card rounded-3xl p-6 text-left flex flex-col justify-between gap-5 hover:border-amber-400/70 hover:-translate-y-1 transition-all cursor-pointer"
          >
            <div className="space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-600 flex items-center justify-center shadow-lg shadow-amber-500/30 group-hover:scale-105 transition">
                <Mic className="w-7 h-7 text-white" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-white">Regia Conduttore</h2>
                <p className="text-xs sm:text-sm text-white/65 mt-1.5 leading-relaxed">
                  Collega un secondo smartphone col PIN riservato: vedi i titoli in segreto e comanda la partita!
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 text-sm font-extrabold text-amber-300">
              Apri Regia Mobile →
            </div>
          </button>
        </div>

        {/* Feature Highlights Footer */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-white/55 pt-2">
          <span className="inline-flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-cyan-400" /> Buzzer P2P in tempo reale
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Youtube className="w-3.5 h-3.5 text-rose-400" /> Link YouTube + MP3 Locali
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400" /> Classica + Quiz Auto + Finale 7x30
          </span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-1 text-white/35 hover:text-fuchsia-300 transition cursor-pointer"
            title="Area riservata Admin"
          >
            <Shield className="w-3 h-3" /> Admin
          </button>
        </div>
      </div>

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(profile) => {
            setAccount(profile);
            setShowAuthModal(false);
          }}
        />
      )}

      {showProfileModal && account && (
        <ProfileModal
          profile={account}
          onClose={() => setShowProfileModal(false)}
          onProfileChange={(next) => setAccount(next)}
        />
      )}
    </div>
  );
}

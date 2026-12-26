import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Crown,
  Flame,
  Home,
  ImagePlus,
  Loader2,
  Lock,
  LogIn,
  Maximize2,
  Minimize2,
  Radio,
  RefreshCw,
  SkipForward,
  Sparkles,
  Trophy,
  Tv,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { Player, PublicGameState } from '../types/game';
import { ClientPeerManager, type ClientConnectionStatus } from '../net/clientPeer';
import { PLAYER_AVATARS } from '../utils/room';
import { isImageAvatar, processAvatarPhoto } from '../utils/avatarImage';
import { PlayerAvatar } from '../components/PlayerAvatar';
import {
  clearPlayerSession,
  getOrCreatePersistentPlayerId,
  loadPlayerSession,
  savePlayerSession,
  setPersistentPlayerId,
} from '../utils/session';
import {
  computeLevelInfo,
  getActiveAccount,
  recordPlayer7x30Result,
  recordPlayerRoundOutcome,
  subscribeAccountChanges,
  type UserProfile,
} from '../utils/accounts';
import { AuthModal } from '../components/AuthModal';
import { PlayerStageMirror } from '../components/PlayerStageMirror';
import { ProfileModal } from '../components/ProfileModal';
import { useFullscreen } from '../utils/useFullscreen';

interface PlayerViewProps {
  initialRoomCode?: string;
  autoResume?: boolean;
  onExitHome: () => void;
}

function vibrate(pattern: number | number[]) {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}

export function PlayerView({ initialRoomCode = '', autoResume = false, onExitHome }: PlayerViewProps) {
  const savedSession = useRef(loadPlayerSession());
  const initialAccount = useRef(getActiveAccount());
  const cleanInitialRoom = initialRoomCode.trim().toUpperCase();

  const [account, setAccount] = useState<UserProfile | null>(() => initialAccount.current);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [xpToast, setXpToast] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoFile = async (file: File | undefined) => {
    if (!file) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const dataUrl = await processAvatarPhoto(file);
      setAvatar(dataUrl);
      try {
        sessionStorage.setItem('sarabanda_player_avatar', dataUrl);
      } catch {
        // ignore
      }
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Errore caricamento foto.');
    } finally {
      setPhotoBusy(false);
    }
  };
  const [viewMode, setViewMode] = useState<'buzzer' | 'view'>(() => {
    try {
      return localStorage.getItem('sarabanda_player_view_mode') === 'view' ? 'view' : 'buzzer';
    } catch {
      return 'buzzer';
    }
  });
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreen();

  const handleSetViewMode = (mode: 'buzzer' | 'view') => {
    setViewMode(mode);
    try {
      localStorage.setItem('sarabanda_player_view_mode', mode);
    } catch {
      // ignore
    }
  };

  const [roomCode, setRoomCode] = useState(cleanInitialRoom || savedSession.current?.roomCode || '');
  const [name, setName] = useState(
    () =>
      initialAccount.current?.displayName ||
      savedSession.current?.name ||
      sessionStorage.getItem('sarabanda_player_name') ||
      ''
  );
  const [avatar, setAvatar] = useState(
    () =>
      initialAccount.current?.avatar ||
      savedSession.current?.avatar ||
      sessionStorage.getItem('sarabanda_player_avatar') ||
      PLAYER_AVATARS[0]
  );
  const [playerId, setPlayerId] = useState(
    () => initialAccount.current?.id || savedSession.current?.playerId || getOrCreatePersistentPlayerId()
  );

  const [status, setStatus] = useState<ClientConnectionStatus>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [me, setMe] = useState<Player | null>(null);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const clientRef = useRef<ClientPeerManager | null>(null);
  const playerIdRef = useRef(playerId);
  playerIdRef.current = playerId;
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const recordedOutcomeIdsRef = useRef<Set<string>>(new Set());
  const recorded7x30KeyRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeAccountChanges(() => setAccount(getActiveAccount()));
  }, []);

  const flashXpToast = (msg: string) => {
    setXpToast(msg);
    window.setTimeout(() => setXpToast((cur) => (cur === msg ? null : cur)), 3500);
  };

  // Automatically record round progress & 7x30 results to the logged-in user profile
  useEffect(() => {
    if (!gameState || !account) return;
    const pid = playerIdRef.current;
    const myPlayer = gameState.players.find((p) => p.id === pid);
    const myScore = myPlayer?.score ?? 0;

    const outcome = gameState.lastOutcome;
    if (
      outcome &&
      outcome.eventId &&
      outcome.playerId === pid &&
      (outcome.type === 'correct' || outcome.type === 'wrong' || outcome.type === 'timeout') &&
      !recordedOutcomeIdsRef.current.has(outcome.eventId)
    ) {
      recordedOutcomeIdsRef.current.add(outcome.eventId);
      const sorted = [...gameState.players].sort((a, b) => b.score - a.score);
      const rank = sorted.findIndex((p) => p.id === pid) + 1;
      const res = recordPlayerRoundOutcome({
        roomCode: gameState.roomCode,
        type: outcome.type,
        pointsDelta: outcome.pointsDelta,
        reactionMs: outcome.reactionMs,
        currentScore: myScore,
        rank: rank > 0 ? rank : undefined,
        totalPlayers: gameState.players.length,
      });
      if (res && res.xpEarned > 0) {
        flashXpToast(
          res.isNewReactionRecord
            ? `+${res.xpEarned} XP • ⚡ Nuovo record di reazione!`
            : `+${res.xpEarned} XP salvati nel profilo`
        );
      }
    }

    if (
      (gameState.phase === '7x30_won' || gameState.phase === '7x30_lost') &&
      gameState.state7x30 &&
      gameState.state7x30.finalistId === pid
    ) {
      const key = `${gameState.roomCode}_${gameState.phase}_${gameState.state7x30.guessedCount}_${myScore}`;
      if (recorded7x30KeyRef.current !== key) {
        recorded7x30KeyRef.current = key;
        const res = recordPlayer7x30Result({
          roomCode: gameState.roomCode,
          won: gameState.phase === '7x30_won',
          guessedCount: gameState.state7x30.guessedCount,
          currentScore: myScore,
        });
        if (res && res.xpEarned > 0) {
          flashXpToast(`+${res.xpEarned} XP Finale 7x30 salvati!`);
        }
      }
    }
  }, [gameState, account]);

  // Request Screen Wake Lock while connected so phone doesn't sleep mid-round
  useEffect(() => {
    if (status !== 'connected') return;
    let cancelled = false;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    const requestLock = () => {
      if (cancelled || document.visibilityState !== 'visible' || !nav.wakeLock) return;
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (cancelled) sentinel.release().catch(() => {});
          else wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    };
    requestLock();
    document.addEventListener('visibilitychange', requestLock);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', requestLock);
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [status]);

  // Update countdown smoothly when auto-mode answer deadline OR blitz timer is active
  useEffect(() => {
    if (!gameState?.answerDeadlineMs && !gameState?.blitzDeadlineMs) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [gameState?.answerDeadlineMs, gameState?.blitzDeadlineMs]);

  const connectToRoom = (
    targetRoom: string,
    playerName: string,
    playerAvatar: string,
    targetPlayerId: string,
    isAutoResume: boolean
  ) => {
    const cleanCode = targetRoom.trim().toUpperCase();
    const cleanName = playerName.trim();
    if (!cleanCode || !cleanName) return;

    sessionStorage.setItem('sarabanda_player_name', cleanName);
    sessionStorage.setItem('sarabanda_player_avatar', playerAvatar);
    setPersistentPlayerId(targetPlayerId);
    savePlayerSession({
      roomCode: cleanCode,
      playerId: targetPlayerId,
      name: cleanName,
      avatar: playerAvatar,
      lastScore: me?.score ?? savedSession.current?.lastScore,
    });

    // Keep room code in URL hash so a browser refresh or tab restore reconnects automatically
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}#/?mode=play&room=${encodeURIComponent(cleanCode)}`
    );

    clientRef.current?.disconnect();
    const client = new ClientPeerManager({
      onStatusChange: (st, msg) => {
        setStatus(st);
        setStatusMsg(msg ?? null);
        if (st === 'kicked' || st === 'closed') {
          clearPlayerSession();
          savedSession.current = null;
          setGameState(null);
        }
      },
      onWelcomePlayer: (player, state) => {
        playerIdRef.current = player.id;
        setPlayerId(player.id);
        setPersistentPlayerId(player.id);
        setMe(player);
        setGameState(state);
        savePlayerSession({
          roomCode: state.roomCode,
          playerId: player.id,
          name: player.name,
          avatar: player.avatar,
          lastScore: player.score,
        });
        vibrate(50);
      },
      onStateUpdate: (state) => {
        setGameState(state);
        const updatedMe = state.players.find((p) => p.id === playerIdRef.current);
        if (updatedMe) {
          setMe(updatedMe);
          savePlayerSession({
            roomCode: state.roomCode,
            playerId: updatedMe.id,
            name: updatedMe.name,
            avatar: updatedMe.avatar,
            lastScore: updatedMe.score,
          });
        }
      },
      onBuzzAck: (accepted) => {
        if (accepted) {
          vibrate([70, 40, 140]);
        } else {
          vibrate(40);
        }
      },
      onPingUpdate: (rtt) => setRttMs(rtt),
    });

    clientRef.current = client;
    client.connectAsPlayer(cleanCode, targetPlayerId, cleanName, playerAvatar, { isAutoResume });
  };

  // Auto-reconnect seamlessly on page reload, QR re-scan of same room, or "Riprendi" from Home
  useEffect(() => {
    const saved = savedSession.current;
    if (
      autoResume &&
      saved &&
      saved.roomCode &&
      saved.name &&
      (!cleanInitialRoom || cleanInitialRoom === saved.roomCode)
    ) {
      connectToRoom(saved.roomCode, saved.name, saved.avatar, saved.playerId, true);
    }
    return () => {
      clientRef.current?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    connectToRoom(roomCode, name, avatar, playerIdRef.current, false);
  };

  const handleCancelReconnect = () => {
    clientRef.current?.disconnect();
    setStatus('idle');
    setStatusMsg(null);
    setGameState(null);
  };

  const handleBuzzPress = () => {
    if (!gameState || gameState.phase !== 'playing') return;
    if (gameState.lockedPlayerIds.includes(playerIdRef.current)) return;
    vibrate(35);
    clientRef.current?.sendBuzz(playerIdRef.current);
  };

  const handleQuizChoice = (choiceId: string) => {
    vibrate(30);
    clientRef.current?.sendQuizAnswer(playerIdRef.current, choiceId);
  };

  const handlePass7x30 = () => {
    vibrate(25);
    clientRef.current?.send7x30Pass(playerIdRef.current);
  };

  // === AUTO-RECONNECTING SCREEN (before first state arrives) ===
  if (status === 'reconnecting' && !gameState) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4">
        <div className="stage-card rounded-3xl p-6 max-w-sm w-full space-y-5 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto">
            <Loader2 className="w-8 h-8 text-amber-300 animate-spin" />
          </div>
          <div className="space-y-1.5">
            <div className="font-display text-2xl font-extrabold text-white">Riconnessione in corso</div>
            <p className="text-xs text-white/70">
              {statusMsg || `Tentativo di rientro nella stanza ${roomCode}...`}
            </p>
            <div className="inline-flex items-center gap-2 rounded-xl bg-white/8 border border-white/10 px-3 py-1.5 text-xs font-bold text-cyan-200 mt-2">
              <PlayerAvatar avatar={avatar} name={name} inline className="w-5 h-5" />
              <span>{name}</span>
              <span className="text-white/40">•</span>
              <span className="font-display tracking-widest">{roomCode}</span>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => clientRef.current?.reconnectNow()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-fuchsia-600 hover:brightness-110 py-3.5 text-sm font-extrabold cursor-pointer transition"
            >
              <RefreshCw className="w-4 h-4" /> Riconnetti ora
            </button>
            <button
              type="button"
              onClick={handleCancelReconnect}
              className="w-full rounded-2xl bg-white/10 hover:bg-white/15 py-3 text-xs font-bold text-white/80 cursor-pointer transition"
            >
              Modifica codice stanza / nome
            </button>
          </div>
        </div>
      </div>
    );
  }

  // === JOIN FORM SCREEN ===
  if (status === 'idle' || status === 'error' || status === 'kicked' || status === 'closed' || !gameState) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-3 sm:p-6">
        <div className="stage-card rounded-3xl p-5 sm:p-7 max-w-md w-full space-y-5 relative">
          <button
            type="button"
            onClick={() => {
              clientRef.current?.disconnect();
              onExitHome();
            }}
            className="absolute top-4 left-4 p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title="Home"
          >
            <Home className="w-4 h-4" />
          </button>

          <div className="text-center pt-2">
            <div className="font-display text-2xl font-extrabold tracking-wider bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
              BUZZER SONGSHOT
            </div>
            <p className="text-xs text-white/65 mt-1">Usa lo smartphone per prenotarti in diretta</p>
          </div>

          {/* Account Status Pill on Join Form */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-3 py-2">
            {account ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  <PlayerAvatar avatar={account.avatar} name={account.displayName} className="w-8 h-8 text-base border border-white/20 bg-white/10" />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-white truncate flex items-center gap-1">
                      {account.displayName}
                      <span className="text-[10px] text-amber-300">
                        Lv.{computeLevelInfo(account.stats.xp).level}
                      </span>
                    </div>
                    <div className="text-[10px] text-emerald-300">Progressi salvati automaticamente</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="text-[11px] font-bold text-cyan-300 hover:text-cyan-200 shrink-0 cursor-pointer"
                >
                  Profilo
                </button>
              </>
            ) : (
              <>
                <span className="text-[11px] text-white/60">Salva punti, XP e record ms</span>
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 px-2.5 py-1 text-[11px] font-extrabold text-cyan-200 cursor-pointer shrink-0"
                >
                  <LogIn className="w-3 h-3" /> Accedi
                </button>
              </>
            )}
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Codice Stanza
              </label>
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().slice(0, 6))}
                placeholder="ES. K7M2"
                required
                className="w-full rounded-2xl bg-black/45 border border-white/20 px-4 py-3 text-center font-display text-2xl font-bold tracking-[0.25em] text-cyan-200 placeholder:text-white/25 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Il tuo Nome
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 18))}
                placeholder="Es. Marco"
                required
                className="w-full rounded-2xl bg-black/45 border border-white/20 px-4 py-3 text-base font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-2">
                La tua Foto o Avatar
              </label>

              {/* Live Photo / Avatar Preview + Camera & Gallery Buttons */}
              <div className="rounded-2xl border border-white/15 bg-black/35 p-3 mb-2.5 flex items-center gap-3">
                <div className="relative shrink-0">
                  <PlayerAvatar
                    avatar={avatar}
                    name={name || 'Giocatore'}
                    className="w-14 h-14 text-3xl border-2 border-fuchsia-400/70 bg-fuchsia-500/20 shadow-lg"
                  />
                  {isImageAvatar(avatar) && (
                    <button
                      type="button"
                      onClick={() => setAvatar(PLAYER_AVATARS[0])}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
                      title="Rimuovi foto"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-[11px] font-semibold text-white/75">
                    {isImageAvatar(avatar) ? 'Foto pronta! Apparirà accanto al tuo nome.' : 'Metti una tua foto o un selfie!'}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <input
                      ref={cameraInputRef}
                      type="file"
                      accept="image/*"
                      capture="user"
                      className="hidden"
                      onChange={(e) => {
                        void handlePhotoFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handlePhotoFile(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => cameraInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-extrabold text-white cursor-pointer transition"
                    >
                      {photoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Camera className="w-3.5 h-3.5" />}
                      Selfie
                    </button>
                    <button
                      type="button"
                      disabled={photoBusy}
                      onClick={() => galleryInputRef.current?.click()}
                      className="inline-flex items-center gap-1 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-extrabold text-cyan-100 cursor-pointer transition"
                    >
                      <ImagePlus className="w-3.5 h-3.5" /> Galleria
                    </button>
                  </div>
                </div>
              </div>

              {photoError && (
                <div className="mb-2 text-[11px] font-semibold text-rose-300">{photoError}</div>
              )}

              <div className="grid grid-cols-6 gap-2">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setAvatar(av)}
                    className={`h-10 rounded-xl text-xl flex items-center justify-center border transition cursor-pointer ${
                      avatar === av
                        ? 'border-fuchsia-400 bg-fuchsia-500/25 scale-105'
                        : 'border-white/10 bg-white/5 hover:bg-white/15'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Modalità Schermo
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleSetViewMode('buzzer')}
                  className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                    viewMode === 'buzzer'
                      ? 'border-fuchsia-400 bg-fuchsia-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-white/65 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <Radio className="w-3.5 h-3.5 text-fuchsia-300" /> Solo Buzzer
                  </div>
                  <div className="text-[10px] text-white/55 mt-0.5">Tasto gigante classico</div>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetViewMode('view')}
                  className={`rounded-xl border px-3 py-2.5 text-left transition cursor-pointer ${
                    viewMode === 'view'
                      ? 'border-cyan-400 bg-cyan-500/20 text-white'
                      : 'border-white/10 bg-white/5 text-white/65 hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <Tv className="w-3.5 h-3.5 text-cyan-300" /> Modalità View
                  </div>
                  <div className="text-[10px] text-white/55 mt-0.5">Stato palco + Buzzer (no audio)</div>
                </button>
              </div>
            </div>

            {statusMsg && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold text-center ${
                  status === 'error' || status === 'kicked'
                    ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                    : status === 'closed'
                    ? 'bg-amber-500/20 border border-amber-400/40 text-amber-200'
                    : 'bg-cyan-500/15 border border-cyan-400/30 text-cyan-200'
                }`}
              >
                {statusMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'connecting' || !roomCode.trim() || !name.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-pink-500 to-amber-500 hover:brightness-110 disabled:opacity-45 py-4 text-base font-extrabold shadow-xl shadow-fuchsia-500/30 cursor-pointer transition"
            >
              {status === 'connecting' ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Connessione...
                </>
              ) : (
                <>
                  <Zap className="w-5 h-5 fill-current" /> ENTRA IN STUDIO
                </>
              )}
            </button>
          </form>
        </div>

        {showAuthModal && (
          <AuthModal
            onClose={() => setShowAuthModal(false)}
            onAuthenticated={(profile) => {
              setAccount(profile);
              setName(profile.displayName);
              setAvatar(profile.avatar);
              setPlayerId(profile.id);
              playerIdRef.current = profile.id;
              setShowAuthModal(false);
            }}
          />
        )}

        {showProfileModal && account && (
          <ProfileModal
            profile={account}
            onClose={() => setShowProfileModal(false)}
            onProfileChange={(next) => {
              setAccount(next);
              if (next) {
                setName(next.displayName);
                setAvatar(next.avatar);
              }
            }}
          />
        )}
      </div>
    );
  }

  // === CONNECTED GAME SCREEN ===
  const activePlayerId = playerId;
  const isBuzzedByMe = gameState.phase === 'buzzed' && gameState.buzzedPlayerId === activePlayerId;
  const isBuzzedByOther = gameState.phase === 'buzzed' && !!gameState.buzzedPlayerId && !isBuzzedByMe;
  const buzzedOtherName = gameState.players.find((p) => p.id === gameState.buzzedPlayerId)?.name || 'Un concorrente';
  const isLocked = gameState.lockedPlayerIds.includes(activePlayerId);
  const canBuzz = status === 'connected' && gameState.phase === 'playing' && !isLocked;

  const is7x30 = gameState.phase.startsWith('7x30_');
  const isFinalist =
    is7x30 && (!gameState.state7x30?.finalistId || gameState.state7x30.finalistId === activePlayerId);
  const autoAnswerLeftSec =
    gameState.answerDeadlineMs ? Math.max(0, (gameState.answerDeadlineMs - nowMs) / 1000) : null;

  return (
    <div className="min-h-dvh flex flex-col select-none touch-manipulation">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-20 border-b border-white/10 bg-black/45 backdrop-blur-md">
        <div
          className={`mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-2 ${
            viewMode === 'view' ? 'max-w-[2200px]' : 'max-w-2xl'
          }`}
        >
        <div className="flex items-center gap-2 min-w-0">
          <PlayerAvatar
            avatar={me?.avatar || avatar}
            name={me?.name || name}
            color={me?.color || '#ec4899'}
            className="w-8 h-8 sm:w-9 sm:h-9 text-lg sm:text-xl border-2"
          />
          <div className="min-w-0">
            <div className="font-bold text-xs sm:text-sm leading-tight truncate max-w-[115px] sm:max-w-none">{me?.name || name}</div>
            <div className="flex items-center gap-1.5 text-[10px] sm:text-[11px] text-white/55">
              {status === 'connected' ? (
                <Wifi className="w-3 h-3 text-emerald-400 shrink-0" />
              ) : (
                <WifiOff className="w-3 h-3 text-amber-400 animate-pulse shrink-0" />
              )}
              <span className="truncate">Stanza {gameState.roomCode}</span>
              {rttMs !== null && status === 'connected' && <span className="hidden sm:inline">• {rttMs}ms</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSetViewMode(viewMode === 'view' ? 'buzzer' : 'view')}
            className={`inline-flex items-center gap-1 rounded-xl border px-2 sm:px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
              viewMode === 'view'
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200'
                : 'border-white/15 bg-white/8 text-white/75 hover:text-white'
            }`}
            title={viewMode === 'view' ? 'Passa a Solo Buzzer' : 'Attiva Modalità View (Schermata principale + Buzzer)'}
          >
            {viewMode === 'view' ? (
              <>
                <Tv className="w-3.5 h-3.5" /> View
              </>
            ) : (
              <>
                <Tv className="w-3.5 h-3.5 opacity-70" /> <span className="hidden sm:inline">View</span>
              </>
            )}
          </button>
          {account && (
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="hidden sm:inline-flex rounded-xl bg-fuchsia-500/15 border border-fuchsia-400/35 px-2.5 py-1.5 items-center gap-1 text-[11px] font-extrabold text-fuchsia-200 cursor-pointer"
              title="Apri il tuo profilo"
            >
              <Crown className="w-3 h-3 text-amber-300" />
              Lv.{computeLevelInfo(account.stats.xp).level}
            </button>
          )}
          <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-2.5 sm:px-3 py-1.5 flex items-center gap-1">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-display font-bold text-xs sm:text-sm text-amber-300 tabular-nums">{me?.score ?? 0}</span>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 sm:p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title={isFullscreen ? 'Esci da schermo intero' : 'Schermo intero'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 text-fuchsia-300" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              clientRef.current?.disconnect();
              void exitFullscreen();
              onExitHome();
            }}
            className="p-1.5 sm:p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title="Esci (potrai riconnetterti dalla Home)"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>
        </div>
      </header>

      {/* Main Mobile / View Interactive Area */}
      <main
        className={`flex-1 flex flex-col items-center justify-center p-3 sm:p-5 lg:p-8 gap-4 sm:gap-5 w-full mx-auto ${
          viewMode === 'view' ? 'max-w-[2200px] justify-start' : 'max-w-lg'
        }`}
      >
        {status === 'reconnecting' && (
          <div className="w-full rounded-2xl bg-amber-500/20 border border-amber-400/50 px-4 py-3 text-xs font-bold text-amber-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-300" />
              <span className="truncate">{statusMsg || 'Riconnessione in corso...'}</span>
            </div>
            <button
              type="button"
              onClick={() => clientRef.current?.reconnectNow()}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-400 text-slate-950 px-2.5 py-1 text-[11px] font-extrabold cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" /> Riconnetti ora
            </button>
          </div>
        )}

        {xpToast && (
          <div className="w-full rounded-xl bg-fuchsia-500/20 border border-fuchsia-400/50 px-3.5 py-2 text-center text-xs font-extrabold text-fuchsia-100 flex items-center justify-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-300" /> {xpToast}
          </div>
        )}

        {/* === MODALITÀ VIEW (SCHERMATA PRINCIPALE + BUZZER ANNESSO) === */}
        {viewMode === 'view' ? (
          <PlayerStageMirror
            gameState={gameState}
            playerId={activePlayerId}
            nowMs={nowMs}
            canBuzz={canBuzz}
            isBuzzedByMe={isBuzzedByMe}
            isLocked={isLocked}
            isFinalist={isFinalist}
            onBuzz={handleBuzzPress}
            onQuizChoice={handleQuizChoice}
            onPass7x30={handlePass7x30}
          />
        ) : /* === 7x30 MODE === */
        is7x30 && gameState.state7x30 ? (
          <div className="w-full space-y-5 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 px-3.5 py-1 text-xs font-extrabold uppercase tracking-widest text-amber-300">
              <Flame className="w-3.5 h-3.5" /> Finale 7x30
            </div>

            <div className="font-display text-5xl font-extrabold tabular-nums text-white neon-gold">
              {(gameState.state7x30.timeRemainingMs / 1000).toFixed(1)}s
            </div>

            {/* 7 Mini Slot Indicators */}
            <div className="flex items-center justify-center gap-1.5 sm:gap-2">
              {gameState.state7x30.slots.map((s, i) => (
                <div
                  key={i}
                  className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl font-display font-bold text-xs sm:text-sm flex items-center justify-center border-2 ${
                    s.status === 'guessed'
                      ? 'border-emerald-400 bg-emerald-500/30 text-emerald-200'
                      : i === gameState.state7x30?.currentSlotIndex && gameState.phase === '7x30_active'
                      ? 'border-amber-400 bg-amber-500/30 text-amber-100 scale-110'
                      : s.status === 'passed'
                      ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-200'
                      : 'border-white/15 bg-white/5 text-white/40'
                  }`}
                >
                  {s.status === 'guessed' ? '✓' : i + 1}
                </div>
              ))}
            </div>

            {gameState.phase === '7x30_active' && isFinalist && gameState.controlMode === 'auto' && gameState.quizChoices ? (
              <div className="space-y-2.5 pt-2">
                <div className="text-xs font-bold uppercase tracking-widest text-cyan-300">
                  Scegli il titolo velocemente!
                </div>
                {gameState.quizChoices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleQuizChoice(c.id)}
                    className="w-full text-left rounded-2xl border border-white/20 bg-white/10 active:bg-fuchsia-500/40 active:scale-[0.98] px-4 py-3.5 transition cursor-pointer"
                  >
                    <div className="font-bold text-base leading-tight">{c.label}</div>
                    {c.sublabel && <div className="text-xs text-white/65 mt-0.5">{c.sublabel}</div>}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handlePass7x30}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-fuchsia-600 active:bg-fuchsia-500 py-3.5 text-base font-extrabold cursor-pointer mt-2"
                >
                  <SkipForward className="w-5 h-5" /> PASSO!
                </button>
              </div>
            ) : (
              <div className="stage-card rounded-2xl p-5 text-sm text-white/80">
                {gameState.phase === '7x30_won' && (
                  <span className="font-display text-xl font-bold text-emerald-300">
                    7 SU 7! VITTORIA LEGGENDARIA!
                  </span>
                )}
                {gameState.phase === '7x30_lost' && (
                  <span className="font-display text-lg font-bold text-rose-300">
                    Tempo scaduto! ({gameState.state7x30.guessedCount}/7 indovinate)
                  </span>
                )}
                {gameState.phase === '7x30_ready' && (
                  <span>
                    Finalista: <strong className="text-amber-300">{gameState.state7x30.finalistName}</strong>. Preparati al via!
                  </span>
                )}
                {gameState.phase === '7x30_active' && (
                  <span>
                    {isFinalist
                      ? 'Ascolta la musica e urla titolo e artista — oppure di’ "PASSO!"'
                      : `Fai il tifo per ${gameState.state7x30.finalistName}!`}
                  </span>
                )}
              </div>
            )}
          </div>
        ) : /* === AUTO-MODE QUIZ CHOICES (IMMEDIATELY ON PLAYING OR BUZZED!) === */
        gameState.controlMode === 'auto' &&
          gameState.quizChoices &&
          ((gameState.phase === 'playing' && !isLocked) || isBuzzedByMe) ? (
          <div className="w-full space-y-3">
            <div className="text-center space-y-1">
              <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">
                {isBuzzedByMe ? 'TI SEI PRENOTATO! SCEGLI ORA' : '🤖 QUIZ AUTOMATICO — RISPONDI VELOCE!'}
              </div>
              {autoAnswerLeftSec !== null && isBuzzedByMe && (
                <div className="font-display text-3xl font-extrabold text-cyan-300 tabular-nums">
                  {autoAnswerLeftSec.toFixed(1)}s
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {gameState.quizChoices.map((c, idx) => {
                const quizBtnColors = [
                  'border-rose-300/60 border-b-rose-800 bg-rose-600 active:bg-rose-500 text-white',
                  'border-blue-300/60 border-b-blue-800 bg-blue-600 active:bg-blue-500 text-white',
                  'border-amber-200/70 border-b-amber-800 bg-amber-500 active:bg-amber-400 text-slate-950',
                  'border-emerald-200/70 border-b-emerald-800 bg-emerald-500 active:bg-emerald-400 text-slate-950',
                ];
                const letters = ['A', 'B', 'C', 'D'];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleQuizChoice(c.id)}
                    className={`w-full text-left rounded-2xl border-2 border-b-4 px-4 py-4 shadow-lg active:scale-[0.98] transition cursor-pointer flex items-center gap-3 ${
                      quizBtnColors[idx % 4]
                    }`}
                  >
                    <span className="w-9 h-9 rounded-xl bg-black/25 font-display text-base font-black flex items-center justify-center shrink-0">
                      {letters[idx] ?? idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-base leading-tight">{c.label}</div>
                      {c.sublabel && <div className="text-xs opacity-85 mt-0.5">{c.sublabel}</div>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* === CLASSIC GIANT BUZZER === */
          <>
            {/* Status Heading */}
            <div className="text-center space-y-1 min-h-[58px]">
              {gameState.phase === 'lobby' && (
                <>
                  <div className="font-display text-2xl font-bold text-cyan-300">Sei in Studio!</div>
                  <p className="text-xs text-white/65">Attendi che la partita inizi sullo schermo principale...</p>
                </>
              )}
              {gameState.phase === 'ready' && (
                <>
                  <div className="font-display text-2xl font-bold text-white/90">
                    Brano {gameState.trackIndex + 1} / {gameState.totalTracks}
                  </div>
                  <p className="text-xs text-white/65">Tieni il dito pronto... la musica sta per partire!</p>
                </>
              )}
              {gameState.phase === 'playing' && !isLocked && (
                <>
                  <div className="font-display text-2xl font-extrabold text-emerald-300 animate-pulse">
                    ASCOLTA E PRENOTATI!
                  </div>
                  <p className="text-xs text-white/70">Premi il pulsante appena riconosci la canzone!</p>
                </>
              )}
              {gameState.phase === 'playing' && isLocked && (
                <>
                  <div className="font-display text-xl font-bold text-rose-300">TURNO BLOCCATO</div>
                  <p className="text-xs text-white/65">Hai già provato su questo brano. Attendi il prossimo!</p>
                </>
              )}
              {isBuzzedByMe && (
                <>
                  <div className="font-display text-3xl font-extrabold text-amber-300 neon-gold">
                    TOCCA A TE!
                  </div>
                  <p className="text-sm text-white/85 font-semibold">Di’ titolo e artista della canzone!</p>
                </>
              )}
              {isBuzzedByOther && (
                <>
                  <div className="font-display text-2xl font-bold text-amber-200">
                    {buzzedOtherName} si è prenotato!
                  </div>
                  <p className="text-xs text-white/65">Se sbaglia, il buzzer si riapre subito...</p>
                </>
              )}
              {gameState.phase === 'wrong_pause' && (
                <div className="animate-popup-clean font-display text-4xl font-black uppercase tracking-wider text-red-500">
                  ERRORE
                </div>
              )}
              {gameState.phase === 'all_wrong' && (
                <div className="animate-popup-clean font-display text-3xl font-black uppercase tracking-wider text-red-500">
                  NESSUNO HA INDOVINATO
                </div>
              )}
              {gameState.phase === 'revealed' && gameState.revealedTrack && (
                <div className="stage-card rounded-2xl px-4 py-3 text-center">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">Soluzione</div>
                  <div className="font-display text-xl font-extrabold text-white mt-0.5">
                    {gameState.revealedTrack.title}
                  </div>
                  <div className="text-sm text-amber-300 font-semibold">{gameState.revealedTrack.artist}</div>
                </div>
              )}
            </div>

            {/* THE MASSIVE 3D BUZZER BUTTON */}
            <div className="relative flex items-center justify-center my-2">
              {canBuzz && (
                <div className="absolute inset-0 rounded-full border-4 border-fuchsia-400/70 animate-pulse-ring pointer-events-none" />
              )}

              <button
                type="button"
                disabled={!canBuzz}
                onPointerDown={(e) => {
                  if (canBuzz) {
                    e.preventDefault();
                    handleBuzzPress();
                  }
                }}
                className={`buzzer-3d relative w-[clamp(200px,42vmin,300px)] h-[clamp(200px,42vmin,300px)] rounded-full border-8 flex flex-col items-center justify-center gap-2 font-display font-extrabold tracking-wider transition cursor-pointer disabled:cursor-not-allowed ${
                  isBuzzedByMe
                    ? 'border-amber-200 bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 text-slate-950 scale-105'
                    : isLocked
                    ? 'border-rose-900 bg-gradient-to-b from-rose-900/80 to-slate-950 text-rose-300/70'
                    : canBuzz
                    ? 'border-pink-200 bg-gradient-to-b from-fuchsia-500 via-pink-600 to-rose-700 text-white hover:brightness-110'
                    : 'border-white/15 bg-gradient-to-b from-slate-700/70 to-slate-900/90 text-white/45'
                }`}
              >
                {isBuzzedByMe ? (
                  <>
                    <CheckCircle2 className="w-14 h-14" />
                    <span className="text-2xl">PRIMO!</span>
                  </>
                ) : isLocked ? (
                  <>
                    <Lock className="w-12 h-12" />
                    <span className="text-xl">BLOCCATO</span>
                  </>
                ) : canBuzz ? (
                  <>
                    <Radio className="w-14 h-14" />
                    <span className="text-3xl">BUZZ!</span>
                    <span className="text-xs font-sans font-bold uppercase tracking-widest opacity-85">
                      LA SO!
                    </span>
                  </>
                ) : (
                  <>
                    <Zap className="w-12 h-12 opacity-60" />
                    <span className="text-xl">ATTENDI</span>
                  </>
                )}
              </button>
            </div>

            {gameState.lastOutcome?.message && gameState.phase !== 'wrong_pause' && gameState.phase !== 'all_wrong' && (
              <div
                className={`w-full rounded-2xl border px-4 py-2.5 text-center text-xs font-bold ${
                  gameState.lastOutcome.type === 'correct'
                    ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    : gameState.lastOutcome.type === 'wrong' || gameState.lastOutcome.type === 'timeout'
                    ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                    : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                }`}
              >
                {gameState.lastOutcome.message}
              </div>
            )}
          </>
        )}
      </main>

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

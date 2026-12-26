import { useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Lock, LogIn, ShieldCheck, Upload, UserPlus, X } from 'lucide-react';
import { PLAYER_AVATARS } from '../utils/room';
import { evaluatePasswordStrength } from '../utils/cryptoSecurity';
import {
  importAccountBackup,
  listAccountSummaries,
  loginAccount,
  registerAccount,
  type UserProfile,
} from '../utils/accounts';
import { PlayerAvatar } from './PlayerAvatar';

interface AuthModalProps {
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (profile: UserProfile) => void;
}

export function AuthModal({ initialMode, onClose, onAuthenticated }: AuthModalProps) {
  const existingAccounts = listAccountSummaries();
  const [mode, setMode] = useState<'login' | 'register'>(
    initialMode ?? (existingAccounts.length > 0 ? 'login' : 'register')
  );
  const [username, setUsername] = useState(existingAccounts[0]?.username ?? '');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [avatar, setAvatar] = useState(PLAYER_AVATARS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const pwStrength = evaluatePasswordStrength(password);
  const minPwLen = mode === 'register' ? 6 : 4;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const profile =
        mode === 'login'
          ? await loginAccount(username, password)
          : await registerAccount({
              username,
              password,
              displayName: displayName.trim() || username.trim(),
              avatar,
            });
      onAuthenticated(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore di autenticazione.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      const text = await file.text();
      const profile = importAccountBackup(text);
      onAuthenticated(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossibile importare il backup profilo.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="stage-card animate-fade-up rounded-3xl p-6 max-w-md w-full space-y-5 relative max-h-[92dvh] overflow-y-auto"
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

        <div className="text-center space-y-1">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-fuchsia-200">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> Profilo Sarabanda
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white">
            {mode === 'login' ? 'Accedi al tuo Profilo' : 'Crea il tuo Account'}
          </h2>
          <p className="text-xs text-white/65">
            Salva punti, livello, record di reazione in ms, badge e le tue scalette personali.
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/5 border border-white/10 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              mode === 'login'
                ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow'
                : 'text-white/65 hover:text-white'
            }`}
          >
            <LogIn className="w-3.5 h-3.5" /> Accedi
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition ${
              mode === 'register'
                ? 'bg-gradient-to-r from-fuchsia-600 to-amber-500 text-white shadow'
                : 'text-white/65 hover:text-white'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" /> Registrati
          </button>
        </div>

        {/* Existing Device Profiles Quick Picker */}
        {mode === 'login' && existingAccounts.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/55">
              Profili su questo dispositivo
            </div>
            <div className="flex flex-wrap gap-1.5">
              {existingAccounts.map((acc) => {
                const selected = username.trim().toLowerCase() === acc.username;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setUsername(acc.username)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                      selected
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100'
                        : 'border-white/10 bg-white/5 text-white/75 hover:bg-white/10'
                    }`}
                  >
                    <PlayerAvatar avatar={acc.avatar} name={acc.displayName} inline className="w-4 h-4" />
                    <span>{acc.displayName}</span>
                    <span className="text-[10px] text-amber-300">Lv.{acc.level}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value.replace(/\s+/g, '').slice(0, 20))}
              placeholder="es. uomogatto"
              autoComplete="username"
              required
              className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
                Nome in Studio (opzionale)
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value.slice(0, 18))}
                placeholder="Es. Uomo Gatto"
                className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
              {mode === 'register' ? 'Password (min. 6 caratteri)' : 'Password o PIN'}
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value.slice(0, 64))}
                placeholder={mode === 'register' ? 'Almeno 6 caratteri' : '••••••'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                required
                minLength={minPwLen}
                className="w-full rounded-xl bg-black/45 border border-white/15 pl-10 pr-10 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-white/45 hover:text-white cursor-pointer"
                title={showPassword ? 'Nascondi password' : 'Mostra password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {mode === 'register' && password.length > 0 && (
              <div className="mt-2 space-y-1">
                <div className="grid grid-cols-3 gap-1">
                  {[1, 2, 3].map((step) => (
                    <div
                      key={step}
                      className={`h-1.5 rounded-full transition-all ${
                        pwStrength.score >= step ? pwStrength.colorClass.split(' ')[0] : 'bg-white/10'
                      }`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-white/50">Sicurezza password</span>
                  <span className={`font-extrabold ${pwStrength.colorClass.split(' ')[1]}`}>
                    {pwStrength.label}
                  </span>
                </div>
              </div>
            )}
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Avatar Profilo
              </label>
              <div className="grid grid-cols-6 gap-1.5">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setAvatar(av)}
                    className={`h-9 rounded-xl text-lg flex items-center justify-center border transition cursor-pointer ${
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
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-200 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !username.trim() || password.trim().length < minPwLen}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-pink-500 to-amber-500 hover:brightness-110 disabled:opacity-45 py-3.5 text-sm font-extrabold shadow-lg shadow-fuchsia-500/25 cursor-pointer transition"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : mode === 'login' ? (
              <LogIn className="w-4 h-4" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            {mode === 'login' ? 'ACCEDI' : 'CREA PROFILO E INIZIA'}
          </button>
        </form>

        {/* Cross-device Backup Import */}
        <div className="pt-2 border-t border-white/10 flex flex-col items-center gap-2">
          <input
            ref={backupInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              void handleImportBackup(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" /> Hai già un backup profilo (.json)? Importalo qui
          </button>
          <div className="inline-flex items-center gap-1.5 text-[10px] text-white/40">
            <Lock className="w-3 h-3 text-emerald-400/70" /> Crittografia PBKDF2-SHA256 • Protezione anti brute-force
          </div>
        </div>
      </div>
    </div>
  );
}


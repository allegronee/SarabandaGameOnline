import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  Upload,
  User,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import { PLAYER_AVATARS } from '../utils/room';
import { evaluatePasswordStrength } from '../utils/cryptoSecurity';
import {
  importAccountBackup,
  isEmailTaken,
  isUsernameTaken,
  loginAccount,
  normalizeUsername,
  registerAccount,
  type UserProfile,
} from '../utils/accounts';

interface AuthModalProps {
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (profile: UserProfile) => void;
}

export function AuthModal({ initialMode, onClose, onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode ?? 'login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [avatar, setAvatar] = useState(PLAYER_AVATARS[0]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const pwStrength = evaluatePasswordStrength(password);
  const cleanUser = normalizeUsername(username);
  const usernameTaken = mode === 'register' && cleanUser.length >= 3 && isUsernameTaken(cleanUser);
  const emailTaken = mode === 'register' && email.includes('@') && isEmailTaken(email);
  const passwordMismatch = mode === 'register' && confirmPassword.length > 0 && password !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (mode === 'register') {
      if (password !== confirmPassword) {
        setError('Le due password non coincidono.');
        return;
      }
      if (usernameTaken) {
        setError(`Lo username "@${cleanUser}" è già in uso.`);
        return;
      }
      if (emailTaken) {
        setError('Questa email è già registrata su un altro account.');
        return;
      }
    }

    setBusy(true);
    try {
      const profile =
        mode === 'login'
          ? await loginAccount(identifier, password)
          : await registerAccount({
              username,
              email,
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
      className="animate-modal-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="stage-card animate-modal-panel rounded-3xl p-5 sm:p-6 max-w-md w-full space-y-4 relative max-h-[92dvh] overflow-y-auto"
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
            <ShieldCheck className="w-3.5 h-3.5 text-amber-300" /> Account SONGSHOT
          </div>
          <h2 className="font-display text-2xl font-extrabold text-white">
            {mode === 'login' ? 'Accedi al tuo Account' : 'Crea il tuo Account'}
          </h2>
          <p className="text-xs text-white/65">
            Salva punteggi, livelli, badge e le tue scalette personali.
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

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'login' ? (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
                Username o Email
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value.trimStart().slice(0, 120))}
                  placeholder="username oppure email@esempio.it"
                  autoComplete="username"
                  required
                  className="w-full rounded-xl bg-black/45 border border-white/15 pl-10 pr-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-white/70">Username univoco</label>
                  {cleanUser.length >= 3 && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold ${
                        usernameTaken ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {usernameTaken ? (
                        <>
                          <XCircle className="w-3 h-3" /> Già in uso
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3" /> Disponibile
                        </>
                      )}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <User className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/\s+/g, '').slice(0, 24))}
                    placeholder="es. marcorossi"
                    autoComplete="username"
                    required
                    minLength={3}
                    className={`w-full rounded-xl bg-black/45 border pl-10 pr-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none ${
                      usernameTaken
                        ? 'border-rose-400 focus:border-rose-400'
                        : 'border-white/15 focus:border-cyan-400'
                    }`}
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold uppercase tracking-wider text-white/70">Email univoca</label>
                  {email.includes('@') && email.includes('.') && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-extrabold ${
                        emailTaken ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {emailTaken ? (
                        <>
                          <XCircle className="w-3 h-3" /> Già registrata
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3 h-3" /> Valida
                        </>
                      )}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <Mail className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value.trim().slice(0, 120))}
                    placeholder="nome@esempio.it"
                    autoComplete="email"
                    required
                    className={`w-full rounded-xl bg-black/45 border pl-10 pr-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none ${
                      emailTaken ? 'border-rose-400 focus:border-rose-400' : 'border-white/15 focus:border-cyan-400'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
                  Nome visualizzato (opzionale)
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value.slice(0, 18))}
                  placeholder="Es. Marco"
                  className="w-full rounded-xl bg-black/45 border border-white/15 px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
              {mode === 'register' ? 'Password (min. 6 caratteri)' : 'Password'}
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
                minLength={6}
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
            <>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
                  Conferma Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value.slice(0, 64))}
                  placeholder="Ripeti la password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  className={`w-full rounded-xl bg-black/45 border px-3.5 py-2.5 text-sm font-semibold text-white placeholder:text-white/30 focus:outline-none ${
                    passwordMismatch
                      ? 'border-rose-400 focus:border-rose-400'
                      : 'border-white/15 focus:border-fuchsia-400'
                  }`}
                />
                {passwordMismatch && (
                  <div className="text-[10px] font-bold text-rose-300 mt-1">Le password non coincidono.</div>
                )}
              </div>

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
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-200 text-center">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={
              busy ||
              password.trim().length < 6 ||
              (mode === 'login' ? !identifier.trim() : !username.trim() || !email.trim() || usernameTaken || emailTaken || passwordMismatch)
            }
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-pink-500 to-amber-500 hover:brightness-110 disabled:opacity-45 py-3.5 text-sm font-extrabold shadow-lg shadow-fuchsia-500/25 cursor-pointer transition"
          >
            {busy ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : mode === 'login' ? (
              <LogIn className="w-4 h-4" />
            ) : (
              <UserPlus className="w-4 h-4" />
            )}
            {mode === 'login' ? 'ACCEDI' : 'CREA ACCOUNT'}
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
          <div className="inline-flex items-center gap-1.5 text-[10px] text-white/45">
            <Lock className="w-3 h-3 text-emerald-400/75" /> Accesso protetto con password cifrata
          </div>
        </div>
      </div>
    </div>
  );
}

import { Flame, Mic, Music2, Smartphone, Tv, Youtube, Zap } from 'lucide-react';

interface HomeViewProps {
  onSelectMode: (mode: 'host' | 'play' | 'director') => void;
}

export function HomeView({ onSelectMode }: HomeViewProps) {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center px-4 py-10">
      <div className="max-w-4xl w-full space-y-8">
        {/* TV Show Logo Hero */}
        <div className="text-center space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.22em] text-fuchsia-200">
            <Music2 className="w-4 h-4 text-amber-300" /> Il Quiz Musicale da Salotto
          </div>

          <h1 className="font-display text-5xl sm:text-7xl font-extrabold tracking-tight bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent drop-shadow-[0_6px_30px_rgba(236,72,153,0.35)]">
            SARABANDA
          </h1>
          <p className="text-base sm:text-lg text-white/75 max-w-xl mx-auto">
            Trasforma il PC o la TV nel palco di Enrico Papi e usa gli smartphone come{' '}
            <strong className="text-white">buzzer in tempo reale</strong> — con i tuoi MP3 locali e link YouTube!
          </p>
        </div>

        {/* 3 Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
        </div>
      </div>
    </div>
  );
}

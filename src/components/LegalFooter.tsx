import { useState } from 'react';
import {
  Cookie,
  Copyright,
  FileText,
  Globe,
  Lock,
  Music2,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { LanguageSelector } from './LanguageSelector';

type LegalDocId = 'terms' | 'privacy' | 'cookies' | 'api' | 'security' | 'copyright';

interface LegalDocSection {
  heading: string;
  body: string;
}

interface LegalDoc {
  id: LegalDocId;
  title: string;
  shortLabel: string;
  updatedAt: string;
  icon: typeof FileText;
  sections: LegalDocSection[];
}

const LEGAL_DOCS: LegalDoc[] = [
  {
    id: 'terms',
    title: 'Termini e Condizioni di Servizio',
    shortLabel: 'Termini di Servizio',
    updatedAt: 'Dicembre 2026',
    icon: Scale,
    sections: [
      {
        heading: '1. Oggetto del servizio',
        body: 'SONGSHOT è un’applicazione web dedicata al quiz musicale multiplayer dal vivo tramite browser. L’utilizzo della piattaforma implica l’accettazione integrale dei presenti Termini di Servizio.',
      },
      {
        heading: '2. Account e responsabilità dell’utente',
        body: 'Ogni account richiede uno username e un indirizzo email univoci. L’utente è responsabile della riservatezza delle proprie credenziali, dei contenuti caricati (avatar, nomi in stanza, playlist pubblicate) e del rispetto delle norme di civile convivenza durante le partite.',
      },
      {
        heading: '3. Riproduzione conforme e assenza di file audio',
        body: 'SONGSHOT non scarica, non estrae, non elabora, non ospita né ridistribuisce mai file o flussi audio protetti da diritto d’autore (nessun utilizzo di yt-dlp, FFmpeg, estrazione MP3 o manipolazione audio). I contenuti musicali vengono riprodotti esclusivamente tramite il player ufficiale incorporato YouTube IFrame Player API, sempre visibile e scoperto (dimensione minima 200×200 px), dalla singola sorgente della Schermata Regia e, al momento della rivelazione, sul player ufficiale visibile della TV.',
      },
      {
        heading: '4. Disponibilità del servizio',
        body: 'Il servizio è fornito “così com’è” senza garanzie di continuità ininterrotta. L’amministratore può aggiornare, sospendere o modificare funzionalità per esigenze tecniche, di conformità legale o sicurezza.',
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Informativa sulla Privacy (GDPR)',
    shortLabel: 'Privacy Policy',
    updatedAt: 'Dicembre 2026',
    icon: ShieldCheck,
    sections: [
      {
        heading: '1. Principi generali (Reg. UE 2016/679)',
        body: 'SONGSHOT tutela la privacy degli utenti secondo i principi di minimizzazione, trasparenza e sicurezza del Regolamento Generale sulla Protezione dei Dati (GDPR). Non vendiamo né cediamo dati personali a terzi per scopi commerciali o pubblicitari.',
      },
      {
        heading: '2. Dati trattati e metadati leggeri',
        body: 'Per la creazione dell’account vengono raccolti esclusivamente username, indirizzo email, nome visualizzato, avatar scelto, password (conservata esclusivamente in forma cifrata non reversibile PBKDF2) e statistiche di gioco. Le scalette salvano esclusivamente metadati leggeri (ID video YouTube, secondo d’inizio, durata clip, velocità di riproduzione, titolo/artista): nessun file multimediale viene mai salvato o servito.',
      },
      {
        heading: '3. Conservazione e controllo dei dati',
        body: 'I dati di profilo, preferenze e sessione sono archiviati in sicurezza nel browser dell’utente. Durante le partite live, nickname, avatar e punteggi sono condivisi in tempo reale esclusivamente con i partecipanti connessi alla stessa stanza tramite codice PIN.',
      },
      {
        heading: '4. Diritti dell’interessato',
        body: 'In qualsiasi momento puoi accedere ai tuoi dati, modificarli, esportarne una copia portabile (.json) dal pannello Profilo oppure richiederne la cancellazione completa eliminando l’account o i dati del browser.',
      },
    ],
  },
  {
    id: 'cookies',
    title: 'Cookie & Storage Policy',
    shortLabel: 'Cookie Policy',
    updatedAt: 'Dicembre 2026',
    icon: Cookie,
    sections: [
      {
        heading: '1. Tecnologie di archiviazione utilizzate',
        body: 'SONGSHOT utilizza esclusivamente strumenti tecnici essenziali di memoria del browser (localStorage e sessionStorage) necessari al corretto funzionamento del sito: gestione dell’accesso, riconnessione automatica alle stanze interrotte, salvataggio dei metadati delle scalette e preferenze di lingua e interfaccia.',
      },
      {
        heading: '2. Nessuna profilazione pubblicitaria',
        body: 'La piattaforma non installa cookie di profilazione pubblicitaria propri né tracker comportamentali di terze parti. Eventuali cookie tecnici di terze parti possono essere impostati esclusivamente dal player ufficiale incorporato di YouTube al momento della riproduzione video sulla Regia o al Reveal sulla TV, in conformità alle policy di Google.',
      },
      {
        heading: '3. Gestione delle preferenze',
        body: 'Puoi cancellare o bloccare in ogni momento i dati locali dalle impostazioni del tuo browser; la disattivazione completa dello storage locale potrebbe tuttavia impedire il salvataggio delle sessioni e dell’account.',
      },
    ],
  },
  {
    id: 'api',
    title: 'YouTube IFrame API Policy & Servizi di Terze Parti',
    shortLabel: 'API Policy',
    updatedAt: 'Dicembre 2026',
    icon: Globe,
    sections: [
      {
        heading: '1. Conformità integrale YouTube IFrame Player API',
        body: 'SONGSHOT utilizza esclusivamente la YouTube IFrame Player API ufficiale per la riproduzione video. Il player ufficiale è montato sempre visibile, privo di filtri CSS oscuranti, privo di overlay coprenti e con dimensioni minime garantite di almeno 200×200 px. La schermata di gioco (TV) non monta alcun iframe YouTube durante la fase di indovinello e gli smartphone dei giocatori non montano mai alcun player né riproducono audio.',
      },
      {
        heading: '2. Accettazione dei Termini YouTube & Google',
        body: 'Utilizzando SONGSHOT, l’utente accetta integralmente i Termini di Servizio di YouTube (https://www.youtube.com/t/terms) e le Norme sulla Privacy di Google (https://policies.google.com/privacy). I video per cui il titolare dei diritti disabilita l’incorporamento (codici errore 101 e 150) vengono segnalati automaticamente e non vengono mai aggirati.',
      },
      {
        heading: '3. Chiavi API personali e sincronizzazione dispositivi',
        body: 'L’eventuale chiave YouTube Data API v3 inserita dall’utente rimane salvata esclusivamente sul browser locale. La sincronizzazione in tempo reale tra TV, Regia e smartphone dei giocatori trasmette esclusivamente eventi di gioco leggeri (stato round, buzzer, punteggi e sincronizzazione del Reveal).',
      },
    ],
  },
  {
    id: 'security',
    title: 'Sicurezza & Protezione Account',
    shortLabel: 'Sicurezza',
    updatedAt: 'Dicembre 2026',
    icon: Lock,
    sections: [
      {
        heading: '1. Protezione delle credenziali',
        body: 'Le password degli account e dell’area amministrativa non vengono mai salvate né trasmesse in chiaro: vengono protette tramite derivazione crittografica PBKDF2-SHA256 con sale casuale univoco per ogni profilo.',
      },
      {
        heading: '2. Difesa da accessi non autorizzati',
        body: 'Sono attivi controlli automatici contro tentativi ripetuti di accesso errato con blocco temporaneo progressivo, verifica di unicità per username ed email, PIN dedicato per la Regia, scadenza automatica delle sessioni amministrative e validazione rigorosa di tutti i dati inseriti dagli utenti.',
      },
      {
        heading: '3. Trasmissione cifrata e integrità',
        body: 'La pubblicazione su dominio prevede connessione cifrata HTTPS obbligatoria, header di sicurezza HTTP (Content-Security-Policy, protezione clickjacking e isolamento origine) e filtraggio automatico di immagini e testi per prevenire codice malevolo.',
      },
    ],
  },
  {
    id: 'copyright',
    title: 'Dichiarazione di Indipendenza, Marchi & Copyright',
    shortLabel: 'Diritti & Copyright',
    updatedAt: 'Dicembre 2026',
    icon: Copyright,
    sections: [
      {
        heading: '1. Proprietà intellettuale di SONGSHOT',
        body: 'Il nome “SONGSHOT”, l’interfaccia grafica, il design, i testi originali e il codice sorgente dell’applicazione sono protetti dalle vigenti normative sul diritto d’autore. © 2026 SONGSHOT — Tutti i diritti riservati.',
      },
      {
        heading: '2. Dichiarazione di indipendenza',
        body: 'SONGSHOT è un progetto indipendente e non è affiliato, sponsorizzato, autorizzato né collegato a terze parti, emittenti, produzioni televisive o altre piattaforme di intrattenimento.',
      },
      {
        heading: '3. Rispetto dei diritti musicali e assenza di hosting audio',
        body: 'Tutti i titoli, i testi, le registrazioni audio, i videoclip, le copertine e i nomi degli artisti appartengono ai rispettivi autori, interpreti, editori ed etichette discografiche. SONGSHOT non memorizza né trasmette alcun file audio: ogni riproduzione avviene direttamente tramite il player ufficiale incorporato di YouTube nel rispetto dei diritti dei creatori.',
      },
      {
        heading: '4. Segnalazioni e rimozioni',
        body: 'Per segnalazioni relative a contenuti, violazioni di diritti o sicurezza informatica è possibile contattare il titolare della piattaforma tramite i canali ufficiali del dominio.',
      },
    ],
  },
];

export function LegalFooter() {
  const { t } = useI18n();
  const [openDocId, setOpenDocId] = useState<LegalDocId | null>(null);
  const activeDoc = openDocId ? LEGAL_DOCS.find((d) => d.id === openDocId) ?? null : null;

  return (
    <>
      <footer className="mt-12 border-t border-white/10 bg-[#060416]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            {/* Brand & Legal Summary */}
            <div className="md:col-span-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2.5 max-w-md">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 via-fuchsia-500 to-indigo-600 flex items-center justify-center shadow">
                    <Music2 className="w-4 h-4 text-white" />
                  </div>
                  <span className="font-display text-lg font-black tracking-wide bg-gradient-to-r from-amber-300 via-fuchsia-300 to-cyan-300 bg-clip-text text-transparent">
                    SONGSHOT
                  </span>
                </div>
                <LanguageSelector direction="up" compact />
              </div>
              <p className="text-xs text-white/60 leading-relaxed max-w-md">{t('footer.summary')}</p>
            </div>

            {/* Policy Navigation Columns */}
            <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/80">
                  {t('footer.colLegal')}
                </div>
                <div className="flex flex-col items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenDocId('terms')}
                    className="text-white/60 hover:text-cyan-300 transition cursor-pointer"
                  >
                    {t('footer.terms')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenDocId('copyright')}
                    className="text-white/60 hover:text-cyan-300 transition cursor-pointer"
                  >
                    {t('footer.copyright')}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/80">
                  {t('footer.colPrivacy')}
                </div>
                <div className="flex flex-col items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenDocId('privacy')}
                    className="text-white/60 hover:text-cyan-300 transition cursor-pointer"
                  >
                    {t('footer.privacy')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenDocId('cookies')}
                    className="text-white/60 hover:text-cyan-300 transition cursor-pointer"
                  >
                    {t('footer.cookies')}
                  </button>
                </div>
              </div>

              <div className="space-y-2 col-span-2 sm:col-span-1">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/80">
                  {t('footer.colPlatform')}
                </div>
                <div className="flex flex-col items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOpenDocId('api')}
                    className="text-white/60 hover:text-cyan-300 transition cursor-pointer"
                  >
                    {t('footer.api')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenDocId('security')}
                    className="text-white/60 hover:text-cyan-300 transition cursor-pointer"
                  >
                    {t('footer.security')}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Copyright & Compliance Strip */}
          <div className="pt-4 border-t border-white/8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-white/45">
            <div>{t('footer.allRightsReserved', { year: new Date().getFullYear() })}</div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{t('footer.gdprBadge')}</span>
              <span>•</span>
              <span>{t('footer.storageBadge')}</span>
              <span>•</span>
              <span>{t('footer.youtubeBadge')}</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Interactive Legal Policy Reader Modal */}
      {activeDoc && (
        <div
          className="animate-modal-backdrop fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setOpenDocId(null)}
        >
          <div
            className="stage-card animate-modal-panel rounded-3xl p-5 sm:p-6 max-w-2xl w-full max-h-[88dvh] flex flex-col gap-4 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setOpenDocId(null)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
              title="Chiudi"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="pr-10 space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 border border-cyan-400/35 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-200">
                <activeDoc.icon className="w-3 h-3" /> Informativa Ufficiale • Aggiornata {activeDoc.updatedAt}
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-black text-white">{activeDoc.title}</h2>
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 shrink-0">
              {LEGAL_DOCS.map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => setOpenDocId(doc.id)}
                  className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                    doc.id === activeDoc.id
                      ? 'bg-fuchsia-600 text-white'
                      : 'bg-white/8 text-white/65 hover:bg-white/15 hover:text-white'
                  }`}
                >
                  {doc.shortLabel}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto pr-1 space-y-4">
              {activeDoc.sections.map((sec) => (
                <div key={sec.heading} className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-1.5">
                  <h3 className="text-sm font-extrabold text-white">{sec.heading}</h3>
                  <p className="text-xs text-white/75 leading-relaxed">{sec.body}</p>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-white/50">
              <span>© {new Date().getFullYear()} SONGSHOT</span>
              <button
                type="button"
                onClick={() => setOpenDocId(null)}
                className="rounded-xl bg-white/12 hover:bg-white/20 text-white font-bold px-4 py-1.5 text-xs cursor-pointer"
              >
                Chiudi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

# SARABANDA ONLINE 🎵⚡

Versione web del celebre gioco musicale televisivo **Sarabanda**, progettata per funzionare al 100% su **GitHub Pages** con uno schermo principale (PC/TV) e gli **smartphone come buzzer in tempo reale** (via WebRTC / PeerJS, senza server esterni né account).

## Funzionalità principali
- **Schermo TV / Host:** lobby con QR Code, equalizzatore animato, grafica da studio televisivo, anti-spoiler e rivelazione del videoclip YouTube a fine brano.
- **Smartphone Buzzer:** pulsante 3D reattivo con vibrazione, Screen Wake Lock, codice stanza/QR e riconnessione automatica.
- **Regia Mobile ("Modalità Enrico Papi"):** collega un secondo smartphone/tablet tramite QR + PIN a 4 cifre per vedere in segreto i titoli e comandare Play, Esatto, Errore, Rivela e 7x30.
- **Modalità Automatica (Quiz):** permette di giocare anche senza conduttore — chi si prenota sceglie la risposta tra 4 opzioni sullo smartphone entro 9 secondi!
- **Brani ibridi (MP3 locali + Link YouTube):**
  - Trascina i tuoi file audio locali (`.mp3`, `.wav`, `.m4a`, `.ogg`, `.flac`) nel browser (riprodotti localmente, mai caricati online).
  - Incolla uno o più link YouTube (con recupero automatico del titolo, supporto timestamp `?t=` e verifica automatica dei video bloccati).
  - Esporta e importa le tue scalette in formato `.json`.
- **Il Mitico 7x30:** 7 canzoni in 30 secondi, pulsante **PASSO** con ritorno ciclico sui brani saltati e pausa automatica del cronometro durante eventuale buffering YouTube.

## Pubblicazione su GitHub Pages
1. Fai `git push` del progetto sul ramo `main`.
2. Su GitHub apri **Settings → Pages**.
3. Alla voce **Build and deployment → Source** seleziona **GitHub Actions**.
4. Il workflow [deploy.yml](.github/workflows/deploy.yml) pubblicherà automaticamente la web app su:
   `https://<tuo-username>.github.io/SarabandaGameOnline/`

## Sviluppo locale
```bash
npm install
npm run dev
```

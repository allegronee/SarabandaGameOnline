# SONGSHOT 🎵⚡

Quiz musicale multiplayer in tempo reale per TV, Regia e smartphone — **100% conforme alla YouTube IFrame Player API**, senza download, estrazione audio né player nascosti.

## Architettura a 3 Client Sincronizzati
1. **Schermata Regia (Host — PC o Smartphone collegato alle casse):**
   - Unica sorgente audio durante i round tramite player ufficiale **YouTube IFrame API** sempre visibile e scoperto (`>= 200×200 px`).
   - Controlla Play esplicito (autoplay mobile compliant), Pausa, `seekTo`, velocità nativa (`0.5x`, `0.75x`, `1x`, `1.25x`, `1.5x`, `2x`), stop automatico preciso dopo `durationSeconds` (monitorato solo in stato `YT.PlayerState.PLAYING`), reset automatico a `1x` al Reveal e opzione *"Passa l'audio alla TV al Reveal"*.
   - Intercetta i codici errore `101` / `150` segnalando subito i video non incorporabili.
2. **Schermata di Gioco (TV / Maxischermo):**
   - Durante l'indovinello **non monta alcun iframe YouTube**: mostra solo equalizzatore animato, timer, prenotazioni e classifica live.
   - Al **Reveal** monta il player ufficiale YouTube completamente visibile e scoperto, sincronizzato a `currentTime` e muto di default (mentre la Regia prosegue l'audio senza interruzioni), oppure con audio attivo se il toggle Regia è abilitato.
3. **Schermata Giocatori (Smartphone):**
   - Nessun player YouTube e nessun audio: solo Buzzer 3D al millisecondo, Quiz Automatico, Modalità View e feedback live.

## Database & Metadati
- Vengono salvati esclusivamente metadati leggeri (`youtubeId`, `startTime`, `durationSeconds`, `playbackRate`, `title`, `artist`, `pointsMultiplier`). Nessun file audio o MP3 viene scaricato, elaborato o ospitato.

## Sviluppo locale
```bash
npm install
npm run dev
```

## Deploy & Dominio Personalizzato
Consulta la guida [DEPLOY_CUSTOM_DOMAIN.md](./DEPLOY_CUSTOM_DOMAIN.md) per la pubblicazione su dominio personalizzato con HTTPS, header di sicurezza e configurazione SPA.

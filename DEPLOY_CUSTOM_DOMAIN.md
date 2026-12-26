# Guida Pubblicazione su Dominio Personalizzato (Sarabanda Online)

Il progetto è già configurato con build relativa (`base: './'`), PWA (`manifest.webmanifest`), `robots.txt`, `404.html` SPA fallback e header di sicurezza (`public/_headers`) per funzionare **senza modifiche al codice** sia su **GitHub Pages** con dominio personalizzato che su **Cloudflare Pages / Netlify**.

---

## Opzione A — Dominio Personalizzato su GitHub Pages (Gratuito)

1. **Aggiungi il file `CNAME`**:
   - Crea il file `public/CNAME` contenente una sola riga con il tuo dominio (es. `sarabanda.tuodominio.it` oppure `tuodominio.it`).
   - Fai commit & push su `main`.
2. **Configura i record DNS** dal pannello del tuo registrar (Aruba, Cloudflare, Register, Namecheap, ecc.):
   - **Se usi un dominio root (`tuodominio.it`)**, imposta i 4 record `A`:
     - `185.199.108.153`
     - `185.199.109.153`
     - `185.199.110.153`
     - `185.199.111.153`
   - **Se usi un sottodominio (`play.tuodominio.it` o `www.tuodominio.it`)**, imposta un record `CNAME`:
     - Nome: `www` (o `play`) → Destinazione: `allegronee.github.io`
3. **Attiva HTTPS su GitHub**:
   - Vai su **Repository → Settings → Pages → Custom domain**, inserisci il dominio e spunta **Enforce HTTPS** (obbligatorio per WebCrypto PBKDF2, fotocamera selfie e PWA!).

---

## Opzione B — Cloudflare Pages (Consigliata per CDN globale + Security Headers)

1. Collega il repository GitHub su **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Imposta:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Collega il tuo dominio nella scheda **Custom domains**: Cloudflare genera automaticamente SSL, abilita la cache CDN globale e applica in automatico gli header di sicurezza in `public/_headers`.

---

## Checklist Sicurezza Pre-Lancio
- [x] Password account e Admin protette con **PBKDF2-SHA256 (120.000 iterazioni + salt CSPRNG 128-bit)** e confronto constant-time.
- [x] Nessuna password in chiaro nel bundle JavaScript (cambia la password Admin iniziale dal pannello **Admin → Cambia Password** appena vai online!).
- [x] Blocco anti brute-force su login utenti, console Admin e PIN Regia Mobile (max 5 tentativi).
- [x] Anti-spoofing sui messaggi Buzzer/Quiz (`playerId` verificato lato Host sulla connessione autenticata) e sanitizzazione anti-XSS di nomi e foto avatar.
- [x] Codici stanza e PIN generati con `crypto.getRandomValues()`.

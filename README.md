# Prenotazioni tavoli

Web app condivisa per gestire le prenotazioni del ristorante sulla cartina del locale.
Tutto lo staff vede gli stessi dati, aggiornati in tempo reale su smartphone, tablet e computer.

## Come si usa

- **Cartina**: è la schermata principale. Ogni tavolo è colorato:
  bianco/verde = libero, giallo = prenotato, rosso = occupato (clienti arrivati).
  Accanto al tavolo compaiono orario e persone della prenotazione e quella successiva
  (es. `20:30 · 4p` e `→22:00 · 2p`; `4p` = 4 persone). Un punto esclamativo rosso indica
  prenotazioni sovrapposte sullo stesso tavolo.
- **Orario**: la barra sotto la data mostra la situazione di *tutta la sera* oppure a un orario preciso
  (o *Adesso*): i colori dei tavoli cambiano di conseguenza.
- **Nuova prenotazione**: pulsante `+ Prenotazione` oppure tocca un tavolo. Servono solo
  persone, orario e tavolo; nome, note e "il tavolo si libera alle" sono facoltativi.
- **Sovrapposizioni**: scegliendo l'orario, i tavoli si colorano (verde libero, giallo già prenotato
  prima senza orario di uscita, rosso sovrapposto) e sotto compaiono le prenotazioni precedenti e
  successive del tavolo. Se c'è un possibile conflitto il pulsante diventa "Salva comunque": decide lo staff.
  L'app non inventa durate: se non è indicato quando un tavolo si libera, lo segnala e basta.
- **Modifica**: tocca una prenotazione (nella lista o dal tavolo) per cambiare orario, persone, tavolo,
  segnare *Arrivati* / *Tavolo liberato* o cancellarla (con "Annulla" per qualche secondo).
- **Prossime prenotazioni**: elenco di tutte le serate future con totali.
- Il pallino in alto a destra è verde quando l'app è collegata in tempo reale. Toccandolo si può
  scrivere il proprio nome (facoltativo), per sapere chi ha inserito o modificato una prenotazione.
- **Accesso**: non c'è password, basta il link. Chiunque abbia il link può vedere e modificare le
  prenotazioni: condividilo solo con lo staff. Il sito chiede ai motori di ricerca di non indicizzarlo.

Le serate vanno dalle 17:00 fino a notte: un orario dopo mezzanotte (es. 01:00) appartiene
alla serata del giorno prima.

## Tecnologie

- React + TypeScript + Tailwind CSS (Vite) per l'interfaccia
- Node.js + Express per il server, PostgreSQL per i dati
- Aggiornamenti in tempo reale con Server-Sent Events
- Deploy su Render (un web service + un database PostgreSQL)

La disposizione dei tavoli è in `shared/layout.ts`, la logica di orari e sovrapposizioni
in `shared/logic.ts` (usata sia dal server sia dall'app).

## Configurazione (variabili d'ambiente)

| Variabile        | Descrizione                                              |
| ---------------- | -------------------------------------------------------- |
| `DATABASE_URL`   | Connessione PostgreSQL                                   |
| `NODE_ENV`       | `production` su Render                                   |

## Sviluppo locale

```bash
npm install
# PostgreSQL locale su postgres://postgres:postgres@localhost:5432/tavoli (o imposta DATABASE_URL)
npm run dev          # app su http://localhost:5173
npm test             # test (richiede il database tavoli_test o TEST_DATABASE_URL)
npm run build && npm start
```

## Deploy su Render

- Build command: `npm ci --include=dev && npm run build`
- Start command: `npm start`
- Health check: `/healthz`

Le tabelle del database vengono create automaticamente all'avvio.

Ogni push sul branch `claude/modest-goldberg-y1ozis` viene pubblicato automaticamente da Render
(repository collegato a Render tramite l'app GitHub).

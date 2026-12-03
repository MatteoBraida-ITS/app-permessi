# App Permessi

Applicazione web full stack per la **richiesta e l'approvazione di permessi lavorativi**.
I dipendenti chiedono permessi (ferie, visite mediche, altri motivi); i responsabili li approvano o li rifiutano.

La traccia completa è in [`traccia-esame.md`](traccia-esame.md).

## Struttura del progetto

Il progetto è un monorepo: backend, database e frontend vivono nello stesso repository, in cartelle separate.

```
app-permessi/
├── docker-compose.yml     PostgreSQL + pgAdmin per lo sviluppo
├── compose.prod.yaml      tutta l'app in produzione (db, api, web, cloudflared)
├── traccia-esame.md       testo della prova
├── api/                   backend: REST API con Express 5 e driver pg
│   ├── server.js
│   ├── package.json
│   ├── Dockerfile         immagine dell'API per la produzione
│   ├── .env.example       variabili d'ambiente da copiare in .env
│   └── mock/
│       └── mock.http      richieste di prova per l'estensione REST Client
├── frontend/              React con Vite, Tailwind CSS, shadcn/ui e React Router
│   ├── vite.config.js     alias @ → src e proxy /api verso il backend
│   ├── Dockerfile         build del frontend e immagine nginx per la produzione
│   ├── nginx.conf         serve il frontend e inoltra /api all'API
│   └── src/
│       ├── main.jsx       avvia React dentro BrowserRouter
│       ├── App.jsx        elenco delle pagine (Routes)
│       ├── pages/         Login.jsx, Registrazione.jsx
│       └── components/ui/ componenti generati da shadcn/ui
├── db/
│   ├── schema.sql         creazione delle tabelle
│   ├── seed.sql           dati di test
│   └── pgadmin/
│       └── servers.json   connessione al database già configurata in pgAdmin
└── docs/
    └── query-seed-richieste.md   spiegazione passo per passo della query che inserisce le richieste
```

## Requisiti

- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- Node.js 20 o superiore
- [pnpm](https://pnpm.io/) per il frontend

## Avvio

### 1. Database

Dalla root del progetto:

```bash
docker compose up -d
```

Vengono avviati due servizi:

| Servizio   | Indirizzo             | Note                                            |
| ---------- | --------------------- | ----------------------------------------------- |
| PostgreSQL | `localhost:5432`      | database `permessi`, utente `utente_app`        |
| pgAdmin    | http://localhost:5050 | il server "permessi (Docker)" è già configurato |

I dati sono salvati nel volume Docker `pgdata`, non sul disco del computer.

Al **primo avvio**, quando il volume è vuoto, PostgreSQL esegue in automatico:

1. `db/schema.sql`: crea le tabelle
2. `db/seed.sql`: inserisce i dati di test

Agli avvii successivi gli script non vengono rieseguiti e i dati restano quelli del volume.

### 2. API

```bash
cd api
cp .env.example .env     # solo la prima volta, poi controlla i valori
npm install
npm run dev
```

Nel file `.env` imposta `JWT_SECRET` con una stringa casuale di almeno 32 caratteri,
altrimenti il server non parte. Per generarla:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

L'API risponde su http://localhost:3000. Per verificare la connessione al database:

```bash
curl http://localhost:3000/api/salute
```

### 3. Frontend

Con l'API già avviata, in un altro terminale:

```bash
cd frontend
pnpm install
pnpm dev
```

Il frontend risponde su http://localhost:5173. Vite inoltra all'API su `localhost:3000`
tutte le chiamate che iniziano con `/api` (il proxy è in `vite.config.js`),
quindi nel codice basta scrivere `fetch("/api/...")`.

| Indirizzo        | Pagina                                    |
| ---------------- | ----------------------------------------- |
| `/`              | reindirizza a `/login`                    |
| `/login`         | accesso: salva il token in `localStorage` |
| `/registrazione` | creazione di un nuovo account Dipendente  |

## Test dell'API con REST Client

Per provare l'API direttamente da VS Code si usa l'estensione **REST Client**.

### Installazione

1. In VS Code apri il pannello Estensioni (`Cmd+Shift+X` su macOS, `Ctrl+Shift+X` su Windows/Linux).
2. Cerca **REST Client** (autore Huachao Mao) e clicca **Installa**.

In alternativa, da terminale:

```bash
code --install-extension humao.rest-client
```

### Creare un file `.http`

Le richieste si scrivono in file con estensione `.http`, che vanno nella cartella `api/mock/`.
Esiste già [`api/mock/mock.http`](api/mock/mock.http) con il test di health.

Regole di base:

- `@nome = valore` definisce una variabile, che si usa poi con `{{nome}}`;
- `###` separa una richiesta dalla successiva;
- le righe che iniziano con `#` sono commenti;
- la prima riga di ogni richiesta è `METODO URL`, seguita dalle intestazioni;
- il corpo va dopo **una riga vuota**.

Esempio:

```http
@baseUrl = http://localhost:3000/api

### Health check
GET {{baseUrl}}/salute
Accept: application/json

### Login (il corpo JSON va dopo una riga vuota)
# @name login
POST {{baseUrl}}/utenti/login
Content-Type: application/json

{
  "email": "mario.rossi@azienda.example",
  "password": "Password123!"
}

### Richiesta autenticata: riusa il token restituito dal login
GET {{baseUrl}}/richieste
Authorization: Bearer {{login.response.body.token}}
```

Sopra ogni richiesta compare il link **Send Request**: cliccalo e la risposta si apre in un pannello a destra.
Con `# @name login` si dà un nome alla richiesta, così le richieste successive possono leggerne la risposta,
per esempio il token con `{{login.response.body.token}}`.

## Comandi utili

| Comando                                                       | Effetto                                      |
| ------------------------------------------------------------- | -------------------------------------------- |
| `docker compose up -d`                                        | avvia PostgreSQL e pgAdmin                   |
| `docker compose down`                                         | ferma i servizi, i dati restano nel volume   |
| `docker compose down -v`                                      | ferma i servizi e **cancella i dati**        |
| `docker compose down -v && docker compose up -d`              | ricrea il database da zero con schema e seed |
| `docker compose logs -f postgres`                             | mostra i log di PostgreSQL                   |
| `docker compose exec postgres psql -U utente_app -d permessi` | apre una console SQL sul database            |

## Deploy in produzione

In produzione tutta l'app gira in Docker con [`compose.prod.yaml`](compose.prod.yaml),
e un tunnel Cloudflare la rende raggiungibile da Internet senza aprire porte sul router.

```
Internet ──► Cloudflare ──► cloudflared ──► web (nginx :80) ──► api (Express :3000) ──► db (PostgreSQL)
                                              │
                                              └─ file statici del frontend (dist/)
```

| Servizio      | Immagine                                   | Compito                                                                                                                                  |
| ------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `db`          | `postgres:17-alpine`                       | database; nessuna porta esposta, è raggiungibile solo dagli altri container                                                              |
| `api`         | costruita da `api/Dockerfile`              | l'API, avviata con `node server.js`                                                                                                      |
| `web`         | costruita da `frontend/Dockerfile`         | compila il frontend con `pnpm build` e lo serve con nginx; inoltra `/api/` al container `api` (vedi `frontend/nginx.conf`); porta `8080` aperta solo sul server stesso (`127.0.0.1`) |
| `cloudflared` | `cloudflare/cloudflared`                   | apre il tunnel verso Cloudflare usando `TUNNEL_TOKEN`                                                                                    |

In `frontend/nginx.conf`, `try_files $uri $uri/ /index.html` fa rispondere `index.html` anche per percorsi
come `/registrazione` o `/home`: senza, ricaricando la pagina si otterrebbe un 404, perché quei percorsi
esistono solo in React Router e non come file sul server.

### Limite di tentativi su login e registrazione

L'app è pubblica, quindi `POST /api/utenti/login` e `POST /api/utenti/register` hanno un limite di richieste
per indirizzo IP, realizzato con il pacchetto [`express-rate-limit`](https://www.npmjs.com/package/express-rate-limit):

| Rotta                           | Limite                        | Cosa conta                                                    |
| ------------------------------- | ----------------------------- | ------------------------------------------------------------- |
| `POST /api/utenti/login`        | 10 richieste ogni 15 minuti   | solo i tentativi falliti (`skipSuccessfulRequests`)           |
| `POST /api/utenti/register`     | 10 richieste ogni 15 minuti   | tutte le richieste, anche le registrazioni riuscite           |

Superato il limite l'API risponde **429 Too Many Requests** con `{ errore: "..." }`. Ogni risposta ha l'header
`RateLimit` con i tentativi rimasti (`r=`) e i secondi alla fine della finestra (`t=`).

Per Express tutte le richieste arrivano dal container nginx, quindi l'IP del visitatore si legge dall'header
`CF-Connecting-IP`, che aggiunge Cloudflare (in locale manca e si usa `req.ip`). Quell'header è affidabile solo
se nessuno può raggiungere nginx senza passare dal tunnel: per questo in `compose.prod.yaml` la porta `8080`
è legata a `127.0.0.1`.

I contatori stanno in memoria: si azzerano a ogni riavvio dell'API. Va tenuto presente che in una rete
scolastica o aziendale molte persone escono con lo stesso IP pubblico e condividono quindi lo stesso contatore.

### File da creare sul server

Non sono nel repository (sono in `.gitignore`) e vanno scritti a mano sul server.

`.env` nella root, letto da `compose.prod.yaml`:

```
DB_USER=...
DB_PASSWORD=...        # lunga e casuale, diversa da quella di sviluppo
DB_NAME=permessi
TUNNEL_TOKEN=...       # dal pannello Cloudflare: Zero Trust → Networks → Tunnels
```

`api/.env`, letto dal container `api`:

```
DATABASE_URL=postgres://<DB_USER>:<DB_PASSWORD>@db:5432/<DB_NAME>
PORT=3000
JWT_SECRET=...         # nuovo, almeno 32 caratteri casuali, diverso da quello di sviluppo
JWT_EXPIRES_IN=1h
```

Nel `DATABASE_URL` l'host è `db`, il nome del servizio nel compose, e non `localhost`:
dentro un container `localhost` è il container stesso.

Nel pannello Cloudflare, l'hostname pubblico del tunnel deve puntare al servizio `http://web:80`.

### Primo avvio

```bash
docker compose -f compose.prod.yaml up -d --build
```

Al primo avvio il volume `pgdata` è vuoto, quindi PostgreSQL esegue `schema.sql` e `seed.sql`.
Gli utenti di test hanno quindi `Password123!`, che è scritta in questo README: **prima di condividere
l'indirizzo vanno cambiate le password**.

1. Genera l'hash bcrypt della nuova password, dalla cartella `api`:
   ```bash
   node -e "import('bcryptjs').then(async ({ default: b }) => console.log(await b.hash(process.argv[1], 12)))" 'NuovaPassword'
   ```
2. Apri psql nel container:
   ```bash
   docker compose -f compose.prod.yaml exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
   ```
3. Aggiorna gli utenti dentro una transazione e controlla quante righe cambiano prima del `COMMIT;`:
   ```sql
   BEGIN;
   UPDATE utenti SET password_hash = '<hash>'
   WHERE email IN ('laura.bianchi@azienda.example', 'marco.ferri@azienda.example');
   -- stessa cosa per i dipendenti
   COMMIT;
   ```

Se il volume viene ricreato (`down -v`), il seed rimette `Password123!` e la procedura va ripetuta.

### Aggiornare l'app

```bash
git pull
docker compose -f compose.prod.yaml up -d --build
```

Il database non viene toccato: `schema.sql` e `seed.sql` girano solo con il volume vuoto.
Una modifica allo schema va quindi applicata a mano con psql.

### Comandi utili in produzione

| Comando                                                  | Effetto                                       |
| -------------------------------------------------------- | --------------------------------------------- |
| `docker compose -f compose.prod.yaml ps`                 | stato dei container                           |
| `docker compose -f compose.prod.yaml logs -f api`        | log dell'API (una riga per chiamata)          |
| `docker compose -f compose.prod.yaml logs -f cloudflared` | log del tunnel                               |
| `docker compose -f compose.prod.yaml up -d --build api`  | ricostruisce e riavvia solo l'API             |
| `docker compose -f compose.prod.yaml down`               | ferma tutto, i dati restano nel volume        |

## Modello dei dati

| Tabella              | Contenuto                                                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `utenti`             | nome, cognome, email (unica, senza distinguere maiuscole), hash bcrypt della password, ruolo `Dipendente` o `Responsabile`                 |
| `categorie_permesso` | tipi di permesso (Ferie, Visita medica, ...)                                                                                               |
| `richieste_permesso` | date di inizio e fine, categoria, motivazione, stato `In attesa` / `Approvato` / `Rifiutato`, richiedente, data e autore della valutazione |

Il database fa rispettare alcune regole anche se l'API sbagliasse:

- la data di fine non può precedere la data di inizio;
- una richiesta in attesa non ha data di valutazione né responsabile;
- una richiesta approvata o rifiutata ha sempre una data di valutazione.

## Dati di test

Tutti gli utenti hanno la password **`Password123!`**, ma solo nel database locale:
nell'app pubblicata le password degli utenti di test sono diverse e non stanno nel repository.

| Utente                        | Ruolo        | Note                                              |
| ----------------------------- | ------------ | ------------------------------------------------- |
| laura.bianchi@azienda.example | Responsabile |                                                   |
| marco.ferri@azienda.example   | Responsabile |                                                   |
| mario.rossi@azienda.example   | Dipendente   | ha una richiesta a cavallo tra ottobre e novembre |
| giulia.verdi@azienda.example  | Dipendente   |                                                   |
| luca.esposito@azienda.example | Dipendente   |                                                   |
| sara.colombo@azienda.example  | Dipendente   |                                                   |
| paolo.ricci@azienda.example   | Dipendente   |                                                   |
| elena.marino@azienda.example  | Dipendente   | nessuna richiesta (elenco vuoto)                  |

Le 19 richieste vanno da settembre a dicembre 2026: 11 approvate, 5 in attesa e 3 rifiutate.
Ogni dipendente con richieste ne ha almeno una in attesa, quindi modificabile o eliminabile.

## Stato del progetto

- [x] Ambiente Docker con PostgreSQL e pgAdmin
- [x] Schema del database e dati di test
- [x] Registrazione (`POST /api/utenti/register`) e login con token JWT (`POST /api/utenti/login`)
- [x] Middleware `autentica` che verifica il token JWT, usato da `GET /api/utenti/me`
- [x] Middleware `richiediRuolo` / `soloResponsabili` per le rotte riservate ai responsabili, usato da `GET /api/richieste/da-approvare`
- [x] API delle categorie: `GET /api/categorie`
- [x] API delle richieste, lettura e creazione: `GET /api/richieste`, `GET /api/richieste/:id`, `GET /api/richieste/da-approvare` (solo responsabili), `POST /api/richieste` (con validazione dei campi)
- [x] API delle richieste, modifica ed eliminazione: `PUT /api/richieste/:id` (solo le proprie richieste in attesa), `DELETE /api/richieste/:id` (dipendente: solo le proprie in attesa; responsabile: anche quelle approvate)
- [x] API delle richieste, valutazione (solo responsabili): `PUT /api/richieste/:id/approva` e `PUT /api/richieste/:id/rifiuta`, che registrano anche la data della valutazione e il responsabile che l'ha fatta
- [x] API delle statistiche (solo responsabili): `GET /api/statistiche`, giorni approvati per dipendente e mese, con filtri facoltativi `?utente_id=` e `?mese=AAAA-MM`. Si contano i giorni di calendario, e una richiesta a cavallo di due mesi viene contata nel mese di inizio
- [x] Pulizia di `api/server.js`: tolte le rotte di esempio del playground (`/api/esempi/...`), gli esercizi non usati e la variabile `ESEMPI_VULNERABILI`
- [x] Strumento per il test dell'API: `api/mock/mock.http` con REST Client (health, registrazione, login, utente collegato, categorie, richieste)
- [x] Frontend, impostazione: Vite + React, Tailwind CSS, shadcn/ui, React Router, proxy `/api` verso il backend
- [x] Frontend, pagine di accesso: login (`/login`) e registrazione (`/registrazione`), con link dall'una all'altra
- [x] Frontend, area riservata: `RottaProtetta`, `Layout` con utente collegato e pulsante Esci, home divisa per ruolo
- [x] Frontend, dipendente: elenco delle proprie richieste, nuova richiesta (`/richieste/nuova`), eliminazione delle richieste in attesa con conferma
- [x] Frontend, responsabile: elenco delle richieste da approvare con approva e rifiuta (rifiuto con conferma)
- [ ] Frontend, dipendente: modifica delle richieste in attesa
- [x] Pagina delle statistiche per i responsabili nel frontend (requisito avanzato): `/statistiche`, tabella dei giorni approvati per dipendente e mese con filtri per mese e dipendente; link nell'header solo per i responsabili
- [x] Limite di tentativi su login e registrazione con `express-rate-limit` (429 dopo 10 richieste in 15 minuti, per IP)
- [x] Deployment: Docker Compose di produzione con nginx e Cloudflare Tunnel (vedi [Deploy in produzione](#deploy-in-produzione))

# CLAUDE.md

Monorepo dell'app d'esame **"Richiesta e approvazione di permessi lavorativi"**.
Rispondi sempre in **italiano**.

La traccia completa è in `traccia-esame.md`. Prima di modificare qualcosa leggi anche `README.md`, `api/server.js`, `db/schema.sql` e `db/seed.sql`.

## Struttura

- `docker-compose.yml` (root): `postgres:17` (container `app-permessi-postgres`, porta 5432) e `pgadmin4:9` (container `app-permessi-pgadmin`, http://localhost:5050, senza login, server "permessi (Docker)" già configurato da `db/pgadmin/servers.json`).
  - Database `permessi`, utente `utente_app`. I dati stanno nel volume Docker `pgdata`, non sul disco.
  - `db/schema.sql` (montato come `01_schema.sql`) e `db/seed.sql` (`02_seed.sql`) vengono eseguiti solo quando il volume è vuoto.
  - Per ripartire da zero: `docker compose down -v && docker compose up -d`.
- `compose.prod.yaml` (root): produzione, già online. Servizi `db` (`postgres:17-alpine`, nessuna porta esposta, monta `schema.sql` e `seed.sql`), `api` (`api/Dockerfile`, `node:22-alpine`, `node server.js`, `env_file: ./api/.env`), `web` (`frontend/Dockerfile`: build con pnpm, poi `nginx:alpine` con `frontend/nginx.conf`, porta `127.0.0.1:8080:80`, cioè raggiungibile solo dal server stesso) e `cloudflared` (Cloudflare Tunnel con `TUNNEL_TOKEN`).
  - `nginx.conf`: `location /api/` → `proxy_pass http://api:3000`; `location /` → `try_files $uri $uri/ /index.html` per le rotte di React Router.
  - Sul server ci sono due file non versionati: `.env` in root (`DB_USER`, `DB_PASSWORD`, `DB_NAME`, `TUNNEL_TOKEN`) e `api/.env` con `DATABASE_URL` verso l'host `db`. Il server non è accessibile da qui: i comandi li esegue l'utente.
  - Nel database di produzione le password di tutti gli utenti del seed (e di un utente di prova dell'utente) sono state cambiate il 2026-12-01 con `UPDATE` in psql: lì `Password123!` non vale più. Le password nuove non stanno nel repository. La procedura è nella sezione "Deploy in produzione" del `README.md`.
  - psql in produzione: `docker compose -f compose.prod.yaml exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'`. Il 2026-12-02 l'utente `responsabile.test@azienda.example` (id 11) è stato promosso a `Responsabile` con `UPDATE` (dall'app non ci si può registrare come responsabile).
  - Il 2026-12-02 l'utente ha fatto un backup con `pg_dump` (dal container `db`, redirezione su file): sta nella home del server come `~/backup-permessi-2026-12-02.sql`, con una copia sul Mac. Contiene gli hash delle password: mai nel repository.
  - Le modifiche allo schema non arrivano in produzione col deploy (lo schema gira solo a volume vuoto): vanno applicate a mano con `ALTER TABLE` in psql.
- `api/`: backend Express 5 in ESM, Node 26 sul Mac dell'utente (vedi problemi aperti), con `pg`, `bcryptjs` (costo 12), `jsonwebtoken` ed `express-rate-limit` (8.x). Le dipendenze si installano con **pnpm** (`pnpm-lock.yaml`, il Dockerfile usa `--frozen-lockfile`). Si avvia con `cd api && npm run dev` (`node --watch --env-file=.env`), porta 3000.
  - In `api/.env` ci sono `DATABASE_URL` (…/permessi), `PORT`, `JWT_SECRET` (minimo 32 caratteri, altrimenti il server non parte) e `JWT_EXPIRES_IN=1h`. `api/.env.example` è allineato.
- `api/mock/mock.http`: richieste per l'estensione REST Client di VS Code (`humao.rest-client`).
  - Variabili (`@baseUrl`, `@email`, `@password`, `@token`) tutte in testa: niente righe tra il corpo di una richiesta e il `###` successivo, perché REST Client le spedirebbe nel corpo. `@email` e `@password` al momento non sono usate da nessuna richiesta.
  - Contiene health, register (email con `{{$timestamp}}`), login (`# @name login`, con `mario.rossi`, poi `@token = {{login.response.body.token}}`), `/utenti/me` con e senza token, categorie, richieste (elenco, dettaglio, da approvare, crea, modifica, elimina) e statistiche (tutte, per mese, per dipendente).
- `frontend/`: React 19 (JS) con Vite 8, Tailwind CSS v4, shadcn/ui (button, input, label, card, table, badge, select, alert-dialog) e `react-router` 8.5 in modalità dichiarativa. Si usa **pnpm**. Si avvia con `cd frontend && pnpm dev`, porta 5173.
  - Alias `@` → `src` (`vite.config.js` e `jsconfig.json`). Proxy `/api` → `http://localhost:3000`, quindi le `fetch` usano percorsi relativi (`/api/...`).
  - `main.jsx` avvolge `<App />` in `BrowserRouter`. `App.jsx` contiene `Routes`: `/` → `Navigate` a `/login`, `/login`, `/registrazione` e una rotta genitore senza `path` con `element={<RottaProtetta><Layout /></RottaProtetta>}`, che contiene `/home` → `pages/Home.jsx`, `/richieste/nuova` → `pages/NuovaRichiesta.jsx` e `/richieste/:id/modifica` → `pages/ModificaRichiesta.jsx`.
  - `components/RottaProtetta.jsx`: riceve `children`; se in `localStorage` non c'è `token` restituisce `<Navigate to="/login" replace />`, altrimenti `children`. Non verifica la validità del token (lo fa il `Layout`).
  - `components/Layout.jsx`: in un `useEffect` (`[navigate]`) chiama `GET /api/utenti/me` con `Authorization: Bearer`. Con 200 salva l'utente nello stato `utente`, con 401 cancella il token e fa `navigate("/login", { replace: true })`, con altri errori mostra `dati.errore`. Header (`flex justify-between border-b px-4 sm:px-6 py-3 gap-2`) con due gruppi: a sinistra titolo e `<nav>` con `<Link to="/home">` (in un `div` con `gap-3`), a destra nome e cognome (`hidden sm:inline`, nascosto su mobile) e pulsante Esci `variant="outline"` (stessa logica del 401). Sotto, `<main className="mx-auto max-w-5xl p-4 sm:p-6">` con l'eventuale errore e `{utente ? <Outlet context={utente} /> : <p>Caricamento...</p>}`: le pagine figlie ricevono sempre un utente valido con `useOutletContext()`.
  - `pages/Home.jsx`: legge l'utente con `useOutletContext()` e restituisce `components/DashboardResponsabile.jsx` o `components/DashboardDipendente.jsx` in base a `utente.ruolo`.
  - `lib/fetchConToken.js`: `fetchConToken(percorso, opzioni = {})` fa la `fetch` con `Content-Type: application/json` e `Authorization: Bearer`; con 401 cancella il token e fa `window.location.replace("/login")`. Restituisce la `response`. Non va usata in login e registrazione.
  - `components/DashboardDipendente.jsx`: carica `GET /api/richieste` con `fetchConToken` in un `useEffect`. Se c'è `errore` restituisce solo il messaggio (unico `return` anticipato), altrimenti titolo e pulsante "Nuova richiesta" (`navigate("/richieste/nuova")`) sempre visibili, poi `<RiepilogoRichieste richieste={richieste} />` (fuori dal ternario, quindi visibile anche con zero richieste) e sotto, con un ternario, "Nessuna richiesta" oppure una `Card` con la `Table` di shadcn (Dal, Al, Categoria, Motivazione, Stato) con `richieste.map` e `key={r.richiesta_id}`. Lo stato è un `Badge` colorato con l'oggetto `coloriStato` (mancano le varianti `dark:`).
    - Per le richieste "In attesa", in un `div` con `flex gap-2`, ci sono il pulsante "Modifica" (`variant="outline" size="xs"`, `navigate` verso `/richieste/${r.richiesta_id}/modifica` con un template literal) e un `AlertDialog` di shadcn (Base UI): `AlertDialogTrigger` con `render={<Button variant="destructive" size="xs" />}`, `AlertDialogAction` (già un `Button`, quindi `variant` diretto, niente `render`) con `onClick` che chiama `eliminaRichiesta(id)`. Questa fa `DELETE /api/richieste/${id}` con `fetchConToken` e con il successo toglie la riga con `setRichieste(richieste.filter(...))`; gli errori usano `setErrore` (sostituisce tutta la dashboard).
  - `components/RiepilogoRichieste.jsx`: riceve la prop `richieste` e calcola tre valori derivati (niente `useState`) con `filter(...).length` per "In attesa", "Approvato" e "Rifiutato". Restituisce una `Card` (`mb-4`) con `CardContent` `grid grid-cols-3 divide-x text-center`: tre `div` `flex flex-col` con il numero (`text-2xl font-semibold`, ambra/verde/rosso, senza varianti `dark:`) e sotto l'etichetta (`text-sm`). Usato da tutte e due le dashboard; importato con `"./RiepilogoRichieste"` invece che con `@/components/...`.
  - `components/DashboardResponsabile.jsx`: carica `GET /api/richieste/da-approvare` (stato `richieste`, per la tabella) e, nello stesso `useEffect`, `GET /api/richieste` (stato `tutteRichieste`: per il responsabile sono tutte le richieste dell'azienda), passato a `<RiepilogoRichieste richieste={tutteRichieste} />` sotto il titolo e fuori dal ternario. `Table` con Richiedente, Richiesta il (`toLocaleDateString("it-IT")`), Dal, Al, Categoria, Motivazione, Azioni. `valutazioneRichiesta(id, azione)` fa `PUT /api/richieste/${id}/${azione}` (`"approva"` o `"rifiuta"`) e con il successo toglie la riga da `richieste` con `filter` e aggiorna `tutteRichieste` con un `map` che sostituisce la richiesta con `{ ...r, stato: nuovoStato }` (`"Approvato"` o `"Rifiutato"` in base ad `azione`), così la card si aggiorna senza ricaricare. "Approva" è un `Button` verde con `onClick` diretto, "Rifiuta" apre un `AlertDialog` (senza condizioni sullo stato, perché `da-approvare` restituisce solo richieste "In attesa"); i due pulsanti sono in un `div` con `gap-4`. Errori con `setErrore` (sostituisce la dashboard). Facoltativi ancora da fare: `flex-wrap gap-2` sulla riga del titolo, date Dal/Al in formato italiano (`split("-").reverse().join("/")`, non `new Date(...)`).
  - Mobile: le tabelle delle due dashboard scorrono in orizzontale (scelta dell'utente: non si nascondono colonne). Nella dashboard del dipendente badge di stato ed Elimina sono in un `div` con `gap-6`.
  - `index.html`: `<title>App-Permessi</title>` (nome della scheda e dell'icona sulla schermata Home del telefono). Nell'`<head>` uno script classico (prima di React, così la pagina non lampeggia) legge `localStorage.getItem("tema")` (`"scuro"` | `"chiaro"`, se manca usa `prefers-color-scheme`) e fa `classList.toggle("dark", ...)` su `<html>`. Le sue `const` sono globali (suggerito di racchiuderle tra `{ }`, non fatto).
  - `components/PulsanteTema.jsx`: `Button` `variant="outline" size="icon"` con `Sun`/`Moon` di `lucide-react` e `aria-label`. Lo stato `scuro` parte da `document.documentElement.classList.contains("dark")`; `cambiaTema` fa `classList.toggle`, salva `"scuro"`/`"chiaro"` in `localStorage` (chiave `tema`) e `setScuro`. Sta nell'header del `Layout` prima di Esci (quindi non c'è in Login e Registrazione).
  - Tema: in `src/index.css` il primario non è più il grigio del tema `neutral` ma il blu di Tailwind (`--primary: oklch(0.546 0.245 262.881)` in `:root`, `oklch(0.623 0.214 259.815)` in `.dark`, testo chiaro in entrambi; anche `--ring` è blu). Il file è stato riformattato da Prettier (rientro di 2 spazi), quindi tutti i pulsanti senza `variant` sono blu. Verde e rosso restano per Approva ed Elimina/Rifiuta.
  - `pages/NuovaRichiesta.jsx`: in un `useEffect` carica `GET /api/categorie` nello stato `categorie`. Form in una `Card` con due `Input type="date"` (`required`, la data di fine ha `min={dataInizio}`), la `Select` di shadcn (Base UI) e la motivazione (`Input` con `required` e `maxLength={500}`).
    - La `Select` è controllata: `value={categoria}` (parte da `null`, così compare il `placeholder` di `SelectValue`), `onValueChange={setCategoria}`, `required` e `items={categorieFormattate}` (array `{ value, label }` ricavato da `categorie`, serve a mostrare la descrizione invece dell'id). Un `SelectItem` per categoria con `key` e `value` = `categoria_id`.
    - `POST /api/richieste` con `fetchConToken` e corpo `{ data_inizio, data_fine, categoria_id: Number(categoria), motivazione }`. Con il successo imposta `successo`, che apre un `AlertDialog` **controllato** (`open={successo}`, senza trigger) sopra il form oscurato: `AlertDialogMedia` verde (colori su `Media`, non sull'icona) con `CircleCheckBig`, titolo "Richiesta creata!", senza `Description`. Nel footer `AlertDialogAction` "Torna alla home" (`navigate("/home")`) e poi `AlertDialogCancel` "Nuova richiesta" (ordine scelto dall'utente, opposto a quello di Elimina).
    - `AlertDialogAction` è un semplice `Button` e non chiude il dialog; `AlertDialogCancel` sì. `onOpenChange={(aperto) => { if (!aperto) ricomincia(); }}`: sia "Nuova richiesta" sia Esc chiamano `ricomincia` (azzera i campi e `successo`, non `categorie`), così il form non resta compilato e non si creano richieste doppie. Il clic fuori non chiude il dialog.
  - `pages/ModificaRichiesta.jsx`: copia di `NuovaRichiesta.jsx` (scelta dell'utente: pagina separata, non un componente unico per creare e modificare). Legge `id` con `useParams()`; in un `useEffect` (`[id]`) carica le categorie e `GET /api/richieste/${id}`, con cui riempie `dataInizio`, `dataFine`, `categoria` (`categoria_id`), `motivazione` e `stato`.
    - Se `stato` è valorizzato e diverso da "In attesa" mostra solo "Puoi modificare solo le richieste in attesa" (serve per l'URL scritto a mano o per lo stato cambiato nel frattempo; il controllo vero è nel `PUT` dell'API).
    - Invio con `PUT /api/richieste/${id}`, stesso corpo del POST. Con il successo si apre lo stesso `AlertDialog` controllato di `NuovaRichiesta` (titolo "Richiesta modificata!", solo `AlertDialogAction` "Torna alla home"), con `onOpenChange` che alla chiusura (Esc) fa `navigate("/home")`. Gli errori (anche 404 al caricamento) compaiono sotto il form.
  - `pages/Statistiche.jsx` (rotta `/statistiche`, dentro la rotta genitore protetta): due `useEffect`. Il primo (`[]`) chiama `GET /api/statistiche` senza filtri e ricava `dipendenti` (`{ value: utente_id, label: richiedente }`, senza ripetizioni con `some`; compaiono solo i dipendenti con almeno un giorno approvato). Il secondo (`[mese, dipendente]`) costruisce la query string con `URLSearchParams` e riempie `statistiche`. Filtri: `Input type="month"` (`w-48`), `Select` controllata (`value` = id, `items={dipendenti}`, placeholder "Tutti i dipendenti", senza `required`) e "Azzera filtri". `Table` Richiedente/Mese (`split("-").reverse().join("/")`)/Giorni con `key` `${utente_id}-${mese}`; se vuota "Nessun dato per i filtri scelti". Errori con `setErrore` (sostituisce la pagina). Il link "Statistiche" sta nella `<nav>` del `Layout` solo se `utente?.ruolo === "Responsabile"`. La pagina legge l'utente con `useOutletContext()`: se non è responsabile i due `useEffect` escono subito (`if (utente.ruolo !== "Responsabile") return;`, dipendenze con `utente`) e, dopo gli hook, restituisce "Pagina riservata ai responsabili".
  - Componenti shadcn installati: button, input, label, card, table, badge, select, alert-dialog. Il pacchetto `cn` usato dai componenti in `components/ui/` è quello ufficiale di shadcn.
  - `pages/Login.jsx`: `POST /api/utenti/login`, salva il token in `localStorage` (chiave `token`) e poi `navigate("/home")` con `useNavigate`.
  - `pages/Registrazione.jsx`: `POST /api/utenti/register`. Controlli lato client: `required`, `maxLength`, password di almeno 8 caratteri, conferma password. In caso di successo mostra una card con un pulsante che usa `useNavigate` per andare a `/login`.
  - Gli errori dell'API si mostrano con `dati.errore`. ESLint segnala 4 errori nei file generati da shadcn in `components/ui/`: non vanno toccati.
- `docs/`: spiegazioni per gli studenti, che conoscono le basi dei database.
  - `query-seed-richieste.md` spiega passo per passo l'`INSERT ... SELECT` delle richieste in `db/seed.sql`. Se cambi quella query, aggiorna anche questo file.
- `.gitignore` in root: `node_modules/`, `.env`.

## Database (`db/schema.sql`)

- `utenti`: `utente_id`, `nome`, `cognome`, `email` (`UNIQUE`, distingue maiuscole e minuscole), `password_hash`, `ruolo` (`Dipendente` | `Responsabile`, default `Dipendente`), `data_creazione`.
- `categorie_permesso`: `categoria_id`, `descrizione` (unica).
- `richieste_permesso`: `richiesta_id`, `data_richiesta`, `data_inizio`, `data_fine`, `categoria_id`, `motivazione` (`VARCHAR(500)`, non vuota dopo `btrim`), `stato` (`In attesa` | `Approvato` | `Rifiutato`), `utente_id`, `data_valutazione`, `utente_valutazione_id`.
  - Vincoli CHECK: `data_fine >= data_inizio`; "In attesa" ⇔ nessuna valutazione; Approvato/Rifiutato ⇒ `data_valutazione` presente.
- Seed: 8 utenti, tutti con password `Password123!` (solo in locale: in produzione sono state cambiate).
  - Responsabili: `laura.bianchi@azienda.example`, `marco.ferri@azienda.example`.
  - Dipendenti: `mario.rossi`, `giulia.verdi`, `luca.esposito`, `sara.colombo`, `paolo.ricci`, `elena.marino` (quest'ultima senza richieste), tutti `@azienda.example`.
  - 5 categorie; 19 richieste da settembre a dicembre 2026 (11 approvate, 5 in attesa, 3 rifiutate), tra cui una dal 29/10 al 03/11, a cavallo di due mesi.

## API già presenti (`api/server.js`)

- In testa, `pg.types.setTypeParser(pg.types.builtins.DATE, (valore) => valore)`: le colonne `DATE` (`data_inizio`, `data_fine`, `data_valutazione`) arrivano come stringhe `"AAAA-MM-GG"`. I `TIMESTAMPTZ` (`data_richiesta`, `data_creazione`) restano `Date` e vengono serializzati in UTC (`"2026-11-02T16:45:00.000Z"`): nel frontend vanno formattati, ad esempio con `toLocaleDateString("it-IT")`.
- `GET /api/salute`: `SELECT 1` sul database, risponde `{ database: "raggiungibileee" }` oppure `"anomalo"`.
- Middleware `logChiamate`, registrato prima di `express.json()`: una riga per chiamata con data, metodo, percorso, stato, durata e utente. Non registra mai query string, corpo o header.
- Middleware `autentica`: legge `Authorization: Bearer`, verifica il token (solo HS256) e imposta `req.utente = { id, ruolo }`. Altrimenti 401 ("Token mancante" / "Token scaduto" / "Token non valido") con `WWW-Authenticate`.
- `richiediRuolo(...ruoli)` e `soloResponsabili`: da usare dopo `autentica`; 403 se il ruolo non è ammesso, 401 se manca `req.utente`.
- Limitatori `limiteLogin` e `limiteRegistrazione` (`rateLimit` di `express-rate-limit`), dichiarati dopo `soloResponsabili` e messi come middleware sulle due rotte. Entrambi 10 richieste ogni 15 minuti per IP; il login ha `skipSuccessfulRequests: true` (conta solo i falliti), la registrazione conta tutto. `keyGenerator: (req) => ipKeyGenerator(req.get("CF-Connecting-IP") ?? req.ip)`: in produzione l'IP vero arriva da Cloudflare, in locale si usa `req.ip`. Oltre il limite: 429 `{ errore }` e header `RateLimit`. Contatori in memoria. Provato il 2026-12-02: 5 login falliti → 401, il sesto → 429 (con limite 5).
- `POST /api/utenti/register`: `{ nome, cognome, email, password }`, validati. Il ruolo non viene mai preso dal client. Risponde 201 `{ id, nome, cognome, email, ruolo }`, 409 se l'email esiste già.
- `POST /api/utenti/login`: cerca con `lower(email) = lower($1)`. Risponde 200 `{ token, utente: { id, email, ruolo } }`, 401 "Credenziali non valide". Il payload JWT è `{ sub, ruolo }`.
- `GET /api/utenti/me` (autenticata): `{ id, nome, cognome, email, ruolo }`.
- `GET /api/categorie` (autenticata): array `[{ categoria_id, descrizione }]` ordinato per `descrizione`.
- `GET /api/richieste` (dipendente: solo le proprie), `GET /api/richieste/:id` (restituisce anche `categoria_id`, aggiunto il 2026-12-02 per la pagina di modifica), `GET /api/richieste/da-approvare` (`autentica` + `soloResponsabili`).
- `POST /api/richieste` (autenticata), scritta dall'utente passo per passo: `{ data_inizio, data_fine, categoria_id, motivazione }`.
  - Valida motivazione (stringa, `trim()` non vuoto, massimo 500 caratteri dopo il `trim()`; si salva `motivazionePulita`), `categoria_id` (intero > 0), date (stringhe `AAAA-MM-GG`, `data_fine >= data_inizio`).
  - Nel `catch`: `23503` (categoria inesistente) e `22008` (data inesistente) → 400, il resto `throw err`.
  - `utente_id` preso dal token. Risponde 201 `{ richiesta_id, data_inizio, data_fine, motivazione, stato }`.
- `PUT /api/richieste/:id` (autenticata): stesso corpo e stesse validazioni del POST.
  - Prima legge la richiesta: 404 se non esiste, 403 se non è dell'utente collegato (vale anche per i responsabili), 400 se non è "In attesa".
  - `params` dell'`UPDATE` viene costruito solo dopo tutte le validazioni, con le variabili destrutturate e `motivazionePulita` (corretto il 2026-12-02: prima usava `req.body.motivazione` senza `trim()`). Provato: `"   ferie   "` → salvato `"ferie"`, 501 caratteri → 400, 490 + 100 spazi → 200.
  - Risponde 200 con la riga aggiornata `{ richiesta_id, data_inizio, data_fine, motivazione, stato }`. `23503` e `22008` → 400.
- `DELETE /api/richieste/:id` (autenticata): 404 se non esiste.
  - Dipendente: solo le proprie (altrimenti 403) e solo "In attesa" (altrimenti 400).
  - Responsabile: qualsiasi richiesta "In attesa" o "Approvata". 400 se è "Rifiutata".
  - Risponde 200 `{ Successo: "Richiesta eliminata correttamente" }`.
- `PUT /api/richieste/:id/approva` e `PUT /api/richieste/:id/rifiuta` (`autentica` + `soloResponsabili`): 404 se non esiste, 400 se non è "In attesa". Altrimenti impostano `stato`, `data_valutazione = CURRENT_DATE` e `utente_valutazione_id` (dal token), e rispondono 200 `{ Successo: "Richiesta approvata" }` / `{ Successo: "Richiesta rifiutata" }`.
- `GET /api/statistiche` (`autentica` + `soloResponsabili`): richieste approvate raggruppate per dipendente e mese.
  - Filtri facoltativi in query string: `utente_id` e `mese` (`AAAA-MM`). Le query restano parametrizzate: la stringa SQL viene costruita con `$1`, `$2`… in base a quanti filtri ci sono.
  - Risponde `[{ richiedente, utente_id, giorni, mese }]`, dove `richiedente` è "nome cognome" e `giorni` arriva come stringa (`SUM` restituisce un `bigint`). Raggruppa anche per `r.utente_id` (gli omonimi restano separati) e ordina con `ORDER BY mese, richiedente` (aggiunti il 2026-12-03 per la pagina delle statistiche; provato: tutte, `utente_id=3`, `mese=2026-10` → 200).
  - Scelte fatte: si contano i **giorni di calendario** (`data_fine - data_inizio + 1`). Una richiesta a cavallo di due mesi viene contata tutta nel **mese di `data_inizio`**.
- Il 2026-12-01 l'utente ha tolto i resti del vecchio playground: tutte le rotte `/api/esempi/...` (hash, verifica, ricerca sicura e vulnerabile), gli ESERCIZI 1, 2 e 5 (`GET /api/utenti`, `/api/utenti/:id`, `/api/utenti/conteggio`), `hashMd5`, `hashSha256`, l'import di `crypto` e `ESEMPI_VULNERABILI`. Restano i commenti "ESERCIZIO 3" ed "ESERCIZIO 4" sopra register e login. Il messaggio di avvio è "API dei permessi in ascolto sulla porta …".

## Regole di lavoro

- Niente `HASH_FITTIZIO`: il login risponde subito 401 se l'email non esiste. È una scelta dell'utente, non riproporla.
- Query sempre parametrizzate, mai `SELECT *`, mai password, hash o token nei log o nelle risposte.
- Validazione server-side di ogni input.
- Le rotte con un percorso fisso (es. `/da-approvare`, `/me`) vanno dichiarate prima di quelle con parametro (`/:id`).
- Quando fai test, non fermare il `npm run dev` dell'utente: usa un'istanza temporanea con `PORT=3001` e poi chiudila. Se crei dati di prova nel database, cancellali alla fine.
- Quando aggiungi endpoint, aggiorna `api/mock/mock.http` e la sezione "Stato del progetto" del `README.md`. Tieni aggiornato anche questo file.
- Se trovi problemi fuori dal compito, segnalali senza correggerli.
- App didattica per la simulazione dell'esame di Stato: usa solo ciò che è stato fatto a lezione. Niente `CREATE INDEX` nello schema (scelta dell'utente); va bene che l'app non sia perfetta.
- Non fare commit se l'utente non lo chiede.
- **Frontend: il codice lo scrive l'utente.** Spiega i passi, al massimo con frammenti brevi, e rileggi il codice quando te lo chiede. Non creare né modificare file in `frontend/`.
- Quando l'utente scrive "aiutami a sistemare/fare X", anche per backend o configurazione, vuole fare lui le modifiche: guidalo e non toccare i file. Modificali solo se lo chiede esplicitamente ("aggiorna tu", "fallo tu").
- L'app è pubblica: prima di proporre modifiche pensa anche a chi la usa da Internet (rotte non autenticate, dati di test, costo di bcrypt).

## Problemi aperti (segnalati, non ancora corretti)

- `/api/salute` restituisce `"raggiungibileee"`: chiedi all'utente se è un refuso.
- Il gestore degli errori fa `console.error(err)`: un errore di PostgreSQL può contenere l'email nel campo `detail`.
- bcrypt usa solo i primi 72 byte della password e non c'è un limite massimo di lunghezza.
- I limitatori di tentativi non hanno commenti e ripetono due volte lo stesso `keyGenerator`.
- Versioni di Node diverse: Node 26.9 sul Mac dell'utente, `node:22-alpine` nei Dockerfile, "Node 20 o superiore" nei requisiti del `README.md`.
- Manca `pool.on("error", ...)`: se PostgreSQL chiude una connessione inattiva (es. riavvio del container `db`), l'evento non gestito fa terminare Node. In produzione `restart: unless-stopped` lo riavvia, ma l'API resta giù qualche secondo.
- `POST /api/richieste` non ha un limitatore: un utente collegato può creare richieste a raffica (riempire il database). Proposto un `rateLimit` come per login e registrazione, non ancora fatto.
- `db/schema.sql`: dopo `VARCHAR(500)` nella colonna `motivazione` ci sono spazi in più che rompono l'allineamento.
- `api/mock/mock.http` non ha una richiesta con motivazione oltre i 500 caratteri (l'utente ha scelto di rimandarla).
- Produzione: dopo il deploy del limite sulla motivazione va eseguito a mano `ALTER TABLE richieste_permesso ALTER COLUMN motivazione TYPE VARCHAR(500);` (prima controllare `SELECT max(char_length(motivazione)) FROM richieste_permesso;`). In locale è già fatto.
- Nel `README.md` l'albero di "Struttura del progetto" elenca in `pages/` solo `Login.jsx` e `Registrazione.jsx`.
- Il commento di `logChiamate` cita ancora `?testo=...` come esempio, ma quella rotta non esiste più.
- `:id` non viene validato in `PUT`, `DELETE`, `approva` e `rifiuta`: con `/api/richieste/abc` PostgreSQL dà `22P02` e l'API risponde 500. Lo stesso succede in `/api/statistiche?utente_id=abc`.
- Le risposte di successo usano la chiave `Successo` con la maiuscola, mentre gli errori usano `errore`. Nel codice ci sono anche variabili assegnate e mai usate (`risposta`, `risultato`).
- `api/mock/mock.http` non ha ancora le richieste per `approva` e `rifiuta`.
- `GET /api/richieste/da-approvare` non ha `ORDER BY`: l'ordine delle richieste nella dashboard del responsabile non è garantito.
- Nelle due dashboard, prima che arrivino i dati compare per un attimo il messaggio di elenco vuoto (manca uno stato di caricamento).
- Tema scuro: in `index.css` manca `color-scheme: dark;` dentro `.dark { ... }` (il calendario degli `input type="date"` resta chiaro). Mancano le varianti `dark:` per `coloriStato`, i numeri di `RiepilogoRichieste` e il pulsante verde Approva.

## Prossimi passi (dalla traccia)

1. ~~`GET /api/categorie`~~ (fatto).
2. ~~CRUD su `/api/richieste`~~ (fatto).
3. ~~`da-approvare`, `approva`, `rifiuta`~~ (fatto).
4. ~~Endpoint delle statistiche~~ (fatto: giorni di calendario, richieste a cavallo di due mesi contate nel mese di inizio).
5. Frontend CSR: login, registrazione, `RottaProtetta`, `Layout`, `Home` divisa per ruolo e form di `NuovaRichiesta.jsx` fatti. Eliminazione e modifica (`ModificaRichiesta.jsx`) delle richieste "In attesa" in `DashboardDipendente` e approva/rifiuta in `DashboardResponsabile` fatte. Card di riepilogo per stato (`RiepilogoRichieste`) in tutte e due le dashboard fatta (extra, non sostituisce le statistiche della traccia). Pagina delle statistiche (solo responsabili) fatta con tabella e filtri. Piano seguito: (1) ~~aggiungere `utente_id` a `SELECT` e `GROUP BY` di `/api/statistiche` e un `ORDER BY`~~ (fatto); (2) rotta `/statistiche` (fatta) e link nell'header solo per i responsabili, più il controllo del ruolo nella pagina (fatti); (3) ~~pagina con tabella Dipendente/Mese/Giorni e filtri (`Input type="month"`, `Select` dei dipendenti) che rifanno la fetch con la query string~~ (fatta); (4) grafico facoltativo. Poi, facoltativo, il limitatore su `POST /api/richieste`.
6. ~~Deployment~~ (fatto: `compose.prod.yaml` con nginx e Cloudflare Tunnel, documentato nel `README.md`). Dopo ogni modifica, sul server servono `git pull` e `docker compose -f compose.prod.yaml up -d --build`.
7. Eventuale Swagger.

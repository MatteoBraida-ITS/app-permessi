import express from "express";
import bcrypt from "bcryptjs";
import pg from "pg";
import jwt from "jsonwebtoken";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";

const { Pool } = pg;

// Le colonne DATE arrivano come stringhe "AAAA-MM-GG": senza questa riga pg le
// converte in Date a mezzanotte locale e in JSON (UTC) diventerebbero il giorno prima.
pg.types.setTypeParser(pg.types.builtins.DATE, (valore) => valore);

const PORT = process.env.PORT ?? 3000;

if (!process.env.DATABASE_URL) {
  console.error(
    "DATABASE_URL non è impostata. Copia .env.example in .env e compila i valori.",
  );
  process.exit(1);
}

// Il segreto firma i token: senza, chiunque potrebbe crearne di validi.
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? "1h";

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error(
    "JWT_SECRET non è impostata o è troppo corta (minimo 32 caratteri). Vedi .env.example.",
  );
  process.exit(1);
}

// Un solo pool per tutta l'applicazione.
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const app = express();

// ---------------------------------------------------------------
// Middleware di log delle chiamate
// ---------------------------------------------------------------

// Scrive una riga per ogni chiamata, quando la risposta è stata inviata:
//   2026-11-08T15:30:12.345Z POST /api/utenti/login 200 241ms utente=-
//
// Per sicurezza registra solo il percorso, senza query string, corpo e header:
// lì possono esserci password (?testo=...), email o il token JWT (Authorization).
// È registrato prima di express.json(), così compaiono anche le chiamate
// con JSON non valido.
function logChiamate(req, res, next) {
  const inizio = process.hrtime.bigint();

  // 'finish' scatta quando la risposta è stata consegnata al client.
  // A quel punto conosciamo lo stato HTTP e, se la rotta era autenticata,
  // anche l'utente (req.utente viene impostato dal middleware autentica).
  res.on("finish", () => {
    const durataMs = Number(process.hrtime.bigint() - inizio) / 1e6;
    const percorso = req.originalUrl.split("?")[0];
    const utente = req.utente?.id ?? "-";

    console.log(
      `${new Date().toISOString()} ${req.method} ${percorso} ${res.statusCode} ${durataMs.toFixed(0)}ms utente=${utente}`,
    );
  });

  next();
}

app.use(logChiamate);
app.use(express.json());

// Il metodo corretto per le password: bcrypt con fattore di costo 12.
async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

async function verificaPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

// ---------------------------------------------------------------
// Middleware di autenticazione
// ---------------------------------------------------------------

// Verifica il token JWT nell'header "Authorization: Bearer <token>".
// Se il token è valido, salva in req.utente l'id e il ruolo dell'utente
// e passa alla rotta. Altrimenti risponde 401 e la rotta non viene eseguita.
//
// Uso: app.get('/api/rotta-protetta', autentica, (req, res) => { ... req.utente ... });
function autentica(req, res, next) {
  const intestazione = req.get("Authorization") ?? "";
  const [schema, token] = intestazione.split(" ");

  if (schema !== "Bearer" || !token) {
    // L'header WWW-Authenticate indica al client quale schema di autenticazione usare.
    res.set("WWW-Authenticate", "Bearer");
    return res.status(401).json({ errore: "Token mancante" });
  }

  try {
    // algorithms fissa l'algoritmo atteso: un token firmato in altro modo viene rifiutato.
    const payload = jwt.verify(token, JWT_SECRET, { algorithms: ["HS256"] });
    req.utente = { id: Number(payload.sub), ruolo: payload.ruolo };
    next();
  } catch (err) {
    res.set("WWW-Authenticate", 'Bearer error="invalid_token"');
    const errore =
      err.name === "TokenExpiredError" ? "Token scaduto" : "Token non valido";
    return res.status(401).json({ errore });
  }
}

// Controlla che l'utente autenticato abbia uno dei ruoli indicati.
// Va sempre usato DOPO autentica, che imposta req.utente.
//   401 Unauthorized: non sappiamo chi sei (token mancante o non valido)
//   403 Forbidden:    sappiamo chi sei, ma non hai il permesso
//
// Il ruolo viene letto dal token: se cambia nel database, vale dal login successivo.
//
// Uso: app.put('/api/richieste/:id/approva', autentica, richiediRuolo('Responsabile'), ...)
function richiediRuolo(...ruoliAmmessi) {
  return (req, res, next) => {
    if (!req.utente) {
      // Succede solo se ci si dimentica di mettere autentica prima di richiediRuolo.
      res.set("WWW-Authenticate", "Bearer");
      return res.status(401).json({ errore: "Token mancante" });
    }
    if (!ruoliAmmessi.includes(req.utente.ruolo)) {
      return res
        .status(403)
        .json({ errore: "Operazione non consentita per il tuo ruolo" });
    }
    next();
  };
}

// Scorciatoia per le rotte riservate ai responsabili.
const soloResponsabili = richiediRuolo("Responsabile");

const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { errore: "Troppi tentativi di accesso, riprova più tardi" },
  keyGenerator: (req) => ipKeyGenerator(req.get("CF-Connecting-IP") ?? req.ip),
});

const limiteRegistrazione = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    errore: "Troppe registrazioni da questo indirizzo, riprova più tardi",
  },
  keyGenerator: (req) => ipKeyGenerator(req.get("CF-Connecting-IP") ?? req.ip),
});

// ---------------------------------------------------------------
// Stato del servizio
// ---------------------------------------------------------------

app.get("/api/salute", async (req, res) => {
  const { rows } = await pool.query("SELECT 1 AS ok");
  res.json({ database: rows[0].ok === 1 ? "raggiungibileee" : "anomalo" });
});

// ---------------------------------------------------------------
// Rotte autenticate
// ---------------------------------------------------------------

// GET /api/utenti/me: dati dell'utente a cui appartiene il token.
// Serve al frontend per sapere chi è collegato (ad esempio dopo un ricaricamento
// della pagina) e per verificare che il token sia ancora valido.
app.get("/api/utenti/me", autentica, async (req, res) => {
  const { rows } = await pool.query(
    "SELECT utente_id, nome, cognome, email, ruolo FROM utenti WHERE utente_id = $1",
    [req.utente.id],
  );
  const utente = rows[0];

  // Il token è valido ma l'utente nel frattempo è stato eliminato.
  if (!utente) {
    return res.status(401).json({ errore: "Token non valido" });
  }

  res.json({
    id: utente.utente_id,
    nome: utente.nome,
    cognome: utente.cognome,
    email: utente.email,
    ruolo: utente.ruolo,
  });
});

// ESERCIZIO 3: POST /api/utenti/register
// Corpo: { nome, cognome, email, password }.
// Valida i campi, calcola l'hash con hashPassword e inserisci la riga.
// Il ruolo non arriva dal client: ogni nuovo utente è "Dipendente" (default della tabella).
// Se l'email esiste già (err.code === '23505'), rispondi 409.
// In caso di successo rispondi 201 con i dati dell'utente, senza hash.
app.post("/api/utenti/register", limiteRegistrazione, async (req, res) => {
  const { nome, cognome, email, password } = req.body ?? {};

  if (
    typeof nome !== "string" ||
    typeof cognome !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    return res
      .status(400)
      .json({ errore: "Nome, cognome, email e password sono obbligatori" });
  }

  const nomePulito = nome.trim();
  const cognomePulito = cognome.trim();

  if (nomePulito === "" || cognomePulito === "") {
    return res
      .status(400)
      .json({ errore: "Nome e cognome non possono essere vuoti" });
  }
  // Le colonne nome e cognome sono VARCHAR(50).
  if (nomePulito.length > 50 || cognomePulito.length > 50) {
    return res
      .status(400)
      .json({ errore: "Nome e cognome possono avere al massimo 50 caratteri" });
  }
  if (email.trim() === "" || !email.includes("@")) {
    return res.status(400).json({ errore: "Email non valida" });
  }
  // La colonna email è VARCHAR(100): oltre questo limite PostgreSQL darebbe errore.
  if (email.length > 100) {
    return res
      .status(400)
      .json({ errore: "Email troppo lunga (massimo 100 caratteri)" });
  }
  if (password.length < 8) {
    return res
      .status(400)
      .json({ errore: "La password deve avere almeno 8 caratteri" });
  }

  const passwordHash = await hashPassword(password);

  try {
    const { rows } = await pool.query(
      `INSERT INTO utenti (nome, cognome, email, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING utente_id, nome, cognome, email, ruolo`,
      [nomePulito, cognomePulito, email, passwordHash],
    );
    const utente = rows[0];
    res.status(201).json({
      id: utente.utente_id,
      nome: utente.nome,
      cognome: utente.cognome,
      email: utente.email,
      ruolo: utente.ruolo,
    });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ errore: "Email già registrata" });
    }
    throw err; // gestito dal middleware centrale degli errori
  }
});

// ESERCIZIO 4: POST /api/utenti/login
// Corpo: { email, password }.
// Cerca l'utente con una query parametrizzata.
// Se l'email non esiste rispondi 401, altrimenti confronta con verificaPassword.
// Rispondi 200 con il token JWT e i dati dell'utente, oppure 401 con un messaggio generico.
app.post("/api/utenti/login", limiteLogin, async (req, res) => {
  const { email, password } = req.body ?? {};

  if (typeof email !== "string" || typeof password !== "string") {
    return res
      .status(400)
      .json({ errore: "Email e password sono obbligatorie" });
  }

  // lower() su entrambi i lati: l'email non distingue maiuscole e minuscole
  const { rows } = await pool.query(
    "SELECT utente_id, email, ruolo, password_hash FROM utenti WHERE lower(email) = lower($1)",
    [email],
  );
  const utente = rows[0];

  if (!utente) {
    return res.status(401).json({ errore: "Credenziali non valide" });
  }

  const passwordCorretta = await verificaPassword(
    password,
    utente.password_hash,
  );
  if (!passwordCorretta) {
    return res.status(401).json({ errore: "Credenziali non valide" });
  }

  // Il token contiene solo ciò che serve per autorizzare le richieste successive:
  // l'id dell'utente (sub) e il ruolo. Mai la password o l'hash.
  // Il payload di un JWT è leggibile da chiunque: la firma impedisce di modificarlo, non di leggerlo.
  const token = jwt.sign(
    { sub: String(utente.utente_id), ruolo: utente.ruolo },
    JWT_SECRET,
    { algorithm: "HS256", expiresIn: JWT_EXPIRES_IN },
  );

  res.status(200).json({
    token,
    utente: { id: utente.utente_id, email: utente.email, ruolo: utente.ruolo },
  });
});

// ---------------------------------------------------------------
// Categorie
// ---------------------------------------------------------------

app.get("/api/categorie", autentica, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT categoria_id, descrizione FROM categorie_permesso
     ORDER BY descrizione`,
  );

  res.json(rows);
});

// ---------------------------------------------------------------
// RICHIESTE - GET
// ---------------------------------------------------------------

// ---------------------------------------------------------------
// GET `/api/richieste`  Elenco richieste (dipendente: solo le proprie)
// ---------------------------------------------------------------

app.get("/api/richieste", autentica, async (req, res) => {
  let query = `SELECT 
        rp.richiesta_id , 
        r.nome || ' ' || r.cognome as richiedente, 
        rp.data_richiesta, 
        rp.data_inizio, rp.data_fine, 
        rp.motivazione, rp.stato, 
        rp.utente_valutazione_id, 
        cp.descrizione as categoria 
     FROM richieste_permesso rp 
     JOIN utenti r on r.utente_id = rp.utente_id 
     JOIN categorie_permesso cp ON cp.categoria_id = rp.categoria_id `;

  let params = [];

  if (req.utente.ruolo === "Dipendente") {
    query += ` WHERE rp.utente_id = $1`;
    params.push(req.utente.id);
  }

  query += ` ORDER BY rp.data_richiesta DESC`;

  const { rows } = await pool.query(query, params);

  res.json(rows);
});

// ---------------------------------------------------------------
// GET `/api/richieste/da-approvare` Elenco richieste "In attesa"
// ---------------------------------------------------------------

app.get(
  "/api/richieste/da-approvare",
  autentica,
  soloResponsabili,
  async (req, res) => {
    let query = `
  SELECT 
    rp.richiesta_id , 
    r.nome || ' ' || r.cognome as richiedente, 
    rp.data_richiesta, 
    rp.data_inizio, rp.data_fine, 
    rp.motivazione, rp.stato, 
    rp.utente_valutazione_id, 
    cp.descrizione as categoria 
  FROM richieste_permesso rp
  JOIN utenti r on r.utente_id = rp.utente_id 
  JOIN categorie_permesso cp ON cp.categoria_id = rp.categoria_id
  WHERE rp.stato = 'In attesa'`;

    const { rows } = await pool.query(query);

    res.json(rows);
  },
);

// ---------------------------------------------------------------
// GET  `/api/richieste/:id`  Dettaglio di una richiesta
// ---------------------------------------------------------------

app.get("/api/richieste/:id", autentica, async (req, res) => {
  let query = `
  SELECT 
    rp.richiesta_id , 
    r.nome || ' ' || r.cognome as richiedente, 
    rp.data_richiesta, 
    rp.data_inizio, rp.data_fine, 
    rp.motivazione, rp.stato, 
    rp.categoria_id,
    rp.utente_valutazione_id, 
    cp.descrizione as categoria 
  FROM richieste_permesso rp
  JOIN utenti r on r.utente_id = rp.utente_id 
  JOIN categorie_permesso cp ON cp.categoria_id = rp.categoria_id
  WHERE rp.richiesta_id = $1`;

  let params = [];

  params.push(req.params.id);

  if (req.utente.ruolo === "Dipendente") {
    query += ` AND rp.utente_id = $2`;
    params.push(req.utente.id);
  }

  const { rows } = await pool.query(query, params);

  if (rows.length === 0) {
    res.status(404).json({
      errore: "Risorsa non trovata",
    });
  } else {
    res.json(rows[0]);
  }
});

// ---------------------------------------------------------------
// GET (/api/statistiche) Giorni approvati per dipendente e mese, con filtri
// ---------------------------------------------------------------

app.get("/api/statistiche/", autentica, soloResponsabili, async (req, res) => {
  let query = `
  SELECT 
        r.nome || ' ' || r.cognome as richiedente,
        r.utente_id,
  SUM(rp.data_fine - rp.data_inizio + 1) AS giorni, 
  TO_CHAR(data_inizio, 'YYYY-MM') AS mese
  FROM richieste_permesso rp 
  JOIN utenti r on r.utente_id = rp.utente_id 
  WHERE stato = 'Approvato'`;

  let params = [];

  if (req.query.utente_id) {
    params.push(req.query.utente_id);
    query += ` AND rp.utente_id = $${params.length}`;
  }

  if (req.query.mese) {
    params.push(req.query.mese);
    query += ` AND TO_CHAR(data_inizio, 'YYYY-MM') = $${params.length}`;
  }

  query += ` GROUP BY r.nome, r.cognome, TO_CHAR(data_inizio, 'YYYY-MM'), r.utente_id
             ORDER BY mese, richiedente`;

  const { rows } = await pool.query(query, params);
  res.status(200).json(rows);
});

// ---------------------------------------------------------------
// RICHIESTE - POST
// ---------------------------------------------------------------

app.post("/api/richieste", autentica, async (req, res) => {
  const { data_inizio, data_fine, motivazione, categoria_id } = req.body ?? {};
  const formatoData = /^\d{4}-\d{2}-\d{2}$/;

  const query = `
  INSERT INTO richieste_permesso (data_inizio, data_fine, motivazione, categoria_id, utente_id) VALUES (
  $1, $2, $3, $4, $5)
  RETURNING richiesta_id, data_inizio, data_fine, motivazione, stato`;

  if (typeof motivazione !== "string") {
    return res.status(400).json({
      errore: "La motivazione è obbligatoria",
    });
  }

  const motivazionePulita = motivazione.trim();

  if (motivazionePulita === "") {
    return res
      .status(400)
      .json({ errore: "La motivazione non può essere vuota" });
  }

  if (motivazionePulita.length > 500) {
    return res
      .status(400)
      .json({ errore: "La motivazione può avere al massimo 500 caratteri" });
  }

  if (!Number.isInteger(categoria_id) || categoria_id <= 0) {
    return res.status(400).json({
      errore: "La categoria è errata",
    });
  }

  if (typeof data_fine !== "string" || typeof data_inizio !== "string") {
    return res.status(400).json({
      errore: "La data di inizio e di fine sono obbligatorie",
    });
  }

  if (!formatoData.test(data_fine) || !formatoData.test(data_inizio)) {
    return res.status(400).json({
      errore: "Formato data non valido",
    });
  }

  if (data_fine < data_inizio) {
    return res.status(400).json({
      errore: "Le date non sono corrette",
    });
  }

  const params = [
    data_inizio,
    data_fine,
    motivazionePulita,
    categoria_id,
    req.utente.id,
  ];

  try {
    const { rows } = await pool.query(query, params);
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === "23503") {
      return res.status(400).json({ errore: "Categoria non valida" });
    }
    if (err.code === "22008") {
      return res.status(400).json({ errore: "Data inesistente" });
    }
    throw err; // gestito dal middleware centrale degli errori
  }
});

// ---------------------------------------------------------------
// RICHIESTE - PUT (/api/richieste/:id)
// ---------------------------------------------------------------

app.put("/api/richieste/:id", autentica, async (req, res) => {
  const { data_inizio, data_fine, motivazione, categoria_id } = req.body ?? {};
  const formatoData = /^\d{4}-\d{2}-\d{2}$/;

  let query = `
  SELECT 
    richiesta_id, 
    utente_id, 
    stato
  FROM richieste_permesso 
  WHERE richiesta_id = $1`;

  let params = [];

  params.push(req.params.id);

  const { rows } = await pool.query(query, params);

  if (rows.length === 0) {
    return res.status(404).json({ errore: "Richiesta non trovata" });
  }

  if (rows[0].utente_id !== req.utente.id) {
    return res.status(403).json({ errore: "Permesso negato" });
  }

  if (rows[0].stato !== "In attesa") {
    return res
      .status(400)
      .json({ errore: "Richiesta già approvata o rifiutata" });
  }

  if (typeof motivazione !== "string") {
    return res.status(400).json({
      errore: "La motivazione è obbligatoria",
    });
  }

  const motivazionePulita = motivazione.trim();

  if (motivazionePulita === "") {
    return res
      .status(400)
      .json({ errore: "La motivazione non può essere vuota" });
  }

  if (motivazionePulita.length > 500) {
    return res
      .status(400)
      .json({ errore: "La motivazione può avere al massimo 500 caratteri" });
  }

  if (!Number.isInteger(categoria_id) || categoria_id <= 0) {
    return res.status(400).json({
      errore: "La categoria è errata",
    });
  }

  if (typeof data_fine !== "string" || typeof data_inizio !== "string") {
    return res.status(400).json({
      errore: "La data di inizio e di fine sono obbligatorie",
    });
  }

  if (!formatoData.test(data_fine) || !formatoData.test(data_inizio)) {
    return res.status(400).json({
      errore: "Formato data non valido",
    });
  }

  if (data_fine < data_inizio) {
    return res.status(400).json({
      errore: "Le date non sono corrette",
    });
  }

  params = [
    data_inizio,
    data_fine,
    motivazionePulita,
    categoria_id,
    req.params.id,
  ];

  query = `
  UPDATE richieste_permesso 
  SET data_inizio = $1, data_fine = $2, motivazione = $3, categoria_id = $4
  WHERE richiesta_id = $5
  RETURNING richiesta_id, data_inizio, data_fine, motivazione, stato`;

  try {
    const risultato = await pool.query(query, params);
    res.status(200).json(risultato.rows[0]);
  } catch (err) {
    if (err.code === "23503") {
      return res.status(400).json({ errore: "Categoria non valida" });
    }
    if (err.code === "22008") {
      return res.status(400).json({ errore: "Data inesistente" });
    }
    throw err; // gestito dal middleware centrale degli errori
  }
});

// ---------------------------------------------------------------
// RICHIESTE - DELETE (/api/richieste/:id)
// ---------------------------------------------------------------

app.delete("/api/richieste/:id", autentica, async (req, res) => {
  let query = `
  SELECT 
    richiesta_id, 
    utente_id, 
    stato
  FROM richieste_permesso 
  WHERE richiesta_id = $1`;

  let params = [];

  params.push(req.params.id);

  const { rows } = await pool.query(query, params);

  if (rows.length === 0) {
    return res.status(404).json({ errore: "Richiesta non trovata" });
  }

  if (req.utente.ruolo === "Responsabile") {
    if (rows[0].stato === "Rifiutato") {
      return res
        .status(400)
        .json({ errore: "Impossibile eliminare richieste già rifiutate" });
    }
  } else {
    if (rows[0].utente_id !== req.utente.id) {
      return res.status(403).json({ errore: "Permesso negato" });
    }

    if (rows[0].stato !== "In attesa") {
      return res
        .status(400)
        .json({ errore: "Richiesta già approvata o rifiutata" });
    }
  }

  query = `
    DELETE FROM richieste_permesso 
    WHERE richiesta_id = $1`;

  const risposta = await pool.query(query, params);

  res.status(200).json({ Successo: "Richiesta eliminata correttamente" });
});

// ---------------------------------------------------------------
// RICHIESTE - PUT (/api/richieste/:id/approva)	Approva una richiesta
// ---------------------------------------------------------------

app.put(
  "/api/richieste/:id/approva",
  autentica,
  soloResponsabili,
  async (req, res) => {
    let query = `
  SELECT 
    richiesta_id, 
    utente_id, 
    stato
  FROM richieste_permesso 
  WHERE richiesta_id = $1`;

    let params = [req.params.id];

    const { rows } = await pool.query(query, params);

    if (rows.length === 0) {
      return res.status(404).json({ errore: "Richiesta non trovata" });
    }

    if (rows[0].stato !== "In attesa") {
      return res.status(400).json({
        errore: "Richiesta già approvata/rifiutata",
      });
    }

    params = [req.utente.id, req.params.id];

    query = `
    UPDATE richieste_permesso
    SET stato = 'Approvato', data_valutazione = CURRENT_DATE, utente_valutazione_id = $1
    WHERE richiesta_id = $2
    RETURNING stato, data_valutazione, utente_valutazione_id`;

    const risultato = await pool.query(query, params);

    res.status(200).json({ Successo: "Richiesta approvata" });
  },
);

// ---------------------------------------------------------------
// RICHIESTE - PUT (/api/richieste/:id/rifiuta)	Rifiuta una richiesta
// ---------------------------------------------------------------

app.put(
  "/api/richieste/:id/rifiuta",
  autentica,
  soloResponsabili,
  async (req, res) => {
    let query = `
  SELECT 
    richiesta_id, 
    utente_id, 
    stato
  FROM richieste_permesso 
  WHERE richiesta_id = $1`;

    let params = [req.params.id];

    const { rows } = await pool.query(query, params);

    if (rows.length === 0) {
      return res.status(404).json({ errore: "Richiesta non trovata" });
    }

    if (rows[0].stato !== "In attesa") {
      return res.status(400).json({
        errore: "Richiesta già approvata/rifiutata",
      });
    }

    params = [req.utente.id, req.params.id];

    query = `
    UPDATE richieste_permesso
    SET stato = 'Rifiutato', data_valutazione = CURRENT_DATE, utente_valutazione_id = $1
    WHERE richiesta_id = $2
    RETURNING stato, data_valutazione, utente_valutazione_id`;

    const risultato = await pool.query(query, params);

    res.status(200).json({ Successo: "Richiesta rifiutata" });
  },
);

// ---------------------------------------------------------------
// Gestione degli errori
// ---------------------------------------------------------------

app.use((req, res) => {
  res.status(404).json({ errore: "Rotta non trovata" });
});

app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ errore: "JSON non valido" });
  }
  console.error(err);
  res.status(500).json({ errore: "Errore interno del server" });
});

app.listen(PORT, () => {
  console.log(`API dei permessi in ascolto sulla porta ${PORT}`);
});

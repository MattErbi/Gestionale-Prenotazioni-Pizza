import express, { type Request, type Response } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import type pg from 'pg';
import { Auth, COOKIE, loginLimiter, requireAuth, type Session } from './auth.js';
import { COLUMNS, toReservation, type Row } from './db.js';
import { isValidTable } from '../shared/layout.js';
import {
  blockingIssues,
  checkOverlaps,
  isValidDate,
  isValidStart,
  type Reservation,
  type Status,
} from '../shared/logic.js';

type Options = { pool: pg.Pool; auth: Auth; staticDir?: string; secureCookies?: boolean };

class HttpError extends Error {
  constructor(public status: number, message: string, public extra?: object) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Validazione input

type Input = {
  date?: string;
  tableId?: string;
  start?: number;
  end?: number | null;
  people?: number;
  name?: string | null;
  notes?: string | null;
  status?: Status;
  ack?: string[];
};

function text(v: unknown, max: number): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v !== 'string') throw new HttpError(400, 'Testo non valido');
  const t = v.trim().slice(0, max);
  return t || null;
}

function parseInput(body: any, partial: boolean): Input {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Dati mancanti');
  const out: Input = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);
  const need = (k: string) => {
    if (!partial && !has(k)) throw new HttpError(400, `Campo mancante: ${k}`);
    return has(k);
  };
  if (need('date')) {
    if (typeof body.date !== 'string' || !isValidDate(body.date)) throw new HttpError(400, 'Data non valida');
    out.date = body.date;
  }
  if (need('tableId')) {
    if (typeof body.tableId !== 'string' || !isValidTable(body.tableId)) throw new HttpError(400, 'Tavolo non valido');
    out.tableId = body.tableId;
  }
  if (need('start')) {
    if (typeof body.start !== 'number' || !isValidStart(body.start)) throw new HttpError(400, 'Orario non valido');
    out.start = body.start;
  }
  if (need('people')) {
    if (!Number.isInteger(body.people) || body.people < 1 || body.people > 200)
      throw new HttpError(400, 'Numero di persone non valido');
    out.people = body.people;
  }
  if (has('end')) {
    if (body.end !== null && (typeof body.end !== 'number' || !Number.isInteger(body.end) || body.end > 30 * 60))
      throw new HttpError(400, 'Orario di uscita non valido');
    out.end = body.end;
  }
  if (has('name')) out.name = text(body.name, 80);
  if (has('notes')) out.notes = text(body.notes, 500);
  if (has('status')) {
    if (!['prenotata', 'arrivati', 'liberato'].includes(body.status)) throw new HttpError(400, 'Stato non valido');
    out.status = body.status;
  }
  if (has('ack')) {
    if (!Array.isArray(body.ack) || body.ack.some((x: unknown) => typeof x !== 'string'))
      throw new HttpError(400, 'Conferma non valida');
    out.ack = body.ack;
  }
  return out;
}

// ---------------------------------------------------------------------------

export function createApp({ pool, auth, staticDir, secureCookies = false }: Options) {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '50kb' }));

  // --- Tempo reale (Server-Sent Events) ------------------------------------
  const clients = new Set<Response>();
  const broadcast = (dates: string[]) => {
    const msg = `event: change\ndata: ${JSON.stringify({ dates: [...new Set(dates)] })}\n\n`;
    for (const c of clients) c.write(msg);
  };
  const heartbeat = setInterval(() => {
    for (const c of clients) c.write(`: ping\n\n`);
  }, 25_000);
  heartbeat.unref();

  app.get('/healthz', async (_req, res) => {
    try {
      await pool.query('SELECT 1');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });

  // --- Accesso ---------------------------------------------------------------
  app.post('/api/login', loginLimiter(), (req, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const name = text(req.body?.name ?? null, 40);
    if (!auth.checkPassword(password)) return res.status(401).json({ error: 'Password errata' });
    auth.setCookie(res, auth.issue(name), secureCookies);
    res.json({ name });
  });

  app.post('/api/logout', (_req, res) => {
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  });

  const authed = requireAuth(auth);

  app.get('/api/me', authed, (_req, res) => {
    res.json({ name: (res.locals.session as Session).name });
  });

  app.get('/api/events', authed, (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(`retry: 3000\nevent: hello\ndata: {}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
  });

  // --- Prenotazioni ------------------------------------------------------------
  const route =
    (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response) =>
      fn(req, res).catch((err) => {
        if (err instanceof HttpError) {
          res.status(err.status).json({ error: err.message, ...err.extra });
        } else {
          console.error(err);
          res.status(500).json({ error: 'Errore del server, riprova' });
        }
      });

  app.get(
    '/api/reservations',
    authed,
    route(async (req, res) => {
      const { date, from } = req.query;
      if (typeof date === 'string') {
        if (!isValidDate(date)) throw new HttpError(400, 'Data non valida');
        const { rows } = await pool.query<Row>(
          `SELECT ${COLUMNS} FROM reservations WHERE service_date = $1 AND deleted_at IS NULL ORDER BY start_min, table_id`,
          [date],
        );
        res.json({ reservations: rows.map(toReservation) });
        return;
      }
      if (typeof from === 'string') {
        if (!isValidDate(from)) throw new HttpError(400, 'Data non valida');
        const { rows } = await pool.query<Row>(
          `SELECT ${COLUMNS} FROM reservations WHERE service_date >= $1 AND deleted_at IS NULL
           ORDER BY service_date, start_min, table_id LIMIT 2000`,
          [from],
        );
        res.json({ reservations: rows.map(toReservation) });
        return;
      }
      throw new HttpError(400, 'Specifica una data');
    }),
  );

  /** Esegue fn in una transazione bloccando le serate coinvolte (evita doppie prenotazioni simultanee). */
  async function withDayLock<T>(dates: string[], fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const d of [...new Set(dates)].sort()) {
        await client.query(`SELECT pg_advisory_xact_lock(hashtext('day:' || $1))`, [d]);
      }
      const out = await fn(client);
      await client.query('COMMIT');
      return out;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async function dayList(c: pg.PoolClient, date: string): Promise<Reservation[]> {
    const { rows } = await c.query<Row>(
      `SELECT ${COLUMNS} FROM reservations WHERE service_date = $1 AND deleted_at IS NULL`,
      [date],
    );
    return rows.map(toReservation);
  }

  /** Rifiuta se ci sono sovrapposizioni non confermate dall'utente. */
  async function assertNoUnacknowledged(
    c: pg.PoolClient,
    cand: { id?: string; date: string; tableId: string; start: number; end: number | null },
    ack: string[] = [],
  ) {
    const issues = checkOverlaps(cand, await dayList(c, cand.date));
    const pending = blockingIssues(issues).filter((i) => !ack.includes(i.reservationId));
    if (pending.length) {
      throw new HttpError(409, 'Il tavolo ha altre prenotazioni in orari vicini: controlla prima di salvare', {
        code: 'overlap',
        issues,
      });
    }
  }

  async function freeEarlierSeated(c: pg.PoolClient, r: Reservation, by: string | null) {
    // Se arrivano i clienti di una prenotazione, chi era seduto prima allo stesso tavolo se n'è andato.
    await c.query(
      `UPDATE reservations SET status = 'liberato', updated_by = $4, updated_at = now()
       WHERE service_date = $1 AND table_id = $2 AND start_min < $3 AND status = 'arrivati' AND deleted_at IS NULL`,
      [r.date, r.tableId, r.start, by],
    );
  }

  app.post(
    '/api/reservations',
    authed,
    route(async (req, res) => {
      const input = parseInput(req.body, false);
      const by = (res.locals.session as Session).name;
      const cand = { date: input.date!, tableId: input.tableId!, start: input.start!, end: input.end ?? null };
      if (cand.end !== null && cand.end <= cand.start) throw new HttpError(400, "L'orario di uscita deve essere dopo l'arrivo");
      const created = await withDayLock([cand.date], async (c) => {
        await assertNoUnacknowledged(c, cand, input.ack);
        const { rows } = await c.query<Row>(
          `INSERT INTO reservations (service_date, table_id, start_min, end_min, people, name, notes, status, created_by, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) RETURNING ${COLUMNS}`,
          [cand.date, cand.tableId, cand.start, cand.end, input.people, input.name ?? null, input.notes ?? null, input.status ?? 'prenotata', by],
        );
        const r = toReservation(rows[0]);
        if (r.status === 'arrivati') await freeEarlierSeated(c, r, by);
        return r;
      });
      broadcast([created.date]);
      res.status(201).json({ reservation: created });
    }),
  );

  app.patch(
    '/api/reservations/:id',
    authed,
    route(async (req, res) => {
      const id = String(req.params.id);
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Prenotazione non trovata');
      const input = parseInput(req.body, true);
      const by = (res.locals.session as Session).name;
      const current = await pool.query<Row>(`SELECT ${COLUMNS} FROM reservations WHERE id = $1 AND deleted_at IS NULL`, [id]);
      if (!current.rows[0]) throw new HttpError(404, 'Prenotazione non trovata (forse è stata cancellata)');
      const before = toReservation(current.rows[0]);
      const dates = [before.date, input.date ?? before.date];

      const updated = await withDayLock(dates, async (c) => {
        const fresh = await c.query<Row>(`SELECT ${COLUMNS} FROM reservations WHERE id = $1 AND deleted_at IS NULL`, [id]);
        if (!fresh.rows[0]) throw new HttpError(404, 'Prenotazione non trovata (forse è stata cancellata)');
        const old = toReservation(fresh.rows[0]);
        const next: Reservation = {
          ...old,
          date: input.date ?? old.date,
          tableId: input.tableId ?? old.tableId,
          start: input.start ?? old.start,
          end: input.end !== undefined ? input.end : old.end,
          people: input.people ?? old.people,
          name: input.name !== undefined ? input.name : old.name,
          notes: input.notes !== undefined ? input.notes : old.notes,
          status: input.status ?? old.status,
        };
        if (next.end !== null && next.end <= next.start) throw new HttpError(400, "L'orario di uscita deve essere dopo l'arrivo");
        const placementChanged =
          next.date !== old.date || next.tableId !== old.tableId || next.start !== old.start || next.end !== old.end;
        const reopened = old.status === 'liberato' && next.status !== 'liberato';
        if ((placementChanged || reopened) && next.status !== 'liberato') {
          await assertNoUnacknowledged(c, next, input.ack);
        }
        const { rows } = await c.query<Row>(
          `UPDATE reservations SET service_date = $2, table_id = $3, start_min = $4, end_min = $5, people = $6,
             name = $7, notes = $8, status = $9, updated_by = $10, updated_at = now()
           WHERE id = $1 RETURNING ${COLUMNS}`,
          [id, next.date, next.tableId, next.start, next.end, next.people, next.name, next.notes, next.status, by],
        );
        const r = toReservation(rows[0]);
        if (r.status === 'arrivati' && old.status !== 'arrivati') await freeEarlierSeated(c, r, by);
        return r;
      });
      broadcast([before.date, updated.date]);
      res.json({ reservation: updated });
    }),
  );

  app.delete(
    '/api/reservations/:id',
    authed,
    route(async (req, res) => {
      const id = String(req.params.id);
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Prenotazione non trovata');
      const by = (res.locals.session as Session).name;
      const { rows } = await pool.query<{ service_date: string }>(
        `UPDATE reservations SET deleted_at = now(), updated_by = $2, updated_at = now()
         WHERE id = $1 AND deleted_at IS NULL RETURNING service_date`,
        [id, by],
      );
      if (!rows[0]) throw new HttpError(404, 'Prenotazione non trovata');
      broadcast([rows[0].service_date]);
      res.json({ ok: true });
    }),
  );

  // Annulla cancellazione (pulsante "Annulla" subito dopo aver cancellato).
  app.post(
    '/api/reservations/:id/restore',
    authed,
    route(async (req, res) => {
      const id = String(req.params.id);
      if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(404, 'Prenotazione non trovata');
      const by = (res.locals.session as Session).name;
      const { rows } = await pool.query<Row>(
        `UPDATE reservations SET deleted_at = NULL, updated_by = $2, updated_at = now()
         WHERE id = $1 AND deleted_at IS NOT NULL RETURNING ${COLUMNS}`,
        [id, by],
      );
      if (!rows[0]) throw new HttpError(404, 'Prenotazione non trovata');
      const r = toReservation(rows[0]);
      broadcast([r.date]);
      res.json({ reservation: r });
    }),
  );

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Non trovato' });
  });

  // --- Frontend ----------------------------------------------------------------
  if (staticDir && fs.existsSync(staticDir)) {
    app.use(
      express.static(staticDir, {
        index: false,
        setHeaders: (res, file) => {
          if (file.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        },
      }),
    );
    app.get(/.*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return { app, closeRealtime: () => { clearInterval(heartbeat); for (const c of clients) c.end(); clients.clear(); } };
}

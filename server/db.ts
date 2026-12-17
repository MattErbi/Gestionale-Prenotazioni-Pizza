import pg from 'pg';
import type { Reservation, Status } from '../shared/logic.js';

export function createPool(connectionString: string): pg.Pool {
  const local = /localhost|127\.0\.0\.1/.test(connectionString);
  // Le connessioni esterne di Render richiedono SSL; quelle interne no.
  const needsSsl = !local && /render\.com/.test(connectionString);
  return new pg.Pool({
    connectionString,
    ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    max: 5,
  });
}

export async function migrate(pool: pg.Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS reservations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      service_date date NOT NULL,
      table_id text NOT NULL,
      start_min integer NOT NULL,
      end_min integer,
      people integer NOT NULL CHECK (people BETWEEN 1 AND 200),
      name text,
      notes text,
      status text NOT NULL DEFAULT 'prenotata' CHECK (status IN ('prenotata', 'arrivati', 'liberato')),
      created_by text,
      updated_by text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      deleted_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS reservations_date_idx ON reservations (service_date) WHERE deleted_at IS NULL;
  `);
}

export type Row = {
  id: string;
  service_date: string;
  table_id: string;
  start_min: number;
  end_min: number | null;
  people: number;
  name: string | null;
  notes: string | null;
  status: Status;
  created_by: string | null;
  updated_by: string | null;
  updated_at: Date;
};

// Le date restano stringhe "YYYY-MM-DD" (niente conversioni di fuso orario).
pg.types.setTypeParser(1082, (v: string) => v);

export function toReservation(r: Row): Reservation {
  return {
    id: r.id,
    date: r.service_date,
    tableId: r.table_id,
    start: r.start_min,
    end: r.end_min,
    people: r.people,
    name: r.name,
    notes: r.notes,
    status: r.status,
    createdBy: r.created_by,
    updatedBy: r.updated_by,
    updatedAt: r.updated_at.toISOString(),
  };
}

export const COLUMNS =
  'id, service_date, table_id, start_min, end_min, people, name, notes, status, created_by, updated_by, updated_at';

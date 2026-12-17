import { describe, expect, it } from 'vitest';
import {
  blockingIssues,
  checkOverlaps,
  currentService,
  labelToMin,
  minToLabel,
  tableView,
  type Reservation,
} from '../shared/logic';
import { TABLES } from '../shared/layout';

let n = 0;
function res(p: Partial<Reservation>): Reservation {
  return {
    id: `r${++n}`,
    date: '2026-12-18',
    tableId: '1',
    start: 1230,
    end: null,
    people: 4,
    name: null,
    notes: null,
    status: 'prenotata',
    createdBy: null,
    updatedBy: null,
    updatedAt: '',
    ...p,
  };
}

describe('cartina', () => {
  it('contiene esattamente i 24 tavoli della cartina', () => {
    expect(TABLES.map((t) => t.id).sort()).toEqual(
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '20', '21', '22', '23', '24', 'M1', 'M2', 'M3', 'B1', 'B2', 'B3', 'B4'].sort(),
    );
  });
});

describe('orari', () => {
  it('converte orari serali e dopo mezzanotte', () => {
    expect(labelToMin('20:30')).toBe(1230);
    expect(labelToMin('00:30')).toBe(1470);
    expect(labelToMin('02:30')).toBe(1590);
    expect(labelToMin('25:00')).toBeNull();
    expect(minToLabel(1470)).toBe('00:30');
    expect(minToLabel(1170)).toBe('19:30');
  });

  it("dopo mezzanotte si è ancora nella serata precedente (ora italiana)", () => {
    // 17 dic 2026 01:15 a Roma = 00:15 UTC
    expect(currentService(new Date('2026-12-17T00:15:00Z'))).toEqual({ date: '2026-12-16', minute: 1515 });
    // 17 dic 2026 20:00 a Roma = 19:00 UTC
    expect(currentService(new Date('2026-12-17T19:00:00Z'))).toEqual({ date: '2026-12-17', minute: 1200 });
  });
});

describe('sovrapposizioni', () => {
  it('stesso tavolo stesso orario è un conflitto', () => {
    const a = res({ start: 1230 });
    const issues = checkOverlaps({ tableId: '1', start: 1230, end: null }, [a]);
    expect(issues[0].level).toBe('conflict');
  });

  it('altro tavolo: nessun problema', () => {
    const a = res({ tableId: '2', start: 1230 });
    expect(checkOverlaps({ tableId: '1', start: 1230, end: null }, [a])).toEqual([]);
  });

  it('prenotazione precedente senza orario di uscita: avviso (decide lo staff)', () => {
    const a = res({ start: 1170 });
    const issues = checkOverlaps({ tableId: '1', start: 1290, end: null }, [a]);
    expect(issues).toHaveLength(1);
    expect(issues[0].level).toBe('warning');
    expect(blockingIssues(issues)).toHaveLength(1);
  });

  it('prenotazione precedente che si libera in tempo: nessun avviso', () => {
    const a = res({ start: 1020, end: 1170 });
    expect(checkOverlaps({ tableId: '1', start: 1170, end: null }, [a])).toEqual([]);
  });

  it('prenotazione precedente che si libera troppo tardi: conflitto', () => {
    const a = res({ start: 1020, end: 1200 });
    expect(checkOverlaps({ tableId: '1', start: 1170, end: null }, [a])[0].level).toBe('conflict');
  });

  it('prenotazione successiva: solo informazione, a meno che l’uscita non la superi', () => {
    const b = res({ start: 1290 });
    const info = checkOverlaps({ tableId: '1', start: 1170, end: null }, [b]);
    expect(info.map((i) => i.level)).toEqual(['info']);
    expect(blockingIssues(info)).toEqual([]);
    const clash = checkOverlaps({ tableId: '1', start: 1170, end: 1320 }, [b]);
    expect(clash[0].level).toBe('conflict');
  });

  it('ignora le prenotazioni già liberate e la prenotazione stessa', () => {
    const a = res({ start: 1170, status: 'liberato' });
    const self = res({ start: 1230 });
    expect(checkOverlaps({ id: self.id, tableId: '1', start: 1230, end: null }, [a, self])).toEqual([]);
  });
});

describe('stato del tavolo', () => {
  const first = res({ tableId: '5', start: 1140, people: 2 });
  const second = res({ tableId: '5', start: 1290, people: 6 });
  const list = [second, first];

  it('serata intera: prenotato, con la prenotazione successiva', () => {
    const v = tableView(list, '5', null);
    expect(v.state).toBe('prenotato');
    expect(v.main?.id).toBe(first.id);
    expect(v.next?.id).toBe(second.id);
    expect(v.total).toBe(2);
  });

  it('cambia in base all’orario scelto', () => {
    expect(tableView(list, '5', 1080).state).toBe('libero');
    expect(tableView(list, '5', 1080).next?.id).toBe(first.id);
    expect(tableView(list, '5', 1200).main?.id).toBe(first.id);
    expect(tableView(list, '5', 1300).main?.id).toBe(second.id);
  });

  it('clienti arrivati = occupato; liberato = libero', () => {
    const seated = res({ tableId: '6', start: 1140, status: 'arrivati' });
    expect(tableView([seated], '6', 1200).state).toBe('occupato');
    const done = res({ tableId: '7', start: 1140, status: 'liberato' });
    expect(tableView([done], '7', 1200).state).toBe('libero');
  });

  it('con orario di uscita indicato il tavolo torna libero', () => {
    const r = res({ tableId: '8', start: 1080, end: 1170 });
    expect(tableView([r], '8', 1100).state).toBe('prenotato');
    expect(tableView([r], '8', 1180).state).toBe('libero');
  });
});

describe('doppie prenotazioni', () => {
  it('sono evidenziate e mostrate come successiva', async () => {
    const { overlappingTables } = await import('../shared/logic');
    const a = res({ tableId: '4', start: 1230 });
    const b = res({ tableId: '4', start: 1230, people: 2 });
    const c = res({ tableId: '5', start: 1140 });
    const d = res({ tableId: '5', start: 1290 });
    expect([...overlappingTables([a, b, c, d])]).toEqual(['4']);
    expect(tableView([a, b], '4', null).next).not.toBeNull();
  });
});

describe('etichette della cartina', () => {
  it('non si sovrappongono a tavoli, muri o altre etichette', async () => {
    const { TABLES, WALLS, MAP_WIDTH, MAP_HEIGHT } = await import('../shared/layout');
    type R = { x: number; y: number; w: number; h: number };
    const hit = (a: R, b: R) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    for (const t of TABLES) {
      const l = t.info;
      expect(l.x >= 0 && l.y >= 0 && l.x + l.w <= MAP_WIDTH && l.y + l.h <= MAP_HEIGHT, `etichetta ${t.id} fuori cartina`).toBe(true);
      for (const w of WALLS) expect(hit(l, w), `etichetta ${t.id} su un muro`).toBe(false);
      for (const o of TABLES) {
        expect(hit(l, o.rect), `etichetta ${t.id} sul tavolo ${o.id}`).toBe(false);
        if (o.id !== t.id) expect(hit(l, o.info), `etichette ${t.id} e ${o.id}`).toBe(false);
      }
    }
  });
});

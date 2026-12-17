import { Block, conflictsFor, dayCapacityMin, dayLoad, detectConflicts, findFreeSlot, replanDay, suggestBreaks } from '../schedule';
import { at } from './fixtures';

const blk = (id: string, s: number, e: number, p: Partial<Block> = {}): Block => ({
  id,
  start: s,
  end: e,
  isFixed: false,
  priority: 2,
  isTop3: false,
  productive: true,
  ...p,
});

describe('detectConflicts', () => {
  it('détecte un chevauchement réel', () => {
    const c = detectConflicts([blk('a', at(9), at(10)), blk('b', at(9, 30), at(11))], 10);
    expect(c).toEqual([{ a: 'a', b: 'b', kind: 'overlap' }]);
  });
  it('signale une marge insuffisante comme « tight »', () => {
    const c = detectConflicts([blk('a', at(9), at(10)), blk('b', at(10, 5), at(11))], 10);
    expect(c).toEqual([{ a: 'a', b: 'b', kind: 'tight' }]);
  });
  it('aucun conflit avec une marge suffisante', () => {
    expect(detectConflicts([blk('a', at(9), at(10)), blk('b', at(10, 10), at(11))], 10)).toEqual([]);
  });
  it('détecte un bloc long qui chevauche deux blocs suivants', () => {
    const c = detectConflicts([blk('long', at(9), at(12)), blk('x', at(10), at(10, 30)), blk('y', at(11), at(11, 30))], 0);
    expect(c.map((k) => k.b).sort()).toEqual(['x', 'y']);
  });
  it('conflictsFor ignore le bloc lui-même', () => {
    const a = blk('a', at(9), at(10));
    expect(conflictsFor(a, [a, blk('b', at(12), at(13))], 10)).toEqual([]);
  });
});

describe('findFreeSlot', () => {
  it('trouve le premier créneau en respectant les marges', () => {
    const slot = findFreeSlot([blk('a', at(9), at(10)), blk('b', at(10, 40), at(12))], 30, at(9), at(18), 10);
    // 10:10 → 10:40 laisse 0 min avant b : refusé (marge 10). Prochain : 12:10.
    expect(slot).toEqual({ start: at(12, 10), end: at(12, 40) });
  });
  it('utilise un trou suffisant', () => {
    const slot = findFreeSlot([blk('a', at(9), at(10)), blk('b', at(11), at(12))], 30, at(9), at(18), 10);
    expect(slot).toEqual({ start: at(10, 10), end: at(10, 40) });
  });
  it('renvoie null si rien ne tient avant la fin', () => {
    expect(findFreeSlot([blk('a', at(9), at(17, 50))], 30, at(9), at(18), 10)).toBeNull();
  });
});

describe('capacité et charge', () => {
  it('capacité = éveil - routines - repas', () => {
    expect(dayCapacityMin('07:00', '23:00')).toBe(16 * 60 - 180);
  });
  it('gère un coucher après minuit', () => {
    expect(dayCapacityMin('08:00', '01:00')).toBe(17 * 60 - 180);
  });
  it('signale la surcharge au-delà de 85 %', () => {
    const r = dayLoad([blk('a', at(8), at(18))], 600);
    expect(r.overloaded).toBe(true);
    expect(dayLoad([blk('a', at(8), at(12))], 600).overloaded).toBe(false);
  });
  it('suggère une pause après 90 min productives', () => {
    const ids = suggestBreaks([blk('a', at(9), at(10)), blk('b', at(10), at(10, 45)), blk('c', at(11), at(12))]);
    expect(ids).toEqual(['b']);
  });
});

describe('replanDay', () => {
  const tomorrow = { start: at(8, 0, 11), end: at(20, 0, 11), blocks: [], capacityMin: 600 };

  it('décale les blocs restants à partir de maintenant, sans toucher aux fixes', () => {
    const r = replanDay({
      now: at(10, 20),
      dayEnd: at(20),
      bufferMin: 10,
      remaining: [blk('a', at(10), at(11)), blk('fixe', at(14), at(15), { isFixed: true }), blk('b', at(11, 10), at(12))],
      tomorrow,
    });
    expect(r.moved).toEqual([
      { id: 'a', start: at(10, 20), end: at(11, 20) },
      { id: 'b', start: at(11, 30), end: at(12, 20) },
    ]);
    expect(r.unchanged).toContain('fixe');
    expect(r.deferred).toEqual([]);
  });

  it('reporte d’abord la plus faible priorité hors top 3 quand tout ne tient plus', () => {
    const r = replanDay({
      now: at(17),
      dayEnd: at(19),
      bufferMin: 0,
      remaining: [
        blk('top', at(16), at(17), { priority: 4, isTop3: true }),
        blk('p1', at(17), at(18), { priority: 1 }),
        blk('p4', at(18), at(19), { priority: 4 }),
      ],
      tomorrow,
    });
    expect(r.deferred.map((d) => d.id)).toEqual(['p4']);
    expect(r.deferred[0].start).toBe(at(8, 0, 11));
    expect(r.moved.map((m) => m.id).sort()).toEqual(['p1', 'top']);
  });

  it('ne surcharge pas demain : sans place, la tâche reste à planifier', () => {
    const r = replanDay({
      now: at(19),
      dayEnd: at(19, 30),
      bufferMin: 0,
      remaining: [blk('x', at(18), at(20))],
      tomorrow: { ...tomorrow, capacityMin: 100 },
    });
    expect(r.deferred).toEqual([{ id: 'x', start: null, end: null }]);
  });
});

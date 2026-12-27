import { describe, it, expect } from 'vitest';
import { VisitMeter } from './visitMeter.js';

describe('VisitMeter', () => {
  it('keeps the change of the pool and how far it went down, from where the visit began', () => {
    const m = new VisitMeter(500);
    for (const pool of [420, 450, 390, 480]) m.notePool(pool);
    expect(m.numbers().mana).toEqual({ net: -20, min: -110 });
  });

  it('a visit that only gains needs nothing', () => {
    const m = new VisitMeter(10);
    m.notePool(30);
    m.noteItem('a/x', 3);
    expect(m.numbers()).toEqual({ mana: { net: 20, min: 0 }, items: { 'a/x': { net: 3, min: 0 } } });
  });

  it('counts gains and spends in their order: gained first, the spend needs nothing', () => {
    const first = new VisitMeter(0), last = new VisitMeter(0);
    first.noteItem('a/x', 5); first.noteItem('a/x', -3);
    last.noteItem('a/x', -3); last.noteItem('a/x', 5);
    expect(first.numbers().items['a/x']).toEqual({ net: 2, min: 0 });
    expect(last.numbers().items['a/x']).toEqual({ net: 2, min: -3 });
  });

  it('a change told as one: `lowest` counts from before it, on top of what was there', () => {
    const m = new VisitMeter(100);
    m.notePool(110);
    m.notePool(105, -40); // down 40 and up 35 in between
    m.noteItem('a/x', 2);
    m.noteItem('a/x', 0, -5);
    expect(m.numbers()).toEqual({ mana: { net: 5, min: -30 }, items: { 'a/x': { net: 2, min: -3 } } });
  });

  it('mana told before it is paid counts once, in its own visit', () => {
    const left = new VisitMeter(100);
    left.notePool(90);
    left.noteMana(-20, -25);
    const next = new VisitMeter(90);
    next.notePool(70, undefined, true); // the last visit's 20
    next.notePool(65);
    expect([left.numbers().mana, next.numbers().mana]).toEqual([{ net: -30, min: -35 }, { net: -5, min: -5 }]);
  });

  it('the same pool told again (a changed maximum) is no change, and an item that never moved is not listed', () => {
    const m = new VisitMeter(100);
    m.notePool(100);
    m.noteItem('a/x', 0);
    m.noteItem(null, 4);
    m.noteItem('a/y', NaN);
    expect(m.numbers()).toEqual({ mana: { net: 0, min: 0 }, items: {} });
  });

  it('an item that came and went is listed only when it went below its start', () => {
    const m = new VisitMeter(0);
    m.noteItem('a/up', 2); m.noteItem('a/up', -2);
    m.noteItem('a/down', -2); m.noteItem('a/down', 2);
    expect(m.numbers().items).toEqual({ 'a/down': { net: 0, min: -2 } });
  });
});

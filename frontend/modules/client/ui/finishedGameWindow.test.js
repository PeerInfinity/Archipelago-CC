import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { ROOT_CLASS, TEXT, finishedSentence, openFinishedGameWindow } from './finishedGameWindow.js';

/** The few DOM calls the window makes (the suite runs in node, without a DOM). */
function fakeDocument() {
  const doc = { activeElement: null };
  class El {
    constructor(tag) { Object.assign(this, { tag, children: [], parent: null, attrs: {}, listeners: {} }); }
    append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
    remove() { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    focus() { doc.activeElement = this; }
    fire(type, event = {}) {
      const e = { target: this, preventDefault: vi.fn(), stopPropagation: vi.fn(), ...event };
      for (let el = this; el; el = el.parent) for (const fn of el.listeners[type] ?? []) fn(e);
    }
    all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  }
  doc.createElement = (tag) => new El(tag);
  doc.body = new El('body');
  doc.contains = (el) => doc.body.all().includes(el);
  return doc;
}

function setup(game = { goal: true, allChecks: false, playerName: 'Ann' }) {
  const doc = fakeDocument();
  const before = doc.createElement('button');
  doc.body.append(before);
  before.focus();
  const onAnswer = vi.fn();
  const win = openFinishedGameWindow({ doc, game, onAnswer });
  const button = (label) => win.element.all().find((e) => e.tag === 'button' && e.textContent === label);
  return { doc, before, onAnswer, win, button, connect: button(TEXT.connect), stay: button(TEXT.stay) };
}

describe('the finished-game window', () => {
  it('says the approved words, and nothing else', () => {
    const { win } = setup();
    expect(win.element.all().map((e) => e.textContent).filter(Boolean)).toEqual([
      'Connect with a finished game?',
      "On this page, Ann's game is finished: the goal is marked as reached.",
      "If you connect to its room, all offline checks are sent, and the goal too if the app can report it. This can't be undone.",
      'Connect anyway',
      "Don't connect",
    ]);
    expect(TEXT.consoleAsking).toBe("Not connected: your game on this page is finished. Choose Connect anyway or Don't connect.");
    expect(TEXT.consoleStayed).toBe('Not connected. Your game on this page is unchanged.');
  });

  it('names the reason: goal, every check, or both', () => {
    const say = (goal, allChecks) => finishedSentence({ goal, allChecks, playerName: 'Ann' }).split(': ')[1];
    expect(say(true, false)).toBe('the goal is marked as reached.');
    expect(say(false, true)).toBe('every check is done.');
    expect(say(true, true)).toBe('the goal is marked as reached and every check is done.');
  });

  it('starts on "Don\'t connect", and Tab stays on the two buttons', () => {
    const { doc, connect, stay } = setup();
    expect(doc.activeElement).toBe(stay);
    stay.fire('keydown', { key: 'Tab' });
    expect(doc.activeElement).toBe(connect);
    connect.fire('keydown', { key: 'Tab', shiftKey: true });
    expect(doc.activeElement).toBe(stay);
  });

  it.each([
    ['Connect anyway', true, (s) => s.connect.fire('click')],
    ["Don't connect", false, (s) => s.stay.fire('click')],
    ['Esc', false, (s) => s.stay.fire('keydown', { key: 'Escape' })],
    ['a click outside the card', false, (s) => s.win.element.fire('click')],
  ])('%s answers %s once, closes, and gives the focus back', (_label, expected, act) => {
    const s = setup();
    act(s);
    act(s);
    expect(s.onAnswer.mock.calls).toEqual([[expected]]);
    expect(s.win.isOpen()).toBe(false);
    expect(s.doc.contains(s.win.element)).toBe(false);
    expect(s.doc.activeElement).toBe(s.before);
  });

  it('a click inside the card answers nothing', () => {
    const s = setup();
    s.win.element.children[0].fire('click');
    expect(s.onAnswer).not.toHaveBeenCalled();
    expect(s.win.isOpen()).toBe(true);
  });

  it('close() takes it away without an answer', () => {
    const s = setup();
    s.win.close();
    s.stay.fire('click');
    expect(s.onAnswer).not.toHaveBeenCalled();
    expect(s.doc.contains(s.win.element)).toBe(false);
  });

  it('its style sheet styles every class it uses', () => {
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'finishedGameWindow.css'), 'utf8');
    for (const name of [ROOT_CLASS, 'finished-game-card', 'finished-game-buttons']) expect(css).toContain(`.${name} {`);
  });
});

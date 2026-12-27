/**
 * ⛓ seedling-checkpoints-limits (⚖ the maintainer 2026-12-10: "the checkpoint list for each run to be its own collapsible
 * section, collapsed by default") — the Checkpoints section's runs, over a minimal fake document (the suite runs in
 * node, with no DOM library): every run starts collapsed, a header click shows that run's rows, a Resume button inside
 * an open run calls `onResume` with its run and #, and the open state survives a re-render and the note.
 */
import { describe, expect, it } from 'vitest';
import { RUNS_OPEN_STORAGE_KEY, buildCheckpointsSection, readOpenRuns, runHeaderText, runToggleText } from './seedlingCheckpointsSection.js';

/** Just enough of a DOM for the section: elements by class, append / textContent, click listeners, closest. */
class FakeEl {
    constructor(doc, tag) {
        this.ownerDocument = doc;
        this.tagName = tag.toUpperCase();
        this.children = [];
        this.parent = null;
        this.style = {};
        this.dataset = {};
        this.className = '';
        this.listeners = {};
        this.disabled = false;
        this.checked = true;
        this.value = '';
        this._text = '';
        this._byClass = new Map();
    }
    set innerHTML(_html) { /* the section's static skeleton: its parts are made on demand by querySelector */ }
    append(...xs) { for (const x of xs) { x.parent = this; this.children.push(x); } }
    set textContent(v) { this.children = []; this._text = String(v); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
    closest(sel) {
        const cls = sel.replace(/^\./, '');
        for (let n = this; n; n = n.parent) if (n.className === cls) return n;
        return null;
    }
    querySelector(sel) {
        if (!this._byClass.has(sel)) {
            const e = new FakeEl(this.ownerDocument, sel === 'tbody' ? 'tbody' : 'div');
            e.className = sel.replace(/^\./, '');
            e.parent = this;
            this._byClass.set(sel, e);
        }
        return this._byClass.get(sel);
    }
    /** Test seam: every descendant (the rendered rows) with this class. */
    all(cls) {
        const out = [];
        const walk = (n) => { for (const c of n.children) { if (c.className === cls) out.push(c); walk(c); } };
        walk(this);
        return out;
    }
    click() { for (const fn of bubble(this)) fn({ target: this }); }
}
/** The click listeners from `el` up to the root (event delegation on tbody). */
function bubble(el) {
    const fns = [];
    for (let n = el; n; n = n.parent) fns.push(...(n.listeners.click ?? []));
    return fns;
}
const fakeDocument = () => {
    const doc = { createElement: (tag) => new FakeEl(doc, tag) };
    return doc;
};

/** A Storage over a Map (getItem / setItem), with its writes counted. */
function fakeStorage(init = {}) {
    const map = new Map(Object.entries(init));
    return { map, writes: 0, getItem: (k) => (map.has(k) ? map.get(k) : null), setItem(k, v) { this.writes++; map.set(k, String(v)); } };
}

const entry = (n) => ({ record: { ap: { regionId: `r${n}` }, cp: { ctor: { level: n } } }, info: { level: n, region: `r${n}`, checks: n, total: 9, clock: 100 + n } });
const runs = [
    { id: 3000, startedAt: '2026-12-10T10:00:03.000Z', entries: [entry(1), entry(2)] },
    { id: 2000, startedAt: '2026-12-10T10:00:02.000Z', entries: [entry(1)] },
];

describe('the Checkpoints section: each run is its own collapsible section', () => {
    const build = () => {
        const resumed = [];
        const s = buildCheckpointsSection(fakeDocument(), { onResume: (runId, k, play) => resumed.push([runId, k, play]) }, { storage: fakeStorage() });
        s.render({ supported: true, state: { runs, recording: true, current: 3000 } });
        return { s, resumed, heads: () => s.el.tbody.all('flash-panel-ckpt-run'), rows: () => s.el.tbody.all('flash-panel-ckpt-row') };
    };
    it('every run starts COLLAPSED (the one being recorded too): its header reads ▸, its rows are hidden', () => {
        const { heads, rows } = build();
        expect(heads().map((h) => [h.dataset.run, h.dataset.open, h.textContent])).toEqual([
            ['3000', 'false', runToggleText(runs[0], false)],
            ['2000', 'false', runToggleText(runs[1], false)],
        ]);
        expect(runToggleText(runs[0], false)).toBe(`▸ ${runHeaderText(runs[0])}`);
        expect(rows().length).toBe(3); // rendered (Resume, the match column) but hidden
        expect(rows().every((r) => r.style.display === 'none')).toBe(true);
    });
    it('a header click shows THAT run\'s rows (today\'s rows), ▾; a 2nd click collapses it again', () => {
        const { s, heads, rows } = build();
        heads()[1].children[0].click(); // the click lands on the header's cell
        expect(heads().map((h) => h.dataset.open)).toEqual(['false', 'true']);
        expect(heads()[1].textContent).toBe(`▾ ${runHeaderText(runs[1])}`);
        const shown = rows().filter((r) => r.style.display !== 'none');
        expect(shown.map((r) => r.dataset.run)).toEqual(['2000']);
        expect(shown[0].children.map((c) => c.textContent).slice(0, 6)).toEqual(['1', 'L1 r1', '1/9', '—', '101', '—']);
        expect(s.isRunOpen(2000)).toBe(true);
        heads()[1].click();
        expect(rows().every((r) => r.style.display === 'none')).toBe(true);
    });
    it('Resume from inside an expanded run calls onResume with its run and #, and the play box', () => {
        const { heads, rows, resumed } = build();
        heads()[0].click();
        const b = rows().filter((r) => r.dataset.run === '3000')[1].all('flash-panel-ckpt-resume')[0];
        expect([b.dataset.run, b.dataset.k, b.textContent]).toEqual(['3000', '2', 'Resume']);
        b.click();
        expect(resumed).toEqual([[3000, 2, true]]);
    });
    it('the open state survives a re-render and a note in the message line; a deleted run forgets it', () => {
        const { s, heads } = build();
        heads()[0].click();
        s.render({ supported: true, state: { runs, recording: true }, message: '1 older run deleted (limit 3)' });
        expect(heads().map((h) => h.dataset.open)).toEqual(['true', 'false']);
        expect(s.el.message.textContent).toBe('1 older run deleted (limit 3)');
        s.render({ supported: true, state: { runs: [runs[1]], recording: true } });
        expect(s.isRunOpen(3000)).toBe(false);
        expect(s.el.message.textContent).toBe('1 older run deleted (limit 3)'); // a render without a message keeps it
    });
});

it('no resume now: every Resume is grey and does nothing, the status line says why; the runs can still be exported', () => {
    const asked = [];
    const s = buildCheckpointsSection(fakeDocument(), { onResume: (...a) => asked.push(a) }, { storage: fakeStorage() });
    const buttons = () => s.el.tbody.all('flash-panel-ckpt-resume');
    const show = (resumeWhy, state = { runs, loaded: true }) => { s.render({ supported: true, state, resumeWhy }); buttons()[0]?.click(); };
    show('not now');
    expect([buttons().map((b) => b.disabled), asked, s.el.export.disabled]).toEqual([[true, true, true], [], false]);
    expect(s.el.status.textContent).toContain('not now');
    show(null);
    expect([buttons().map((b) => b.disabled), asked.length]).toEqual([[false, false, false], 1]);
    expect(s.el.status.textContent).not.toContain('not now');
    show('not now', { runs: [], loaded: true });
    expect(s.el.status.textContent).not.toContain('not now');
});

/**
 * ⛓ seedling-checkpoints-leftovers (⚖ the maintainer 2026-12-13) — the open runs are STORED: a new section (a reload,
 * a remounted panel) over the same storage shows the same runs open; no key = all collapsed; a render before the room's
 * stored runs are read never prunes the key.
 */
describe('the Checkpoints section: which runs are open is stored', () => {
    const build = (storage) => {
        const s = buildCheckpointsSection(fakeDocument(), {}, { storage });
        const heads = () => s.el.tbody.all('flash-panel-ckpt-run');
        return { s, heads, opens: () => heads().map((h) => h.dataset.open) };
    };
    it('no stored key: every run is collapsed, and building or rendering writes nothing', () => {
        const st = fakeStorage();
        const { s, opens } = build(st);
        s.render({ supported: true, state: { runs, loaded: true } });
        expect(opens()).toEqual(['false', 'false']);
        expect(st.writes).toBe(0);
        expect(st.map.has(RUNS_OPEN_STORAGE_KEY)).toBe(false);
    });
    it('a header toggle writes the key; a NEW section over the same storage (a remount, a reload) shows the same run open', () => {
        const st = fakeStorage();
        const a = build(st);
        a.s.render({ supported: true, state: { runs, loaded: true } });
        a.heads()[1].click();
        expect(JSON.parse(st.map.get(RUNS_OPEN_STORAGE_KEY))).toEqual([2000]);
        const b = build(st);
        b.s.render({ supported: true, state: { runs, loaded: true } });
        expect(b.opens()).toEqual(['false', 'true']);
        expect(b.s.isRunOpen(2000)).toBe(true);
        b.heads()[1].click(); // collapsing is stored too
        expect(JSON.parse(st.map.get(RUNS_OPEN_STORAGE_KEY))).toEqual([]);
        expect(build(st).s.isRunOpen(2000)).toBe(false);
    });
    it('a render BEFORE the stored runs are read (loaded false, or no state) keeps the key; once read, a deleted run is pruned', () => {
        const st = fakeStorage({ [RUNS_OPEN_STORAGE_KEY]: JSON.stringify([2000, 3000]) });
        const { s } = build(st);
        s.render({ supported: true, state: null });
        s.render({ supported: true, state: { runs: [], loaded: false } }); // the live run alone, the store not read yet
        expect(readOpenRuns(st)).toEqual([2000, 3000]);
        expect(st.writes).toBe(0);
        s.render({ supported: true, state: { runs: [runs[1]], loaded: true } }); // run 3000 was deleted
        expect(readOpenRuns(st)).toEqual([2000]);
        expect(s.isRunOpen(3000)).toBe(false);
    });
    it('a junk stored value reads as none open; a storage that throws keeps the state for the page only', () => {
        expect(readOpenRuns(fakeStorage({ [RUNS_OPEN_STORAGE_KEY]: '{not json' }))).toEqual([]);
        expect(readOpenRuns(fakeStorage({ [RUNS_OPEN_STORAGE_KEY]: '{"a":1}' }))).toEqual([]);
        expect(readOpenRuns(fakeStorage({ [RUNS_OPEN_STORAGE_KEY]: '[2000,"x",1.5]' }))).toEqual([2000]);
        const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
        const { s, heads } = build(throwing);
        s.render({ supported: true, state: { runs, loaded: true } });
        heads()[0].click();
        expect(s.isRunOpen(3000)).toBe(true);
    });
});

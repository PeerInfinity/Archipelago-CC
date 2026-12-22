// rules-l62-l63-poles: the poles, the walks and the cases. Tiles are (x,y); a walk step is
//   {go:[tx,ty]} walk to the tile's centre · {strike:dir} tap to face, then one press · {wait:n} idle · {door:dir} hold
//   until the level changes · {pit:dir} hold until the room is rebuilt by the death · {mark:name} name the next tick
const GO = (...ts) => ts.map((t) => ({ go: t }));
const wait = (n) => ({ wait: n });
const mark = (m) => ({ mark: m });
export const SETTLE = 130; // longer than the trap's 30-tick counter plus its "die1" animation

// `boot` is a REAL door arrival except L63 (7,17), whose stance side is the room's north part (boot at (8,15)).
export const POLES = {
    L62: { level: 62, tag: 0, pole: [128, 208], traps: [{ tag: 1, at: [120, 216] }], boot: [3, 18],
        to: GO([3, 15], [7, 15], [7, 14]), stand: [7, 14], dir: 'up', back: GO([7, 15], [3, 15], [3, 18]), out: 'down', ret: 'up',
        through: GO([3, 15], [7, 15], [7, 14], [7, 12]), pit: [...GO([7, 15], [3, 15], [3, 16]), { pit: 'right' }] },
    L63a: { level: 63, tag: 1, pole: [72, 96], traps: [{ tag: 8, at: [72, 104] }, { tag: 2, at: [88, 72] }], boot: [4, 1],
        to: GO([4, 3]), stand: [4, 3], dir: 'down', back: GO([4, 1]), out: 'up', ret: 'down',
        through: GO([4, 3], [4, 4], [5, 4], [5, 5], [5, 6], [4, 6], [4, 7]), pit: [...GO([4, 2]), { pit: 'right' }] },
    L63b: { level: 63, tag: 6, pole: [56, 280], traps: [{ tag: 3, at: [40, 280] }], boot: [1, 13],
        to: GO([2, 13], [2, 16]), stand: [2, 16], dir: 'right', back: GO([2, 13], [1, 13]), out: 'left', ret: 'right',
        through: GO([2, 13], [2, 18]), pit: [...GO([2, 14]), { pit: 'left' }] },
    L63c: { level: 63, tag: 7, pole: [120, 280], traps: [{ tag: 4, at: [136, 280] }], boot: [8, 15],
        to: GO([8, 16]), stand: [8, 16], dir: 'left', back: GO([8, 18]), out: 'down', ret: 'up',
        through: GO([8, 16]), pit: [...GO([8, 16]), { pit: 'right' }], controlOut: 'none' },
};
// the items held, and the slot the press uses (`Inventory.addItemsFromSave`; asserted against the game's own readout)
export const BAGS = {
    spear: { items: ['sword', 'spear'], slot: 1 }, ghost: { items: ['sword', 'spear', 'ghostsword'], slot: 0 }, sword: { items: ['sword'], slot: 0 },
    fire: { items: ['sword', 'fire'], slot: 1 }, wand: { items: ['sword', 'wand'], slot: 1 }, none: { items: [], slot: null },
};
const hit = (P) => [...P.to, mark('before'), { strike: P.dir }, wait(SETTLE), mark('after')];
const trip = (P) => [...P.back, { door: P.out }, wait(5), { door: P.ret }, wait(SETTLE), mark('back')];
export function cases() {
    const out = {};
    const add = (name, pole, bag, steps, extra = {}) => { out[name] = { name, pole, bag, steps, ...extra }; };
    for (const [id, P] of Object.entries(POLES)) {
        add(`${id}-spear-door`, id, 'spear', [...hit(P), ...trip(P), ...P.through, mark('through')]);
        add(`${id}-ghost-door`, id, 'ghost', [...hit(P), ...trip(P)]);
        add(`${id}-spear-death`, id, 'spear', [...hit(P), ...P.pit, wait(SETTLE), mark('back')]);
        add(`${id}-control-death`, id, 'none', [...P.to, mark('before'), wait(SETTLE), ...P.pit, wait(SETTLE), mark('back')]);
        // struck, left, back, struck AGAIN (the hit toggles), left, back
        add(`${id}-twice-door`, id, 'spear', [...hit(P), ...trip(P), ...(id === 'L63c' ? P.through : P.to), { strike: P.dir }, wait(SETTLE), mark('second'), ...trip(P).slice(0, -1), mark('back2')]);
        if (id !== 'L63c') add(`${id}-control-door`, id, 'none', [...P.to, mark('before'), wait(SETTLE), ...trip(P)]);
    }
    // which weapon counts: from L62 (8,12), right beside the pole's box (placed there)
    const near = [wait(10), mark('before'), { strike: 'left' }, wait(SETTLE), mark('after')];
    for (const w of ['spear', 'sword', 'fire', 'wand']) add(`L62-near-${w}`, 'L62', w, near, { boot: [8, 12] });
    // the Ghost Sword's swing does not reach the (4,5) pole from (4,3); from (4,4) it does
    { const P = POLES.L63a; add('L63a-ghost-near-door', 'L63a', 'ghost', [...GO([4, 3], [4, 4]), mark('before'), { strike: 'down' }, wait(SETTLE), mark('after'), ...trip(P)]); }
    // L63 (7,17)'s control: its trap shuts the only door, so arrive by that door, leave and come back
    add('L63c-control-door', 'L63c', 'none', [mark('before'), wait(SETTLE), { door: 'down' }, wait(5), { door: 'up' }, wait(SETTLE), mark('back')], { boot: [8, 18] });
    // the button route: press in the other level, then walk in by the door between them
    add('L62-button', 'L62', 'none', [mark('before'), ...GO([2, 1], [2, 4]), wait(20), ...GO([2, 1], [1, 1]), { door: 'up' }, wait(SETTLE), mark('back')], { boot: [1, 1], bootLevel: 63 });
    add('L63a-button', 'L63a', 'none', [mark('before'), ...GO([12, 3], [12, 2], [11, 2.5]), wait(20), ...GO([12, 2], [12, 3], [13, 3]), { door: 'right' }, wait(SETTLE), mark('back')], { boot: [13, 3], bootLevel: 61 });
    return out;
}

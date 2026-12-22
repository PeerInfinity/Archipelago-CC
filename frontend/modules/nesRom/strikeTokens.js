/**
 * nesRom/strikeTokens: ROPES and LIGHT POLES in the ROM (nes-maze-rom S20; ⚖ the maintainer 2026-12-21).
 *
 * In the maze a struck obstacle that `activates` a token holds it once it is struck: for the visit (`state.broken`), and
 * on later visits while its latch, its own `event` or the `opened_by` of another place, is carried (`ropeTokens`).
 *   - A token nothing else in the room names (`readsOwnToken`) only opens the obstacle's own cells. The struck rock's
 *     broken bit opens them already, so the gate asks for the latch alone (`obstacleRule`) and the ROM has no token.
 *   - Any other token (an arrow trap waits for it, another gate asks for it) is held by a STRUCK BUTTON of the packed room
 *     (`struckButtons`, `BUTTON_STRUCK`; engine 0.15.0), which is down while its rock is broken or its latch is carried.
 */
import { ropeLatch } from '../mazeRoom/mazeRoomEngine.js';
import { clearanceRule } from './ruleBytecode.js';

/** Every string inside `value`. */
function strings(value, out = new Set()) {
    if (typeof value === 'string') out.add(value);
    else if (value && typeof value === 'object') for (const v of Object.values(value)) strings(v, out);
    return out;
}

/** The placed obstacles that activate a token, one a strike: `[{ at, id, entry }]` (`at` = the cell the maze records broken). */
export function strikes(world) {
    const out = new Map();
    for (const [pk, id] of world.obstacles ?? []) {
        const entry = world.obstacleLib?.[id];
        const at = entry?.at ?? pk;
        if (entry?.activates && !out.has(at)) out.set(at, { at, id, entry });
    }
    return [...out.values()];
}

/** Does nothing but obstacle `id` itself name the token it activates? */
export function readsOwnToken(world, id) {
    const token = world.obstacleLib[id].activates;
    if (strikes(world).filter((s) => s.entry.activates === token).length !== 1) return false;
    if ([...(world.entryGates?.values() ?? [])].includes(id)) return false;
    const others = Object.entries(world.obstacleLib).filter(([k]) => k !== id).map(([, e]) => e);
    return !strings([others, world.trapLib, world.buttonLib, world.actionLib, world.pulls, world.pulsers, [...(world.exits?.values() ?? [])]]).has(token);
}

/** `rule` with every `Has(token)` replaced. */
function withToken(rule, token, to) {
    if (rule.rule === 'Has' && rule.args?.item_name === token) return to;
    return rule.children ? { ...rule, children: rule.children.map((c) => withToken(c, token, to)) } : rule;
}

/** The rule that opens the cells of a placed obstacle: its clearance, asking for the latch instead of a token only it reads. */
export function obstacleRule(world, id, who) {
    const entry = world.obstacleLib?.[id];
    const rule = clearanceRule(entry, who);
    if (!entry.activates || !readsOwnToken(world, id)) return rule;
    const latch = ropeLatch(entry);
    return withToken(rule, entry.activates, latch === null ? { rule: 'False_' } : { rule: 'Has', args: { item_name: latch } });
}

/** The strikes whose token the packed room needs: `[{ at, token, latch }]`. */
export function struckButtons(world) {
    return strikes(world).filter((s) => !readsOwnToken(world, s.id))
        .map((s) => ({ at: s.at, token: s.entry.activates, latch: ropeLatch(s.entry) }));
}

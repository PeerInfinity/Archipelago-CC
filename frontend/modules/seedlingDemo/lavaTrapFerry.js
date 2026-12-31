/**
 * hammer-firewand — THE LAVA TRAP AS A FERRY: the switch and the plain readings of it (`LAVATRAP_FERRY`, ON; ⚖ the maintainer
 * 2026-12-27 and 2026-12-30; `SEEDLING_LAVATRAP_FERRY=0` opts out, `withLavaTrapFerry(enabled, fn)`). `solverBot.execFerry` is the verb. A leaf: the
 * danger map and the solver both read it, and neither may import the other's side.
 */
import { CONTACT_FIDELITY } from './solverView.js';

export const LAVATRAP_FERRY = { enabled: globalThis.process?.env?.SEEDLING_LAVATRAP_FERRY !== '0',
    /** The ticks one try may walk at the trap before its tongue has let go, and the idle ticks its fork is watched afterwards. */
    ticks: 90, after: 2 };
export const LAVATRAP_FERRY_DEFAULT = true;
/** Written only with the switch ON, read by nothing that decides: one row per ride played, `{trap, t, wait, ticks}`. */
export const LAVATRAP_FERRY_COUNTS = { rows: [] };

export function withLavaTrapFerry(enabled, fn) {
    const was = LAVATRAP_FERRY.enabled;
    LAVATRAP_FERRY.enabled = Boolean(enabled);
    try { return fn(); } finally { LAVATRAP_FERRY.enabled = was; }
}

/** The switch, with the tongue in the model: without it a ride is nothing the model knows. */
export const lavaTrapFerryOpen = () => LAVATRAP_FERRY.enabled && CONTACT_FIDELITY.lavaTrapTongue;

/** THE CAP for one solve: `barred` = its goal was refused after a ride before; `rode` = this solve played one. */
let watch = null;
export function withLavaTrapFerryWatch(barred, fn) {
    const was = watch;
    watch = { barred: barred === true, rode: false };
    try { return { out: fn(), rode: watch.rode }; } finally { watch = was; }
}
export const lavaTrapFerryBarred = () => watch?.barred === true;
export const lavaTrapFerryRode = () => { if (watch) watch.rode = true; };

const inDisc = (t, p) => Math.hypot(p.x - t.disc.x, p.y - t.disc.y) < t.disc.r;
/**
 * The first trap a ride may not be near at `at`: any but the ridden one whose disc holds the player, unless they stood in that
 * disc when the ride began (`from`) and the trap still waits (it lets a player go and reaches again only once they have been out).
 */
export function ferryBarredBy(traps, live, ridden, from, at) {
    const waits = new Set((live ?? []).filter((t) => t.waits).map((t) => t.id));
    return traps.find((t) => t.id !== ridden && inDisc(t, at) && !(inDisc(t, from) && waits.has(t.id)))?.id ?? null;
}

/** The reach of a live trap over a player without the Dark Suit (it kills): the real disc, for a box whose origin is `at`. */
export function lavaTrapReachAt(run, at) {
    if (!lavaTrapFerryOpen() || run.progress('inventory')?.hasDarkSuit) return [];
    return (run.entities('lavaTraps') ?? [])
        .map((t) => ({ t, disc: run.world.proximityHazards.find((h) => h.tag === 'lavatrap' && `lavatrap@${h.x},${h.y}` === t.id)?.disc }))
        .filter(({ t, disc }) => disc && inDisc({ disc }, at) && !(t.waits && inDisc({ disc }, run.state)))
        .map(({ t }) => t.id);
}

/** `solve` under the cap's watch: its answer, with `ferryRode: true` on a refusal (not a cut) that came after a ride. */
export function ferryWatched({ ferryTried, ...request }, cut, solve) {
    const { out, rode } = withLavaTrapFerryWatch(ferryTried === true, () => solve(request));
    return rode && out?.ok === false && !cut(out) ? { ...out, ferryRode: true } : out;
}
export const ferryUnwatched = () => LAVATRAP_FERRY.enabled && watch === null;

/**
 * A page's marks: the goals refused after a ride in the room the player is in. Another room forgets them, and so does a forced
 * re-arrival (the page builds the room again and puts the player back at its entrance); a death there does not.
 */
export function createFerryMarks() {
    let level = null;
    const tried = new Set();
    const key = (goal) => JSON.stringify(goal ?? null);
    return {
        inRoom(now) { if (now !== level) { level = now; tried.clear(); } },
        reArrived() { tried.clear(); },
        note(goal, answer) { if (answer?.ferryRode === true) tried.add(key(goal)); },
        /** The request's field, to spread: none for a goal without a mark. */
        fields: (goal) => (tried.has(key(goal)) ? { ferryTried: true } : {}),
    };
}

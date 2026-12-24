/**
 * F8 lab-maze-rule-locks — **THE LAB'S TOOL "Lock with a rule"**: its state and what its form says. It sits in F3's box after
 * "One-sided lock" and is armed through `mazeLabFeatureTools.createLabFeatureTool`; `mazeLabView` draws the form.
 *
 * ⛔ THIS FILE BUILDS OPS AND NOTHING ELSE: every edit is `mazeRuleLocks.applyRuleLockOp`'s, through the page's edit session.
 * ⛓ TWO RULES. `rule` is the brush's: what the next new lock opens with. With a lock selected the form holds a DRAFT of that
 *   lock's rule, and nothing reaches the room before its button is pressed. Another tool leaves a changed draft where it is.
 * ⛔ TEXTS: all approved exactly as written (⚖ the maintainer 2026-12-22, 21ddceee, items 1 to 3).
 */
import { getObstacle } from './mazeRoomEngine.js';
import { isCountedRule, worldIsPriced } from './mazeDerivationStatus.js';
import { HAND_RULES_FIELD, coveredFeaturesOf } from './mazeHandRule.js';
import { serializeMazeLevel } from './procgenMaze.js';
import { DEFAULT_OBSTACLES } from '../shared/procgen/library.js';
import { nameWithId } from './mazeLabNames.js';
import { RULE_LOCK_TEXTS, hasPicture, nextRuleLockId, onlyTogether, plainRule, ruleLockAt, ruleLockRefusal, sameRule } from './mazeRuleLocks.js';

export const RULE_LOCK_TOOL = Object.freeze({ kind: 'ruleLock', label: 'Lock with a rule', glyph: '⚿' });

export const RULE_LOCK_FORM_TEXTS = Object.freeze({
    newLock: 'New lock. It opens with:',
    thisLock: 'This lock opens with:',
    changeThis: 'Change this tile',
    changeAll: (n) => `Change all ${n} tiles`,
    cancel: 'Cancel',
    notAHandRule: 'This rule opens the lock in the room. A hand rule only changes what the export asks for.',
    shared: (n) => `${n} tiles share this lock.`,
    losesPicture: 'If you change this rule, the lock loses its picture and becomes a plain lock.',
    otherSides: "From some sides this tile asks for something else. This tool doesn't change that.",
    notExported: 'The room can be played, but not exported: with a block, button or strike item in the room, a lock can\'t ask for more than one of an item.',
    unsaved: 'The lock\'s rule isn\'t saved yet. Press "Change this tile" or "Cancel" first.',
});

const copyOf = (rule) => JSON.parse(JSON.stringify(rule));
const tileOf = (key) => key.split(',').map(Number);

/** Does a side of (x, y) ask for something other than the tile's own lock? A closed side asks for nothing. */
const asksElsewhere = (world, x, y, id) => ['N', 'E', 'S', 'W'].some((dir) => ![undefined, null, id].includes(world.entryGates?.get(`${x},${y},${dir}`)));

/**
 * Do the room's `handRules` cover every rule lock it has now? Only then does the export take them in place of a counted rule.
 * ⛓ Asked of the room as it is saved: in the lab its library also holds the built-in records, which no save writes.
 */
const coveredByHand = (world, handRules) => handRules.length > 0
    && coveredFeaturesOf({ ...serializeMazeLevel(world), [HAND_RULES_FIELD]: handRules }).has('rule_gate');

/** One tool state for one room editor. */
export function createLabRuleLockTool() {
    const t = {
        armed: null,
        /** the rule of the next new lock */
        brush: { rule: { rule: 'Has', args: { item_name: '', count: 1 } } },
        /** the selected lock: its tile "x,y", its rule when last seen, and the draft the form edits */
        selected: null,
        /** a field of the form that holds no usable value: the sentence, or null (the view sets it) */
        unread: null,
        /** goes up when the draft is another one, so the view builds its rule editor again */
        rev: 0,
        /** a room that can only be looked at: nothing is selected, so nothing waits to be saved */
        viewOnly: false,

        arm(kind) {
            t.armed = kind === RULE_LOCK_TOOL.kind ? kind : null;
            if (t.selected && !t.unread && sameRule(t.selected.rule, t.selected.seen)) t.drop();
        },

        /** Cancel, and a room that was replaced: the draft goes. */
        drop() { t.selected = null; t.unread = null; t.rev += 1; },

        /**
         * The selected lock `{x, y, id, entry, tiles, changed}`, or null. ⛓ The room may have moved on under the form (UNDO, REDO,
         * an erase): a lock that is gone takes its draft along, and an untouched draft follows the lock's rule.
         */
        selectedIn(world) {
            if (t.selected === null || !world) return null;
            const [x, y] = tileOf(t.selected.key);
            const lock = x < world.width && y < world.height && ruleLockRefusal(world, x, y) === null ? ruleLockAt(world, x, y) : null;
            if (!lock) { t.drop(); return null; }
            const now = lock.entry.clear_rule;
            if (!sameRule(now, t.selected.seen)) {
                if (!t.unread && sameRule(t.selected.rule, t.selected.seen)) { t.selected.rule = copyOf(now); t.rev += 1; }
                t.selected.seen = copyOf(now);
            }
            return { x, y, ...lock, changed: t.unread !== null || !sameRule(t.selected.rule, now) };
        },

        /** Is a changed rule waiting to be saved? */
        waits: (world) => t.selectedIn(world)?.changed === true,

        /** Where the form's rule is kept (`.rule`): the draft's, or the brush's. */
        holder: (world) => (t.selectedIn(world) ? t.selected : t.brush),

        /**
         * The op a click at (x, y) builds. On a lock it selects it, and the op changes nothing; `{refused}` says why it can't be
         * changed, or that another lock's changed rule waits. On any other tile it is a new lock with the rule in the form.
         */
        opAt(world, x, y) {
            if (t.armed === null) return null;
            if (getObstacle(world, x, y)) {
                const no = ruleLockRefusal(world, x, y);
                if (no) return { refused: no.description };
                const { id, entry } = ruleLockAt(world, x, y);
                const key = `${x},${y}`;
                const on = t.selectedIn(world);
                if (on?.changed) {
                    // ⛓ ⚖ the maintainer 2026-12-23: another lock waits for "save or Cancel", the same lock keeps the change. The same
                    //   lock's other tile is then the one "Change this tile" is about.
                    if (on.id !== id) return { refused: RULE_LOCK_FORM_TEXTS.unsaved };
                    t.selected.key = key;
                } else if (!t.viewOnly) {
                    t.drop();
                    t.selected = { key, rule: copyOf(entry.clear_rule), seen: copyOf(entry.clear_rule) };
                }
                return { op: 'setRuleLock', x, y, rule: entry.clear_rule, id, all: false };
            }
            if (t.unread) return { refused: t.unread };
            return { op: 'setRuleLock', x, y, rule: plainRule(copyOf(t.holder(world).rule)), id: nextRuleLockId(world), all: false };
        },

        /** The form's change of the selected lock: on this tile, or on `all` that share it. */
        changeOp(world, all) {
            const on = t.selectedIn(world);
            if (on && t.unread) return { refused: t.unread };
            return on ? { op: 'setRuleLock', x: on.x, y: on.y, rule: plainRule(copyOf(t.selected.rule)), id: on.tiles > 1 && !all ? nextRuleLockId(world) : on.id, all } : null;
        },

        /**
         * What the form shows for `world`: its heading, the notes under the rule, and which buttons it has. `alone`: the
         * single-room page, which has no hand rules and no export. `handRules`: the open room's.
         */
        formIn(world, { alone = false, handRules = [] } = {}) {
            const on = t.selectedIn(world);
            if (t.armed === null && !on?.changed) return null;
            const together = on !== null && onlyTogether(on);
            // ⛓ a new lock, and one tile of several, get a record no hand rule covers
            const staysCovered = on !== null && (on.tiles === 1 || together) && coveredByHand(world, handRules);
            const notes = [
                on?.tiles > 1 ? RULE_LOCK_FORM_TEXTS.shared(on.tiles) : null,
                together ? RULE_LOCK_TEXTS.onlyTogether() : null,
                on && hasPicture(on.entry) ? RULE_LOCK_FORM_TEXTS.losesPicture : null,
                on && asksElsewhere(world, on.x, on.y, on.id) ? RULE_LOCK_FORM_TEXTS.otherSides : null,
                !alone && !staysCovered && worldIsPriced(world) && isCountedRule(t.holder(world).rule) ? RULE_LOCK_FORM_TEXTS.notExported : null,
                alone ? null : RULE_LOCK_FORM_TEXTS.notAHandRule,
            ].filter(Boolean);
            return {
                on, heading: on ? RULE_LOCK_FORM_TEXTS.thisLock : RULE_LOCK_FORM_TEXTS.newLock, notes,
                changeThis: on !== null && !together, changeAll: on !== null && on.tiles > 1 ? on.tiles : 0,
            };
        },
    };
    return t;
}

/* ── the two lists beside the Item and Obstacle brushes ─────────────── */

/**
 * What the brush of a list places in the room on the screen: `now`, unless it was `chosen` in the list and this room (after an
 * UNDO, say) does not have it. Then the brush is back at `first`, what it places before anything is chosen.
 */
export const stillPlaced = (choices, now, chosen, first) => (chosen && !choices.some((c) => c.value === now) ? first : now);

/** The label of both lists. */
export const PLACES_LABEL = 'Places';

/**
 * What a brush can place, `[{value, label}]`, or null for a brush without a list: the coloured key doors, and every item the
 * room knows. `chosen` is what it places now, so it is in the list whatever it is.
 */
export function placesChoices(type, world, chosen) {
    const lib = (type === 'item' ? world?.itemLib : type === 'obstacle' ? world?.obstacleLib : null) ?? null;
    if (lib === null) return null;
    const isDoor = (id) => DEFAULT_OBSTACLES[id]?.feature === 'colored_doors_and_keys';
    return Object.keys(lib).filter((id) => type === 'item' || id === chosen || isDoor(id)).map((id) => ({ value: id, label: nameWithId(lib, id) }));
}

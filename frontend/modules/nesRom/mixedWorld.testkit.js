/** Test helper (not a test): maze worlds with some rooms of another kind, made in memory. */
import { has, reached, roomRules } from './reachedWorld.testkit.js';

/** `rules` with the rooms `names` as rooms of another kind: their exits stay, nothing of a maze does. */
export function otherKind(rules, names, substrate = 'text_adventure') {
    const out = structuredClone(rules);
    for (const n of names) {
        const { exits } = out.preset_sidecars['1'][n].playable_payload;
        out.preset_sidecars['1'][n] = { substrate, playable_payload: { exits } };
    }
    return out;
}

/** Yard (Key) and Cave (Goal) are mazes, Inn (Lamp) between them is not; Cave's way to the Yard asks for the Lamp, or as `lock` says. */
export const yardRules = ({ lock = has('Lamp'), inn = has('Key') } = {}) => roomRules({
    Yard: { exits: [{ to: 'Inn', x: 7, y: 2, rule: inn }, { to: 'Cave', x: 0, y: 4, rule: lock }], items: [{ item: 'Key', x: 5, y: 1 }] },
    Inn: { exits: [{ to: 'Yard', x: 0, y: 2 }, { to: 'Cave', x: 7, y: 2 }], items: [{ item: 'Lamp', x: 3, y: 3 }] },
    Cave: { exits: [{ to: 'Inn', x: 0, y: 1 }, { to: 'Yard', x: 7, y: 4, rule: lock }], items: [{ item: 'Goal', x: 3, y: 5 }] },
});
export const mixedYard = (o) => otherKind(yardRules(o), ['Inn']);
/** The same world, begun in the room of another kind. */
export function startsAtInn(rules) {
    const out = structuredClone(rules);
    out.regions['1'].Menu.exits[0].connected_region = 'Inn';
    return out;
}
export { has, reached };

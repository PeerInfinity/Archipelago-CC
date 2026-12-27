/** How Idle Loops draws a saved queue: every action of the real engine has its picture and the name the game shows. */
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeContext, ROOT } from '../omsi-loops/test/harness.mjs';
import { omsiActionImage, omsiActionName } from './omsiLoopQueue.js';
import { convertPlanToQueue, substrateRegistryEntry } from './omsiSubstrateWrapperLibrary.js';

class El {
    constructor(tag) { Object.assign(this, { tag, kids: [], on: {}, className: '' }); }
    get ownerDocument() { return { createElement: (tag) => new El(tag) }; }
    append(...kids) { for (const k of kids) { if (k instanceof El) k.parent = this; this.kids.push(k); } }
    addEventListener(name, f) { this.on[name] = f; }
    replaceWith(el) { this.parent.kids.splice(this.parent.kids.indexOf(this), 1, el); }
    get text() { return this.kids.map((k) => k.text ?? (k.tag ? '' : k)).join(' ').trim(); }
}
const drawn = (plan, more = {}) => {
    const el = new El('div');
    substrateRegistryEntry.savedQueue.draw(el, { recording: { actions: convertPlanToQueue(plan), ...more } });
    return el.kids;
};
const step = (name, loops = 1, disabled = false) => ({ name, loops, disabled });

describe('every action of the engine', () => {
    const { ev } = makeContext(7, ['managed.js']);
    const actions = JSON.parse(ev('JSON.stringify(totalActionList.map((a) => ({ id: a.name, image: a.imageName, xml: Action.xmlNameFor(a.name) })))'));
    const texts = fs.readFileSync(`${ROOT}/lang/en-EN/game.xml`, 'utf8').split(/^ {4}<\/?actions>$/mu)[1];
    const label = (xml) => texts.match(new RegExp(`<${xml}>\\s*(?:<!--[\\s\\S]*?-->\\s*)*<label>([^<]*)</label>`))?.[1];

    it('has the picture the engine gives it, and the file is there', () => {
        expect(actions.length).toBeGreaterThan(0);
        expect(actions.map((a) => omsiActionImage(a.id))).toEqual(actions.map((a) => a.image));
        expect(actions.filter((a) => !fs.existsSync(`${ROOT}/img/${a.image}.svg`))).toEqual([]);
    });
    it('has the name the game shows', () => {
        expect(actions.map((a) => [a.id, omsiActionName(a.id)])).toEqual(actions.map((a) => [a.id, label(a.xml)]));
    });
});

describe('a saved queue', () => {
    it('a picture for each step, in order, with its count but no ×1; the name as hint and for a screen reader', () => {
        const boxes = drawn([step('Smash Pots', 10), step('Buy Mana Z1'), step('Wander', 0)]);
        expect(boxes.map((b) => [b.kids[0].src, b.kids[0].alt, b.text, b.title])).toEqual([
            ['./modules/omsi-loops/img/smashPots.svg', 'Smash Pots', '×10', 'Smash Pots ×10'],
            ['./modules/omsi-loops/img/buyManaZ1.svg', 'Buy Mana', '', 'Buy Mana'],
            ['./modules/omsi-loops/img/wander.svg', 'Wander', '×0', 'Wander ×0']]);
    });
    it('a step that is switched off is pale and says so', () => {
        expect(drawn([step('Wander', 2, true), step('Wander', 2)]).map((b) => [b.className.includes('switched-off'), b.title]))
            .toEqual([[true, 'Wander ×2 (switched off)'], [false, 'Wander ×2']]);
    });
    it('⇥ at the end, only where it leaves the room', () => {
        expect(drawn([step('Wander')], { exit: { name: 'exit_1', to: 'B' } }).at(-1)).toMatchObject({ title: 'leaves this room', kids: ['⇥'] });
        expect(drawn([step('Wander')], { exit: null }).map((b) => b.text)).toEqual(['']);
    });
    it('a picture that does not load gives way to the name; an address is never cut short by one', () => {
        const [box] = drawn([step('Dig #4?/x', 3)]);
        expect(box.kids[0].src).not.toMatch(/[#?]|img\/.*\//);
        box.kids[0].on.error();
        expect(box.text).toBe('Dig #4?/x ×3');
    });
    it('nothing recorded draws nothing', () => {
        const el = new El('div');
        substrateRegistryEntry.savedQueue.draw(el, { recording: null });
        expect(el.kids).toEqual([]);
    });
});

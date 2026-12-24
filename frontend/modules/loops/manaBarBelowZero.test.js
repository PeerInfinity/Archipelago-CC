import { describe, expect, it } from 'vitest';
import { LoopRenderer } from './loopRenderer.js';

/** A width as a browser keeps it: a negative one is refused, and the old one stays. */
function bar() {
    let width = '65%';
    return { style: { get width() { return width; }, set width(v) { if (!v.startsWith('-')) width = v; } } };
}

describe('the Loops panel\'s mana bar', () => {
    const fill = bar(); const text = {};
    const parts = { '.mana-container': { querySelector: (s) => (s === '.mana-bar-fill' ? fill : text) } };
    const show = (current, max) => {
        LoopRenderer.prototype.updateManaDisplay.call({ loopUI: { structureBuilt: true }, rootElement: { querySelector: (s) => parts[s] } }, current, max);
        return [fill.style.width, text.textContent];
    };
    it('is empty below zero, and the number says the debt', () => {
        expect(show(-20, 100)).toEqual(['0%', '-20/100']);
    });
    it('follows the mana above zero, as before', () => {
        expect(show(63, 100)).toEqual(['63%', '63/100']);
    });
});

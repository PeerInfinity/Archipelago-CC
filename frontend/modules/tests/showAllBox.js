/**
 * "Show All Regions" of the Regions panel for in-app rows that send the panel to a region. A region that is not in the path ticks the
 * box, and that is kept over a reload (⚖ the maintainer 2026-12-27, b37e1c0e): a row sets the box at its start and puts it back.
 */
const box = () => document.querySelector('#show-all-regions');
/** Tick or untick it, by the box's change event whatever the box says. */
export const showAll = (on) => { if (box()) { box().checked = on; box().dispatchEvent(new Event('change')); } };

/** Show All off. Returns what puts it back. */
export function showAllOff() {
    const was = !!box()?.checked;
    showAll(false);
    return () => showAll(was);
}

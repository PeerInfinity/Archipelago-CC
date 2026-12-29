/**
 * In-app test for the Concept Library panel: opened by its event, it loads the packs, filters, and opens a card whose texts
 * carry their marks; and a panel that is built but hidden reads nothing until it is on the screen (a real
 * IntersectionObserver, which vitest has none of).
 *
 * What to look for is read off the panel's own entries, never typed: a thing with several marks, a filter that finds some.
 * The row starts from a closed panel and closes it again.
 */
import { registerTest } from '../testRegistry.js';
import { getPanelUi } from '../../../app/core/panelUiRegistry.js';
import { ConceptLibraryPanelUI } from '../../conceptLibraryPanel/conceptLibraryPanelUI.js';
import { MARKS, entryMarks, filterEntries, textsOf } from '../../conceptLibraryPanel/conceptLibrary.js';
import { browserPackIo } from '../../procgenPipeline/worldContent.js';

const PANEL = 'conceptLibraryPanel';
const TIMEOUT_MS = 15000;
const POLL_MS = 50;
const HIDDEN_MS = 400;   // how long the hidden panel is watched; the observer answers within a frame or two

const tabItem = () => (window.goldenLayoutInstance?.getAllContentItems?.() ?? [])
    .find((it) => it.isComponent && (it.container?.componentType ?? it.componentType) === PANEL) ?? null;
const rows = (root) => [...root.querySelectorAll('.cl-entry')];

async function closePanel(tc) {
    if (tabItem()) await window.panelManager.destroyPanelByComponentType(PANEL);
    tc.reportCondition('the panel has no tab', await tc.pollForCondition(() => tabItem() === null, 'the tab to be gone', TIMEOUT_MS, POLL_MS));
}

async function hiddenPanelReadsNothing(tc) {
    let reads = 0;
    const io = browserPackIo();
    const ui = new ConceptLibraryPanelUI(null, {}, PANEL, { packIo: () => ({ ...io, readJson: (url) => { reads += 1; return io.readJson(url); } }) });
    const box = document.createElement('div');
    box.style.cssText = 'display:none;position:fixed;top:0;left:0;width:300px;height:200px;z-index:9999';
    box.append(ui.getRootElement());
    document.body.append(box);
    try {
        await new Promise((r) => setTimeout(r, HIDDEN_MS));
        tc.assertEqual('files read while the panel is hidden', 0, reads);
        box.style.display = 'block';
        tc.reportCondition('shown, it reads the packs', await tc.pollForCondition(() => ui.entries.length > 0, 'the hidden panel to load once shown', TIMEOUT_MS, POLL_MS));
    } finally {
        ui.observer.disconnect();
        box.remove();
    }
}

async function conceptLibraryPanelShowsSources(tc) {
    await closePanel(tc);
    try {
        tc.eventBus.publish('ui:activatePanel', { panelId: PANEL });
        const ui = () => (tabItem() ? getPanelUi(tabItem().container) : null);
        const loaded = await tc.pollForCondition(() => ui()?.entries.length > 0, 'the library to load', TIMEOUT_MS, POLL_MS);
        tc.reportCondition('the panel opens and loads', loaded);
        if (!loaded) return tc.getOverallResult();
        const panel = ui();
        const root = panel.getRootElement();
        tc.assertEqual('nothing failed to load', 0, root.querySelectorAll('.cl-failed').length);
        tc.assertEqual('one row per entry', panel.entries.length, rows(root).length);

        const mixed = panel.entries.find((e) => entryMarks(e).length >= 3);
        tc.reportCondition('some entry has three kinds of source', Boolean(mixed));
        panel.searchEl.value = mixed.name;
        panel.searchEl.dispatchEvent(new Event('input'));
        const found = rows(root).map((r) => r.dataset.id);
        tc.reportCondition(`the search for "${mixed.name}" finds it among fewer rows (${found.length})`,
            found.includes(mixed.id) && found.length < panel.entries.length);
        const row = rows(root).find((r) => r.dataset.id === mixed.id);
        row.querySelector('.cl-row').click();
        await tc.pollForCondition(() => row.querySelector('.cl-card') !== null, 'the card', TIMEOUT_MS, POLL_MS);
        const marks = [...row.querySelectorAll('.cl-card .cl-text')].map((t) => t.querySelector('.cl-mark')?.textContent);
        tc.assertEqual('every text of the card has a mark', textsOf(mixed).length, marks.filter(Boolean).length);
        tc.assertEqual('the marks on the card', entryMarks(mixed).map((m) => MARKS[m]).join(', '),
            Object.values(MARKS).filter((m) => marks.includes(m)).join(', '));

        panel.clearFilters();
        panel.sourceEl.value = 'unreviewed';
        panel.sourceEl.dispatchEvent(new Event('input'));
        const expected = filterEntries(panel.entries, { source: 'unreviewed' }).length;
        tc.reportCondition(`"not reviewed yet" finds some, and each row says so (${expected})`, expected > 0 && rows(root).length === expected
            && rows(root).every((r) => r.querySelector('.cl-row .cl-unreviewed')));

        await hiddenPanelReadsNothing(tc);
    } finally {
        await closePanel(tc);
    }
    return tc.getOverallResult();
}

registerTest({
    id: 'concept-library-panel-shows-sources',
    name: 'Concept Library: opens, filters, and marks where each text comes from',
    description: 'Opens the Concept Library, finds an entry with three kinds of source by its name, opens its card and reads a mark '
        + 'on every text, filters by "not reviewed yet", and holds that a hidden panel reads no file until it is shown.',
    testFunction: conceptLibraryPanelShowsSources,
    category: 'Concept library',
});

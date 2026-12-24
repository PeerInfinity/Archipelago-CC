/**
 * ⛓ BRING A GROUP OF REGIONS INTO VIEW (AN-PANEL-1; the public function `viewRegions`, first used by the Action Nodes
 * panel's "View in Region Graph").
 *
 * `viewRegions(ui, names)` fits the panel on what draws those regions: the box they stand in when they share one
 * (subRegionGroups.js), else their nodes (a merged group's node for its members). It changes no selection, path or setting.
 *
 * ⛓ THE WISH IS HELD (`ui.regionsView`), because a graph just opened or shown fits itself on everything later: on its
 * show, on a rebuild with saved positions, and at the end of its layout. The three places re-apply it
 * (`applyRegionsView`). It is dropped, and never fires late, when the player touches the graph (`dropRegionsView` on a
 * press, wheel or key), when the graph's tab is hidden again, when something else is centred, and when the graph is
 * rebuilt without those regions.
 */
import { graphNodeIdOf, isRegionGroupNode } from './subRegionGroups.js';

const PADDING = 30;

/** What draws `names` in this graph: their shared box, or their visible nodes. Empty when none is drawn. */
function drawn(ui, names) {
    const cy = ui.cy;
    const ids = [...new Set(names.map((n) => graphNodeIdOf(ui, n)))];
    const nodes = ids.map((id) => cy.getElementById(id)).filter((n) => n.length > 0 && n.visible());
    if (!nodes.length) return null;
    const box = nodes[0].parent();
    if (box.length && isRegionGroupNode(box, 'box') && nodes.every((n) => n.parent().id() === box.id())) return box;
    return nodes.reduce((all, n) => all.union(n), cy.collection());
}

/** Bring `names` into view now, or as soon as the graph is shown and its layout has settled. */
export function viewRegions(ui, names) {
    if (!names?.length) return false;
    ui.regionsView = { names: [...names] };
    ui.pendingCentreOn = null; // the last wish wins
    return applyRegionsView(ui);
}

/** Apply the held wish. → true when it moved the view (the caller then does not fit); false when there is none, or not yet. */
export function applyRegionsView(ui) {
    const wish = ui?.regionsView;
    const cy = ui?.cy;
    if (!wish || !cy || cy.width() === 0 || ui.isLayoutRunning) return false;
    const eles = drawn(ui, wish.names);
    if (!eles) return false;
    cy.stop();
    cy.animate({ fit: { eles, padding: PADDING } }, { duration: 300 });
    // A DOM readout, as `data-centred-on`: which box (or the first region) was brought into view, and when.
    if (ui.rootElement?.dataset) {
        Object.assign(ui.rootElement.dataset, { viewedRegions: eles.length === 1 ? eles.id() : wish.names[0], viewedRegionsAt: String(Date.now()) });
    }
    return true;
}

export function dropRegionsView(ui) {
    if (ui) ui.regionsView = null;
}

/** After a rebuild: a graph that draws none of the regions drops the wish (another world); else it is applied again. */
export function regionsViewAfterRebuild(ui) {
    if (!ui?.regionsView) return;
    if (!ui.regionsView.names.some((n) => ui.cy.getElementById(graphNodeIdOf(ui, n)).length > 0)) dropRegionsView(ui);
    else applyRegionsView(ui);
}

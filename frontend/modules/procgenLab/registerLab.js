/**
 * procgenLab/registerLab — **WHAT EACH LAB MODULE DOES AT `register()`.**
 * Shared by `mazeProcgenLabPanel` and `seedlingProcgenLabPanel` (slice
 * `procgen-lab-split`).
 *
 * ⛔⛔ EACH LAB REGISTERS ITS OWN BUS DECLARATIONS, NOT THE SHARED MODULE. A
 * disabled module is never imported or registered (`moduleLoader.js`), and the
 * bus refuses an unregistered publisher: it warns and DROPS the publish. Had the
 * `procgenLab` module held these, turning it off would leave both labs
 * publishing into nothing, a SEND that reported success and did nothing.
 * Registering the same event from two modules is allowed: each module is one
 * more registered publisher.
 */

import { ProcgenLabPanelUI } from './procgenLabPanelUI.js';
import { HOST_TO_PAGE, PAGE_TO_HOST } from '../procgenCore/labProtocol.js';
import { LAB_MODULES, SHARED_LAB_MODULE_ID } from './labModules.js';

const STYLESHEET = 'modules/procgenLab/procgenLabPanel.css';
let stylesheetAdded = false;

/**
 * The moduleInfo of one lab module. ⛓ `title` and `description` come from
 * `LAB_MODULES`, the same table the tab titles and the refusals read.
 */
export function labModuleInfo(substrate) {
    const lab = LAB_MODULES[substrate];
    return {
        name: lab.moduleId,
        title: lab.title,
        componentType: lab.componentType,
        docs: 'docs/json/user/modules/procgenLab.md',
        icon: '🧪',
        column: 3,
        category: 'Procgen Infrastructure Panels',
        description: lab.description,
        /**
         * ⚖ the maintainer 2026-12-14 (Q4 "Keep"): a reader may open a second lab
         * of the same kind. Each instance derives its own iframeId.
         */
        allowMultipleInstances: true,
        /**
         * `iframeAdapter`: the page talks over it. `procgenLab`: the shared
         * module that owns the lab sets. The code is reached by plain ES import,
         * so a lab works whatever the shared module's box says.
         */
        requires: ['iframeAdapter', SHARED_LAB_MODULE_ID],
    };
}

/** The panel class of one lab: the shared UI with its substrate fixed. */
export function labPanelClass(substrate) {
    const lab = LAB_MODULES[substrate];
    const cls = class extends ProcgenLabPanelUI {};
    cls.substrate = substrate;
    Object.defineProperty(cls, 'name', { value: `${lab.componentType}UI` });
    return cls;
}

/**
 * The stylesheet and the bus declarations of one lab module. ⛓ The panel itself
 * is registered by the lab's own `index.js` (`labPanelClass`).
 */
export function registerLabBus(registrationApi) {
    // ⛓ ONE stylesheet for both labs: the second lab to register finds it added.
    if (typeof document !== 'undefined' && !stylesheetAdded) {
        stylesheetAdded = true;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = STYLESHEET;
        document.head.appendChild(link);
    }

    // ⛓ HOST → PAGE: this module is the publisher.
    for (const event of HOST_TO_PAGE) registrationApi.registerEventBusPublisher(event);
    /**
     * ⛓⛓ PAGE → HOST: the panel SUBSCRIBES to these; the publisher is the
     * adapter, which registers `iframe_<iframeId>` dynamically at publish time
     * (`iframeAdapterCore.handlePublishEventBus`). ⛔ The intent is declared
     * here anyway so the Modules panel shows every one of them as part of this
     * module's contract: a vocabulary that appears in the app only when a
     * frame happens to be connected is a vocabulary nobody can look up.
     */
    for (const event of PAGE_TO_HOST) registrationApi.registerEventBusSubscriberIntent(event);
    /**
     * ⛓⛓⛓ **AND THE TWO THE REVERSE LINK FORWARDS ONTO** (APWorld editor hub,
     * H4c). `procgenLab:openInApworldEditor` arrives from a page (above); this
     * panel then republishes it on the app's own bus as the pipeline and the
     * marking tool already do. ⛔ The bus REFUSES an unregistered publisher.
     */
    registrationApi.registerEventBusPublisher('apworldEditor:loadRules');
    registrationApi.registerEventBusPublisher('ui:activatePanel');
    /**
     * ⛔ THE RESEND CUE. `iframe:appReady` is how the panel learns its frame is
     * subscribed and can receive the `load`/`navigate` it queued (see
     * `procgenLabPanelUI`'s docblock, and `architecture_init_event_races`,
     * mechanism 2, re-publish on ready).
     */
    registrationApi.registerEventBusSubscriberIntent('iframe:appReady');
}

/**
 * welcomeOverlay.js — the welcome card's DOM: a backdrop with a centred card on document.body. It is
 * not a Golden Layout panel and not a mode.
 *
 * Keyboard and focus (js-38's handshake OK):
 *   - role=dialog, aria-modal, aria-labelledby the title;
 *   - focus starts on the default choice, and Tab / Shift-Tab stay inside the card;
 *   - Esc = the default choice;
 *   - focus goes back to whatever held it when the card opened.
 *   - a click on the dimmed backdrop (outside the card) = the default choice, as Esc
 *     (⚖ the maintainer 2026-12-10, uuid bac6b7b0: "Closes the card").
 * "Don't show this again" is read when the card closes, whichever way it closes.
 */

export const ROOT_CLASS = 'welcome-backdrop';
export const CARD_CLASS = 'welcome-card';
export const DONT_SHOW_CLASS = 'welcome-dont-show';
export const TITLE_ID = 'welcome-card-title';
export const TITLE_TEXT = 'Welcome to Archipelago JSON Tools';
export const INTRO_TEXT = 'A tracker and toolkit for Archipelago worlds. How would you like to start?';
export const DONT_SHOW_TEXT = "Don't show this again";
export const REOPEN_HINT = 'You can bring this back from Quick Launch (Welcome) or Options.';

/** ⚖ the maintainer (bac6b7b0): a click on the backdrop closes the card as the default choice. */
export const BACKDROP_CLICK_CLOSES = true;

const FOCUSABLE = 'button, input, [href], [tabindex]:not([tabindex="-1"])';

/**
 * @param {object} opts
 * @param {Document} opts.doc
 * @param {ReadonlyArray<{id: string, label: string, blurb: string}>} opts.choices
 * @param {string} opts.defaultChoice  focused first; Esc chooses it
 * @param {(choiceId: string, dontShowAgain: boolean) => void} opts.onClose
 * @returns {{ element: HTMLElement, close: (choiceId: string) => void, isOpen: () => boolean }}
 */
export function createWelcomeOverlay({ doc, choices, defaultChoice, onClose }) {
    const previousFocus = doc.activeElement;
    const root = doc.createElement('div');
    root.className = ROOT_CLASS;

    const card = doc.createElement('div');
    card.className = CARD_CLASS;
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', TITLE_ID);

    const title = doc.createElement('h2');
    title.id = TITLE_ID;
    title.textContent = TITLE_TEXT;
    const intro = doc.createElement('p');
    intro.className = 'welcome-intro';
    intro.textContent = INTRO_TEXT;
    card.append(title, intro);

    const list = doc.createElement('div');
    list.className = 'welcome-choices';
    let defaultButton = null;
    for (const choice of choices) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'welcome-choice';
        button.dataset.welcomeAction = choice.id;
        const label = doc.createElement('span');
        label.className = 'welcome-choice-label';
        label.textContent = choice.label;
        const blurb = doc.createElement('span');
        blurb.className = 'welcome-choice-blurb';
        blurb.textContent = choice.blurb;
        button.append(label, blurb);
        button.addEventListener('click', () => close(choice.id));
        if (choice.id === defaultChoice) {
            button.classList.add('welcome-default');
            defaultButton = button;
        }
        list.appendChild(button);
    }
    card.appendChild(list);

    const footer = doc.createElement('div');
    footer.className = 'welcome-footer';
    const dontShowLabel = doc.createElement('label');
    dontShowLabel.className = DONT_SHOW_CLASS;
    const dontShow = doc.createElement('input');
    dontShow.type = 'checkbox';
    dontShowLabel.append(dontShow, doc.createTextNode(` ${DONT_SHOW_TEXT}`));
    const hint = doc.createElement('span');
    hint.className = 'welcome-hint';
    hint.textContent = REOPEN_HINT;
    footer.append(dontShowLabel, hint);
    card.appendChild(footer);
    root.appendChild(card);

    let open = true;

    function onKeydown(e) {
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close(defaultChoice);
            return;
        }
        if (e.key !== 'Tab') return;
        const items = [...card.querySelectorAll(FOCUSABLE)];
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        const active = doc.activeElement;
        if (e.shiftKey && (active === first || !card.contains(active))) {
            e.preventDefault();
            last.focus();
        } else if (!e.shiftKey && (active === last || !card.contains(active))) {
            e.preventDefault();
            first.focus();
        }
    }
    root.addEventListener('keydown', onKeydown);
    root.addEventListener('click', (e) => {
        if (BACKDROP_CLICK_CLOSES && e.target === root) close(defaultChoice);
    });

    function close(choiceId) {
        if (!open) return;
        open = false;
        root.remove();
        if (previousFocus && typeof previousFocus.focus === 'function' && doc.contains(previousFocus)) {
            previousFocus.focus();
        }
        onClose(choiceId, dontShow.checked);
    }

    doc.body.appendChild(root);
    (defaultButton ?? card.querySelector(FOCUSABLE))?.focus();

    return { element: root, close, isOpen: () => open };
}

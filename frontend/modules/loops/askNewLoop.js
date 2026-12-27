/**
 * The question before a click of the player that takes out or changes a move already made, which starts a new loop at once
 * (⚖ the maintainer 2026-12-27, fc4584eb). `loopState.confirmNewLoop` asks it, before anything is changed.
 */
/** Replaced in tests. The browser's own dialog stops the page while it is open, and with it the queue and every game. */
export const dialogs = { confirm: (message) => globalThis.window?.confirm?.(message) ?? true };

export const newLoopQuestion = ({ changes = false } = {}) => `This ${changes ? 'changes' : 'removes'} a move that brought you here, so a new loop starts now. What you are doing in this room ends. Go on?`;

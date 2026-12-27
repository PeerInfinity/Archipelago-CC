/**
 * The question before a click of the player that takes out or changes a move already made, which starts a new loop at once
 * (⚖ the maintainer 2026-12-27, fc4584eb). `loopState.confirmNewLoop` asks it, before anything is changed.
 */
/** Replaced in tests. The browser's own dialog stops the page while it is open, and with it the queue and every game. */
export const dialogs = { confirm: (message) => globalThis.window?.confirm?.(message) ?? true };

/** A click on a map while a room is played by hand (⚖ the maintainer 2026-12-27, 5f658445). */
export const BY_HAND_QUESTION = 'A click on the map starts a new loop now, because you are playing a room by hand. What you are doing in this room ends. Go on?';

export const newLoopQuestion = ({ changes = false } = {}) => `This ${changes ? 'changes' : 'removes'} a move that brought you here, so a new loop starts now. What you are doing in this room ends. Go on?`;

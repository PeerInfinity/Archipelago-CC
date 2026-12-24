/**
 * nesRom/worldRefusal (nes-maze-rom S23): what the converter throws when the WORLD cannot be an NES ROM: too big, a rule or a
 * mechanism the ROM does not play, more than the NES can show. The Maze panel then goes back to the JS view and says why
 * (⚖ the maintainer 2026-12-24, "A: back to JS, say why"; `nesMaze/nesMazeRom.js`), so the message is a sentence a player reads,
 * with no module name. Anything else thrown (a TypeError, a broken engine file, a caller's mistake) is a program error and
 * stays "Build failed: …".
 */
export class WorldRefusal extends Error {
    constructor(message, extra = {}) {
        super(message);
        this.name = 'WorldRefusal';
        Object.assign(this, extra);
    }
}

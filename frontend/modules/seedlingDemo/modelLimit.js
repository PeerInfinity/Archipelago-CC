/**
 * seedlingDemo/modelLimit — ⛓ hammer-phase MODEL-LIMIT REFUSAL (joint hammer + fidelity-31 slice).
 *
 * `ModelLimit` is the class of `levelRun`'s HONEST "this run cannot place / cannot model this" throws: a room or a
 * step the model knowingly does not represent (a WandShot that would meet an Enemy-typed body the run holds no box
 * for, two "Enemy" bodies under one shot whose `collideTypes` order the run does not hold, …). They were plain
 * `Error`s; the message is UNCHANGED — only the class is new, so a reader can name the limit by its class and fields
 * instead of matching words.
 *
 * Fields: `limit` (a stable id for WHICH limit, e.g. `wandshot-unboxed-bodies`), `level` (the level number) and
 * `bodies` (the body ids the limit names, `tag@x,y`, where `tag` is the body's kind — e.g. `iceturret@x,y` for an ice
 * turret; `[]` when it names none).
 *
 * Both sides import it: `levelRun` throws it; the solver (`solverBot`, under `SEEDLING_MODEL_LIMIT_REFUSAL`) names it a
 * refusal. ⛔ No string matching anywhere: the class is the contract.
 */
export class ModelLimit extends Error {
    /**
     * @param {string} message  the throw's own words, verbatim
     * @param {{limit: string, level: number, bodies?: string[]}} fields
     */
    constructor(message, { limit, level, bodies = [] }) {
        super(message);
        this.name = 'ModelLimit';
        this.limit = limit;
        this.level = level;
        this.bodies = [...bodies];
    }
}

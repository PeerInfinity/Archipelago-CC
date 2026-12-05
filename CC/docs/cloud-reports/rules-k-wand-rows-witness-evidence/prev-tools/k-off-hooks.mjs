// Loader hook (evidence only): serve seedlingChaserPursuitGuard.js with stampChaserGuards stubbed to stamp nothing, so the
// census can diff the atlas built WITH Rule K against the atlas built WITHOUT it. Nothing on disk changes.
export async function load(url, context, next) {
    const out = await next(url, context);
    if (url.endsWith('/scripts/procgen/seedlingChaserPursuitGuard.js')) {
        const src = String(out.source).replace('export function stampChaserGuards(room, { armOf = killArmOf, ...opts } = {}) {',
            'export function stampChaserGuards(room, { armOf = killArmOf, ...opts } = {}) {\n    if (process.env.K_OFF === "1") return { grid: room.onto ?? room.grid, guards: [], dropped: [], refused: [], charged: [] };');
        if (src === String(out.source)) throw new Error('k-off hook: anchor not found');
        return { ...out, source: src };
    }
    return out;
}

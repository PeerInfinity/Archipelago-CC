/**
 * seedlingDemo/featureLabels — **WHICH SEEDLING ENTITY CLASSES REALISE EACH FEATURE CONCEPT** (content sets C0;
 * ⚖ the user 2026-12-05 R4 "Maze edit half + labels").
 *
 * Seedling's half of the feature concepts (`procgenCore/featureConcepts.js`) is LABELS ONLY: for each feature, the
 * entity tags (`levelWorld.ENTITY_CLASSES` keys) whose instances the game uses for it. No behaviour, no editor, no
 * conversion: the Seedling editor and the Seedling → maze producer are unchanged (parked P2/P3). The table is not on
 * Seedling's registry entry yet (P3 attaches it).
 *
 * ⛔ A LABEL IS NOT A GUESS (the `entityBlocks.js` discipline). A feature whose Seedling side is terrain or the
 * player's own action, or that the producer reduces from many classes, has `tags: []` and says why. Every tag
 * listed was MEASURED: it names the class of a record the maze edit half assigns to the feature in the committed
 * Seedling-derived maze rooms (the producer writes `<tag>@x,y` into record names), or is the class the producer
 * maps the feature from (`src`).
 *
 * ⛔ DATA ONLY: no import. `featureLabels.test.js` holds every tag to `ENTITY_CLASSES` and every feature id to
 * `FEATURE_CONCEPTS`.
 */

const label = (tags, why, src) => Object.freeze({ tags: Object.freeze([...tags]), why, src });

export const SEEDLING_FEATURE_LABELS = Object.freeze({
    interior_exit: label(['teleporter', 'stairsup', 'stairsdown'],
        'the transition triggers (`type: Teleporter`); a seam between screens has no entity',
        'regionAtlasMazeProjection.js `isTeleporter: exit.kind === \'teleporter\'`; levelWorld.js ENTITY_CLASSES transitions'),
    entry_gate: label([],
        'terrain: a water climb is a property of the tiles crossed, and a sided entry is the gate of a one-sided lock',
        'regionAtlasMazeProjection.js entry gates'),
    rule_gate: label([],
        'the producer reduces MANY classes to a rule gate (locks, kill-locks, chests, NPC gates, the final door); no one class is it',
        'census: rule-gate records name bosslock, lock, rocklock, wandlock, magicallock, shieldlock(norm), finaldoor, burnabletree, chest, watcher, yeti, lightpole, rope'),
    held_door: label(['lock'],
        'an Activators lock whose group has a button in the level opens while the group is held',
        'regionAtlasMazeProjection.js `kind: \'door\'`, `clear_set: [[groupToken(group)]]`'),
    breakable_rock: label(['breakablerock'],
        'struck by an item action (sword, spear, fire)',
        'census: rock records name breakablerock'),
    light_pole: label(['lightpole'], 'lit by a hit from a stance', 'census: pole records name lightpole'),
    rope: label(['rope'], 'cut by a strike (`RopeStart`)', 'census: rope records name rope'),
    one_sided_lock: label(['bosslock', 'shieldlock', 'shieldlocknorm', 'lock', 'rocklock', 'magicallock'],
        'locks whose opening event is raised from one side (a probe line or an opening side)',
        'census: records with an event probe / opens_from name these classes'),
    strike_action: label([], 'the player\'s own item use, not an entity', 'regionAtlasMazeProjection.js action_lib'),
    button: label(['button'], 'pressed while something stands on it', 'levelWorld.js ENTITY_CLASSES.button'),
    latching_button: label(['buttonroom'],
        'an in-room ButtonRoom the rules minted a press event for',
        'seedlingAtlasAnalysis.js latches (`entity.type !== \'buttonroom\'` refused)'),
    block_kind: label(['pushableblock', 'pushableblockfire', 'pushableblockspear'],
        'walk-pushed, or moved by Fire / the Spear', 'levelWorld.js ENTITY_CLASSES pushables'),
    block_sink: label([], 'terrain: water, lava and pit tiles swallow a block', 'regionAtlasMazeProjection.js block_sinks'),
    arrow_trap: label(['arrowtrap'], 'fires down a lane while armed', 'census: trap records name arrowtrap'),
    lava_pull: label(['lavatrap'], 'the LavaTrap tongue reels a Dark-Suited player onto it', 'census: pull records name lavatrap'),
    pulser: label(['pulser'], 'pushes blocks off its reach on a schedule', 'combat.js PUZZLEMENT_HAZARDS.pulser'),
    moving_hazard: label([],
        'no Seedling class is projected onto the maze\'s cyclic moving hazard today (the moving-hazard content pack is the user\'s open decision)',
        'maze content modules'),
});

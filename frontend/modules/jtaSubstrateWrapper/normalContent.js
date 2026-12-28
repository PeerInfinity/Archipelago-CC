/**
 * The game's own content, to go back to after a world with content of its own (⚖ the maintainer 2026-12-28). `loadGameData`
 * swaps the game's tables in place and has no way back, and the document of the normal content that we keep is not word for word
 * what the game was built with. So the tables are remembered as the page came up, and put back as they were.
 */

/** `load(name)` imports a module of the running game's build. → `putBack()`: the normal content, and the run of its own save. */
export async function rememberNormalContent(load) {
    const [game, sim, skills, perks, items, prestige, zones] = await Promise.all(
        ['game', 'simulation', 'skills', 'perks', 'items', 'prestige_upgrades', 'zones'].map(load));
    const kept = [
        skills.SKILLS, skills.SKILL_DEFINITIONS, skills.SkillType, perks.PERKS, perks.PerkType,
        items.ITEMS, items.ARTIFACTS, items.NOTE_ITEMS, items.ItemType,
        prestige.PRESTIGE_UNLOCKABLES, prestige.PRESTIGE_REPEATABLES, zones.ZONES,
        sim.ECONOMY, sim.SKILL_ROLES, sim.PRESTIGE_DATA, sim.EFFECTS,
        ...zones.ZONES.flatMap((zone) => zone.tasks), // a world's own costs and perks are written into them
    ].map((table) => [table, Array.isArray(table) ? [...table] : { ...table }]);
    return function putBack(win) {
        for (const [table, was] of kept) {
            if (Array.isArray(table)) table.splice(0, table.length, ...was);
            else {
                for (const key of Object.keys(table)) if (!(key in was)) delete table[key];
                Object.assign(table, was);
            }
        }
        zones.rebuildZoneDerivedMaps();
        sim.setLoadedDataset(null, null); // from here on the game's own save is meant
        win.initializeHeadless(); // a new run
        game.GAMESTATE.start(); // the saved one, if there is one
        win.resetZone(); // the page is drawn for the normal content
    };
}

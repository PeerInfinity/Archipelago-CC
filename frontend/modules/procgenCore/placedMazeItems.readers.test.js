/**
 * Who reads a maze room's cells, and whether through `placedMazeItems.js` (nes-maze-rom S13).
 *
 * A view that reads the document's own cells shows an item that is not there, and nothing else fails. So every file that
 * names `playable_payload` AND reads its items or makes a world of it is listed here with its answer: `placed` (it plays
 * or draws the loaded world, and must import the helper) or the reason why it keeps the document's own items. A new
 * reader fails the first row until it is listed.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const placed = Symbol('through the helper');
const EDITOR = 'edits the document, and saves what it read';
const NAMES = 'reads where the cells are or what their locations are called, never which item they hold';
const BUILD = 'a tool that builds or checks a generated document, whose cells hold their own items';

const READERS = {
    'frontend/modules/nesRom/worldInput.js': placed,
    'frontend/modules/procgenPlayer/procgenPlayerEngine.js': placed,
    'frontend/modules/regionMap/regionMapModel.js': placed, // also the Region Graph's map look
    'frontend/modules/mazeRoom/mazeLoadedRoomDoor.js': placed, // opens and saves the document's room; hands play a placed one
    'frontend/modules/procgenCore/placedMazeItems.js': 'the helper itself',
    'frontend/modules/procgenPipeline/compositeMapDocument.js': 'draws the document it is given: the pipeline\'s loaded map and the APWorld Editor\'s Map hand it a placed one (below)',
    'frontend/modules/apworldEditor/regionLayout.js': EDITOR,
    'frontend/modules/apworldEditor/regionRegenerate.js': EDITOR,
    'frontend/modules/apworldEditor/sidecarIssues.js': EDITOR,
    'frontend/modules/procgenPipeline/pipelineRoomEdit.js': EDITOR,
    'frontend/modules/procgenPipeline/procgenPipelineEngine.js': EDITOR,
    'frontend/modules/mazeRoom/mazeDerivedCopy.js': EDITOR,
    'frontend/modules/mazeRoom/mazeLabView.js': EDITOR,
    'frontend/modules/mazeRoom/mazeRegionRoundTrip.js': EDITOR,
    'frontend/modules/mazeRoom/mazeSetAdapter.js': EDITOR,
    'frontend/modules/mazeRoom/mazeRegionMapHooks.js': NAMES,
    'frontend/modules/mazeRoom/mazeRoomPromises.js': NAMES,
    'frontend/modules/nesRom/features.js': NAMES, // S17: whether an item lies on a cell a pull reaches
    'frontend/modules/presets/presetUI.js': NAMES,
    'frontend/modules/tutorials/content/checks/nesMazeView.js': NAMES,
    'frontend/modules/procgenPipeline/regionAtlasPool.js': 'library rooms, which no world has placed yet',
    'frontend/modules/cloudberryDemo/cloudberryLibrary.js': 'another substrate\'s payload',
    'frontend/modules/procgenDocs/glossary.js': 'prose',
    'frontend/modules/mazeRoom/tileSpike/certifyPlaythroughMaze.js': BUILD,
    'scripts/procgen/check-cloudberry-sphere.mjs': BUILD,
    'scripts/procgen/check-concept-maze-play.mjs': BUILD,
    'scripts/procgen/check-concept-trial-play.mjs': BUILD,
    'scripts/procgen/check-seedling-atlas-maze.mjs': BUILD,
    'scripts/procgen/check-seedling-generated-swim-play.mjs': BUILD,
    'scripts/procgen/make-seedling-playthrough-maze.mjs': BUILD,
    'scripts/procgen/survey-seedling-route.mjs': BUILD,
};

const source = (path) => readFileSync(ROOT + path, 'utf8');
const code = (path) => source(path).replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/[^\n]*/g, '');
// `readRoomWithPlaces` is the NES converter's wrapper of `deserializeMazeWorld` (nesRom/rememberedPlaces.js).
const MAKES_A_WORLD = /\b(deserialize(World|OrRefuse|MazeWorld\w*)|readRoomWithPlaces)\s*\(/;
const READS_ITEMS = /\b(payload|playable_payload|pp|p|pay|pl|sc|entry|carrier|maze|MAZE)\)?\??\.items\b/;

function readers() {
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'frontend/modules', 'frontend/app', 'scripts'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 })
        .split('\n')
        .filter((f) => /\.m?js$/.test(f) && !/\.(test|fixtures?|testkit|calib)\.|\/generated\/|modules\/tests\//.test(f));
    return files.filter((f) => {
        if (!source(f).includes('playable_payload')) return false;
        const text = code(f);
        return text.includes('playable_payload') && (MAKES_A_WORLD.test(text) || READS_ITEMS.test(text));
    });
}

describe('who reads the items of a maze room', () => {
    it('every reader is listed, and every listed file is a reader', () => {
        expect(readers().sort()).toEqual(Object.keys(READERS).sort());
    }, 60_000);

    it.each(Object.keys(READERS).filter((f) => READERS[f] === placed))('%s goes through the helper', (file) => {
        expect(code(file)).toMatch(/placedMazeItems\.js'/);
        expect(code(file)).toMatch(/\b(rulesWithPlacedMazeItems|placedMazePayload)\(/);
    });

    it.each([
        'frontend/modules/procgenPipeline/procgenPipelineUI.js', 'frontend/modules/apworldEditor/apworldEditorUI.js',
    ])('%s draws its map of a loaded world from a placed document', (file) => {
        expect(code(file)).toMatch(/reconstructResultFromSidecars\(rulesWithPlacedMazeItems\(/);
    });
});

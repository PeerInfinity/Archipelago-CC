/**
 * The Loops panel's line "Recording of ... not saved: <why>." takes its end from the substrate's registry entry. The
 * substrates are the registry's own list, so a new one with a recorder and no words fails here.
 *
 * Mutant: the words left out of one entry.
 */
import { it, expect } from 'vitest';
import { loadRegistry } from '../../../scripts/procgen/reference/registry.mjs';

it('every substrate with a recorder of its own says how the line ends', async () => {
  const { entries } = await loadRegistry();
  const why = Object.fromEntries(entries.filter((e) => typeof e.takeLastRecording === 'function').map((e) => [e.id, e.loopSupport?.recordingNotSavedWhy]));
  expect(Object.keys(why)).toEqual(expect.arrayContaining(['maze', 'jta', 'omsi']));
  for (const [id, words] of Object.entries(why)) expect(words, id).toMatch(/^you left \S.*[^.]$/);
  expect(why).toMatchObject({ maze: 'you left without walking through its door', jta: 'you left by a panel, not inside the game', omsi: 'you left by a panel, not inside the game' });
});

#!/usr/bin/env node
/**
 * Evidence tool: the `--dump` the bare divergence pass stages from, made in node (no browser): the level set
 * seedling_playthrough AP_1 delivers. Exit goals need no `entries`. Usage: node dump-delivered.mjs <rules.json> <out.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { playedRoomsOf } from '../../../../../scripts/procgen/seedlingPlayedRooms.js';

const { set } = await playedRoomsOf(JSON.parse(readFileSync(process.argv[2], 'utf8')));
writeFileSync(process.argv[3], JSON.stringify({ deliveredSet: set, entries: [], refused: [], events: [] }));
process.exit(0);

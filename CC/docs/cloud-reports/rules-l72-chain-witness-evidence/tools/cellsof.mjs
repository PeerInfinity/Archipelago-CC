#!/usr/bin/env node
// rules-l72-chain-witness: print the producer's atlas grid cell objects (kind, conditions, manual reasons) for given cells.
//   node cellsof.mjs <level> <pair> "cx,cy;cx,cy"
import { rowGeometry } from './armline.mjs';
const g = rowGeometry(+process.argv[2], process.argv[3]);
for (const c of process.argv[4].split(';')) { const [x, y] = c.split(',').map(Number); console.log(`(${x},${y})`, JSON.stringify(g.grid.cells[y * g.grid.width + x])); }

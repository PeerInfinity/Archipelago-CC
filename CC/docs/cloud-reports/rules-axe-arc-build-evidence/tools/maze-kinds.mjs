const root = process.argv[2];
const M = await import(root + '/scripts/procgen/make-seedling-playthrough-maze.mjs');
const { report } = M.buildPlaythroughMaze({ levels: M.LEVELS, embedSphereLog: false });
const by = {}; for (const n of report.maze_notes) if (/level_world|kept/.test(n.kind)) (by[n.kind] ??= []).push(n.region_id);
console.log(JSON.stringify(by));

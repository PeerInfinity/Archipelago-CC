import { load } from './lib.mjs';
const { make } = load();
const run = make();
const prog = JSON.parse(process.argv[2]); // [[keys, n],...]
for (const [k, n] of prog) for (let i = 0; i < n; i++) {
  run.advance(new Set(k ? k.split(' ') : []));
  const t = run.ticksCompleted;
  if (t % Number(process.env.EVERY ?? 10) === 0 || run.playerHits.length) {
    const fl = (typeof run.chasers === "function" ? run.chasers() : run.chasers ?? run.view?.chasers?.() ?? []).filter((c) => c.tag === 'flyer').map((c) => `${c.id}(${c.x.toFixed(1)},${c.y.toFixed(1)})`).join(' ');
    console.log(t, run.state.x.toFixed(1), run.state.y.toFixed(1), fl, run.playerHits.length ? 'HIT' : '');
    if (run.playerHits.length) process.exit();
  }
}

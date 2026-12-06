import { appendFileSync } from 'node:fs';
const B = await import(process.cwd() + '/frontend/modules/seedlingDemo/bulbPlacement.js');
process.on('exit', () => { const c = B.BULB_KNOCKBACK_REACH_COUNTS; const st = process.argv.find((a) => a.startsWith('--step=')); if (!st) return;
  appendFileSync(process.env.XREACH_OUT, JSON.stringify({ step: st.slice(7), on: B.BULB_KNOCKBACK_REACH.enabled, asks: c.asks, widened: c.widened, flipped: c.flipped, firstFlipped: c.rows[0] ?? null, lastFlipped: c.rows.at(-1) ?? null }) + '\n'); });

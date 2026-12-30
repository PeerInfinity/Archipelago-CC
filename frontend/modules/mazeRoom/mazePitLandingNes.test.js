/** The fall through Level 84 in the NES view (`mazePitLanding.testkit.js`). */
import { vi } from 'vitest';
import { rowsOfTheFall } from './mazePitLanding.testkit.js';

const T = vi.hoisted(() => ({ R: null }));
vi.mock('../regions/index.js', () => ({ moduleDispatcher: { publish: (_e, d) => T.R.move(d) } }));
rowsOfTheFall('nes', T);

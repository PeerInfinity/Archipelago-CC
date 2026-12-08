// Scratch, observation-only instrument (seedling-hammer-hit-ship). Registered with
//   NODE_OPTIONS="--import <this file>"  (inherited by the survey's per-step child processes).
// It rewrites ONE line of survey-seedling-route.mjs IN MEMORY so the replay row also carries the hit ledger
// rows and the solve's trace rows; no file on disk changes and the solver is untouched.
import { register } from 'node:module';
register(new URL('./hitdump-loader.mjs', import.meta.url));

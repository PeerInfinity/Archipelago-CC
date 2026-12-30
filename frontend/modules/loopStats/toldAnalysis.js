/**
 * loopStats/toldAnalysis — a queue analysis whose row texts name nothing the world keeps back (AN-REVEAL-1,
 * discovery/nameGate.js), and a level by its own name, never by a part's. Costs, order and every other field stay as `analyzeQueue` worked them out on the queue itself;
 * with nothing to change the analysis is returned as it came.
 */
import { getActionDescription, truncateDescription } from '../shared/queueAnalysis.js';

/** `tell(entry)`: the entry as a text may name it (`loopState.toldEntry`). */
export function toldAnalysis(analysis, queue, tell) {
  const entries = analysis?.entries;
  if (!entries?.some((e) => tell(queue[e.index]) !== queue[e.index])) return analysis;
  return {
    ...analysis,
    entries: entries.map((e) => {
      const told = tell(queue[e.index]);
      if (told === queue[e.index]) return e;
      const description = getActionDescription(told);
      return { ...e, description, truncatedDescription: truncateDescription(description) };
    }),
  };
}

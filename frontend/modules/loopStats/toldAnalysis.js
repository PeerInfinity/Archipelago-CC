/**
 * loopStats/toldAnalysis — a queue analysis whose row texts name nothing the world keeps back (AN-REVEAL-1,
 * discovery/nameGate.js). Costs, order and every other field stay as `analyzeQueue` worked them out on the queue itself;
 * with nothing held the analysis is returned as it came.
 */
import { getActionDescription, truncateDescription } from '../shared/queueAnalysis.js';
import { toldQueueEntry } from '../discovery/nameGate.js';

export function toldAnalysis(analysis, queue) {
  const entries = analysis?.entries;
  if (!entries?.some((e) => toldQueueEntry(queue[e.index]) !== queue[e.index])) return analysis;
  return {
    ...analysis,
    entries: entries.map((e) => {
      const told = toldQueueEntry(queue[e.index]);
      if (told === queue[e.index]) return e;
      const description = getActionDescription(told);
      return { ...e, description, truncatedDescription: truncateDescription(description) };
    }),
  };
}

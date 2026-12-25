/**
 * loopStats/fittingAnalysis — the queue analysis over the entries that fit. An entry the queue passes over
 * (`loopState.unfitEntries`) costs nothing and has no row; every other row keeps its index in the whole queue.
 */
import { analyzeQueue } from '../shared/queueAnalysis.js';

export function analyzeFittingQueue(queue, loopState, gameState) {
  const unfit = loopState?.unfitEntries?.();
  if (!unfit?.size || !queue) return analyzeQueue(queue, loopState, gameState);
  const kept = queue.map((_action, index) => index).filter((index) => !unfit.has(index));
  const cursor = kept.indexOf(loopState.currentActionIndex);
  const view = Object.create(loopState, { currentActionIndex: { value: cursor < 0 ? kept.length : cursor } });
  const analysis = analyzeQueue(kept.map((index) => queue[index]), view, gameState);
  return { ...analysis, entries: analysis.entries.map((e) => ({ ...e, index: kept[e.index] })) };
}

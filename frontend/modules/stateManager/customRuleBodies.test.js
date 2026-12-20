/**
 * Rule types a game defines itself: the page's answer for an exported body against Python's own, over
 * many inventories. The fixture comes from test_json/exporter/custom_rule_shapes.py, and pytest keeps it fresh.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { evaluateRule } from '../shared/ruleEngine.js';

const fixture = JSON.parse(readFileSync(join(process.cwd(), 'test_json/fixtures/custom_rule_bodies.json'), 'utf8'));

const context = (inventory) => ({
  _isSnapshotInterface: true,
  playerId: '1',
  getStaticData: () => ({ helpers: { 1: fixture.helpers } }),
  countItem: (name) => inventory[name] || 0,
  hasItem: (name) => (inventory[name] || 0) > 0,
  resolveName: () => undefined,
  executeHelper: () => undefined,
});

const openFor = (rule) => fixture.inventories
  .map((inventory, i) => (evaluateRule(rule, context(inventory)) ? i : -1)).filter((i) => i >= 0);

describe('rule types a game defines itself', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  it.each(fixture.cases.filter((c) => c.readable))('$name answers what Python answers', ({ rule, open }) => {
    expect(openFor(rule)).toEqual(open);
  });

  it.each(fixture.cases.filter((c) => !c.readable))('$name has no body: closed, and so is its negation', ({ rule }) => {
    expect(openFor(rule)).toEqual([]);
    expect(openFor({ rule: 'Not', child: rule })).toEqual([]);
  });
});

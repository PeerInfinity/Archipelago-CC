import { describe, it, expect } from 'vitest';
import { filterLayoutContent } from './layoutFilter.js';

const logger = { warn() {}, info() {}, debug() {} };
const panel = (componentType) => ({ type: 'component', componentType, title: componentType });
const owners = { clientPanel: 'client', regionsPanel: 'regions' };
const filter = (content) => filterLayoutContent(content, () => true, (type) => owners[type] ?? null, logger);

describe('filterLayoutContent — a saved layout naming a panel that no longer exists', () => {
  it('drops the unknown panel and keeps its neighbours', () => {
    const out = filter([{
      type: 'row',
      content: [
        { type: 'stack', content: [panel('clientPanel'), panel('timerPanel')] },
        { type: 'stack', content: [panel('regionsPanel')] },
      ],
    }]);
    expect(out[0].content.map((s) => s.content.map((c) => c.componentType))).toEqual([['clientPanel'], ['regionsPanel']]);
  });

  it('a stack that held nothing else leaves no unknown panel behind', () => {
    const out = filter([{ type: 'row', content: [
      { type: 'stack', content: [panel('timerPanel')] },
      { type: 'stack', content: [panel('clientPanel')] },
    ] }]);
    expect(JSON.stringify(out)).not.toContain('timerPanel');
    expect(JSON.stringify(out)).toContain('clientPanel');
  });
});

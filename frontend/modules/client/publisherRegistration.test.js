/**
 * Every event messageHandler publishes on the client module's bus is registered as a client publisher in
 * client/index.js. The app's event bus drops (with a warning) a publish from a module not registered for that
 * event, and a unit test's fake bus delivers it anyway — so a new event can pass every vitest row and do nothing
 * in the app. Found live in sdc-waiting-screen-2: `client:slotLoggedIn` was published, unregistered, and never
 * reached the Console's status line.
 *
 * Mutant: delete `registerEventBusPublisher('client:slotLoggedIn')` from index.js → red.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(HERE, rel), 'utf8');

// No exceptions: game:playerJoined, the one listed residue of sdc-waiting-screen-2, is registered since
// sdc-waiting-screen-3 (mutant: delete its registerEventBusPublisher line → red).
const KNOWN_UNREGISTERED = new Set();

describe('client publishers are registered (the app bus drops unregistered publishes)', () => {
  it('every eventBus.publish in messageHandler.js names an event registered in client/index.js', () => {
    const published = new Set([...read('core/messageHandler.js').matchAll(/eventBus\??\.publish\(\s*'([^']+)'/g)].map((m) => m[1]));
    const registered = new Set([...read('index.js').matchAll(/registerEventBusPublisher\(\s*'([^']+)'/g)].map((m) => m[1]));
    expect(published.has('client:slotLoggedIn')).toBe(true);
    expect(published.has('game:playerJoined')).toBe(true);
    const missing = [...published].filter((e) => !registered.has(e) && !KNOWN_UNREGISTERED.has(e));
    expect(missing).toEqual([]);
  });
});

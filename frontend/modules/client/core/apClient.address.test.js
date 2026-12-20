/**
 * The Console connects to the address that was typed (⚖ the maintainer 2026-12-19, 64806fbd-b963-4638-a7bb-df67297f62e5).
 *
 * The real ApClient on the real archipelago.js; only the WebSocket is stood in for. What is compared is what a real one
 * would open, scheme, host and port apart: a socket's own `url` leaves out a scheme's own port.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SocketManager } from '../../../libs/archipelago.js/archipelago.js';

const OWN_PORT = { 'wss:': '443', 'ws:': '80' };
let opened; let client;

class RefusedSocket {
  constructor(url) {
    const { protocol, hostname, port } = new URL(String(url));
    opened.push([protocol, hostname, port || OWN_PORT[protocol]].join(' '));
    setTimeout(() => this.onerror?.(new Error('refused')), 0);
  }

  close() {}
}

beforeEach(async () => {
  opened = [];
  vi.stubGlobal('window', { WebSocket: RefusedSocket });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.resetModules();
  client = (await import('./apClient.js')).default;
  client.setEventBus({ publish() {}, subscribe() {} });
});
afterEach(() => { client.disconnect(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('the address typed in the client', () => {
  it.each([
    // A scheme's own port, typed.
    ['wss://example.org:443', 'wss: example.org 443'],
    ['ws://example.org:80', 'ws: example.org 80'],
    ['example.org:443', 'wss: example.org 443'],
    ['WSS://EXAMPLE.ORG:443', 'wss: example.org 443'],
    ['wss://example.org:443/', 'wss: example.org 443'],
    ['wss://example.org:443/room', 'wss: example.org 443'],
    // IPv6, with a port and without: the digits inside the brackets are no port.
    ['ws://[::1]:38281', 'ws: [::1] 38281'],
    ['[::1]:38281', 'wss: [::1] 38281'],
    ['ws://[::1]:40000', 'ws: [::1] 40000'],
    ['wss://[::1]:443', 'wss: [::1] 443'],
    ['ws://[::1]:80', 'ws: [::1] 80'],
    ['ws://[::1]', 'ws: [::1] 38281'],
    ['[2001:DB8::1]', 'wss: [2001:db8::1] 38281'],
    // No port typed.
    ['wss://example.org', 'wss: example.org 38281'],
    ['ws://example.org', 'ws: example.org 38281'],
    ['example.org', 'wss: example.org 38281'],
    ['wss://example.org/room', 'wss: example.org 38281'],
    ['wss://example.org/room:443', 'wss: example.org 38281'],
    // Any other port.
    ['ws://example.org:443', 'ws: example.org 443'],
    ['wss://example.org:80', 'wss: example.org 80'],
    ['example.org:12345', 'wss: example.org 12345'],
  ])('%s opens %s, once', async (typed, expected) => {
    expect(await client.connect(typed)).toBe(false);
    expect(opened).toEqual([expected]);
  });
});

describe('archipelago.js on its own (the client always adds a scheme and, with none at the end, a port)', () => {
  const opens = async (address) => {
    await new SocketManager().connect(address).catch(() => {});
    return opened;
  };

  it.each([
    ['example.org:443', ['wss: example.org 443', 'ws: example.org 443']],
    ['example.org:80', ['wss: example.org 80', 'ws: example.org 80']],
    ['[::1]:38281', ['wss: [::1] 38281', 'ws: [::1] 38281']],
    ['example.org', ['wss: example.org 38281', 'ws: example.org 38281']],
    ['example.org/room:443', ['wss: example.org 38281', 'ws: example.org 38281']],
  ])('%s: wss, then ws, at the same port', async (address, expected) => {
    expect(await opens(address)).toEqual(expected);
  });

  it.each([
    ['ws://[::1]', 'ws: [::1] 38281'],
    ['wss://[::443]', 'wss: [::443] 38281'],
    ['wss://example.org/room:443', 'wss: example.org 38281'],
    ['wss://example.org?x=a:443', 'wss: example.org 38281'],
    ['wss://example.org#:443', 'wss: example.org 38281'],
    ['wss://user:443@example.org', 'wss: example.org 38281'],
    ['wss://user:1@example.org:443', 'wss: example.org 443'],
    ['wss://user@[::1]:443', 'wss: [::1] 443'],
    ['wss://example.org:443?x=1', 'wss: example.org 443'],
  ])('%s: only the port of the host part counts', async (address, expected) => {
    expect(await opens(address)).toEqual([expected]);
  });

  it('a URL object has lost a typed 443, so it gets 38281; any other port stays', async () => {
    await opens(new URL('wss://example.org:443'));
    await opens(new URL('wss://example.org:12345'));
    expect(opened).toEqual(['wss: example.org 38281', 'wss: example.org 12345']);
  });
});

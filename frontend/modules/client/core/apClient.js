// client/core/apClient.js
//
// Parallel adapter around archipelago.js v2.1.0. See
// CC/docs/plans/client-archipelago-js-migration.md.
//
// Phase 2: provides a drop-in transport replacement for connection.js. Opens
// the websocket via archipelago.js's SocketManager, bridges inbound packets
// to the existing `connection:message` eventBus event, and routes outbound
// commands through archipelago.js's `socket.send`. The legacy messageHandler
// `_handle*` methods and eventBus publishing paths remain unchanged.
//
// The phase-1 spike hook (`window.__apSpike`) is also preserved for manual
// testing independent of the feature flag.

import {
  Client,
} from '../../../libs/archipelago.js/archipelago.js';
import storage from './storage.js';
import Config from './config.js';

function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('apClient', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[apClient] ${message}`, ...data);
  }
}

/**
 * Thrown by `connect()` / `requestConnect()` when they are called before the
 * client module's `initialize()` has handed the ApClient its event bus.
 *
 * Without the bus, the RoomInfo packet the server answers the websocket with
 * would be published to nobody, nothing would ever send Connect, and the socket
 * would sit open and logged out with no message anywhere. Players cannot reach
 * this (the connect form and `?autoConnect=true` both run after initialize);
 * scripts that drive `window.__apSpike.connect` or the registry's
 * `client.connect` can. They must wait for `isReady()` first.
 */
export class ClientNotReadyError extends Error {
  constructor(entry) {
    super(
      `The Archipelago client is not initialised yet, so ${entry}() was refused: ` +
        'the server\'s RoomInfo would be lost and Connect never sent. ' +
        'Wait until window.__apSpike.isReady() is true before connecting.'
    );
    this.name = 'ClientNotReadyError';
    this.code = 'AP_CLIENT_NOT_READY';
  }
}

export class ApClient {
  constructor() {
    this.client = null;

    this.serverAddress = null;
    // The room password the player typed, with the one address it was typed for: { address, value }, or null.
    // In memory only, until the page closes (⚖ the maintainer 2026-12-16, fed5202d-0139-404a-99dd-c185e7f07e19).
    this._roomPassword = null;
    this._requestedUrl = null;

    this.preventReconnect = false;
    this.reconnectAttempts = 0;
    this.reconnectTimeout = null;
    this.maxReconnectAttempts = 10;

    this.eventBus = null;

    this._packetSubscriber = null;
    this._disconnectSubscriber = null;
    this._refusedSubscription = null;
    // Bumped on every connect attempt so a slow attempt that resolves after
    // the user cancelled (or started a newer one) cannot publish its events.
    this._connectGeneration = 0;
    this._connectGuard = null;
    // The generation of the attempt whose socket is still opening, or 0.
    this._opening = 0;
  }

  /**
   * @param {(address: string, connect: () => void, options?: {automatic: boolean}) => boolean} guard - asked before every connect, the app's own
   *   reconnect included, before any contact with the server. false: not now; it calls `connect` itself if the
   *   player agrees (finishedGameGuard.js).
   */
  setConnectGuard(guard) {
    this._connectGuard = guard;
  }

  setEventBus(busInstance) {
    log('info', 'Setting EventBus instance');
    this.eventBus = busInstance;

    // An AP-level refusal (bad slot name, wrong game, bad password) leaves the
    // websocket OPEN but useless: the handshake will never complete, so the
    // socket must not keep reporting a live session. messageHandler publishes
    // network:connectionRefused when the packet arrives; reacting to that
    // event (rather than to the raw packet) keeps the packet bridge intact so
    // the refusal still reaches the console and the UI.
    if (typeof this._refusedSubscription === 'function') {
      try { this._refusedSubscription(); } catch { /* ignore */ }
      this._refusedSubscription = null;
    }
    if (typeof this.eventBus?.subscribe === 'function') {
      this._refusedSubscription = this.eventBus.subscribe(
        'network:connectionRefused',
        (data) => this._onConnectionRefused(data)
      );
    }
  }

  /**
   * True once the client module's initialize() has set the event bus, i.e.
   * once a connect can deliver RoomInfo to the messageHandler. Scripts poll
   * this (synchronously) before calling connect().
   */
  isReady() {
    return !!this.eventBus;
  }

  /**
   * The early-connect guard: returns a ClientNotReadyError (already reported
   * on the console) when the event bus is not set, or null when it is.
   */
  _notReadyError(entry) {
    if (this.isReady()) return null;
    const error = new ClientNotReadyError(entry);
    // console.error, not log(): the logger may filter by level or not exist
    // yet this early, and this refusal must never be silent.
    console.error(`[apClient] ${error.message}`);
    return error;
  }

  initialize() {
    this.preventReconnect = false;
    this.reconnectAttempts = 0;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    log('info', 'ApClient initialized');
  }

  _ensureClient() {
    if (!this.client) {
      this.client = new Client();
      log('info', 'Created archipelago.js Client instance');
    }
    return this.client;
  }

  /**
   * Mirrors connection.js requestConnect(): reads clientSettings from storage
   * when no address is passed. Returns true if a connect attempt was started.
   *
   * @param {string} [address]
   * @param {string} [password] - What the player typed for this room (see connect).
   */
  requestConnect(address, password) {
    log('info', 'requestConnect called', { address, hasPassword: !!password });

    const notReady = this._notReadyError('requestConnect');
    if (notReady) throw notReady;

    let effectiveAddress = address;

    if (!effectiveAddress) {
      try {
        const storedSettingsString = storage.getItem('clientSettings');
        if (storedSettingsString) {
          const storedSettings = JSON.parse(storedSettingsString);
          if (storedSettings && storedSettings.connection) {
            effectiveAddress = storedSettings.connection.serverAddress;
          }
        }
      } catch (e) {
        log('error', 'Error reading clientSettings from storage:', e);
        this.eventBus?.publish('connection:error', {
          message: 'Error reading connection settings from storage.',
        });
        return false;
      }
    }

    if (!effectiveAddress) {
      this.eventBus?.publish('connection:error', {
        message: 'Server address not provided and not found in settings.',
      });
      return false;
    }

    return this.connect(effectiveAddress, password);
  }

  /**
   * Open the websocket via archipelago.js, then bridge packets back to the
   * legacy eventBus. Returns true on success, false on failure. Fires
   * `connection:open` on success and `connection:error` on failure, matching
   * connection.js payload shapes. Rejects with ClientNotReadyError, opening
   * nothing, when called before the event bus is set.
   *
   * `password` left out: the one kept for this exact address is used again (the app's own
   * reconnect, or a Connect after a Disconnect). Given, it replaces the kept one; '' forgets it.
   * Connecting to another address always forgets it.
   */
  async connect(address, password) {
    // Refuse before touching the socket: an early connect must not leave a
    // half-open websocket behind (see ClientNotReadyError).
    const notReady = this._notReadyError('connect');
    if (notReady) throw notReady;

    if (!address) return false;

    if (this._connectGuard && !this._connectGuard(address, () => this._open(address, password))) {
      // Connected to another room, or on the way to one: that goes on until the player says to connect.
      if (!this.isConnected() && !this._opening) this._stayDisconnected();
      return false;
    }
    return this._open(address, password);
  }

  /** While the player is asked: no connection, and no retry. */
  _stayDisconnected() {
    this.preventReconnect = true;
    this._connectGeneration++;
    this._teardownSubscriptions();
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
  }

  async _open(address, password) {
    // Clean up any prior subscriptions / sockets.
    this._teardownSubscriptions();
    if (this.client?.socket?.connected) {
      try { this.client.socket.disconnect(); } catch { /* ignore */ }
    }

    this.serverAddress = address;
    if (password !== undefined) this._roomPassword = password ? { address, value: password } : null;
    else if (this._roomPassword?.address !== address) this._roomPassword = null;
    this.preventReconnect = false;
    const generation = ++this._connectGeneration;
    this._opening = generation;

    // The websocket is now being opened, but nothing is connected yet — the
    // AP handshake only completes when the server answers Connect. Consumers
    // showing connection state use this to enter a "connecting" state.
    this.eventBus?.publish('connection:connecting', {
      serverAddress: address,
    });

    // Normalize address the same way connection.js does, then let
    // archipelago.js's own URL parsing finish the job.
    let formattedAddress = address;
    if (formattedAddress.search(/^\/connect /) > -1) {
      formattedAddress = formattedAddress.substring(9);
    }
    if (formattedAddress.search(/:\d+$/) === -1) {
      formattedAddress = `${formattedAddress}:${Config.DEFAULT_SERVER_PORT}`;
    }
    const protocol = /^ws:\/\//.test(formattedAddress) ? 'ws' : 'wss';
    formattedAddress = formattedAddress.replace(/^.*\/\//, '');
    const url = `${protocol}://${formattedAddress}`;
    this._requestedUrl = url;

    this._ensureClient();

    // Subscribe to disconnect BEFORE connecting so the reconnect loop
    // catches failures from the very first connect attempt.
    this._disconnectSubscriber = () => this._onSocketDisconnected();
    this.client.socket.on('disconnected', this._disconnectSubscriber);

    let roomInfoPacket = null;
    try {
      log('info', `Opening websocket to ${url}`);
      roomInfoPacket = await this.client.socket.connect(url);
      if (this._opening === generation) this._opening = 0;
    } catch (error) {
      if (this._opening === generation) this._opening = 0;
      log('error', 'Failed to open websocket:', error);
      // archipelago.js reports every transport failure as the generic
      // "Failed to connect to Archipelago server." — naming the address is
      // the part the user can act on, so only append a detail that adds
      // something (a bad protocol, a malformed URL...).
      const reason = error?.message || String(error);
      const detail = /^failed to connect/i.test(reason) ? '' : `: ${reason}`;
      this.eventBus?.publish('connection:error', {
        message: `Failed to connect to ${url}${detail}`,
      });
      this._teardownSubscriptions();
      this._scheduleReconnect();
      return false;
    }

    // The attempt may have been superseded (a newer connect) or cancelled
    // (disconnect pressed while connecting) while the socket was opening.
    // Publishing connection:open now would resurrect a state the user left.
    if (generation !== this._connectGeneration || this.preventReconnect) {
      log('info', 'Websocket opened after the attempt was cancelled; closing it');
      this._teardownSubscriptions();
      if (this.client?.socket?.connected) {
        try { this.client.socket.disconnect(); } catch { /* ignore */ }
      }
      return false;
    }

    log('info', 'Websocket open, wiring packet bridge');

    // Bridge every subsequent packet to connection:message. Using the
    // generic "receivedPacket" event covers every server packet type in one
    // subscription and preserves the order the raw socket observed them.
    this._packetSubscriber = (packet) => {
      this.eventBus?.publish('connection:message', [packet]);
    };
    this.client.socket.on('receivedPacket', this._packetSubscriber);

    // Reset reconnect state on successful connect.
    this.reconnectAttempts = 0;

    // Fire connection:open using the same payload shape connection.js uses.
    this.eventBus?.publish('connection:open', {
      serverAddress: this.serverAddress,
    });

    // Hand the RoomInfo packet (returned by socket.connect) to the legacy
    // messageHandler via the same event bridge. This kicks off the
    // _handleRoomInfo → Connect flow.
    if (roomInfoPacket) {
      this.eventBus?.publish('connection:message', [roomInfoPacket]);
    }

    return true;
  }

  _teardownSubscriptions() {
    if (this.client?.socket) {
      if (this._packetSubscriber) {
        try { this.client.socket.off('receivedPacket', this._packetSubscriber); } catch { /* ignore */ }
      }
      if (this._disconnectSubscriber) {
        try { this.client.socket.off('disconnected', this._disconnectSubscriber); } catch { /* ignore */ }
      }
    }
    this._packetSubscriber = null;
    this._disconnectSubscriber = null;
  }

  _onSocketDisconnected() {
    log('info', 'Socket disconnected');
    this.eventBus?.publish('connection:close', {
      serverAddress: this.serverAddress,
    });
    this._scheduleReconnect();
  }

  _scheduleReconnect() {
    if (this.preventReconnect || !this.serverAddress) return;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this.reconnectTimeout = setTimeout(() => {
      if (this.isConnected()) return;
      if (this.preventReconnect) return;
      const address = this.serverAddress;
      if (this._connectGuard && !this._connectGuard(address, () => this._open(address), { automatic: true })) {
        this._stayDisconnected();
        return;
      }
      if (++this.reconnectAttempts > this.maxReconnectAttempts) {
        this.eventBus?.publish('connection:error', {
          message: 'Archipelago server connection lost. Maximum reconnection attempts reached.',
        });
        return;
      }
      this.eventBus?.publish('connection:reconnecting', {
        attempt: this.reconnectAttempts,
        maxAttempts: this.maxReconnectAttempts,
      });
      this._open(address);
    }, 5000);
  }

  /**
   * Close the connection at the user's request.
   *
   * Publishes `connection:close` itself: the subscriptions are torn down
   * first (so the reconnect loop doesn't fire), which also removes the
   * socket's own 'disconnected' handler — without an explicit publish here,
   * nothing would ever tell the UI the connection ended, leaving a stale
   * "Connected" display and a toggle that acts on the wrong state.
   */
  disconnect() {
    this.preventReconnect = true;
    // Supersede any connect attempt still awaiting its socket.
    this._connectGeneration++;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    const serverAddress = this.serverAddress;
    this._opening = 0;
    this._teardownSubscriptions();
    if (this.client?.socket?.connected) {
      try { this.client.socket.disconnect(); } catch { /* ignore */ }
    }
    this.serverAddress = null;
    this.eventBus?.publish('connection:close', {
      serverAddress,
      requested: true,
    });
    return true;
  }

  /**
   * The server answered Connect with ConnectionRefused. The websocket is
   * still open but the session will never be established, so drop the
   * transport and stay down — retrying the same rejected credentials would
   * only be refused again.
   */
  _onConnectionRefused(data) {
    log('warn', 'AP handshake refused; closing the websocket');
    this.preventReconnect = true;
    this._connectGeneration++;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = null;
    }
    this._teardownSubscriptions();
    if (this.client?.socket?.connected) {
      try { this.client.socket.disconnect(); } catch { /* ignore */ }
    }
    this.serverAddress = null;
    // The server did not take the password; after any other refusal it was right, and stays.
    if (data?.errors?.includes('InvalidPassword')) this._roomPassword = null;
    // No connection:close here — the refusal reason is the state the UI
    // should show, and a close event would overwrite it with a plain
    // "not connected".
  }

  isConnected() {
    return !!(this.client?.socket?.connected);
  }

  /**
   * Accepts either a command object or an array of command objects, mirroring
   * connection.js's send(). Routes through archipelago.js's socket.send.
   */
  send(data) {
    if (!this.isConnected()) {
      log('warn', 'send() called while not connected');
      return false;
    }
    const packets = Array.isArray(data) ? data : [data];
    try {
      this.client.socket.send(...packets);
      return true;
    } catch (error) {
      log('error', 'Error sending packets via archipelago.js socket:', error);
      return false;
    }
  }

  getServerAddress() {
    return this.serverAddress;
  }

  /**
   * The room password for the server this client is connected to, or null (connect() forgets one typed for another
   * address). Only on a socket opened at exactly the URL asked for: archipelago.js can end up at another one (a
   * host name that starts with a letter such as "ö" is tried as a host named "wss", then over ws).
   */
  getPassword() {
    if (!this._roomPassword) return null;
    try {
      // Both through URL: the socket's own is normalised (a trailing slash, the host in lower case).
      if (new URL(this.client.socket.url).href !== new URL(this._requestedUrl).href) return null;
    } catch {
      return null;
    }
    return this._roomPassword.value;
  }

  // --- Phase 1 spike helpers (kept for manual browser console testing) ---

  async login(serverUrl, slotName, gameName, options = {}) {
    this._ensureClient();
    log('info', `Spike login: url=${serverUrl}, slot=${slotName}, game=${gameName}`);
    const loginOptions = {
      items: 0b111,
      tags: ['JSON Web Client (spike)'],
    };
    if (options.password) loginOptions.password = options.password;
    try {
      const slotData = await this.client.login(serverUrl, slotName, gameName, loginOptions);
      log('info', 'Spike login succeeded. slotData:', slotData);
      return slotData;
    } catch (err) {
      log('error', 'Spike login failed:', err);
      throw err;
    }
  }

  check(locationId) {
    if (!this.client) return;
    this.client.check(locationId);
  }

  getClient() {
    return this.client;
  }
}

export const apClient = new ApClient();

if (typeof window !== 'undefined') {
  window.__apSpike = apClient;
  log('info', 'ApClient exposed on window.__apSpike');
}

export default apClient;

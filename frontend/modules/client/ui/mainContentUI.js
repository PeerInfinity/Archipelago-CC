// MainContentUI - Central panel containing console and connection status

import { subscribeWithReplay } from '../../../app/core/eventBus.js';
import ConsoleUI from './consoleUI.js';
import { stateManagerProxySingleton as stateManager } from '../../stateManager/index.js';
import messageHandler from '../core/messageHandler.js';
import connection from '../core/apClient.js';
import storage from '../core/storage.js';
import {
  setMainContentUIInstance,
  getClientModuleEventBus,
} from '../index.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js'; // RE-ADD import
import { docsBase } from '../../../app/config/docsBase.js';
import { mountChecksLine } from '../../commonUI/checksLine.js';
import { createOfferTabMarker } from './offerTabMarker.js';
import { getSlotRulesPending, RULES_PENDING_EVENTS, rulesPendingText } from '../../commonUI/rulesPendingNotice.js';


// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('mainContentUI', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[mainContentUI] ${message}`, ...data);
  }
}


/**
 * How the room password box shows dots. A text box with CSS dots, NOT type="password": with that, Chrome asks to save
 * the room password after the login, and nothing is to be saved in the browser (⚖ the maintainer 2026-12-16,
 * fed5202d-0139-404a-99dd-c185e7f07e19). A browser without the CSS property would show the text, so it gets type="password".
 */
function passwordDots() {
  return globalThis.CSS?.supports?.('-webkit-text-security', 'disc')
    ? { type: 'type="text"', style: '-webkit-text-security: disc; ' }
    : { type: 'type="password"', style: '' };
}

class MainContentUI {
  constructor(container, componentState) {
    this.container = container;
    log('info', '[MainContentUI] Constructor called');

    // Initialize console manager if it doesn't exist
    if (!window.consoleManager) {
      window.consoleManager = {
        commands: {}
      };
      log('info', '[MainContentUI] Initialized window.consoleManager');
    }

    this.componentState = componentState;
    this.checksLine = null;

    setMainContentUIInstance(this); // ADDED - Register instance with module's index.js

    this.rootElement = null;
    this.consoleElement = null;
    this.consoleInputElement = null;
    this.consoleHistoryElement = null;
    this.statusIndicator = null;
    this.connectButton = null;
    this.serverAddressInput = null;

    Object.defineProperty(this, 'eventBus', { get: () => getClientModuleEventBus(), configurable: true });
    this.connection = connection;

    this.stateManager = stateManager;
    this.messageHandler = messageHandler;

    // The panel's view of the connection. "Connected" means the AP handshake
    // finished (a Connected packet), NOT that a websocket opened — a refused
    // handshake leaves an open socket behind. The connect/disconnect toggle
    // reads this, so it can never offer "Disconnect" for a connection that
    // was never established.
    // One of: 'disconnected' | 'connecting' | 'connected' | 'error'
    this._connectionState =
      this.messageHandler?.getClientSlot?.() !== null &&
      this.messageHandler?.getClientSlot?.() !== undefined
        ? 'connected'
        : this.connection.isConnected()
          ? 'connecting'
          : 'disconnected';
    this._connectionDetail = '';
    const passwordRequest = this.messageHandler?.getPasswordRequest?.();
    if (passwordRequest) {
      this._connectionState = 'error';
      this._connectionDetail = passwordRequest.message;
    }
    this._lastConnectionError = null;

    // Subscribe to connection events using the scoped eventBus
    this.eventBus.subscribe('connection:connecting', () => {
      this.setConnectionState('connecting');
    });
    // A websocket that opened is still only half way there: the AP handshake
    // (Connect → Connected) runs next, so stay in 'connecting'.
    this.eventBus.subscribe('connection:open', () => {
      this.setConnectionState('connecting');
    });
    this.eventBus.subscribe('connection:close', () => {
      this.setConnectionState('disconnected');
    });
    this.eventBus.subscribe('connection:error', (data) => {
      const message = data?.message || 'Connection failed.';
      // The reconnect loop republishes the same failure every few seconds;
      // print it once and let the status line carry the retries. A user-
      // initiated attempt (or a successful connection) re-arms this.
      if (message !== this._lastConnectionError) {
        this.appendConsoleMessage(message, 'error');
        this._lastConnectionError = message;
      }
      this.setConnectionState('error', message);
    });
    this.eventBus.subscribe('connection:reconnecting', () => {
      this.setConnectionState('connecting');
    });
    // The server rejected the login (bad slot name, wrong game, bad
    // password). messageHandler prints the reason to the console; the status
    // line names it too so the failure isn't invisible.
    this.eventBus.subscribe('network:connectionRefused', (data) => {
      const reason = (data?.errors || []).join(', ') || 'refused by server';
      this.setConnectionState('error', data?.message || `Connection refused: ${reason}`);
    });
    this.eventBus.subscribe('client:passwordRequest', () => this._renderPasswordBox());

    // Logged in while this slot's rules are pending (a build, an overlay, or the wait for the player's
    // rules.json): game:connected comes only once they load, so the status line says what it waits for
    // instead of "Connecting..." (sdc-waiting-screen-2 (b)). Repainted on the pending events and at login.
    for (const event of [...RULES_PENDING_EVENTS, 'client:slotLoggedIn']) {
      this.eventBus.subscribe(event, () => this.updateConnectionStatus(this._connectionState));
    }

    // The game picker: RoomInfo's games are its options; it shows itself
    // when the loaded rules don't fit the room and the handler needs a pick.
    this._roomGames = [];
    this._gamePickerShown = false;
    this.eventBus.subscribe('game:roomInfo', (data) => {
      this._roomGames = [...(data?.games || [])].filter((g) => g !== 'Archipelago');
      this._renderGamePicker();
    });
    this.eventBus.subscribe('client:offlineProgressOffer', (offer) => this._renderOfflineProgress(offer));
    this.eventBus.subscribe('client:offlineProgressOfferClosed', () => this._renderOfflineProgress(null));
    // While an offer waits and this panel is another tab, its tab shows " •" (DOM only; never
    // setTitle, which would write the marker into the saved layout). Its own subscriptions,
    // dropped in dispose(), so a remounted panel's dead instance marks nothing.
    this.offerTabMarker = createOfferTabMarker({
      container: this.container,
      bus: this.eventBus,
      getOffer: () => this.messageHandler?.getOfflineProgressOffer?.() ?? null,
    });
    this.eventBus.subscribe('client:gameChoiceNeeded', (data) => {
      if (Array.isArray(data?.games)) this._roomGames = data.games;
      this._gamePickerShown = true;
      this._renderGamePicker();
      this.gameInput?.focus();
    });

    // ADDED: Subscribe to the game:connected event to show the final success message
    this.eventBus.subscribe('game:connected', (data) => {
      // The AP handshake completed — this, and only this, is "connected".
      this.setConnectionState('connected');
      this._lastConnectionError = null;

      // Find player name
      const player = data.players.find((p) => p.slot === data.slot);
      const playerName = player ? player.name : `Player ${data.slot}`;

      this.appendConsoleMessage(
        `Successfully connected to the server as ${playerName}.`,
        'success'
      );
      this.appendConsoleMessage(`Team: ${data.team}, Slot: ${data.slot}`, 'info');

      // Display location stats
      const checked = data.checkedLocations?.length || 0;
      const total = checked + (data.missingLocations?.length || 0);
      this.appendConsoleMessage(
        `${checked} locations checked, ${total - checked} remaining.`,
        'info'
      );
    });

    // <<< ADDED: Subscribe to console print requests >>>
    this.eventBus.subscribe('ui:printToConsole', (payload) => {
      if (payload && payload.message) {
        this.appendConsoleMessage(payload.message, payload.type || 'info');
        // If payload includes multiple download links (new format)
        if (payload.downloads && Array.isArray(payload.downloads)) {
          for (const download of payload.downloads) {
            this.appendConsoleDownloadLink(download.url, download.fileName, download.label);
          }
        }
        // Legacy support: single download link
        else if (payload.downloadUrl && payload.downloadFileName) {
          this.appendConsoleDownloadLink(payload.downloadUrl, payload.downloadFileName);
        }
      }
    });

    // Subscribe to formatted console messages (PrintJSON)
    this.eventBus.subscribe('ui:printFormattedToConsole', (payload) => {
      if (payload && payload.messageParts) {
        this.appendFormattedMessage(payload.messageParts, payload.type || 'info');
      }
    });
    // <<< END ADDED >>>

    // Defer full element initialization and event listener setup
    const readyHandler = (eventPayload) => {
      log('info',
        '[MainContentUI] Received app:readyForUiDataLoad. Initializing elements.'
      );
      // Pass the GoldenLayout container's DOM element to initializeElements
      this.initializeElements(this.container.element);
      this.eventBus.unsubscribe('app:readyForUiDataLoad', readyHandler);
    };
    // ⛓ late-panel-setup: a panel created after boot gets the payload it missed, once.
    subscribeWithReplay(this.eventBus, 'app:readyForUiDataLoad', readyHandler);

    this.container.on('destroy', () => {
      // ADDED: Ensure cleanup
      this.dispose();
    });
  }

  getRootElement() {
    log('info', '[MainContentUI] Getting root element');
    if (!this.rootElement) {
      log('info', '[MainContentUI] Creating new root element');
      this.rootElement = document.createElement('div');
      this.rootElement.className = 'main-content-panel';
      this.rootElement.style.width = '100%';
      this.rootElement.style.height = '100%';
      this.rootElement.style.display = 'flex';
      this.rootElement.style.flexDirection = 'column';
      this.rootElement.style.backgroundColor = '#2d2d2d';
      this.rootElement.style.color = '#cecece';
      this.rootElement.style.padding = '10px';
      this.rootElement.style.boxSizing = 'border-box';

      const dots = passwordDots();
      this.rootElement.innerHTML = `
        <div style="margin-bottom: 10px; border-bottom: 1px solid #666; padding-bottom: 5px;">
          <h3 style="margin: 0 0 10px 0;">Console & Status</h3>
          
          <div id="status-bar" style="display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 10px;">
            <div style="display: flex; align-items: center; gap: 5px;">
              AP Server: <span id="server-status" class="status-indicator" style="color: yellow; font-weight: bold;">Not Connected</span>
            </div>
            <div style="display: flex; align-items: center; gap: 5px; margin-left: auto;">
              <label for="server-address">Server Address:</label>
              <input id="server-address" value="ws://localhost:38281" style="background-color: #333; color: #eee; border: 1px solid #555; padding: 4px;" />
              <button class="connect-button" style="padding: 4px 10px;">Connect</button>
            </div>
            <div id="client-password-row" style="display: none; align-items: center; gap: 5px; width: 100%; justify-content: flex-end;">
              <label for="client-password">Room password:</label>
              <input id="client-password" ${dots.type} autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-bwignore data-lpignore="true" style="${dots.style}background-color: #333; color: #eee; border: 1px solid #555; padding: 4px;" />
            </div>
            <div id="client-game-picker" style="display: none; align-items: center; gap: 5px; width: 100%; justify-content: flex-end;">
              <label for="client-game" title="Used when the loaded rules are not for a game in this room">Game:</label>
              <input id="client-game" list="client-game-options" placeholder="Choose your game" style="background-color: #333; color: #eee; border: 1px solid #555; padding: 4px;" />
              <datalist id="client-game-options"></datalist>
            </div>
          </div>

          <div id="client-offline-progress" role="group" aria-label="Offline progress" style="display: none; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; padding: 6px 8px; background-color: #3a3522; border: 1px solid #8a7a3a; border-radius: 3px;">
            <span class="offline-progress-message" style="flex: 1 1 280px;"></span>
            <span class="offline-progress-goal" style="display: none; flex: 1 1 100%; color: #ffb366;"></span>
            <button class="offline-progress-send" style="padding: 4px 10px;">Send</button>
            <button class="offline-progress-later" style="padding: 4px 10px;">Not now</button>
            <button class="offline-progress-discard" style="padding: 4px 10px;">Discard</button>
          </div>
          
          <div id="console-checks-line" style="font-size: 0.9em;"></div>
        </div>
        
        <div id="main-console" class="main-console" style="flex-grow: 1; overflow-y: auto; background-color: #222; border: 1px solid #444; padding: 10px;">
          <div id="console-output" class="console-output console-messages">
          </div>
        </div>
        
        <div id="command-wrapper" style="margin-top: 10px; display: flex;">
          <label for="main-console-input" style="display: none;"></label>
          <input id="main-console-input" type="text" placeholder="Enter command..." style="flex-grow: 1; padding: 5px; background-color: #333; color: #eee; border: 1px solid #555;" />
          <button class="send-button" style="margin-left: 5px; padding: 5px 10px;">Send</button>
        </div>
      `;

      log('info', '[MainContentUI] Added content to root element');
    }
    return this.rootElement;
  }

  initializeElements(containerElement) {
    log('info', 
      '[MainContentUI] Initializing elements in container:',
      containerElement
    );

    const root = this.getRootElement();

    while (containerElement.firstChild) {
      containerElement.removeChild(containerElement.firstChild);
    }

    containerElement.appendChild(root);
    log('info', '[MainContentUI] Root element appended to container');

    this.consoleElement = root.querySelector('#main-console');
    this.consoleInputElement = root.querySelector('#main-console-input');
    this.consoleHistoryElement = root.querySelector('#console-output');
    this.statusIndicator = root.querySelector('#server-status');
    this.connectButton = root.querySelector('.connect-button');
    this.serverAddressInput = root.querySelector('#server-address');
    this.passwordRow = root.querySelector('#client-password-row');
    this.passwordInput = root.querySelector('#client-password');
    this.gamePicker = root.querySelector('#client-game-picker');
    this.gameInput = root.querySelector('#client-game');
    this.gameOptions = root.querySelector('#client-game-options');
    this.offlineProgressBar = root.querySelector('#client-offline-progress');

    this.attachEventListeners();
    this.initializeConsole();
    this.registerConsoleCommands();
    // Repaint whatever state the panel is already in — events may have
    // arrived before the elements existed (updateConnectionStatus keeps the
    // state but has nothing to draw on until now).
    this.updateConnectionStatus(this._connectionState, this._connectionDetail);
    this._renderGamePicker();
    // A request made before this panel existed is still open on the handler.
    this._renderPasswordBox();
    // An offer made before this panel existed (or while it was another tab) is still open on the handler.
    this._renderOfflineProgress(this.messageHandler?.getOfflineProgressOffer?.() ?? null);

    this.checksLine?.dispose();
    this.checksLine = mountChecksLine(root.querySelector('#console-checks-line'), {
      bus: this.eventBus,
      stateManager: this.stateManager,
      moduleName: 'client',
    });

    log('info', '[MainContentUI] Elements initialized and references stored');
  }

  /**
   * Prompt the user for their player/slot name, pre-filled from localStorage.
   * Saves the entered name to localStorage and sets it on the messageHandler.
   * Returns the name, or null if the user cancelled.
   */
  _promptPlayerName() {
    let storedName = '';
    try {
      const storedSettings = storage.getItem('clientSettings');
      if (storedSettings) {
        const settings = JSON.parse(storedSettings);
        storedName = settings.playerName || '';
      }
    } catch (e) {
      log('error', '[MainContentUI] Error reading playerName from storage:', e);
    }

    // Default to the loaded player's own name (a multiworld loaded as player
    // 3 shouldn't offer player 1's name).
    const defaultName =
      storedName || this.messageHandler?.getDefaultSlotName?.() || 'Player1';
    const slotName = prompt('Enter your slot name:', defaultName);
    if (!slotName) return null;

    // Save to localStorage for next time
    try {
      const settings = JSON.parse(storage.getItem('clientSettings') || '{}');
      settings.playerName = slotName;
      storage.setItem('clientSettings', JSON.stringify(settings));
    } catch (e) {
      log('error', '[MainContentUI] Error saving playerName to storage:', e);
    }

    // Set on messageHandler so _handleRoomInfo doesn't need to prompt
    this.messageHandler.clientSlotName = slotName;
    return slotName;
  }

  /**
   * The room password box: shown while a room waits for its password, empty each time it is asked, with the address
   * that asked in Server Address, so that Connect goes back there.
   */
  _renderPasswordBox() {
    if (!this.passwordRow || !this.passwordInput) return;
    const request = this.messageHandler?.getPasswordRequest?.() ?? null;
    this.passwordInput.value = '';
    this.passwordRow.style.display = request ? 'flex' : 'none';
    if (!request) return;
    if (request.serverAddress && this.serverAddressInput) this.serverAddressInput.value = request.serverAddress;
    this.focusPasswordBox();
  }

  focusPasswordBox() {
    this.passwordInput?.focus();
  }

  /** Whether the box is on screen: not in a tab that is behind another one (it has no layout there). */
  isPasswordBoxVisible() {
    return (this.passwordInput?.getClientRects?.().length ?? 0) > 0;
  }

  /** The open password request, when it is this address's. */
  _passwordRequestFor(serverAddress) {
    const request = this.messageHandler?.getPasswordRequest?.() ?? null;
    return request?.serverAddress === serverAddress ? request : null;
  }

  /**
   * The slot name to connect with. Not asked again when only the password was missing or wrong and the address is the
   * same (⚖ the maintainer 2026-12-16, f83077f9-b558-4a21-ba02-e6f78d8b73b3).
   */
  _slotNameFor(serverAddress) {
    const request = this._passwordRequestFor(serverAddress);
    const known = this.messageHandler?.clientSlotName;
    return request && !request.slotRefused && known ? known : this._promptPlayerName();
  }

  /** Connects with the password box's text when the box is this address's, else with the one kept for it, if any. */
  _requestConnect(serverAddress) {
    const password = this._passwordRequestFor(serverAddress) ? this.passwordInput?.value : undefined;
    return this.connection.requestConnect(serverAddress, password);
  }

  _renderGamePicker() {
    if (this.gameOptions) {
      this.gameOptions.replaceChildren(
        ...this._roomGames.map((game) => {
          const option = document.createElement('option');
          option.value = game;
          return option;
        })
      );
    }
    if (this.gamePicker) {
      this.gamePicker.style.display = this._gamePickerShown ? 'flex' : 'none';
    }
  }

  /**
   * The offline-progress offer (messageHandler._offerOfflineProgress): its text, the goal
   * warning when the goal is in it, and Send / Not now / Discard. Hidden when there is none.
   */
  _renderOfflineProgress(offer) {
    const bar = this.offlineProgressBar;
    if (!bar) return;
    if (!offer) {
      bar.style.display = 'none';
      return;
    }
    // The bar shows the summary; the goal sentence gets its own line, so it can't be missed.
    const [summary, goalPart] = offer.message.split(/ (?=This includes your goal)/);
    bar.querySelector('.offline-progress-message').textContent = summary;
    const goal = bar.querySelector('.offline-progress-goal');
    goal.textContent = goalPart ? `⚠ ${goalPart}` : '';
    goal.style.display = goalPart ? 'block' : 'none';
    bar.style.display = 'flex';
  }

  /** Hands the Game field's value to the handler (connects if it is waiting). */
  _submitGameChoice() {
    const game = this.gameInput?.value?.trim();
    if (!game) return;
    this.messageHandler?.chooseGame?.(game);
  }

  attachEventListeners() {
    if (this.offlineProgressBar) {
      for (const [cls, choice] of [['send', 'send'], ['later', 'later'], ['discard', 'discard']]) {
        this.offlineProgressBar.querySelector(`.offline-progress-${cls}`)?.addEventListener('click', () => {
          this.messageHandler?.respondToOfflineProgress?.(choice);
        });
      }
    }

    if (this.gameInput) {
      this.gameInput.addEventListener('change', () => this._submitGameChoice());
      this.gameInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') this._submitGameChoice();
      });
    }

    this.passwordInput?.addEventListener('keydown', (event) => {
      // Enter is Connect; never the button's other meanings (Cancel, Disconnect).
      if (event.key === 'Enter' && this._connectionState !== 'connected' && this._connectionState !== 'connecting') {
        this.connectButton?.click();
      }
    });

    if (this.connectButton && this.serverAddressInput) {
      this.connectButton.addEventListener('click', () => {
        log('info',
          `[MainContentUI] Connect button clicked (state: ${this._connectionState})`
        );
        // The toggle acts on the panel's state, not on the raw socket: a
        // refused or half-open socket must still offer "Connect", and one
        // press of "Disconnect"/"Cancel" must both close and repaint.
        if (
          this._connectionState === 'connected' ||
          this._connectionState === 'connecting'
        ) {
          this.connection.disconnect();
          this.setConnectionState('disconnected');
          this.appendConsoleMessage('Disconnected from the server.', 'system');
        } else {
          const serverAddress =
            this.serverAddressInput.value || 'ws://localhost:38281';
          const slotName = this._slotNameFor(serverAddress);
          if (!slotName) return; // User cancelled the prompt
          if (this._gamePickerShown) this._submitGameChoice();

          // A deliberate retry: report its outcome even if it fails the same
          // way the last attempt did.
          this._lastConnectionError = null;

          if (typeof this.connection.requestConnect === 'function') {
            this._requestConnect(serverAddress);
          } else {
            log('error',
              '[MainContentUI] this.connection.requestConnect is not a function. Connection attempt failed.'
            );
          }
        }
      });
    }

    if (this.consoleInputElement) {
      this.consoleInputElement.addEventListener('keypress', (event) => {
        if (
          event.key === 'Enter' &&
          this.consoleInputElement.value.trim() !== ''
        ) {
          const command = this.consoleInputElement.value.trim();
          this.consoleInputElement.value = ''; // Clear input

          // Display the command
          this.appendConsoleMessage(`> ${command}`, 'command');

          // Process the command
          this.executeCommand(command);
        }
      });
    }
  }

  initializeConsole() {
    log('info', '[MainContentUI] Initializing console');

    this.appendConsoleMessage(
      'Console initialized. Type "help" for local commands, or "!help" for server commands.'
    );
    const overviewUrl = docsBase() + 'docs/json/user/overview.md';
    this.appendConsoleLink(
      'New here? See the ',
      'Overview',
      overviewUrl,
      ' for an introduction to this project.'
    );
  }

  // Console functionality
  appendConsoleMessage(message, type = 'info') {
    if (!this.consoleHistoryElement) return;

    // Handle multi-line messages by splitting on newlines
    const lines = message.split('\n');
    
    lines.forEach(line => {
      // Skip empty lines unless it's the only line (preserve single empty messages)
      if (line.trim() === '' && lines.length > 1) return;
      
      const messageElement = document.createElement('div');
      messageElement.className = `console-message console-message-${type}`;
      messageElement.textContent = line;

      // Style based on message type
      switch (type) {
        case 'error':
          messageElement.style.color = '#ff6b6b';
          break;
        case 'success':
          messageElement.style.color = '#51cf66';
          break;
        case 'warning':
          messageElement.style.color = '#fcc419';
          break;
        case 'system':
          messageElement.style.color = '#4dabf7';
          messageElement.style.fontStyle = 'italic';
          break;
        case 'command':
          messageElement.style.color = '#94d3a2';
          messageElement.style.fontWeight = 'bold';
          break;
        default:
          messageElement.style.color = '#ced4da';
      }

      this.consoleHistoryElement.appendChild(messageElement);
    });

    // Scroll to bottom
    this.consoleElement.scrollTop = this.consoleElement.scrollHeight;
  }

  /**
   * Appends a system message containing a clickable link to the console
   * @param {string} before - Text before the link
   * @param {string} linkText - The clickable link text
   * @param {string} url - The URL to link to
   * @param {string} [after=''] - Text after the link
   */
  appendConsoleLink(before, linkText, url, after = '') {
    if (!this.consoleHistoryElement) return;

    const messageElement = document.createElement('div');
    messageElement.className = 'console-message console-message-info';
    messageElement.style.color = '#ced4da';

    messageElement.appendChild(document.createTextNode(before));

    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = linkText;
    link.style.color = '#4dabf7';
    link.style.textDecoration = 'underline';
    link.style.cursor = 'pointer';
    messageElement.appendChild(link);

    messageElement.appendChild(document.createTextNode(after));

    this.consoleHistoryElement.appendChild(messageElement);
    this.consoleElement.scrollTop = this.consoleElement.scrollHeight;
  }

  /**
   * Appends a clickable download link to the console
   * @param {string} downloadUrl - Blob URL for the download
   * @param {string} downloadFileName - Suggested filename for the download
   * @param {string} [label] - Optional label for the link (defaults to filename)
   */
  appendConsoleDownloadLink(downloadUrl, downloadFileName, label) {
    if (!this.consoleHistoryElement) return;

    const linkContainer = document.createElement('div');
    linkContainer.className = 'console-message console-message-info';

    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = downloadFileName;
    link.textContent = label ? `Download: ${label}` : `Download: ${downloadFileName}`;
    link.style.color = '#4dabf7';
    link.style.textDecoration = 'underline';
    link.style.cursor = 'pointer';

    linkContainer.appendChild(link);
    this.consoleHistoryElement.appendChild(linkContainer);

    // Scroll to bottom
    this.consoleElement.scrollTop = this.consoleElement.scrollHeight;
  }

  // Handle formatted messages from PrintJSON with proper ID-to-name mapping and coloring
  appendFormattedMessage(messageParts, type = 'info') {
    if (!this.consoleHistoryElement) return;

    // Build the complete text content first to handle newlines
    let completeText = '';
    const textParts = []; // Store parts with their formatting info
    
    for (const part of messageParts) {
      let textContent = '';
      let formatting = { color: null, fontWeight: null };

      if (part.hasOwnProperty('type')) {
        // Get client slot and players for player ID formatting
        const playerSlot = this.messageHandler?.getClientSlot?.() || 0;
        const players = this.messageHandler?.getPlayers?.() || [];

        switch (part.type) {
          case 'player_id':
            const playerIsClient = parseInt(part.text, 10) === playerSlot;
            formatting.fontWeight = playerIsClient ? 'bold' : null;
            formatting.color = playerIsClient ? '#ffa565' : '#52b44c';
            textContent =
              players[parseInt(part.text, 10) - 1]?.alias ||
              `Player${part.text}`;
            break;

          case 'item_id':
            formatting.color = '#fc5252';
            try {
              // Use synchronous method for rendering
              if (
                this.messageHandler &&
                typeof this.messageHandler.getItemNameSync === 'function'
              ) {
                textContent = this.messageHandler.getItemNameSync(part.text);
              } else {
                // Direct fallback to a placeholder with ID
                textContent = `Item ${part.text}`;
              }
            } catch (e) {
              log('warn', 'Error getting item name:', e);
              textContent = `Item ${part.text}`;
            }
            break;

          case 'location_id':
            formatting.color = '#5ea2c1';
            try {
              // Use synchronous method for rendering
              if (
                this.messageHandler &&
                typeof this.messageHandler.getLocationNameSync === 'function'
              ) {
                textContent = this.messageHandler.getLocationNameSync(part.text);
              } else {
                // Direct fallback to a placeholder with ID
                textContent = `Location ${part.text}`;
              }
            } catch (e) {
              log('warn', 'Error getting location name:', e);
              textContent = `Location ${part.text}`;
            }
            break;

          default:
            textContent = part.text;
        }
      } else {
        textContent = part.text;
      }

      completeText += textContent;
      textParts.push({ text: textContent, formatting });
    }

    // Handle multi-line messages by splitting on newlines
    const lines = completeText.split('\n');
    
    lines.forEach((line, lineIndex) => {
      // Skip empty lines unless it's the only line (preserve single empty messages)
      if (line.trim() === '' && lines.length > 1) return;
      
      const messageElement = document.createElement('div');
      messageElement.className = `console-message console-message-${type}`;

      // For multi-line content, we need to rebuild the formatting for each line
      if (lines.length === 1) {
        // Single line - apply original formatting
        for (const partInfo of textParts) {
          const span = document.createElement('span');
          span.textContent = partInfo.text;
          if (partInfo.formatting.color) {
            span.style.color = partInfo.formatting.color;
          }
          if (partInfo.formatting.fontWeight) {
            span.style.fontWeight = partInfo.formatting.fontWeight;
          }
          messageElement.appendChild(span);
        }
      } else {
        // Multi-line - just show the line as plain text
        // (More complex formatting preservation would require tracking character positions)
        messageElement.textContent = line;
        
        // Apply default type styling
        switch (type) {
          case 'error':
            messageElement.style.color = '#ff6b6b';
            break;
          case 'success':
            messageElement.style.color = '#51cf66';
            break;
          case 'warning':
            messageElement.style.color = '#fcc419';
            break;
          case 'system':
            messageElement.style.color = '#4dabf7';
            messageElement.style.fontStyle = 'italic';
            break;
          case 'command':
            messageElement.style.color = '#94d3a2';
            messageElement.style.fontWeight = 'bold';
            break;
          default:
            messageElement.style.color = '#ced4da';
        }
      }

      this.consoleHistoryElement.appendChild(messageElement);
    });

    // Scroll to bottom
    this.consoleElement.scrollTop = this.consoleElement.scrollHeight;
  }

  executeCommand(command) {
    // Check if this is a server command (starts with !)
    if (command.startsWith('!')) {
      // Send to server via messageHandler
      if (this.messageHandler && typeof this.messageHandler.sendMessage === 'function') {
        const success = this.messageHandler.sendMessage(command);
        if (success) {
          this.appendConsoleMessage(`Command: ${command}`, 'info');
        } else {
          this.appendConsoleMessage('Failed to send command: Not connected to server.', 'error');
        }
      } else {
        this.appendConsoleMessage('Failed to send command: Message handler not available.', 'error');
      }
      return;
    }

    const args = command.split(' ');
    let cmd = args.shift();
    const argString = args.join(' ');

    // Handle both /command and command formats for local commands
    const isSlashCommand = cmd.startsWith('/');
    if (isSlashCommand) {
      cmd = cmd.substring(1); // Remove the /
    }
    cmd = cmd.toLowerCase();

    // Check for built-in commands (support both help and /help)
    if (cmd === 'help') {
      this.showHelp();
      return;
    }

    if (cmd === 'clear') {
      this.clearConsole();
      return;
    }

    // Check for registered commands
    if (
      window.consoleManager &&
      window.consoleManager.commands &&
      window.consoleManager.commands[cmd]
    ) {
      try {
        window.consoleManager.commands[cmd].handler(argString);
      } catch (error) {
        this.appendConsoleMessage(
          `Error executing command: ${error.message}`,
          'error'
        );
      }
      return;
    }

    // Command not found
    const commandDisplay = isSlashCommand ? `/${cmd}` : cmd;
    this.appendConsoleMessage(
      `Unknown command: ${commandDisplay}. Type "help" or "/help" for available commands.`,
      'error'
    );
  }

  registerCommand(name, description, handler) {
    log('info', `[MainContentUI] Attempting to register command: ${name}`);
    if (!window.consoleManager) {
      log('error', '[MainContentUI] window.consoleManager not available!');
      return;
    }
    if (!window.consoleManager.commands) {
      log('error', '[MainContentUI] window.consoleManager.commands not available!');
      return;
    }
    window.consoleManager.commands[name.toLowerCase()] = {
      description,
      handler,
    };
    log('info', `[MainContentUI] Successfully registered console command: ${name}`);
  }

  showHelp() {
    log('info', '[MainContentUI] showHelp called');
    log('info', '[MainContentUI] window.consoleManager exists:', !!window.consoleManager);
    log('info', '[MainContentUI] window.consoleManager.commands exists:', !!(window.consoleManager?.commands));
    if (window.consoleManager?.commands) {
      log('info', '[MainContentUI] Available commands:', Object.keys(window.consoleManager.commands));
    }
    
    this.appendConsoleMessage('Available commands:', 'system');
    if (window.consoleManager && window.consoleManager.commands) {
      const commands = Object.entries(window.consoleManager.commands);
      if (commands.length === 0) {
        this.appendConsoleMessage('No commands registered.', 'info');
      } else {
        commands
          .sort(([a], [b]) => a.localeCompare(b)) // Sort alphabetically
          .forEach(([name, { description }]) => {
            this.appendConsoleMessage(
              `/${name} - ${description || 'No description'}`,
              'info'
            );
          });
      }
    } else {
      this.appendConsoleMessage('Console manager not available.', 'error');
    }
  }

  clearConsole() {
    if (this.consoleHistoryElement) {
      this.consoleHistoryElement.innerHTML = '';
      this.appendConsoleMessage('Console cleared.', 'system');
    }
  }

  registerConsoleCommands() {
    // --- MainContentUI Commands ---
    this.registerCommand('state', 'Show current game state.', async () => {
      if (!this.stateManager) {
        this.appendConsoleMessage('StateManager not available.', 'error');
        return;
      }
      
      try {
        await this.stateManager.ensureReady();
        const snapshot = this.stateManager.getSnapshot();
        this.appendConsoleMessage(
          JSON.stringify(snapshot || {}, null, 2),
          'info'
        );
      } catch (error) {
        this.appendConsoleMessage(`State command failed: ${error.message}`, 'error');
      }
    });
    this.registerCommand('reachable', 'List reachable locations.', async () => {
      if (!this.stateManager) {
        this.appendConsoleMessage('StateManager not available.', 'error');
        return;
      }
      
      try {
        await this.stateManager.ensureReady();
        const snapshot = this.stateManager.getSnapshot();
        const staticData = this.stateManager.getStaticData();
        
        if (!staticData?.locations) {
          this.appendConsoleMessage('Location data not available.', 'error');
          return;
        }
        
        // Get reachable locations by checking accessibility
        // staticData.locations is an object keyed by location name, not an array
        const reachableLocations = [];
        const allLocations = Object.values(staticData.locations);
        for (const location of allLocations) {
          // We'd need access to the rule engine to check accessibility
          // For now, let's just show all locations as we don't have direct access to rule evaluation
          if (!snapshot.checkedLocations?.includes(location.name)) {
            reachableLocations.push(location.name);
          }
        }
        
        this.appendConsoleMessage(
          `Reachable locations: ${reachableLocations.length > 0 ? reachableLocations.join(', ') : 'None'}`,
          'info'
        );
      } catch (error) {
        this.appendConsoleMessage(`Reachable command failed: ${error.message}`, 'error');
      }
    });
    this.registerCommand('inventory', 'List current inventory items.', async () => {
      if (!this.stateManager) {
        this.appendConsoleMessage('StateManager not available.', 'error');
        return;
      }
      
      try {
        await this.stateManager.ensureReady();
        const snapshot = this.stateManager.getSnapshot();
        const inventory = snapshot?.inventory || {};
        
        if (Object.keys(inventory).length === 0) {
          this.appendConsoleMessage('Inventory: Empty', 'info');
        } else {
          this.appendConsoleMessage('Inventory:', 'info');
          Object.entries(inventory).forEach(([item, count]) => {
            this.appendConsoleMessage(`  ${item}: ${count}`, 'info');
          });
        }
      } catch (error) {
        this.appendConsoleMessage(`Inventory command failed: ${error.message}`, 'error');
      }
    });
    this.registerCommand('debug', 'Toggle stateManager debug mode.', async () => {
      if (!this.stateManager) {
        this.appendConsoleMessage('StateManager not available.', 'error');
        return;
      }
      
      try {
        await this.stateManager.ensureReady();
        // Check if debug mode is currently enabled
        const currentDebugMode = this.stateManager.isDebugMode?.() || false;
        const newDebugMode = !currentDebugMode;
        
        // Toggle debug mode
        if (typeof this.stateManager.setDebugMode === 'function') {
          this.stateManager.setDebugMode(newDebugMode);
          this.appendConsoleMessage(
            `Debug mode ${newDebugMode ? 'enabled' : 'disabled'}.`,
            'success'
          );
        } else {
          this.appendConsoleMessage('Debug mode toggle not supported.', 'warn');
        }
      } catch (error) {
        this.appendConsoleMessage(`Debug command failed: ${error.message}`, 'error');
      }
    });
    this.registerCommand(
      'connect',
      'Connect to server. Usage: connect [addr]',
      (args) => {
        const serverAddress = args || 'ws://localhost:38281';
        const slotName = this._slotNameFor(serverAddress);
        if (!slotName) {
          this.appendConsoleMessage('Connection cancelled.', 'system');
          return;
        }

        this.appendConsoleMessage(
          `Connecting to ${serverAddress}...`,
          'system'
        );

        if (this.connection && typeof this.connection.requestConnect === 'function') {
          const success = this._requestConnect(serverAddress);
          if (!success) {
            this.appendConsoleMessage('Failed to initiate connection.', 'error');
          }
        } else {
          this.appendConsoleMessage('Connection module not available.', 'error');
        }
      }
    );
    this.registerCommand('disconnect', 'Disconnect from server.', () => {
      this.appendConsoleMessage('Disconnecting...', 'system');
      
      if (this.connection && typeof this.connection.disconnect === 'function') {
        this.connection.disconnect();
      } else {
        this.appendConsoleMessage('Connection module not available.', 'error');
      }
    });
    this.registerCommand('help', 'Show available commands.', () =>
      this.showHelp()
    );
    this.registerCommand('clear', 'Clear the console.', () =>
      this.clearConsole()
    );

    // --- Traditional Archipelago Commands (with / prefix) ---
    this.registerCommand('sync', 'Force the client to synchronize with the AP server.', () => {
      if (this.messageHandler && typeof this.messageHandler.serverSync === 'function') {
        this.messageHandler.serverSync();
        this.appendConsoleMessage('Requesting server sync...', 'system');
      } else {
        this.appendConsoleMessage('Sync failed: Message handler not available.', 'error');
      }
    });

    // --- Debug Commands for Location Checking ---
    this.registerCommand('debugLocationIDs', 'Debug: Compare location IDs from different sources.', async (locationName) => {
      if (!locationName || locationName.trim() === '') {
        this.appendConsoleMessage('Usage: /debugLocationIDs <location_name>', 'error');
        this.appendConsoleMessage('Example: /debugLocationIDs "Link\'s Uncle"', 'info');
        return;
      }

      const trimmedName = locationName.trim();
      this.appendConsoleMessage(`=== ID Mapping Debug for: "${trimmedName}" ===`, 'system');

      try {
        if (!this.stateManager) {
          this.appendConsoleMessage('StateManager not available.', 'error');
          return;
        }

        await this.stateManager.ensureReady();
        const staticData = this.stateManager.getStaticData();

        // 1. Check Static Data ID
        if (staticData?.locations && staticData.locations.get(trimmedName)) {
          const staticLocation = staticData.locations.get(trimmedName);
          this.appendConsoleMessage(`Static Data ID: ${staticLocation.id}`, 'info');
        } else {
          this.appendConsoleMessage('Not found in Static Data locations', 'warning');
        }

        // 2. Check StateManager's locationNameToId
        const snapshot = this.stateManager.getSnapshot();
        if (snapshot?.locationNameToId) {
          if (snapshot.locationNameToId[trimmedName] !== undefined) {
            this.appendConsoleMessage(`StateManager locationNameToId: ${snapshot.locationNameToId[trimmedName]}`, 'info');
          } else {
            this.appendConsoleMessage('Not found in StateManager locationNameToId', 'warning');
            // Debug: Show some other location names to see if locationNameToId is populated at all
            const allLocationIds = Object.keys(snapshot.locationNameToId);
            this.appendConsoleMessage(`StateManager has ${allLocationIds.length} total location IDs`, 'info');
            if (allLocationIds.length > 0) {
              this.appendConsoleMessage(`First few: ${allLocationIds.slice(0, 3).join(', ')}`, 'info');
            }
          }
        } else {
          this.appendConsoleMessage('StateManager snapshot has no locationNameToId property', 'warning');
        }

        // 3. Check getServerLocationId result
        const { getServerLocationId } = await import('../utils/idMapping.js');
        const serverId = await getServerLocationId(trimmedName, this.stateManager);
        if (serverId !== null) {
          this.appendConsoleMessage(`getServerLocationId result: ${serverId}`, 'info');
        } else {
          this.appendConsoleMessage('getServerLocationId returned null', 'warning');
        }

        // 4. Check mapping cache
        const { mappingCache } = await import('../utils/idMapping.js');
        if (mappingCache.locationNameToId.has(trimmedName)) {
          this.appendConsoleMessage(`Mapping Cache ID: ${mappingCache.locationNameToId.get(trimmedName)}`, 'info');
        } else {
          this.appendConsoleMessage('Not found in Mapping Cache', 'warning');
        }

        this.appendConsoleMessage('=== End ID Debug ===', 'system');

      } catch (error) {
        this.appendConsoleMessage(`Error in ID debug: ${error.message}`, 'error');
      }
    });
    this.registerCommand('checkLocationName', 'Debug: Check a location by name.', async (locationName) => {
      if (!locationName || locationName.trim() === '') {
        this.appendConsoleMessage('Usage: /checkLocationName <location_name>', 'error');
        this.appendConsoleMessage('Example: /checkLocationName "Uncle"', 'info');
        return;
      }

      const trimmedName = locationName.trim();
      this.appendConsoleMessage(`Debug: Checking location by name: "${trimmedName}"`, 'system');

      try {
        // Check if stateManager is available
        if (!this.stateManager) {
          this.appendConsoleMessage('StateManager not available.', 'error');
          return;
        }

        await this.stateManager.ensureReady();
        const staticData = this.stateManager.getStaticData();

        // Check if location exists
        if (!staticData?.locations || !staticData.locations.get(trimmedName)) {
          this.appendConsoleMessage(`Location "${trimmedName}" not found in static data.`, 'error');

          // Show some similar location names as suggestions
          if (staticData?.locations) {
            const locationNames = Array.from(staticData.locations.keys());
            const similar = locationNames.filter(name => 
              name.toLowerCase().includes(trimmedName.toLowerCase()) ||
              trimmedName.toLowerCase().includes(name.toLowerCase())
            ).slice(0, 5);
            
            if (similar.length > 0) {
              this.appendConsoleMessage('Did you mean one of these?', 'info');
              similar.forEach(name => this.appendConsoleMessage(`  - "${name}"`, 'info'));
            }
          }
          return;
        }

        const location = staticData.locations.get(trimmedName);
        this.appendConsoleMessage(`Found location: "${trimmedName}" (ID: ${location.id})`, 'info');

        // Check if already checked
        const snapshot = this.stateManager.getSnapshot();
        const isAlreadyChecked = snapshot?.checkedLocations?.includes(trimmedName);
        
        if (isAlreadyChecked) {
          this.appendConsoleMessage('Location is already checked locally.', 'warning');
        }

        // Try to send to server via messageHandler (don't update stateManager yet - that should happen when server responds)
        if (this.messageHandler && typeof this.messageHandler.checkLocation === 'function') {
          this.appendConsoleMessage('Sending location check to server...', 'system');
          const success = await this.messageHandler.checkLocation(trimmedName);
          if (success) {
            this.appendConsoleMessage('Location check sent to server successfully.', 'success');
          } else {
            this.appendConsoleMessage('Failed to send location check to server.', 'error');
          }
        } else {
          this.appendConsoleMessage('MessageHandler checkLocation method not available.', 'warning');
        }

      } catch (error) {
        this.appendConsoleMessage(`Error checking location: ${error.message}`, 'error');
      }
    });

    this.registerCommand('checkLocationID', 'Debug: Check a location by server ID.', async (locationIdStr) => {
      if (!locationIdStr || locationIdStr.trim() === '') {
        this.appendConsoleMessage('Usage: /checkLocationID <location_id>', 'error');
        this.appendConsoleMessage('Example: /checkLocationID 1234567', 'info');
        return;
      }

      const locationId = parseInt(locationIdStr.trim(), 10);
      if (isNaN(locationId)) {
        this.appendConsoleMessage(`Invalid location ID: "${locationIdStr}". Must be a number.`, 'error');
        return;
      }

      this.appendConsoleMessage(`Debug: Checking location by ID: ${locationId}`, 'system');

      try {
        // Check if stateManager is available
        if (!this.stateManager) {
          this.appendConsoleMessage('StateManager not available.', 'error');
          return;
        }

        await this.stateManager.ensureReady();
        const staticData = this.stateManager.getStaticData();

        // Find location by ID
        let foundLocationName = null;
        if (staticData?.locations) {
          for (const [name, locationData] of Object.entries(staticData.locations)) {
            if (locationData.id === locationId) {
              foundLocationName = name;
              break;
            }
          }
        }

        if (!foundLocationName) {
          this.appendConsoleMessage(`Location with ID ${locationId} not found in static data.`, 'error');
          return;
        }

        this.appendConsoleMessage(`Found location: "${foundLocationName}" (ID: ${locationId})`, 'info');

        // Check if already checked
        const snapshot = this.stateManager.getSnapshot();
        const isAlreadyChecked = snapshot?.checkedLocations?.includes(foundLocationName);
        
        if (isAlreadyChecked) {
          this.appendConsoleMessage('Location is already checked locally.', 'warning');
        }

        // Try to send directly to server using ID via messageHandler
        if (this.messageHandler && typeof this.messageHandler.sendLocationChecks === 'function') {
          this.appendConsoleMessage('Sending location check to server by ID...', 'system');
          const success = this.messageHandler.sendLocationChecks([locationId]);
          if (success) {
            this.appendConsoleMessage('Location check sent to server by ID successfully.', 'success');
          } else {
            this.appendConsoleMessage('Failed to send location check to server by ID.', 'error');
          }
        } else {
          this.appendConsoleMessage('MessageHandler sendLocationChecks method not available.', 'warning');
        }

        // Note: Not calling stateManager.checkLocation() here - that should happen when server responds

      } catch (error) {
        this.appendConsoleMessage(`Error checking location by ID: ${error.message}`, 'error');
      }
    });

    // Note: received, missing, items, locations, ready commands are now handled by ConsoleUI
    // to avoid duplication and conflicts. ConsoleUI handles these with proper StateManager integration.

    // --- Register ConsoleUI Commands ---
    // Pass the register function and dependencies to ConsoleUI
    ConsoleUI.registerCommands(this.registerCommand.bind(this), {
      stateManager: this.stateManager,
      timerState: this.timerState,
      messageHandler: this.messageHandler,
      connection: this.connection, // From constructor
      centralRegistry: centralRegistry, // For accessing Timer module
      // Pass specific console methods needed by ConsoleUI handlers
      consoleManager: {
        print: this.appendConsoleMessage.bind(this),
        // Add clearConsole etc. if needed by ConsoleUI handlers
      },
    });

    log('info', '[MainContentUI] Registered all console commands');
  }

  /**
   * Record the panel's connection state and repaint the status line + toggle.
   * This is the only writer of both, so the two can never disagree.
   *
   * @param {'disconnected'|'connecting'|'connected'|'error'} state
   * @param {string} [detail] - Reason shown for the 'error' state
   */
  setConnectionState(state, detail = '') {
    this._connectionState = state;
    this._connectionDetail = detail;
    this.updateConnectionStatus(state, detail);
  }

  updateConnectionStatus(status, detail = this._connectionDetail) {
    // Accept the legacy boolean/string forms as well as the state names.
    let state = status;
    if (status === true) state = 'connected';
    else if (status === false) state = 'disconnected';
    else if (status !== 'connected' && status !== 'connecting' && status !== 'error') {
      state = 'disconnected';
    }
    this._connectionState = state;

    if (!this.statusIndicator) return;
    let waiting = null;

    if ((state === 'connecting' || state === 'connected') && (waiting = this._loggedInRulesPending())) {
      // Logged in (the server has the slot), the slot's rules not loaded yet: not "Connecting...".
      const game = waiting.game ? `${waiting.game} ` : '';
      this.statusIndicator.textContent =
        waiting.kind === 'wait'
          ? `Logged in; waiting for ${game}rules`
          : waiting.kind === 'lookup'
            ? "Logged in; looking for this room's rules..."
            : `Logged in; loading ${game}rules...`;
      this.statusIndicator.style.color = '#7fc8ff';
      this.statusIndicator.title = rulesPendingText(waiting);
      if (this.connectButton) this.connectButton.textContent = 'Disconnect';
    } else if (state === 'connected') {
      this.statusIndicator.textContent = 'Connected';
      this.statusIndicator.style.color = 'lightgreen';
      this.statusIndicator.title = '';
      if (this.connectButton) this.connectButton.textContent = 'Disconnect';
    } else if (state === 'connecting') {
      this.statusIndicator.textContent = 'Connecting...';
      this.statusIndicator.style.color = 'orange';
      this.statusIndicator.title = '';
      if (this.connectButton) this.connectButton.textContent = 'Cancel';
    } else if (state === 'error') {
      const reason = detail || 'Connection failed.';
      // The status line sits in a one-line bar: keep it short and hang the
      // full reason off the tooltip (the console keeps the untruncated text).
      this.statusIndicator.textContent =
        reason.length > 60 ? `${reason.slice(0, 57)}...` : reason;
      this.statusIndicator.style.color = '#ff6b6b';
      this.statusIndicator.title = reason;
      if (this.connectButton) this.connectButton.textContent = 'Connect';
    } else {
      this.statusIndicator.textContent = 'Not Connected';
      this.statusIndicator.style.color = 'yellow';
      this.statusIndicator.title = '';
      if (this.connectButton) this.connectButton.textContent = 'Connect';
    }
  }

  /** The pending slot rules, when the server has logged this client in (a slot), else null. */
  _loggedInRulesPending() {
    const pending = getSlotRulesPending();
    const slot = this.messageHandler?.getClientSlot?.();
    return pending && slot !== null && slot !== undefined ? pending : null;
  }

  dispose() {
    log('info', '[MainContentUI] Disposing...');
    setMainContentUIInstance(null); // Clear instance on dispose

    this.checksLine?.dispose();
    this.checksLine = null;
    this.offerTabMarker?.dispose();
    this.offerTabMarker = null;

    // Detach any DOM elements this UI created if necessary
    if (this.rootElement && this.rootElement.parentNode) {
      this.rootElement.parentNode.removeChild(this.rootElement);
    }
    this.rootElement = null;

    log('info', '[MainContentUI] Disposed.');
  }
}

export default MainContentUI;

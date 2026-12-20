/**
 * CodeMirror 6 Editor UI
 *
 * Provides a CodeMirror 6 based editor UI with JSON support and folding.
 * Data management is handled by EditorDataService from editorCore module.
 */

import { subscribeWithReplay } from '../../app/core/eventBus.js';
import { getModuleEventBus } from './index.js';
import { editorDataService, EDITOR_EVENTS } from '../editorCore/index.js';
import { applyLoadedData } from '../../utils/dataApplicator.js';
import { confirmRulesLoad } from '../commonUI/otherWorldWarning.js';

// Modes that support the Apply button
const APPLY_SUPPORTED_MODES = ['rules', 'localStorageMode', 'dataForExport', 'metaGameJsFile', 'latestSnapshot'];

// localStorage prefix for mode data (matches jsonUI.js and init.js)
const G_LOCAL_STORAGE_MODE_PREFIX = 'archipelagoToolSuite_modeData_';
import {
  EditorView,
  EditorState,
  foldAll,
  unfoldAll,
  foldEffect,
  foldedRanges,
} from './codemirror6Imports.js';
/**
 * ⛓ APWORLD EDITOR HUB slice H2b: the extension list moved out so the hub's Raw
 * JSON tab mounts THE SAME ONE. ⛔ Two raw-JSON editors that build their own
 * arrays drift on the first theme change and nothing reds.
 */
import { jsonEditorExtensions } from './jsonEditorExtensions.js';
import { createShownRenderGate } from './shownRenderGate.js';
/**
 * ⛓ EMBEDDED DOCUMENTS START FOLDED (⚖ the maintainer 2026-11-30 "Yes, fold them by default"): a rules.json carrying its own
 * documents (`region_atlas[<player>]`'s set and atlas, ~5.5 MB of a ~6 MB text) opens with those values folded; a
 * click on the placeholder opens one. View-only: the text, Apply and getContent never change. The fold is made inside
 * the render the shown-gate allows, so a hidden panel folds nothing.
 */
import {
  createEmbeddedFoldPolicy, embeddedDocumentId, findEmbeddedDocumentRanges,
} from './embeddedDocumentFolds.js';

// Helper function for logging with fallback
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('codeMirror6UI', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[codeMirror6UI] ${message}`, ...data);
  }
}

/**
 * ⛔ H2b removed a `readOnlyCompartment` / `themeCompartment` pair declared
 * here since the panel was written: both were CONSTRUCTED and never placed in
 * the extension list nor reconfigured (measured by grep at H2b — 2 hits each,
 * both the declaration). A compartment nothing reconfigures is an intention,
 * not a mechanism, and moving the list to `jsonEditorExtensions.js` would have
 * carried the confusion to a second editor. `basicSetup` was imported and
 * unused for the same reason.
 */

class CodeMirror6UI {
  constructor(container, componentState) {
    log('info', 'CodeMirror6UI instance created');
    Object.defineProperty(this, 'eventBus', { get: () => getModuleEventBus(), configurable: true });
    this.container = container;
    this.componentState = componentState;

    this.rootElement = document.createElement('div');
    this.rootElement.classList.add('editor-panel-content', 'codemirror6-editor');
    this.rootElement.style.width = '100%';
    this.rootElement.style.height = '100%';
    this.rootElement.style.display = 'flex';
    this.rootElement.style.flexDirection = 'column';

    this.editorContainer = null;
    this.editorView = null;
    this.isInitialized = false;
    this.editorDropdown = null;
    this.autoUpdateCheckbox = null;
    this.updateNowButton = null;
    this.applyButton = null;
    this.foldAllButton = null;
    this.unfoldAllButton = null;
    this.unsubscribeContentChanged = null;
    this.isUpdatingFromService = false;

    this._handleApplyClick = this._handleApplyClick.bind(this);
    this._foldPolicy = createEmbeddedFoldPolicy();

    this.container.element.appendChild(this.rootElement);

    // ⛓ RENDER ONLY WHILE SHOWN (shownRenderGate.js): a content change that arrives while this panel is a hidden
    // tab replaces nothing and reads nothing (the service makes the rules text only when it is read); the panel
    // renders once when shown. `visible` is Golden Layout's; a container without it counts as shown (the old path).
    this._renderGate = createShownRenderGate({
      isShown: () => this.container?.visible !== false,
      render: () => this._displayCurrentSourceContent(),
    });
    this.container.on('show', () => {
      this._renderGate.onShow();
    });

    // Defer full initialization until app is ready
    const readyHandler = () => {
      log('info', '[CodeMirror6UI] Received app:readyForUiDataLoad. Initializing editor.');
      this.initialize();
      this.eventBus.unsubscribe(EDITOR_EVENTS.APP_READY, readyHandler);
    };
    // ⛓ late-panel-setup: a panel created after boot gets the payload it missed, once.
    subscribeWithReplay(this.eventBus, EDITOR_EVENTS.APP_READY, readyHandler);

    this.container.on('destroy', () => {
      this.onPanelDestroy();
    });
  }

  getRootElement() {
    return this.rootElement;
  }

  initialize() {
    if (this.isInitialized) {
      log('info', 'CodeMirror6UI already initialized.');
      return;
    }

    log('info', 'Initializing CodeMirror6UI...');
    this._createControls();
    this._createEditor();

    // Register this panel's ID with the data service so it can be activated on export
    editorDataService.registerPanelId('editorCodeMirror6Panel');

    // Subscribe to data service content changes
    this.unsubscribeContentChanged = editorDataService.onContentChanged(
      (content, sourceKey) => {
        log('info', `[CodeMirror6UI] Content changed for source: ${sourceKey}`);
        this._renderGate.request();

        // Update dropdown if source changed
        if (this.editorDropdown && this.editorDropdown.value !== sourceKey) {
          this.editorDropdown.value = sourceKey;
        }

        // Update Apply button visibility when source changes
        this._updateApplyButtonVisibility();
      }
    );

    this.isInitialized = true;
    log('info', 'CodeMirror6UI initialized successfully');
  }

  _createControls() {
    // Create controls container
    const controlsDiv = document.createElement('div');
    controlsDiv.className = 'editor-controls';
    controlsDiv.style.padding = '5px';
    controlsDiv.style.backgroundColor = '#222';
    controlsDiv.style.display = 'flex';
    controlsDiv.style.alignItems = 'center';
    controlsDiv.style.gap = '10px';
    controlsDiv.style.flexWrap = 'wrap';

    // Create dropdown from data service content sources
    this.editorDropdown = document.createElement('select');
    const contentSources = editorDataService.getContentSources();
    for (const key in contentSources) {
      const option = document.createElement('option');
      option.value = key;
      option.textContent = contentSources[key].name;
      this.editorDropdown.appendChild(option);
    }
    this.editorDropdown.value = editorDataService.getCurrentSourceKey();
    this.editorDropdown.addEventListener('change', () => {
      editorDataService.setCurrentSourceKey(this.editorDropdown.value);
    });
    controlsDiv.appendChild(this.editorDropdown);

    // Create auto-update checkbox and label
    const checkboxContainer = document.createElement('div');
    checkboxContainer.style.display = 'flex';
    checkboxContainer.style.alignItems = 'center';
    checkboxContainer.style.gap = '5px';

    this.autoUpdateCheckbox = document.createElement('input');
    this.autoUpdateCheckbox.type = 'checkbox';
    this.autoUpdateCheckbox.id = 'editor-cm6-auto-update';
    this.autoUpdateCheckbox.checked = editorDataService.getAutoUpdateEnabled();
    this.autoUpdateCheckbox.addEventListener('change', () => {
      editorDataService.setAutoUpdateEnabled(this.autoUpdateCheckbox.checked);
    });

    const checkboxLabel = document.createElement('label');
    checkboxLabel.htmlFor = 'editor-cm6-auto-update';
    checkboxLabel.textContent = 'Auto-update';
    checkboxLabel.style.color = '#ccc';
    checkboxLabel.style.cursor = 'pointer';
    checkboxLabel.style.userSelect = 'none';

    checkboxContainer.appendChild(this.autoUpdateCheckbox);
    checkboxContainer.appendChild(checkboxLabel);
    controlsDiv.appendChild(checkboxContainer);

    // Create Update Now button
    this.updateNowButton = this._createButton('Update Now', async () => {
      log('info', '[CodeMirror6UI] Update Now button clicked');
      await editorDataService.updateNow();
    });
    controlsDiv.appendChild(this.updateNowButton);

    // Create Apply button (visible for supported modes)
    this.applyButton = this._createButton('Apply', this._handleApplyClick);
    this.applyButton.title = 'Apply changes (Ctrl+Enter)';
    this.applyButton.style.backgroundColor = '#2e7d32';
    this.applyButton.style.color = '#fff';
    this.applyButton.addEventListener('mouseenter', () => {
      this.applyButton.style.backgroundColor = '#388e3c';
    });
    this.applyButton.addEventListener('mouseleave', () => {
      this.applyButton.style.backgroundColor = '#2e7d32';
    });
    controlsDiv.appendChild(this.applyButton);

    // Update Apply button visibility based on current source
    this._updateApplyButtonVisibility();

    // Create Fold All button
    this.foldAllButton = this._createButton('Fold All', () => {
      if (this.editorView) {
        foldAll(this.editorView);
      }
    });
    controlsDiv.appendChild(this.foldAllButton);

    // Create Unfold All button
    this.unfoldAllButton = this._createButton('Unfold All', () => {
      if (this.editorView) {
        unfoldAll(this.editorView);
      }
    });
    controlsDiv.appendChild(this.unfoldAllButton);

    this.rootElement.appendChild(controlsDiv);
  }

  _createButton(text, onClick) {
    const button = document.createElement('button');
    button.textContent = text;
    button.style.padding = '2px 8px';
    button.style.backgroundColor = '#444';
    button.style.color = '#ccc';
    button.style.border = '1px solid #666';
    button.style.borderRadius = '3px';
    button.style.cursor = 'pointer';
    button.addEventListener('click', onClick);
    button.addEventListener('mouseenter', () => {
      button.style.backgroundColor = '#555';
    });
    button.addEventListener('mouseleave', () => {
      button.style.backgroundColor = '#444';
    });
    return button;
  }

  _createEditor() {
    // Create editor container
    this.editorContainer = document.createElement('div');
    this.editorContainer.className = 'codemirror6-container';
    this.editorContainer.style.flex = '1';
    this.editorContainer.style.overflow = 'hidden';
    this.editorContainer.style.minHeight = '0';
    this.rootElement.appendChild(this.editorContainer);

    // Get initial content — only when shown: a hidden panel starts empty and stale, and renders when shown
    const shown = this.container?.visible !== false;
    const content = shown ? editorDataService.getContent() : null;
    const initialDoc = content?.loaded ? content.text : '';

    // Create CodeMirror 6 editor
    // Custom key binding for Apply (Ctrl+Enter)
    const applyKey = {
      key: 'Ctrl-Enter',
      run: () => {
        const currentSourceKey = editorDataService.getCurrentSourceKey();
        if (APPLY_SUPPORTED_MODES.includes(currentSourceKey)) {
          log('info', `[CodeMirror6UI] Ctrl+Enter shortcut detected, applying ${currentSourceKey}...`);
          this._handleApplyClick();
          return true;
        }
        return false;
      },
    };

    const extensions = jsonEditorExtensions({
      keys: [applyKey],
      onDocChanged: (update) => {
        if (this.isUpdatingFromService) return;
        this._foldPolicy.noteUserEdit();
        // Sync changes back to data service
        editorDataService.updateCurrentContent(update.state.doc.toString());
      },
    });

    this.editorView = new EditorView({
      state: EditorState.create({
        doc: initialDoc,
        extensions,
      }),
      parent: this.editorContainer,
    });
    if (!shown) this._renderGate.request(); // hidden → marks stale, renders nothing

    log('info', 'CodeMirror 6 editor created');
  }

  _displayCurrentSourceContent() {
    if (!this.editorView) {
      return;
    }

    const content = editorDataService.getContent();
    const currentSourceKey = editorDataService.getCurrentSourceKey();

    log('info', `[CodeMirror6UI] Displaying content for source: ${currentSourceKey}`);

    if (!content.loaded) {
      this._renderText(content.text || 'No data available.', currentSourceKey, content.loadedFrom);
      return;
    }

    // For mode data, add data sources information at the top
    let displayText = content.text;
    if (currentSourceKey === 'localStorageMode' && content.text) {
      try {
        const data = JSON.parse(content.text);
        if (data.dataSources) {
          const sourcesInfo = Object.entries(data.dataSources)
            .map(([key, info]) => `${key}: ${info.source} (${info.details})`)
            .join('\n');
          const formattedJson = JSON.stringify(data, null, 2);
          displayText = `// Data Sources:\n${sourcesInfo}\n\n${formattedJson}`;
        }
      } catch (e) {
        // If parsing fails, just display as-is
      }
    }

    this._renderText(displayText, currentSourceKey, content.loadedFrom);
  }

  /** Replace the document with `text` and fold its embedded documents as the fold policy says. */
  _renderText(text, sourceKey, loadedFrom) {
    const toFold = this._foldPolicy.plan({
      sourceKey, text, loadedFrom, stillFolded: () => this._embeddedDocumentsFolded(),
    });
    this._setEditorContent(text);
    if (toFold.length > 0 && this.editorView) {
      this.editorView.dispatch({ effects: toFold.map((r) => foldEffect.of({ from: r.from, to: r.to })) });
    }
  }

  /** The ids of the embedded documents folded in the CURRENT document (before it is replaced). */
  _embeddedDocumentsFolded() {
    const kept = new Set();
    const state = this.editorView?.state;
    const folded = state ? foldedRanges(state) : null;
    if (!folded || folded.size === 0) return kept;
    const spans = new Set();
    folded.between(0, state.doc.length, (from, to) => { spans.add(`${from}:${to}`); });
    for (const r of findEmbeddedDocumentRanges(state.doc.toString())) {
      if (spans.has(`${r.from}:${r.to}`)) kept.add(embeddedDocumentId(r));
    }
    return kept;
  }

  _setEditorContent(text) {
    if (!this.editorView) return;

    this.isUpdatingFromService = true;
    try {
      this.editorView.dispatch({
        changes: {
          from: 0,
          to: this.editorView.state.doc.length,
          insert: text,
        },
      });
    } finally {
      this.isUpdatingFromService = false;
    }
  }

  async _handleApplyClick() {
    if (!this.editorView || !this.applyButton) return;

    const currentSourceKey = editorDataService.getCurrentSourceKey();
    if (!APPLY_SUPPORTED_MODES.includes(currentSourceKey)) {
      log('warn', `[CodeMirror6UI] Apply clicked but mode '${currentSourceKey}' not supported`);
      return;
    }
    this._renderGate.flush(); // never apply a document older than the service's content

    try {
      const jsonText = this.editorView.state.doc.toString();

      // Route to appropriate handler based on mode
      switch (currentSourceKey) {
        case 'rules':
          await this._applyRules(jsonText);
          break;
        case 'localStorageMode':
          await this._applyLocalStorageMode(jsonText);
          break;
        case 'dataForExport':
          await this._applyDataForExport(jsonText);
          break;
        case 'metaGameJsFile':
          await this._applyMetaGameJsFile(jsonText);
          break;
        case 'latestSnapshot':
          await this._applyLatestSnapshot(jsonText);
          break;
        default:
          throw new Error(`Unknown mode: ${currentSourceKey}`);
      }

      // Visual feedback - success
      this._showApplyFeedback(true);
      log('info', `[CodeMirror6UI] ${currentSourceKey} applied successfully`);
    } catch (error) {
      if (error && error._handled) return; // feedback already shown
      log('error', `[CodeMirror6UI] Error applying ${currentSourceKey}:`, error);
      this._showApplyFeedback(false);
      alert(`Error applying: ${error.message}`);
    }
  }

  _showApplyFeedback(success, message) {
    if (!this.applyButton) return;

    const originalText = this.applyButton.textContent;
    const originalBg = this.applyButton.style.backgroundColor;

    if (success) {
      this.applyButton.textContent = message || 'Applied!';
      this.applyButton.style.backgroundColor = '#4CAF50';
    } else {
      this.applyButton.textContent = message || 'Error!';
      this.applyButton.style.backgroundColor = '#f44336';
    }

    setTimeout(() => {
      if (this.applyButton) {
        this.applyButton.textContent = originalText;
        this.applyButton.style.backgroundColor = originalBg;
      }
    }, success ? 1000 : 2000);
  }

  async _applyRules(jsonText) {
    const rulesData = JSON.parse(jsonText);
    const answer = confirmRulesLoad(rulesData, '1');
    if (answer !== true && !(await answer)) throw { _handled: true }; // cancelled: nothing applied, no feedback
    log('info', '[CodeMirror6UI] Applying edited rules...');

    // Publish the files:jsonLoaded event to trigger rules loading
    this.eventBus.publish('files:jsonLoaded', {
      jsonData: rulesData,
      selectedPlayerId: '1',
      sourceName: 'editorApply'
    });
  }

  async _applyLocalStorageMode(jsonText) {
    // Remove any comment lines at the beginning (// Data Sources: comments)
    const cleanedJsonText = jsonText.replace(/^\/\/.*\n/gm, '').trim();
    const modeData = JSON.parse(cleanedJsonText);

    log('info', '[CodeMirror6UI] Applying localStorage mode data...');

    // Get the mode name from the data or use default
    const modeName = modeData.modeName || 'default';

    // Update timestamp
    modeData.savedTimestamp = new Date().toISOString();

    // Save to localStorage
    localStorage.setItem(
      `${G_LOCAL_STORAGE_MODE_PREFIX}${modeName}`,
      JSON.stringify(modeData)
    );

    // Set as last active mode
    localStorage.setItem('archipelagoToolSuite_lastActiveMode', modeName);

    log('info', `[CodeMirror6UI] Saved mode '${modeName}' to localStorage, reloading...`);

    // Reload the page to apply changes
    window.location.reload();
  }

  async _applyDataForExport(jsonText) {
    const loadedData = JSON.parse(jsonText);
    log('info', '[CodeMirror6UI] Applying data for export...');
    const result = await applyLoadedData(loadedData, 'editorCodeMirror6');
    if (result.cancelled) throw { _handled: true }; // nothing applied, no feedback
    if (result.requiresReload) {
      this._showApplyFeedback(true, 'Applied! (reload needed)');
      throw { _handled: true }; // skip default feedback
    }
  }

  async _applyMetaGameJsFile(jsText) {
    log('info', '[CodeMirror6UI] Applying metaGame JS file...');

    // Try to extract and apply the metaGameConfiguration object from the JS
    // Look for: export const metaGameConfiguration = { ... }
    const configMatch = jsText.match(/export\s+const\s+metaGameConfiguration\s*=\s*(\{[\s\S]*?\});?\s*(?:export|$)/);

    if (configMatch) {
      try {
        // Try to evaluate the configuration object
        // This is a simplified approach - we evaluate just the object literal
        const configStr = configMatch[1];
        // Use Function constructor to safely evaluate the object
        const evalConfig = new Function(`return ${configStr}`)();

        // Publish event for metaGame to update its configuration
        this.eventBus.publish('editor:metaGameConfigApply', {
          configuration: evalConfig,
          sourceName: 'editorApply'
        });

        log('info', '[CodeMirror6UI] MetaGame configuration extracted and applied');
      } catch (evalError) {
        log('warn', '[CodeMirror6UI] Could not evaluate metaGameConfiguration, trying JSON parse...', evalError);
        // If direct evaluation fails, try to parse as JSON-like structure
        throw new Error('Cannot evaluate JavaScript configuration. Edit the JSON configuration in the MetaGame Panel instead.');
      }
    } else {
      throw new Error('Could not find metaGameConfiguration export in the JS file. Use the MetaGame Panel to edit JSON configuration.');
    }
  }

  async _applyLatestSnapshot(jsonText) {
    const snapshotData = JSON.parse(jsonText);
    log('info', '[CodeMirror6UI] Applying edited snapshot...');

    // Publish event for state manager to apply the snapshot
    this.eventBus.publish('editor:snapshotApply', {
      snapshot: snapshotData,
      sourceName: 'editorApply'
    });
  }

  _updateApplyButtonVisibility() {
    if (!this.applyButton) return;

    const currentSourceKey = editorDataService.getCurrentSourceKey();
    const showApply = APPLY_SUPPORTED_MODES.includes(currentSourceKey);
    this.applyButton.style.display = showApply ? 'inline-block' : 'none';

    // Update tooltip based on mode
    if (showApply) {
      const tooltips = {
        rules: 'Apply edited rules (Ctrl+Enter)',
        localStorageMode: 'Save to localStorage and reload (Ctrl+Enter)',
        dataForExport: 'Apply edited data to application (Ctrl+Enter)',
        metaGameJsFile: 'Apply JSON configuration from JS file (Ctrl+Enter)',
        latestSnapshot: 'Apply edited snapshot to state manager (Ctrl+Enter)',
      };
      this.applyButton.title = tooltips[currentSourceKey] || 'Apply (Ctrl+Enter)';
    }
  }

  onPanelResize(width, height) {
    log('info', `CodeMirror6UI resized to ${width}x${height}`);
    // CodeMirror 6 handles resize automatically with proper CSS
  }

  onPanelDestroy() {
    log('info', 'CodeMirror6UI destroyed');

    if (this.editorView) {
      this.editorView.destroy();
      this.editorView = null;
    }

    if (this.unsubscribeContentChanged) {
      this.unsubscribeContentChanged();
      this.unsubscribeContentChanged = null;
    }

    // Clear controls
    this.editorDropdown = null;
    this.autoUpdateCheckbox = null;
    this.updateNowButton = null;
    this.applyButton = null;
    this.foldAllButton = null;
    this.unfoldAllButton = null;
    this.editorContainer = null;

    this.isInitialized = false;
  }

  dispose() {
    log('info', 'Disposing CodeMirror6UI...');
    this.onPanelDestroy();
  }

  // --- Legacy methods for backward compatibility ---

  getContent() {
    this._renderGate.flush(); // a stale document must not be written back over newer content
    if (this.editorView) {
      const text = this.editorView.state.doc.toString();
      editorDataService.updateCurrentContent(text);
    }
    return editorDataService.getContent();
  }

  setContent(newContent) {
    log('warn', '[CodeMirror6UI] setContent is deprecated. Use editorDataService directly.');
    let textToSet = '';
    if (newContent && typeof newContent.text === 'string') {
      textToSet = newContent.text;
    } else if (newContent && typeof newContent.json !== 'undefined') {
      try {
        textToSet = JSON.stringify(newContent.json, null, 2);
      } catch (error) {
        textToSet = '[Error displaying JSON]';
      }
    } else if (newContent) {
      textToSet = String(newContent);
    }

    const currentSourceKey = editorDataService.getCurrentSourceKey();
    editorDataService.setContent(currentSourceKey, textToSet);
  }
}

export default CodeMirror6UI;

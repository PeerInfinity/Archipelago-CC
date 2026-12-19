/**
 * APCalc Generator — UI panel
 *
 * Parameter inputs, save/load to localStorage, generate button,
 * detailed step-by-step log output, download/load results.
 */

import { setPanelInstance, getModuleApis } from './index.js';
import { generate, exportRulesJson } from './apcalcGeneratorEngine.js';
import settingsManager from '../../app/core/settingsManager.js';
import {
    DEFAULT_RULES_JSON_INDENT, RULES_JSON_INDENT_KEY,
} from '../presets/documentBundle.js';
import { stringifyRulesJson } from '../shared/rulesJsonBuilder.js';
import { confirmRulesLoad } from '../commonUI/otherWorldWarning.js';
import { buildApworld, downloadBytes } from '../apworldBuild/apworldBuild.js';

const LS_KEY = 'apcalcGenerator_params';

const DEFAULT_PARAMS = {
    seed: 42,
    numSpheres: 8,
    opsPerSphere: 1,
    numsPerSphere: 2,
    trashPerSphere: 1,
    maxBranches: 5,
    reuseAttempts: 0,  // 0 = auto
};

export class APCalcGeneratorUI {
    static moduleApis = null;
    static setModuleApis(apis) { APCalcGeneratorUI.moduleApis = apis; }

    constructor(container, componentState) {
        this.container = container;
        this.params = { ...DEFAULT_PARAMS };
        this.logLines = [];
        this.generatedRulesJson = null;
        /**
         * ⛓ EDITOR v3 E1c — this panel used to write its rules.json with a bare
         * `JSON.stringify(…, null, 2)`, which is a SECOND rules.json writer: it
         * has no tile-array splice and no `indent` knob, so a procgen document
         * downloaded from here would not be the bytes every other path writes.
         * It goes through `stringifyRulesJson` now, and the indent is the
         * `rulesJson.indent` SETTING (the schema is its default source).
         *
         * ⚠ It is CACHED rather than awaited in `_renderResults`, because that
         * function is synchronous and is called on every render. It is refreshed
         * where the document is produced.
         */
        this.rulesJsonIndent = DEFAULT_RULES_JSON_INDENT;
        this.isGenerating = false;
        /** The `.apworld` build in flight (a promise), or null. */
        this._apworldBuilding = null;
        this.rootElement = document.createElement('div');
        this.rootElement.className = 'apcalc-gen-panel';
        setPanelInstance(this);
        this._loadFromLocalStorage();
        this.render();
    }

    get apis() { return APCalcGeneratorUI.moduleApis || getModuleApis(); }

    getRootElement() { return this.rootElement; }
    destroy() { setPanelInstance(null); }
    onPanelShow() { this.render(); }
    onPanelResize() {}

    render() {
        this.rootElement.innerHTML = '';
        this.rootElement.appendChild(this._renderParams());
        this.rootElement.appendChild(this._renderActions());
        this.rootElement.appendChild(this._renderResults());
        this.rootElement.appendChild(this._renderLog());
    }

    // --- Parameter UI ---

    _renderParams() {
        const section = document.createElement('div');
        section.className = 'apcalc-gen-params';

        section.innerHTML = '<div class="apcalc-gen-section-title">Parameters</div>';

        const grid = document.createElement('div');
        grid.className = 'apcalc-gen-grid';

        const fields = [
            { key: 'seed', label: 'Seed', type: 'number' },
            { key: 'numSpheres', label: 'Spheres', type: 'number', min: 2, max: 20 },
            { key: 'opsPerSphere', label: 'Ops / sphere', type: 'number', min: 1, max: 5 },
            { key: 'numsPerSphere', label: 'Digits / sphere', type: 'number', min: 1, max: 5 },
            { key: 'trashPerSphere', label: 'Min trash / sphere', type: 'number', min: 0, max: 10 },
            { key: 'maxBranches', label: 'Max branches', type: 'number', min: 1, max: 10 },
            { key: 'reuseAttempts', label: 'Reuse edges/sphere', type: 'number', min: 0, max: 50, placeholder: '0=auto' },
        ];

        for (const f of fields) {
            const row = document.createElement('div');
            row.className = 'apcalc-gen-field';

            const label = document.createElement('label');
            label.textContent = f.label;
            label.htmlFor = `apcalc-gen-${f.key}`;

            const input = document.createElement('input');
            input.type = f.type;
            input.id = `apcalc-gen-${f.key}`;
            input.value = this.params[f.key];
            if (f.min !== undefined) input.min = f.min;
            if (f.max !== undefined) input.max = f.max;
            if (f.placeholder) input.placeholder = f.placeholder;
            input.addEventListener('change', () => {
                if (f.type === 'number') {
                    this.params[f.key] = parseInt(input.value, 10) || 0;
                } else {
                    this.params[f.key] = input.value;
                }
            });

            row.appendChild(label);
            row.appendChild(input);
            grid.appendChild(row);
        }

        section.appendChild(grid);

        // Save/Load buttons
        const btnRow = document.createElement('div');
        btnRow.className = 'apcalc-gen-btn-row';

        const saveBtn = document.createElement('button');
        saveBtn.className = 'apcalc-gen-btn';
        saveBtn.textContent = 'Save Params';
        saveBtn.addEventListener('click', () => this._saveToLocalStorage());

        const loadBtn = document.createElement('button');
        loadBtn.className = 'apcalc-gen-btn';
        loadBtn.textContent = 'Load Params';
        loadBtn.addEventListener('click', () => {
            this._loadFromLocalStorage();
            this.render();
        });

        const resetBtn = document.createElement('button');
        resetBtn.className = 'apcalc-gen-btn';
        resetBtn.textContent = 'Reset Defaults';
        resetBtn.addEventListener('click', () => {
            this.params = { ...DEFAULT_PARAMS };
            this.render();
        });

        btnRow.appendChild(saveBtn);
        btnRow.appendChild(loadBtn);
        btnRow.appendChild(resetBtn);
        section.appendChild(btnRow);

        return section;
    }

    // --- Actions ---

    _renderActions() {
        const section = document.createElement('div');
        section.className = 'apcalc-gen-actions';

        const genBtn = document.createElement('button');
        genBtn.className = 'apcalc-gen-btn apcalc-gen-btn-primary';
        genBtn.textContent = this.isGenerating ? 'Generating...' : 'Generate';
        genBtn.disabled = this.isGenerating;
        genBtn.addEventListener('click', () => this._runGeneration());

        section.appendChild(genBtn);

        if (this.isGenerating) {
            const spinner = document.createElement('span');
            spinner.className = 'apcalc-gen-spinner';
            spinner.textContent = ' ...';
            section.appendChild(spinner);
        }

        return section;
    }

    // --- Results ---

    _renderResults() {
        const section = document.createElement('div');
        section.className = 'apcalc-gen-results';

        if (!this.generatedRulesJson) return section;

        section.innerHTML = '<div class="apcalc-gen-section-title">Results</div>';

        const btnRow = document.createElement('div');
        btnRow.className = 'apcalc-gen-btn-row';

        // Download link
        const blob = new Blob(
            [stringifyRulesJson(this.generatedRulesJson, { indent: this.rulesJsonIndent })],
            { type: 'application/json' },
        );
        const url = URL.createObjectURL(blob);
        const downloadLink = document.createElement('a');
        downloadLink.className = 'apcalc-gen-btn';
        downloadLink.href = url;
        downloadLink.download = `apcalc_rules_seed${this.params.seed}.json`;
        downloadLink.textContent = 'Download rules.json';

        // Load into frontend button
        const loadBtn = document.createElement('button');
        loadBtn.className = 'apcalc-gen-btn apcalc-gen-btn-primary';
        loadBtn.textContent = 'Load in Frontend';
        loadBtn.addEventListener('click', () => this._loadIntoFrontend());

        // The same in-browser build as the APWorld Editor's (catalogue F1).
        const apworldBtn = document.createElement('button');
        apworldBtn.className = 'apcalc-gen-btn apcalc-gen-apworld';
        apworldBtn.textContent = this._apworldBuilding ? 'Building .apworld…' : '⭳ .apworld';
        apworldBtn.disabled = !!this._apworldBuilding;
        apworldBtn.title = 'Generate an Archipelago world from this map and save it as an .apworld '
            + '(runs world_generator in the browser; the first build loads Python, ~10 MB)';
        apworldBtn.addEventListener('click', () => this._handleApworldDownload());

        btnRow.appendChild(downloadLink);
        btnRow.appendChild(apworldBtn);
        btnRow.appendChild(loadBtn);
        section.appendChild(btnRow);

        // Summary
        const slotData = this.generatedRulesJson.world?.['1']?.slot_data;
        const nodeCount = slotData?.nodes ? Object.keys(slotData.nodes).length : 0;
        const edgeCount = slotData?.edges ? slotData.edges.length : 0;
        const summary = document.createElement('div');
        summary.className = 'apcalc-gen-summary';
        summary.textContent = `${nodeCount} nodes, ${edgeCount} edges, seed ${this.params.seed}`;
        section.appendChild(summary);

        return section;
    }

    // --- Log ---

    _renderLog() {
        const section = document.createElement('div');
        section.className = 'apcalc-gen-log-section';

        const header = document.createElement('div');
        header.className = 'apcalc-gen-section-title';
        header.textContent = `Log (${this.logLines.length} lines)`;
        if (this.logLines.length > 0) {
            const clearBtn = document.createElement('button');
            clearBtn.className = 'apcalc-gen-btn-small';
            clearBtn.textContent = 'Clear';
            clearBtn.addEventListener('click', () => {
                this.logLines = [];
                this.render();
            });
            header.appendChild(clearBtn);
        }
        section.appendChild(header);

        const logArea = document.createElement('div');
        logArea.className = 'apcalc-gen-log';
        for (const line of this.logLines) {
            const div = document.createElement('div');
            div.className = 'apcalc-gen-log-line';
            if (line.startsWith('===')) {
                div.classList.add('apcalc-gen-log-header');
            } else if (line.includes('WARNING')) {
                div.classList.add('apcalc-gen-log-warn');
            } else if (line.includes('Division planning')) {
                div.classList.add('apcalc-gen-log-info');
            }
            div.textContent = line;
            logArea.appendChild(div);
        }
        section.appendChild(logArea);

        // Auto-scroll to bottom
        requestAnimationFrame(() => {
            logArea.scrollTop = logArea.scrollHeight;
        });

        return section;
    }

    // --- Generation ---

    async _runGeneration() {
        if (this.isGenerating) return;
        this.isGenerating = true;
        this.logLines = [];
        this.generatedRulesJson = null;
        this.render();

        const config = {
            seed: this.params.seed,
            numSpheres: this.params.numSpheres,
            opsPerSphere: this.params.opsPerSphere,
            numsPerSphere: this.params.numsPerSphere,
            trashPerSphere: this.params.trashPerSphere,
            maxBranches: this.params.maxBranches,
            reuseAttempts: this.params.reuseAttempts || 0,
        };

        const log = (msg) => {
            this.logLines.push(msg);
            // Re-render log periodically (every sphere boundary)
            if (msg.startsWith('===') || msg.includes('complete:')) {
                this.render();
            }
        };

        try {
            const gameData = await generate(config, log);
            this.generatedRulesJson = exportRulesJson(gameData);
            this.rulesJsonIndent = await settingsManager.getSetting(
                RULES_JSON_INDENT_KEY, DEFAULT_RULES_JSON_INDENT);
            log('Export complete.');
        } catch (e) {
            log(`ERROR: ${e.message}`);
        }

        this.isGenerating = false;
        this.render();
    }

    // --- .apworld ---

    /**
     * Build the generated map into an `.apworld` and save it. Returns the
     * build result (or null), so a row can await the promise the click starts.
     */
    async _handleApworldDownload() {
        if (!this.generatedRulesJson) return null;
        if (this._apworldBuilding) return this._apworldBuilding;
        const stageText = {
            'loading-python': 'loading Python (first build only)…',
            'loading-generator': 'loading world_generator…',
            'generating': 'generating…',
        };
        const say = (text) => {
            this.logLines.push(`.apworld: ${text}`);
            this.render();
        };
        const doc = this.generatedRulesJson;
        // Deferred a tick, so a synchronous throw cannot run the `finally`
        // before the promise is stored (which would leave it stored for good).
        this._apworldBuilding = Promise.resolve().then(async () => {
            try {
                const built = await buildApworld(doc, {
                    onProgress: stage => say(stageText[stage] ?? stage),
                });
                const written = downloadBytes(built.fileName, built.bytes);
                say(`downloaded ${written.fileName} (${written.bytes.toLocaleString()} bytes, `
                    + `game "${built.gameName}", ${built.ms} ms).`);
                return built;
            } catch (err) {
                say(`build failed: ${err.message}`);
                return null;
            } finally {
                this._apworldBuilding = null;
                this.render();
            }
        });
        say('starting…');
        return this._apworldBuilding;
    }

    // --- Load into frontend ---

    async _loadIntoFrontend() {
        if (!this.generatedRulesJson) return;

        const { eventBus } = this.apis;
        if (!eventBus) {
            this.logLines.push('ERROR: Module not yet initialized. Try again in a moment.');
            this.render();
            return;
        }

        const answer = confirmRulesLoad(this.generatedRulesJson, '1');
        if (answer !== true && !(await answer)) return;

        try {
            // Use the same event the Editor and JSON panels use
            eventBus.publish('files:jsonLoaded', {
                jsonData: this.generatedRulesJson,
                selectedPlayerId: '1',
                sourceName: 'apcalcGenerator',
            });
            this.logLines.push('Loaded rules into frontend via files:jsonLoaded.');
        } catch (e) {
            this.logLines.push(`ERROR loading rules: ${e.message}`);
        }
        this.render();
    }

    // --- localStorage ---

    _saveToLocalStorage() {
        try {
            localStorage.setItem(LS_KEY, JSON.stringify(this.params));
            this.logLines.push('Parameters saved to localStorage.');
            this.render();
        } catch (e) {
            this.logLines.push(`ERROR saving params: ${e.message}`);
            this.render();
        }
    }

    _loadFromLocalStorage() {
        try {
            const stored = localStorage.getItem(LS_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                this.params = { ...DEFAULT_PARAMS, ...parsed };
            }
        } catch (e) {
            // ignore
        }
    }
}

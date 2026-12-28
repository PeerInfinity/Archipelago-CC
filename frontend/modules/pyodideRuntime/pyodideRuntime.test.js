import { describe, it, expect, vi, afterEach } from 'vitest';

import {
  PACKAGE_ROOT,
  PYODIDE_SOURCES,
  PYODIDE_VERSION,
  loadPackage,
  pythonErrorSummary,
  sitePackageBaseUrl,
} from './pyodideRuntime.js';

describe('sitePackageBaseUrl', () => {
  it('finds a package beside frontend/ when the repo root is served', () => {
    expect(sitePackageBaseUrl('exporter', 'http://localhost:8000/frontend/index.html'))
      .toBe('http://localhost:8000/exporter/');
    expect(sitePackageBaseUrl('world_generator', 'http://localhost:8123/frontend/?bundled=true'))
      .toBe('http://localhost:8123/world_generator/');
  });

  it('finds the staged copy inside the site on Pages', () => {
    expect(sitePackageBaseUrl('exporter', 'https://peerinfinity.github.io/Archipelago-CC/'))
      .toBe('https://peerinfinity.github.io/Archipelago-CC/exporter/');
    expect(sitePackageBaseUrl('exporter', 'https://peerinfinity.github.io/Archipelago-CC/index.html?mode=x'))
      .toBe('https://peerinfinity.github.io/Archipelago-CC/exporter/');
  });
});

describe('pythonErrorSummary', () => {
  it('keeps the last line of a traceback', () => {
    const err = new Error('Traceback (most recent call last):\n  File "<exec>", line 1\nValueError: nope\n');
    expect(pythonErrorSummary(err)).toBe('ValueError: nope');
    expect(pythonErrorSummary('plain')).toBe('plain');
  });
});

describe('loadPackage', () => {
  afterEach(() => vi.unstubAllGlobals());

  function fakePy() {
    return {
      written: {},
      ran: [],
      FS: {
        mkdirTree() {},
        writeFile(p, data) { this.owner.written[p] = new TextDecoder().decode(data); },
      },
      runPython(code) { this.ran.push(code); },
    };
  }

  function stubFetch(filesByUrl) {
    const fetchMock = vi.fn(async (url) => {
      const body = filesByUrl[String(url)];
      if (body === undefined) return { ok: false, status: 404 };
      return {
        ok: true,
        json: async () => JSON.parse(body),
        arrayBuffer: async () => new TextEncoder().encode(body).buffer,
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it('writes every listed file under PACKAGE_ROOT/<package>/, once per base', async () => {
    const manifestUrl = 'http://h/frontend/modules/x/pkgFiles.json';
    const base = 'http://h/pkg/';
    const fetchMock = stubFetch({
      [manifestUrl]: JSON.stringify({ package: 'pkg', files: ['__init__.py', 'sub/mod.py'] }),
      'http://h/pkg/__init__.py': '',
      'http://h/pkg/sub/mod.py': 'X = 1\n',
    });
    const py = fakePy();
    py.FS.owner = py;
    const stages = [];

    await loadPackage(py, { manifestUrl, packageBaseUrl: base, stage: 'loading-pkg' }, s => stages.push(s));
    expect(py.written[`${PACKAGE_ROOT}/pkg/sub/mod.py`]).toBe('X = 1\n');
    expect(py.ran[0]).toContain(`m == "pkg" or m.startswith("pkg.")`);
    expect(stages).toEqual(['loading-pkg']);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // Same manifest, same base: no fetch at all, no stage.
    await loadPackage(py, { manifestUrl, packageBaseUrl: base }, s => stages.push(s));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(stages).toEqual(['loading-pkg']);
  });

  it('reloads from a different base and drops the stale modules', async () => {
    const manifestUrl = 'http://h/frontend/modules/y/pkgFiles.json';
    stubFetch({
      [manifestUrl]: JSON.stringify({ package: 'other', files: ['a.py'] }),
      'http://h/one/a.py': 'A = 1\n',
      'http://h/two/a.py': 'A = 2\n',
    });
    const py = fakePy();
    py.FS.owner = py;
    await loadPackage(py, { manifestUrl, packageBaseUrl: 'http://h/one/' });
    await loadPackage(py, { manifestUrl, packageBaseUrl: 'http://h/two/' });
    expect(py.written[`${PACKAGE_ROOT}/other/a.py`]).toBe('A = 2\n');
    expect(py.ran).toHaveLength(2);
  });

  it('names the URL that failed', async () => {
    const manifestUrl = 'http://h/frontend/modules/z/pkgFiles.json';
    stubFetch({ [manifestUrl]: JSON.stringify({ package: 'z', files: ['missing.py'] }) });
    const py = fakePy();
    py.FS.owner = py;
    await expect(loadPackage(py, { manifestUrl, packageBaseUrl: 'http://h/z/' }))
      .rejects.toThrow('http://h/z/missing.py: HTTP 404');
  });
});

describe('getPyodide', () => {
  const [FIRST, SECOND] = PYODIDE_SOURCES;
  afterEach(() => vi.unstubAllGlobals());

  /** A fresh module (no boot remembered) and an import that fails as told. */
  async function setup({ importFails = [], bootFails = [], fetchFails = {} } = {}) {
    vi.resetModules();
    const fetched = [];
    vi.stubGlobal('fetch', async (url) => {
      fetched.push(url);
      const how = fetchFails[url];
      if (how === 'network') throw new TypeError(`fetch ${url}`);
      return {
        ok: how !== 'http',
        status: how === 'http' ? 503 : 200,
        arrayBuffer: async () => {
          if (how === 'cut off') throw new TypeError(`body ${url}`);
          return new ArrayBuffer(0);
        },
      };
    });
    const { getPyodide } = await import('./pyodideRuntime.js');
    const imported = [];
    const booted = [];
    const importModule = async (url) => {
      imported.push(url);
      const source = PYODIDE_SOURCES.find(s => url === `${s}pyodide.mjs`);
      if (importFails.includes(source)) throw new Error(`import ${source}`);
      return {
        loadPyodide: async ({ indexURL }) => {
          booted.push(indexURL);
          if (bootFails.includes(source)) throw new Error(`boot ${source}`);
          return { from: source };
        },
      };
    };
    return { boot: (onStage) => getPyodide(onStage, importModule), imported, booted, fetched, importFails };
  }

  it('has two different sources, both at the pinned version', () => {
    expect(new Set(PYODIDE_SOURCES.map(s => new URL(s).host)).size).toBe(2);
    for (const source of PYODIDE_SOURCES) {
      expect(source).toMatch(/\/$/);
      expect(source.match(/\d+\.\d+\.\d+/g)).toEqual([PYODIDE_VERSION]);
    }
  });

  it('never asks the second source when the first works, and boots once', async () => {
    const t = await setup();
    const stages = [];
    const py = await t.boot(s => stages.push(s));
    expect(py).toEqual({ from: FIRST });
    expect(await t.boot(s => stages.push(s))).toBe(py);
    expect(t.imported).toEqual([`${FIRST}pyodide.mjs`]);
    expect(t.booted).toEqual([FIRST]);
    expect(t.fetched.filter(url => !url.startsWith(FIRST))).toEqual([]);
    expect(stages).toEqual(['loading-python']);
  });

  it('boots from the second source, with its indexURL, when the first import fails', async () => {
    const t = await setup({ importFails: [FIRST] });
    expect(await t.boot()).toEqual({ from: SECOND });
    expect(t.booted).toEqual([SECOND]);
  });

  it('boots from the second source when the first one fails after its import', async () => {
    const t = await setup({ bootFails: [FIRST] });
    expect(await t.boot()).toEqual({ from: SECOND });
    expect(t.booted).toEqual([FIRST, SECOND]);
  });

  // loadPyodide only logs these two failures (and hangs without the wasm), so
  // it must not be started on a source that lacks one of them.
  for (const file of ['pyodide.asm.wasm', 'python_stdlib.zip']) {
    for (const how of ['network', 'http', 'cut off']) {
      it(`boots from the second source, never the first, when ${file} fails there (${how})`, async () => {
        const t = await setup({ fetchFails: { [FIRST + file]: how } });
        expect(await t.boot()).toEqual({ from: SECOND });
        expect(t.booted).toEqual([SECOND]);
        expect(t.fetched).toContain(SECOND + file);
      });
    }
  }

  it('throws the first error when both fail, and the next call starts from the front', async () => {
    const t = await setup({ importFails: [FIRST, SECOND] });
    await expect(t.boot()).rejects.toThrow(`import ${FIRST}`);
    expect(t.imported).toEqual([`${FIRST}pyodide.mjs`, `${SECOND}pyodide.mjs`]);
    t.importFails.length = 0;
    expect(await t.boot()).toEqual({ from: FIRST });
    expect(t.imported).toHaveLength(3);
  });
});

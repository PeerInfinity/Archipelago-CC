/**
 * Test helper (vitest only): build a ZIP in memory — stored or deflated entries, a real CRC — so the
 * reader is tested against bytes it did not write itself. Not imported by any production module.
 */
const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
        let c = n;
        for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
    }
    return t;
})();
function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}
async function deflateRaw(bytes) {
    const out = await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
    return new Uint8Array(out);
}

/** files: { 'path': string | Uint8Array } (a path ending in '/' is a directory). → Blob */
export async function makeZip(files, { deflate = true } = {}) {
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;
    for (const [name, content] of Object.entries(files)) {
        const nameBytes = enc.encode(name);
        const raw = typeof content === 'string' ? enc.encode(content) : (content ?? new Uint8Array(0));
        const dir = name.endsWith('/');
        const method = deflate && !dir ? 8 : 0;
        const data = method === 8 ? await deflateRaw(raw) : raw;
        const crc = crc32(raw);
        const lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(8, method, true);
        lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, raw.length, true);
        lh.setUint16(26, nameBytes.length, true);
        locals.push(new Uint8Array(lh.buffer), nameBytes, data);
        const ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(10, method, true);
        ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, raw.length, true);
        ch.setUint16(28, nameBytes.length, true); ch.setUint32(42, offset, true);
        centrals.push(new Uint8Array(ch.buffer), nameBytes);
        offset += 30 + nameBytes.length + data.length;
    }
    const cdSize = centrals.reduce((n, b) => n + b.length, 0);
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    const count = Object.keys(files).length;
    eocd.setUint16(8, count, true); eocd.setUint16(10, count, true);
    eocd.setUint32(12, cdSize, true); eocd.setUint32(16, offset, true);
    return new Blob([...locals, ...centrals, new Uint8Array(eocd.buffer)]);
}

/** The smallest file set that passes findSiteRoot (no game code: placeholders). */
export function minimalBuild(prefix = '', build = 'test-build') {
    return {
        [`${prefix}index.html`]: '<!doctype html><script type="module" src="main.js"></script>',
        [`${prefix}main.js`]: "import { dotnet } from './_framework/dotnet.js';",
        [`${prefix}build-info.json`]: JSON.stringify({ build }),
        [`${prefix}content-manifest.json`]: '["Content/a.txt"]',
        [`${prefix}_framework/dotnet.js`]: '// placeholder',
        [`${prefix}Content/a.txt`]: 'a',
    };
}

/** An in-memory CacheStorage (has/open/delete; put/match/keys) with an optional byte quota. */
export function fakeCaches({ quota = Infinity } = {}) {
    const stores = new Map();
    let used = 0;
    const api = {
        stores,
        async has(name) { return stores.has(name); },
        async delete(name) {
            const s = stores.get(name);
            if (s) for (const v of s.values()) used -= v.bytes.length;
            return stores.delete(name);
        },
        async open(name) {
            if (!stores.has(name)) stores.set(name, new Map());
            const s = stores.get(name);
            return {
                async put(key, res) {
                    const bytes = new Uint8Array(await res.arrayBuffer());
                    if (used + bytes.length > quota) {
                        const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
                    }
                    used += bytes.length;
                    s.set(String(key), { bytes, type: res.headers.get('Content-Type') });
                },
                async match(key) {
                    const v = s.get(String(key));
                    return v ? new Response(v.bytes, { headers: { 'Content-Type': v.type ?? '' } }) : undefined;
                },
            };
        },
    };
    return api;
}

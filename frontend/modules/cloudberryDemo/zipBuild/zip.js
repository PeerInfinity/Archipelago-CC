// Copied from PeerInfinity/cloudberry-kingdom-fna-revival, branch `browser`, commit 9bbf8ba (loader/zip.js,
// authored in that fork, 7ce5ea6; no upstream FNA/Pwnee code). Unchanged below this header except this note.
// ⚖ the maintainer 2026-12-01 (Q1 "A: inside AP-CC"): the Cloudberry panel reads a dropped build ZIP itself.
// zip.js: a minimal ZIP reader for the loader (stored and deflated entries; no ZIP64, no encryption).
// readZip(blob) -> [{ name, size, data(): Promise<Uint8Array> }], directories left out.
export async function readZip(blob) {
  const tailLen = Math.min(blob.size, 65536 + 22);
  const tail = new DataView(await blob.slice(blob.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a ZIP file (no end-of-central-directory record)');
  const count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOffset = tail.getUint32(eocd + 16, true);
  if (cdOffset === 0xffffffff || count === 0xffff) throw new Error('ZIP64 archives are not supported');
  const cd = new DataView(await blob.slice(cdOffset, cdOffset + cdSize).arrayBuffer());
  const utf8 = new TextDecoder();
  const entries = [];
  for (let p = 0, n = 0; n < count; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) throw new Error('corrupt ZIP central directory');
    const method = cd.getUint16(p + 10, true), csize = cd.getUint32(p + 20, true), size = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true), extraLen = cd.getUint16(p + 30, true), commentLen = cd.getUint16(p + 32, true);
    const local = cd.getUint32(p + 42, true);
    const name = utf8.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name.endsWith('/')) continue;
    if (method !== 0 && method !== 8) throw new Error(`${name}: compression method ${method} is not supported`);
    entries.push({
      name, size,
      async data() {
        const lh = new DataView(await blob.slice(local, local + 30).arrayBuffer());
        if (lh.getUint32(0, true) !== 0x04034b50) throw new Error(`${name}: corrupt local header`);
        const start = local + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const raw = blob.slice(start, start + csize);
        if (method === 0) return new Uint8Array(await raw.arrayBuffer());
        const out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
        if (out.byteLength !== size) throw new Error(`${name}: inflated to ${out.byteLength} bytes, expected ${size}`);
        return new Uint8Array(out);
      },
    });
  }
  return entries;
}

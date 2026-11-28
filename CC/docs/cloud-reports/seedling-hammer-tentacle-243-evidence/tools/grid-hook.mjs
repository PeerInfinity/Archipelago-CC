// MEASUREMENT-ONLY: tb-hook + replace TENTACLE_BEAST_POLICY_VARIANTS with process.env.TB_GRID (JSON array) when set.
import { load as tbLoad } from './tb-hook.mjs';
export async function load(url, context, nextLoad) {
  if (url.endsWith('/seedlingDemo/tentacleBeastPolicy.js') && process.env.TB_GRID) {
    const r = await nextLoad(url, context);
    const src = String(r.source);
    const re = /export const TENTACLE_BEAST_POLICY_VARIANTS = Object\.freeze\(\[[\s\S]*?\]\);/;
    if (!re.test(src)) throw new Error('grid needle');
    return { ...r, source: src.replace(re, `export const TENTACLE_BEAST_POLICY_VARIANTS = Object.freeze(${process.env.TB_GRID}.map((v) => Object.freeze(v)));`), shortCircuit: true };
  }
  return tbLoad(url, context, nextLoad);
}

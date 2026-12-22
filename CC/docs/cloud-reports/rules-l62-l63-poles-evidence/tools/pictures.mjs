#!/usr/bin/env node
// before / after / back pictures of the real game, cropped to its screen, side by side: node pictures.mjs <shots dir> <out dir>
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
const [src, out] = process.argv.slice(2);
const b = await chromium.launch();
for (const [name, title] of [['L62-spear-door', 'L62-pole'], ['L63a-spear-door', 'L63-pole-4-5']]) {
    const page = await b.newPage({ viewport: { width: 1000, height: 360 } });
    const cell = ([m, label]) => `<figure><div style="background:url(data:image/png;base64,${readFileSync(`${src}/${name}-${m}.png`).toString('base64')}) -210px -110px;width:480px;height:480px;zoom:.66"></div><figcaption>${label}</figcaption></figure>`;
    await page.setContent(`<style>body{margin:6px;display:flex;gap:8px;background:#fff;font:15px sans-serif}figure{margin:0}</style>${[['before', 'Before the strike'], ['after', 'After the strike'], ['back', 'After leaving and coming back']].map(cell).join('')}`);
    await page.screenshot({ path: `${out}/${title}-before-after-back.png` });
}
await b.close();

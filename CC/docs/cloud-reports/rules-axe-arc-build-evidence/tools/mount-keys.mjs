import { createHash } from 'node:crypto'; import { readFileSync } from 'node:fs';
const R = new URL('../../../../../', import.meta.url).pathname;
const { jsSaveKey } = await import(R + 'frontend/modules/flashPanel/seedlingJsSave.js');
const { seedlingMountKey } = await import(R + 'frontend/modules/flashPanel/seedlingMountKey.js');
for (const f of ['frontend/presets/seedling_er/AP_1/AP_1_rules.json', 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json', 'frontend/presets/seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744_rules.json']) {
  const key = seedlingMountKey({ rules: JSON.parse(readFileSync(R + f, 'utf8')), playerId: '1' });
  console.log(f, createHash('sha256').update(key).digest('hex').slice(0, 16), jsSaveKey(key));
}

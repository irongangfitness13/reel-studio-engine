// Writes fixtures/lower-upper-feet.json (see feet-capture.mjs). Run from the repo root:
//   node --import ./tests/anatomy/register.mjs tests/anatomy/make-feet-fixture.mjs
import { writeFileSync } from 'node:fs';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);
const { capture } = await import('./feet-capture.mjs');
writeFileSync(new URL('./fixtures/lower-upper-feet.json', import.meta.url), JSON.stringify(await capture()));

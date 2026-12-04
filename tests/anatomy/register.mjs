// Node resolve hook: maps the bare specifier `three` to a dev-cache copy so model code written for the
// browser import map runs under `node --import ./tests/anatomy/register.mjs`.
import { register } from 'node:module';
register('./three-resolver.mjs', import.meta.url);

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Bookings } from './bookings.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** The cafe's details and its reservations, as used by the server and by `npm run bookings`. */
export function setup() {
  const site = JSON.parse(readFileSync(join(ROOT, 'content/site.json'), 'utf8'));
  const file = join(process.env.DATA_DIR || join(ROOT, 'data'), 'bookings.db');
  return { site, bookings: new Bookings({ file, rules: site.reservations }) };
}

// Prints upcoming reservations: npm run bookings
import { SEATS } from '../src/seats.js';
import { setup } from '../src/setup.js';

const { site, bookings } = setup();
const rows = bookings.upcoming();
const slots = Object.fromEntries(site.reservations.slots.map((s) => [s.id, s.label]));

if (rows.length === 0) console.log('No upcoming reservations.');
let heading = '';
for (const { date, slot, seat, name } of rows) {
  const next = `${date}, ${slots[slot] ?? slot}`;
  if (next !== heading) console.log(`\n${(heading = next)}`);
  console.log(`  ${(SEATS.find((s) => s.id === seat)?.name ?? `Seat ${seat}`).padEnd(22)}${name}`);
}
bookings.close();

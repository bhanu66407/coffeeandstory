import { missingDetails } from './render.js';
import { createServer } from './server.js';
import { setup } from './setup.js';

const { site, bookings } = setup();
const missing = missingDetails(site);
if (missing.length) console.log(`Still empty in content/site.json: ${missing.join(', ')}`);

const server = createServer({ site, bookings });
const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`Coffeeandstory is open at http://localhost:${port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.close(() => {
      bookings.close();
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}

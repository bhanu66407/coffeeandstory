import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BookingError } from './bookings.js';
import { escapeHtml, render } from './render.js';
import { SEATS } from './seats.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const VIEWS = join(ROOT, 'views');
const PUBLIC = join(ROOT, 'public');
const MAX_BODY = 4096;

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const SECURITY = {
  // style attributes are used to place the seats on the floor plan
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
};

const seatButtons = SEATS.map((s) =>
  `<button type="button" class="seat${s.armchair ? ' seat--armchair' : ''}" data-seat="${s.id}" data-name="${s.name}" data-note="${s.note}" aria-label="${s.name}" aria-pressed="false" disabled style="left: ${s.left}%; top: ${s.top}%">${s.id}</button>`,
).join('\n');

function buildPages(site) {
  const { photo, name } = site.owner;
  const html = {
    seatButtons,
    ownerPhoto: photo
      ? `<img class="owner-photo" src="${escapeHtml(photo)}" alt="${escapeHtml(name || 'The owner')}">`
      : '<div class="owner-photo owner-photo--empty">Owner photo</div>',
  };
  const page = (view) => render(VIEWS, view, site, html);
  return {
    routes: { '/': page('home'), '/story': page('story'), '/reserve': page('reserve') },
    notFound: page('not-found'),
  };
}

function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...headers });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}

const sendJson = (res, status, data) =>
  send(res, status, 'application/json; charset=utf-8', JSON.stringify(data), { 'Cache-Control': 'no-store' });

async function readJson(req) {
  // Requiring JSON also stops other websites from posting plain forms here.
  if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) throw new BookingError(415, 'Send JSON.');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BookingError(413, 'That request is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BookingError(400, 'That request was not valid JSON.');
  }
}

async function handleApi(req, res, path, bookings) {
  if (path === '/api/availability' && req.method === 'GET') return sendJson(res, 200, { days: bookings.availability() });
  if (path === '/api/bookings' && req.method === 'POST') return sendJson(res, 201, bookings.create(await readJson(req)));

  const token = path.match(/^\/api\/bookings\/([\w-]+)$/)?.[1];
  if (token && req.method === 'GET') return sendJson(res, 200, bookings.get(token));
  if (token && req.method === 'PUT') return sendJson(res, 200, bookings.change(token, await readJson(req)));
  if (token && req.method === 'DELETE') {
    bookings.cancel(token);
    res.writeHead(204).end();
    return;
  }
  throw new BookingError(404, 'Not found.');
}

/** Sends a file from public/. Resolves to false if there is none. */
async function sendFile(res, path) {
  const file = join(PUBLIC, path);
  const type = TYPES[extname(file).toLowerCase()];
  if (!type || !file.startsWith(PUBLIC + sep)) return false;
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': type === 'font/woff2' ? 'public, max-age=2592000' : 'public, max-age=300',
  });
  if (res.req.method === 'HEAD') res.end();
  else createReadStream(file).on('error', () => res.destroy()).pipe(res);
  return true;
}

export function createServer({ site, bookings }) {
  const pages = buildPages(site);

  return createHttpServer(async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY)) res.setHeader(name, value);
    let path;
    try {
      path = decodeURIComponent(req.url.split('?')[0]);
      if (path.includes('\0')) throw new URIError();
    } catch {
      return send(res, 400, 'text/plain; charset=utf-8', 'Bad request');
    }

    try {
      if (path.startsWith('/api/')) return await handleApi(req, res, path, bookings);
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        return send(res, 405, 'text/plain; charset=utf-8', 'Method not allowed', { Allow: 'GET, HEAD' });
      }
      if (Object.hasOwn(pages.routes, path)) {
        return send(res, 200, 'text/html; charset=utf-8', pages.routes[path], { 'Cache-Control': 'no-cache' });
      }
      if (await sendFile(res, path)) return;
      send(res, 404, 'text/html; charset=utf-8', pages.notFound);
    } catch (err) {
      const known = err instanceof BookingError;
      if (!known) console.error(err);
      if (res.headersSent) return res.destroy();
      if (known && err.status === 413) res.setHeader('Connection', 'close');
      sendJson(res, known ? err.status : 500, { error: known ? err.message : 'Something went wrong on our side. Please try again.' });
    }
  });
}

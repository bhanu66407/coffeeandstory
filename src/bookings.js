import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SEATS } from './seats.js';

export class BookingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const NAME_MAX = 80;
const isUniqueViolation = (err) => /UNIQUE constraint failed/.test(err.message);

export class Bookings {
  /**
   * @param {{ file: string, rules: { timeZone?: string, daysAhead: number, slots: object[] }, now?: () => Date }} options
   */
  constructor({ file, rules, now = () => new Date() }) {
    this.rules = rules;
    this.now = now;
    this.clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: rules.timeZone || undefined,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    });
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    // The UNIQUE constraint is what stops two people getting the same seat.
    this.db.exec(`
      PRAGMA busy_timeout = 3000;
      CREATE TABLE IF NOT EXISTS bookings (
        token TEXT PRIMARY KEY,
        date TEXT NOT NULL,
        slot TEXT NOT NULL,
        seat INTEGER NOT NULL,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (date, slot, seat)
      )`);
  }

  close() {
    this.db.close();
  }

  /** Today's date and the time of day at the cafe. */
  localNow() {
    const p = Object.fromEntries(this.clock.formatToParts(this.now()).map(({ type, value }) => [type, value]));
    return { today: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  }

  /** Bookable days, each with its slots and the seats already taken. */
  availability() {
    const { today, time } = this.localNow();
    const taken = this.db.prepare('SELECT seat FROM bookings WHERE date = ? AND slot = ? ORDER BY seat');
    return Array.from({ length: this.rules.daysAhead }, (_, i) => {
      const day = new Date(`${today}T00:00:00Z`);
      day.setUTCDate(day.getUTCDate() + i);
      const date = day.toISOString().slice(0, 10);
      return {
        date,
        label: i === 0 ? 'Today' : day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }),
        slots: this.rules.slots.map((slot) => ({
          id: slot.id,
          label: slot.label,
          open: i > 0 || time < slot.bookUntil,
          taken: taken.all(date, slot.id).map((row) => row.seat),
        })),
      };
    });
  }

  create(input) {
    const b = this.#validate(input);
    const token = randomBytes(18).toString('base64url');
    this.#orSeatTaken(() =>
      this.db.prepare('INSERT INTO bookings (token, date, slot, seat, name, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(token, b.date, b.slot, b.seat, b.name, this.now().toISOString()));
    return this.get(token);
  }

  /** Moves a booking in one step, so the old seat is kept if the new one is taken. */
  change(token, input) {
    this.get(token);
    const b = this.#validate(input);
    this.#orSeatTaken(() =>
      this.db.prepare('UPDATE bookings SET date = ?, slot = ?, seat = ?, name = ? WHERE token = ?')
        .run(b.date, b.slot, b.seat, b.name, token));
    return this.get(token);
  }

  cancel(token) {
    this.get(token);
    this.db.prepare('DELETE FROM bookings WHERE token = ?').run(token);
  }

  /** An upcoming booking. Past ones count as gone. */
  get(token) {
    const row = this.db.prepare('SELECT token, date, slot, seat, name FROM bookings WHERE token = ? AND date >= ?')
      .get(token, this.localNow().today);
    if (!row) throw new BookingError(404, 'We could not find that reservation.');
    return { ...row };
  }

  upcoming() {
    const order = this.rules.slots.map((s) => s.id);
    return this.db.prepare('SELECT date, slot, seat, name FROM bookings WHERE date >= ?')
      .all(this.localNow().today)
      .sort((a, b) => a.date.localeCompare(b.date) || order.indexOf(a.slot) - order.indexOf(b.slot) || a.seat - b.seat);
  }

  #validate(input) {
    const { date, slot, seat, name } = input ?? {};
    const day = this.availability().find((d) => d.date === date);
    if (!day) throw new BookingError(400, 'Pick one of the days shown.');
    const chosen = day.slots.find((s) => s.id === slot);
    if (!chosen) throw new BookingError(400, 'Pick a time of day.');
    if (!chosen.open) throw new BookingError(400, 'That time has already passed. Pick a later one.');
    if (!SEATS.some((s) => s.id === seat)) throw new BookingError(400, 'Pick a free seat on the plan first.');
    const clean = typeof name === 'string' ? name.replace(/[\p{Cc}\s]+/gu, ' ').trim() : '';
    if (!clean) throw new BookingError(400, 'Add your name so we can mark the seat.');
    if (clean.length > NAME_MAX) throw new BookingError(400, `Keep the name under ${NAME_MAX} characters.`);
    return { date, slot, seat, name: clean };
  }

  #orSeatTaken(write) {
    try {
      write();
    } catch (err) {
      if (isUniqueViolation(err)) throw new BookingError(409, 'Someone has just taken that seat. Pick another one.');
      throw err;
    }
  }
}

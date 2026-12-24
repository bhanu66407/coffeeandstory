const $ = (id) => document.getElementById(id);
const seatButtons = [...document.querySelectorAll('.seat')];
const TOKEN_KEY = 'coffeeandstory-booking';

let days = [];
let booking = null; // the saved reservation, if there is one
let editing = true;
let busy = false;
const pick = { date: null, slot: null, seat: null };

// Storage can be switched off in the browser; the page still works, it just forgets on reload.
const storage = {
  get() { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } },
  set(token) { try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } },
};

async function api(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('We could not reach the cafe. Check your connection and try again.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: res.status });
  return data;
}

const currentDay = () => days.find((d) => d.date === pick.date);
const currentSlot = () => currentDay()?.slots.find((s) => s.id === pick.slot);
const seatInfo = (id) => seatButtons.find((b) => Number(b.dataset.seat) === id)?.dataset;

/** Seats that other people hold; your own saved seat stays pickable while you change it. */
function takenSeats() {
  const slot = currentSlot();
  if (!slot) return [];
  const mine = booking && booking.date === pick.date && booking.slot === pick.slot ? booking.seat : null;
  return slot.taken.filter((id) => id !== mine);
}

/** Moves the choice to something that can still be booked. */
function settlePick() {
  const open = (day) => day?.slots.some((s) => s.open);
  if (!open(currentDay())) pick.date = days.find(open)?.date ?? null;
  if (!currentSlot()?.open) pick.slot = currentDay()?.slots.find((s) => s.open)?.id ?? null;
  if (takenSeats().includes(pick.seat)) pick.seat = null;
}

function drawOptions(box, items, onPick) {
  const focused = [...box.children].indexOf(document.activeElement);
  box.replaceChildren(...items.map((item) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'option';
    b.textContent = item.label;
    b.disabled = !item.open;
    b.setAttribute('aria-pressed', String(item.on));
    b.addEventListener('click', () => { onPick(item); showError(''); draw(); });
    return b;
  }));
  if (focused >= 0) box.children[focused]?.focus();
}

function draw() {
  settlePick();
  drawOptions($('days'), days.map((d) => ({ id: d.date, label: d.label, open: d.slots.some((s) => s.open), on: d.date === pick.date })), (d) => { pick.date = d.id; });
  drawOptions($('slots'), (currentDay()?.slots ?? []).map((s) => ({ ...s, on: s.id === pick.slot })), (s) => { pick.slot = s.id; });

  const taken = takenSeats();
  for (const b of seatButtons) {
    const id = Number(b.dataset.seat);
    const isTaken = taken.includes(id);
    b.classList.toggle('is-taken', isTaken);
    b.disabled = isTaken || !editing || !currentSlot();
    b.setAttribute('aria-pressed', String(id === pick.seat));
    b.setAttribute('aria-label', `${b.dataset.name}, ${isTaken ? 'taken' : 'free'}`);
  }
  const seat = seatInfo(pick.seat);
  $('seat-name').textContent = seat?.name ?? 'None picked yet';
  $('seat-note').textContent = seat?.note ?? 'Tap any free seat on the plan.';

  $('form').hidden = !editing;
  $('done').hidden = editing;
  $('submit').textContent = booking ? 'Save the change' : 'Reserve this seat';
  $('keep').hidden = !booking;
  if (!editing) {
    $('done-title').textContent = `Your place is marked, ${booking.name}.`;
    $('done-seat').textContent = seat.name;
    $('done-when').textContent = `${currentDay().label}, in the ${currentSlot().label.toLowerCase()}`;
  }
}

const showError = (message) => { $('error').textContent = message; };

/** Shows the saved reservation. False if its day or time is no longer on offer. */
function showBooking() {
  const slot = days.find((d) => d.date === booking.date)?.slots.find((s) => s.id === booking.slot);
  if (!slot?.open) return false;
  Object.assign(pick, { date: booking.date, slot: booking.slot, seat: booking.seat });
  $('name').value = booking.name;
  editing = false;
  draw();
  return true;
}

function forgetBooking() {
  booking = null;
  storage.set(null);
  pick.seat = null;
  editing = true;
}

const refresh = async () => { ({ days } = await api('availability')); };

/** Runs one request at a time, so a double tap cannot book twice. */
async function once(button, task) {
  if (busy) return;
  busy = true;
  button.disabled = true;
  try { await task(); } finally { busy = false; button.disabled = false; }
}

$('plan').addEventListener('click', (event) => {
  const b = event.target.closest('.seat');
  if (!b || b.disabled) return;
  const id = Number(b.dataset.seat);
  pick.seat = pick.seat === id ? null : id;
  showError('');
  draw();
});

$('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('name').value.trim();
  if (!currentSlot()) return showError('There is nothing left to reserve right now. Please try again later.');
  if (pick.seat === null) return showError('Pick a free seat on the plan first.');
  if (!name) { showError('Add your name so we can mark the seat.'); $('name').focus(); return; }
  showError('');
  once($('submit'), async () => {
    try {
      const body = { ...pick, name };
      booking = booking ? await api(`bookings/${booking.token}`, 'PUT', body) : await api('bookings', 'POST', body);
      storage.set(booking.token);
      await refresh().catch(() => {}); // it is booked either way
      showBooking();
      $('done-title').focus();
    } catch (err) {
      if (err.status === 404) forgetBooking();
      await refresh().catch(() => {});
      draw();
      showError(err.message);
    }
  });
});

$('change').addEventListener('click', async () => {
  $('done-error').textContent = '';
  editing = true;
  await refresh().catch(() => {});
  draw();
  $('name').focus({ preventScroll: true });
});

$('keep').addEventListener('click', () => {
  showError('');
  if (!showBooking()) { forgetBooking(); draw(); }
});

$('cancel').addEventListener('click', () => once($('cancel'), async () => {
  $('done-error').textContent = '';
  try {
    await api(`bookings/${booking.token}`, 'DELETE');
  } catch (err) {
    if (err.status !== 404) { $('done-error').textContent = err.message; return; }
  }
  forgetBooking();
  await refresh().catch(() => {});
  draw();
  showError('');
}));

try {
  await refresh();
  const token = storage.get();
  if (token) {
    try {
      booking = await api(`bookings/${encodeURIComponent(token)}`);
    } catch (err) {
      if (err.status === 404) storage.set(null);
    }
  }
  if (!booking || !showBooking()) { booking = null; draw(); }
} catch (err) {
  showError(err.message);
}

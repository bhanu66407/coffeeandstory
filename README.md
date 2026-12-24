# coffeeandstory

The website for Coffeeandstory, a cafe for people who read: a homepage, the owner's story, and seat reservations.

It needs [Node.js](https://nodejs.org) 22.13 or newer and has no packages to install.

```bash
npm start
```

Then open http://localhost:3000.

## Fill in the cafe's details

Everything about the cafe and its owner is in `content/site.json`. Anything left empty shows on the site as a highlighted `[PLACEHOLDER]`. Restart the site after a change.

- `owner.photo`: put the picture in `public/` and write its address, for example `/owner.jpg`.
- `reservations.timeZone`: the cafe's time zone, for example `Europe/London`. **Set this before opening**: left empty, the server's own clock is used, which is often UTC.
- `reservations.daysAhead`: how many days people can choose from, counting today.
- `reservations.slots`: the times of day. `bookUntil` is when that time stops taking reservations for today.

The wording of each page is in `views/`. Seats are in `src/seats.js`, placed on `views/art/floor-plan.svg`.

## See who is coming

```bash
npm run bookings
```

Reservations are kept in `data/bookings.db`. To keep it somewhere else, set `DATA_DIR`. Back this folder up; it isn't in git.

## Test

```bash
npm test
```

## Put it online

Use a host that runs Node and keeps files on disk between restarts, otherwise reservations are lost. Static hosting such as GitHub Pages can't take reservations. The site listens on `PORT` (3000 by default). Serve it over HTTPS.

Reservations have no sign-in or limit per person, so add rate limiting at the host if the site gets abused.

## Fonts

Bricolage Grotesque and Literata, under the SIL Open Font License (see `public/fonts/`).

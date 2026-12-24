// The seats on the floor plan. x and y are positions on views/art/floor-plan.svg (800 x 720).
const WINDOW = { kind: 'Window seat', note: 'The best daylight for small print.' };
const TABLE = { kind: 'Long table, seat', note: 'Room for a whole stack of books.' };
const ARMCHAIR = { kind: 'Armchair', note: 'For the one you cannot put down.' };

const PLAN = [
  [WINDOW, 120, 150], [WINDOW, 250, 150], [WINDOW, 380, 150], [WINDOW, 510, 150],
  [TABLE, 155, 295], [TABLE, 270, 295], [TABLE, 385, 295],
  [TABLE, 155, 495], [TABLE, 270, 495], [TABLE, 385, 495],
  [ARMCHAIR, 540, 395], [ARMCHAIR, 715, 395],
];

export const SEATS = PLAN.map(([type, x, y], i) => ({
  id: i + 1,
  name: `${type.kind} ${i + 1}`,
  note: type.note,
  armchair: type === ARMCHAIR,
  left: (x / 800) * 100,
  top: (y / 720) * 100,
}));

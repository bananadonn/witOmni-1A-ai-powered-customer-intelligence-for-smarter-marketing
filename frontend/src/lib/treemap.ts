// Squarified treemap layout (Bruls, Huizing & van Wijk): blocks stay close to square,
// which keeps small categories readable. Pure function; positions are in the same
// units as width/height.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Worst aspect ratio in a row of areas laid along a side of length `side`. */
function worst(row: number[], side: number) {
  const sum = row.reduce((a, b) => a + b, 0);
  const max = Math.max(...row);
  const min = Math.min(...row);
  return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
}

/** Lay out `values` (any order) in a width × height box. Returns rects in input order. */
export function squarify(values: number[], width: number, height: number): Rect[] {
  const total = values.reduce((a, b) => a + b, 0);
  const rects: Rect[] = new Array(values.length);
  if (total <= 0) return values.map(() => ({ x: 0, y: 0, w: 0, h: 0 }));

  // Largest first, remembering original positions.
  const items = values
    .map((v, i) => ({ i, area: (v / total) * width * height }))
    .sort((a, b) => b.area - a.area);

  let box = { x: 0, y: 0, w: width, h: height };
  let row: typeof items = [];

  const placeRow = () => {
    const sum = row.reduce((a, b) => a + b.area, 0);
    if (box.w >= box.h) {
      // Column along the left edge.
      const colW = sum / box.h;
      let y = box.y;
      for (const it of row) {
        const h = it.area / colW;
        rects[it.i] = { x: box.x, y, w: colW, h };
        y += h;
      }
      box = { x: box.x + colW, y: box.y, w: box.w - colW, h: box.h };
    } else {
      // Row along the top edge.
      const rowH = sum / box.w;
      let x = box.x;
      for (const it of row) {
        const w = it.area / rowH;
        rects[it.i] = { x, y: box.y, w, h: rowH };
        x += w;
      }
      box = { x: box.x, y: box.y + rowH, w: box.w, h: box.h - rowH };
    }
    row = [];
  };

  for (const it of items) {
    const side = Math.min(box.w, box.h);
    const current = row.map((r) => r.area);
    if (row.length === 0 || worst([...current, it.area], side) <= worst(current, side)) row.push(it);
    else {
      placeRow();
      row.push(it);
    }
  }
  if (row.length) placeRow();
  return rects;
}

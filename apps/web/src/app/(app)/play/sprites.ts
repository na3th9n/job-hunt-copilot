/**
 * ALL sprite data for Office Tower lives in this one module (M10, placeholder art).
 * The game rules (packages/core/src/game) never import it, so final art can replace
 * this file, or the functions below, without touching any rule. Each function
 * returns an SVG string built only from constants in this file (no user data).
 */

const INK = "#1B1B3A";
export const PALETTE = { ink: INK, cream: "#FFF4D6", gold: "#FFC93C", red: "#E5484D", blue: "#2F80ED", orange: "#FF8A3D", green: "#3DBE6B", purple: "#8E5CF7", grey: "#8A8FA3", teal: "#4FD1C5" };

const R = (x: number, y: number, w: number, h: number, f: string) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}"/>`;

/** Rows of 8 characters are mirrored into a 16-wide sprite. */
const mir = (r: string) => (r.length === 8 ? r + r.split("").reverse().join("") : r);

function sprite(rows: string[], pal: Record<string, string>, extra = "") {
  const m = rows.map(mir);
  let h = "";
  m.forEach((r, y) => {
    let x = 0;
    while (x < r.length) {
      const c = r[x]!;
      if (c === "." || !pal[c]) {
        x++;
        continue;
      }
      let e = x;
      while (e < r.length && r[e] === c) e++;
      h += R(x, y, e - x, 1, pal[c]!);
      x = e;
    }
  });
  return { svg: h + extra, h: m.length };
}

function svgOf(rows: string[], pal: Record<string, string>, extra: string, scale: number) {
  const s = sprite(rows, pal, extra);
  return `<svg width="${20 * scale}" height="${(s.h + 3) * scale}" viewBox="-2 -3 20 ${s.h + 3}" shape-rendering="crispEdges">${s.svg}</svg>`;
}

const BASE: Record<string, string> = { o: INK, s: "#F2C29B", S: "#D79A74", h: "#5A3A22", H: "#7A5232", w: "#FFF4D6", l: "#2F4B8A", k: "#2b2b2b", b: "#6C7A99", B: "#525F7C", t: "#E5484D" };
const pal = (o: Record<string, string>) => ({ ...BASE, ...o });

const PLAYER = ["....oooo", "...ohhhh", "..ohhHhh", "..ohssss", "..ossoss", "..osssss", "..osssSS", "...ossss", "....oooo", "..obbbbb", ".obbbbbb", ".obbwbbb", ".obBbbbb", ".sobbbbb", "..obbbbb", "..obbbbb", "...olllo", "...olllo", "...olllo", "..ookkko", "..oooooo"];
const SUIT = ["....oooo", "...ohhhh", "..ohhHhh", "..ohssss", "..ossoss", "..osssss", "..osssSS", "...ossss", "....oooo", "..obbbbb", ".obbbwtt", ".obbbbtt", ".obBbbtt", ".sobbbbt", "..obbbbb", "..obbbbb", "...olllo", "...olllo", "...olllo", "..ookkko", "..oooooo"];
const HR_ROWS = ["....oooo", "...ohhhh", "..ohhHhh", "..ohssss", "..ossoss", "..osssss", "..osssww", "...ossss", "....oooo", "..obbbbb", ".obbbwtt", ".obbbbtt", ".obbbbtt", ".obBbbbt", "..obbbbb", "..obbbbb", "..obbbbo", "..oooooo"];
const INTERN_ROWS = ["...ooooo", "..ohhhhh", ".ohhHhhh", ".ohsssss", ".osswoss", ".osSSsss", ".ossssSS", "..osssss", "...ooooo", "..obbbbb", ".obbbbbb", ".obbbwwb", ".sobbbbb", "..obbbbb", "..obbbbb", "..ollllo", "..ollllo", "..ookkko"];
const MGR_ROWS = ["...ooooo", "..ohhhhh", "..ohhhhh", "..ohssss", "..ossoss", "..ossshh", "..osssss", "...ossss", "....oooo", ".oobbbbb", "oobbbwtt", "oobbbbtt", "oobbbbtt", "oobBbbbt", ".oobbbbb", ".oobbbbb", "..obbbbo", "..oooooo"];

const SUIT_ART: Record<string, { rows: string[]; p: Record<string, string> }> = {
  hoodie: { rows: PLAYER, p: {} },
  navy: { rows: SUIT, p: { b: "#243B6B", B: "#1A2A4E", w: "#E5484D", h: "#1B1B3A", H: "#33334f" } },
  red: { rows: SUIT, p: { b: "#C23B3B", B: "#8F2A2A", w: "#FFC93C", t: "#FFC93C" } },
  gold: { rows: SUIT, p: { b: "#E8B923", B: "#B88A12", w: "#fff", t: "#E5484D" } },
};

export function playerSprite(suit: string, scale: number) {
  const s = SUIT_ART[suit] ?? SUIT_ART.hoodie!;
  return svgOf(s.rows, pal(s.p), "", scale);
}

type EnemyArt = { rows: string[]; p: Record<string, string>; extra: string };
const ENEMY_ART: Record<string, EnemyArt> = {
  hr: { rows: HR_ROWS, p: { b: "#9B8FD1", B: "#7A6DB8", h: "#8B4A2B", H: "#B8693F", t: "#E5484D" }, extra: R(-2, 9, 7, 8, INK) + R(-1, 10, 5, 6, "#fff") + R(-1, 10, 5, 1, "#B0B0B0") + R(0, 12, 3, 1, "#E5484D") + R(0, 13, 4, 1, "#E5484D") + R(0, 14, 2, 1, "#E5484D") },
  intern: { rows: INTERN_ROWS, p: { b: "#3DBE6B", B: "#2B9150", h: "#2b2b2b", H: "#444", s: "#E8B48A", S: "#C78F66" }, extra: R(13, 8, 4, 4, INK) + R(14, 9, 2, 2, "#fff") + R(13, 5, 4, 3, INK) + R(14, 6, 2, 1, "#C69A6B") + R(14, 2, 1, 2, "#fff") + R(16, 3, 1, 2, "#fff") },
  recruiter: { rows: HR_ROWS, p: { b: "#FF8A3D", B: "#D96A1F", h: "#1B1B3A", H: "#33334f", t: "#1B1B3A", s: "#D9A07A", S: "#B98258" }, extra: R(1, 3, 1, 4, INK) + R(14, 3, 1, 4, INK) + R(1, 2, 14, 1, INK) + R(2, 6, 3, 1, "#fff") },
  manager: { rows: MGR_ROWS, p: { b: "#5B4B9B", B: "#43377A", h: "#7a7a7a", H: "#aaa", t: "#FFC93C", s: "#E3B08A" }, extra: R(-2, 10, 3, 4, INK) + R(-1, 11, 1, 2, "#fff") + R(-2, 10, 3, 1, "#E5484D") + R(-2, 6, 3, 3, INK) + R(-1, 7, 1, 1, "#fff") + R(15, 10, 3, 4, INK) + R(16, 11, 1, 2, "#fff") + R(15, 10, 3, 1, "#E5484D") + R(15, 6, 3, 3, INK) + R(16, 7, 1, 1, "#fff") },
  ceo: { rows: HR_ROWS, p: { b: "#2c2c54", B: "#1f1f40", h: "#EEE", H: "#fff", t: "#FFC93C", s: "#F0C7A0" }, extra: R(-2, 13, 20, 5, "#6B3F1F") + R(-2, 13, 20, 1, "#8B5A2B") + R(2, 12, 5, 1, "#fff") + R(4, -2, 8, 2, "#FFC93C") + R(4, -3, 1, 1, "#FFC93C") + R(7, -3, 2, 1, "#FFC93C") + R(11, -3, 1, 1, "#FFC93C") + R(7, -2, 2, 1, "#E5484D") },
};

export function enemySprite(key: string, scale: number) {
  const e = ENEMY_ART[key] ?? ENEMY_ART.intern!;
  return svgOf(e.rows, pal(e.p), e.extra, scale);
}

/** Desk with the items the player has switched on. */
export function deskSprite(items: readonly string[], scale: number) {
  const on = (k: string) => items.includes(k);
  let d = R(0, 6, 22, 2, "#6B3F1F") + R(0, 6, 22, 1, "#9A6A3A") + R(1, 8, 2, 6, "#4a2b14") + R(19, 8, 2, 6, "#4a2b14");
  if (on("monitor")) d += R(4, 0, 9, 6, INK) + R(5, 1, 7, 4, "#4FD1C5") + R(6, 2, 3, 1, "#fff") + R(6, 3, 5, 1, "#2F80ED") + R(8, 5, 1, 1, INK);
  if (on("plant")) d += R(16, 3, 4, 3, "#B5651D") + R(16, 2, 4, 1, "#8a4a14") + R(17, 0, 1, 2, "#3DBE6B") + R(15, 1, 2, 1, "#3DBE6B") + R(19, 1, 2, 1, "#3DBE6B");
  if (on("mug")) d += R(14, 4, 2, 2, "#fff") + R(16, 4, 1, 1, "#fff") + R(14, 3, 1, 1, "#fff");
  if (on("lamp")) d += R(0, 1, 1, 5, "#FFC93C") + R(0, 0, 3, 1, "#FFC93C") + R(2, 1, 1, 1, "#fff4a0");
  if (on("trophy")) d += R(2, 3, 3, 1, "#FFC93C") + R(3, 4, 1, 1, "#FFC93C") + R(2, 5, 3, 1, "#B88A12") + R(1, 3, 1, 1, "#FFC93C") + R(5, 3, 1, 1, "#FFC93C");
  return `<svg width="${22 * scale}" height="${14 * scale}" viewBox="0 0 22 14" shape-rendering="crispEdges">${d}</svg>`;
}

export function cardIcon(kind: "apply" | "outreach" | "followup") {
  const d = {
    apply: R(1, 0, 6, 8, INK) + R(2, 1, 4, 6, "#fff") + R(3, 2, 2, 1, "#2F80ED") + R(3, 4, 2, 1, "#2F80ED") + R(3, 6, 1, 1, "#2F80ED"),
    outreach: R(0, 1, 8, 6, INK) + R(1, 2, 6, 4, "#fff") + R(2, 3, 1, 1, INK) + R(3, 4, 2, 1, INK) + R(5, 3, 1, 1, INK),
    followup: R(2, 0, 4, 8, INK) + R(0, 2, 8, 4, INK) + R(2, 2, 4, 4, "#fff") + R(3, 2, 1, 3, INK) + R(3, 4, 2, 1, INK),
  }[kind];
  return `<svg width="16" height="16" viewBox="0 0 8 8" shape-rendering="crispEdges">${d}</svg>`;
}

/** Night skyline behind the battle (seeded, so it is the same every time). */
export function skylineSprite() {
  let a = 11;
  const rnd = () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
  let h = "";
  ["#1a1a4a", "#22225a", "#2c2c6e", "#3b3a80", "#4a4890"].forEach((c, i) => (h += R(0, i * 7, 120, 7, c)));
  for (let i = 0; i < 26; i++) h += R(Math.floor(rnd() * 120), Math.floor(rnd() * 14), 1, 1, "#fff4d6");
  h += R(101, 3, 3, 1, "#fff4d6") + R(100, 4, 5, 3, "#fff4d6") + R(101, 7, 3, 1, "#fff4d6") + R(102, 4, 1, 1, "#d9cfae");
  let x = 0;
  while (x < 120) {
    const w = 6 + Math.floor(rnd() * 8), bh = 9 + Math.floor(rnd() * 17), y = 33 - bh;
    h += R(x, y, w, bh, "#14143a") + R(x, y, w, 1, "#23235c");
    for (let yy = y + 2; yy < 32; yy += 3) for (let xx = x + 1; xx < x + w - 1; xx += 2) if (rnd() < 0.42) h += R(xx, yy, 1, 1, rnd() < 0.8 ? "#FFC93C" : "#4FD1C5");
    x += w + (rnd() < 0.3 ? 1 : 0);
  }
  return `<svg width="480" height="132" viewBox="0 0 120 33" preserveAspectRatio="none" shape-rendering="crispEdges">${h}</svg>`;
}

export function floorTilesSprite() {
  let h = "";
  for (let r = 0; r < 3; r++) for (let c = 0; c < 30; c++) h += R(c, r, 1, 1, (r + c) % 2 ? "#E8D9B0" : "#D8C690");
  return `<svg width="480" height="48" viewBox="0 0 30 3" preserveAspectRatio="none" shape-rendering="crispEdges">${h}</svg>`;
}

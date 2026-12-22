// Builds the Quorum logo SVGs in public/brand/ from the traced shapes in logo-paths.json.
// The shapes come from the PM's logo (docs/brand/quorum-logo-source.webp); only colors change.
// Run: node scripts/brand/build-logo.mjs
import { readFileSync, writeFileSync } from "node:fs";

const here = new URL(".", import.meta.url);
const parts = JSON.parse(readFileSync(new URL("logo-paths.json", here), "utf8"));
const out = (name) => new URL(`../../public/brand/${name}`, here);

// Trailhead palette (app/design/design-gallery.tsx and app/globals.css).
const PINE = "#2E5A43";
const ORANGE = "#C8571F";
const LIGHT_PINE = "#7FB89A";
const CREAM = "#F6F1E7";
const SAND_TEXT = "#E7EEE9"; // dark-mode ink
const ORANGE_DARK = "#EBA862"; // accent on dark
const LIGHT_PINE_DARK = "#86CFA6";

// Full logo bounds in the traced 3x space, with a little padding.
const FULL = { x: 470, y: 630, w: 4380, h: 1120 };
// The mark: the Q with the mountains and the pin, square.
const MARK = { x: 630, y: 790, w: 1110, h: 1110 };

function svg(box, body, { title, background } = {}) {
  const bg = background ? `<rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" fill="${background}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" role="img" aria-label="${title}"><title>${title}</title>${bg}${body}</svg>\n`;
}

// Whole units in the 3x space are a third of a source pixel: sharper than the source, and much smaller files.
const round = (d) => d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n)))).replace(/,\s*/g, " ");
const path = (d, fill) => `<path fill="${fill}" fill-rule="evenodd" d="${round(d)}"/>`;

function full({ ink, swoosh, background }) {
  return svg(
    FULL,
    path(parts.swoosh, swoosh) + path(parts.q, ink) + path(parts.pin, ink) + path(parts.plane, ink) + path(parts.wordmark, ink),
    { title: "Quorum", background },
  );
}

function mark({ ink, background, rounded }) {
  const bg = background
    ? `<rect x="${MARK.x}" y="${MARK.y}" width="${MARK.w}" height="${MARK.h}" rx="${rounded ? MARK.w * 0.22 : 0}" fill="${background}"/>`
    : "";
  // Shrink the mark inside its tile when it has a background, so it doesn't touch the edges.
  const inner = background
    ? `<g transform="translate(${MARK.x + MARK.w / 2} ${MARK.y + MARK.h / 2}) scale(0.78) translate(${-(MARK.x + MARK.w / 2)} ${-(MARK.y + MARK.h / 2)})">${path(parts.q, ink)}${path(parts.pin, ink)}</g>`
    : path(parts.q, ink) + path(parts.pin, ink);
  return svg(MARK, bg + inner, { title: "Quorum" });
}

const files = {
  // Light surfaces. Transparent, so the page's sand shows through.
  "logo-orange.svg": full({ ink: PINE, swoosh: ORANGE }),
  "logo-pine.svg": full({ ink: PINE, swoosh: LIGHT_PINE }),
  // Same, on the logo's cream, for places outside the app (email, social).
  "logo-orange-cream.svg": full({ ink: PINE, swoosh: ORANGE, background: CREAM }),
  "logo-pine-cream.svg": full({ ink: PINE, swoosh: LIGHT_PINE, background: CREAM }),
  // Dark surfaces.
  "logo-orange-dark.svg": full({ ink: SAND_TEXT, swoosh: ORANGE_DARK }),
  "logo-pine-dark.svg": full({ ink: SAND_TEXT, swoosh: LIGHT_PINE_DARK }),
  // The mark, for anything under about 40px tall.
  "mark.svg": mark({ ink: PINE }),
  "mark-dark.svg": mark({ ink: SAND_TEXT }),
  // Tile versions for icons.
  "mark-tile.svg": mark({ ink: PINE, background: CREAM, rounded: true }),
};

for (const [name, body] of Object.entries(files)) writeFileSync(out(name), body);
// The browser tab icon (app/icon.svg is picked up by Next).
writeFileSync(new URL("../../app/icon.svg", here), files["mark-tile.svg"]);
console.log(Object.keys(files).join("\n"));

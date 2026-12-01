// Procedural stand-in artwork for the preview: covers, heroes and logos for made-up games.
// (The real plugin shows each game's real Steam / SteamGridDB artwork.)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GAMES } from "./games.mjs";

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;");

function ridge(r, w, h, base, amp, steps) {
  let d = `M0 ${h} L0 ${base}`;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * w;
    const y = base - amp * (0.35 + 0.65 * r()) * (i % 2 ? 1 : 0.55);
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d + ` L${w} ${h} Z`;
}

function scene(g, w, h) {
  const r = rng(g.appid);
  const [sky1, sky2, glow, m1, m2, m3] = g.palette;
  let out = `
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${sky1}"/><stop offset="1" stop-color="${sky2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="${glow}" stop-opacity="1"/>
      <stop offset="0.35" stop-color="${glow}" stop-opacity="0.55"/>
      <stop offset="1" stop-color="${glow}" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#sky)"/>`;
  // stars
  for (let i = 0; i < 70; i++) {
    out += `<circle cx="${(r() * w).toFixed(0)}" cy="${(r() * h * 0.5).toFixed(0)}" r="${(r() * 1.6 + 0.3).toFixed(1)}" fill="#fff" opacity="${(r() * 0.6 + 0.1).toFixed(2)}"/>`;
  }
  const sx = w * (0.25 + r() * 0.5);
  const sy = h * (0.3 + r() * 0.15);
  const sr = Math.min(w, h) * 0.5;
  out += `<circle cx="${sx}" cy="${sy}" r="${sr}" fill="url(#glow)"/>`;
  out += `<circle cx="${sx}" cy="${sy}" r="${sr * 0.18}" fill="${glow}" opacity="0.95"/>`;

  if (g.motif === "city") {
    let x = 0;
    while (x < w) {
      const bw = 20 + r() * (w / 14);
      const bh = h * (0.18 + r() * 0.4);
      out += `<rect x="${x}" y="${h - bh}" width="${bw}" height="${bh}" fill="${m2}"/>`;
      for (let wy = h - bh + 10; wy < h - 10; wy += 14)
        for (let wx = x + 6; wx < x + bw - 6; wx += 12)
          if (r() > 0.6) out += `<rect x="${wx}" y="${wy}" width="5" height="7" fill="${glow}" opacity="0.8"/>`;
      x += bw + 4;
    }
    out += `<rect y="${h * 0.86}" width="${w}" height="${h * 0.14}" fill="${m3}"/>`;
  } else if (g.motif === "sea") {
    out += `<path d="${ridge(r, w, h, h * 0.62, h * 0.12, 9)}" fill="${m1}" opacity="0.8"/>`;
    for (let i = 0; i < 6; i++) {
      const y = h * (0.66 + i * 0.06);
      out += `<path d="M0 ${y} Q ${w * 0.25} ${y - 12} ${w * 0.5} ${y} T ${w} ${y} V ${h} H 0 Z" fill="${i % 2 ? m2 : m3}" opacity="${0.55 + i * 0.08}"/>`;
    }
  } else if (g.motif === "forest") {
    out += `<path d="${ridge(r, w, h, h * 0.6, h * 0.2, 7)}" fill="${m1}"/>`;
    for (let layer = 0; layer < 2; layer++) {
      const col = layer ? m3 : m2;
      for (let i = 0; i < 40; i++) {
        const x = r() * w;
        const th = h * (0.18 + r() * 0.2) * (layer ? 1.3 : 1);
        const tw = th * 0.38;
        const base = h * (layer ? 1.02 : 0.9);
        out += `<path d="M${x} ${base - th} L${x + tw / 2} ${base} L${x - tw / 2} ${base} Z" fill="${col}"/>`;
      }
    }
  } else if (g.motif === "planet") {
    const px = w * (0.6 + r() * 0.2);
    const py = h * 0.35;
    const pr = Math.min(w, h) * 0.22;
    out += `<circle cx="${px}" cy="${py}" r="${pr}" fill="${m1}"/>`;
    out += `<ellipse cx="${px}" cy="${py}" rx="${pr * 1.8}" ry="${pr * 0.35}" fill="none" stroke="${glow}" stroke-width="${pr * 0.08}" opacity="0.7" transform="rotate(-14 ${px} ${py})"/>`;
    out += `<path d="${ridge(r, w, h, h * 0.8, h * 0.12, 12)}" fill="${m2}"/>`;
    out += `<path d="${ridge(r, w, h, h * 0.92, h * 0.08, 16)}" fill="${m3}"/>`;
  } else {
    out += `<path d="${ridge(r, w, h, h * 0.55, h * 0.3, 8)}" fill="${m1}"/>`;
    out += `<path d="${ridge(r, w, h, h * 0.72, h * 0.22, 11)}" fill="${m2}"/>`;
    out += `<path d="${ridge(r, w, h, h * 0.88, h * 0.12, 15)}" fill="${m3}"/>`;
  }
  return out;
}

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;

function titleText(g, x, y, size, anchor = "middle") {
  const lines = g.name.toUpperCase().split(" ");
  const fam = g.serif ? "DejaVu Serif, serif" : "Inter Display, Inter, sans-serif";
  const lh = size * 1.02;
  return lines
    .map(
      (line, i) =>
        `<text x="${x}" y="${y + i * lh}" text-anchor="${anchor}" font-family="${fam}" font-weight="900" font-size="${size}" letter-spacing="${size * 0.04}" fill="#fff" stroke="rgba(0,0,0,.35)" stroke-width="${size * 0.04}" paint-order="stroke">${esc(line)}</text>`,
    )
    .join("");
}

export function writeArt(dir) {
  mkdirSync(dir, { recursive: true });
  for (const g of GAMES) {
    if (!g.noPortrait) writeFileSync(join(dir, `${g.appid}_p.svg`), svg(600, 900, scene(g, 600, 900) + titleText(g, 300, 130, 76)));
    writeFileSync(join(dir, `${g.appid}_header.svg`), svg(920, 430, scene(g, 920, 430) + titleText(g, 460, 230, 70)));
    if (!g.noHero) writeFileSync(join(dir, `${g.appid}_hero.svg`), svg(1920, 620, scene(g, 1920, 620)));
    if (!g.noLogo) {
      const fam = g.serif ? "DejaVu Serif, serif" : "Inter Display, Inter, sans-serif";
      const [a, b] = [g.palette[2], "#ffffff"];
      writeFileSync(
        join(dir, `${g.appid}_logo.svg`),
        svg(
          1000,
          220,
          `<defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient></defs>
           <text x="4" y="150" font-family="${fam}" font-weight="900" font-size="${Math.min(120, Math.floor(960 / (g.name.length * 0.8)))}" letter-spacing="3" fill="url(#lg)" stroke="rgba(0,0,0,.45)" stroke-width="5" paint-order="stroke">${esc(g.name.toUpperCase())}</text>`,
        ),
      );
    }
  }
}

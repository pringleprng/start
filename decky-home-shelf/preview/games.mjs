// A made-up library for the preview. hoursAgo = when it was last played.
// palette: sky top, sky bottom, glow, far, mid, near
export const GAMES = [
  { appid: 1001, name: "Ember Hollow", hoursAgo: 2, minutes: 2930, motif: "mountains", palette: ["#1b0f2e", "#d9572b", "#ffc16b", "#5a2340", "#331430", "#160a1c"] },
  { appid: 1002, name: "Neon Drift", hoursAgo: 26, minutes: 1210, motif: "city", palette: ["#07051c", "#5b1a7a", "#ff4fd8", "#22104a", "#160a33", "#0a0618"] },
  { appid: 1003, name: "Tidebound", hoursAgo: 50, minutes: 4410, motif: "sea", palette: ["#0a2747", "#3fa7c9", "#fff3c4", "#1c4f73", "#0f3a5c", "#082640"], serif: true },
  { appid: 1004, name: "Starfall Odyssey", released: 2015, hoursAgo: 75, minutes: 8650, motif: "planet", palette: ["#020615", "#1b2a63", "#9fd3ff", "#4a5fb3", "#141d45", "#070b22"] },
  { appid: 1005, name: "Moss and Mire", hoursAgo: 120, minutes: 380, motif: "forest", palette: ["#0e1f1a", "#6f9a6a", "#e8ffd0", "#2f4f3a", "#1a3326", "#0b1a12"], serif: true },
  { appid: 1006, name: "Frostpeak", hoursAgo: 170, minutes: 1900, motif: "mountains", palette: ["#0b1d3a", "#9ec9e8", "#ffffff", "#5d84a8", "#33557a", "#18304d"], noHero: true },
  { appid: 1007, name: "Pixel Arcade", hoursAgo: 230, minutes: 0, motif: "city", palette: ["#140a0a", "#a3342a", "#ffd25a", "#4a1712", "#2b0d0a", "#140605"], shortcut: true, noLogo: true },
  { appid: 1008, name: "Iron Lantern", hoursAgo: 330, minutes: 2620, motif: "forest", palette: ["#12100c", "#7a5a2a", "#ffcf6b", "#3d2f1a", "#251c10", "#110d07"], serif: true },
  { appid: 1009, name: "Solar Sails", hoursAgo: 520, minutes: 760, motif: "planet", palette: ["#1d0a00", "#c76a12", "#fff0b0", "#8a3d0c", "#3e1a06", "#1a0a02"] },
  { appid: 1010, name: "Crimson Vale", hoursAgo: 800, minutes: 3300, motif: "mountains", palette: ["#1a0306", "#8f1a2a", "#ff9a7a", "#5a0f1c", "#330810", "#170306"], serif: true },
  { appid: 1011, name: "Glass Garden", hoursAgo: 1300, minutes: 540, motif: "forest", palette: ["#08202a", "#3fc1b0", "#e6fffb", "#1d6b6a", "#0f4448", "#062326"] },
  { appid: 1012, name: "Thunder Run", hoursAgo: 2100, minutes: 1450, motif: "sea", palette: ["#0c0c1e", "#4a4a8a", "#d6d6ff", "#2a2a5a", "#1a1a3d", "#0c0c22"] },
  // Finished and hidden from Home in the preview:
  { appid: 1013, name: "Paper Kingdoms", hoursAgo: 30, minutes: 2210, motif: "mountains", palette: ["#2a1a0a", "#e0b070", "#fff6dd", "#8a6a40", "#5a4020", "#2a1a08"], hidden: true },
  { appid: 1014, name: "Last Light", hoursAgo: 96, minutes: 1890, motif: "sea", palette: ["#000814", "#003566", "#ffd60a", "#001d3d", "#000f22", "#00060f"], hidden: true },
];

// Sequels: a series found by title alone (Starfall Odyssey, II, III).
GAMES.push(
  { appid: 1301, name: "Starfall Odyssey II", released: 2018, hoursAgo: 900, minutes: 2400, motif: "planet", palette: ["#03081a", "#2a1b63", "#c49fff", "#5b3fb3", "#1d1445", "#090722"] },
  { appid: 1302, name: "Starfall Odyssey III", released: 2022, hoursAgo: 40, minutes: 3100, motif: "planet", palette: ["#020d12", "#1b5a63", "#9ff3ff", "#3fa0b3", "#143f45", "#071e22"] },
);

// Two games that only share a prefix: not a series by title alone.
GAMES.push(
  { appid: 1303, name: "Hollow Kings: Ashes", released: 2019, hoursAgo: 1500, minutes: 600, motif: "forest", palette: ["#0b0a14", "#55407a", "#e9d7ff", "#31245a", "#1c1538", "#0a0814"] },
  { appid: 1304, name: "Hollow Kings: Embers", released: 2021, hoursAgo: 1700, minutes: 420, motif: "mountains", palette: ["#150806", "#8a3b22", "#ffd0b0", "#4f2016", "#2c120c", "#120605"] },
);

// A Steam franchise that is in the names (grouped), and three games that share a word (for a keyword group).
GAMES.push(
  { appid: 1305, name: "Cinder Vale: Origins", released: 2017, hoursAgo: 1900, minutes: 900, motif: "mountains", palette: ["#1a0b05", "#a4461c", "#ffcf9a", "#5e2410", "#33140a", "#160803"] },
  { appid: 1306, name: "Cinder Vale Tactics", released: 2020, hoursAgo: 2000, minutes: 700, motif: "forest", palette: ["#12060a", "#8a2c3f", "#ffb3c4", "#4d1624", "#2b0c14", "#110408"] },
  { appid: 1307, name: "Dungeon Bakery", released: 2021, hoursAgo: 2050, minutes: 300, motif: "city", palette: ["#140c04", "#9a6a28", "#ffe2a8", "#5a3a14", "#33200a", "#140c03"] },
  { appid: 1308, name: "Tiny Dungeon Run", released: 2022, hoursAgo: 2150, minutes: 200, motif: "planet", palette: ["#07101a", "#2a6a9a", "#bfe6ff", "#164060", "#0c2438", "#050b12"] },
  { appid: 1309, name: "Dungeon Tides", released: 2023, hoursAgo: 2250, minutes: 410, motif: "sea", palette: ["#03121a", "#1d7d8f", "#c9fbff", "#0e4652", "#082a33", "#020c10"] },
);

// Bought recently but never played: they show up near the top of the library, not in the recent row.
GAMES.push(
  { appid: 1201, name: "Moonlit Forge", hoursAgo: null, minutes: 0, motif: "mountains", serif: true, palette: ["#0d0a1f", "#4b3a8f", "#d9c8ff", "#2e2361", "#1b1440", "#0b0820"] },
  { appid: 1202, name: "Echo Valley", hoursAgo: null, minutes: 0, motif: "forest", palette: ["#08160f", "#2f8a5b", "#d8ffe9", "#1d5a3b", "#113524", "#06150d"] },
  { appid: 1203, name: "Ruin Runner", hoursAgo: null, minutes: 0, motif: "city", palette: ["#160b05", "#b4532a", "#ffd9a8", "#5e2a12", "#36170a", "#170904"] },
);

// More made-up games so the grid fills up: colours from a hue, motifs in turn.
const MORE = [
  "Velvet Static", "Rune Harbor", "Clockwork Bloom", "Quiet Orbit", "Salt and Ash", "Lantern Bay",
  "Hex Garden", "Polar Echo", "Copper Coast", "Wild Meridian", "Night Market", "Amber Signal",
  "Drift Valley", "Hollow Sun", "Paper Moons", "Signal Fire", "Tin Soldiers", "Coral Deep",
];
const MOTIFS = ["mountains", "city", "sea", "forest", "planet"];
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
MORE.forEach((name, i) => {
  const h = (i * 47 + 20) % 360;
  GAMES.push({
    appid: 1100 + i,
    name,
    hoursAgo: 2500 + i * 400,
    minutes: 300 + i * 90,
    motif: MOTIFS[i % MOTIFS.length],
    serif: i % 3 === 0,
    palette: [hsl(h, 55, 8), hsl(h, 60, 42), hsl((h + 40) % 360, 95, 80), hsl(h, 45, 26), hsl(h, 50, 16), hsl(h, 55, 7)],
    // One game with no box art at all, to show the wide-art fallback.
    ...(name === "Night Market" ? { noPortrait: true } : {}),
  });
});

// The four design looks. Each one starts from an idea, and every choice follows from it
// (full specs with the reasoning: references/looks/<id>.md).
//
//   studio     Broadcast Set   the film is a calm TV studio: light pools, a set you travel across, lower-third bars
//   workbook   Workbook        the film is an exercise book: graph paper, blue ink, a highlighter that marks the spoken word
//   poster     Swiss Poster    every scene is a printed poster: colour blocks, huge type, hard block wipes
//   blueprint  Blueprint       the film is a technical drawing being drafted: lines that draw, callouts, a detail circle
//
// The member's brand (brand-kit or brand.json) replaces the roles named in `brand`; type, layout and motion stay.
// Hebrew faces follow the house rule: display = Suez One / Karantina / Secular One, text = Heebo / Rubik (never Assistant).
export const LOOKS = {
  studio: {
    name: "Broadcast Set",
    idea: "A calm TV studio set. Each scene is a new station on the set: the camera trucks sideways, the light pool follows the presenter, information arrives as lower-third bars.",
    best: "explainers, product and company videos, anything with a presenter",
    palette: { bg: "#0B2A2A", bg2: "#14504A", pool: "#2E7A6E", ink: "#F3EEE4", accent: "#F2B33D", muted: "#A9C3BD", line: "#F3EEE4", panel: "rgba(6,22,22,.55)" },
    fonts: { he: { display: "Secular One", body: "Heebo" }, en: { display: "Archivo", body: "Inter" } },
    weights: { display: 800, body: 400, strong: 600 },
    radius: 6,
    music: "Warm modern documentary underscore: soft felt piano ostinato, muted electric bass, light brushed percussion, 96 BPM, calm and confident.",
    brand: { accent: "accent", dark: "bg" },
  },
  workbook: {
    name: "Workbook",
    idea: "An exercise book open on the desk. Graph paper and a red margin, headlines in blue ballpoint ink, a yellow highlighter that marks each word as it is said, red pen ticks.",
    best: "e-learning lessons, courses, quizzes, onboarding for beginners",
    palette: { bg: "#F4F6F1", bg2: "#E9EEF2", grid: "#8FB0D8", margin: "#E0574C", ink: "#1C2E6A", text: "#22262E", accent: "#D8402F", muted: "#5B6472", highlight: "#FFE14D" },
    fonts: { he: { display: "Suez One", body: "Rubik" }, en: { display: "Young Serif", body: "Rubik" } },
    weights: { display: 400, body: 400, strong: 500 },
    radius: 14,
    music: "Light acoustic study music: fingerpicked nylon guitar, soft glockenspiel accents, upright bass, 100 BPM, friendly and focused.",
    brand: { accent: "accent", dark: "ink" },
  },
  poster: {
    name: "Swiss Poster",
    idea: "Every scene is a printed poster pasted over the last one: flat colour blocks, very large type, a halftone shadow, the presenter printed in black and white on a colour block.",
    best: "short social explainers, launches, onboarding highlights",
    palette: { bg: "#F1EDE4", bg2: "#E8432C", bg3: "#151313", ink: "#151313", inkOn2: "#FFFFFF", accent: "#E8432C", rare: "#2343D6", muted: "#4A4440" },
    fonts: { he: { display: "Karantina", body: "Rubik" }, en: { display: "Anton", body: "Archivo" } },
    weights: { display: 700, body: 500, strong: 700 },
    radius: 0,
    music: "Punchy minimal electronic pop: tight kick and clap, plucked synth bass, short stabs, 118 BPM, bright and fast.",
    brand: { accent: "bg2", dark: "bg3" },
  },
  blueprint: {
    name: "Blueprint",
    idea: "A technical drawing being drafted. Prussian-blue paper with a fine grid, white lines that draw themselves, labels on leader lines, and the presenter as a numbered detail circle.",
    best: "AI and tech topics, developer onboarding, how a system works",
    palette: { bg: "#0C3A66", bg2: "#0A2F55", ink: "#E8F1FF", line: "#CFE2FF", accent: "#FF9A3C", muted: "#9FBBDD" },
    fonts: { he: { display: "Secular One", body: "Heebo" }, en: { display: "Space Grotesk", body: "IBM Plex Sans" } },
    weights: { display: 700, body: 400, strong: 600 },
    radius: 2,
    music: "Precise minimal electronica: pulsing analog arpeggio, soft sub bass, clean hi-hats, 110 BPM, curious and focused.",
    brand: { accent: "accent", dark: "bg" },
  },
};

export const LOOK_IDS = Object.keys(LOOKS);

// Looks from the first version, so old spec.json files keep working after `git pull`.
export const LOOK_ALIASES = { clean: "studio", night: "blueprint", classroom: "workbook", bold: "poster" };
export function resolveLookId(id) {
  const k = String(id || "studio").toLowerCase();
  if (LOOKS[k]) return k;
  if (LOOK_ALIASES[k]) return LOOK_ALIASES[k];
  throw new Error(`unknown look "${id}". Looks: ${LOOK_IDS.join(", ")}`);
}

// Words the scenes print themselves, per language.
export const UI = {
  he: { chapter: "פרק", summary: "סיכום", quiz: "שאלה", step: "שלב", answer: "התשובה", of: "מתוך", detail: "פרט" },
  en: { chapter: "Chapter", summary: "Summary", quiz: "Quick check", step: "Step", answer: "Answer", of: "of", detail: "Detail" },
};
export const RTL_LANGS = ["he", "ar", "fa", "ur", "yi"];

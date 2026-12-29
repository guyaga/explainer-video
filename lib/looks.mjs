// The design looks a member picks from. Each look sets typography, shapes and motion.
// The member's brand (brand-kit or brand.json) replaces the look's colours and logo; the look's
// layout, type scale and motion stay. Fonts are Google Fonts that carry Hebrew where Hebrew is needed.
export const LOOKS = {
  clean: {
    name: "Clean Studio",
    blurb: "Light, calm, editorial. Big bold type, thin rules, one accent colour. Fits almost any brand.",
    best: "explainers, product and company videos",
    palette: { bg: "#F6F4EF", surface: "#FFFFFF", ink: "#141414", accent: "#2B59FF", muted: "#6B6B6B" },
    fonts: { he: { display: "Heebo", body: "Heebo" }, en: { display: "Inter", body: "Inter" } },
    weights: { display: 800, body: 400 },
    radius: 4,
    motion: "rise",
  },
  night: {
    name: "Night Lab",
    blurb: "Dark tech. Fine grid, mono labels, lines that draw themselves. Feels like a product launch.",
    best: "AI and tech topics, developer onboarding",
    palette: { bg: "#0D0F14", surface: "#161A22", ink: "#EEF1F6", accent: "#3DDC97", muted: "#8A93A3" },
    fonts: { he: { display: "Rubik", body: "Rubik" }, en: { display: "Space Grotesk", body: "Space Grotesk" } },
    mono: "JetBrains Mono",
    weights: { display: 700, body: 400 },
    radius: 10,
    motion: "draw",
  },
  classroom: {
    name: "Classroom",
    blurb: "Warm paper, rounded cards, a marker highlight on the key word. Friendly and clear.",
    best: "e-learning lessons, courses, quizzes",
    palette: { bg: "#FBF6EC", surface: "#FFFFFF", ink: "#23303B", accent: "#FF7A45", muted: "#6E7781", highlight: "#FFE07A" },
    fonts: { he: { display: "Assistant", body: "Assistant" }, en: { display: "Nunito", body: "Nunito" } },
    weights: { display: 800, body: 500 },
    radius: 28,
    motion: "pop",
  },
  bold: {
    name: "Bold Poster",
    blurb: "Loud colour blocks, huge type, hard cuts. Every scene is a poster. Grabs attention fast.",
    best: "short social explainers, launches, onboarding highlights",
    palette: { bg: "#FF4D2E", surface: "#111111", ink: "#111111", accent: "#FFFFFF", muted: "#3A3A3A", alt: "#FFD23F" },
    fonts: { he: { display: "Rubik", body: "Rubik" }, en: { display: "Archivo", body: "Archivo" } },
    weights: { display: 900, body: 500 },
    radius: 0,
    motion: "punch",
  },
};

export const LOOK_IDS = Object.keys(LOOKS);

// Words the scenes print themselves (kicker labels), per language.
export const UI = {
  he: { chapter: "פרק", summary: "סיכום", quiz: "שאלה", step: "שלב", answer: "התשובה", of: "מתוך" },
  en: { chapter: "Chapter", summary: "Summary", quiz: "Quick check", step: "Step", answer: "Answer", of: "of" },
};
export const RTL_LANGS = ["he", "ar", "fa", "ur", "yi"];

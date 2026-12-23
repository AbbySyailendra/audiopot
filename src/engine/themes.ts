import type {
  AspectRatioId,
  ColorThemeId,
  LyricFontId,
  LyricStyleId,
  VisualPresetId,
} from "../types/studio";

export interface ThemePalette {
  id: ColorThemeId;
  label: string;
  bg: string;
  bgSecondary: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  mutedText: string;
}

export const COLOR_THEMES: Record<ColorThemeId, ThemePalette> = {
  cobalt: {
    id: "cobalt",
    label: "Cobalt Studio",
    bg: "#070B14",
    bgSecondary: "#0E172A",
    primary: "#3B82F6",
    secondary: "#60A5FA",
    accent: "#93C5FD",
    text: "#F8FAFC",
    mutedText: "rgba(226, 232, 240, 0.44)",
  },
  amber: {
    id: "amber",
    label: "Senja Amber",
    bg: "#0C0907",
    bgSecondary: "#1C140E",
    primary: "#F59E0B",
    secondary: "#FB923C",
    accent: "#FDE68A",
    text: "#FFFBEB",
    mutedText: "rgba(254, 243, 199, 0.44)",
  },
  emerald: {
    id: "emerald",
    label: "Aurora Zamrud",
    bg: "#050D0B",
    bgSecondary: "#0C1F1A",
    primary: "#10B981",
    secondary: "#34D399",
    accent: "#A7F3D0",
    text: "#ECFDF5",
    mutedText: "rgba(209, 250, 229, 0.42)",
  },
  crimson: {
    id: "crimson",
    label: "Panggung Merah",
    bg: "#0D0609",
    bgSecondary: "#1F0D14",
    primary: "#F43F5E",
    secondary: "#FB7185",
    accent: "#FECDD3",
    text: "#FFF1F2",
    mutedText: "rgba(255, 228, 230, 0.42)",
  },
  monochrome: {
    id: "monochrome",
    label: "Editorial Noir",
    bg: "#08090B",
    bgSecondary: "#16181D",
    primary: "#F4F6FA",
    secondary: "#CBD5E1",
    accent: "#FFFFFF",
    text: "#FFFFFF",
    mutedText: "rgba(241, 245, 249, 0.38)",
  },
};

export const ASPECT_DIMENSIONS: Record<
  AspectRatioId,
  { width: number; height: number; label: string; sublabel: string }
> = {
  "16:9": { width: 1280, height: 720, label: "16:9", sublabel: "YouTube / Lanskap" },
  "9:16": { width: 720, height: 1280, label: "9:16", sublabel: "TikTok / Reels" },
  "1:1": { width: 1080, height: 1080, label: "1:1", sublabel: "Feed Persegi" },
};

export const VISUAL_PRESETS: Array<{
  id: VisualPresetId;
  name: string;
  description: string;
}> = [
  {
    id: "aurora",
    name: "Aurora Kinetik",
    description: "Pita cahaya organik & partikel lembut mengikuti bass",
  },
  {
    id: "spectrum",
    name: "Spektrum Horizon",
    description: "Gelombang frekuensi & cincin kejut di tengah panggung",
  },
  {
    id: "starlight",
    name: "Lorong Bintang",
    description: "Bintang 3D & kisi perspektif melaju mengikuti energi lagu",
  },
  {
    id: "vinyl",
    name: "Vinyl Noir",
    description: "Piringan hitam berputar dengan sampul album & sorotan hangat",
  },
  {
    id: "prism",
    name: "Prisma Geometri",
    description: "Poligon bercahaya yang berputar & berdenyut saat beat masuk",
  },
];

export const LYRIC_STYLES: Array<{
  id: LyricStyleId;
  name: string;
  description: string;
}> = [
  {
    id: "karaoke",
    name: "Sapuan Karaoke",
    description: "Sorotan warna mengalir kata demi kata sesuai nyanyian",
  },
  {
    id: "scroll",
    name: "Fokus Gulir",
    description: "Baris lirik bergulir vertikal dengan baris aktif tajam",
  },
  {
    id: "kinetic",
    name: "Hentakan Beat",
    description: "Tipografi besar di tengah yang memantul mengikuti ketukan",
  },
  {
    id: "subtitle",
    name: "Subtitle Sinematik",
    description: "Teks bersih di bawah layar agar animasi visual tampil penuh",
  },
  {
    id: "typewriter",
    name: "Mesin Ketik",
    description: "Huruf muncul satu per satu dengan kursor berkedip ritmis",
  },
  {
    id: "glasscard",
    name: "Kartu Kaca",
    description: "Panel kaca buram elegan membingkai baris aktif & berikutnya",
  },
  {
    id: "staggered",
    name: "Ganda Kontras",
    description: "Baris aktif dan berikutnya tampil asimetris atas-bawah",
  },
  {
    id: "glow",
    name: "Pendar Panggung",
    description: "Teks bercahaya berlapis dengan gema lembut mengikuti bass",
  },
  {
    id: "shorts",
    name: "Caption Shorts",
    description: "Teks tebal kontras di safe zone, kata aktif & kata kunci disorot",
  },
];

export const LYRIC_FONTS: Array<{
  id: LyricFontId;
  label: string;
  fontFamily: string;
}> = [
  { id: "display", label: "Modern Sans", fontFamily: '"Plus Jakarta Sans", sans-serif' },
  { id: "editorial", label: "Editorial Serif", fontFamily: '"Playfair Display", Georgia, serif' },
  { id: "condensed", label: "Stage Condensed", fontFamily: '"Oswald", sans-serif' },
];

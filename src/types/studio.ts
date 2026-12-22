export interface LyricWord {
  word: string;
  startTime: number;
  endTime: number;
}

export interface LyricLine {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  section?: string;
  words?: LyricWord[];
}

export type VisualPresetId =
  | "aurora"
  | "spectrum"
  | "starlight"
  | "vinyl"
  | "prism";

export type LyricStyleId =
  | "karaoke"
  | "scroll"
  | "kinetic"
  | "subtitle"
  | "typewriter"
  | "glasscard"
  | "staggered"
  | "glow";

export type AspectRatioId = "16:9" | "9:16" | "1:1";

export type ColorThemeId =
  | "cobalt"
  | "amber"
  | "emerald"
  | "crimson"
  | "monochrome";

export type LyricFontId = "display" | "editorial" | "condensed";

export interface VisualConfig {
  visualPreset: VisualPresetId;
  lyricStyle: LyricStyleId;
  aspectRatio: AspectRatioId;
  colorTheme: ColorThemeId;
  lyricFont: LyricFontId;
  songTitle: string;
  artistName: string;
  coverArtUrl: string | null;
  backgroundImageUrl: string | null;
  backgroundOverlayOpacity: number; // 0 to 0.85
  backgroundBlur: number; // 0 to 24 px
  showTitleCard: boolean;
  showSpectrum: boolean;
  particleIntensity: number; // 0 to 1
  lyricSizeScale: number; // 0.75 to 1.35
}

export interface TranscriptionResult {
  detectedLanguage: string;
  mood: string;
  estimatedBpm: number;
  lines: LyricLine[];
}


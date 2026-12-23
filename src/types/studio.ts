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

export type ClipSfxType = "impact" | "whoosh" | "pop" | "ding" | "riser" | "click";
export type ClipBgmMode = "none" | "ambient";

export interface ClipSceneCue {
  start: number;
  end: number;
  cue: string;
  label: string;
}

export interface ClipSubtitleCue {
  start: number;
  end: number;
  words: string[];
}

export interface ClipSfxEvent {
  time: number;
  sfx: ClipSfxType;
  volume: number;
}

export interface ClipCandidate {
  id: string;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  hookScore: number;
  contentScore: number;
  viralityScore: number;
  totalScore: number;
  reason: string;
  sceneCues: ClipSceneCue[];
  subtitles: ClipSubtitleCue[];
  sfxEvents: ClipSfxEvent[];
}

export interface ClipperAnalyzeResult {
  videoId: string;
  sourceUrl: string;
  title: string;
  channel: string;
  durationSec: number;
  transcriptSource: "youtube_captions" | "gemini_asr";
  captionLanguage: string;
  candidates: ClipCandidate[];
}

export interface ClipQaReport {
  codec: string;
  sampleRate: number;
  channels: number;
  durationSec: number;
  maxVolumeDb: number | null;
  meanVolumeDb: number | null;
  silenceCount: number;
  passed: boolean;
}

export interface ClipTimelineJson {
  job_id: string;
  source_url: string;
  clip_range: {
    start_sec: number;
    end_sec: number;
    duration_sec: number;
  };
  bgm_mode: ClipBgmMode;
  audio_output: {
    path: string;
    codec: string;
    sample_rate: number;
    bitrate: string;
  };
  scene_cues: ClipSceneCue[];
  subtitles: ClipSubtitleCue[];
  sfx_events: ClipSfxEvent[];
}

export interface ClipExportInfo {
  clipId: string;
  title: string;
  fileName: string;
  mp3Url: string;
  jsonUrl: string;
  sizeBytes: number;
  qa: ClipQaReport;
  sfxCount: number;
  bgmMode: ClipBgmMode;
}

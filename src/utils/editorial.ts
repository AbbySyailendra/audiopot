import type {
  BrandKit,
  EditorialConfig,
  LyricLine,
  TimelineSegment,
} from "../types/studio";
import { buildWordsForLine } from "./lrcParser";

const BRAND_STORAGE_KEY = "audiopot.brandKit.v1";
export const NARRATION_LINE_PREFIX = "narr-";

export const DEFAULT_BRAND: BrandKit = {
  channelName: "",
  tagline: "",
  logoDataUrl: null,
  hookSeconds: 3,
  hookStyle: "headline",
  playSting: true,
};

export function loadBrandKit(): BrandKit {
  try {
    const raw = window.localStorage.getItem(BRAND_STORAGE_KEY);
    if (!raw) return DEFAULT_BRAND;
    const parsed = JSON.parse(raw) as Partial<BrandKit>;
    return { ...DEFAULT_BRAND, ...parsed };
  } catch {
    return DEFAULT_BRAND;
  }
}

export function saveBrandKit(brand: BrandKit) {
  try {
    window.localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(brand));
  } catch {
    // Penyimpanan penuh (mis. logo terlalu besar): brand tetap aktif untuk sesi ini.
  }
}

export function createEditorialConfig(brand: BrandKit): EditorialConfig {
  return {
    enabled: true,
    speakerName: "",
    kajianTitle: "",
    sourceLabel: "",
    sourceUrl: "",
    hookText: "",
    introScript: "",
    outroScript: "",
    keyPoints: [],
    dalils: [],
    brand,
    segments: [],
    brollImages: [],
    brollIntervalSec: 4,
    highlightWords: "",
  };
}

export function isNarrationLine(line: LyricLine): boolean {
  return line.id.startsWith(NARRATION_LINE_PREFIX);
}

export function shiftLines(lines: LyricLine[], delta: number): LyricLine[] {
  if (Math.abs(delta) < 0.001) return lines;
  return lines.map((line) => {
    const startTime = Number(Math.max(0, line.startTime + delta).toFixed(2));
    const endTime = Number(Math.max(startTime + 0.25, line.endTime + delta).toFixed(2));
    return { ...line, startTime, endTime, words: buildWordsForLine(line.text, startTime, endTime) };
  });
}

function chunkScript(script: string, wordsPerChunk = 7): string[] {
  const chunks: string[] = [];
  script
    .split(/(?<=[.!?…])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((sentence) => {
      const words = sentence.split(/\s+/);
      for (let i = 0; i < words.length; i += wordsPerChunk) {
        // Hindari sisa 1-2 kata menggantung sendirian di layar.
        const remaining = words.length - i;
        const take = remaining <= wordsPerChunk + 2 ? remaining : wordsPerChunk;
        chunks.push(words.slice(i, i + take).join(" "));
        if (take !== wordsPerChunk) break;
      }
    });
  return chunks;
}

/** Teks narasi di layar: naskah dibagi rata sepanjang durasi rekaman narasi. */
export function buildNarrationLines(
  segments: TimelineSegment[],
  introScript: string,
  outroScript: string
): LyricLine[] {
  const lines: LyricLine[] = [];
  segments.forEach((seg) => {
    if (seg.kind === "clip") return;
    const chunks = chunkScript(seg.kind === "intro" ? introScript : outroScript);
    if (chunks.length === 0) return;
    const start = seg.start + 0.15;
    const span = Math.max(0.5, seg.end - seg.start - 0.5);
    const totalChars = chunks.reduce((sum, c) => sum + c.length, 0);
    let cursor = start;
    chunks.forEach((text, idx) => {
      const dur = span * (text.length / totalChars);
      const startTime = Number(cursor.toFixed(2));
      const endTime = Number((cursor + dur).toFixed(2));
      cursor += dur;
      lines.push({
        id: `${NARRATION_LINE_PREFIX}${seg.kind}-${idx}`,
        startTime,
        endTime,
        text,
        section: seg.kind === "intro" ? "Narasi Pembuka" : "Narasi Penutup",
        words: buildWordsForLine(text, startTime, endTime),
      });
    });
  });
  return lines;
}

export function narrationSeconds(segments: TimelineSegment[]): number {
  return segments
    .filter((s) => s.kind !== "clip")
    .reduce((sum, s) => sum + (s.end - s.start), 0);
}

export interface ReadinessItem {
  id: string;
  label: string;
  done: boolean;
  hint: string;
}

/** Daftar periksa internal Audiopot — bukan ambang resmi dari YouTube. */
export function computeReadiness(
  ed: EditorialConfig,
  totalDuration: number,
  isShorts: boolean
): ReadinessItem[] {
  const narr = narrationSeconds(ed.segments);
  const share = totalDuration > 0 ? narr / totalDuration : 0;
  const shortsItems: ReadinessItem[] = isShorts
    ? [
        {
          id: "duration",
          label: "Durasi 25–45 detik",
          done: totalDuration >= 25 && totalDuration <= 45,
          hint:
            totalDuration > 0
              ? `Sekarang ${totalDuration.toFixed(0)} dtk (setelah trim). Pola: 1 premis → 1–2 poin → 1 penutup.`
              : "Pola: 1 premis → 1–2 poin → 1 penutup.",
        },
      ]
    : [];
  return [
    ...shortsItems,
    {
      id: "narration",
      label: "Narasi suara sendiri",
      done: narr >= 8,
      hint:
        narr > 0
          ? `${narr.toFixed(0)} dtk narasi (${Math.round(share * 100)}% durasi). Makin besar porsi Anda, makin kuat.`
          : "Rekam pembuka dan/atau penutup dengan suara Anda.",
    },
    {
      id: "hook",
      label: "Hook pembuka",
      done: ed.hookText.trim().length >= 8,
      hint: "Pertanyaan sehari-hari atau pernyataan kontras, tampil 2–3 detik pertama.",
    },
    {
      id: "context",
      label: "Konteks kajian",
      done: Boolean(ed.speakerName.trim() && ed.kajianTitle.trim()),
      hint: "Siapa pembicaranya dan apa tema kajiannya.",
    },
    {
      id: "points",
      label: isShorts ? "Poin kunci (1–2)" : "Poin kunci (min. 2)",
      done: ed.keyPoints.filter((k) => k.text.trim()).length >= (isShorts ? 1 : 2),
      hint: "Ringkasan Anda sendiri yang muncul saat topik dibahas.",
    },
    {
      id: "visual",
      label: "Visual berlapis",
      done: ed.brollImages.length >= 2,
      hint: "Minimal 2 gambar B-roll agar tampilan berganti tiap 3–6 detik.",
    },
    {
      id: "source",
      label: "Atribusi sumber",
      done: Boolean(ed.sourceLabel.trim()),
      hint: "Nama kanal/judul ceramah asli. Tetap minta izin pemilik konten.",
    },
    {
      id: "brand",
      label: "Identitas kanal",
      done: Boolean(ed.brand.channelName.trim()),
      hint: "Nama kanal (dan logo) yang sama di setiap video.",
    },
  ];
}

export function buildVideoDescription(ed: EditorialConfig, clipTitle: string): string {
  const parts: string[] = [];
  const title = ed.kajianTitle.trim() || clipTitle.trim();
  if (ed.hookText.trim()) parts.push(ed.hookText.trim());
  if (title) {
    parts.push(
      ed.speakerName.trim() ? `${title} — bersama ${ed.speakerName.trim()}` : title
    );
  }
  const points = ed.keyPoints.filter((k) => k.text.trim());
  if (points.length > 0) {
    parts.push(["Poin yang dibahas:", ...points.map((k, i) => `${i + 1}. ${k.text.trim()}`)].join("\n"));
  }
  const refs = ed.dalils.filter((d) => d.verified && d.reference.trim());
  if (refs.length > 0) {
    parts.push(["Rujukan:", ...refs.map((d) => `- ${d.reference.trim()}`)].join("\n"));
  }
  if (ed.sourceLabel.trim() || ed.sourceUrl.trim()) {
    parts.push(
      [
        "Sumber ceramah asli:",
        ed.sourceLabel.trim(),
        ed.sourceUrl.trim(),
        "Narasi pengantar, ringkasan, dan penyuntingan oleh " +
          (ed.brand.channelName.trim() || "kanal ini") +
          ".",
      ]
        .filter(Boolean)
        .join("\n")
    );
  }
  return parts.join("\n\n");
}

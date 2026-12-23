import "dotenv/config";
import express from "express";
import fs from "fs/promises";
import { createWriteStream, existsSync, readdirSync } from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { pipeline } from "stream/promises";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { Ytdl, Quality, parseVideoId, CaptionFormat, type CaptionTrack } from "@distube/ytdl-core";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

/**
 * Pastikan ffmpeg/ffprobe terjangkau lewat PATH proses ini.
 * Di Windows, PATH yang diubah installer (winget) baru terbaca oleh terminal
 * yang dibuka setelahnya, sehingga server bisa gagal dengan "spawn ffmpeg ENOENT"
 * walau ffmpeg sudah terpasang. Di sini foldernya dicari lalu ditambahkan ke PATH.
 */
function ensureFfmpegOnPath(): void {
  const exe = process.platform === "win32" ? ".exe" : "";
  const hasBoth = (dir: string) =>
    existsSync(path.join(dir, `ffmpeg${exe}`)) && existsSync(path.join(dir, `ffprobe${exe}`));

  const pathDirs = (process.env.PATH || "").split(path.delimiter).filter(Boolean);
  if (pathDirs.some(hasBoth)) return;

  const candidates: string[] = [];
  const custom = (process.env.FFMPEG_PATH || "").trim();
  if (custom) candidates.push(custom.toLowerCase().endsWith(".exe") ? path.dirname(custom) : custom);

  if (process.platform === "win32") {
    candidates.push(
      "C:\\ffmpeg\\bin",
      "D:\\ffmpeg\\bin",
      path.join(process.env.ProgramFiles || "C:\\Program Files", "ffmpeg", "bin"),
      path.resolve(__dirname, "..", "..", "bin", "ffmpeg"),
      path.resolve(__dirname, "..", "..", "bin", "ffmpeg", "bin"),
    );
    const localAppData = process.env.LOCALAPPDATA;
    if (localAppData) {
      candidates.push(path.join(localAppData, "Microsoft", "WinGet", "Links"));
      const pkgRoot = path.join(localAppData, "Microsoft", "WinGet", "Packages");
      try {
        for (const pkg of readdirSync(pkgRoot)) {
          if (!/ffmpeg/i.test(pkg)) continue;
          const pkgDir = path.join(pkgRoot, pkg);
          for (const sub of readdirSync(pkgDir)) {
            candidates.push(path.join(pkgDir, sub, "bin"));
          }
        }
      } catch {
        // folder WinGet tidak ada - abaikan
      }
    }
  }

  const found = candidates.find(hasBoth);
  if (found) {
    process.env.PATH = `${found}${path.delimiter}${process.env.PATH || ""}`;
    console.log(`[ffmpeg] Tidak ada di PATH, memakai: ${found}`);
  } else {
    console.warn(
      "[ffmpeg] ffmpeg/ffprobe tidak ditemukan. Jalankan install.bat, atau set FFMPEG_PATH di .env ke folder bin ffmpeg.",
    );
  }
}

ensureFfmpegOnPath();

function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return Boolean(key && key !== "MY_GEMINI_API_KEY");
}

function hasConfiguredClaudeKey(): boolean {
  const key = (process.env.ANTHROPIC_API_KEY || "").trim();
  return Boolean(key && key !== "MY_ANTHROPIC_API_KEY");
}

function getGeminiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  return {
    ai: new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    }),
    audioAi: new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    }),
  };
}

interface RawLyricLine {
  startTime: number;
  endTime: number;
  text: string;
  section?: string;
}

interface TranscribePayload {
  audioBase64?: string;
  mimeType?: string;
  fileName?: string;
  durationSec?: number;
  languageHint?: string;
  knownLyrics?: string;
  engine?: "gemini" | "claude";
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

const ALLOWED_YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
]);

function parseAllowedYouTubeUrl(rawInput: string): { videoId: string; canonicalUrl: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  if (!ALLOWED_YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) {
    return null;
  }
  const videoId = parseVideoId(parsed.toString());
  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return null;
  }
  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

function sanitizeDownloadTitle(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[\r\n\t\x00-\x1f\x7f]/g, " ")
    .replace(/[<>:"/\\|?*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

type ClipSfxType = "impact" | "whoosh" | "pop" | "ding" | "riser" | "click";
const ALLOWED_SFX_SET = new Set<ClipSfxType>([
  "impact",
  "whoosh",
  "pop",
  "ding",
  "riser",
  "click",
]);

interface ClipSceneCueInput {
  start: number;
  end: number;
  cue: string;
  label: string;
}

interface ClipSfxEventInput {
  time: number;
  sfx: ClipSfxType;
  volume: number;
}

interface ClipSubtitleCue {
  start: number;
  end: number;
  words: string[];
}

function chooseBestCaptionTrack(tracks: readonly CaptionTrack[]): CaptionTrack | null {
  if (!tracks || tracks.length === 0) return null;
  const pick = (pred: (t: CaptionTrack) => boolean) => tracks.find(pred);
  return (
    pick((t) => /^id(-|$)/i.test(t.languageCode) && !t.isAutoGenerated) ||
    pick((t) => /^id(-|$)/i.test(t.languageCode)) ||
    pick((t) => /^en(-|$)/i.test(t.languageCode) && !t.isAutoGenerated) ||
    pick((t) => /^en(-|$)/i.test(t.languageCode)) ||
    pick((t) => t.isDefault) ||
    pick((t) => !t.isAutoGenerated) ||
    tracks[0]
  );
}

function cleanCaptionText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\[(?:music|musik|applause|laughter|tepuk tangan|tertawa)\]/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function parseJson3Captions(rawJson: string): TranscriptSegment[] {
  const data = JSON.parse(rawJson) as {
    events?: Array<{
      tStartMs?: number;
      dDurationMs?: number;
      segs?: Array<{ utf8?: string }>;
    }>;
  };
  const segments: TranscriptSegment[] = [];
  for (const ev of data.events || []) {
    if (!ev.segs || typeof ev.tStartMs !== "number") continue;
    const text = cleanCaptionText(ev.segs.map((s) => s.utf8 || "").join(""));
    if (!text) continue;
    const start = Math.max(0, ev.tStartMs / 1000);
    const dur = typeof ev.dDurationMs === "number" && ev.dDurationMs > 0 ? ev.dDurationMs / 1000 : 2.5;
    segments.push({
      start: Number(start.toFixed(2)),
      end: Number((start + dur).toFixed(2)),
      text,
    });
  }
  return mergeSequentialSegments(segments);
}

function parseVttTimestamp(raw: string): number {
  const parts = raw.trim().replace(",", ".").split(":");
  if (parts.length === 3) {
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  }
  if (parts.length === 2) {
    return Number(parts[0]) * 60 + Number(parts[1]);
  }
  return Number(raw) || 0;
}

function parseVttCaptions(rawVtt: string): TranscriptSegment[] {
  const blocks = rawVtt.replace(/\r/g, "").split(/\n\n+/);
  const segments: TranscriptSegment[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx === -1) continue;
    const [rawStart, rawEndPart] = lines[timeIdx].split("-->");
    const rawEnd = (rawEndPart || "").trim().split(/\s+/)[0];
    const start = parseVttTimestamp(rawStart);
    const end = parseVttTimestamp(rawEnd);
    const text = cleanCaptionText(lines.slice(timeIdx + 1).join(" "));
    if (!text || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    segments.push({
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text,
    });
  }
  return mergeSequentialSegments(segments);
}

function mergeSequentialSegments(raw: TranscriptSegment[]): TranscriptSegment[] {
  const out: TranscriptSegment[] = [];
  for (const seg of raw) {
    const prev = out[out.length - 1];
    if (prev && prev.text === seg.text && seg.start - prev.end < 0.8) {
      prev.end = Math.max(prev.end, seg.end);
      continue;
    }
    if (prev && seg.start < prev.end && prev.end - seg.start > 0.15) {
      // Remove duplicate rolling auto-caption overlap if prev text is a prefix
      if (seg.text.startsWith(prev.text) && seg.text.length > prev.text.length) {
        prev.text = seg.text;
        prev.end = Math.max(prev.end, seg.end);
        continue;
      }
      prev.end = Math.max(prev.start + 0.15, Number(seg.start.toFixed(2)));
    }
    out.push({ ...seg });
  }
  return out;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function buildKineticSubtitlesFromTranscript(
  segments: TranscriptSegment[],
  startSec: number,
  endSec: number
): ClipSubtitleCue[] {
  const duration = Math.max(1, endSec - startSec);
  const overlapping = segments.filter((s) => s.end > startSec && s.start < endSec);
  const cues: ClipSubtitleCue[] = [];

  for (const seg of overlapping) {
    const words = seg.text.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    const relStart = Math.max(0, seg.start - startSec);
    const relEnd = Math.min(duration, Math.max(relStart + 0.35, seg.end - startSec));
    const span = Math.max(0.25, relEnd - relStart);

    // Split faithfully into 2-4 word kinetic subtitle chunks
    const chunkSize = words.length <= 4 ? words.length : words.length <= 6 ? 3 : 3;
    const chunks: string[][] = [];
    for (let i = 0; i < words.length; i += chunkSize) {
      chunks.push(words.slice(i, i + chunkSize));
    }
    if (chunks.length > 1 && chunks[chunks.length - 1].length === 1) {
      const lastWord = chunks.pop()![0];
      chunks[chunks.length - 1].push(lastWord);
    }

    const totalChars = chunks.reduce(
      (sum, chunk) => sum + chunk.reduce((wSum, w) => wSum + Math.max(1, w.length), 0),
      0
    );
    let cursor = relStart;
    for (let i = 0; i < chunks.length; i++) {
      const chunkChars = chunks[i].reduce((wSum, w) => wSum + Math.max(1, w.length), 0);
      const chunkDur = span * (chunkChars / Math.max(1, totalChars));
      const cStart = Number(cursor.toFixed(2));
      const cEnd = Number(
        (i === chunks.length - 1 ? relEnd : Math.min(relEnd, cursor + chunkDur)).toFixed(2)
      );
      cursor = cEnd;
      cues.push({
        start: cStart,
        end: Math.max(Number((cStart + 0.2).toFixed(2)), cEnd),
        words: chunks[i],
      });
    }
  }
  return cues;
}

function sanitizeSfxEvents(raw: unknown, durationSec: number): ClipSfxEventInput[] {
  if (!Array.isArray(raw)) return [];
  const candidates: ClipSfxEventInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const rawSfx = String(rec.sfx || "").toLowerCase().trim();
    const sfx: ClipSfxType = ALLOWED_SFX_SET.has(rawSfx as ClipSfxType)
      ? (rawSfx as ClipSfxType)
      : rawSfx === "swish"
      ? "whoosh"
      : "pop";
    const time = Number(rec.time);
    if (!Number.isFinite(time) || time < 0 || time >= durationSec - 0.1) continue;
    const rawVol = Number(rec.volume);
    const volume = Number.isFinite(rawVol) ? Math.max(0.18, Math.min(0.45, rawVol)) : 0.3;
    candidates.push({
      time: Number(time.toFixed(2)),
      sfx,
      volume: Number(volume.toFixed(2)),
    });
  }
  candidates.sort((a, b) => a.time - b.time);

  // Prevent harsh overlapping SFX at the exact same millisecond
  const spaced: ClipSfxEventInput[] = [];
  for (const ev of candidates) {
    const prev = spaced[spaced.length - 1];
    if (prev && ev.time - prev.time < 0.28) continue;
    spaced.push(ev);
    if (spaced.length >= 40) break;
  }
  return spaced;
}

function sanitizeSceneCues(raw: unknown, durationSec: number): ClipSceneCueInput[] {
  if (!Array.isArray(raw)) return [];
  const cues: ClipSceneCueInput[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const start = Math.max(0, Math.min(durationSec - 0.2, Number(rec.start) || 0));
    const end = Math.max(start + 0.5, Math.min(durationSec, Number(rec.end) || start + 4));
    const cue = String(rec.cue || "insight_point").trim().slice(0, 48) || "insight_point";
    const label = String(rec.label || "").trim().slice(0, 64).toUpperCase() || "HIGHLIGHT";
    cues.push({
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      cue,
      label,
    });
    if (cues.length >= 45) break;
  }
  return cues.sort((a, b) => a.start - b.start);
}

function buildFallbackSceneCuesAndSfx(durationSec: number, title: string): {
  sceneCues: ClipSceneCueInput[];
  sfxEvents: ClipSfxEventInput[];
} {
  const step = 4.0;
  const sceneCues: ClipSceneCueInput[] = [];
  const sfxEvents: ClipSfxEventInput[] = [
    { time: 0.12, sfx: "impact", volume: 0.32 },
  ];
  let idx = 0;
  for (let t = 0; t < durationSec - 0.5; t += step) {
    const end = Math.min(durationSec, Number((t + step).toFixed(2)));
    const isFirst = idx === 0;
    const isLast = end >= durationSec - 0.5;
    sceneCues.push({
      start: Number(t.toFixed(2)),
      end,
      cue: isFirst ? "hook_statement" : isLast ? "payoff" : idx % 2 === 0 ? "insight_point" : "story_beat",
      label: isFirst
        ? title.slice(0, 40).toUpperCase() || "HOOK PEMBUKA"
        : isLast
        ? "KESIMPULAN UTAMA"
        : `POIN #${idx + 1}`,
    });
    if (!isFirst && t > 0.5) {
      sfxEvents.push({
        time: Number(t.toFixed(2)),
        sfx: isLast ? "riser" : idx % 3 === 0 ? "ding" : idx % 2 === 0 ? "whoosh" : "pop",
        volume: isLast ? 0.28 : 0.3,
      });
    }
    idx++;
  }
  return { sceneCues, sfxEvents };
}

async function synthesizeSfxFile(sfx: ClipSfxType, outputPath: string): Promise<void> {
  let args: string[];
  switch (sfx) {
    case "impact":
      args = [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "aevalsrc=0.85*sin(2*PI*(95-55*t)*t)*exp(-7*t)+0.2*sin(2*PI*190*t)*exp(-14*t):s=48000:d=0.45",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        outputPath,
      ];
      break;
    case "whoosh":
      args = [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "anoisesrc=color=pink:amplitude=0.7:sample_rate=48000:duration=0.38",
        "-af",
        "bandpass=f=900:width_type=h:w=1400,afade=t=in:st=0:d=0.14,afade=t=out:st=0.16:d=0.22",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        outputPath,
      ];
      break;
    case "pop":
      args = [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "aevalsrc=0.7*sin(2*PI*(520-320*t)*t)*exp(-32*t):s=48000:d=0.12",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        outputPath,
      ];
      break;
    case "ding":
      args = [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "aevalsrc=(0.55*sin(2*PI*1046.5*t)+0.25*sin(2*PI*2093*t))*exp(-6*t):s=48000:d=0.6",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        outputPath,
      ];
      break;
    case "riser":
      args = [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "aevalsrc=0.35*sin(2*PI*(220+420*t*t)*t)*(t/0.9):s=48000:d=0.9",
        "-af",
        "afade=t=in:st=0:d=0.25,afade=t=out:st=0.82:d=0.08",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        outputPath,
      ];
      break;
    case "click":
    default:
      args = [
        "-y",
        "-f",
        "lavfi",
        "-i",
        "aevalsrc=0.6*sin(2*PI*1800*t)*exp(-95*t):s=48000:d=0.06",
        "-ac",
        "2",
        "-ar",
        "48000",
        "-c:a",
        "pcm_s16le",
        outputPath,
      ];
      break;
  }
  await execFileAsync("ffmpeg", args, { timeout: 20_000, maxBuffer: 2 * 1024 * 1024 });
}

async function runClipQa(mp3Path: string): Promise<{
  codec: string;
  sampleRate: number;
  channels: number;
  durationSec: number;
  maxVolumeDb: number | null;
  meanVolumeDb: number | null;
  silenceCount: number;
  passed: boolean;
}> {
  const { stdout: probeOut } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a:0",
      "-show_entries",
      "stream=codec_name,sample_rate,channels",
      "-show_entries",
      "format=duration",
      "-of",
      "json",
      mp3Path,
    ],
    { timeout: 20_000 }
  );

  const parsedProbe = JSON.parse(probeOut) as {
    streams?: Array<{ codec_name?: string; sample_rate?: string; channels?: number }>;
    format?: { duration?: string };
  };
  const stream = parsedProbe.streams?.[0] || {};
  const codec = stream.codec_name || "unknown";
  const sampleRate = Number(stream.sample_rate) || 0;
  const channels = Number(stream.channels) || 0;
  const durationSec = Number(Number(parsedProbe.format?.duration || 0).toFixed(2));

  let maxVolumeDb: number | null = null;
  let meanVolumeDb: number | null = null;
  try {
    const volRes = await execFileAsync(
      "ffmpeg",
      ["-hide_banner", "-i", mp3Path, "-af", "volumedetect", "-f", "null", "-"],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const volLog = `${volRes.stdout}\n${volRes.stderr}`;
    const maxMatch = volLog.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    const meanMatch = volLog.match(/mean_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
    if (maxMatch) maxVolumeDb = Number(maxMatch[1]);
    if (meanMatch) meanVolumeDb = Number(meanMatch[1]);
  } catch {
    // Non-fatal fallback
  }

  let silenceCount = 0;
  try {
    const silRes = await execFileAsync(
      "ffmpeg",
      ["-hide_banner", "-i", mp3Path, "-af", "silencedetect=noise=-45dB:d=2.5", "-f", "null", "-"],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const silLog = `${silRes.stdout}\n${silRes.stderr}`;
    const matches = silLog.match(/silence_end:/gi);
    silenceCount = matches ? matches.length : 0;
  } catch {
    silenceCount = 0;
  }

  const passed =
    codec === "mp3" &&
    sampleRate === 48000 &&
    durationSec > 0 &&
    (maxVolumeDb === null || maxVolumeDb < 0);

  return {
    codec,
    sampleRate,
    channels,
    durationSec,
    maxVolumeDb,
    meanVolumeDb,
    silenceCount,
    passed,
  };
}

function normalizeAudioMimeType(rawMime?: string, fileName?: string): string {
  const lower = (rawMime || "").toLowerCase().trim();
  const ext = (fileName || "").toLowerCase().split(".").pop() || "";

  if (lower.includes("m4a") || lower === "audio/mp4" || lower === "video/mp4" || ext === "m4a") {
    return "audio/mp4";
  }
  if (lower === "audio/mpeg" || lower === "audio/mp3" || lower === "audio/x-mpeg" || ext === "mp3") {
    return "audio/mp3";
  }
  if (lower.includes("wav") || ext === "wav") {
    return "audio/wav";
  }
  if (lower.includes("ogg") || ext === "ogg") {
    return "audio/ogg";
  }
  if (lower.includes("flac") || ext === "flac") {
    return "audio/flac";
  }
  if (lower.includes("aac") || ext === "aac") {
    return "audio/aac";
  }
  if (lower.includes("webm") || ext === "webm") {
    return "audio/webm";
  }
  return "audio/mp3";
}

function buildWordsForLine(text: string, startTime: number, endTime: number) {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];
  const duration = Math.max(0.2, endTime - startTime);
  const totalChars = rawWords.reduce((sum, w) => sum + Math.max(1, w.length), 0);
  let cursor = startTime;
  return rawWords.map((word, idx) => {
    const weight = Math.max(1, word.length) / totalChars;
    const wordDur = duration * weight;
    const wStart = cursor;
    const wEnd = idx === rawWords.length - 1 ? endTime : Math.min(endTime, cursor + wordDur);
    cursor = wEnd;
    return {
      word,
      startTime: Number(wStart.toFixed(2)),
      endTime: Number(wEnd.toFixed(2)),
    };
  });
}

function sanitizeLines(rawLines: RawLyricLine[], durationSec: number) {
  const maxDur = durationSec > 1 ? durationSec : 300;
  const cleaned = rawLines
    .filter((l) => l && typeof l.text === "string" && l.text.trim().length > 0)
    .map((l) => {
      const start = Math.max(0, Math.min(maxDur - 0.3, Number(l.startTime) || 0));
      const end = Math.max(start + 0.35, Math.min(maxDur, Number(l.endTime) || start + 3));
      return {
        startTime: Number(start.toFixed(2)),
        endTime: Number(end.toFixed(2)),
        text: l.text.trim(),
        section: typeof l.section === "string" ? l.section.trim() : "",
      };
    })
    .sort((a, b) => a.startTime - b.startTime);

  for (let i = 0; i < cleaned.length - 1; i++) {
    if (cleaned[i].endTime > cleaned[i + 1].startTime) {
      const midpoint = Number(((cleaned[i].endTime + cleaned[i + 1].startTime) / 2).toFixed(2));
      if (midpoint > cleaned[i].startTime + 0.25 && midpoint < cleaned[i + 1].endTime - 0.25) {
        cleaned[i].endTime = midpoint;
      } else {
        cleaned[i].endTime = Math.max(
          Number((cleaned[i].startTime + 0.25).toFixed(2)),
          cleaned[i + 1].startTime
        );
      }
    }
  }

  return cleaned.map((line, index) => ({
    id: `line-${index + 1}-${Math.round(line.startTime * 100)}`,
    startTime: line.startTime,
    endTime: line.endTime,
    text: line.text,
    section: line.section || undefined,
    words: buildWordsForLine(line.text, line.startTime, line.endTime),
  }));
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: "70mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.get("/api/transcription-config", (_req, res) => {
    res.json({
      gemini: hasConfiguredGeminiKey(),
      claude: hasConfiguredClaudeKey(),
    });
  });

  app.post("/api/youtube-mp3", async (req, res) => {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url : "";
    const validated = parseAllowedYouTubeUrl(rawUrl);
    if (!validated) {
      res.status(400).json({
        error: "URL YouTube tidak valid. Tempel tautan seperti https://www.youtube.com/watch?v=... atau https://youtu.be/...",
      });
      return;
    }

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "audiopot-yt-"));
    const inputPath = path.join(tmpDir, "source.media");
    const outputPath = path.join(tmpDir, "audio.mp3");

    try {
      const ytdl = new Ytdl({ timeoutMs: 30_000 });
      const info = await ytdl.getInfo(validated.canonicalUrl);
      const details = info.videoDetails;

      if (details.isLive || details.isUpcoming) {
        res.status(422).json({
          error: "Video siaran langsung (live) atau belum tayang belum didukung untuk diunduh ke MP3.",
        });
        return;
      }

      const maxDurationSec = 900; // 15 menit
      if (details.lengthSeconds > maxDurationSec) {
        res.status(422).json({
          error: "Durasi video YouTube terlalu panjang (maksimal 15 menit).",
        });
        return;
      }

      const rawStream = ytdl.download(info, {
        quality: Quality.HighestAudio,
        filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }],
      });

      await pipeline(rawStream, createWriteStream(inputPath));

      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-i",
          inputPath,
          "-vn",
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          "-ar",
          "44100",
          outputPath,
        ],
        { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 }
      );

      const mp3Buffer = await fs.readFile(outputPath);
      const safeTitle = sanitizeDownloadTitle(details.title || "", `youtube-${validated.videoId}`);
      const safeArtist = sanitizeDownloadTitle(details.author?.name || "", "");

      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Content-Length", String(mp3Buffer.length));
      res.setHeader("X-Audio-Title", encodeURIComponent(safeTitle));
      if (safeArtist) {
        res.setHeader("X-Audio-Artist", encodeURIComponent(safeArtist));
      }
      if (Number.isFinite(details.lengthSeconds) && details.lengthSeconds > 0) {
        res.setHeader("X-Audio-Duration", String(Math.round(details.lengthSeconds)));
      }
      res.send(mp3Buffer);
    } catch (error: unknown) {
      console.error("YouTube MP3 import error:", error);
      const rawMsg = error instanceof Error ? error.message : "";
      const isBotOrBlocked = /bot|sign in|403|forbidden|blocked|age|private|unavailable|not found/i.test(
        rawMsg
      );
      res.status(isBotOrBlocked ? 422 : 500).json({
        error: isBotOrBlocked
          ? "Video YouTube tidak dapat diunduh otomatis (kemungkinan privat, dibatasi wilayah/usia, atau terblokir proteksi YouTube). Coba tautan lain atau unggah file MP3 langsung."
          : rawMsg || "Gagal mengunduh dan mengonversi audio YouTube ke MP3.",
      });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  app.post("/api/youtube-clipper-analyze", async (req, res) => {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url : "";
    const requestedEngine = req.body?.engine === "claude" ? "claude" : "gemini";
    const validated = parseAllowedYouTubeUrl(rawUrl);
    if (!validated) {
      res.status(400).json({
        error: "URL YouTube tidak valid. Tempel tautan seperti https://www.youtube.com/watch?v=... atau https://youtu.be/...",
      });
      return;
    }

    const geminiReady = hasConfiguredGeminiKey();
    const claudeReady = hasConfiguredClaudeKey();
    if (!geminiReady && !claudeReady) {
      res.status(503).json({
        error: "GEMINI_API_KEY atau ANTHROPIC_API_KEY belum diatur di server untuk analisis Clipper AI.",
      });
      return;
    }

    const engine: "gemini" | "claude" =
      requestedEngine === "claude" && claudeReady
        ? "claude"
        : geminiReady
        ? "gemini"
        : "claude";

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "audiopot-clip-analyze-"));
    try {
      const ytdl = new Ytdl({ timeoutMs: 30_000 });
      const info = await ytdl.getInfo(validated.canonicalUrl);
      const details = info.videoDetails;

      if (details.isLive || details.isUpcoming) {
        res.status(422).json({
          error: "Video siaran langsung (live) atau belum tayang belum didukung untuk Clipper AI.",
        });
        return;
      }

      const durationSec = Number(details.lengthSeconds) || 0;
      if (durationSec > 7200) {
        res.status(422).json({
          error: "Durasi video terlalu panjang untuk dianalisis sekaligus (maksimal 2 jam).",
        });
        return;
      }

      // Module 1: Ingestion & Transcript (prefer YouTube captions, fallback Gemini ASR)
      let transcriptSegments: TranscriptSegment[] = [];
      let transcriptSource: "youtube_captions" | "gemini_asr" = "youtube_captions";
      let captionLanguage = "auto";

      const track = chooseBestCaptionTrack(info.captionTracks);
      if (track) {
        captionLanguage = track.languageCode;
        try {
          const json3Text = await ytdl.getCaptions(info, {
            lang: track.languageCode,
            format: CaptionFormat.Json3,
          });
          transcriptSegments = parseJson3Captions(json3Text);
        } catch (capErr) {
          console.warn("Json3 captions failed, trying VTT fallback:", capErr);
        }

        if (transcriptSegments.length === 0) {
          try {
            const vttText = await ytdl.getCaptions(info, {
              lang: track.languageCode,
              format: CaptionFormat.Vtt,
            });
            transcriptSegments = parseVttCaptions(vttText);
          } catch (vttErr) {
            console.warn("VTT captions fallback failed:", vttErr);
          }
        }
      }

      // Fallback ASR if YouTube has no usable captions
      if (transcriptSegments.length === 0) {
        if (!geminiReady) {
          res.status(422).json({
            error: "Video ini tidak memiliki subtitle/caption YouTube. Atur GEMINI_API_KEY agar aplikasi bisa membuat transkrip langsung dari audio.",
          });
          return;
        }
        if (durationSec > 900) {
          res.status(422).json({
            error: "Video ini tidak memiliki subtitle YouTube dan durasinya lebih dari 15 menit. Pilih video yang memiliki subtitle aktif atau durasi <= 15 menit.",
          });
          return;
        }

        transcriptSource = "gemini_asr";
        const rawMediaPath = path.join(tmpDir, "asr-source.media");
        const asrMp3Path = path.join(tmpDir, "asr.mp3");
        const rawStream = ytdl.download(info, {
          quality: Quality.HighestAudio,
          filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }],
        });
        await pipeline(rawStream, createWriteStream(rawMediaPath));

        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-i",
            rawMediaPath,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "64k",
            asrMp3Path,
          ],
          { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 }
        );

        const asrBuffer = await fs.readFile(asrMp3Path);
        const { ai } = getGeminiClients();
        const asrInteraction = await ai.interactions.create({
          model: "gemini-helium",
          input: [
            {
              type: "audio",
              mime_type: "audio/mp3",
              data: asrBuffer.toString("base64"),
            },
            {
              type: "text",
              text: `Transcribe the spoken speech verbatim in its original language with accurate timestamps (total duration: ${durationSec}s). Keep each segment around 2-6 seconds and do NOT translate or alter the speaker's words.`,
            },
          ],
          system_instruction:
            "You are a verbatim audio transcription engine. Return ONLY valid JSON matching the requested schema.",
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                detectedLanguage: { type: "string" },
                segments: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      start: { type: "number" },
                      end: { type: "number" },
                      text: { type: "string" },
                    },
                    required: ["start", "end", "text"],
                  },
                },
              },
              required: ["segments"],
            },
          },
          store: false,
        });
        const asrJson = JSON.parse(asrInteraction.output_text?.trim() || "{}") as {
          detectedLanguage?: string;
          segments?: Array<{ start?: number; end?: number; text?: string }>;
        };
        if (asrJson.detectedLanguage) captionLanguage = asrJson.detectedLanguage;
        transcriptSegments = mergeSequentialSegments(
          (asrJson.segments || [])
            .filter((s) => s && typeof s.text === "string" && s.text.trim())
            .map((s) => ({
              start: Math.max(0, Number(s.start) || 0),
              end: Math.min(durationSec || 9999, Math.max((Number(s.start) || 0) + 0.5, Number(s.end) || 2)),
              text: cleanCaptionText(s.text || ""),
            }))
            .filter((s) => s.text.length > 0)
        );
      }

      if (transcriptSegments.length === 0) {
        res.status(422).json({
          error: "Tidak ada ucapan/transkrip yang berhasil dibaca dari video YouTube ini.",
        });
        return;
      }

      // Build compact timestamped transcript (cap ~55,000 chars for fast reliable scoring)
      let transcriptText = transcriptSegments
        .map((s) => `[${formatClock(s.start)} | ${s.start.toFixed(1)}s-${s.end.toFixed(1)}s] ${s.text}`)
        .join("\n");
      if (transcriptText.length > 55_000) {
        const stride = Math.ceil(transcriptSegments.length / 450);
        transcriptText = transcriptSegments
          .filter((_, idx) => idx % stride === 0)
          .map((s) => `[${formatClock(s.start)} | ${s.start.toFixed(1)}s-${s.end.toFixed(1)}s] ${s.text}`)
          .join("\n");
      }

      const safeTitle = sanitizeDownloadTitle(details.title || "", `youtube-${validated.videoId}`);
      const safeChannel = sanitizeDownloadTitle(details.author?.name || "", "YouTube");

      const maxTargetClips = durationSec < 120 ? 3 : 8;
      const minClipDur = durationSec < 45 ? Math.max(10, Math.floor(durationSec * 0.5)) : 25;
      const analyzerPrompt = `You are a YouTube Long-Form Clipper & Viral Audio Timeline Planner.
Analyze the full timestamped transcript below and extract the strongest standalone clip candidates (between 1 and ${maxTargetClips} clips).

Video title: "${safeTitle}"
Channel: "${safeChannel}"
Total duration: ${durationSec} seconds

Rules:
1. Each clip must stand completely on its own (never cut mid-sentence; complete Hook -> Explanation -> Payoff arc).
2. Ideal clip duration: 30 to 90 seconds (max 180 seconds; avoid < ${minClipDur} seconds).
3. startSec and endSec MUST align cleanly with transcript segment boundaries and be strictly within 0 and ${durationSec || transcriptSegments[transcriptSegments.length - 1].end}.
4. Score each candidate 0-100 across 3 dimensions:
   - hookScore (weight 35%): strength of the first 3 seconds (curiosity, contrast, specific number, sharp question).
   - contentScore (weight 35%): insight depth, complete arc, visual potential.
   - viralityScore (weight 30%): relatability, comment/discussion trigger, save & share value.
5. Write "title" (punchy short clip title) and "reason" (1 concise Indonesian sentence explaining why this moment is engaging).
6. Plan "sceneCues": rhythmic beats every 2.5 to 5 seconds relative to clip start (0 to endSec - startSec). Use cue types like "hook_statement", "insight_point", "comparison_2d", "key_stat", "story_beat", "payoff", and short uppercase "label".
7. Plan "sfxEvents": mandatory transition/animation SFX relative to clip start (0 to endSec - startSec). Allowed sfx ONLY: "impact", "whoosh", "pop", "ding", "riser", "click". Volume between 0.22 and 0.42. Space SFX apart cleanly.

Timestamped transcript:
"""
${transcriptText}
"""`;

      type RawCandidate = {
        title?: string;
        startSec?: number;
        endSec?: number;
        hookScore?: number;
        contentScore?: number;
        viralityScore?: number;
        reason?: string;
        sceneCues?: unknown;
        sfxEvents?: unknown;
      };

      let rawCandidates: RawCandidate[] = [];

      if (engine === "claude") {
        const claudeModel = (process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514").trim();
        const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": process.env.ANTHROPIC_API_KEY as string,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: claudeModel,
            max_tokens: 4096,
            system:
              "You are a YouTube Long-Form Clipper and Virality Scorer. Respond strictly with valid JSON matching { \"candidates\": [{ \"title\": string, \"startSec\": number, \"endSec\": number, \"hookScore\": number, \"contentScore\": number, \"viralityScore\": number, \"reason\": string, \"sceneCues\": [{ \"start\": number, \"end\": number, \"cue\": string, \"label\": string }], \"sfxEvents\": [{ \"time\": number, \"sfx\": \"impact\"|\"whoosh\"|\"pop\"|\"ding\"|\"riser\"|\"click\", \"volume\": number }] }] }.",
            messages: [{ role: "user", content: analyzerPrompt }],
          }),
        });
        const claudePayload = (await claudeRes.json()) as {
          error?: { message?: string };
          content?: Array<{ type?: string; text?: string }>;
        };
        if (!claudeRes.ok) {
          res.status(claudeRes.status).json({
            error: claudePayload.error?.message || "Analisis Clipper via Claude API gagal.",
          });
          return;
        }
        const textBlock = (claudePayload.content || [])
          .filter((b) => b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n");
        const parsed = JSON.parse(extractJsonObject(textBlock)) as { candidates?: RawCandidate[] };
        rawCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
      } else {
        const { ai } = getGeminiClients();
        const interaction = await ai.interactions.create({
          model: "gemini-helium",
          input: analyzerPrompt,
          system_instruction:
            "You are a YouTube Long-Form Clipper and Virality Scorer. Return clean JSON matching the requested schema.",
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                candidates: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      title: { type: "string" },
                      startSec: { type: "number" },
                      endSec: { type: "number" },
                      hookScore: { type: "number" },
                      contentScore: { type: "number" },
                      viralityScore: { type: "number" },
                      reason: { type: "string" },
                      sceneCues: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            start: { type: "number" },
                            end: { type: "number" },
                            cue: { type: "string" },
                            label: { type: "string" },
                          },
                          required: ["start", "end", "cue", "label"],
                        },
                      },
                      sfxEvents: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            time: { type: "number" },
                            sfx: { type: "string" },
                            volume: { type: "number" },
                          },
                          required: ["time", "sfx", "volume"],
                        },
                      },
                    },
                    required: [
                      "title",
                      "startSec",
                      "endSec",
                      "hookScore",
                      "contentScore",
                      "viralityScore",
                      "reason",
                    ],
                  },
                },
              },
              required: ["candidates"],
            },
          },
          store: false,
        });
        const parsed = JSON.parse(interaction.output_text?.trim() || "{}") as {
          candidates?: RawCandidate[];
        };
        rawCandidates = Array.isArray(parsed.candidates) ? parsed.candidates : [];
      }

      const maxDur = durationSec > 0 ? durationSec : transcriptSegments[transcriptSegments.length - 1].end;
      const clampScore = (v: unknown) =>
        Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

      const candidates = rawCandidates
        .map((c, idx) => {
          const startSec = Math.max(0, Math.min(maxDur - 5, Number(c.startSec) || 0));
          const rawEnd = Math.min(maxDur, Number(c.endSec) || startSec + 45);
          const endSec = Math.min(maxDur, Math.min(startSec + 180, Math.max(startSec + 8, rawEnd)));
          const clipDur = Number((endSec - startSec).toFixed(2));
          const hookScore = clampScore(c.hookScore);
          const contentScore = clampScore(c.contentScore);
          const viralityScore = clampScore(c.viralityScore);
          const totalScore = Math.round(0.35 * hookScore + 0.35 * contentScore + 0.3 * viralityScore);
          const title = String(c.title || `Klip Menarik ${idx + 1}`).trim().slice(0, 90);
          const reason = String(c.reason || "Segmen memiliki hook dan pembahasan yang kuat.").trim().slice(0, 220);

          // Faithful verbatim subtitles from the actual transcript
          const subtitles = buildKineticSubtitlesFromTranscript(transcriptSegments, startSec, endSec);
          let sceneCues = sanitizeSceneCues(c.sceneCues, clipDur);
          let sfxEvents = sanitizeSfxEvents(c.sfxEvents, clipDur);
          if (sceneCues.length === 0 || sfxEvents.length === 0) {
            const fallback = buildFallbackSceneCuesAndSfx(clipDur, title);
            if (sceneCues.length === 0) sceneCues = fallback.sceneCues;
            if (sfxEvents.length === 0) sfxEvents = fallback.sfxEvents;
          }

          return {
            id: `clip_${String(idx + 1).padStart(2, "0")}`,
            title,
            startSec: Number(startSec.toFixed(2)),
            endSec: Number(endSec.toFixed(2)),
            durationSec: clipDur,
            hookScore,
            contentScore,
            viralityScore,
            totalScore,
            reason,
            sceneCues,
            subtitles,
            sfxEvents,
          };
        })
        .sort((a, b) => b.totalScore - a.totalScore)
        .map((c, idx) => ({ ...c, id: `clip_${String(idx + 1).padStart(2, "0")}` }));

      if (candidates.length === 0) {
        res.status(422).json({
          error: "AI tidak menemukan kandidat segmen klip yang memenuhi syarat dari transkrip ini.",
        });
        return;
      }

      res.json({
        videoId: validated.videoId,
        sourceUrl: validated.canonicalUrl,
        title: safeTitle,
        channel: safeChannel,
        durationSec: Math.round(maxDur),
        transcriptSource,
        captionLanguage,
        candidates,
      });
    } catch (error: unknown) {
      console.error("YouTube Clipper analyze error:", error);
      const rawMsg = error instanceof Error ? error.message : "";
      const isBlocked = /bot|sign in|403|forbidden|blocked|age|private|unavailable|not found/i.test(rawMsg);
      res.status(isBlocked ? 422 : 500).json({
        error: isBlocked
          ? "Video YouTube tidak dapat diakses otomatis (privat, dibatasi usia/wilayah, atau terblokir proteksi YouTube)."
          : rawMsg || "Gagal menganalisis video YouTube dengan Clipper AI.",
      });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  app.post("/api/youtube-clip", async (req, res) => {
    const body = (req.body || {}) as {
      url?: string;
      clipId?: string;
      title?: string;
      startSec?: number;
      endSec?: number;
      includeSfx?: boolean;
      bgmMode?: "none" | "ambient";
      sceneCues?: unknown;
      sfxEvents?: unknown;
      subtitles?: unknown;
    };

    const validated = parseAllowedYouTubeUrl(typeof body.url === "string" ? body.url : "");
    if (!validated) {
      res.status(400).json({ error: "URL YouTube tidak valid." });
      return;
    }

    const startSec = Math.max(0, Number(body.startSec) || 0);
    const endSec = Number(body.endSec) || 0;
    const clipDur = Number((endSec - startSec).toFixed(2));
    if (!Number.isFinite(clipDur) || clipDur < 5 || clipDur > 185) {
      res.status(400).json({
        error: "Durasi klip harus berada di antara 5 hingga 180 detik (3 menit).",
      });
      return;
    }

    const includeSfx = body.includeSfx !== false;
    const bgmMode: "none" | "ambient" = body.bgmMode === "ambient" ? "ambient" : "none";
    const clipId = /^clip_\d{1,3}$/.test(String(body.clipId || ""))
      ? String(body.clipId)
      : "clip_01";
    const safeTitle = sanitizeDownloadTitle(String(body.title || ""), `clip-${validated.videoId}`);
    const slug = safeTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 48) || "clip";
    const outputFileName = `${clipId}_${slug}.mp3`;

    const sfxEvents = includeSfx ? sanitizeSfxEvents(body.sfxEvents, clipDur) : [];
    const sceneCues = sanitizeSceneCues(body.sceneCues, clipDur);
    const subtitles: ClipSubtitleCue[] = Array.isArray(body.subtitles)
      ? body.subtitles
          .filter((s) => s && typeof s === "object")
          .map((s) => {
            const rec = s as { start?: unknown; end?: unknown; words?: unknown };
            const sStart = Math.max(0, Math.min(clipDur - 0.1, Number(rec.start) || 0));
            const sEnd = Math.max(sStart + 0.15, Math.min(clipDur, Number(rec.end) || sStart + 1.5));
            const words = Array.isArray(rec.words)
              ? rec.words.map((w) => String(w || "").trim()).filter(Boolean).slice(0, 10)
              : [];
            return {
              start: Number(sStart.toFixed(2)),
              end: Number(sEnd.toFixed(2)),
              words,
            };
          })
          .filter((s) => s.words.length > 0)
      : [];

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "audiopot-clip-cut-"));
    const sourcePath = path.join(tmpDir, "source.media");
    const voicePath = path.join(tmpDir, "voice.wav");
    const bgmPath = path.join(tmpDir, "bgm.wav");
    const finalMp3Path = path.join(tmpDir, outputFileName);

    try {
      const ytdl = new Ytdl({ timeoutMs: 30_000 });
      const info = await ytdl.getInfo(validated.canonicalUrl);
      const rawStream = ytdl.download(info, {
        quality: Quality.HighestAudio,
        filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }],
      });
      await pipeline(rawStream, createWriteStream(sourcePath));

      // Module 3: Precise cut to 48 kHz stereo PCM WAV
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-ss",
          startSec.toFixed(2),
          "-t",
          clipDur.toFixed(2),
          "-i",
          sourcePath,
          "-vn",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-c:a",
          "pcm_s16le",
          "-af",
          `afade=t=in:st=0:d=0.06,afade=t=out:st=${Math.max(0, clipDur - 0.12).toFixed(2)}:d=0.12`,
          voicePath,
        ],
        { timeout: 120_000, maxBuffer: 10 * 1024 * 1024 }
      );

      // Module 5: Optional synthesized SFX + optional ambient BGM with sidechain ducking
      const ffmpegInputs: string[] = ["-y", "-i", voicePath];
      const filterParts: string[] = [];
      const mixLabels: string[] = ["[voice_main]"];
      let nextInputIdx = 1;

      if (bgmMode === "ambient") {
        // Warm soft ambient pad (Cmaj7/Am9 gentle harmonic drone)
        const fadeOutStart = Math.max(0, clipDur - 2.2).toFixed(2);
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-f",
            "lavfi",
            "-i",
            `aevalsrc=0.18*sin(2*PI*130.81*t)+0.14*sin(2*PI*196.00*t)+0.11*sin(2*PI*246.94*t)+0.09*sin(2*PI*329.63*t):s=48000:d=${clipDur.toFixed(2)}`,
            "-af",
            `lowpass=f=680,tremolo=f=0.18:d=0.35,afade=t=in:st=0:d=1.2,afade=t=out:st=${fadeOutStart}:d=2.2`,
            "-ac",
            "2",
            "-ar",
            "48000",
            "-c:a",
            "pcm_s16le",
            bgmPath,
          ],
          { timeout: 45_000, maxBuffer: 4 * 1024 * 1024 }
        );
        const bgmIdx = nextInputIdx++;
        ffmpegInputs.push("-i", bgmPath);
        filterParts.push(
          "[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,asplit=2[voice_main][voice_sc]"
        );
        filterParts.push(
          `[${bgmIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=0.22[bgm_raw];[bgm_raw][voice_sc]sidechaincompress=threshold=0.04:ratio=6:attack=25:release=320:makeup=1[bgm_ducked]`
        );
        mixLabels.push("[bgm_ducked]");
      } else {
        filterParts.push("[0:a]anull[voice_main]");
      }

      if (includeSfx && sfxEvents.length > 0) {
        const uniqueSfx = Array.from(new Set(sfxEvents.map((e) => e.sfx)));
        const sfxPathMap = new Map<ClipSfxType, string>();
        for (const sfxName of uniqueSfx) {
          const p = path.join(tmpDir, `sfx_${sfxName}.wav`);
          await synthesizeSfxFile(sfxName, p);
          sfxPathMap.set(sfxName, p);
        }

        // Reuse one input per unique SFX type with asplit when needed, or direct input per event
        for (let i = 0; i < sfxEvents.length; i++) {
          const ev = sfxEvents[i];
          const sfxFile = sfxPathMap.get(ev.sfx);
          if (!sfxFile) continue;
          const idx = nextInputIdx++;
          const delayMs = Math.max(0, Math.round(ev.time * 1000));
          ffmpegInputs.push("-i", sfxFile);
          const lbl = `[sfx_${i}]`;
          filterParts.push(
            `[${idx}:a]adelay=${delayMs}|${delayMs},volume=${ev.volume.toFixed(2)}${lbl}`
          );
          mixLabels.push(lbl);
        }
      }

      const filterComplex = [
        ...filterParts,
        `${mixLabels.join("")}amix=inputs=${mixLabels.length}:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.93:attack=5:release=50[out_audio]`,
      ].join(";");

      await execFileAsync(
        "ffmpeg",
        [
          ...ffmpegInputs,
          "-filter_complex",
          filterComplex,
          "-map",
          "[out_audio]",
          "-c:a",
          "libmp3lame",
          "-b:a",
          "192k",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-t",
          clipDur.toFixed(2),
          finalMp3Path,
        ],
        { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 }
      );

      // Mandatory QA verification (ffprobe + volumedetect + silencedetect)
      const qa = await runClipQa(finalMp3Path);
      const mp3Buffer = await fs.readFile(finalMp3Path);

      const timeline = {
        job_id: clipId,
        source_url: validated.canonicalUrl,
        clip_range: {
          start_sec: Number(startSec.toFixed(2)),
          end_sec: Number(endSec.toFixed(2)),
          duration_sec: qa.durationSec || clipDur,
        },
        bgm_mode: bgmMode,
        audio_output: {
          path: `output/${outputFileName}`,
          codec: "mp3",
          sample_rate: 48000,
          bitrate: "192k",
        },
        scene_cues: sceneCues,
        subtitles,
        sfx_events: sfxEvents,
      };

      res.json({
        audioBase64: mp3Buffer.toString("base64"),
        mimeType: "audio/mpeg",
        fileName: outputFileName,
        sizeBytes: mp3Buffer.length,
        qa,
        timeline,
      });
    } catch (error: unknown) {
      console.error("YouTube clip cut error:", error);
      const msg = error instanceof Error ? error.message : "Gagal memotong dan mencampur audio klip.";
      res.status(500).json({ error: msg });
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  const MP4_EXPORT_DIMENSIONS: Record<"480p" | "720p", Record<"16:9" | "9:16" | "1:1", { width: number; height: number }>> = {
    "480p": {
      "16:9": { width: 854, height: 480 },
      "9:16": { width: 480, height: 854 },
      "1:1": { width: 480, height: 480 },
    },
    "720p": {
      "16:9": { width: 1280, height: 720 },
      "9:16": { width: 720, height: 1280 },
      "1:1": { width: 720, height: 720 },
    },
  };

  app.post(
    "/api/convert-mp4",
    express.raw({ type: ["video/webm", "video/mp4", "application/octet-stream"], limit: "150mb" }),
    async (req, res) => {
      const body = req.body;
      if (!Buffer.isBuffer(body) || body.length === 0) {
        res.status(400).json({ error: "Data video tidak ditemukan atau kosong." });
        return;
      }

      const rawRes = typeof req.query.resolution === "string" ? req.query.resolution.trim() : "720p";
      const resolution: "480p" | "720p" = rawRes === "480p" ? "480p" : "720p";
      const rawAspect = typeof req.query.aspect === "string" ? req.query.aspect.trim() : "";
      const aspect: "16:9" | "9:16" | "1:1" | null =
        rawAspect === "16:9" || rawAspect === "9:16" || rawAspect === "1:1" ? rawAspect : null;

      const scaleFilter = aspect
        ? `scale=${MP4_EXPORT_DIMENSIONS[resolution][aspect].width}:${MP4_EXPORT_DIMENSIONS[resolution][aspect].height}:flags=lanczos`
        : resolution === "480p"
        ? "scale='if(gt(iw,ih),854,480)':'if(gt(iw,ih),480,if(eq(iw,ih),480,854))':flags=lanczos"
        : "scale='if(gt(iw,ih),1280,720)':'if(gt(iw,ih),720,if(eq(iw,ih),720,1280))':flags=lanczos";
      const crf = resolution === "480p" ? "24" : "22";

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "audiopot-mp4-"));
      const contentType = String(req.headers["content-type"] || "").toLowerCase();
      const inputExt = contentType.includes("mp4") ? "mp4" : "webm";
      const inputPath = path.join(tmpDir, `input.${inputExt}`);
      const outputPath = path.join(tmpDir, "output.mp4");

      try {
        await fs.writeFile(inputPath, body);
        await execFileAsync(
          "ffmpeg",
          [
            "-y",
            "-i",
            inputPath,
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            crf,
            "-pix_fmt",
            "yuv420p",
            "-vf",
            scaleFilter,
            "-c:a",
            "aac",
            "-b:a",
            resolution === "480p" ? "128k" : "192k",
            "-movflags",
            "+faststart",
            outputPath,
          ],
          { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 }
        );

        const mp4Buffer = await fs.readFile(outputPath);
        res.setHeader("Content-Type", "video/mp4");
        res.setHeader("Content-Length", String(mp4Buffer.length));
        res.setHeader("X-Export-Resolution", resolution);
        res.send(mp4Buffer);
      } catch (error: unknown) {
        console.error("MP4 conversion error:", error);
        res.status(500).json({
          error: "Gagal mengonversi video ke format MP4 di server. Pastikan ffmpeg tersedia.",
        });
      } finally {
        await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  );

  // Draf naskah editorial (hook, narasi pembuka/penutup, poin kunci) dari transkrip klip.
  // Hasilnya hanya draf: pengguna menyunting lalu membacakannya dengan suara sendiri.
  app.post("/api/editorial-draft", async (req, res) => {
    try {
      const body = req.body as {
        engine?: "gemini" | "claude";
        title?: string;
        speaker?: string;
        durationSec?: number;
        lines?: Array<{ start?: number; end?: number; text?: string }>;
      };
      const lines = (Array.isArray(body.lines) ? body.lines : [])
        .filter((l) => typeof l.text === "string" && l.text.trim())
        .slice(0, 400);
      if (lines.length === 0) {
        res.status(422).json({
          error: "Belum ada transkrip klip. Transkrip dulu audionya sebelum membuat draf.",
        });
        return;
      }

      let engine: "gemini" | "claude" = body.engine === "claude" ? "claude" : "gemini";
      if (engine === "gemini" && !hasConfiguredGeminiKey() && hasConfiguredClaudeKey()) engine = "claude";
      if (engine === "claude" && !hasConfiguredClaudeKey() && hasConfiguredGeminiKey()) engine = "gemini";
      if (engine === "gemini" ? !hasConfiguredGeminiKey() : !hasConfiguredClaudeKey()) {
        res.status(503).json({
          error: "API key AI belum diatur di server (GEMINI_API_KEY atau ANTHROPIC_API_KEY).",
        });
        return;
      }

      const transcript = lines
        .map((l) => `[${Number(l.start || 0).toFixed(1)}] ${String(l.text).trim()}`)
        .join("\n")
        .slice(0, 24000);
      const isShortForm =
        typeof body.durationSec === "number" && body.durationSec > 0 && body.durationSec <= 75;
      const draftPrompt = [
        "Berikut transkrip potongan ceramah/kajian berbahasa Indonesia. Angka dalam kurung siku adalah detik pada timeline video.",
        body.title ? `Judul klip: ${String(body.title).slice(0, 200)}` : "",
        body.speaker ? `Pembicara: ${String(body.speaker).slice(0, 120)}` : "",
        "",
        "Tulis draf untuk kreator yang akan MEMBACAKAN narasinya sendiri sebagai pengantar dan penutup klip ini:",
        "- hook: satu kalimat pembuka (maks 10 kata) untuk 2-3 detik pertama: pertanyaan sehari-hari yang menyentil atau pernyataan kontras, dan jujur menggambarkan isi klip. Jangan clickbait.",
        isShortForm
          ? "- introScript: 1-2 kalimat pendek (sekitar 5-8 detik dibaca) yang menyatakan SATU premis klip ini. Sudut pandang kreator ('kita', 'saya'), bukan mengatasnamakan pembicara."
          : "- introScript: 2-4 kalimat (sekitar 15-25 detik dibaca). Beri konteks: tema apa, mengapa relevan bagi pendengar, apa yang perlu diperhatikan. Sudut pandang kreator ('kita', 'saya'), bukan mengatasnamakan pembicara.",
        isShortForm
          ? "- outroScript: SATU kalimat takeaway (sekitar 4-6 detik dibaca) yang mudah diingat dan dibagikan."
          : "- outroScript: 1-3 kalimat refleksi singkat atau ajakan mengamalkan, ditutup ajakan menonton ceramah lengkap di sumber aslinya.",
        isShortForm
          ? "- keyPoints: 1-2 poin ringkas (maks 10 kata per poin) dengan 'time' = detik saat poin itu mulai dibahas, ambil dari angka pada transkrip."
          : "- keyPoints: 3-5 poin ringkas (maks 14 kata per poin) dengan 'time' = detik saat poin itu mulai dibahas, ambil dari angka pada transkrip.",
        "- highlightWords: 3-6 kata kunci tunggal yang muncul PERSIS di transkrip dan paling penting untuk disorot di layar.",
        "",
        "Aturan ketat: hanya gunakan isi transkrip. JANGAN mengarang ayat, hadis, nama kitab, kutipan ulama, atau fakta yang tidak ada di transkrip. Jangan menambah hukum/fatwa. Bahasa Indonesia yang santun dan natural diucapkan.",
        "",
        "Transkrip:",
        transcript,
      ]
        .filter((part, idx) => part !== "" || idx > 2)
        .join("\n");

      type RawDraft = {
        hook?: unknown;
        introScript?: unknown;
        outroScript?: unknown;
        keyPoints?: Array<{ time?: unknown; text?: unknown }>;
        highlightWords?: unknown;
      };
      let parsed: RawDraft = {};

      if (engine === "claude") {
        const claudeModel = (process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514").trim();
        const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": process.env.ANTHROPIC_API_KEY as string,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: claudeModel,
            max_tokens: 2048,
            system:
              "You are an editorial script assistant. Respond strictly with valid JSON matching { \"hook\": string, \"introScript\": string, \"outroScript\": string, \"keyPoints\": [{ \"time\": number, \"text\": string }], \"highlightWords\": string[] }.",
            messages: [{ role: "user", content: draftPrompt }],
          }),
        });
        const claudePayload = (await claudeRes.json()) as {
          error?: { message?: string };
          content?: Array<{ type?: string; text?: string }>;
        };
        if (!claudeRes.ok) {
          res.status(claudeRes.status).json({
            error: claudePayload.error?.message || "Draf editorial via Claude API gagal.",
          });
          return;
        }
        const textBlock = (claudePayload.content || [])
          .filter((b) => b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n");
        parsed = JSON.parse(extractJsonObject(textBlock)) as RawDraft;
      } else {
        const { ai } = getGeminiClients();
        const interaction = await ai.interactions.create({
          model: "gemini-helium",
          input: draftPrompt,
          system_instruction:
            "You are an editorial script assistant. Return clean JSON matching the requested schema.",
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                hook: { type: "string" },
                introScript: { type: "string" },
                outroScript: { type: "string" },
                keyPoints: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      time: { type: "number" },
                      text: { type: "string" },
                    },
                    required: ["time", "text"],
                  },
                },
                highlightWords: { type: "array", items: { type: "string" } },
              },
              required: ["hook", "introScript", "outroScript", "keyPoints", "highlightWords"],
            },
          },
          store: false,
        });
        parsed = JSON.parse(interaction.output_text?.trim() || "{}") as RawDraft;
      }

      const asText = (v: unknown, max: number) =>
        typeof v === "string" ? v.trim().slice(0, max) : "";
      res.json({
        hook: asText(parsed.hook, 160),
        introScript: asText(parsed.introScript, 900),
        outroScript: asText(parsed.outroScript, 600),
        keyPoints: (Array.isArray(parsed.keyPoints) ? parsed.keyPoints : [])
          .map((k) => ({ time: Number(k?.time), text: asText(k?.text, 140) }))
          .filter((k) => Number.isFinite(k.time) && k.time >= 0 && k.text)
          .slice(0, 6),
        highlightWords: (Array.isArray(parsed.highlightWords) ? parsed.highlightWords : [])
          .map((k) => asText(k, 30))
          .filter(Boolean)
          .slice(0, 8),
      });
    } catch (err) {
      console.error("Editorial draft failed:", err);
      res.status(500).json({ error: "Gagal membuat draf editorial. Coba lagi." });
    }
  });

  app.post("/api/transcribe", async (req, res) => {
    try {
      const body = req.body as TranscribePayload;
      const engine = body.engine === "claude" ? "claude" : "gemini";
      const durationSec =
        typeof body.durationSec === "number" && body.durationSec > 0
          ? Number(body.durationSec.toFixed(2))
          : 180;

      if (engine === "claude") {
        if (!hasConfiguredClaudeKey()) {
          res.status(503).json({
            code: "NO_CLAUDE_KEY",
            error:
              "ANTHROPIC_API_KEY belum diatur di server. Tambahkan ANTHROPIC_API_KEY pada Settings > Secrets / environment server untuk memakai Claude API.",
          });
          return;
        }

        const referenceLyrics = body.knownLyrics?.trim() || "";
        if (!referenceLyrics) {
          res.status(422).json({
            code: "CLAUDE_REQUIRES_LYRICS",
            error:
              "Claude API memerlukan teks pada bagian 'Lirik Referensi' untuk menyusun & menyinkronkan timestamp baris lirik. Untuk ekstraksi langsung dari audio, pilih Gemini API.",
          });
          return;
        }

        const claudeModel = (process.env.CLAUDE_MODEL || "claude-sonnet-4-20250514").trim();
        const claudeLangInstruction =
          body.languageHint && body.languageHint !== "auto"
            ? `Expected primary vocal language: ${body.languageHint}.`
            : "Detect the original language(s) accurately. Do NOT translate lyrics.";

        const claudePrompt = `You are a precision lyric timing and song structure engine for a music video clip (total duration: ${durationSec} seconds).
${claudeLangInstruction}
Take the user's reference lyrics below, break them into cinematic musical lines (3 to 10 words per line), tag each line's song section when clear (Verse 1, Chorus, Pre-Chorus, Bridge, Outro), and assign realistic sequential startTime and endTime values in seconds strictly within 0 and ${durationSec}.

Return ONLY valid JSON matching this exact shape:
{
  "detectedLanguage": "string",
  "mood": "string",
  "estimatedBpm": number,
  "lines": [
    { "startTime": number, "endTime": number, "text": "string", "section": "string" }
  ]
}

Reference lyrics:
"""
${referenceLyrics}
"""`;

        const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-api-key": process.env.ANTHROPIC_API_KEY as string,
            "anthropic-version": "2023-06-01",
          },
          body: JSON.stringify({
            model: claudeModel,
            max_tokens: 4096,
            system:
              "You are a music video lyric synchronization assistant. Respond strictly with valid JSON and no extra commentary.",
            messages: [{ role: "user", content: claudePrompt }],
          }),
        });

        const claudePayload = (await claudeRes.json()) as {
          error?: { message?: string };
          content?: Array<{ type?: string; text?: string }>;
        };

        if (!claudeRes.ok) {
          res.status(claudeRes.status).json({
            error: claudePayload.error?.message || "Permintaan ke Claude API gagal.",
          });
          return;
        }

        const textBlock = (claudePayload.content || [])
          .filter((b) => b.type === "text" && typeof b.text === "string")
          .map((b) => b.text)
          .join("\n");

        const parsedClaude = JSON.parse(extractJsonObject(textBlock)) as {
          detectedLanguage?: string;
          mood?: string;
          estimatedBpm?: number;
          lines?: RawLyricLine[];
        };

        const rawLines = Array.isArray(parsedClaude?.lines) ? parsedClaude.lines : [];
        res.json({
          detectedLanguage: parsedClaude?.detectedLanguage || "Auto (Claude)",
          mood: parsedClaude?.mood || "cinematic",
          estimatedBpm: Math.round(Number(parsedClaude?.estimatedBpm) || 110),
          lines: sanitizeLines(rawLines, durationSec),
        });
        return;
      }

      if (!body.audioBase64) {
        res.status(400).json({ error: "Data audio tidak ditemukan." });
        return;
      }

      if (!hasConfiguredGeminiKey()) {
        res.status(503).json({
          code: "NO_GEMINI_KEY",
          error:
            "GEMINI_API_KEY belum diatur di server. Silakan periksa API key pada Settings > Secrets.",
        });
        return;
      }

      const normalizedMime = normalizeAudioMimeType(body.mimeType, body.fileName);
      const { ai, audioAi } = getGeminiClients();

      const knownLyricsSection = body.knownLyrics?.trim()
        ? `\n\nThe user provided the following reference lyrics. Align these exact lyrics to the vocals in the audio with accurate timestamps:\n"""\n${body.knownLyrics.trim()}\n"""`
        : "";

      const languageSection =
        body.languageHint && body.languageHint !== "auto"
          ? `Expected primary vocal language: ${body.languageHint}.`
          : "Detect the original language(s) accurately (could be Indonesian, English, Japanese, Korean, or mixed). Do NOT translate lyrics.";

      const prompt = `Listen carefully to the entire uploaded song audio (total duration: ${durationSec} seconds).
Your job is to act as a precision lyric transcription and timestamp synchronization engine for a music video clip.

Requirements:
1. ${languageSection}
2. Transcribe every sung lyric line in the original language, broken into natural musical phrases (roughly 3 to 10 words per line so they look cinematic on a lyric video screen).
3. Assign accurate startTime and endTime (in seconds, decimal like 14.35) matching exactly when the vocals start and end for each line. All timestamps must be strictly within 0 and ${durationSec}.
4. Do NOT fabricate lyrics during purely instrumental intros, bridges, or outros.
5. Tag each line's song section when clear (e.g., "Verse 1", "Chorus", "Pre-Chorus", "Bridge", "Outro").
6. Also estimate the overall mood and approximate BPM.${knownLyricsSection}`;

      let parsed: {
        detectedLanguage?: string;
        mood?: string;
        estimatedBpm?: number;
        lines?: RawLyricLine[];
      } | null = null;

      try {
        const interaction = await ai.interactions.create({
          model: "gemini-helium",
          input: [
            {
              type: "audio",
              mime_type: normalizedMime,
              data: body.audioBase64,
            },
            {
              type: "text",
              text: prompt,
            },
          ],
          system_instruction:
            "You are a precision music transcription and lyric timestamp alignment engine. Return clean JSON matching the requested schema.",
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                detectedLanguage: { type: "string" },
                mood: { type: "string" },
                estimatedBpm: { type: "number" },
                lines: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      startTime: { type: "number" },
                      endTime: { type: "number" },
                      text: { type: "string" },
                      section: { type: "string" },
                    },
                    required: ["startTime", "endTime", "text"],
                  },
                },
              },
              required: ["detectedLanguage", "mood", "estimatedBpm", "lines"],
            },
          },
          store: false,
        });

        const rawJson = interaction.output_text?.trim();
        if (rawJson) {
          parsed = JSON.parse(rawJson);
        }
      } catch (primaryErr) {
        console.warn("Primary structured audio transcription failed, trying transcribe fallback:", primaryErr);
        const fallback = await audioAi.interactions.create({
          model: "gemini-3.5-transcribe",
          input: [
            {
              type: "audio",
              mime_type: normalizedMime,
              data: body.audioBase64,
            },
            {
              type: "text",
              text: "Transcribe the sung lyrics line by line.",
            },
          ],
          store: false,
        });

        const plainText = fallback.output_text?.trim() || "";
        const rawSentences = plainText
          .split(/\n+|(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);

        const usableDuration = Math.max(4, durationSec - 2);
        const step = usableDuration / Math.max(1, rawSentences.length);
        parsed = {
          detectedLanguage: body.languageHint || "Auto",
          mood: "cinematic",
          estimatedBpm: 110,
          lines: rawSentences.map((text, idx) => ({
            startTime: Number((1 + idx * step).toFixed(2)),
            endTime: Number((1 + (idx + 0.92) * step).toFixed(2)),
            text,
            section: "",
          })),
        };
      }

      const rawLines = Array.isArray(parsed?.lines) ? parsed.lines : [];
      const lines = sanitizeLines(rawLines, durationSec);

      res.json({
        detectedLanguage: parsed?.detectedLanguage || "Auto",
        mood: parsed?.mood || "cinematic",
        estimatedBpm: Math.round(Number(parsed?.estimatedBpm) || 110),
        lines,
      });
    } catch (error: unknown) {
      console.error("Transcription error:", error);
      const message =
        error instanceof Error ? error.message : "Gagal memproses transkripsi audio.";
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Audiopot server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

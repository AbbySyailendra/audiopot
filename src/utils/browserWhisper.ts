import type { LyricLine, TranscriptionResult } from "../types/studio";
import { buildWordsForLine } from "./lrcParser";

interface WhisperChunk {
  timestamp: [number, number | null];
  text: string;
}

interface WhisperPipelineOutput {
  text?: string;
  chunks?: WhisperChunk[];
}

type WhisperPipelineFn = (
  audio: Float32Array,
  options?: {
    chunk_length_s?: number;
    stride_length_s?: number;
    return_timestamps?: boolean | "word";
    language?: string;
    task?: "transcribe" | "translate";
  }
) => Promise<WhisperPipelineOutput>;

const TRANSFORMERS_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.4.1/+esm";

let cachedTranscriberPromise: Promise<WhisperPipelineFn> | null = null;

function mapLanguageHint(hint?: string): string | undefined {
  if (!hint || hint === "auto") return undefined;
  const map: Record<string, string> = {
    Indonesian: "indonesian",
    English: "english",
    Japanese: "japanese",
    Korean: "korean",
  };
  return map[hint] || hint.toLowerCase();
}

/**
 * Decode MP3/M4A/WAV/OGG/AAC file directly in the browser to 16kHz mono Float32Array
 * required by OpenAI Whisper models without requiring FFmpeg.
 */
async function decodeAudioTo16kMono(file: File): Promise<{
  pcm: Float32Array;
  durationSec: number;
}> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

  const decodeCtx = new AudioCtx();
  try {
    const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
    const targetSampleRate = 16000;
    const totalSamples = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));

    const offlineCtx = new OfflineAudioContext(1, totalSamples, targetSampleRate);
    const bufferSource = offlineCtx.createBufferSource();
    bufferSource.buffer = decoded;
    bufferSource.connect(offlineCtx.destination);
    bufferSource.start(0);

    const rendered = await offlineCtx.startRendering();
    return {
      pcm: rendered.getChannelData(0).slice(),
      durationSec: decoded.duration,
    };
  } finally {
    await decodeCtx.close().catch(() => undefined);
  }
}

async function getWhisperPipeline(
  onProgress?: (statusText: string) => void
): Promise<WhisperPipelineFn> {
  if (cachedTranscriberPromise) {
    return cachedTranscriberPromise;
  }

  cachedTranscriberPromise = (async () => {
    onProgress?.("Memuat mesin Whisper AI di browser...");

    // Dynamic ESM import without Vite bundling so localhost npm install stays lightweight
    const mod = (await import(/* @vite-ignore */ TRANSFORMERS_CDN_URL)) as {
      env: { allowLocalModels: boolean };
      pipeline: (
        task: string,
        model: string,
        opts?: Record<string, unknown>
      ) => Promise<WhisperPipelineFn>;
    };

    mod.env.allowLocalModels = false;

    const progressCallback = (evt: { status?: string; progress?: number; file?: string }) => {
      if (evt.status === "progress" && typeof evt.progress === "number") {
        const pct = Math.max(1, Math.min(99, Math.round(evt.progress)));
        onProgress?.(`Mengunduh model Whisper (${pct}%)...`);
      } else if (evt.status === "ready") {
        onProgress?.("Model Whisper siap, memproses vokal...");
      }
    };

    const hasWebGpu = typeof navigator !== "undefined" && "gpu" in navigator;
    if (hasWebGpu) {
      try {
        return await mod.pipeline(
          "automatic-speech-recognition",
          "onnx-community/whisper-tiny",
          {
            device: "webgpu",
            dtype: {
              encoder_model: "fp32",
              decoder_model_merged: "q4",
            },
            progress_callback: progressCallback,
          }
        );
      } catch {
        // Fallback smoothly to WASM if WebGPU adapter is unavailable
      }
    }

    return await mod.pipeline(
      "automatic-speech-recognition",
      "onnx-community/whisper-tiny",
      {
        device: "wasm",
        dtype: "q8",
        progress_callback: progressCallback,
      }
    );
  })().catch((err) => {
    cachedTranscriberPromise = null;
    throw err;
  });

  return cachedTranscriberPromise;
}

function splitLongSegment(
  text: string,
  startTime: number,
  endTime: number,
  baseIdx: number
): LyricLine[] {
  const cleaned = text.trim().replace(/\s+/g, " ");
  if (!cleaned) return [];

  const words = cleaned.split(" ");
  if (words.length <= 10) {
    return [
      {
        id: `wh-${baseIdx}-${Math.round(startTime * 100)}`,
        startTime: Number(startTime.toFixed(2)),
        endTime: Number(Math.max(startTime + 0.4, endTime).toFixed(2)),
        text: cleaned,
        words: buildWordsForLine(cleaned, startTime, Math.max(startTime + 0.4, endTime)),
      },
    ];
  }

  // Split overly long Whisper segments into natural 6-8 word lyric lines
  const lines: LyricLine[] = [];
  const chunkCount = Math.ceil(words.length / 7);
  const totalDur = Math.max(1.2, endTime - startTime);
  for (let i = 0; i < chunkCount; i++) {
    const slice = words.slice(i * 7, (i + 1) * 7).join(" ");
    const segStart = Number((startTime + (totalDur * i) / chunkCount).toFixed(2));
    const segEnd = Number(
      Math.max(segStart + 0.4, startTime + (totalDur * (i + 1)) / chunkCount).toFixed(2)
    );
    lines.push({
      id: `wh-${baseIdx}-${i}-${Math.round(segStart * 100)}`,
      startTime: segStart,
      endTime: segEnd,
      text: slice,
      words: buildWordsForLine(slice, segStart, segEnd),
    });
  }
  return lines;
}

export async function transcribeWithBrowserWhisper(params: {
  file: File;
  durationSec: number;
  languageHint?: string;
  onProgress?: (statusText: string) => void;
}): Promise<TranscriptionResult> {
  const { file, durationSec, languageHint, onProgress } = params;

  onProgress?.("Membaca & mengonversi audio ke 16kHz...");
  const { pcm, durationSec: decodedDur } = await decodeAudioTo16kMono(file);
  const maxDur = decodedDur > 1 ? decodedDur : durationSec || 180;

  const transcriber = await getWhisperPipeline(onProgress);
  onProgress?.("Mentranskrip lirik dengan Whisper AI...");

  const lang = mapLanguageHint(languageHint);
  const output = await transcriber(pcm, {
    chunk_length_s: 30,
    stride_length_s: 5,
    return_timestamps: true,
    task: "transcribe",
    ...(lang ? { language: lang } : {}),
  });

  const chunks = Array.isArray(output?.chunks) ? output.chunks : [];
  let rawLines: LyricLine[] = [];

  if (chunks.length > 0) {
    chunks.forEach((chunk, idx) => {
      const txt = (chunk.text || "").trim();
      if (!txt) return;
      const start = Math.max(0, Math.min(maxDur - 0.4, Number(chunk.timestamp?.[0]) || 0));
      const rawEnd = chunk.timestamp?.[1];
      const nextChunkStart = chunks[idx + 1]?.timestamp?.[0];
      const fallbackEnd =
        typeof nextChunkStart === "number" && nextChunkStart > start
          ? nextChunkStart
          : Math.min(maxDur, start + 3.8);
      const end = Math.max(
        start + 0.4,
        Math.min(maxDur, typeof rawEnd === "number" ? rawEnd : fallbackEnd)
      );
      rawLines.push(...splitLongSegment(txt, start, end, idx + 1));
    });
  } else if (output?.text?.trim()) {
    const sentences = output.text
      .split(/\n+|(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const step = Math.max(2, (maxDur - 2) / Math.max(1, sentences.length));
    rawLines = sentences.map((text, idx) => {
      const startTime = Number((1 + idx * step).toFixed(2));
      const endTime = Number(Math.min(maxDur, startTime + step * 0.92).toFixed(2));
      return {
        id: `wh-txt-${idx + 1}`,
        startTime,
        endTime,
        text,
        words: buildWordsForLine(text, startTime, endTime),
      };
    });
  }

  // Ensure non-overlapping sorted timestamps
  rawLines.sort((a, b) => a.startTime - b.startTime);
  for (let i = 0; i < rawLines.length - 1; i++) {
    if (rawLines[i].endTime > rawLines[i + 1].startTime) {
      const clampedEnd = Math.max(rawLines[i].startTime + 0.3, rawLines[i + 1].startTime - 0.04);
      rawLines[i] = {
        ...rawLines[i],
        endTime: Number(clampedEnd.toFixed(2)),
        words: buildWordsForLine(rawLines[i].text, rawLines[i].startTime, clampedEnd),
      };
    }
  }

  return {
    detectedLanguage: languageHint && languageHint !== "auto" ? languageHint : "Auto (Whisper)",
    mood: "cinematic",
    estimatedBpm: 110,
    lines: rawLines,
  };
}

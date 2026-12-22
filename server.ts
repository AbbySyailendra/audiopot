import "dotenv/config";
import express from "express";
import fs from "fs/promises";
import { createWriteStream } from "fs";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { pipeline } from "stream/promises";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { Ytdl, Quality, parseVideoId } from "@distube/ytdl-core";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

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

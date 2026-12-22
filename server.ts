import "dotenv/config";
import express from "express";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  createAdminInvoice,
  createAdminUser,
  deleteAdminInvoice,
  deleteAdminUser,
  getAdminDashboardData,
  updateAdminInvoiceStatus,
  updateAdminPlan,
  updateAdminUser,
} from "./database/adminStore.ts";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  return Boolean(key && key !== "MY_GEMINI_API_KEY");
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
  engine?: "auto" | "server" | "whisper-local";
}

function getAudioExt(fileName?: string, normalizedMime?: string): string {
  const ext = (fileName || "").toLowerCase().split(".").pop() || "";
  if (["mp3", "m4a", "wav", "ogg", "flac", "aac", "webm"].includes(ext)) {
    return ext;
  }
  if (normalizedMime === "audio/mp4") return "m4a";
  if (normalizedMime === "audio/wav") return "wav";
  if (normalizedMime === "audio/ogg") return "ogg";
  return "mp3";
}

async function tryLocalWhisperCli(params: {
  audioBase64: string;
  fileName?: string;
  normalizedMime: string;
  durationSec: number;
  languageHint?: string;
}): Promise<{
  detectedLanguage: string;
  mood: string;
  estimatedBpm: number;
  lines: ReturnType<typeof sanitizeLines>;
} | null> {
  const whisperBin = (process.env.WHISPER_CMD || "whisper").trim();
  try {
    await execFileAsync(whisperBin, ["--help"], { timeout: 5000 });
  } catch {
    return null;
  }

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "audiopot-whisper-"));
  const ext = getAudioExt(params.fileName, params.normalizedMime);
  const inputFile = path.join(tmpDir, `track.${ext}`);
  try {
    const buf = Buffer.from(params.audioBase64, "base64");
    await fs.writeFile(inputFile, buf);

    const args = [
      inputFile,
      "--model",
      (process.env.WHISPER_MODEL || "base").trim(),
      "--output_format",
      "json",
      "--output_dir",
      tmpDir,
    ];
    if (params.languageHint && params.languageHint !== "auto") {
      args.push("--language", params.languageHint);
    }

    await execFileAsync(whisperBin, args, { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 });

    const jsonPath = path.join(tmpDir, "track.json");
    const raw = await fs.readFile(jsonPath, "utf8");
    const parsed = JSON.parse(raw) as {
      language?: string;
      segments?: Array<{ start?: number; end?: number; text?: string }>;
    };

    const rawLines: RawLyricLine[] = (parsed.segments || []).map((seg) => ({
      startTime: Number(seg.start) || 0,
      endTime: Number(seg.end) || (Number(seg.start) || 0) + 3,
      text: (seg.text || "").trim(),
      section: "",
    }));

    return {
      detectedLanguage: parsed.language || params.languageHint || "Auto (Whisper CLI)",
      mood: "cinematic",
      estimatedBpm: 110,
      lines: sanitizeLines(rawLines, params.durationSec),
    };
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
  }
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

  app.post("/api/transcribe", async (req, res) => {
    try {
      const body = req.body as TranscribePayload;
      if (!body.audioBase64) {
        res.status(400).json({ error: "Data audio tidak ditemukan." });
        return;
      }

      const normalizedMime = normalizeAudioMimeType(body.mimeType, body.fileName);
      const durationSec =
        typeof body.durationSec === "number" && body.durationSec > 0
          ? Number(body.durationSec.toFixed(2))
          : 180;

      const geminiAvailable = hasConfiguredGeminiKey();
      const preferLocalWhisper =
        body.engine === "whisper-local" ||
        process.env.TRANSCRIPTION_PROVIDER === "whisper" ||
        !geminiAvailable;

      if (preferLocalWhisper) {
        const whisperResult = await tryLocalWhisperCli({
          audioBase64: body.audioBase64,
          fileName: body.fileName,
          normalizedMime,
          durationSec,
          languageHint: body.languageHint,
        });

        if (whisperResult) {
          res.json(whisperResult);
          return;
        }

        if (!geminiAvailable) {
          res.status(422).json({
            code: "NO_SERVER_ENGINE",
            error:
              "GEMINI_API_KEY dan Whisper CLI lokal belum tersedia di server. Gunakan mode Whisper AI (Tanpa API Key) di browser.",
          });
          return;
        }
      }

      const { ai, audioAi } = getGeminiClients();

      const knownLyricsSection = body.knownLyrics?.trim()
        ? `\n\nThe user provided the following reference lyrics. Align these exact lyrics to the vocals in the audio with accurate timestamps:\n"""\n${body.knownLyrics.trim()}\n"""`
        : "";

      const languageSection =
        body.languageHint && body.languageHint !== "auto"
          ? `Expected primary vocal language: ${body.languageHint}.`
          : "Detect the original language(s) accurately (could be Indonesian, English, Japanese, Korean, or mixed). Do NOT translate lyrics.";

      const prompt = `Listen carefully to the entire uploaded song audio (total duration: ${durationSec} seconds).
Your job is to act as a precision Whisper-grade lyric transcription and timestamp synchronization engine for a music video clip.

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

  // Admin: User Management & Billing Endpoints (MySQL when configured, local fallback otherwise)
  app.get("/api/admin/dashboard", async (_req, res) => {
    try {
      const data = await getAdminDashboardData();
      res.json(data);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal memuat data admin.";
      res.status(500).json({ error: message });
    }
  });

  app.post("/api/admin/users", async (req, res) => {
    try {
      const { fullName, email, role, status, planId } = req.body as {
        fullName?: string;
        email?: string;
        role?: "admin" | "user";
        status?: "active" | "suspended" | "pending";
        planId?: number;
      };
      if (!fullName?.trim() || !email?.trim()) {
        res.status(400).json({ error: "Nama lengkap dan email wajib diisi." });
        return;
      }
      await createAdminUser({
        fullName,
        email,
        role: role === "admin" ? "admin" : "user",
        status: status === "suspended" || status === "pending" ? status : "active",
        planId: Number(planId) || 1,
      });
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal menambah pengguna.";
      res.status(400).json({ error: message });
    }
  });

  app.patch("/api/admin/users/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: "ID pengguna tidak valid." });
        return;
      }
      await updateAdminUser(id, req.body);
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal memperbarui pengguna.";
      res.status(400).json({ error: message });
    }
  });

  app.delete("/api/admin/users/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: "ID pengguna tidak valid." });
        return;
      }
      await deleteAdminUser(id);
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal menghapus pengguna.";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/admin/invoices", async (req, res) => {
    try {
      const { userId, planId, amount, paymentMethod, status, dueDate, notes } = req.body as {
        userId?: number;
        planId?: number;
        amount?: number;
        paymentMethod?: string;
        status?: "paid" | "pending" | "failed" | "refunded";
        dueDate?: string;
        notes?: string;
      };
      if (!userId || !planId) {
        res.status(400).json({ error: "Pengguna dan paket wajib dipilih." });
        return;
      }
      await createAdminInvoice({
        userId: Number(userId),
        planId: Number(planId),
        amount: Math.max(0, Number(amount) || 0),
        paymentMethod: paymentMethod || "QRIS",
        status:
          status === "paid" || status === "failed" || status === "refunded" ? status : "pending",
        dueDate: dueDate || new Date().toISOString().slice(0, 10),
        notes,
      });
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal membuat invoice.";
      res.status(400).json({ error: message });
    }
  });

  app.patch("/api/admin/invoices/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status } = req.body as { status?: "paid" | "pending" | "failed" | "refunded" };
      if (!Number.isFinite(id) || !status) {
        res.status(400).json({ error: "Data invoice tidak valid." });
        return;
      }
      await updateAdminInvoiceStatus(id, status);
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal mengubah status invoice.";
      res.status(400).json({ error: message });
    }
  });

  app.delete("/api/admin/invoices/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: "ID invoice tidak valid." });
        return;
      }
      await deleteAdminInvoice(id);
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal menghapus invoice.";
      res.status(400).json({ error: message });
    }
  });

  app.patch("/api/admin/plans/:id", async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: "ID paket tidak valid." });
        return;
      }
      await updateAdminPlan(id, req.body);
      res.json(await getAdminDashboardData());
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Gagal memperbarui paket.";
      res.status(400).json({ error: message });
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

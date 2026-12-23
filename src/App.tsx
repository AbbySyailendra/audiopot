import React, { useCallback, useEffect, useRef, useState } from "react";
import { StudioHeader, type ExportResolution, type StudioStep } from "./components/StudioHeader";
import { AudioUploadCard, type TranscriptionEngine } from "./components/AudioUploadCard";
import { VideoPreviewStage } from "./components/VideoPreviewStage";
import { LyricEditorPanel } from "./components/LyricEditorPanel";
import { VisualInspector } from "./components/VisualInspector";
import { DocumentationPage } from "./components/DocumentationPage";
import { EditorialPanel } from "./components/EditorialPanel";
import { LyricVideoRenderer } from "./engine/canvasRenderer";
import { ASPECT_DIMENSIONS } from "./engine/themes";
import type {
  ClipBgmMode,
  ClipCandidate,
  ClipExportInfo,
  ClipQaReport,
  ClipSubtitleCue,
  ClipTimelineJson,
  ClipperAnalyzeResult,
  BrandKit,
  EditorialConfig,
  EditorialRenderState,
  LyricLine,
  NarrationSlot,
  NarrationTake,
  TimelineSegment,
  TranscriptionResult,
  VisualConfig,
} from "./types/studio";
import { buildWordsForLine, parseLrcOrPlainLyrics } from "./utils/lrcParser";
import { createDemoTrackWavBlob, DEMO_COVER_URL, DEMO_LYRICS } from "./utils/audioDemo";
import { composeTimelineAudio } from "./utils/composeAudio";
import {
  buildNarrationLines,
  createEditorialConfig,
  isNarrationLine,
  loadBrandKit,
  saveBrandKit,
  shiftLines,
} from "./utils/editorial";

function getInitialStepFromPath(): StudioStep {
  if (typeof window === "undefined") return "upload";
  const normalized = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  if (normalized === "/dokumentasi" || normalized === "/docs") return "docs";
  return "upload";
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Gagal membaca file audio."));
    reader.readAsDataURL(file);
  });
}

function probeAudioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const temp = new Audio();
    temp.preload = "metadata";
    temp.onloadedmetadata = () => {
      resolve(Number.isFinite(temp.duration) && temp.duration > 0 ? temp.duration : 180);
    };
    temp.onerror = () => resolve(180);
    temp.src = url;
  });
}

function seekAudioTo(audioEl: HTMLAudioElement, targetTime: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(audioEl.currentTime - targetTime) < 0.05) {
      resolve();
      return;
    }
    const onSeeked = () => {
      audioEl.removeEventListener("seeked", onSeeked);
      resolve();
    };
    audioEl.addEventListener("seeked", onSeeked);
    audioEl.currentTime = targetTime;
    setTimeout(() => {
      audioEl.removeEventListener("seeked", onSeeked);
      resolve();
    }, 350);
  });
}

function parseTitleAndArtist(filename: string): { title: string; artist: string } {
  const base = filename.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim();
  const parts = base.split(" - ");
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(" - ").trim(),
    };
  }
  return { title: base, artist: "" };
}

function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function subtitleCuesToLyricLines(cues: ClipSubtitleCue[]): LyricLine[] {
  return cues
    .map((cue, idx) => {
      const text = cue.words.join(" ").trim();
      if (!text) return null;
      const startTime = Number(Math.max(0, cue.start).toFixed(2));
      const endTime = Number(Math.max(startTime + 0.25, cue.end).toFixed(2));
      return {
        id: `clip-line-${idx + 1}-${Math.round(startTime * 100)}`,
        startTime,
        endTime,
        text,
        words: buildWordsForLine(text, startTime, endTime),
      } as LyricLine;
    })
    .filter((item): item is LyricLine => item !== null);
}

export default function App() {
  const [activeStep, setActiveStep] = useState<StudioStep>(getInitialStepFromPath);
  const [inspectorTab, setInspectorTab] = useState<"lyrics" | "visual" | "editorial">("lyrics");
  const [highlightTrim, setHighlightTrim] = useState<boolean>(false);

  useEffect(() => {
    const onPopState = () => {
      setActiveStep(getInitialStepFromPath());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileFormat, setFileFormat] = useState<string | null>(null);
  const [duration, setDuration] = useState<number>(0);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(0);
  const [playOnlyTrimmed, setPlayOnlyTrimmed] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.85);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  const [transcriptionEngine, setTranscriptionEngine] = useState<TranscriptionEngine>("gemini");
  const [availableEngines, setAvailableEngines] = useState<{ gemini: boolean; claude: boolean }>({
    gemini: false,
    claude: false,
  });
  const [isImportingYoutube, setIsImportingYoutube] = useState<boolean>(false);
  const [youtubeError, setYoutubeError] = useState<string | null>(null);
  const [isAnalyzingClipper, setIsAnalyzingClipper] = useState<boolean>(false);
  const [clipperError, setClipperError] = useState<string | null>(null);
  const [clipperResult, setClipperResult] = useState<ClipperAnalyzeResult | null>(null);
  const [importingClipId, setImportingClipId] = useState<string | null>(null);
  const [lastClipExport, setLastClipExport] = useState<ClipExportInfo | null>(null);
  const [languageHint, setLanguageHint] = useState<string>("auto");
  const [knownLyrics, setKnownLyrics] = useState<string>("");
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [transcriptionProgress, setTranscriptionProgress] = useState<string | null>(null);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/transcription-config")
      .then((res) => (res.ok ? res.json() : null))
      .then((cfg: { gemini?: boolean; claude?: boolean } | null) => {
        if (!active || !cfg) return;
        const next = {
          gemini: Boolean(cfg.gemini),
          claude: Boolean(cfg.claude),
        };
        setAvailableEngines(next);
        if (next.gemini && !next.claude) {
          setTranscriptionEngine("gemini");
        } else if (next.claude && !next.gemini) {
          setTranscriptionEngine("claude");
        } else if (next.gemini && next.claude) {
          setTranscriptionEngine("gemini");
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [config, setConfig] = useState<VisualConfig>({
    visualPreset: "aurora",
    lyricStyle: "karaoke",
    aspectRatio: "16:9",
    colorTheme: "cobalt",
    lyricFont: "display",
    songTitle: "",
    artistName: "",
    coverArtUrl: null,
    backgroundImageUrl: null,
    backgroundOverlayOpacity: 0.45,
    backgroundBlur: 0,
    showTitleCard: true,
    showSpectrum: true,
    particleIntensity: 0.7,
    lyricSizeScale: 1,
  });

  const [editorial, setEditorial] = useState<EditorialConfig>(() =>
    createEditorialConfig(loadBrandKit())
  );
  const [narrationTakes, setNarrationTakes] = useState<
    Record<NarrationSlot, NarrationTake | null>
  >({ intro: null, outro: null });
  const [isComposing, setIsComposing] = useState<boolean>(false);
  const [composeError, setComposeError] = useState<string | null>(null);
  const [showSafeGuide, setShowSafeGuide] = useState<boolean>(false);
  const [isDrafting, setIsDrafting] = useState<boolean>(false);
  const [draftError, setDraftError] = useState<string | null>(null);

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportStatusText, setExportStatusText] = useState<string | null>(null);
  const [exportResolution, setExportResolution] = useState<ExportResolution>("720p");
  const [exportedResolution, setExportedResolution] = useState<ExportResolution>("720p");
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportedExtension, setExportedExtension] = useState<string>("mp4");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadSectionRef = useRef<HTMLDivElement | null>(null);
  const trimSectionRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const rendererRef = useRef<LyricVideoRenderer>(new LyricVideoRenderer());

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const speakerGainRef = useRef<GainNode | null>(null);
  const streamDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const sourceAttachedRef = useRef<boolean>(false);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const exportCanceledRef = useRef<boolean>(false);

  const lyricsRef = useRef<LyricLine[]>(lyrics);
  const configRef = useRef<VisualConfig>(config);
  const isPlayingRef = useRef<boolean>(isPlaying);
  const isExportingRef = useRef<boolean>(isExporting);
  const durationRef = useRef<number>(duration);
  const trimStartRef = useRef<number>(trimStart);
  const trimEndRef = useRef<number>(trimEnd);
  const playOnlyTrimmedRef = useRef<boolean>(playOnlyTrimmed);

  // Klip asli (tanpa narasi) disimpan agar narasi bisa direkam ulang tanpa menumpuk.
  const baseAudioRef = useRef<Blob | null>(null);
  const clipOffsetRef = useRef<number>(0);
  const composeSeqRef = useRef<number>(0);
  const takesRef = useRef<Record<NarrationSlot, NarrationTake | null>>(narrationTakes);
  const audioUrlRef = useRef<string | null>(audioUrl);
  const lastClipExportRef = useRef<ClipExportInfo | null>(lastClipExport);
  const editorialRef = useRef<EditorialRenderState>({ ...editorial, timelineStart: 0 });

  useEffect(() => {
    audioUrlRef.current = audioUrl;
  }, [audioUrl]);

  useEffect(() => {
    lastClipExportRef.current = lastClipExport;
  }, [lastClipExport]);

  const showSafeGuideRef = useRef<boolean>(showSafeGuide);

  useEffect(() => {
    showSafeGuideRef.current = showSafeGuide;
  }, [showSafeGuide]);

  useEffect(() => {
    editorialRef.current = { ...editorial, timelineStart: trimStart };
  }, [editorial, trimStart]);

  useEffect(() => {
    saveBrandKit(editorial.brand);
  }, [editorial.brand]);

  useEffect(() => {
    // Kanvas hanya memakai font yang sudah dimuat; muat font Arab untuk kartu dalil.
    void document.fonts?.load('700 32px "Amiri"').catch(() => undefined);
  }, []);

  // Teks narasi di layar selalu mengikuti naskah dan posisi segmen narasi.
  useEffect(() => {
    const narrationLines = buildNarrationLines(
      editorial.segments,
      editorial.introScript,
      editorial.outroScript
    );
    setLyrics((prev) => {
      const clipLines = prev.filter((line) => !isNarrationLine(line));
      if (narrationLines.length === 0 && clipLines.length === prev.length) return prev;
      return [...clipLines, ...narrationLines].sort((a, b) => a.startTime - b.startTime);
    });
  }, [editorial.segments, editorial.introScript, editorial.outroScript]);

  useEffect(() => {
    lyricsRef.current = lyrics;
  }, [lyrics]);

  useEffect(() => {
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    isExportingRef.current = isExporting;
  }, [isExporting]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    trimStartRef.current = trimStart;
  }, [trimStart]);

  useEffect(() => {
    trimEndRef.current = trimEnd;
  }, [trimEnd]);

  useEffect(() => {
    playOnlyTrimmedRef.current = playOnlyTrimmed;
  }, [playOnlyTrimmed]);

  const ensureAudioGraph = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl) return;

    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioCtxRef.current = new AudioCtx();
    }

    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (!sourceAttachedRef.current) {
      const source = ctx.createMediaElementSource(audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.78;

      const speakerGain = ctx.createGain();
      speakerGain.gain.value = isMuted ? 0 : volume;

      const streamDest = ctx.createMediaStreamDestination();

      source.connect(analyser);
      analyser.connect(speakerGain);
      speakerGain.connect(ctx.destination);
      analyser.connect(streamDest);

      analyserRef.current = analyser;
      speakerGainRef.current = speakerGain;
      streamDestRef.current = streamDest;
      freqDataRef.current = new Uint8Array(analyser.frequencyBinCount);
      sourceAttachedRef.current = true;
    }
  }, [isMuted, volume]);

  useEffect(() => {
    if (speakerGainRef.current && audioCtxRef.current) {
      speakerGainRef.current.gain.setTargetAtTime(
        isMuted ? 0 : volume,
        audioCtxRef.current.currentTime,
        0.02
      );
    }
  }, [volume, isMuted]);

  // 60fps Canvas Render Loop + Trim Boundary Enforcement
  useEffect(() => {
    let rafId = 0;
    let lastUiSync = 0;

    const tick = (now: number) => {
      const canvas = canvasRef.current;
      const audioEl = audioElRef.current;

      if (audioEl && isPlayingRef.current) {
        const endLimit = trimEndRef.current > 0 ? trimEndRef.current : durationRef.current;
        if (isExportingRef.current && endLimit > 0 && audioEl.currentTime >= endLimit - 0.03) {
          audioEl.pause();
          setIsPlaying(false);
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
            mediaRecorderRef.current.stop();
          }
        } else if (
          !isExportingRef.current &&
          playOnlyTrimmedRef.current &&
          endLimit > 0 &&
          audioEl.currentTime >= endLimit
        ) {
          audioEl.pause();
          audioEl.currentTime = trimStartRef.current;
          setIsPlaying(false);
          setCurrentTime(trimStartRef.current);
        }
      }

      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const dims = ASPECT_DIMENSIONS[configRef.current.aspectRatio];
          if (canvas.width !== dims.width || canvas.height !== dims.height) {
            canvas.width = dims.width;
            canvas.height = dims.height;
          }

          if (analyserRef.current && freqDataRef.current && isPlayingRef.current) {
            analyserRef.current.getByteFrequencyData(freqDataRef.current);
          }

          const t = audioEl ? audioEl.currentTime : now / 1000;
          // Panduan safe zone hanya untuk pratinjau; tidak boleh ikut terekam saat ekspor.
          editorialRef.current.showSafeGuide =
            showSafeGuideRef.current && !isExportingRef.current;
          rendererRef.current.renderFrame(
            ctx,
            canvas.width,
            canvas.height,
            t,
            lyricsRef.current,
            configRef.current,
            freqDataRef.current,
            isPlayingRef.current,
            editorialRef.current
          );

          if (audioEl && now - lastUiSync > 70) {
            lastUiSync = now;
            setCurrentTime(audioEl.currentTime);
            if (isExportingRef.current) {
              const span = Math.max(0.5, trimEndRef.current - trimStartRef.current);
              const pct = Math.max(
                0,
                Math.min(0.99, (audioEl.currentTime - trimStartRef.current) / span)
              );
              setExportProgress(pct);
            }
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const resetComposition = useCallback((base: Blob, context: Partial<EditorialConfig> = {}) => {
    baseAudioRef.current = base;
    clipOffsetRef.current = 0;
    composeSeqRef.current += 1;
    Object.values(takesRef.current).forEach((take) => {
      if (take) URL.revokeObjectURL(take.url);
    });
    editorialRef.current.brollImages.forEach((url) => URL.revokeObjectURL(url));
    takesRef.current = { intro: null, outro: null };
    setNarrationTakes(takesRef.current);
    setIsComposing(false);
    setComposeError(null);
    setDraftError(null);
    setEditorial((prev) => ({
      ...createEditorialConfig(prev.brand),
      enabled: prev.enabled,
      ...context,
    }));
  }, []);

  const recompose = useCallback(
    async (takes: Record<NarrationSlot, NarrationTake | null>, sting: boolean) => {
      const base = baseAudioRef.current;
      if (!base) return;
      const seq = ++composeSeqRef.current;
      setIsComposing(true);
      setComposeError(null);
      try {
        let nextBlob: Blob = base;
        let nextOffset = 0;
        let segments: TimelineSegment[] = [];
        if (takes.intro || takes.outro) {
          const result = await composeTimelineAudio({
            clip: base,
            intro: takes.intro?.blob ?? null,
            outro: takes.outro?.blob ?? null,
            sting,
          });
          nextBlob = result.blob;
          nextOffset = result.clipOffset;
          segments = result.segments;
        }
        if (seq !== composeSeqRef.current) return;

        audioElRef.current?.pause();
        setIsPlaying(false);

        const nextUrl = URL.createObjectURL(nextBlob);
        const nextDuration =
          segments.length > 0
            ? segments[segments.length - 1].end
            : await probeAudioDuration(nextUrl);
        if (seq !== composeSeqRef.current) {
          URL.revokeObjectURL(nextUrl);
          return;
        }

        const delta = nextOffset - clipOffsetRef.current;
        clipOffsetRef.current = nextOffset;

        // URL MP3 klip masih dipakai tombol unduh, jadi jangan dicabut di sini.
        const prevUrl = audioUrlRef.current;
        if (prevUrl && prevUrl !== lastClipExportRef.current?.mp3Url) {
          URL.revokeObjectURL(prevUrl);
        }

        setAudioUrl(nextUrl);
        setDuration(nextDuration);
        setTrimStart(0);
        setTrimEnd(nextDuration);
        setCurrentTime(0);
        setLyrics((prev) => shiftLines(prev.filter((line) => !isNarrationLine(line)), delta));
        setEditorial((prev) => ({
          ...prev,
          segments,
          keyPoints: prev.keyPoints.map((k) => ({
            ...k,
            time: Number(Math.max(0, k.time + delta).toFixed(1)),
          })),
          dalils: prev.dalils.map((d) => ({
            ...d,
            startTime: Number(Math.max(0, d.startTime + delta).toFixed(1)),
            endTime: Number(Math.max(0, d.endTime + delta).toFixed(1)),
          })),
        }));
      } catch (err: unknown) {
        if (seq === composeSeqRef.current) {
          setComposeError(
            err instanceof Error ? err.message : "Gagal menggabungkan narasi dengan klip."
          );
        }
      } finally {
        if (seq === composeSeqRef.current) {
          setIsComposing(false);
        }
      }
    },
    []
  );

  const handleTakeChange = useCallback(
    (slot: NarrationSlot, blob: Blob | null) => {
      if (isExportingRef.current || !baseAudioRef.current) return;
      const prev = takesRef.current;
      const prevTake = prev[slot];
      if (prevTake) URL.revokeObjectURL(prevTake.url);
      const next = {
        ...prev,
        [slot]: blob ? { blob, url: URL.createObjectURL(blob) } : null,
      };
      takesRef.current = next;
      setNarrationTakes(next);
      void recompose(next, editorialRef.current.brand.playSting);
    },
    [recompose]
  );

  const handleBrandChange = useCallback(
    (patch: Partial<BrandKit>) => {
      setEditorial((prev) => ({ ...prev, brand: { ...prev.brand, ...patch } }));
      const takes = takesRef.current;
      if (
        typeof patch.playSting === "boolean" &&
        (takes.intro || takes.outro) &&
        !isExportingRef.current
      ) {
        void recompose(takes, patch.playSting);
      }
    },
    [recompose]
  );

  const handleBeforeRecord = useCallback(() => {
    audioElRef.current?.pause();
    setIsPlaying(false);
  }, []);

  const handleDraftEditorial = useCallback(async () => {
    const clipLines = lyricsRef.current.filter((line) => !isNarrationLine(line));
    if (clipLines.length === 0 || isDrafting) return;
    setIsDrafting(true);
    setDraftError(null);
    try {
      const res = await fetch("/api/editorial-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          engine: transcriptionEngine,
          title: configRef.current.songTitle,
          speaker: editorialRef.current.speakerName,
          durationSec: durationRef.current,
          lines: clipLines.map((l) => ({ start: l.startTime, end: l.endTime, text: l.text })),
        }),
      });
      const data = (await res.json()) as {
        hook?: string;
        introScript?: string;
        outroScript?: string;
        keyPoints?: Array<{ time: number; text: string }>;
        highlightWords?: string[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || "Gagal membuat draf editorial.");
      }
      setEditorial((prev) => ({
        ...prev,
        hookText: data.hook || prev.hookText,
        introScript: data.introScript || prev.introScript,
        outroScript: data.outroScript || prev.outroScript,
        highlightWords: prev.highlightWords.trim()
          ? prev.highlightWords
          : (data.highlightWords || []).join(", "),
        keyPoints:
          prev.keyPoints.length > 0
            ? prev.keyPoints
            : (data.keyPoints || []).map((k, idx) => ({
                id: `kp-ai-${Date.now()}-${idx}`,
                time: Number(k.time.toFixed(1)),
                text: k.text,
              })),
      }));
    } catch (err: unknown) {
      setDraftError(err instanceof Error ? err.message : "Gagal membuat draf editorial.");
    } finally {
      setIsDrafting(false);
    }
  }, [isDrafting, transcriptionEngine]);

  const runTranscription = useCallback(
    async (targetFile: File, targetDuration: number) => {
      setIsTranscribing(true);
      setTranscriptionProgress(null);
      setTranscriptionError(null);
      try {
        let data: TranscriptionResult | null = null;

        setTranscriptionProgress(
          transcriptionEngine === "claude"
            ? "Memproses lirik dengan Claude API..."
            : "Mentranskrip audio dengan Gemini API..."
        );

        const audioBase64 =
          transcriptionEngine === "gemini" ? await fileToBase64(targetFile) : undefined;

        const res = await fetch("/api/transcribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64,
            mimeType: targetFile.type,
            fileName: targetFile.name,
            durationSec: targetDuration,
            languageHint,
            knownLyrics,
            engine: transcriptionEngine,
          }),
        });

        const serverData = (await res.json()) as TranscriptionResult & {
          error?: string;
          code?: string;
        };

        if (!res.ok) {
          throw new Error(serverData.error || "Gagal mentranskrip audio.");
        }
        data = serverData;

        if (data && Array.isArray(data.lines) && data.lines.length > 0) {
          // Transkrip dibuat dari klip asli, jadi digeser sejauh durasi narasi pembuka.
          const clipLines = shiftLines(data.lines, clipOffsetRef.current);
          setLyrics((prev) =>
            [...prev.filter(isNarrationLine), ...clipLines].sort(
              (a, b) => a.startTime - b.startTime
            )
          );
          setInspectorTab("lyrics");
          setActiveStep("lyrics");
        } else if (knownLyrics.trim()) {
          const fallbackLines = parseLrcOrPlainLyrics(knownLyrics, targetDuration || 180);
          setLyrics(fallbackLines);
          setInspectorTab("lyrics");
          setActiveStep("lyrics");
        } else {
          setTranscriptionError(
            "Vokal tidak terdeteksi jelas pada audio ini. Anda dapat menambah atau menempel lirik secara manual."
          );
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat transkripsi.";
        setTranscriptionError(msg);
      } finally {
        setIsTranscribing(false);
        setTranscriptionProgress(null);
      }
    },
    [knownLyrics, languageHint, transcriptionEngine]
  );

  const handleFileSelected = useCallback(
    async (file: File, metaOverride?: { title?: string; artist?: string; skipTranscribe?: boolean }) => {
      if (isExporting) return;

      if (audioElRef.current) {
        audioElRef.current.pause();
      }
      setIsPlaying(false);
      setCurrentTime(0);

      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
      }
      if (exportedVideoUrl) {
        URL.revokeObjectURL(exportedVideoUrl);
        setExportedVideoUrl(null);
      }

      const newUrl = URL.createObjectURL(file);
      const ext = file.name.split(".").pop()?.toUpperCase() || "AUDIO";
      const parsed = parseTitleAndArtist(file.name);
      const title = metaOverride?.title || parsed.title;
      const artist = metaOverride?.artist ?? parsed.artist;
      const detectedDuration = await probeAudioDuration(newUrl);

      resetComposition(file);
      setAudioUrl(newUrl);
      setAudioFile(file);
      setFileName(file.name);
      setFileFormat(ext);
      setDuration(detectedDuration);
      setTrimStart(0);
      setTrimEnd(detectedDuration);
      setLyrics([]);
      setTranscriptionError(null);
      setYoutubeError(null);
      setConfig((prev) => ({
        ...prev,
        songTitle: title,
        artistName: artist,
      }));

      if (!metaOverride?.skipTranscribe) {
        await runTranscription(file, detectedDuration);
      }
    },
    [audioUrl, exportedVideoUrl, isExporting, resetComposition, runTranscription]
  );

  const handleImportYoutube = useCallback(
    async (url: string) => {
      if (isExporting || isImportingYoutube) return;
      setIsImportingYoutube(true);
      setYoutubeError(null);
      setTranscriptionError(null);
      try {
        const res = await fetch("/api/youtube-mp3", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url }),
        });

        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errData.error || "Gagal mengunduh audio dari YouTube.");
        }

        const rawTitle = res.headers.get("X-Audio-Title");
        const rawArtist = res.headers.get("X-Audio-Artist");
        const title = rawTitle ? decodeURIComponent(rawTitle) : "YouTube Audio";
        const artist = rawArtist ? decodeURIComponent(rawArtist) : "";
        const safeFileName = `${title}.mp3`.replace(/[<>:"/\\|?*]+/g, " ").trim();

        const mp3Blob = await res.blob();
        const mp3File = new File([mp3Blob], safeFileName, { type: "audio/mpeg" });

        setActiveStep("upload");
        await handleFileSelected(mp3File, { title, artist });
      } catch (err: unknown) {
        setYoutubeError(
          err instanceof Error ? err.message : "Terjadi kesalahan saat mengimpor URL YouTube."
        );
      } finally {
        setIsImportingYoutube(false);
      }
    },
    [handleFileSelected, isExporting, isImportingYoutube]
  );

  const handleAnalyzeClipper = useCallback(
    async (url: string) => {
      if (isExporting || isAnalyzingClipper || isImportingYoutube) return;
      setIsAnalyzingClipper(true);
      setClipperError(null);
      setYoutubeError(null);
      setClipperResult(null);
      try {
        const res = await fetch("/api/youtube-clipper-analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url, engine: transcriptionEngine }),
        });
        const data = (await res.json()) as ClipperAnalyzeResult & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || "Gagal menganalisis video YouTube dengan Clipper AI.");
        }
        setClipperResult(data);
      } catch (err: unknown) {
        setClipperError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat menganalisis momen menarik YouTube."
        );
      } finally {
        setIsAnalyzingClipper(false);
      }
    },
    [isAnalyzingClipper, isExporting, isImportingYoutube, transcriptionEngine]
  );

  const handleImportClip = useCallback(
    async (
      candidate: ClipCandidate,
      options: { includeSfx: boolean; bgmMode: ClipBgmMode }
    ) => {
      if (!clipperResult || isExporting || importingClipId) return;
      setImportingClipId(candidate.id);
      setClipperError(null);
      setTranscriptionError(null);
      try {
        const res = await fetch("/api/youtube-clip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: clipperResult.sourceUrl,
            clipId: candidate.id,
            title: candidate.title,
            startSec: candidate.startSec,
            endSec: candidate.endSec,
            includeSfx: options.includeSfx,
            bgmMode: options.bgmMode,
            sceneCues: candidate.sceneCues,
            sfxEvents: candidate.sfxEvents,
            subtitles: candidate.subtitles,
          }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          fileName?: string;
          sizeBytes?: number;
          qa?: ClipQaReport;
          timeline?: ClipTimelineJson;
          error?: string;
        };
        if (!res.ok || !data.audioBase64 || !data.fileName || !data.qa || !data.timeline) {
          throw new Error(data.error || "Gagal memotong dan memproses klip audio.");
        }

        if (audioElRef.current) {
          audioElRef.current.pause();
        }
        if (audioUrl && audioUrl !== lastClipExport?.mp3Url) {
          URL.revokeObjectURL(audioUrl);
        }
        if (lastClipExport) {
          URL.revokeObjectURL(lastClipExport.mp3Url);
          URL.revokeObjectURL(lastClipExport.jsonUrl);
        }
        if (exportedVideoUrl) {
          URL.revokeObjectURL(exportedVideoUrl);
          setExportedVideoUrl(null);
        }

        const mp3Blob = base64ToBlob(data.audioBase64, data.mimeType || "audio/mpeg");
        const mp3Url = URL.createObjectURL(mp3Blob);
        const mp3File = new File([mp3Blob], data.fileName, { type: "audio/mpeg" });
        const jsonBlob = new Blob([JSON.stringify(data.timeline, null, 2)], {
          type: "application/json",
        });
        const jsonUrl = URL.createObjectURL(jsonBlob);

        const detectedDuration = data.qa.durationSec || (await probeAudioDuration(mp3Url));
        const clipLines = subtitleCuesToLyricLines(data.timeline.subtitles);

        const channelName = clipperResult.channel || "";
        resetComposition(mp3Blob, {
          speakerName: channelName,
          kajianTitle: clipperResult.title || "",
          sourceLabel: [channelName, clipperResult.title].filter(Boolean).join(" — "),
          sourceUrl: clipperResult.sourceUrl,
        });
        setAudioUrl(mp3Url);
        setAudioFile(mp3File);
        setFileName(data.fileName);
        setFileFormat("MP3");
        setDuration(detectedDuration);
        setTrimStart(0);
        setTrimEnd(detectedDuration);
        setCurrentTime(0);
        setIsPlaying(false);
        setLyrics(clipLines);
        setTranscriptionError(null);
        setYoutubeError(null);
        setLastClipExport({
          clipId: candidate.id,
          title: candidate.title,
          fileName: data.fileName,
          mp3Url,
          jsonUrl,
          sizeBytes: data.sizeBytes || mp3Blob.size,
          qa: data.qa,
          sfxCount: data.timeline.sfx_events.length,
          bgmMode: data.timeline.bgm_mode,
        });
        setConfig((prev) => ({
          ...prev,
          songTitle: candidate.title,
          artistName: clipperResult.channel || "",
        }));
        setActiveStep("lyrics");
        setInspectorTab("lyrics");
      } catch (err: unknown) {
        setClipperError(
          err instanceof Error
            ? err.message
            : "Terjadi kesalahan saat mengimpor klip ke Audiopot."
        );
      } finally {
        setImportingClipId(null);
      }
    },
    [
      audioUrl,
      clipperResult,
      exportedVideoUrl,
      importingClipId,
      isExporting,
      lastClipExport,
      resetComposition,
    ]
  );

  const handleLoadDemo = useCallback(async () => {
    if (isExporting) return;

    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
    }
    if (exportedVideoUrl) {
      URL.revokeObjectURL(exportedVideoUrl);
      setExportedVideoUrl(null);
    }

    const demoBlob = createDemoTrackWavBlob();
    const demoUrl = URL.createObjectURL(demoBlob);
    const demoFile = new File([demoBlob], "Senja di Horizon (Demo).wav", { type: "audio/wav" });

    resetComposition(demoBlob);
    setAudioUrl(demoUrl);
    setAudioFile(demoFile);
    setFileName("Senja di Horizon (Demo).wav");
    setFileFormat("WAV");
    setDuration(26.5);
    setTrimStart(0);
    setTrimEnd(26.5);
    setCurrentTime(0);
    setLyrics(DEMO_LYRICS);
    setTranscriptionError(null);
    setActiveStep("lyrics");
    setInspectorTab("lyrics");
    setConfig((prev) => ({
      ...prev,
      songTitle: "Senja di Horizon",
      artistName: "Audiopot Demo",
      coverArtUrl: DEMO_COVER_URL,
      colorTheme: "amber",
      visualPreset: "aurora",
      lyricStyle: "karaoke",
    }));

    setTimeout(async () => {
      try {
        await ensureAudioGraph();
        if (audioElRef.current) {
          audioElRef.current.currentTime = 0;
          await audioElRef.current.play();
          setIsPlaying(true);
        }
      } catch {
        // Ignore autoplay block
      }
    }, 120);
  }, [audioUrl, ensureAudioGraph, exportedVideoUrl, isExporting, resetComposition]);

  const handleSelectStep = useCallback(
    (step: StudioStep) => {
      const prevStep = activeStep;
      setActiveStep(step);
      setHighlightTrim(false);

      if (step === "docs") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (step === "import") {
        setTimeout(() => {
          uploadSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 40);
        return;
      }

      if (step === "upload") {
        setTimeout(() => {
          uploadSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          if (prevStep === "upload" && !audioUrl) {
            fileInputRef.current?.click();
          }
        }, 40);
        return;
      }

      if (step === "lyrics") {
        setInspectorTab("lyrics");
        return;
      }

      if (step === "visual") {
        setInspectorTab("visual");
        return;
      }

      if (step === "trim") {
        setHighlightTrim(true);
        setTimeout(() => {
          trimSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    },
    [activeStep, audioUrl]
  );

  const handleTogglePlay = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl || !audioUrl || isExporting) return;

    await ensureAudioGraph();

    if (audioEl.paused) {
      if (
        playOnlyTrimmed &&
        (audioEl.currentTime < trimStart || audioEl.currentTime >= trimEnd - 0.1)
      ) {
        audioEl.currentTime = trimStart;
        setCurrentTime(trimStart);
      }
      await audioEl.play();
      setIsPlaying(true);
    } else {
      audioEl.pause();
      setIsPlaying(false);
    }
  }, [audioUrl, ensureAudioGraph, isExporting, playOnlyTrimmed, trimEnd, trimStart]);

  const handleSeek = useCallback((time: number) => {
    const audioEl = audioElRef.current;
    if (!audioEl) return;
    audioEl.currentTime = time;
    setCurrentTime(time);
  }, []);

  const handleRestart = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl || !audioUrl) return;
    await ensureAudioGraph();
    const target = playOnlyTrimmed ? trimStart : 0;
    audioEl.currentTime = target;
    setCurrentTime(target);
    if (!isPlaying) {
      await audioEl.play();
      setIsPlaying(true);
    }
  }, [audioUrl, ensureAudioGraph, isPlaying, playOnlyTrimmed, trimStart]);

  const handlePlayTrimmedSegment = useCallback(async () => {
    const audioEl = audioElRef.current;
    if (!audioEl || !audioUrl || isExporting) return;
    await ensureAudioGraph();
    setPlayOnlyTrimmed(true);
    await seekAudioTo(audioEl, trimStart);
    setCurrentTime(trimStart);
    await audioEl.play();
    setIsPlaying(true);
  }, [audioUrl, ensureAudioGraph, isExporting, trimStart]);

  const handleTrimChange = useCallback(
    (newStart: number, newEnd: number) => {
      const clampedStart = Math.max(0, Math.min(newStart, duration - 0.5));
      const clampedEnd = Math.min(duration, Math.max(clampedStart + 0.5, newEnd));
      setTrimStart(Number(clampedStart.toFixed(2)));
      setTrimEnd(Number(clampedEnd.toFixed(2)));
    },
    [duration]
  );

  const handleResetTrim = useCallback(() => {
    setTrimStart(0);
    setTrimEnd(duration);
  }, [duration]);

  const handleExportVideo = useCallback(async () => {
    const canvas = canvasRef.current;
    const audioEl = audioElRef.current;
    if (!canvas || !audioEl || !audioUrl || isExporting || isComposing) return;

    if (activeStep === "docs") {
      setActiveStep("trim");
    }

    if (typeof MediaRecorder === "undefined") {
      setTranscriptionError("Browser Anda belum mendukung perekaman video MediaRecorder.");
      return;
    }

    await ensureAudioGraph();
    if (!streamDestRef.current) return;

    if (exportedVideoUrl) {
      URL.revokeObjectURL(exportedVideoUrl);
      setExportedVideoUrl(null);
    }

    exportCanceledRef.current = false;
    const targetResolution = exportResolution;
    const targetAspect = configRef.current.aspectRatio;
    const dims = ASPECT_DIMENSIONS[targetAspect];
    const targetDims =
      targetResolution === "480p"
        ? targetAspect === "16:9"
          ? { width: 854, height: 480 }
          : targetAspect === "9:16"
          ? { width: 480, height: 854 }
          : { width: 480, height: 480 }
        : targetAspect === "16:9"
        ? { width: 1280, height: 720 }
        : targetAspect === "9:16"
        ? { width: 720, height: 1280 }
        : { width: 720, height: 720 };

    isExportingRef.current = true;
    setIsExporting(true);
    setExportProgress(0);
    setExportStatusText(`Merekam Video Klip MP4 (${targetResolution})...`);
    setExportedExtension("mp4");

    audioEl.pause();
    await seekAudioTo(audioEl, trimStart);
    setCurrentTime(trimStart);

    const canvasStream = canvas.captureStream(30);
    const audioTracks = streamDestRef.current.stream.getAudioTracks();
    const combinedStream = new MediaStream([
      ...canvasStream.getVideoTracks(),
      ...audioTracks,
    ]);

    const candidateMimes = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1,mp4a",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const isNativeMp4 = mimeType.includes("mp4");
    const needsResize = dims.width !== targetDims.width || dims.height !== targetDims.height;

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(combinedStream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: targetResolution === "480p" ? 2_500_000 : 5_000_000,
    });
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    recorder.onstop = async () => {
      canvasStream.getTracks().forEach((track) => track.stop());
      setIsPlaying(false);

      if (exportCanceledRef.current || chunks.length === 0) {
        setIsExporting(false);
        setExportStatusText(null);
        return;
      }

      const rawBlob = new Blob(chunks, { type: mimeType || "video/webm" });
      let finalBlob: Blob = rawBlob;
      const finalExt = "mp4";

      if (!isNativeMp4 || needsResize) {
        try {
          setExportStatusText(`Mengonversi video ke MP4 ${targetResolution}...`);
          setExportProgress(0.99);
          const query = new URLSearchParams({
            resolution: targetResolution,
            aspect: targetAspect,
          });
          const convertRes = await fetch(`/api/convert-mp4?${query.toString()}`, {
            method: "POST",
            headers: {
              "Content-Type": rawBlob.type || "video/webm",
            },
            body: rawBlob,
          });
          if (!convertRes.ok) {
            const errJson = (await convertRes.json().catch(() => ({}))) as { error?: string };
            throw new Error(errJson.error || "Gagal mengonversi ke MP4.");
          }
          finalBlob = await convertRes.blob();
        } catch (err: unknown) {
          console.error("MP4 conversion failed:", err);
          setTranscriptionError(
            err instanceof Error
              ? err.message
              : "Gagal mengonversi rekaman ke MP4 di server."
          );
          setIsExporting(false);
          setExportStatusText(null);
          return;
        }
      }

      const url = URL.createObjectURL(finalBlob);
      setExportedExtension(finalExt);
      setExportedResolution(targetResolution);
      setExportedVideoUrl(url);
      setExportProgress(1);
      setIsExporting(false);
      setExportStatusText(null);

      const safeName = (configRef.current.songTitle || "audiopot-video")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}-${targetResolution}.${finalExt}`;
      a.click();
    };

    recorder.start(250);
    try {
      await audioEl.play();
      setIsPlaying(true);
    } catch {
      exportCanceledRef.current = true;
      recorder.stop();
    }
  }, [
    activeStep,
    audioUrl,
    ensureAudioGraph,
    exportResolution,
    exportedVideoUrl,
    isComposing,
    isExporting,
    trimStart,
  ]);

  const handleCancelExport = useCallback(() => {
    exportCanceledRef.current = true;
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsExporting(false);
    setExportStatusText(null);
    setIsPlaying(false);
  }, []);

  const handleUpdateLine = useCallback(
    (id: string, patch: Partial<Pick<LyricLine, "text" | "startTime" | "endTime" | "section">>) => {
      setLyrics((prev) =>
        prev.map((line) => {
          if (line.id !== id) return line;
          const updated = { ...line, ...patch };
          updated.words = buildWordsForLine(updated.text, updated.startTime, updated.endTime);
          return updated;
        })
      );
    },
    []
  );

  const handleMarkStartNow = useCallback((id: string) => {
    const t = audioElRef.current ? Number(audioElRef.current.currentTime.toFixed(2)) : 0;
    setLyrics((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line;
        const nextEnd = Math.max(t + 1.2, line.endTime);
        return {
          ...line,
          startTime: t,
          endTime: Number(nextEnd.toFixed(2)),
          words: buildWordsForLine(line.text, t, nextEnd),
        };
      })
    );
  }, []);

  const handleMarkEndNow = useCallback((id: string) => {
    const t = audioElRef.current ? Number(audioElRef.current.currentTime.toFixed(2)) : 0;
    setLyrics((prev) =>
      prev.map((line) => {
        if (line.id !== id) return line;
        const nextEnd = Math.max(line.startTime + 0.35, t);
        return {
          ...line,
          endTime: Number(nextEnd.toFixed(2)),
          words: buildWordsForLine(line.text, line.startTime, nextEnd),
        };
      })
    );
  }, []);

  const handleSplitLine = useCallback((id: string) => {
    setLyrics((prev) => {
      const idx = prev.findIndex((l) => l.id === id);
      if (idx === -1) return prev;
      const line = prev[idx];
      const words = line.text.trim().split(/\s+/).filter(Boolean);
      if (words.length < 2) return prev;

      const splitPoint = Math.ceil(words.length / 2);
      const firstText = words.slice(0, splitPoint).join(" ");
      const secondText = words.slice(splitPoint).join(" ");
      const midTime = Number(((line.startTime + line.endTime) / 2).toFixed(2));

      const firstLine: LyricLine = {
        ...line,
        endTime: Math.max(line.startTime + 0.3, midTime - 0.05),
        text: firstText,
        words: buildWordsForLine(
          firstText,
          line.startTime,
          Math.max(line.startTime + 0.3, midTime - 0.05)
        ),
      };
      const secondLine: LyricLine = {
        id: `${line.id}-b-${Date.now()}`,
        startTime: midTime,
        endTime: Math.max(midTime + 0.3, line.endTime),
        text: secondText,
        section: line.section,
        words: buildWordsForLine(secondText, midTime, Math.max(midTime + 0.3, line.endTime)),
      };

      const next = [...prev];
      next.splice(idx, 1, firstLine, secondLine);
      return next;
    });
  }, []);

  const handleShiftAllLyrics = useCallback(
    (deltaSec: number) => {
      setLyrics((prev) =>
        prev.map((line) => {
          const maxDur = duration > 0 ? duration : 999;
          const nextStart = Math.max(
            0,
            Math.min(maxDur - 0.5, Number((line.startTime + deltaSec).toFixed(2)))
          );
          const nextEnd = Math.max(
            nextStart + 0.35,
            Math.min(maxDur, Number((line.endTime + deltaSec).toFixed(2)))
          );
          return {
            ...line,
            startTime: nextStart,
            endTime: nextEnd,
            words: buildWordsForLine(line.text, nextStart, nextEnd),
          };
        })
      );
    },
    [duration]
  );

  const handleBulkReplaceText = useCallback((multilineText: string) => {
    const editedLines = multilineText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    setLyrics((prev) => {
      if (editedLines.length === 0) return prev;
      return editedLines.map((text, idx) => {
        const existing = prev[idx];
        if (existing) {
          return {
            ...existing,
            text,
            words: buildWordsForLine(text, existing.startTime, existing.endTime),
          };
        }
        const lastEnd = prev[prev.length - 1]?.endTime || 0;
        const startTime = Number((lastEnd + (idx - prev.length) * 3 + 0.3).toFixed(2));
        const endTime = Number((startTime + 2.8).toFixed(2));
        return {
          id: `bulk-${idx}-${Date.now()}`,
          startTime,
          endTime,
          text,
          words: buildWordsForLine(text, startTime, endTime),
        };
      });
    });
  }, []);

  const handleAddLine = useCallback(() => {
    const start = audioElRef.current ? Number(audioElRef.current.currentTime.toFixed(2)) : 0;
    const end = Number(Math.min(duration || start + 4, start + 3.5).toFixed(2));
    const newLine: LyricLine = {
      id: `line-${Date.now()}`,
      startTime: start,
      endTime: Math.max(start + 0.5, end),
      text: "Baris lirik baru",
      words: buildWordsForLine("Baris lirik baru", start, Math.max(start + 0.5, end)),
    };
    setLyrics((prev) => [...prev, newLine].sort((a, b) => a.startTime - b.startTime));
  }, [duration]);

  const handleDeleteLine = useCallback((id: string) => {
    setLyrics((prev) => prev.filter((l) => l.id !== id));
  }, []);

  const handleImportText = useCallback(
    (rawText: string) => {
      const parsed = parseLrcOrPlainLyrics(rawText, duration || 180);
      setLyrics(parsed);
    },
    [duration]
  );

  const isTrimmed = duration > 0 && (trimStart > 0.1 || trimEnd < duration - 0.1);

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F4F6FA] flex flex-col">
      <StudioHeader
        activeStep={activeStep}
        onSelectStep={handleSelectStep}
        onExportVideo={handleExportVideo}
        exportResolution={exportResolution}
        onExportResolutionChange={setExportResolution}
        hasAudio={Boolean(audioUrl)}
        isExporting={isExporting}
        isTrimmed={isTrimmed}
      />

      <audio
        ref={audioElRef}
        src={audioUrl || undefined}
        onLoadedMetadata={() => {
          if (audioElRef.current && Number.isFinite(audioElRef.current.duration)) {
            const d = audioElRef.current.duration;
            setDuration(d);
            setTrimStart(0);
            setTrimEnd(d);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (
            isExportingRef.current &&
            mediaRecorderRef.current &&
            mediaRecorderRef.current.state !== "inactive"
          ) {
            mediaRecorderRef.current.stop();
          }
        }}
        className="hidden"
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {activeStep === "docs" ? (
          <DocumentationPage onBackToStudio={() => handleSelectStep("upload")} />
        ) : (
          <>
            <div ref={uploadSectionRef}>
              <AudioUploadCard
                mode={activeStep === "import" ? "import" : "upload"}
                onBackToUpload={() => handleSelectStep("upload")}
                fileName={fileName}
                fileFormat={fileFormat}
                durationSec={duration}
                lineCount={lyrics.length}
                isTranscribing={isTranscribing}
                transcriptionProgress={transcriptionProgress}
                transcriptionError={transcriptionError}
                transcriptionEngine={transcriptionEngine}
                showEngineSelector={availableEngines.gemini && availableEngines.claude}
                onTranscriptionEngineChange={setTranscriptionEngine}
                languageHint={languageHint}
                onLanguageHintChange={setLanguageHint}
                knownLyrics={knownLyrics}
                onKnownLyricsChange={setKnownLyrics}
                onFileSelected={handleFileSelected}
                onImportYoutube={handleImportYoutube}
                isImportingYoutube={isImportingYoutube}
                youtubeError={youtubeError}
                onAnalyzeClipper={handleAnalyzeClipper}
                isAnalyzingClipper={isAnalyzingClipper}
                clipperError={clipperError}
                clipperResult={clipperResult}
                importingClipId={importingClipId}
                lastClipExport={lastClipExport}
                onImportClip={handleImportClip}
                onTranscribe={() => {
                  if (audioFile) {
                    runTranscription(audioFile, duration || 180);
                  }
                }}
                onLoadDemo={handleLoadDemo}
                fileInputRef={fileInputRef}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-5 items-start">
              <VideoPreviewStage
                canvasRef={canvasRef}
                trimSectionRef={trimSectionRef}
                highlightTrim={highlightTrim}
                config={config}
                lyrics={lyrics}
                hasAudio={Boolean(audioUrl)}
                isPlaying={isPlaying}
                currentTime={currentTime}
                duration={duration}
                trimStart={trimStart}
                trimEnd={trimEnd}
                playOnlyTrimmed={playOnlyTrimmed}
                volume={volume}
                isMuted={isMuted}
                isExporting={isExporting}
                exportProgress={exportProgress}
                exportStatusText={exportStatusText}
                exportedVideoUrl={exportedVideoUrl}
                exportedExtension={exportedExtension}
                exportedResolution={exportedResolution}
                onTogglePlay={handleTogglePlay}
                onSeek={handleSeek}
                onRestart={handleRestart}
                onPlayTrimmedSegment={handlePlayTrimmedSegment}
                onTogglePlayOnlyTrimmed={() => setPlayOnlyTrimmed((v) => !v)}
                onTrimChange={handleTrimChange}
                onResetTrim={handleResetTrim}
                onVolumeChange={(v) => {
                  setVolume(v);
                  if (v > 0 && isMuted) setIsMuted(false);
                }}
                onToggleMute={() => setIsMuted((m) => !m)}
                onCancelExport={handleCancelExport}
                onDismissExportUrl={() => setExportedVideoUrl(null)}
              />

              {/* Right Studio Inspector */}
              <aside className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 sm:p-5 flex flex-col">
                <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0D12] border border-white/[0.06] mb-4">
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab("lyrics");
                      setActiveStep("lyrics");
                      setHighlightTrim(false);
                    }}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inspectorTab === "lyrics"
                        ? "bg-[#1C202E] text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Editor Lirik
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab("visual");
                      setActiveStep("visual");
                      setHighlightTrim(false);
                    }}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inspectorTab === "visual"
                        ? "bg-[#1C202E] text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Gaya Visual
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInspectorTab("editorial");
                      setHighlightTrim(false);
                    }}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      inspectorTab === "editorial"
                        ? "bg-[#1C202E] text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Nilai Tambah
                  </button>
                </div>

                {inspectorTab === "lyrics" ? (
                  <LyricEditorPanel
                    lyrics={lyrics}
                    currentTime={currentTime}
                    duration={duration}
                    trimStart={trimStart}
                    trimEnd={trimEnd}
                    songTitle={config.songTitle}
                    artistName={config.artistName}
                    hasAudio={Boolean(audioUrl)}
                    onSeek={handleSeek}
                    onUpdateLine={handleUpdateLine}
                    onMarkStartNow={handleMarkStartNow}
                    onMarkEndNow={handleMarkEndNow}
                    onSplitLine={handleSplitLine}
                    onShiftAllLyrics={handleShiftAllLyrics}
                    onBulkReplaceText={handleBulkReplaceText}
                    onAddLine={handleAddLine}
                    onDeleteLine={handleDeleteLine}
                    onImportText={handleImportText}
                  />
                ) : inspectorTab === "visual" ? (
                  <VisualInspector
                    config={config}
                    onChange={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
                  />
                ) : (
                  <EditorialPanel
                    editorial={editorial}
                    takes={narrationTakes}
                    hasAudio={Boolean(audioUrl) && !isExporting}
                    currentTime={currentTime}
                    duration={Math.max(0, trimEnd - trimStart)}
                    isPortrait={config.aspectRatio === "9:16"}
                    isShortsCaption={config.lyricStyle === "shorts"}
                    onUseShortsCaption={() =>
                      setConfig((prev) => ({ ...prev, lyricStyle: "shorts" }))
                    }
                    showSafeGuide={showSafeGuide}
                    onToggleSafeGuide={setShowSafeGuide}
                    clipTitle={config.songTitle}
                    isComposing={isComposing}
                    composeError={composeError}
                    isDrafting={isDrafting}
                    draftError={draftError}
                    canDraft={lyrics.some((line) => !isNarrationLine(line))}
                    onChange={(patch) => setEditorial((prev) => ({ ...prev, ...patch }))}
                    onBrandChange={handleBrandChange}
                    onTakeChange={handleTakeChange}
                    onBeforeRecord={handleBeforeRecord}
                    onDraftWithAi={handleDraftEditorial}
                    onSeek={handleSeek}
                  />
                )}
              </aside>
            </div>
          </>
        )}
      </main>

      <footer className="border-t border-white/[0.06] py-4 px-4 sm:px-6">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <span>Audiopot · Studio Video Klip Lirik</span>
          <button
            type="button"
            onClick={() => handleSelectStep("docs")}
            className="hover:text-slate-200 transition-colors cursor-pointer"
          >
            Dokumentasi & Instalasi
          </button>
        </div>
      </footer>
    </div>
  );
}

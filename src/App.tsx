import React, { useCallback, useEffect, useRef, useState } from "react";
import { StudioHeader, type StudioStep } from "./components/StudioHeader";
import { AudioUploadCard, type TranscriptionEngine } from "./components/AudioUploadCard";
import { VideoPreviewStage } from "./components/VideoPreviewStage";
import { LyricEditorPanel } from "./components/LyricEditorPanel";
import { VisualInspector } from "./components/VisualInspector";
import { DocumentationPage } from "./components/DocumentationPage";
import { AdminPage } from "./components/AdminPage";
import { LyricVideoRenderer } from "./engine/canvasRenderer";
import { ASPECT_DIMENSIONS } from "./engine/themes";
import type { LyricLine, TranscriptionResult, VisualConfig } from "./types/studio";
import { buildWordsForLine, parseLrcOrPlainLyrics } from "./utils/lrcParser";
import { createDemoTrackWavBlob, DEMO_COVER_URL, DEMO_LYRICS } from "./utils/audioDemo";
import { transcribeWithBrowserWhisper } from "./utils/browserWhisper";

function getInitialStepFromPath(): StudioStep {
  if (typeof window === "undefined") return "upload";
  const normalized = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  if (normalized === "/admin-panel") return "admin";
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

export default function App() {
  const [activeStep, setActiveStep] = useState<StudioStep>(getInitialStepFromPath);
  const [inspectorTab, setInspectorTab] = useState<"lyrics" | "visual">("lyrics");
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

  const [transcriptionEngine, setTranscriptionEngine] = useState<TranscriptionEngine>("auto");
  const [languageHint, setLanguageHint] = useState<string>("auto");
  const [knownLyrics, setKnownLyrics] = useState<string>("");
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [transcriptionProgress, setTranscriptionProgress] = useState<string | null>(null);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);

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
    showTitleCard: true,
    showSpectrum: true,
    particleIntensity: 0.7,
    lyricSizeScale: 1,
  });

  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportedVideoUrl, setExportedVideoUrl] = useState<string | null>(null);
  const [exportedExtension, setExportedExtension] = useState<string>("webm");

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
          rendererRef.current.renderFrame(
            ctx,
            canvas.width,
            canvas.height,
            t,
            lyricsRef.current,
            configRef.current,
            freqDataRef.current,
            isPlayingRef.current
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

  const runTranscription = useCallback(
    async (targetFile: File, targetDuration: number) => {
      setIsTranscribing(true);
      setTranscriptionProgress(null);
      setTranscriptionError(null);
      try {
        let data: TranscriptionResult | null = null;

        if (transcriptionEngine === "whisper-browser") {
          data = await transcribeWithBrowserWhisper({
            file: targetFile,
            durationSec: targetDuration,
            languageHint,
            onProgress: (status) => setTranscriptionProgress(status),
          });
        } else {
          setTranscriptionProgress("Menganalisis audio di server...");
          const audioBase64 = await fileToBase64(targetFile);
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
              engine: transcriptionEngine === "server" ? "server" : "auto",
            }),
          });

          const serverData = (await res.json()) as TranscriptionResult & {
            error?: string;
            code?: string;
          };

          if (!res.ok) {
            if (
              transcriptionEngine === "auto" &&
              (serverData.code === "NO_SERVER_ENGINE" || res.status === 422)
            ) {
              data = await transcribeWithBrowserWhisper({
                file: targetFile,
                durationSec: targetDuration,
                languageHint,
                onProgress: (status) => setTranscriptionProgress(status),
              });
            } else {
              throw new Error(serverData.error || "Gagal mentranskrip audio.");
            }
          } else {
            data = serverData;
          }
        }

        if (data && Array.isArray(data.lines) && data.lines.length > 0) {
          setLyrics(data.lines);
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
    async (file: File) => {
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
      const { title, artist } = parseTitleAndArtist(file.name);
      const detectedDuration = await probeAudioDuration(newUrl);

      setAudioUrl(newUrl);
      setAudioFile(file);
      setFileName(file.name);
      setFileFormat(ext);
      setDuration(detectedDuration);
      setTrimStart(0);
      setTrimEnd(detectedDuration);
      setLyrics([]);
      setTranscriptionError(null);
      setConfig((prev) => ({
        ...prev,
        songTitle: title,
        artistName: artist,
      }));

      await runTranscription(file, detectedDuration);
    },
    [audioUrl, exportedVideoUrl, isExporting, runTranscription]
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
  }, [audioUrl, ensureAudioGraph, exportedVideoUrl, isExporting]);

  const handleSelectStep = useCallback(
    (step: StudioStep) => {
      setActiveStep(step);
      setHighlightTrim(false);

      if (step !== "admin" && window.location.pathname.toLowerCase().startsWith("/admin-panel")) {
        window.history.pushState({}, "", "/");
      }

      if (step === "docs" || step === "admin") {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      if (step === "upload") {
        setTimeout(() => {
          uploadSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          if (!audioUrl) {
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
    [audioUrl]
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
    if (!canvas || !audioEl || !audioUrl || isExporting) return;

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
    setIsExporting(true);
    setExportProgress(0);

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
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
      "video/mp4",
    ];
    const mimeType = candidateMimes.find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const ext = mimeType.includes("mp4") ? "mp4" : "webm";
    setExportedExtension(ext);

    const chunks: BlobPart[] = [];
    const recorder = new MediaRecorder(combinedStream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 6_000_000,
    });
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        chunks.push(e.data);
      }
    };

    recorder.onstop = () => {
      canvasStream.getTracks().forEach((track) => track.stop());
      setIsExporting(false);
      setIsPlaying(false);

      if (exportCanceledRef.current || chunks.length === 0) {
        return;
      }

      const blob = new Blob(chunks, { type: mimeType || `video/${ext}` });
      const url = URL.createObjectURL(blob);
      setExportedVideoUrl(url);
      setExportProgress(1);

      const safeName = (configRef.current.songTitle || "audiopot-video")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-");
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeName}.${ext}`;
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
  }, [activeStep, audioUrl, ensureAudioGraph, exportedVideoUrl, isExporting, trimStart]);

  const handleCancelExport = useCallback(() => {
    exportCanceledRef.current = true;
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsExporting(false);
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
        ) : activeStep === "admin" ? (
          <AdminPage
            onBackToStudio={() => handleSelectStep("upload")}
            onOpenDocs={() => handleSelectStep("docs")}
          />
        ) : (
          <>
            <div ref={uploadSectionRef}>
              <AudioUploadCard
                fileName={fileName}
                fileFormat={fileFormat}
                durationSec={duration}
                lineCount={lyrics.length}
                isTranscribing={isTranscribing}
                transcriptionProgress={transcriptionProgress}
                transcriptionError={transcriptionError}
                transcriptionEngine={transcriptionEngine}
                onTranscriptionEngineChange={setTranscriptionEngine}
                languageHint={languageHint}
                onLanguageHintChange={setLanguageHint}
                knownLyrics={knownLyrics}
                onKnownLyricsChange={setKnownLyrics}
                onFileSelected={handleFileSelected}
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
                exportedVideoUrl={exportedVideoUrl}
                exportedExtension={exportedExtension}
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
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0D12] border border-white/[0.06] mb-4">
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
                ) : (
                  <VisualInspector
                    config={config}
                    onChange={(patch) => setConfig((prev) => ({ ...prev, ...patch }))}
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

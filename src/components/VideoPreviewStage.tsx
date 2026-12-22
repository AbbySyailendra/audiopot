import React from "react";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  Download,
  X,
  Scissors,
} from "lucide-react";
import type { LyricLine, VisualConfig } from "../types/studio";
import { ASPECT_DIMENSIONS } from "../engine/themes";
import { formatTime } from "../utils/lrcParser";
import { DualRangeSlider } from "./DualRangeSlider";

interface VideoPreviewStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  trimSectionRef: React.RefObject<HTMLDivElement | null>;
  highlightTrim: boolean;
  config: VisualConfig;
  lyrics: LyricLine[];
  hasAudio: boolean;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  trimStart: number;
  trimEnd: number;
  playOnlyTrimmed: boolean;
  volume: number;
  isMuted: boolean;
  isExporting: boolean;
  exportProgress: number;
  exportStatusText?: string | null;
  exportedVideoUrl: string | null;
  exportedExtension: string;
  exportedResolution: "480p" | "720p";
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onRestart: () => void;
  onPlayTrimmedSegment: () => void;
  onTogglePlayOnlyTrimmed: () => void;
  onTrimChange: (start: number, end: number) => void;
  onResetTrim: () => void;
  onVolumeChange: (val: number) => void;
  onToggleMute: () => void;
  onCancelExport: () => void;
  onDismissExportUrl: () => void;
}

export const VideoPreviewStage: React.FC<VideoPreviewStageProps> = ({
  canvasRef,
  trimSectionRef,
  highlightTrim,
  config,
  lyrics,
  hasAudio,
  isPlaying,
  currentTime,
  duration,
  trimStart,
  trimEnd,
  playOnlyTrimmed,
  volume,
  isMuted,
  isExporting,
  exportProgress,
  exportStatusText,
  exportedVideoUrl,
  exportedExtension,
  exportedResolution,
  onTogglePlay,
  onSeek,
  onRestart,
  onPlayTrimmedSegment,
  onTogglePlayOnlyTrimmed,
  onTrimChange,
  onResetTrim,
  onVolumeChange,
  onToggleMute,
  onCancelExport,
  onDismissExportUrl,
}) => {
  const dims = ASPECT_DIMENSIONS[config.aspectRatio];
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const trimStartPct = duration > 0 ? Math.max(0, Math.min(100, (trimStart / duration) * 100)) : 0;
  const trimEndPct =
    duration > 0 ? Math.max(trimStartPct, Math.min(100, (trimEnd / duration) * 100)) : 100;
  const isTrimmed = duration > 0 && (trimStart > 0.1 || trimEnd < duration - 0.1);
  const clipDuration = Math.max(0, trimEnd - trimStart);

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#12151E] overflow-hidden flex flex-col">
      {/* Canvas viewport */}
      <div className="relative bg-[#07080C] flex items-center justify-center p-4 sm:p-6 min-h-[340px] lg:min-h-[450px]">
        <div
          className="relative shadow-2xl rounded-lg overflow-hidden border border-white/[0.08] bg-black flex items-center justify-center"
          style={{
            aspectRatio: `${dims.width} / ${dims.height}`,
            maxHeight: config.aspectRatio === "9:16" ? "500px" : "460px",
            width: config.aspectRatio === "9:16" ? "auto" : "100%",
            maxWidth: "100%",
          }}
        >
          <canvas
            ref={canvasRef}
            width={dims.width}
            height={dims.height}
            onClick={() => {
              if (hasAudio && !isExporting) onTogglePlay();
            }}
            className="w-full h-full block cursor-pointer"
          />

          {!hasAudio && (
            <div className="absolute inset-0 bg-[#0B0D12]/70 backdrop-blur-[2px] flex flex-col items-center justify-center text-center p-6 pointer-events-none">
              <p className="font-display text-lg font-semibold text-white">
                Pratinjau Video Klip Lirik
              </p>
              <p className="text-sm text-slate-400 mt-1.5 max-w-sm">
                Unggah file MP3 / M4A atau putar demo lagu di atas untuk melihat animasi visual dan lirik berjalan secara langsung.
              </p>
            </div>
          )}

          {isExporting && (
            <div className="absolute inset-0 bg-[#0B0D12]/82 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center">
              <div className="w-full max-w-xs space-y-3">
                <p className="font-display text-base font-semibold text-white">
                  {exportStatusText ||
                    (isTrimmed ? "Merekam Potongan Video MP4..." : "Merekam Video Klip MP4...")}
                </p>
                <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-blue-500 transition-[width] duration-150"
                    style={{ width: `${Math.round(exportProgress * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-mono text-slate-300">
                  <span>{Math.round(exportProgress * 100)}%</span>
                  <span>
                    {formatTime(Math.max(0, currentTime - trimStart))} /{" "}
                    {formatTime(clipDuration)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onCancelExport}
                  className="mt-2 px-4 py-1.5 rounded-lg border border-white/20 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                >
                  Batalkan Rekaman
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Export completed download banner */}
      {exportedVideoUrl && !isExporting && (
        <div className="border-t border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 flex items-center justify-between gap-4">
          <p className="text-xs sm:text-sm text-emerald-200 font-medium">
            Video klip MP4 ({exportedResolution}) selesai dirender dan siap diunduh.
          </p>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={exportedVideoUrl}
              download={`${(config.songTitle || "audiopot-video").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${exportedResolution}.${exportedExtension}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh .{exportedExtension} ({exportedResolution})
            </a>
            <button
              type="button"
              onClick={onDismissExportUrl}
              aria-label="Tutup notifikasi unduhan"
              className="p-1 text-emerald-300 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Scrubber, transport, and single unified trim slider */}
      <div className="border-t border-white/[0.08] px-4 sm:px-5 py-3.5 space-y-3.5 bg-[#12151E]">
        {/* Playback scrubber with highlighted active region + lyric cues */}
        <div className="relative flex items-center h-6 group">
          <div className="w-full h-2 rounded-full bg-white/10 relative overflow-hidden">
            {duration > 0 && (
              <div
                className="absolute top-0 bottom-0 bg-blue-500/25 border-x border-blue-400/70"
                style={{
                  left: `${trimStartPct}%`,
                  width: `${Math.max(1, trimEndPct - trimStartPct)}%`,
                }}
              />
            )}
            <div className="h-full bg-blue-500 relative z-10" style={{ width: `${progressPct}%` }} />
          </div>

          {duration > 0 &&
            lyrics.map((line) => (
              <span
                key={line.id}
                aria-hidden="true"
                className="absolute top-1/2 -translate-y-1/2 w-[2px] h-3 bg-white/35 pointer-events-none z-20"
                style={{ left: `${Math.min(99.5, (line.startTime / duration) * 100)}%` }}
              />
            ))}

          <input
            type="range"
            aria-label="Posisi waktu lagu"
            min={0}
            max={duration || 1}
            step={0.05}
            value={currentTime}
            disabled={!hasAudio || isExporting}
            onChange={(e) => onSeek(Number(e.target.value))}
            className="absolute inset-0 w-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-30"
          />
        </div>

        {/* Transport buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onTogglePlay}
              disabled={!hasAudio || isExporting}
              aria-label={isPlaying ? "Jeda lagu" : "Putar lagu"}
              className="w-9 h-9 rounded-lg bg-white text-slate-950 hover:bg-slate-200 disabled:bg-white/10 disabled:text-slate-500 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={onRestart}
              disabled={!hasAudio || isExporting}
              aria-label="Putar dari awal potongan"
              className="w-9 h-9 rounded-lg border border-white/10 hover:bg-white/[0.06] disabled:opacity-40 text-slate-300 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <span className="font-mono text-xs text-slate-300 pl-1">
              {formatTime(currentTime, true)} <span className="text-slate-500">/</span>{" "}
              {formatTime(duration, true)}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? "Bunyikan audio" : "Bisukan audio"}
              className="p-1.5 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="w-4 h-4" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>
            <input
              type="range"
              aria-label="Volume audio"
              min={0}
              max={1}
              step={0.02}
              value={isMuted ? 0 : volume}
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="w-20 sm:w-24 accent-blue-500 cursor-pointer"
            />
          </div>
        </div>

        {/* Single Unified Range Slider for Trimming */}
        {hasAudio && duration > 0 && (
          <div
            ref={trimSectionRef}
            className={`pt-3 border-t transition-colors space-y-2 ${
              highlightTrim
                ? "border-blue-500/60 bg-blue-500/[0.05] -mx-4 sm:-mx-5 px-4 sm:px-5 pb-1 rounded-b-xl"
                : "border-white/[0.08]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Scissors className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="font-semibold text-slate-200">Potong Video</span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-mono text-slate-300">
                  {formatTime(trimStart, true)} — {formatTime(trimEnd, true)}
                </span>
                <span className="text-slate-500" aria-hidden="true">·</span>
                <span className="font-mono text-blue-400">
                  Durasi {formatTime(clipDuration, true)}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={playOnlyTrimmed}
                    onChange={onTogglePlayOnlyTrimmed}
                    className="accent-blue-500 rounded"
                  />
                  Putar hanya potongan
                </label>
                <button
                  type="button"
                  onClick={onPlayTrimmedSegment}
                  disabled={isExporting}
                  className="px-2.5 py-1 rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[11px] font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  Uji Potongan
                </button>
                {isTrimmed && (
                  <button
                    type="button"
                    onClick={onResetTrim}
                    disabled={isExporting}
                    className="px-2 py-1 rounded-md text-[11px] text-slate-400 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <DualRangeSlider
              min={0}
              max={duration}
              startValue={trimStart}
              endValue={trimEnd}
              minGap={0.5}
              disabled={isExporting}
              onChange={onTrimChange}
            />
          </div>
        )}
      </div>
    </div>
  );
};

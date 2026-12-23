import React, { useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Download,
  FileJson,
  Loader2,
  Scissors,
  Sparkles,
  Volume2,
} from "lucide-react";
import type {
  ClipBgmMode,
  ClipCandidate,
  ClipExportInfo,
  ClipperAnalyzeResult,
} from "../types/studio";
import { formatTime } from "../utils/lrcParser";

interface YouTubeClipperPanelProps {
  isAnalyzing: boolean;
  error: string | null;
  result: ClipperAnalyzeResult | null;
  importingClipId: string | null;
  lastClipExport: ClipExportInfo | null;
  onImportClip: (
    candidate: ClipCandidate,
    options: { includeSfx: boolean; bgmMode: ClipBgmMode }
  ) => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const YouTubeClipperPanel: React.FC<YouTubeClipperPanelProps> = ({
  isAnalyzing,
  error,
  result,
  importingClipId,
  lastClipExport,
  onImportClip,
}) => {
  const [includeSfx, setIncludeSfx] = useState<boolean>(true);
  const [bgmMode, setBgmMode] = useState<ClipBgmMode>("none");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (isAnalyzing) {
    return (
      <div className="rounded-lg border border-blue-500/25 bg-blue-500/[0.06] px-4 py-6 flex flex-col sm:flex-row items-center justify-center gap-3 text-center sm:text-left">
        <Loader2 className="w-5 h-5 text-blue-400 animate-spin shrink-0" />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold text-white">
            Menganalisis transkrip & mencari bagian menarik...
          </p>
          <p className="text-xs text-slate-400">
            Menghitung skor Hook (35%), Isi Konten (35%), dan Virality (30%) beserta rencana cue & SFX.
          </p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 leading-relaxed">
        {error}
      </div>
    );
  }

  if (!result) return null;

  const isBusy = Boolean(importingClipId);

  return (
    <div className="pt-4 border-t border-white/[0.08] space-y-4">
      {/* Video metadata & mixing options */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-blue-400">
            <Scissors className="w-4 h-4 shrink-0" />
            <h3 className="text-sm font-semibold text-white truncate">
              {result.title}
            </h3>
          </div>
          <p className="text-xs text-slate-400 font-mono">
            {result.channel} · {formatTime(result.durationSec)} ·{" "}
            {result.candidates.length} kandidat klip · Sumber:{" "}
            {result.transcriptSource === "youtube_captions"
              ? `Subtitle YouTube (${result.captionLanguage})`
              : "Transkrip Audio AI"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeSfx}
              onChange={(e) => setIncludeSfx(e.target.checked)}
              disabled={isBusy}
              className="accent-blue-500 rounded"
            />
            <Volume2 className="w-3.5 h-3.5 text-slate-400" />
            SFX Transisi
          </label>

          <select
            aria-label="Preferensi musik latar BGM"
            value={bgmMode}
            onChange={(e) => setBgmMode(e.target.value as ClipBgmMode)}
            disabled={isBusy}
            className="h-8 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-blue-500 disabled:opacity-50"
          >
            <option value="none">BGM: Tanpa Musik</option>
            <option value="ambient">BGM: Ambient (Ducking)</option>
          </select>
        </div>
      </div>

      {/* Last verified export summary */}
      {lastClipExport && (
        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="text-xs text-emerald-100 space-y-0.5 min-w-0">
            <p className="font-semibold truncate">
              Klip aktif: {lastClipExport.title}
            </p>
            <p className="font-mono text-[11px] text-emerald-200/80">
              {lastClipExport.qa.codec.toUpperCase()} · {lastClipExport.qa.sampleRate} Hz ·{" "}
              {formatTime(lastClipExport.qa.durationSec)} ·{" "}
              {formatBytes(lastClipExport.sizeBytes)}
              {lastClipExport.qa.maxVolumeDb !== null
                ? ` · max ${lastClipExport.qa.maxVolumeDb.toFixed(1)} dB`
                : ""}{" "}
              · {lastClipExport.sfxCount} SFX
              {lastClipExport.qa.silenceCount > 0
                ? ` · ${lastClipExport.qa.silenceCount} jeda hening`
                : ""}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={lastClipExport.mp3Url}
              download={lastClipExport.fileName}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              .mp3
            </a>
            <a
              href={lastClipExport.jsonUrl}
              download={lastClipExport.fileName.replace(/\.mp3$/i, ".json")}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-emerald-400/35 hover:bg-emerald-500/15 text-emerald-100 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <FileJson className="w-3.5 h-3.5" />
              .json
            </a>
          </div>
        </div>
      )}

      {/* Ranked candidates list */}
      <div className="rounded-lg border border-white/[0.08] bg-[#0B0D12] overflow-hidden">
        <div className="hidden lg:grid grid-cols-[42px_minmax(180px,1.5fr)_110px_68px_60px_64px_64px_64px_minmax(170px,1.3fr)_156px] gap-2 px-3.5 py-2.5 border-b border-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <span>No</span>
          <span>Judul / Ide Klip</span>
          <span>Timestamp</span>
          <span>Durasi</span>
          <span className="text-center">Hook</span>
          <span className="text-center">Konten</span>
          <span className="text-center">Viral</span>
          <span className="text-center text-white">Total</span>
          <span>Alasan Singkat</span>
          <span className="text-right">Aksi</span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {result.candidates.map((clip, idx) => {
            const isExpanded = expandedId === clip.id;
            const isImportingThis = importingClipId === clip.id;
            const scoreColor =
              clip.totalScore >= 85
                ? "text-emerald-400"
                : clip.totalScore >= 70
                ? "text-blue-400"
                : "text-amber-400";

            return (
              <div key={clip.id} className="transition-colors hover:bg-white/[0.02]">
                {/* Desktop Row */}
                <div className="hidden lg:grid grid-cols-[42px_minmax(180px,1.5fr)_110px_68px_60px_64px_64px_64px_minmax(170px,1.3fr)_156px] gap-2 items-center px-3.5 py-3 text-xs">
                  <span className="font-mono text-slate-500">{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : clip.id)}
                    className="text-left font-semibold text-white hover:text-blue-300 transition-colors flex items-center gap-1.5 min-w-0 cursor-pointer"
                  >
                    <span className="truncate">{clip.title}</span>
                    {isExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                  </button>
                  <span className="font-mono text-[11px] text-slate-300">
                    {formatTime(clip.startSec)}–{formatTime(clip.endSec)}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {Math.round(clip.durationSec)} dtk
                  </span>
                  <span className="font-mono text-center text-slate-300">{clip.hookScore}</span>
                  <span className="font-mono text-center text-slate-300">{clip.contentScore}</span>
                  <span className="font-mono text-center text-slate-300">{clip.viralityScore}</span>
                  <span className={`font-mono text-center font-bold ${scoreColor}`}>
                    {clip.totalScore}
                  </span>
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-snug">
                    {clip.reason}
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onImportClip(clip, { includeSfx, bgmMode })}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-wait"
                    >
                      {isImportingThis ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Memotong...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          Import ke Audiopot
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Mobile / Tablet Card */}
                <div className="lg:hidden p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : clip.id)}
                      className="text-left min-w-0 flex-1 space-y-1 cursor-pointer"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-slate-500">#{idx + 1}</span>
                        <span className="text-sm font-semibold text-white">{clip.title}</span>
                      </div>
                      <p className="font-mono text-[11px] text-slate-400">
                        {formatTime(clip.startSec)} – {formatTime(clip.endSec)} ·{" "}
                        {Math.round(clip.durationSec)} dtk
                      </p>
                    </button>
                    <div className="text-right shrink-0">
                      <div className={`font-mono text-base font-bold leading-none ${scoreColor}`}>
                        {clip.totalScore}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">Skor Total</div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-400 leading-relaxed">{clip.reason}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-3 font-mono text-[11px] text-slate-400">
                      <span>Hook {clip.hookScore}</span>
                      <span>Konten {clip.contentScore}</span>
                      <span>Viral {clip.viralityScore}</span>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onImportClip(clip, { includeSfx, bgmMode })}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-wait"
                    >
                      {isImportingThis ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Memotong...
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-3.5 h-3.5" />
                          Import ke Audiopot
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Expanded Timeline Details */}
                {isExpanded && (
                  <div className="border-t border-white/[0.06] bg-white/[0.015] px-4 py-3 grid grid-cols-1 md:grid-cols-3 gap-4 text-[11px]">
                    <div className="space-y-1">
                      <p className="font-semibold text-slate-200">
                        Scene Cues ({clip.sceneCues.length})
                      </p>
                      <div className="space-y-1 text-slate-400 font-mono max-h-28 overflow-y-auto pr-1">
                        {clip.sceneCues.map((cue, i) => (
                          <div key={i} className="flex gap-2">
                            <span className="text-slate-500 shrink-0">
                              {cue.start.toFixed(1)}s
                            </span>
                            <span className="truncate text-slate-300">{cue.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="font-semibold text-slate-200">
                        Titik SFX ({includeSfx ? clip.sfxEvents.length : 0} aktif)
                      </p>
                      <div className="space-y-1 text-slate-400 font-mono max-h-28 overflow-y-auto pr-1">
                        {clip.sfxEvents.map((ev, i) => (
                          <div key={i} className="flex items-center gap-2">
                            <span className="text-slate-500 shrink-0">{ev.time.toFixed(2)}s</span>
                            <span className={includeSfx ? "text-blue-300" : "line-through"}>
                              {ev.sfx}
                            </span>
                            <span className="text-slate-500">vol {ev.volume}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="font-semibold text-slate-200">
                        Cuplikan Subtitle ({clip.subtitles.length} baris)
                      </p>
                      <p className="text-slate-300 leading-relaxed max-h-28 overflow-y-auto pr-1">
                        {clip.subtitles
                          .slice(0, 12)
                          .map((s) => s.words.join(" "))
                          .join(" ")}
                        {clip.subtitles.length > 12 ? " ..." : ""}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <p className="text-[11px] text-slate-500">
        Rumus Skor Total: round(0.35 × Hook + 0.35 × Isi Konten + 0.30 × Virality). Audio hasil potongan diekspor sebagai MP3 48 kHz stereo lengkap dengan limiter bebas clipping dan verifikasi QA otomatis.
      </p>
    </div>
  );
};

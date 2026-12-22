import React, { useState } from "react";
import {
  Plus,
  Trash2,
  Crosshair,
  FileText,
  Download,
  Scissors,
  PencilLine,
  Clock,
} from "lucide-react";
import type { LyricLine } from "../types/studio";
import { formatTime, exportAsLrc } from "../utils/lrcParser";

interface LyricEditorPanelProps {
  lyrics: LyricLine[];
  currentTime: number;
  duration: number;
  trimStart: number;
  trimEnd: number;
  songTitle: string;
  artistName: string;
  hasAudio: boolean;
  onSeek: (time: number) => void;
  onUpdateLine: (
    id: string,
    patch: Partial<Pick<LyricLine, "text" | "startTime" | "endTime" | "section">>
  ) => void;
  onMarkStartNow: (id: string) => void;
  onMarkEndNow: (id: string) => void;
  onSplitLine: (id: string) => void;
  onShiftAllLyrics: (deltaSec: number) => void;
  onBulkReplaceText: (multilineText: string) => void;
  onAddLine: () => void;
  onDeleteLine: (id: string) => void;
  onImportText: (rawText: string) => void;
}

export const LyricEditorPanel: React.FC<LyricEditorPanelProps> = ({
  lyrics,
  currentTime,
  duration,
  trimStart,
  trimEnd,
  songTitle,
  artistName,
  hasAudio,
  onSeek,
  onUpdateLine,
  onMarkStartNow,
  onMarkEndNow,
  onSplitLine,
  onShiftAllLyrics,
  onBulkReplaceText,
  onAddLine,
  onDeleteLine,
  onImportText,
}) => {
  const [mode, setMode] = useState<"list" | "bulk" | "import">("list");
  const [importDraft, setImportDraft] = useState("");
  const [bulkDraft, setBulkDraft] = useState("");

  const activeLineId = lyrics.find(
    (l) => currentTime >= l.startTime && currentTime <= l.endTime
  )?.id;

  const handleDownloadLrc = () => {
    const content = exportAsLrc(lyrics, songTitle, artistName);
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(songTitle || "lirik").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.lrc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenBulk = () => {
    if (mode === "bulk") {
      setMode("list");
      return;
    }
    setBulkDraft(lyrics.map((l) => l.text).join("\n"));
    setMode("bulk");
  };

  const handleSaveBulk = () => {
    onBulkReplaceText(bulkDraft);
    setMode("list");
  };

  const handleApplyImport = () => {
    if (!importDraft.trim()) return;
    onImportText(importDraft);
    setImportDraft("");
    setMode("list");
  };

  return (
    <div className="flex flex-col h-full">
      {/* Toolbar */}
      <div className="space-y-2.5 pb-3 border-b border-white/[0.08]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onAddLine}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Tambah
            </button>
            <button
              type="button"
              onClick={handleOpenBulk}
              disabled={lyrics.length === 0}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-40 ${
                mode === "bulk"
                  ? "border-blue-500 bg-blue-500/15 text-white"
                  : "border-white/10 hover:bg-white/[0.05] text-slate-300"
              }`}
            >
              <PencilLine className="w-3.5 h-3.5" />
              Edit Massal
            </button>
            <button
              type="button"
              onClick={() => setMode(mode === "import" ? "list" : "import")}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === "import"
                  ? "border-blue-500 bg-blue-500/15 text-white"
                  : "border-white/10 hover:bg-white/[0.05] text-slate-300"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Impor LRC
            </button>
          </div>

          {lyrics.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadLrc}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              .LRC
            </button>
          )}
        </div>

        {/* Global Timestamp Offset Controls */}
        {lyrics.length > 0 && mode === "list" && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#0B0D12] border border-white/[0.06] px-2.5 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <Clock className="w-3 h-3 text-slate-500" />
              Geser semua waktu
            </span>
            <div className="flex items-center gap-1 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => onShiftAllLyrics(-0.5)}
                className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
              >
                -0.5s
              </button>
              <button
                type="button"
                onClick={() => onShiftAllLyrics(-0.2)}
                className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
              >
                -0.2s
              </button>
              <button
                type="button"
                onClick={() => onShiftAllLyrics(0.2)}
                className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
              >
                +0.2s
              </button>
              <button
                type="button"
                onClick={() => onShiftAllLyrics(0.5)}
                className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] text-slate-300 cursor-pointer"
              >
                +0.5s
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Text Editor */}
      {mode === "bulk" && (
        <div className="my-3 p-3 rounded-lg border border-blue-500/30 bg-[#0B0D12] space-y-2.5">
          <p className="text-xs text-slate-300">
            Koreksi teks lirik per baris di bawah ini. Waktu tampil tetap dipertahankan per baris.
          </p>
          <textarea
            rows={12}
            value={bulkDraft}
            onChange={(e) => setBulkDraft(e.target.value)}
            className="w-full rounded-md bg-[#12151E] border border-white/15 px-3 py-2 text-xs text-white leading-relaxed focus:outline-none focus:border-blue-500"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("list")}
              className="px-3 py-1.5 rounded-md text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleSaveBulk}
              className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
            >
              Simpan Perubahan Teks
            </button>
          </div>
        </div>
      )}

      {/* LRC / Plain Text Importer */}
      {mode === "import" && (
        <div className="my-3 p-3 rounded-lg border border-white/15 bg-[#0B0D12] space-y-2.5">
          <p className="text-xs text-slate-400">
            Tempel format <span className="font-mono text-slate-200">[00:12.40] Lirik...</span> atau teks biasa untuk dibagi otomatis sepanjang durasi lagu.
          </p>
          <textarea
            rows={7}
            value={importDraft}
            onChange={(e) => setImportDraft(e.target.value)}
            placeholder="[00:05.00] Baris pertama lagu..."
            className="w-full rounded-md bg-[#12151E] border border-white/10 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500 font-mono"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setMode("list")}
              className="px-3 py-1.5 rounded-md text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={handleApplyImport}
              className="px-3 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer"
            >
              Terapkan Lirik
            </button>
          </div>
        </div>
      )}

      {/* Lyric list */}
      {mode === "list" && (
        <div className="flex-1 overflow-y-auto pt-3 space-y-2 max-h-[540px] pr-1">
          {lyrics.length === 0 ? (
            <div className="py-14 text-center space-y-2">
              <p className="text-sm font-medium text-slate-300">Belum ada lirik tersinkron</p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {hasAudio
                  ? 'Klik "Ekstrak Lirik AI" di atas untuk mentranskrip lagu otomatis, atau tambah baris secara manual.'
                  : "Unggah lagu MP3 / M4A terlebih dahulu untuk mengekstrak lirik berjalan secara otomatis."}
              </p>
            </div>
          ) : (
            lyrics.map((line, index) => {
              const isActive = line.id === activeLineId;
              const isOutsideTrim =
                duration > 0 && (line.endTime < trimStart || line.startTime > trimEnd);
              const canSplit = line.text.trim().split(/\s+/).length >= 2;

              return (
                <div
                  key={line.id}
                  className={`rounded-lg border p-3 transition-colors space-y-2 ${
                    isActive
                      ? "border-blue-500/60 bg-blue-500/[0.12]"
                      : isOutsideTrim
                      ? "border-white/[0.05] bg-[#0B0D12]/35 opacity-55 hover:opacity-90"
                      : "border-white/[0.08] bg-[#0B0D12]/70 hover:border-white/20"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                      <button
                        type="button"
                        onClick={() => onSeek(line.startTime)}
                        title="Lompat ke detik ini"
                        className="text-blue-400 hover:text-blue-300 font-semibold cursor-pointer"
                      >
                        #{String(index + 1).padStart(2, "0")}
                      </button>
                      <span aria-hidden="true">·</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={duration || 999}
                        aria-label={`Waktu mulai baris ${index + 1}`}
                        value={line.startTime}
                        onChange={(e) =>
                          onUpdateLine(line.id, {
                            startTime: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-14 bg-transparent border-b border-white/15 focus:border-blue-500 focus:outline-none text-slate-200 text-center"
                      />
                      <span>→</span>
                      <input
                        type="number"
                        step={0.1}
                        min={0}
                        max={duration || 999}
                        aria-label={`Waktu selesai baris ${index + 1}`}
                        value={line.endTime}
                        onChange={(e) =>
                          onUpdateLine(line.id, {
                            endTime: Math.max(line.startTime + 0.2, Number(e.target.value) || 0),
                          })
                        }
                        className="w-14 bg-transparent border-b border-white/15 focus:border-blue-500 focus:outline-none text-slate-200 text-center"
                      />
                      <span className="hidden sm:inline text-slate-500">
                        ({formatTime(line.startTime)})
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={!hasAudio}
                        onClick={() => onMarkStartNow(line.id)}
                        title="Setel waktu mulai ke posisi putar sekarang"
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        <Crosshair className="w-3 h-3" />
                        Mulai
                      </button>
                      <button
                        type="button"
                        disabled={!hasAudio}
                        onClick={() => onMarkEndNow(line.id)}
                        title="Setel waktu selesai ke posisi putar sekarang"
                        className="px-1.5 py-0.5 rounded text-[11px] font-medium text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
                      >
                        Selesai
                      </button>
                      {canSplit && (
                        <button
                          type="button"
                          onClick={() => onSplitLine(line.id)}
                          title="Bagi baris ini menjadi dua"
                          className="p-1 rounded text-slate-400 hover:text-blue-300 hover:bg-blue-500/10 transition-colors cursor-pointer"
                        >
                          <Scissors className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDeleteLine(line.id)}
                        aria-label={`Hapus baris ${index + 1}`}
                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="relative">
                    <textarea
                      rows={line.text.length > 44 ? 2 : 1}
                      value={line.text}
                      onChange={(e) => onUpdateLine(line.id, { text: e.target.value })}
                      placeholder="Ketik untuk mengedit lirik..."
                      className="w-full resize-none rounded-md bg-[#12151E] border border-white/[0.08] focus:border-blue-500 px-2.5 py-1.5 text-sm text-white placeholder:text-slate-600 focus:outline-none leading-snug"
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

import React, { useRef, useState } from "react";
import { Upload, Sparkles, Music2, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { formatTime } from "../utils/lrcParser";

export type TranscriptionEngine = "auto" | "whisper-browser" | "server";

interface AudioUploadCardProps {
  fileName: string | null;
  fileFormat: string | null;
  durationSec: number;
  lineCount: number;
  isTranscribing: boolean;
  transcriptionProgress: string | null;
  transcriptionError: string | null;
  transcriptionEngine: TranscriptionEngine;
  onTranscriptionEngineChange: (engine: TranscriptionEngine) => void;
  languageHint: string;
  onLanguageHintChange: (lang: string) => void;
  knownLyrics: string;
  onKnownLyricsChange: (text: string) => void;
  onFileSelected: (file: File) => void;
  onTranscribe: () => void;
  onLoadDemo: () => void;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
}

export const AudioUploadCard: React.FC<AudioUploadCardProps> = ({
  fileName,
  fileFormat,
  durationSec,
  lineCount,
  isTranscribing,
  transcriptionProgress,
  transcriptionError,
  transcriptionEngine,
  onTranscriptionEngineChange,
  languageHint,
  onLanguageHintChange,
  knownLyrics,
  onKnownLyricsChange,
  onFileSelected,
  onTranscribe,
  onLoadDemo,
  fileInputRef,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [showKnownLyrics, setShowKnownLyrics] = useState(false);
  const dropRef = useRef<HTMLDivElement | null>(null);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onFileSelected(file);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = "";
  };

  return (
    <section className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 sm:p-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".mp3,.m4a,.wav,.ogg,.aac,.flac,audio/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {!fileName ? (
        <div
          ref={dropRef}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed transition-colors p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 ${
            isDragging
              ? "border-blue-500 bg-blue-500/[0.08]"
              : "border-white/15 bg-white/[0.015] hover:border-white/25"
          }`}
        >
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2.5 text-blue-400">
              <Music2 className="w-5 h-5 shrink-0" />
              <span className="text-sm font-semibold text-white">
                Unggah Audio Lagu (MP3, M4A, WAV, AAC)
              </span>
            </div>
            <p className="text-sm text-slate-400 leading-relaxed">
              Tarik file lagu ke area ini atau pilih dari perangkat Anda. Mendukung Whisper AI langsung di browser (tanpa API key) maupun server AI untuk menyinkronkan waktu lirik otomatis.
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
              <label htmlFor="upload-engine-select" className="text-slate-400">
                Mesin Transkrip:
              </label>
              <select
                id="upload-engine-select"
                value={transcriptionEngine}
                onChange={(e) =>
                  onTranscriptionEngineChange(e.target.value as TranscriptionEngine)
                }
                className="h-8 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="auto">Otomatis (Server / Whisper)</option>
                <option value="whisper-browser">Whisper AI (Tanpa API Key · Browser)</option>
                <option value="server">Server AI (Gemini / Whisper CLI)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Pilih File Lagu
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-white/15 hover:bg-white/[0.06] text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Putar Demo Lagu
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h2 className="text-base font-semibold text-white truncate">{fileName}</h2>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono">
                <span>{fileFormat || "AUDIO"}</span>
                <span aria-hidden="true">·</span>
                <span>{formatTime(durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>{lineCount} baris lirik</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <select
                aria-label="Mesin transkrip audio"
                value={transcriptionEngine}
                onChange={(e) =>
                  onTranscriptionEngineChange(e.target.value as TranscriptionEngine)
                }
                disabled={isTranscribing}
                className="h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="auto">Otomatis (Server / Whisper)</option>
                <option value="whisper-browser">Whisper AI (Tanpa API Key)</option>
                <option value="server">Server AI (Gemini / Whisper CLI)</option>
              </select>

              <select
                aria-label="Bahasa vokal lagu"
                value={languageHint}
                onChange={(e) => onLanguageHintChange(e.target.value)}
                disabled={isTranscribing}
                className="h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              >
                <option value="auto">Bahasa: Otomatis</option>
                <option value="Indonesian">Indonesia</option>
                <option value="English">Inggris</option>
                <option value="Japanese">Jepang</option>
                <option value="Korean">Korea</option>
              </select>

              <button
                type="button"
                onClick={() => setShowKnownLyrics((prev) => !prev)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-white/15 hover:bg-white/[0.05] text-xs font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Lirik Referensi
                {showKnownLyrics ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isTranscribing}
                className="h-9 px-3.5 rounded-lg border border-white/15 hover:bg-white/[0.05] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                Ganti Audio
              </button>

              <button
                type="button"
                onClick={onTranscribe}
                disabled={isTranscribing}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-blue-600/50 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-wait"
              >
                {isTranscribing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {transcriptionProgress || "Mentranskrip Audio..."}
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    Ekstrak Lirik AI
                  </>
                )}
              </button>
            </div>
          </div>

          {showKnownLyrics && (
            <div className="pt-3 border-t border-white/[0.08] space-y-2">
              <label className="block text-xs text-slate-400">
                Opsional: Tempel lirik asli di sini agar AI menyinkronkan waktu tepat dengan teks Anda.
              </label>
              <textarea
                rows={3}
                value={knownLyrics}
                onChange={(e) => onKnownLyricsChange(e.target.value)}
                placeholder="Tempel lirik baris demi baris di sini..."
                className="w-full rounded-lg bg-[#0B0D12] border border-white/15 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
              />
            </div>
          )}

          {transcriptionError && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {transcriptionError}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

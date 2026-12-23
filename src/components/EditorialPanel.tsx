import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Copy,
  ImagePlus,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  BrandKit,
  DalilCard,
  EditorialConfig,
  KeyPoint,
  NarrationSlot,
  NarrationTake,
} from "../types/studio";
import { buildVideoDescription, computeReadiness } from "../utils/editorial";
import { formatTime } from "../utils/lrcParser";

interface EditorialPanelProps {
  editorial: EditorialConfig;
  takes: Record<NarrationSlot, NarrationTake | null>;
  hasAudio: boolean;
  currentTime: number;
  duration: number;
  isPortrait: boolean;
  isShortsCaption: boolean;
  onUseShortsCaption: () => void;
  showSafeGuide: boolean;
  onToggleSafeGuide: (value: boolean) => void;
  clipTitle: string;
  isComposing: boolean;
  composeError: string | null;
  isDrafting: boolean;
  draftError: string | null;
  canDraft: boolean;
  onChange: (patch: Partial<EditorialConfig>) => void;
  onBrandChange: (patch: Partial<BrandKit>) => void;
  onTakeChange: (slot: NarrationSlot, blob: Blob | null) => void;
  onBeforeRecord: () => void;
  onDraftWithAi: () => void;
  onSeek: (time: number) => void;
}

const inputCls =
  "w-full rounded-lg border border-white/10 bg-[#0B0D12]/70 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none";
const labelCls = "block text-xs font-semibold text-slate-300";
const ghostBtnCls =
  "inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0D12]/60 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:border-white/25 hover:text-white transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed";

const SLOT_META: Record<NarrationSlot, { title: string; placeholder: string }> = {
  intro: {
    title: "Narasi Pembuka",
    placeholder:
      "Contoh: Pernah merasa ibadah terasa hambar? Di potongan kajian ini dibahas tiga penyebabnya. Perhatikan poin kedua...",
  },
  outro: {
    title: "Narasi Penutup",
    placeholder:
      "Contoh: Semoga kita bisa mulai dari yang paling ringan dulu. Kajian lengkapnya ada di kanal sumber, tautan di deskripsi.",
  },
};

export const EditorialPanel: React.FC<EditorialPanelProps> = ({
  editorial,
  takes,
  hasAudio,
  currentTime,
  duration,
  isPortrait,
  isShortsCaption,
  onUseShortsCaption,
  showSafeGuide,
  onToggleSafeGuide,
  clipTitle,
  isComposing,
  composeError,
  isDrafting,
  draftError,
  canDraft,
  onChange,
  onBrandChange,
  onTakeChange,
  onBeforeRecord,
  onDraftWithAi,
  onSeek,
}) => {
  const [recordingSlot, setRecordingSlot] = useState<NarrationSlot | null>(null);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [micError, setMicError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const discardRef = useRef(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const brollInputRef = useRef<HTMLInputElement | null>(null);
  const takeInputRefs = useRef<Record<NarrationSlot, HTMLInputElement | null>>({
    intro: null,
    outro: null,
  });

  const readiness = useMemo(
    () => computeReadiness(editorial, duration, isPortrait),
    [editorial, duration, isPortrait]
  );
  const doneCount = readiness.filter((r) => r.done).length;

  useEffect(() => {
    if (!recordingSlot) return;
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setRecordSeconds((Date.now() - startedAt) / 1000);
    }, 200);
    return () => window.clearInterval(id);
  }, [recordingSlot]);

  useEffect(() => {
    return () => {
      // Panel ditutup saat merekam: hentikan mikrofon dan buang rekamannya.
      discardRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const startRecording = async (slot: NarrationSlot) => {
    if (recordingSlot || isComposing) return;
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setMicError("Browser ini tidak mendukung perekaman mikrofon. Unggah file rekaman saja.");
      return;
    }
    try {
      onBeforeRecord();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      micStreamRef.current = stream;
      discardRef.current = false;
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        micStreamRef.current = null;
        recorderRef.current = null;
        if (discardRef.current) return;
        setRecordingSlot(null);
        if (chunks.length > 0) {
          onTakeChange(slot, new Blob(chunks, { type: recorder.mimeType || "audio/webm" }));
        }
      };
      recorderRef.current = recorder;
      setRecordSeconds(0);
      setRecordingSlot(slot);
      recorder.start();
    } catch {
      setMicError("Mikrofon tidak bisa diakses. Izinkan akses mikrofon di browser, lalu coba lagi.");
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.stop();
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 400 * 1024) {
      setMicError("Logo maksimal 400 KB agar bisa disimpan di brand kit.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") onBrandChange({ logoDataUrl: reader.result });
    };
    reader.readAsDataURL(file);
  };

  const updatePoint = (id: string, patch: Partial<KeyPoint>) =>
    onChange({
      keyPoints: editorial.keyPoints.map((k) => (k.id === id ? { ...k, ...patch } : k)),
    });

  const updateDalil = (id: string, patch: Partial<DalilCard>) =>
    onChange({
      dalils: editorial.dalils.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    });

  const segmentFor = (slot: NarrationSlot) => editorial.segments.find((s) => s.kind === slot);

  const handleCopyDescription = async () => {
    try {
      await navigator.clipboard.writeText(buildVideoDescription(editorial, clipTitle));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setMicError("Gagal menyalin ke clipboard.");
    }
  };

  const renderNarrationSlot = (slot: NarrationSlot) => {
    const meta = SLOT_META[slot];
    const take = takes[slot];
    const seg = segmentFor(slot);
    const isRecording = recordingSlot === slot;
    const scriptKey = slot === "intro" ? "introScript" : "outroScript";
    return (
      <div key={slot} className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B0D12]/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>{meta.title}</span>
          {seg && (
            <button
              type="button"
              onClick={() => onSeek(seg.start)}
              className="text-[11px] font-mono text-blue-300 hover:text-blue-200 cursor-pointer"
            >
              {formatTime(seg.start)} · {(seg.end - seg.start).toFixed(1)} dtk
            </button>
          )}
        </div>
        <textarea
          value={editorial[scriptKey]}
          onChange={(e) => onChange({ [scriptKey]: e.target.value } as Partial<EditorialConfig>)}
          rows={3}
          placeholder={meta.placeholder}
          className={`${inputCls} resize-y leading-relaxed`}
        />
        <div className="flex flex-wrap items-center gap-2">
          {isRecording ? (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/90 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-red-500 cursor-pointer"
            >
              <Square className="w-3 h-3 fill-current" />
              Selesai · {recordSeconds.toFixed(0)} dtk
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startRecording(slot)}
              disabled={!hasAudio || recordingSlot !== null || isComposing}
              className={ghostBtnCls}
            >
              <Mic className="w-3.5 h-3.5" />
              {take ? "Rekam ulang" : "Rekam suara"}
            </button>
          )}
          <button
            type="button"
            onClick={() => takeInputRefs.current[slot]?.click()}
            disabled={!hasAudio || recordingSlot !== null || isComposing}
            className={ghostBtnCls}
          >
            <Upload className="w-3.5 h-3.5" />
            Unggah
          </button>
          <input
            ref={(el) => {
              takeInputRefs.current[slot] = el;
            }}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onTakeChange(slot, file);
            }}
          />
          {take && !isRecording && (
            <button
              type="button"
              onClick={() => onTakeChange(slot, null)}
              disabled={isComposing}
              className={`${ghostBtnCls} hover:text-red-300`}
              aria-label={`Hapus ${meta.title}`}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {take && !isRecording && <audio controls src={take.url} className="w-full h-8" />}
      </div>
    );
  };

  return (
    <div className="space-y-6 overflow-y-auto max-h-[580px] pr-1">
      {/* Kesiapan */}
      <div className="space-y-2.5 rounded-lg border border-white/[0.08] bg-[#0B0D12]/40 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>Kesiapan Nilai Tambah</span>
          <span className="text-[11px] font-mono text-slate-400">
            {doneCount}/{readiness.length}
          </span>
        </div>
        <ul className="space-y-1.5">
          {readiness.map((item) => (
            <li key={item.id} className="flex items-start gap-2">
              {item.done ? (
                <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0 text-emerald-400" />
              ) : (
                <Circle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-slate-600" />
              )}
              <div className="min-w-0">
                <div className={`text-xs ${item.done ? "text-slate-200" : "text-slate-400"}`}>
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-500 leading-snug">{item.hint}</div>
              </div>
            </li>
          ))}
        </ul>
        <p className="text-[11px] text-slate-500 leading-snug">
          Daftar periksa internal Audiopot, bukan jaminan lolos peninjauan YouTube.
        </p>
        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={editorial.enabled}
            onChange={(e) => onChange({ enabled: e.target.checked })}
            className="accent-blue-500"
          />
          Tampilkan lapisan editorial di video
        </label>
      </div>

      {/* Draf AI */}
      <div className="space-y-2">
        <button
          type="button"
          onClick={onDraftWithAi}
          disabled={!canDraft || isDrafting}
          className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-500 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-400 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {isDrafting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {isDrafting ? "Menyusun draf..." : "Buat draf hook, narasi & poin dari transkrip"}
        </button>
        <p className="text-[11px] text-slate-500 leading-snug">
          Hasilnya hanya draf. Sunting dengan kata-kata Anda sendiri, lalu bacakan. Poin kunci
          hanya diisi bila masih kosong.
        </p>
        {draftError && <p className="text-[11px] text-red-300">{draftError}</p>}
      </div>

      {/* Hook */}
      <div className="space-y-2">
        <label className={labelCls} htmlFor="ed-hook">
          Hook Pembuka
        </label>
        <input
          id="ed-hook"
          value={editorial.hookText}
          onChange={(e) => onChange({ hookText: e.target.value })}
          maxLength={120}
          placeholder="Kenapa doa terasa lama dikabulkan?"
          className={inputCls}
        />
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              { id: "headline", name: "Judul Bertumpuk", desc: "Kapital, warna kontras per baris" },
              { id: "clean", name: "Bersih", desc: "Satu warna di tengah layar" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => onBrandChange({ hookStyle: opt.id })}
              className={`rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                editorial.brand.hookStyle === opt.id
                  ? "border-blue-500 bg-blue-500/15"
                  : "border-white/10 bg-[#0B0D12]/60 hover:border-white/25"
              }`}
            >
              <div className="text-xs font-semibold text-white">{opt.name}</div>
              <div className="text-[11px] text-slate-400">{opt.desc}</div>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-slate-400 whitespace-nowrap">
            Tampil {editorial.brand.hookSeconds.toFixed(1)} dtk
          </span>
          <input
            type="range"
            min={2}
            max={6}
            step={0.5}
            value={editorial.brand.hookSeconds}
            onChange={(e) => onBrandChange({ hookSeconds: Number(e.target.value) })}
            className="flex-1 accent-blue-500"
            aria-label="Durasi hook pembuka"
          />
        </div>
      </div>

      {/* Narasi */}
      <div className="space-y-2.5">
        {renderNarrationSlot("intro")}
        {renderNarrationSlot("outro")}
        {isComposing && (
          <p className="flex items-center gap-2 text-[11px] text-blue-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Menggabungkan narasi dengan klip...
          </p>
        )}
        {!hasAudio && (
          <p className="text-[11px] text-slate-500">Muat klip audio dulu untuk menambah narasi.</p>
        )}
        {composeError && <p className="text-[11px] text-red-300">{composeError}</p>}
        {micError && <p className="text-[11px] text-red-300">{micError}</p>}
      </div>

      {/* Visual berlapis */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>Visual Berlapis (B-roll)</span>
          <button type="button" onClick={() => brollInputRef.current?.click()} className={ghostBtnCls}>
            <ImagePlus className="w-3.5 h-3.5" />
            Tambah gambar
          </button>
          <input
            ref={brollInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files || []);
              e.target.value = "";
              if (files.length === 0) return;
              onChange({
                brollImages: [
                  ...editorial.brollImages,
                  ...files.map((file) => URL.createObjectURL(file)),
                ].slice(0, 12),
              });
            }}
          />
        </div>
        {editorial.brollImages.length > 0 ? (
          <>
            <div className="grid grid-cols-6 gap-1.5">
              {editorial.brollImages.map((url, idx) => (
                <button
                  key={url}
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(url);
                    onChange({ brollImages: editorial.brollImages.filter((u) => u !== url) });
                  }}
                  className="group relative aspect-square overflow-hidden rounded-md border border-white/10 cursor-pointer"
                  aria-label={`Hapus gambar B-roll ${idx + 1}`}
                  title="Klik untuk menghapus"
                >
                  <img src={url} alt="" className="w-full h-full object-cover" />
                  <span className="absolute inset-0 hidden group-hover:flex items-center justify-center bg-black/60">
                    <Trash2 className="w-3.5 h-3.5 text-red-300" />
                  </span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-400 whitespace-nowrap">
                Ganti tiap {editorial.brollIntervalSec.toFixed(0)} dtk
              </span>
              <input
                type="range"
                min={3}
                max={6}
                step={1}
                value={editorial.brollIntervalSec}
                onChange={(e) => onChange({ brollIntervalSec: Number(e.target.value) })}
                className="flex-1 accent-blue-500"
                aria-label="Jeda pergantian gambar B-roll"
              />
            </div>
          </>
        ) : (
          <p className="text-[11px] text-slate-500 leading-snug">
            Unggah beberapa gambar buatan sendiri atau berlisensi. Gambar berganti tiap 3–6 detik
            dengan zoom pelan, menggantikan latar statis.
          </p>
        )}
        <input
          value={editorial.highlightWords}
          onChange={(e) => onChange({ highlightWords: e.target.value })}
          placeholder="Kata kunci sorotan, pisahkan koma (mis. doa, sabar, syukur)"
          aria-label="Kata kunci sorotan"
          className={inputCls}
        />
        {isShortsCaption ? (
          <p className="text-[11px] text-slate-500 leading-snug">
            Gaya Caption Shorts aktif: kata yang sedang diucapkan berwarna kuning, kata kunci
            diberi kotak putih.
          </p>
        ) : (
          <button type="button" onClick={onUseShortsCaption} className={ghostBtnCls}>
            Pakai gaya teks Caption Shorts
          </button>
        )}
        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={showSafeGuide}
            onChange={(e) => onToggleSafeGuide(e.target.checked)}
            className="accent-blue-500"
          />
          Tampilkan panduan safe zone Shorts
        </label>
        {showSafeGuide && (
          <p className="text-[11px] text-slate-500 leading-snug">
            {isPortrait
              ? "Area merah tertutup tombol dan judul Shorts. Panduan ini tidak ikut diekspor."
              : "Panduan hanya tampil pada rasio 9:16. Ganti rasio di tab Gaya Visual."}
          </p>
        )}
      </div>

      {/* Konteks */}
      <div className="space-y-2">
        <span className={labelCls}>Konteks & Sumber</span>
        <input
          value={editorial.kajianTitle}
          onChange={(e) => onChange({ kajianTitle: e.target.value })}
          placeholder="Tema / judul kajian"
          aria-label="Tema atau judul kajian"
          className={inputCls}
        />
        <input
          value={editorial.speakerName}
          onChange={(e) => onChange({ speakerName: e.target.value })}
          placeholder="Nama pembicara (mis. Ustaz ...)"
          aria-label="Nama pembicara"
          className={inputCls}
        />
        <input
          value={editorial.sourceLabel}
          onChange={(e) => onChange({ sourceLabel: e.target.value })}
          placeholder="Sumber: nama kanal / judul video asli"
          aria-label="Sumber ceramah"
          className={inputCls}
        />
        <input
          value={editorial.sourceUrl}
          onChange={(e) => onChange({ sourceUrl: e.target.value })}
          placeholder="Tautan video asli (untuk deskripsi)"
          aria-label="Tautan video asli"
          className={inputCls}
        />
      </div>

      {/* Poin kunci */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>Poin Kunci</span>
          <button
            type="button"
            disabled={!hasAudio}
            onClick={() =>
              onChange({
                keyPoints: [
                  ...editorial.keyPoints,
                  { id: `kp-${Date.now()}`, time: Number(currentTime.toFixed(1)), text: "" },
                ],
              })
            }
            className={ghostBtnCls}
          >
            <Plus className="w-3.5 h-3.5" />
            Di {formatTime(currentTime)}
          </button>
        </div>
        {editorial.keyPoints.length === 0 && (
          <p className="text-[11px] text-slate-500 leading-snug">
            Putar klip, jeda saat topik baru dimulai, lalu tambahkan ringkasan Anda di titik itu.
          </p>
        )}
        {[...editorial.keyPoints]
          .sort((a, b) => a.time - b.time)
          .map((point) => (
            <div key={point.id} className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onSeek(point.time)}
                className="shrink-0 w-12 text-[11px] font-mono text-blue-300 hover:text-blue-200 cursor-pointer text-left"
                title="Lompat ke waktu ini"
              >
                {formatTime(point.time)}
              </button>
              <input
                value={point.text}
                onChange={(e) => updatePoint(point.id, { text: e.target.value })}
                maxLength={140}
                placeholder="Ringkasan poin..."
                aria-label="Teks poin kunci"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => updatePoint(point.id, { time: Number(currentTime.toFixed(1)) })}
                className={ghostBtnCls}
                title="Setel ke posisi putar sekarang"
              >
                Kini
              </button>
              <button
                type="button"
                onClick={() =>
                  onChange({ keyPoints: editorial.keyPoints.filter((k) => k.id !== point.id) })
                }
                className="shrink-0 text-slate-500 hover:text-red-300 cursor-pointer"
                aria-label="Hapus poin"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
      </div>

      {/* Kartu dalil */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>Kartu Dalil</span>
          <button
            type="button"
            disabled={!hasAudio}
            onClick={() => {
              const start = Number(currentTime.toFixed(1));
              onChange({
                dalils: [
                  ...editorial.dalils,
                  {
                    id: `dalil-${Date.now()}`,
                    startTime: start,
                    endTime: Number((start + 8).toFixed(1)),
                    arabic: "",
                    translation: "",
                    reference: "",
                    verified: false,
                  },
                ],
              });
            }}
            className={ghostBtnCls}
          >
            <Plus className="w-3.5 h-3.5" />
            Di {formatTime(currentTime)}
          </button>
        </div>
        {editorial.dalils.map((dalil) => (
          <div
            key={dalil.id}
            className="space-y-2 rounded-lg border border-white/[0.08] bg-[#0B0D12]/40 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSeek(dalil.startTime)}
                className="text-[11px] font-mono text-blue-300 hover:text-blue-200 cursor-pointer"
              >
                {formatTime(dalil.startTime)} – {formatTime(dalil.endTime)}
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const start = Number(currentTime.toFixed(1));
                    const len = Math.max(3, dalil.endTime - dalil.startTime);
                    updateDalil(dalil.id, { startTime: start, endTime: Number((start + len).toFixed(1)) });
                  }}
                  className={ghostBtnCls}
                >
                  Mulai kini
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateDalil(dalil.id, {
                      endTime: Number(Math.max(dalil.startTime + 2, currentTime).toFixed(1)),
                    })
                  }
                  className={ghostBtnCls}
                >
                  Akhir kini
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChange({ dalils: editorial.dalils.filter((d) => d.id !== dalil.id) })
                  }
                  className="text-slate-500 hover:text-red-300 cursor-pointer"
                  aria-label="Hapus kartu dalil"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <textarea
              value={dalil.arabic}
              onChange={(e) => updateDalil(dalil.id, { arabic: e.target.value })}
              rows={2}
              dir="rtl"
              lang="ar"
              placeholder="Teks Arab (salin dari mushaf/kitab rujukan)"
              aria-label="Teks Arab"
              className={`${inputCls} resize-y text-base leading-loose`}
            />
            <textarea
              value={dalil.translation}
              onChange={(e) => updateDalil(dalil.id, { translation: e.target.value })}
              rows={2}
              placeholder="Terjemahan"
              aria-label="Terjemahan"
              className={`${inputCls} resize-y`}
            />
            <input
              value={dalil.reference}
              onChange={(e) => updateDalil(dalil.id, { reference: e.target.value })}
              placeholder="Rujukan (mis. QS. Al-Baqarah: 186 / HR. Muslim no. ...)"
              aria-label="Rujukan"
              className={inputCls}
            />
            <label className="flex items-start gap-2 text-[11px] text-slate-300 cursor-pointer leading-snug">
              <input
                type="checkbox"
                checked={dalil.verified}
                onChange={(e) => updateDalil(dalil.id, { verified: e.target.checked })}
                className="accent-blue-500 mt-0.5"
              />
              Saya sudah mencocokkan teks dan rujukan ini dengan sumber aslinya. Kartu baru tampil
              setelah dicentang.
            </label>
          </div>
        ))}
        {editorial.dalils.length === 0 && (
          <p className="text-[11px] text-slate-500 leading-snug">
            Diisi manual, tidak dibuat AI, supaya tidak ada ayat atau hadis yang salah kutip.
          </p>
        )}
      </div>

      {/* Brand kit */}
      <div className="space-y-2">
        <span className={labelCls}>Brand Kit (tersimpan untuk semua video)</span>
        <input
          value={editorial.brand.channelName}
          onChange={(e) => onBrandChange({ channelName: e.target.value })}
          placeholder="Nama kanal Anda"
          aria-label="Nama kanal"
          className={inputCls}
        />
        <input
          value={editorial.brand.tagline}
          onChange={(e) => onBrandChange({ tagline: e.target.value })}
          placeholder="Tagline penutup (mis. Ringkasan kajian setiap hari)"
          aria-label="Tagline penutup"
          className={inputCls}
        />
        <div className="flex flex-wrap items-center gap-2">
          {editorial.brand.logoDataUrl && (
            <img
              src={editorial.brand.logoDataUrl}
              alt="Logo kanal"
              className="w-9 h-9 rounded-md object-cover border border-white/10"
            />
          )}
          <button type="button" onClick={() => logoInputRef.current?.click()} className={ghostBtnCls}>
            <ImagePlus className="w-3.5 h-3.5" />
            {editorial.brand.logoDataUrl ? "Ganti logo" : "Unggah logo"}
          </button>
          {editorial.brand.logoDataUrl && (
            <button
              type="button"
              onClick={() => onBrandChange({ logoDataUrl: null })}
              className={`${ghostBtnCls} hover:text-red-300`}
              aria-label="Hapus logo"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleLogoUpload}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={editorial.brand.playSting}
            disabled={isComposing || recordingSlot !== null}
            onChange={(e) => onBrandChange({ playSting: e.target.checked })}
            className="accent-blue-500"
          />
          Bunyi pembuka khas kanal (dipasang bersama narasi)
        </label>
      </div>

      {/* Deskripsi */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className={labelCls}>Deskripsi Video</span>
          <button type="button" onClick={handleCopyDescription} className={ghostBtnCls}>
            <Copy className="w-3.5 h-3.5" />
            {copied ? "Tersalin" : "Salin"}
          </button>
        </div>
        <pre className="whitespace-pre-wrap rounded-lg border border-white/[0.08] bg-[#0B0D12]/60 p-3 text-[11px] text-slate-400 leading-relaxed font-sans max-h-40 overflow-y-auto">
          {buildVideoDescription(editorial, clipTitle) ||
            "Isi hook, konteks, dan poin kunci untuk menyusun deskripsi beserta atribusi sumber."}
        </pre>
      </div>
    </div>
  );
};

import React, { useRef } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import type { VisualConfig } from "../types/studio";
import {
  ASPECT_DIMENSIONS,
  COLOR_THEMES,
  LYRIC_FONTS,
  LYRIC_STYLES,
  VISUAL_PRESETS,
} from "../engine/themes";

interface VisualInspectorProps {
  config: VisualConfig;
  onChange: (patch: Partial<VisualConfig>) => void;
}

export const VisualInspector: React.FC<VisualInspectorProps> = ({ config, onChange }) => {
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (config.coverArtUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(config.coverArtUrl);
    }
    const url = URL.createObjectURL(file);
    onChange({ coverArtUrl: url });
    e.target.value = "";
  };

  const handleBackgroundUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (config.backgroundImageUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(config.backgroundImageUrl);
    }
    const url = URL.createObjectURL(file);
    onChange({ backgroundImageUrl: url });
    e.target.value = "";
  };

  const handleRemoveBackground = () => {
    if (config.backgroundImageUrl?.startsWith("blob:")) {
      URL.revokeObjectURL(config.backgroundImageUrl);
    }
    onChange({ backgroundImageUrl: null });
  };

  return (
    <div className="space-y-6 overflow-y-auto max-h-[580px] pr-1">
      {/* Aspect Ratio */}
      <div className="space-y-2.5">
        <label className="block text-xs font-semibold text-slate-300">Rasio Layar Video</label>
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(ASPECT_DIMENSIONS) as Array<keyof typeof ASPECT_DIMENSIONS>).map(
            (ratioKey) => {
              const item = ASPECT_DIMENSIONS[ratioKey];
              const active = config.aspectRatio === ratioKey;
              return (
                <button
                  key={ratioKey}
                  type="button"
                  onClick={() => onChange({ aspectRatio: ratioKey })}
                  className={`rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                    active
                      ? "border-blue-500 bg-blue-500/15 text-white"
                      : "border-white/10 bg-[#0B0D12]/60 text-slate-400 hover:border-white/25 hover:text-slate-200"
                  }`}
                >
                  <div className="text-xs font-semibold font-mono">{item.label}</div>
                  <div className="text-[11px] text-slate-400 truncate">{item.sublabel}</div>
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Custom Background Image */}
      <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
        <label className="block text-xs font-semibold text-slate-300">
          Gambar Background Kustom
        </label>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Unggah foto atau artwork sebagai latar belakang penuh. Lirik akan tampil di depan gambar.
        </p>

        <input
          ref={bgInputRef}
          type="file"
          accept="image/*"
          onChange={handleBackgroundUpload}
          className="hidden"
        />

        <div className="flex items-center gap-2.5">
          {config.backgroundImageUrl && (
            <div className="w-14 h-9 rounded-md overflow-hidden border border-white/15 shrink-0 bg-black">
              <img
                src={config.backgroundImageUrl}
                alt="Pratinjau background"
                className="w-full h-full object-cover"
              />
            </div>
          )}
          <button
            type="button"
            onClick={() => bgInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            {config.backgroundImageUrl ? "Ganti Background" : "Unggah Background"}
          </button>
          {config.backgroundImageUrl && (
            <button
              type="button"
              onClick={handleRemoveBackground}
              aria-label="Hapus gambar background"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {config.backgroundImageUrl && (
          <div className="grid grid-cols-2 gap-4 pt-1">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Gelapkan</span>
                <span className="font-mono text-slate-200">
                  {Math.round(config.backgroundOverlayOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={config.backgroundOverlayOpacity}
                onChange={(e) => onChange({ backgroundOverlayOpacity: Number(e.target.value) })}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-slate-400">
                <span>Blur</span>
                <span className="font-mono text-slate-200">{config.backgroundBlur}px</span>
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={1}
                value={config.backgroundBlur}
                onChange={(e) => onChange({ backgroundBlur: Number(e.target.value) })}
                className="w-full accent-blue-500 cursor-pointer"
              />
            </div>
          </div>
        )}
      </div>

      {/* Visual Animation Preset */}
      <div className="space-y-2.5">
        <label className="block text-xs font-semibold text-slate-300">
          Animasi Latar Reaktif Audio
        </label>
        <div className="grid grid-cols-1 gap-2">
          {VISUAL_PRESETS.map((preset) => {
            const active = config.visualPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange({ visualPreset: preset.id })}
                className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-blue-500 bg-blue-500/15"
                    : "border-white/10 bg-[#0B0D12]/60 hover:border-white/25"
                }`}
              >
                <div className="text-xs font-semibold text-white">{preset.name}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{preset.description}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Lyric Motion Style */}
      <div className="space-y-2.5">
        <label className="block text-xs font-semibold text-slate-300">
          Gaya Lirik Berjalan
        </label>
        <div className="grid grid-cols-2 gap-2">
          {LYRIC_STYLES.map((style) => {
            const active = config.lyricStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                onClick={() => onChange({ lyricStyle: style.id })}
                className={`rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
                  active
                    ? "border-blue-500 bg-blue-500/15"
                    : "border-white/10 bg-[#0B0D12]/60 hover:border-white/25"
                }`}
              >
                <div className="text-xs font-semibold text-white">{style.name}</div>
                <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                  {style.description}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Theme */}
      <div className="space-y-2.5">
        <label className="block text-xs font-semibold text-slate-300">Palet Warna</label>
        <div className="grid grid-cols-5 gap-2">
          {Object.values(COLOR_THEMES).map((palette) => {
            const active = config.colorTheme === palette.id;
            return (
              <button
                key={palette.id}
                type="button"
                onClick={() => onChange({ colorTheme: palette.id })}
                title={palette.label}
                className={`rounded-lg border p-2 flex flex-col items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? "border-blue-500 bg-blue-500/15"
                    : "border-white/10 bg-[#0B0D12]/60 hover:border-white/25"
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full border border-white/20"
                  style={{
                    background: `linear-gradient(135deg, ${palette.primary}, ${palette.secondary})`,
                  }}
                />
                <span className="text-[10px] text-slate-300 truncate w-full text-center">
                  {palette.label.split(" ")[0]}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Typography & Sliders */}
      <div className="space-y-3 pt-2 border-t border-white/[0.08]">
        <div className="space-y-2">
          <label className="block text-xs font-semibold text-slate-300">Font Lirik</label>
          <div className="grid grid-cols-3 gap-2">
            {LYRIC_FONTS.map((font) => (
              <button
                key={font.id}
                type="button"
                onClick={() => onChange({ lyricFont: font.id })}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap truncate ${
                  config.lyricFont === font.id
                    ? "border-blue-500 bg-blue-500/15 text-white"
                    : "border-white/10 bg-[#0B0D12]/60 text-slate-400 hover:text-white"
                }`}
              >
                {font.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Ukuran Lirik</span>
              <span className="font-mono text-slate-200">
                {Math.round(config.lyricSizeScale * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.75}
              max={1.35}
              step={0.05}
              value={config.lyricSizeScale}
              onChange={(e) => onChange({ lyricSizeScale: Number(e.target.value) })}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-400">
              <span>Partikel</span>
              <span className="font-mono text-slate-200">
                {Math.round(config.particleIntensity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={config.particleIntensity}
              onChange={(e) => onChange({ particleIntensity: Number(e.target.value) })}
              className="w-full accent-blue-500 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* Song Info & Cover Art */}
      <div className="space-y-3 pt-3 border-t border-white/[0.08]">
        <label className="block text-xs font-semibold text-slate-300">
          Identitas Lagu & Sampul
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <input
            type="text"
            value={config.songTitle}
            onChange={(e) => onChange({ songTitle: e.target.value })}
            placeholder="Judul Lagu"
            className="rounded-lg bg-[#0B0D12] border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
          />
          <input
            type="text"
            value={config.artistName}
            onChange={(e) => onChange({ artistName: e.target.value })}
            placeholder="Nama Artis"
            className="rounded-lg bg-[#0B0D12] border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
          />
        </div>

        <input
          ref={coverInputRef}
          type="file"
          accept="image/*"
          onChange={handleCoverUpload}
          className="hidden"
        />

        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              {config.coverArtUrl ? "Ganti Sampul" : "Unggah Sampul"}
            </button>
            {config.coverArtUrl && (
              <button
                type="button"
                onClick={() => onChange({ coverArtUrl: null })}
                aria-label="Hapus gambar sampul"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showTitleCard}
              onChange={(e) => onChange({ showTitleCard: e.target.checked })}
              className="accent-blue-500 rounded"
            />
            Tampilkan judul di sudut video
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showSpectrum}
              onChange={(e) => onChange({ showSpectrum: e.target.checked })}
              className="accent-blue-500 rounded"
            />
            Spektrum bawah
          </label>
        </div>
      </div>
    </div>
  );
};

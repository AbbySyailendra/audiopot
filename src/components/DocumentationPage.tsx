import React from "react";
import { ArrowLeft, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";

interface DocumentationPageProps {
  onBackToStudio: () => void;
}

export const DocumentationPage: React.FC<DocumentationPageProps> = ({ onBackToStudio }) => {
  return (
    <div className="max-w-4xl mx-auto w-full space-y-10 py-4 pb-16">
      {/* Header & Back Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Dokumentasi & Panduan Penggunaan
          </h1>
          <p className="text-sm text-slate-400">
            Alur pembuatan video klip lirik di Audiopot, konfigurasi Gemini/Claude API, import YouTube ke MP3, dan ekspor MP4.
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToStudio}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs sm:text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Kembali ke Studio
        </button>
      </div>

      {/* 01. Alur Aplikasi */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          01. Alur Kerja Aplikasi
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1.5">
            <div className="text-xs font-mono text-blue-400">Langkah 1</div>
            <div className="text-sm font-semibold text-white">Upload Audio / Import YouTube</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Unggah file lagu (MP3, M4A, WAV, AAC, OGG) atau tempel tautan YouTube untuk langsung diubah otomatis ke MP3 dan diolah di studio.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1.5">
            <div className="text-xs font-mono text-blue-400">Langkah 2</div>
            <div className="text-sm font-semibold text-white">Editor Lirik</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Perbaiki kata yang kurang pas, bagi baris panjang, geser waktu serentak, atau gunakan tombol Mulai/Selesai sambil memutar lagu.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1.5">
            <div className="text-xs font-mono text-blue-400">Langkah 3</div>
            <div className="text-sm font-semibold text-white">Gaya Visual & Background Kustom</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pilih rasio video (16:9, 9:16, 1:1), unggah gambar background kustom (dengan kontrol Gelapkan & Blur), pilih animasi reaktif audio, dan 8 gaya lirik berjalan.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1.5">
            <div className="text-xs font-mono text-blue-400">Langkah 4</div>
            <div className="text-sm font-semibold text-white">Potong & Ekspor MP4</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Geser slider rentang di bawah video untuk memilih bagian lagu (misal bagian reff saja), lalu klik Ekspor Video untuk mengunduh hasil dalam format MP4.
            </p>
          </div>
        </div>
      </section>

      {/* 02. Mesin Transkripsi */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          02. Konfigurasi API Transkripsi (Gemini & Claude)
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-2">
            <div className="text-sm font-semibold text-white">Gemini API</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Atur <span className="font-mono text-slate-200">GEMINI_API_KEY</span> di environment server untuk transkripsi lirik langsung dari audio lengkap dengan catatan waktu otomatis.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-2">
            <div className="text-sm font-semibold text-white">Claude API</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Atur <span className="font-mono text-slate-200">ANTHROPIC_API_KEY</span> (dan opsional <span className="font-mono text-slate-200">CLAUDE_MODEL</span>) untuk menyusun baris &amp; menyinkronkan waktu dari <strong>Lirik Referensi</strong>. Pilihan mesin transkrip hanya tampil bila kedua API key terisi.
            </p>
          </div>
        </div>
      </section>

      {/* 03. Kompatibilitas Hosting */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          03. Kompatibilitas Lingkungan & Menjalankan Server
        </h2>
        <p className="text-sm text-slate-300 leading-relaxed">
          Audiopot tidak memerlukan database eksternal. Backend <span className="font-mono text-slate-100">server.ts</span> berbasis <strong>Node.js + Express</strong> melayani rute aplikasi, konversi MP4/MP3 via <span className="font-mono text-slate-100">ffmpeg</span>, import YouTube, serta pemanggilan Gemini/Claude API.
        </p>

        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-slate-400">
                  <th className="py-3 px-4 font-semibold">Lingkungan</th>
                  <th className="py-3 px-4 font-semibold">Dukungan</th>
                  <th className="py-3 px-4 font-semibold">Catatan Teknis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-slate-300">
                <tr>
                  <td className="py-3 px-4 font-medium text-white">Lokal / VPS (Ubuntu / Debian)</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Sangat Disarankan
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">
                    Pastikan Node.js 22+ dan <span className="font-mono text-slate-200">ffmpeg</span> terpasang untuk konversi MP4 dan import YouTube ke MP3.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-white">Shared Hosting (Node.js cPanel)</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Bisa dengan Syarat
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">
                    Perlu Node.js 20+, akses <span className="font-mono text-slate-200">ffmpeg</span>, izin set Environment Variable, dan batas ukuran request &ge; 50 MB.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-white">Shared Hosting PHP Biasa</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
                      <XCircle className="w-4 h-4 shrink-0" />
                      Tidak Support
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">
                    Hosting statis/PHP biasa tidak dapat menjalankan server Node.js untuk aplikasi full-stack ini.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <pre className="rounded-lg bg-[#0B0D12] border border-white/[0.08] p-4 overflow-x-auto font-mono text-xs text-slate-200 leading-relaxed">
{`# Jalankan di lokal / VPS:
npm install
npm run build

# Isi salah satu atau kedua key di .env:
GEMINI_API_KEY="isi_api_key_gemini"
ANTHROPIC_API_KEY="isi_api_key_claude"

# Jalankan server:
npm start`}
        </pre>
      </section>
    </div>
  );
};

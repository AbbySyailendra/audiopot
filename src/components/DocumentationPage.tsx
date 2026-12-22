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
            Dokumentasi & Panduan Instalasi
          </h1>
          <p className="text-sm text-slate-400">
            Alur penggunaan Audiopot, kompatibilitas server, serta langkah instalasi cepat di Laragon, VPS, dan Shared Hosting.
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
            <div className="text-sm font-semibold text-white">Upload Audio</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Unggah file lagu berformat MP3, M4A, WAV, AAC, atau OGG. Server akan otomatis mengekstrak lirik beserta catatan waktu per baris.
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
            <div className="text-sm font-semibold text-white">Gaya Visual</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pilih rasio video (16:9, 9:16, 1:1), animasi reaktif audio (Aurora, Spektrum, Bintang, Vinyl, Prisma), 8 gaya lirik berjalan, dan palet warna.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1.5">
            <div className="text-xs font-mono text-blue-400">Langkah 4</div>
            <div className="text-sm font-semibold text-white">Potong & Ekspor Video</div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Geser satu slider rentang di bawah video untuk memilih bagian lagu (misal bagian reff saja), lalu klik Ekspor Video untuk mengunduh hasilnya.
            </p>
          </div>
        </div>
      </section>

      {/* 02. Mesin Transkripsi: Whisper AI (Tanpa API Key) vs Gemini Cloud */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          02. Whisper AI (Tanpa API Key) vs Gemini Cloud
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-2">
            <div className="text-sm font-semibold text-white">
              Whisper AI — Tanpa API Key (Gratis & Lokal)
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Pilih mesin <strong>Whisper AI (Tanpa API Key)</strong> di kartu Upload Audio untuk menjalankan model OpenAI Whisper langsung di browser via WebGPU/WASM tanpa API key apa pun. Anda juga bisa memasang <span className="font-mono text-slate-200">pip install openai-whisper</span> di PC/VPS agar server otomatis memakai Whisper CLI lokal jika <span className="font-mono text-slate-200">GEMINI_API_KEY</span> kosong.
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-2">
            <div className="text-sm font-semibold text-white">
              Gemini Cloud — Opsional (Cepat & Hemat RAM)
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Mode <span className="font-mono text-slate-200">GEMINI_API_KEY</span> dipakai sebagai opsi ringan agar pengguna tidak perlu mengunduh bobot model AI (~40MB–150MB) atau memasang Python & FFmpeg di server, serta tetap akurat pada lagu dengan instrumen padat.
            </p>
          </div>
        </div>
      </section>

      {/* 03. Kompatibilitas Hosting */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          03. Kompatibilitas Hosting (Shared Hosting vs VPS vs Laragon)
        </h2>
        <p className="text-sm text-slate-300 leading-relaxed">
          Antarmuka React dan ekspor video Canvas berjalan 100% di browser, sedangkan backend <span className="font-mono text-slate-100">server.ts</span> berbasis <strong>Node.js + Express</strong> melayani rute aplikasi, koneksi MySQL admin, dan API transkripsi server.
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
                  <td className="py-3 px-4 font-medium text-white">Lokal dengan Laragon</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Bisa Penuh
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">
                    Menjalankan Node.js via <span className="font-mono text-slate-200">install.bat</span> + MySQL bawaan Laragon lewat <span className="font-mono text-slate-200">database/audiopot.sql</span> dan <span className="font-mono text-slate-200">config.php</span>.
                  </td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-white">VPS (Ubuntu / Debian)</td>
                  <td className="py-3 px-4">
                    <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      Sangat Disarankan
                    </span>
                  </td>
                  <td className="py-3 px-4 text-slate-400">
                    Bebas atur limit upload audio besar (MP3/M4A), timeout panjang, dan proses stabil dengan PM2 + Nginx.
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
                    Harus tersedia menu <em>Setup Node.js App</em> minimal Node v20+, izin set Environment Variable, dan batas ukuran request &ge; 50 MB.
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
                    Hosting yang hanya mendukung PHP/HTML statis tidak bisa menjalankan server Node.js untuk aplikasi full-stack ini.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 04. Setup Cepat MySQL & Akses Admin Tersembunyi */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          04. Setup Database MySQL Cepat & Akses Admin Panel
        </h2>
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-3 text-xs sm:text-sm text-slate-300 leading-relaxed">
          <ol className="list-decimal list-inside space-y-2">
            <li>
              Buka <strong>phpMyAdmin</strong> atau <strong>HeidiSQL</strong> di Laragon, lalu impor langsung file <span className="font-mono text-blue-300">database/audiopot.sql</span>. Database <span className="font-mono text-white">audiopot</span> beserta seluruh tabel dan data awal akan langsung terpasang tanpa perlu perintah migration/seeder.
            </li>
            <li>
              Untuk koneksi PHP atau penyesuaian kredensial MySQL, gunakan file <span className="font-mono text-blue-300">config.php</span> di folder utama proyek serta pastikan isi <span className="font-mono text-white">MYSQL_HOST</span>, <span className="font-mono text-white">MYSQL_USER</span>, dan <span className="font-mono text-white">MYSQL_DATABASE</span> sesuai di <span className="font-mono text-white">.env</span>.
            </li>
            <li>
              Halaman <strong>Admin User & Billing</strong> disembunyikan dari menu publik dan hanya dapat dibuka dengan mengakses URL <span className="font-mono text-blue-300">/admin-panel</span> (contoh: <span className="font-mono text-white">http://localhost:3000/admin-panel</span> atau <span className="font-mono text-white">https://domainanda.com/admin-panel</span>).
            </li>
          </ol>
        </div>
      </section>

      {/* 05. Instalasi di Laragon */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          05. Instalasi Cepat di Laragon Menggunakan File .BAT (Windows)
        </h2>
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-4 text-sm text-slate-300">
          <ol className="list-decimal list-inside space-y-2.5">
            <li>
              Pastikan Laragon sudah memiliki Node.js (jika belum ada, buka Laragon &rarr; klik kanan &rarr; <strong>Tools &rarr; Quick add &rarr; Node.js</strong>).
            </li>
            <li>
              Taruh folder proyek ini di dalam folder <span className="font-mono text-white">www</span> milik Laragon, misalnya <span className="font-mono text-white">C:\laragon\www\audiopot</span>.
            </li>
            <li>
              Klik dua kali file <span className="font-mono text-blue-300">install.bat</span>. Skrip ini otomatis mendeteksi Node.js di Laragon, membuat file <span className="font-mono text-white">.env</span> (tekan ENTER bila ingin memakai <strong>Whisper AI tanpa API Key</strong>), memasang dependensi (<span className="font-mono text-white">npm install</span>), mengimpor <span className="font-mono text-white">database/audiopot.sql</span> ke MySQL Laragon, menawarkan pemasangan opsional Whisper CLI lokal bila Python tersedia, membangun aplikasi, lalu membuka <span className="font-mono text-white">http://localhost:3000</span>.
            </li>
            <li>
              Untuk pemakaian harian berikutnya, cukup klik dua kali <span className="font-mono text-blue-300">jalankan.bat</span> agar langsung menyalakan server tanpa mengulang instalasi.
            </li>
          </ol>

          <pre className="rounded-lg bg-[#0B0D12] border border-white/[0.08] p-4 overflow-x-auto font-mono text-xs text-slate-200 leading-relaxed">
{`# Jalankan manual lewat Terminal Laragon (opsional):
cd C:\\laragon\\www\\audiopot
npm install
npm run dev`}
          </pre>
        </div>
      </section>

      {/* 06. Deploy di VPS */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-white">
          06. Panduan Deploy di VPS (Ubuntu + PM2 + Nginx)
        </h2>
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-4 text-sm text-slate-300">
          <p className="text-xs sm:text-sm text-slate-400">
            Gunakan Node.js 22 LTS, PM2 agar aplikasi berjalan di latar belakang, dan Nginx sebagai reverse proxy SSL.
          </p>
          <pre className="rounded-lg bg-[#0B0D12] border border-white/[0.08] p-4 overflow-x-auto font-mono text-xs text-slate-200 leading-relaxed">
{`# 1. Masuk ke folder aplikasi & install dependensi
npm install
npm run build

# 2. Buat file .env (GEMINI_API_KEY opsional jika memakai Whisper)
echo 'NODE_ENV="production"' > .env
echo 'MYSQL_HOST="127.0.0.1"' >> .env
echo 'MYSQL_DATABASE="audiopot"' >> .env

# 3. Jalankan dengan PM2
npm install -g pm2
pm2 start "npm start" --name audiopot
pm2 save`}
          </pre>

          <p className="text-xs text-slate-400">
            Contoh konfigurasi blok <span className="font-mono text-white">server</span> Nginx (wajib menambahkan <span className="font-mono text-white">client_max_body_size 64M</span> agar upload lagu MP3/M4A tidak ditolak dengan error 413):
          </p>

          <pre className="rounded-lg bg-[#0B0D12] border border-white/[0.08] p-4 overflow-x-auto font-mono text-xs text-slate-200 leading-relaxed">
{`server {
    listen 80;
    server_name domainanda.com;
    client_max_body_size 64M;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_read_timeout 120s;
    }
}`}
          </pre>
        </div>
      </section>
    </div>
  );
};

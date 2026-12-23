import type { TimelineSegment } from "../types/studio";

const SAMPLE_RATE = 44100;
const GAP_SEC = 0.3;
const MAX_TOTAL_SEC = 20 * 60;

export interface ComposeInput {
  clip: Blob;
  intro: Blob | null;
  outro: Blob | null;
  sting: boolean;
}

export interface ComposeResult {
  blob: Blob;
  clipOffset: number;
  duration: number;
  segments: TimelineSegment[];
}

function peakOf(buffer: AudioBuffer): number {
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const dataBytes = frames * channels * 2;
  const out = new DataView(new ArrayBuffer(44 + dataBytes));
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) out.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  out.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  writeStr(36, "data");
  out.setUint32(40, dataBytes, true);

  const chData: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) chData.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const s = Math.max(-1, Math.min(1, chData[ch][i]));
      out.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out.buffer], { type: "audio/wav" });
}

/**
 * Menggabungkan narasi pembuka + klip + narasi penutup menjadi satu trek WAV,
 * sehingga pemutar, trim, dan ekspor yang sudah ada tetap bekerja pada satu audio.
 */
export async function composeTimelineAudio(input: ComposeInput): Promise<ComposeResult> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const decodeCtx = new AudioCtx();
  let clipBuf: AudioBuffer;
  let introBuf: AudioBuffer | null = null;
  let outroBuf: AudioBuffer | null = null;
  try {
    const decode = async (blob: Blob) => decodeCtx.decodeAudioData(await blob.arrayBuffer());
    clipBuf = await decode(input.clip);
    if (input.intro) introBuf = await decode(input.intro);
    if (input.outro) outroBuf = await decode(input.outro);
  } catch {
    throw new Error("Audio tidak bisa dibaca. Coba rekam ulang narasi atau pakai file MP3/WAV.");
  } finally {
    void decodeCtx.close();
  }

  const introDur = introBuf ? introBuf.duration : 0;
  const outroDur = outroBuf ? outroBuf.duration : 0;
  const clipOffset = introBuf ? introDur + GAP_SEC : 0;
  const outroStart = clipOffset + clipBuf.duration + GAP_SEC;
  const total = outroBuf ? outroStart + outroDur : clipOffset + clipBuf.duration;

  if (total > MAX_TOTAL_SEC) {
    throw new Error("Durasi total melebihi 20 menit. Potong klip dulu sebelum menambah narasi.");
  }

  const offline = new OfflineAudioContext(2, Math.ceil(total * SAMPLE_RATE), SAMPLE_RATE);

  // Klip sumber: fade halus di sambungan agar tidak terdengar terpotong kasar.
  const clipSrc = offline.createBufferSource();
  clipSrc.buffer = clipBuf;
  const clipGain = offline.createGain();
  const fade = Math.min(0.25, clipBuf.duration / 4);
  if (introBuf) {
    clipGain.gain.setValueAtTime(0, clipOffset);
    clipGain.gain.linearRampToValueAtTime(1, clipOffset + fade);
  }
  if (outroBuf) {
    const clipEnd = clipOffset + clipBuf.duration;
    clipGain.gain.setValueAtTime(1, clipEnd - fade);
    clipGain.gain.linearRampToValueAtTime(0, clipEnd);
  }
  clipSrc.connect(clipGain).connect(offline.destination);
  clipSrc.start(clipOffset);

  // Narasi: dinormalisasi lalu dikompres ringan supaya setara dengan klip.
  const voiceBus = offline.createDynamicsCompressor();
  voiceBus.threshold.value = -20;
  voiceBus.ratio.value = 3;
  voiceBus.attack.value = 0.005;
  voiceBus.release.value = 0.2;
  voiceBus.connect(offline.destination);
  const addVoice = (buf: AudioBuffer, at: number) => {
    const src = offline.createBufferSource();
    src.buffer = buf;
    const gain = offline.createGain();
    const peak = peakOf(buf);
    gain.gain.value = peak > 0.01 ? Math.min(6, 0.85 / peak) : 1;
    src.connect(gain).connect(voiceBus);
    src.start(at);
  };
  if (introBuf) addVoice(introBuf, 0);
  if (outroBuf) addVoice(outroBuf, outroStart);

  // Sting pembuka: dua nada pendek yang sama di setiap video (identitas kanal).
  if (input.sting) {
    [
      { freq: 659.25, at: 0 },
      { freq: 987.77, at: 0.14 },
    ].forEach(({ freq, at }) => {
      const osc = offline.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      const g = offline.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.1, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0005, at + 0.6);
      osc.connect(g).connect(offline.destination);
      osc.start(at);
      osc.stop(at + 0.65);
    });
  }

  const rendered = await offline.startRendering();

  const segments: TimelineSegment[] = [];
  if (introBuf) segments.push({ kind: "intro", start: 0, end: clipOffset });
  segments.push({ kind: "clip", start: clipOffset, end: clipOffset + clipBuf.duration });
  if (outroBuf) segments.push({ kind: "outro", start: clipOffset + clipBuf.duration, end: total });

  return {
    blob: encodeWav(rendered),
    clipOffset: Number(clipOffset.toFixed(3)),
    duration: total,
    segments: segments.map((s) => ({
      ...s,
      start: Number(s.start.toFixed(3)),
      end: Number(s.end.toFixed(3)),
    })),
  };
}

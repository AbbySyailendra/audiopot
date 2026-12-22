import type { LyricLine } from "../types/studio";
import { buildWordsForLine } from "./lrcParser";

export const DEMO_COVER_URL = "/src/assets/images/demo_album_cover_1797826924766.jpg";

export const DEMO_LYRICS: LyricLine[] = [
  {
    id: "demo-1",
    startTime: 1.4,
    endTime: 4.8,
    section: "Intro",
    text: "Langit senja perlahan meredup di tepi laut",
  },
  {
    id: "demo-2",
    startTime: 5.1,
    endTime: 8.6,
    section: "Verse 1",
    text: "Gelombang suara berbisik mengikuti detak waktu",
  },
  {
    id: "demo-3",
    startTime: 9.0,
    endTime: 12.7,
    section: "Verse 1",
    text: "Cahaya keemasan memantul di atas cakrawala",
  },
  {
    id: "demo-4",
    startTime: 13.1,
    endTime: 16.8,
    section: "Chorus",
    text: "Setiap nada menjadi lukisan yang hidup di layar",
  },
  {
    id: "demo-5",
    startTime: 17.2,
    endTime: 21.0,
    section: "Chorus",
    text: "Lirik berjalan menyatu bersama irama malam",
  },
  {
    id: "demo-6",
    startTime: 21.4,
    endTime: 25.4,
    section: "Outro",
    text: "Biarkan musik bercerita hingga bintang bermekaran",
  },
].map((line) => ({
  ...line,
  words: buildWordsForLine(line.text, line.startTime, line.endTime),
}));

/**
 * Synthesizes a 26.5-second warm indie-electronic demo track as a standard WAV Blob
 * so the Web Audio analyzer has authentic bass kicks, chord pads, and synth arpeggios.
 */
export function createDemoTrackWavBlob(): Blob {
  const sampleRate = 44100;
  const durationSec = 26.5;
  const numSamples = Math.floor(sampleRate * durationSec);
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  // RIFF WAV header (mono 16-bit PCM)
  writeString(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, numSamples * 2, true);

  // Chord progression (Am7 - Fmaj7 - Cmaj7 - G6) at 112 BPM
  const bpm = 112;
  const beatDur = 60 / bpm;
  const chords = [
    [220.0, 261.63, 329.63, 392.0], // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [130.81, 196.0, 246.94, 329.63], // Cmaj7
    [196.0, 246.94, 293.66, 329.63], // G6
  ];
  const bassNotes = [110.0, 87.31, 130.81, 98.0];
  const arpOffsets = [0, 1, 2, 3, 2, 1, 3, 2];

  let noiseSeed = 12345;
  const nextNoise = () => {
    noiseSeed = (noiseSeed * 16807) % 2147483647;
    return (noiseSeed / 2147483647) * 2 - 1;
  };

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const beatPos = t / beatDur;
    const barIdx = Math.floor(beatPos / 4) % chords.length;
    const beatFrac = beatPos % 1;
    const eighthIdx = Math.floor(beatPos * 2) % arpOffsets.length;
    const eighthFrac = (beatPos * 2) % 1;

    const chord = chords[barIdx];
    const bassFreq = bassNotes[barIdx];

    // Warm synth pad
    let pad = 0;
    for (let c = 0; c < chord.length; c++) {
      pad += Math.sin(2 * Math.PI * chord[c] * t) * 0.085;
      pad += Math.sin(2 * Math.PI * (chord[c] * 1.003) * t) * 0.04;
    }

    // Sidechain-style breathing envelope on each beat
    const sidechain = 0.45 + 0.55 * Math.min(1, beatFrac * 2.2);
    pad *= sidechain;

    // Punchy kick drum on every beat
    const kickEnv = Math.exp(-beatFrac * 14);
    const kickFreq = 48 + 95 * Math.exp(-beatFrac * 28);
    const kick = Math.sin(2 * Math.PI * kickFreq * beatFrac * beatDur) * kickEnv * 0.48;

    // Warm sub bass
    const bass = Math.sin(2 * Math.PI * bassFreq * t) * 0.2 * sidechain;

    // Bell-like arpeggio on eighth notes
    const arpFreq = chord[arpOffsets[eighthIdx]] * 2;
    const arpEnv = Math.exp(-eighthFrac * 7.5);
    const arp = Math.sin(2 * Math.PI * arpFreq * t) * arpEnv * 0.14;

    // Soft hi-hat on off-beats
    const offBeatFrac = (beatPos + 0.5) % 1;
    const hatEnv = Math.exp(-offBeatFrac * 36);
    const hat = nextNoise() * hatEnv * 0.06;

    // Global fade in & fade out
    const fadeIn = Math.min(1, t / 0.8);
    const fadeOut = Math.min(1, Math.max(0, (durationSec - t) / 1.8));
    const sample = Math.max(-0.95, Math.min(0.95, (pad + kick + bass + arp + hat) * fadeIn * fadeOut));

    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

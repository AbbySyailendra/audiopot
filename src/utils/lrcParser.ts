import type { LyricLine, LyricWord } from "../types/studio";

export function formatTime(seconds: number, showTenths = false): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return showTenths ? "00:00.0" : "00:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return showTenths ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

export function buildWordsForLine(
  text: string,
  startTime: number,
  endTime: number
): LyricWord[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];
  const duration = Math.max(0.2, endTime - startTime);
  const totalChars = rawWords.reduce((sum, w) => sum + Math.max(1, w.length), 0);
  let cursor = startTime;
  return rawWords.map((word, idx) => {
    const weight = Math.max(1, word.length) / totalChars;
    const wordDur = duration * weight;
    const wStart = cursor;
    const wEnd = idx === rawWords.length - 1 ? endTime : Math.min(endTime, cursor + wordDur);
    cursor = wEnd;
    return {
      word,
      startTime: Number(wStart.toFixed(2)),
      endTime: Number(wEnd.toFixed(2)),
    };
  });
}

export function parseLrcOrPlainLyrics(
  rawText: string,
  totalDurationSec: number
): LyricLine[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const lrcRegex = /^\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)$/;
  const lrcMatches = lines
    .map((line) => {
      const m = line.match(lrcRegex);
      if (!m) return null;
      const mins = Number(m[1]);
      const secs = Number(m[2]);
      const fracStr = m[3] || "0";
      const frac = Number(fracStr) / Math.pow(10, fracStr.length);
      return {
        startTime: Number((mins * 60 + secs + frac).toFixed(2)),
        text: m[4].trim(),
      };
    })
    .filter((item): item is { startTime: number; text: string } => item !== null && item.text.length > 0);

  if (lrcMatches.length >= 2) {
    lrcMatches.sort((a, b) => a.startTime - b.startTime);
    return lrcMatches.map((item, idx) => {
      const nextStart = lrcMatches[idx + 1]?.startTime;
      const endTime = nextStart
        ? Math.max(item.startTime + 0.5, Number((nextStart - 0.1).toFixed(2)))
        : Math.min(totalDurationSec || item.startTime + 4, item.startTime + 4.5);
      return {
        id: `lrc-${idx + 1}-${Math.round(item.startTime * 100)}`,
        startTime: item.startTime,
        endTime,
        text: item.text,
        words: buildWordsForLine(item.text, item.startTime, endTime),
      };
    });
  }

  // Plain text fallback: distribute evenly across usable song duration
  const duration = Math.max(10, totalDurationSec || lines.length * 3.5);
  const introOffset = Math.min(2, duration * 0.05);
  const usable = Math.max(4, duration - introOffset * 2);
  const step = usable / lines.length;

  return lines.map((text, idx) => {
    const startTime = Number((introOffset + idx * step).toFixed(2));
    const endTime = Number((introOffset + (idx + 0.92) * step).toFixed(2));
    return {
      id: `plain-${idx + 1}`,
      startTime,
      endTime,
      text,
      words: buildWordsForLine(text, startTime, endTime),
    };
  });
}

export function exportAsLrc(lines: LyricLine[], title?: string, artist?: string): string {
  const header: string[] = [];
  if (title) header.push(`[ti:${title}]`);
  if (artist) header.push(`[ar:${artist}]`);

  const body = lines.map((line) => {
    const mins = Math.floor(line.startTime / 60);
    const secs = (line.startTime % 60).toFixed(2).padStart(5, "0");
    return `[${String(mins).padStart(2, "0")}:${secs}] ${line.text}`;
  });

  return [...header, ...body].join("\n");
}

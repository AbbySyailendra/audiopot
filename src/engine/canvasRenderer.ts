import type {
  DalilCard,
  EditorialRenderState,
  KeyPoint,
  LyricLine,
  VisualConfig,
} from "../types/studio";
import { COLOR_THEMES, LYRIC_FONTS, type ThemePalette } from "./themes";

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface Shockwave {
  radius: number;
  alpha: number;
}

export interface AudioMetrics {
  bass: number; // 0..1
  mid: number; // 0..1
  treble: number; // 0..1
  energy: number; // 0..1
  isBeat: boolean;
  spectrum: Uint8Array;
}

export class LyricVideoRenderer {
  private particles: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private smoothedBass = 0;
  private smoothedMid = 0;
  private smoothedTreble = 0;
  private prevBass = 0;
  private beatCooldown = 0;
  private scrollIndexFloat = 0;
  private coverImage: HTMLImageElement | null = null;
  private loadedCoverUrl: string | null = null;
  private backgroundImage: HTMLImageElement | null = null;
  private loadedBackgroundUrl: string | null = null;
  private logoImage: HTMLImageElement | null = null;
  private loadedLogoUrl: string | null = null;
  private brollCache = new Map<string, HTMLImageElement>();
  private vinylAngle = 0;
  private prismAngle = 0;

  constructor() {
    for (let i = 0; i < 140; i++) {
      this.particles.push({
        x: Math.random() * 2 - 1,
        y: Math.random() * 2 - 1,
        z: Math.random(),
        vx: (Math.random() - 0.5) * 0.002,
        vy: -0.001 - Math.random() * 0.0025,
        size: 1 + Math.random() * 2.5,
        alpha: 0.2 + Math.random() * 0.7,
      });
    }
  }

  public analyzeAudio(freqData: Uint8Array | null, isPlaying: boolean, time: number): AudioMetrics {
    if (!freqData || !isPlaying) {
      // Gentle idle breathing when paused so preview canvas stays alive & responsive
      const idleWave = 0.08 + 0.04 * Math.sin(time * 2.1);
      this.smoothedBass += (idleWave - this.smoothedBass) * 0.1;
      this.smoothedMid += (idleWave * 0.8 - this.smoothedMid) * 0.1;
      this.smoothedTreble += (idleWave * 0.5 - this.smoothedTreble) * 0.1;
      const synthetic = new Uint8Array(64);
      for (let i = 0; i < 64; i++) {
        synthetic[i] = Math.round(18 + 14 * Math.sin(time * 2.5 + i * 0.25));
      }
      return {
        bass: this.smoothedBass,
        mid: this.smoothedMid,
        treble: this.smoothedTreble,
        energy: this.smoothedBass,
        isBeat: false,
        spectrum: synthetic,
      };
    }

    const len = freqData.length;
    let bassSum = 0;
    let midSum = 0;
    let trebleSum = 0;
    const bassEnd = Math.max(4, Math.floor(len * 0.08));
    const midEnd = Math.max(bassEnd + 8, Math.floor(len * 0.35));

    for (let i = 0; i < len; i++) {
      const val = freqData[i] / 255;
      if (i < bassEnd) bassSum += val;
      else if (i < midEnd) midSum += val;
      else trebleSum += val;
    }

    const rawBass = bassSum / bassEnd;
    const rawMid = midSum / Math.max(1, midEnd - bassEnd);
    const rawTreble = trebleSum / Math.max(1, len - midEnd);

    this.smoothedBass += (rawBass - this.smoothedBass) * 0.28;
    this.smoothedMid += (rawMid - this.smoothedMid) * 0.24;
    this.smoothedTreble += (rawTreble - this.smoothedTreble) * 0.25;

    const delta = rawBass - this.prevBass;
    this.prevBass = rawBass;
    if (this.beatCooldown > 0) this.beatCooldown--;

    let isBeat = false;
    if (delta > 0.065 && rawBass > 0.42 && this.beatCooldown === 0) {
      isBeat = true;
      this.beatCooldown = 10;
      this.shockwaves.push({ radius: 0.08, alpha: 0.75 });
      if (this.shockwaves.length > 6) this.shockwaves.shift();
    }

    return {
      bass: this.smoothedBass,
      mid: this.smoothedMid,
      treble: this.smoothedTreble,
      energy: this.smoothedBass * 0.5 + this.smoothedMid * 0.35 + this.smoothedTreble * 0.15,
      isBeat,
      spectrum: freqData,
    };
  }

  private syncCoverImage(url: string | null) {
    if (url === this.loadedCoverUrl) return;
    this.loadedCoverUrl = url;
    if (!url) {
      this.coverImage = null;
      return;
    }
    const img = new Image();
    if (!url.startsWith("blob:") && !url.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (this.loadedCoverUrl === url) {
        this.coverImage = img;
      }
    };
    img.onerror = () => {
      if (this.loadedCoverUrl === url) {
        this.coverImage = null;
      }
    };
    img.src = url;
  }

  private syncBackgroundImage(url: string | null) {
    if (url === this.loadedBackgroundUrl) return;
    this.loadedBackgroundUrl = url;
    if (!url) {
      this.backgroundImage = null;
      return;
    }
    const img = new Image();
    if (!url.startsWith("blob:") && !url.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (this.loadedBackgroundUrl === url) {
        this.backgroundImage = img;
      }
    };
    img.onerror = () => {
      if (this.loadedBackgroundUrl === url) {
        this.backgroundImage = null;
      }
    };
    img.src = url;
  }

  public renderFrame(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    currentTime: number,
    lyrics: LyricLine[],
    config: VisualConfig,
    freqData: Uint8Array | null,
    isPlaying: boolean,
    editorial: EditorialRenderState | null = null
  ) {
    const ed = editorial && editorial.enabled ? editorial : null;
    this.syncLogoImage(ed ? ed.brand.logoDataUrl : null);
    this.syncCoverImage(config.coverArtUrl);
    this.syncBackgroundImage(config.backgroundImageUrl);
    const theme = COLOR_THEMES[config.colorTheme];
    const metrics = this.analyzeAudio(freqData, isPlaying, currentTime);

    ctx.save();
    // Base backdrop
    const baseGrad = ctx.createLinearGradient(0, 0, 0, height);
    baseGrad.addColorStop(0, theme.bg);
    baseGrad.addColorStop(1, theme.bgSecondary);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    const broll = ed ? this.currentBroll(ed, currentTime) : null;
    const hasCustomBackground = Boolean(this.backgroundImage || broll);

    if (broll) {
      // B-roll: gambar berganti (cut) tiap beberapa detik dengan zoom/geser pelan.
      const { img, index, local } = broll;
      const interval = Math.max(2, ed!.brollIntervalSec);
      const progress = Math.min(1, local / interval);
      const zoomIn = index % 2 === 0;
      const punch = Math.max(0, 1 - local / 0.18) * 0.04;
      const zoom = (zoomIn ? 1.06 + progress * 0.1 : 1.16 - progress * 0.1) + punch;
      const scale = Math.max(width / img.width, height / img.height) * zoom;
      const dw = img.width * scale;
      const dh = img.height * scale;
      const panDir = index % 4 < 2 ? 1 : -1;
      const panX = panDir * (progress - 0.5) * (dw - width) * 0.5;
      ctx.drawImage(img, (width - dw) / 2 + panX, (height - dh) / 2, dw, dh);

      const overlayAlpha = Math.max(0.25, Math.min(0.9, config.backgroundOverlayOpacity ?? 0.45));
      ctx.fillStyle = `rgba(0, 0, 0, ${overlayAlpha})`;
      ctx.fillRect(0, 0, width, height);
      if (punch > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${punch * 2.5})`;
        ctx.fillRect(0, 0, width, height);
      }
    } else if (this.backgroundImage) {
      ctx.save();
      const blurPx = Math.max(0, config.backgroundBlur || 0);
      if (blurPx > 0) {
        ctx.filter = `blur(${blurPx}px)`;
      }
      // Slight overscan when blurred so edges remain clean, plus subtle beat breathe
      const overscan = blurPx > 0 ? 1.08 : 1.02;
      const scale =
        Math.max(width / this.backgroundImage.width, height / this.backgroundImage.height) *
        (overscan + metrics.bass * 0.018);
      const dw = this.backgroundImage.width * scale;
      const dh = this.backgroundImage.height * scale;
      ctx.drawImage(this.backgroundImage, (width - dw) / 2, (height - dh) / 2, dw, dh);
      ctx.restore();

      // Dark readability scrim so foreground lyrics stay sharp
      const overlayAlpha = Math.max(0, Math.min(0.9, config.backgroundOverlayOpacity ?? 0.45));
      if (overlayAlpha > 0) {
        ctx.fillStyle = `rgba(0, 0, 0, ${overlayAlpha})`;
        ctx.fillRect(0, 0, width, height);
      }
    } else if (this.coverImage && config.visualPreset !== "vinyl") {
      // Subtle blurred cover art ambient tint when available (non-vinyl presets)
      ctx.save();
      ctx.globalAlpha = 0.14 + metrics.bass * 0.08;
      ctx.filter = "blur(48px) saturate(1.25)";
      const scale = Math.max(width / this.coverImage.width, height / this.coverImage.height) * 1.15;
      const dw = this.coverImage.width * scale;
      const dh = this.coverImage.height * scale;
      ctx.drawImage(this.coverImage, (width - dw) / 2, (height - dh) / 2, dw, dh);
      ctx.restore();
    }

    // Draw selected visual preset (toned down when a custom background image is active)
    ctx.save();
    if (hasCustomBackground && (config.visualPreset === "aurora" || config.visualPreset === "prism" || config.visualPreset === "starlight")) {
      ctx.globalAlpha = 0.55;
    }
    switch (config.visualPreset) {
      case "aurora":
        this.drawAurora(ctx, width, height, currentTime, metrics, theme, config);
        break;
      case "spectrum":
        this.drawSpectrum(ctx, width, height, currentTime, metrics, theme, config);
        break;
      case "starlight":
        this.drawStarlight(ctx, width, height, currentTime, metrics, theme, config);
        break;
      case "vinyl":
        this.drawVinyl(ctx, width, height, currentTime, metrics, theme, config, isPlaying);
        break;
      case "prism":
        this.drawPrism(ctx, width, height, currentTime, metrics, theme, config, isPlaying);
        break;
    }
    ctx.restore();

    // Optional bottom frequency bar accent when not already prominent
    if (config.showSpectrum && config.visualPreset !== "spectrum") {
      this.drawSubtleSpectrumStrip(ctx, width, height, metrics, theme);
    }

    // Vignette & readability scrim
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.25,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.78
    );
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.48)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Song header / title card overlay
    if (config.showTitleCard) {
      this.drawTitleOverlay(ctx, width, height, currentTime, config, theme, metrics);
    }

    // Lapisan editorial: hook pembuka, konteks narasi, poin kunci, kartu dalil.
    // Hook dan kartu dalil mengambil alih tengah layar, jadi lirik disembunyikan sementara.
    let lyricsHidden = false;
    if (ed) {
      lyricsHidden = this.drawEditorial(ctx, width, height, currentTime, ed, theme);
    }

    // Running lyrics overlay
    if (!lyricsHidden) {
      this.drawLyrics(
        ctx,
        width,
        height,
        currentTime,
        lyrics,
        config,
        theme,
        metrics,
        ed ? ed.highlightWords : ""
      );
    }
    if (ed && lyricsHidden) {
      this.drawEditorialForeground(ctx, width, height, currentTime, ed, theme);
    }
    if (editorial?.showSafeGuide && height > width) {
      this.drawSafeGuide(ctx, width, height);
    }

    ctx.restore();
  }

  private drawAurora(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    m: AudioMetrics,
    theme: ThemePalette,
    config: VisualConfig
  ) {
    // Glowing volumetric orbs
    const orbConfigs = [
      {
        x: w * (0.28 + 0.08 * Math.sin(t * 0.4)),
        y: h * (0.38 + 0.06 * Math.cos(t * 0.5)),
        r: Math.min(w, h) * (0.38 + m.bass * 0.16),
        color: theme.primary,
        alpha: 0.26 + m.bass * 0.2,
      },
      {
        x: w * (0.72 + 0.08 * Math.cos(t * 0.35)),
        y: h * (0.62 + 0.06 * Math.sin(t * 0.45)),
        r: Math.min(w, h) * (0.34 + m.mid * 0.14),
        color: theme.secondary,
        alpha: 0.22 + m.mid * 0.16,
      },
    ];

    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const orb of orbConfigs) {
      const g = ctx.createRadialGradient(orb.x, orb.y, 0, orb.x, orb.y, orb.r);
      g.addColorStop(0, orb.color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = orb.alpha;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(orb.x, orb.y, orb.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Flowing aurora waves
    for (let layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      const baseY = h * (0.45 + layer * 0.11);
      const amp = (28 + m.bass * 68) * (1 - layer * 0.18);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 24) {
        const nx = x / w;
        const wave =
          Math.sin(nx * 4.5 + t * (0.65 + layer * 0.18) + layer * 1.4) * amp +
          Math.cos(nx * 8.2 - t * 0.45) * (amp * 0.4);
        ctx.lineTo(x, baseY + wave);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, baseY - amp, 0, h);
      grad.addColorStop(0, layer === 1 ? theme.secondary : theme.primary);
      grad.addColorStop(0.5, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.16 + m.energy * 0.14;
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();

    this.drawParticles(ctx, w, h, m, theme, config.particleIntensity, 1);
  }

  private drawSpectrum(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    m: AudioMetrics,
    theme: ThemePalette,
    config: VisualConfig
  ) {
    const cx = w / 2;
    const isSubtitle = config.lyricStyle === "subtitle";
    const cy = isSubtitle ? h * 0.44 : h * 0.5;
    const minDim = Math.min(w, h);
    const baseRadius = minDim * (0.16 + m.bass * 0.035);

    // Expanding beat shockwaves
    ctx.save();
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += 0.008 + m.bass * 0.006;
      sw.alpha *= 0.94;
      if (sw.alpha < 0.02) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = theme.secondary;
      ctx.globalAlpha = sw.alpha * 0.65;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * sw.radius + baseRadius * 0.7, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Radial bars around central core
    const barCount = 72;
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < barCount; i++) {
      const angle = (i / barCount) * Math.PI * 2 - Math.PI / 2 + t * 0.08;
      const specIdx = Math.floor(((i % (barCount / 2)) / (barCount / 2)) * (m.spectrum.length * 0.55));
      const amp = (m.spectrum[specIdx] || 0) / 255;
      const barLen = 10 + amp * minDim * 0.16;

      const x1 = Math.cos(angle) * baseRadius;
      const y1 = Math.sin(angle) * baseRadius;
      const x2 = Math.cos(angle) * (baseRadius + barLen);
      const y2 = Math.sin(angle) * (baseRadius + barLen);

      ctx.strokeStyle = i % 2 === 0 ? theme.primary : theme.secondary;
      ctx.globalAlpha = 0.45 + amp * 0.55;
      ctx.lineWidth = Math.max(2, minDim * 0.0045);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Center glowing ring or album medallion
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, baseRadius * 0.88, 0, Math.PI * 2);
    ctx.stroke();

    if (this.coverImage && config.lyricStyle === "subtitle") {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.84, 0, Math.PI * 2);
      ctx.clip();
      const r = baseRadius * 0.84;
      ctx.drawImage(this.coverImage, -r, -r, r * 2, r * 2);
      ctx.restore();
    } else {
      const innerGlow = ctx.createRadialGradient(0, 0, 0, 0, 0, baseRadius * 0.9);
      innerGlow.addColorStop(0, theme.primary);
      innerGlow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = 0.25 + m.bass * 0.25;
      ctx.fillStyle = innerGlow;
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    this.drawParticles(ctx, w, h, m, theme, config.particleIntensity, 0.8);
  }

  private drawStarlight(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    m: AudioMetrics,
    theme: ThemePalette,
    config: VisualConfig
  ) {
    const cx = w / 2;
    const cy = h * 0.46;
    const speed = 0.004 + m.energy * 0.018 * (0.4 + config.particleIntensity);

    ctx.save();
    for (const p of this.particles) {
      p.z -= speed;
      if (p.z <= 0.02) {
        p.x = Math.random() * 2 - 1;
        p.y = Math.random() * 2 - 1;
        p.z = 1;
      }

      const sx = cx + (p.x / p.z) * (w * 0.5);
      const sy = cy + (p.y / p.z) * (h * 0.5);
      if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) continue;

      const prevZ = p.z + speed * 2.4;
      const px = cx + (p.x / prevZ) * (w * 0.5);
      const py = cy + (p.y / prevZ) * (h * 0.5);

      const alpha = (1 - p.z) * (0.5 + m.treble * 0.5);
      ctx.strokeStyle = p.size > 2.2 ? theme.accent : theme.secondary;
      ctx.globalAlpha = Math.min(1, alpha);
      ctx.lineWidth = Math.max(1, (1 - p.z) * p.size * 1.4);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }

    // Subtle horizon perspective grid at bottom
    const horizonY = h * 0.68;
    const gridBottom = h;
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 1;
    for (let i = -8; i <= 8; i++) {
      ctx.globalAlpha = 0.14 + m.bass * 0.14;
      ctx.beginPath();
      ctx.moveTo(cx + i * (w * 0.025), horizonY);
      ctx.lineTo(cx + i * (w * 0.18), gridBottom);
      ctx.stroke();
    }
    for (let row = 0; row < 6; row++) {
      const progress = ((row / 6 + (t * 0.35) % 1) % 1);
      const y = horizonY + Math.pow(progress, 1.8) * (gridBottom - horizonY);
      ctx.globalAlpha = progress * (0.18 + m.bass * 0.18);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawVinyl(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    _t: number,
    m: AudioMetrics,
    theme: ThemePalette,
    config: VisualConfig,
    isPlaying: boolean
  ) {
    if (isPlaying) {
      this.vinylAngle += 0.012 + m.energy * 0.006;
    }
    const isPortrait = h > w;
    const discX = config.lyricStyle === "subtitle" ? w * 0.5 : isPortrait ? w * 0.5 : w * 0.25;
    const discY = config.lyricStyle === "subtitle" ? h * 0.42 : isPortrait ? h * 0.27 : h * 0.5;
    const radius = Math.min(w, h) * (isPortrait ? 0.2 : 0.27) * (1 + m.bass * 0.03);

    // Warm studio spotlight behind vinyl
    ctx.save();
    const spot = ctx.createRadialGradient(discX, discY, radius * 0.3, discX, discY, radius * 2.1);
    spot.addColorStop(0, theme.primary);
    spot.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.22 + m.bass * 0.16;
    ctx.fillStyle = spot;
    ctx.beginPath();
    ctx.arc(discX, discY, radius * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(discX, discY);
    ctx.rotate(this.vinylAngle);

    // Vinyl disc body
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#0E1015";
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // Specular sheen
    const sheen = ctx.createConicGradient(0, 0, 0);
    sheen.addColorStop(0, "rgba(255,255,255,0.02)");
    sheen.addColorStop(0.22, "rgba(255,255,255,0.12)");
    sheen.addColorStop(0.45, "rgba(255,255,255,0.01)");
    sheen.addColorStop(0.72, "rgba(255,255,255,0.1)");
    sheen.addColorStop(1, "rgba(255,255,255,0.02)");
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // Vinyl grooves
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let r = radius * 0.44; r < radius * 0.94; r += radius * 0.045) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Center label / cover art
    const labelR = radius * 0.38;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, labelR, 0, Math.PI * 2);
    ctx.clip();
    if (this.coverImage) {
      ctx.drawImage(this.coverImage, -labelR, -labelR, labelR * 2, labelR * 2);
    } else {
      const labelGrad = ctx.createLinearGradient(-labelR, -labelR, labelR, labelR);
      labelGrad.addColorStop(0, theme.primary);
      labelGrad.addColorStop(1, theme.secondary);
      ctx.fillStyle = labelGrad;
      ctx.fillRect(-labelR, -labelR, labelR * 2, labelR * 2);
    }
    ctx.restore();

    // Spindle hole
    ctx.fillStyle = theme.bg;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.045, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.drawParticles(ctx, w, h, m, theme, config.particleIntensity * 0.65, 0.5);
  }

  private drawPrism(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    m: AudioMetrics,
    theme: ThemePalette,
    config: VisualConfig,
    isPlaying: boolean
  ) {
    if (isPlaying) {
      this.prismAngle += 0.006 + m.mid * 0.012;
    } else {
      this.prismAngle = t * 0.15;
    }
    const cx = w / 2;
    const cy = h / 2;
    const minDim = Math.min(w, h);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalCompositeOperation = "screen";

    const rings = 5;
    for (let r = 0; r < rings; r++) {
      const sides = r % 2 === 0 ? 6 : 3;
      const rad = minDim * (0.14 + r * 0.075) * (1 + m.bass * (0.12 + r * 0.02));
      const rot = this.prismAngle * (r % 2 === 0 ? 1 : -1.2) + r * 0.4;

      ctx.save();
      ctx.rotate(rot);
      ctx.strokeStyle = r % 2 === 0 ? theme.primary : theme.secondary;
      ctx.globalAlpha = 0.22 + m.energy * 0.45 - r * 0.03;
      ctx.lineWidth = 2 + m.bass * 2;
      ctx.beginPath();
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const px = Math.cos(a) * rad;
        const py = Math.sin(a) * rad;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Center flare
    const flare = ctx.createRadialGradient(0, 0, 0, 0, 0, minDim * (0.28 + m.bass * 0.18));
    flare.addColorStop(0, theme.primary);
    flare.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = 0.28 + m.bass * 0.22;
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(0, 0, minDim * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.drawParticles(ctx, w, h, m, theme, config.particleIntensity, 0.9);
  }

  private drawParticles(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    m: AudioMetrics,
    theme: ThemePalette,
    intensity: number,
    speedMult: number
  ) {
    if (intensity <= 0.02) return;
    const count = Math.floor(this.particles.length * intensity);
    ctx.save();
    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      p.x += p.vx * (1 + m.mid * 3) * speedMult;
      p.y += p.vy * (1 + m.bass * 4) * speedMult;
      if (p.y < -1.1) {
        p.y = 1.1;
        p.x = Math.random() * 2 - 1;
      }
      if (p.x < -1.1) p.x = 1.1;
      if (p.x > 1.1) p.x = -1.1;

      const px = (p.x * 0.5 + 0.5) * w;
      const py = (p.y * 0.5 + 0.5) * h;
      ctx.fillStyle = i % 3 === 0 ? theme.accent : theme.text;
      ctx.globalAlpha = p.alpha * (0.35 + m.treble * 0.65);
      ctx.beginPath();
      ctx.arc(px, py, p.size * (0.8 + m.bass * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSubtleSpectrumStrip(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    m: AudioMetrics,
    theme: ThemePalette
  ) {
    const bars = 48;
    const barW = Math.max(3, (w * 0.6) / bars - 4);
    const totalW = bars * (barW + 4);
    const startX = (w - totalW) / 2;
    const baseY = h - 22;

    ctx.save();
    for (let i = 0; i < bars; i++) {
      const idx = Math.floor((i / bars) * m.spectrum.length * 0.55);
      const val = (m.spectrum[idx] || 0) / 255;
      const bh = 3 + val * 28;
      ctx.fillStyle = theme.secondary;
      ctx.globalAlpha = 0.28 + val * 0.45;
      ctx.beginPath();
      ctx.roundRect(startX + i * (barW + 4), baseY - bh, barW, bh, 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawTitleOverlay(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    _t: number,
    config: VisualConfig,
    theme: ThemePalette,
    m: AudioMetrics
  ) {
    if (!config.songTitle.trim() && !config.artistName.trim()) return;
    const padX = Math.round(w * 0.045);
    const padY = Math.round(h * 0.05);
    const thumbSize = Math.round(Math.min(w, h) * 0.068);

    ctx.save();
    let textX = padX;

    if (this.coverImage && config.visualPreset !== "vinyl") {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(padX, padY, thumbSize, thumbSize, 8);
      ctx.clip();
      ctx.drawImage(this.coverImage, padX, padY, thumbSize, thumbSize);
      ctx.restore();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(padX, padY, thumbSize, thumbSize, 8);
      ctx.stroke();
      textX = padX + thumbSize + 14;
    }

    const titleSize = Math.round(Math.min(w, h) * 0.028);
    const artistSize = Math.round(titleSize * 0.76);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 10;

    if (config.songTitle.trim()) {
      ctx.fillStyle = theme.text;
      ctx.globalAlpha = 0.92 + m.bass * 0.08;
      ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillText(config.songTitle.trim(), textX, padY + 2);
    }

    if (config.artistName.trim()) {
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.75;
      ctx.font = `500 ${artistSize}px "DM Sans", sans-serif`;
      ctx.fillText(config.artistName.trim(), textX, padY + titleSize + 6);
    }
    ctx.restore();
  }

  private syncLogoImage(url: string | null) {
    if (url === this.loadedLogoUrl) return;
    this.loadedLogoUrl = url;
    this.logoImage = null;
    if (!url) return;
    const img = new Image();
    img.onload = () => {
      if (this.loadedLogoUrl === url) this.logoImage = img;
    };
    img.src = url;
  }

  private fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
      cut = cut.slice(0, -1);
    }
    return `${cut.trimEnd()}…`;
  }

  private hookAlpha(t: number, ed: EditorialRenderState): number {
    if (!ed.hookText.trim()) return 0;
    const dur = Math.max(1.5, ed.brand.hookSeconds);
    const local = t - ed.timelineStart;
    if (local < 0 || local > dur) return 0;
    return Math.max(0, Math.min(1, local / 0.25, (dur - local) / 0.5));
  }

  private activeDalil(t: number, ed: EditorialRenderState): DalilCard | null {
    return (
      ed.dalils.find(
        (d) =>
          d.verified &&
          t >= d.startTime &&
          t <= d.endTime &&
          (d.arabic.trim() || d.translation.trim())
      ) || null
    );
  }

  /** Menggambar lapisan editorial di bawah lirik. Mengembalikan true bila lirik harus disembunyikan. */
  private drawEditorial(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    ed: EditorialRenderState,
    theme: ThemePalette
  ): boolean {
    const u = Math.min(w, h);
    const isPortrait = h > w;
    const hookA = this.hookAlpha(t, ed);
    const dalil = this.activeDalil(t, ed);
    const takeover = hookA > 0 || dalil !== null;

    this.drawBrandBlock(ctx, w, h, ed, theme);

    if (takeover) return true;

    const seg = ed.segments.find((s) => t >= s.start && t < s.end);
    const kind = seg ? seg.kind : "clip";
    const topY = h * (isPortrait ? 0.2 : 0.15);

    if (seg && kind !== "clip") {
      // Blok konteks selama narasi: memberi tahu penonton apa yang akan/baru saja didengar.
      const fade = Math.max(0, Math.min(1, (t - seg.start) / 0.4, (seg.end - t) / 0.4));
      const label = kind === "intro" ? "PENGANTAR" : "PENUTUP";
      const title = ed.kajianTitle.trim();
      const sub =
        kind === "outro" && ed.brand.tagline.trim()
          ? ed.brand.tagline.trim()
          : ed.speakerName.trim()
          ? `Kajian bersama ${ed.speakerName.trim()}`
          : "";

      ctx.save();
      ctx.globalAlpha = fade;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      let y = topY;

      const labelSize = Math.round(u * 0.02);
      ctx.font = `700 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
      const pillW = ctx.measureText(label).width + labelSize * 2.2;
      const pillH = labelSize * 2;
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.roundRect(w / 2 - pillW / 2, y - pillH / 2, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(label, w / 2, y + 1);
      y += pillH / 2 + u * 0.035;

      ctx.shadowColor = "rgba(0,0,0,0.7)";
      ctx.shadowBlur = 12;
      if (title) {
        const titleSize = Math.round(u * 0.036);
        ctx.font = `700 ${titleSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = theme.text;
        const rows = this.wrapLines(ctx, title, w * 0.8).slice(0, 2);
        rows.forEach((row, i) => {
          ctx.fillText(i === 1 ? this.fitText(ctx, row, w * 0.8) : row, w / 2, y);
          y += titleSize * 1.25;
        });
      }
      if (sub) {
        const subSize = Math.round(u * 0.024);
        ctx.font = `500 ${subSize}px "DM Sans", sans-serif`;
        ctx.fillStyle = theme.accent;
        ctx.fillText(this.fitText(ctx, sub, w * 0.8), w / 2, y + subSize * 0.2);
      }
      ctx.restore();
      return false;
    }

    // Poin kunci selama klip ceramah.
    const points = ed.keyPoints
      .filter((k) => k.text.trim())
      .sort((a, b) => a.time - b.time);
    let activePoint: KeyPoint | null = null;
    let activeNo = 0;
    for (let i = 0; i < points.length; i++) {
      const next = points[i + 1];
      const end = Math.min(points[i].time + 7, next ? next.time : Infinity);
      if (t >= points[i].time && t < end) {
        activePoint = points[i];
        activeNo = i + 1;
      }
    }
    if (activePoint) {
      const local = t - activePoint.time;
      const next = points[activeNo];
      const end = Math.min(activePoint.time + 7, next ? next.time : Infinity);
      const fade = Math.max(0, Math.min(1, local / 0.35, (end - t) / 0.35));
      const slide = (1 - Math.min(1, local / 0.35)) * u * 0.02;

      ctx.save();
      ctx.globalAlpha = fade;
      const textSize = Math.round(u * 0.03);
      const labelSize = Math.round(u * 0.018);
      ctx.font = `600 ${textSize}px "Plus Jakarta Sans", sans-serif`;
      const maxTextW = w * (isPortrait ? 0.78 : 0.62);
      const rows = this.wrapLines(ctx, activePoint.text.trim(), maxTextW).slice(0, 3);
      if (rows.length === 3) rows[2] = this.fitText(ctx, rows[2], maxTextW);
      const textW = Math.max(...rows.map((r) => ctx.measureText(r).width), u * 0.2);
      const padX = u * 0.035;
      const padY = u * 0.022;
      const lineH = textSize * 1.3;
      const boxW = textW + padX * 2 + 6;
      const boxH = labelSize * 1.6 + rows.length * lineH + padY * 2;
      const boxX = (w - boxW) / 2;
      const boxY = topY - u * 0.03 - slide;

      ctx.fillStyle = "rgba(8,10,16,0.78)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 14);
      ctx.fill();
      ctx.fillStyle = theme.primary;
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, 6, boxH, [14, 0, 0, 14]);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = `700 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = theme.accent;
      ctx.fillText(`POIN ${activeNo}`, boxX + padX + 6, boxY + padY);
      ctx.font = `600 ${textSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = theme.text;
      rows.forEach((row, i) => {
        ctx.fillText(row, boxX + padX + 6, boxY + padY + labelSize * 1.6 + i * lineH);
      });
      ctx.restore();
    }
    return false;
  }

  /** Hook pembuka atau kartu dalil: tampil di tengah, menggantikan lirik. */
  private drawEditorialForeground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    ed: EditorialRenderState,
    theme: ThemePalette
  ) {
    const u = Math.min(w, h);
    const hookA = this.hookAlpha(t, ed);

    if (hookA > 0 && ed.brand.hookStyle !== "clean") {
      this.drawHeadlineHook(ctx, w, h, t - ed.timelineStart, hookA, ed, theme);
      return;
    }

    if (hookA > 0) {
      const local = t - ed.timelineStart;
      const scale = 0.94 + 0.06 * Math.min(1, local / 0.35);
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${0.42 * hookA})`;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = hookA;
      ctx.translate(w / 2, h / 2);
      ctx.scale(scale, scale);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      const hookSize = Math.round(u * 0.064);
      ctx.font = `800 ${hookSize}px "Plus Jakarta Sans", sans-serif`;
      const rows = this.wrapLines(ctx, ed.hookText.trim(), w * 0.82).slice(0, 4);
      const lineH = hookSize * 1.18;
      const blockH = rows.length * lineH;

      const channel = ed.brand.channelName.trim();
      if (channel) {
        const chSize = Math.round(u * 0.022);
        ctx.font = `700 ${chSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.fillStyle = theme.accent;
        ctx.fillText(channel.toUpperCase(), 0, -blockH / 2 - chSize * 2.4);
        ctx.fillStyle = theme.primary;
        ctx.fillRect(-u * 0.04, -blockH / 2 - chSize * 1.1, u * 0.08, 3);
      }

      ctx.font = `800 ${hookSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.shadowColor = "rgba(0,0,0,0.8)";
      ctx.shadowBlur = 18;
      ctx.fillStyle = theme.text;
      rows.forEach((row, i) => {
        ctx.fillText(row, 0, -blockH / 2 + lineH / 2 + i * lineH);
      });
      ctx.restore();
      return;
    }

    const dalil = this.activeDalil(t, ed);
    if (!dalil) return;

    const fade = Math.max(
      0,
      Math.min(1, (t - dalil.startTime) / 0.4, (dalil.endTime - t) / 0.4)
    );
    const cardW = w * (h > w ? 0.78 : 0.84);
    const innerW = cardW - u * 0.1;
    const arabicSize = Math.round(u * 0.052);
    const transSize = Math.round(u * 0.028);
    const refSize = Math.round(u * 0.022);
    const arabicFont = `700 ${arabicSize}px "Amiri", "Noto Naskh Arabic", "Traditional Arabic", serif`;
    const transFont = `italic 500 ${transSize}px "DM Sans", sans-serif`;

    ctx.save();
    ctx.font = arabicFont;
    const arabicRows = dalil.arabic.trim() ? this.wrapLines(ctx, dalil.arabic.trim(), innerW) : [];
    ctx.font = transFont;
    const transRows = dalil.translation.trim()
      ? this.wrapLines(ctx, `“${dalil.translation.trim()}”`, innerW)
      : [];
    const arabicLineH = arabicSize * 1.75;
    const transLineH = transSize * 1.4;
    const gap = u * 0.025;
    const padY = u * 0.045;
    const hasRef = Boolean(dalil.reference.trim());
    const contentH =
      arabicRows.length * arabicLineH +
      (arabicRows.length && transRows.length ? gap : 0) +
      transRows.length * transLineH +
      (hasRef ? gap + refSize * 1.4 : 0);
    const cardH = contentH + padY * 2;
    const cardX = h > w ? w * 0.06 : (w - cardW) / 2;
    const cardY = h > w ? Math.max(h * 0.12, h * 0.42 - cardH / 2) : (h - cardH) / 2;

    ctx.fillStyle = `rgba(0,0,0,${0.55 * fade})`;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = fade;
    ctx.fillStyle = "rgba(10,13,20,0.9)";
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, 20);
    ctx.fill();
    ctx.strokeStyle = theme.primary;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let y = cardY + padY;

    if (arabicRows.length) {
      ctx.save();
      ctx.direction = "rtl";
      ctx.font = arabicFont;
      ctx.fillStyle = theme.text;
      arabicRows.forEach((row) => {
        ctx.fillText(row, w / 2, y + arabicLineH / 2);
        y += arabicLineH;
      });
      ctx.restore();
      if (transRows.length) y += gap;
    }
    if (transRows.length) {
      ctx.font = transFont;
      ctx.fillStyle = theme.text;
      ctx.globalAlpha = fade * 0.92;
      transRows.forEach((row) => {
        ctx.fillText(row, w / 2, y + transLineH / 2);
        y += transLineH;
      });
      ctx.globalAlpha = fade;
    }
    if (hasRef) {
      y += gap;
      ctx.font = `700 ${refSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = theme.accent;
      ctx.fillText(this.fitText(ctx, dalil.reference.trim(), innerW), w / 2, y + refSize * 0.7);
    }
    ctx.restore();
  }

  /** Identitas kanal + atribusi sumber, tampil sepanjang video. */
  private drawBrandBlock(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    ed: EditorialRenderState,
    theme: ThemePalette
  ) {
    const channel = ed.brand.channelName.trim();
    const source = ed.sourceLabel.trim() ? `Sumber: ${ed.sourceLabel.trim()}` : "";
    if (!channel && !source && !this.logoImage) return;

    const u = Math.min(w, h);
    const isPortrait = h > w;
    const padX = Math.round(w * 0.045);
    // Lanskap: pojok kanan atas. Potret: baris kedua di kiri, di bawah judul.
    const top = isPortrait ? Math.round(h * 0.05 + u * 0.1) : Math.round(h * 0.05);
    const logoSize = Math.round(u * 0.058);
    const nameSize = Math.round(u * 0.024);
    const srcSize = Math.round(u * 0.018);
    const maxTextW = w * (isPortrait ? 0.7 : 0.36);

    ctx.save();
    ctx.textBaseline = "top";
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 10;

    let textX: number;
    if (isPortrait) {
      ctx.textAlign = "left";
      textX = padX;
      if (this.logoImage) {
        this.drawLogo(ctx, padX, top, logoSize);
        textX = padX + logoSize + 12;
      }
    } else {
      ctx.textAlign = "right";
      textX = w - padX;
      if (this.logoImage) {
        this.drawLogo(ctx, w - padX - logoSize, top, logoSize);
        textX = w - padX - logoSize - 12;
      }
    }

    let y = top + 2;
    if (channel) {
      ctx.font = `700 ${nameSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.fillStyle = theme.text;
      ctx.globalAlpha = 0.92;
      ctx.fillText(this.fitText(ctx, channel, maxTextW), textX, y);
      y += nameSize + 6;
    }
    if (source) {
      ctx.font = `500 ${srcSize}px "DM Sans", sans-serif`;
      ctx.fillStyle = theme.accent;
      ctx.globalAlpha = 0.78;
      ctx.fillText(this.fitText(ctx, source, maxTextW), textX, y);
    }
    ctx.restore();
  }

  private drawLogo(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
    if (!this.logoImage) return;
    const img = this.logoImage;
    const scale = Math.max(size / img.width, size / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.roundRect(x, y, size, size, size * 0.22);
    ctx.clip();
    ctx.drawImage(img, x + (size - dw) / 2, y + (size - dh) / 2, dw, dh);
    ctx.restore();
  }

  private currentBroll(
    ed: EditorialRenderState,
    t: number
  ): { img: HTMLImageElement; index: number; local: number } | null {
    const urls = ed.brollImages;
    // Sinkronkan cache gambar dengan daftar terbaru.
    this.brollCache.forEach((_img, url) => {
      if (!urls.includes(url)) this.brollCache.delete(url);
    });
    urls.forEach((url) => {
      if (this.brollCache.has(url)) return;
      const img = new Image();
      img.src = url;
      this.brollCache.set(url, img);
    });
    if (urls.length === 0) return null;
    const interval = Math.max(2, ed.brollIntervalSec);
    const elapsed = Math.max(0, t - ed.timelineStart);
    const index = Math.floor(elapsed / interval);
    const img = this.brollCache.get(urls[index % urls.length]);
    if (!img || !img.complete || img.naturalWidth === 0) return null;
    return { img, index, local: elapsed - index * interval };
  }

  /** Area aman teks untuk video vertikal: jauh dari tombol kanan dan judul di bawah. */
  private safeRect(w: number, h: number) {
    if (h > w) {
      return { x: w * 0.045, y: h * 0.04, width: w * 0.795, height: h * 0.7 };
    }
    return { x: w * 0.08, y: h * 0.08, width: w * 0.84, height: h * 0.8 };
  }

  private drawSafeGuide(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const safe = this.safeRect(w, h);
    const labelSize = Math.round(w * 0.026);
    ctx.save();
    ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
    ctx.fillRect(0, safe.y + safe.height, w, h - (safe.y + safe.height));
    ctx.fillRect(safe.x + safe.width, h * 0.4, w - (safe.x + safe.width), safe.y + safe.height - h * 0.4);
    ctx.fillRect(0, 0, w, safe.y);
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2;
    ctx.strokeRect(safe.x, safe.y, safe.width, safe.height);
    ctx.setLineDash([]);
    ctx.font = `600 ${labelSize}px "DM Sans", sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Judul, kanal & deskripsi Shorts", w / 2, safe.y + safe.height + (h - safe.y - safe.height) / 2);
    ctx.save();
    ctx.translate(safe.x + safe.width + (w - safe.x - safe.width) / 2, h * 0.57);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Tombol", 0, 0);
    ctx.restore();
    ctx.restore();
  }

  /** Hook bertumpuk: tiap baris berganti gaya (kuning, kotak putih, warna tema). */
  private drawHeadlineHook(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    local: number,
    alpha: number,
    ed: EditorialRenderState,
    theme: ThemePalette
  ) {
    const u = Math.min(w, h);
    const isPortrait = h > w;
    const safe = this.safeRect(w, h);
    const maxW = isPortrait ? safe.width : w * 0.7;
    const cx = isPortrait ? safe.x + safe.width / 2 : w / 2;
    const size = Math.round(u * (isPortrait ? 0.105 : 0.098));
    const font = `700 ${size}px "Oswald", "Plus Jakarta Sans", sans-serif`;
    const lineH = size * 1.22;

    ctx.save();
    ctx.font = font;
    const rows = this.wrapLines(ctx, ed.hookText.trim().toUpperCase(), maxW * 0.96).slice(0, 4);
    const blockH = rows.length * lineH;
    const bottom = isPortrait ? safe.y + safe.height - u * 0.02 : h * 0.86;
    const top = bottom - blockH;

    // Scrim bawah agar teks tetap terbaca di atas B-roll apa pun.
    const scrim = ctx.createLinearGradient(0, top - u * 0.25, 0, h);
    scrim.addColorStop(0, "rgba(0,0,0,0)");
    scrim.addColorStop(0.45, `rgba(0,0,0,${0.62 * alpha})`);
    scrim.addColorStop(1, `rgba(0,0,0,${0.8 * alpha})`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, top - u * 0.25, w, h - (top - u * 0.25));

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    const label = ed.speakerName.trim() || ed.brand.channelName.trim();
    if (label) {
      const labelSize = Math.round(u * 0.032);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${labelSize}px "Plus Jakarta Sans", sans-serif`;
      const text = this.fitText(ctx, label, maxW * 0.8);
      const pillW = ctx.measureText(text).width + labelSize * 1.6;
      const pillH = labelSize * 1.9;
      const pillY = top - pillH - u * 0.03;
      ctx.fillStyle = "rgba(0,0,0,0.72)";
      ctx.beginPath();
      ctx.roundRect(cx - pillW / 2, pillY, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(text, cx, pillY + pillH / 2 + 1);
    }

    rows.forEach((row, i) => {
      const rowLocal = local - i * 0.08;
      const appear = Math.max(0, Math.min(1, rowLocal / 0.18));
      const y = top + lineH / 2 + i * lineH + (1 - appear) * u * 0.03;
      ctx.globalAlpha = alpha * appear;
      ctx.font = font;
      const variant = i % 3;
      if (variant === 1) {
        const boxW = ctx.measureText(row).width + size * 0.5;
        const boxH = size * 1.08;
        ctx.fillStyle = "#FFFFFF";
        ctx.beginPath();
        ctx.roundRect(cx - boxW / 2, y - boxH / 2, boxW, boxH, size * 0.16);
        ctx.fill();
        ctx.fillStyle = "#0B0D12";
        ctx.fillText(row, cx, y + size * 0.04);
      } else {
        ctx.strokeStyle = "#000000";
        ctx.lineWidth = size * 0.16;
        ctx.strokeText(row, cx, y + size * 0.04);
        ctx.fillStyle = variant === 0 ? "#FFD60A" : theme.secondary;
        ctx.fillText(row, cx, y + size * 0.04);
      }
    });
    ctx.restore();
  }

  /** Caption gaya Shorts: tebal, kontras tinggi, di area tengah-bawah yang aman. */
  private drawShortsCaption(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    t: number,
    line: LyricLine,
    baseFontSize: number,
    fontFamily: string,
    highlightWords: string
  ) {
    const isPortrait = h > w;
    const safe = this.safeRect(w, h);
    const maxW = isPortrait ? safe.width : w * 0.76;
    const cx = isPortrait ? safe.x + safe.width / 2 : w / 2;
    const size = Math.round(baseFontSize * (isPortrait ? 1.3 : 1.1));
    const lineH = size * 1.3;
    const gap = size * 0.28;
    const normalize = (word: string) => word.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
    const keywords = new Set(
      highlightWords
        .split(/[,\n]+/)
        .flatMap((k) => k.trim().split(/\s+/))
        .map(normalize)
        .filter(Boolean)
    );
    const words =
      line.words && line.words.length > 0
        ? line.words
        : line.text
            .split(/\s+/)
            .filter(Boolean)
            .map((word) => ({ word, startTime: line.startTime, endTime: line.endTime }));
    if (words.length === 0) return;

    ctx.save();
    ctx.font = `800 ${size}px ${fontFamily}`;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.lineJoin = "round";

    type Item = { text: string; width: number; active: boolean; keyword: boolean };
    const rows: Item[][] = [[]];
    let rowW = 0;
    words.forEach((wd) => {
      const text = wd.word.toUpperCase();
      const width = ctx.measureText(text).width;
      if (rows[rows.length - 1].length > 0 && rowW + gap + width > maxW) {
        rows.push([]);
        rowW = 0;
      }
      rowW += (rows[rows.length - 1].length > 0 ? gap : 0) + width;
      rows[rows.length - 1].push({
        text,
        width,
        active: t >= wd.startTime && t < wd.endTime,
        keyword: keywords.has(normalize(wd.word)),
      });
    });

    const visible = rows.slice(0, 4);
    const pop = 0.9 + 0.1 * Math.min(1, (t - line.startTime) / 0.12);
    // Baris terakhir menempel di batas bawah safe zone; baris lain tumbuh ke atas.
    const bottom = isPortrait ? safe.y + safe.height - size * 0.4 : h * 0.86;
    const blockCenterY = bottom - (visible.length * lineH) / 2;
    ctx.translate(cx, blockCenterY);
    ctx.scale(pop, pop);

    visible.forEach((row, r) => {
      const total = row.reduce((sum, it) => sum + it.width, 0) + gap * (row.length - 1);
      let x = -total / 2;
      const y = (r - (visible.length - 1) / 2) * lineH;
      row.forEach((it) => {
        if (it.keyword) {
          const padX = size * 0.16;
          ctx.fillStyle = "#FFFFFF";
          ctx.beginPath();
          ctx.roundRect(x - padX, y - size * 0.56, it.width + padX * 2, size * 1.12, size * 0.14);
          ctx.fill();
          ctx.fillStyle = "#0B0D12";
          ctx.fillText(it.text, x, y + size * 0.04);
        } else {
          ctx.strokeStyle = "#000000";
          ctx.lineWidth = size * 0.2;
          ctx.strokeText(it.text, x, y + size * 0.04);
          ctx.fillStyle = it.active ? "#FFD60A" : "#FFFFFF";
          ctx.fillText(it.text, x, y + size * 0.04);
        }
        x += it.width + gap;
      });
    });
    ctx.restore();
  }

  private wrapLines(
    ctx: CanvasRenderingContext2D,
    text: string,
    maxWidth: number
  ): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];
    const result: string[] = [];
    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        result.push(current);
        current = words[i];
      }
    }
    result.push(current);
    return result;
  }

  private drawLyrics(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    currentTime: number,
    lyrics: LyricLine[],
    config: VisualConfig,
    theme: ThemePalette,
    m: AudioMetrics,
    highlightWords = ""
  ) {
    if (lyrics.length === 0) return;

    const fontMeta = LYRIC_FONTS.find((f) => f.id === config.lyricFont) || LYRIC_FONTS[0];
    const isPortrait = h > w;
    const isVinylSplit = config.visualPreset === "vinyl" && !isPortrait && config.lyricStyle !== "subtitle";

    const areaLeft = isVinylSplit ? w * 0.45 : w * 0.08;
    const areaWidth = isVinylSplit ? w * 0.48 : w * 0.84;
    const centerX = areaLeft + areaWidth / 2;

    let activeIdx = lyrics.findIndex(
      (l) => currentTime >= l.startTime && currentTime <= l.endTime
    );
    let isGap = false;
    if (activeIdx === -1) {
      isGap = true;
      const upcomingIdx = lyrics.findIndex((l) => l.startTime > currentTime);
      activeIdx = upcomingIdx === -1 ? lyrics.length - 1 : Math.max(0, upcomingIdx - 1);
    }

    // Smooth float index for scroll mode
    const targetScroll = activeIdx;
    this.scrollIndexFloat += (targetScroll - this.scrollIndexFloat) * 0.14;

    const baseFontSize =
      Math.min(w, h) * (isPortrait ? 0.052 : 0.054) * config.lyricSizeScale;

    if (config.lyricStyle === "shorts") {
      if (!isGap) {
        this.drawShortsCaption(
          ctx,
          w,
          h,
          currentTime,
          lyrics[activeIdx],
          baseFontSize,
          fontMeta.fontFamily,
          highlightWords
        );
      }
      return;
    }

    if (config.lyricStyle === "subtitle") {
      const activeLine = !isGap ? lyrics[activeIdx] : null;
      if (!activeLine) return;

      const subSize = Math.round(baseFontSize * 0.78);
      ctx.save();
      ctx.font = `700 ${subSize}px ${fontMeta.fontFamily}`;
      const wrapped = this.wrapLines(ctx, activeLine.text, w * 0.8);
      const lineH = subSize * 1.32;
      const boxH = wrapped.length * lineH + 28;
      const scrimY = h - boxH - 44;

      const scrim = ctx.createLinearGradient(0, scrimY - 30, 0, h);
      scrim.addColorStop(0, "rgba(0,0,0,0)");
      scrim.addColorStop(0.35, "rgba(0,0,0,0.65)");
      scrim.addColorStop(1, "rgba(0,0,0,0.85)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, scrimY - 30, w, h - (scrimY - 30));

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 12;

      wrapped.forEach((lineText, idx) => {
        const y = scrimY + 14 + idx * lineH + lineH / 2;
        ctx.fillStyle = theme.text;
        ctx.fillText(lineText, w / 2, y);
      });
      ctx.restore();
      return;
    }

    if (config.lyricStyle === "kinetic") {
      const activeLine = !isGap ? lyrics[activeIdx] : null;
      if (!activeLine) return;

      const elapsed = Math.max(0, currentTime - activeLine.startTime);
      const popIn = Math.min(1, elapsed / 0.16);
      const easeOut = 1 - Math.pow(1 - popIn, 3);
      const scale = (0.9 + 0.1 * easeOut) * (1 + m.bass * 0.06);

      const kinSize = Math.round(baseFontSize * 1.12);
      ctx.save();
      ctx.translate(centerX, isPortrait && config.visualPreset === "vinyl" ? h * 0.65 : h * 0.52);
      ctx.scale(scale, scale);

      if (activeLine.section) {
        ctx.font = `600 ${Math.round(kinSize * 0.34)}px "DM Sans", sans-serif`;
        ctx.fillStyle = theme.secondary;
        ctx.globalAlpha = 0.85;
        ctx.textAlign = "center";
        ctx.fillText(activeLine.section.toUpperCase(), 0, -kinSize * 1.25);
      }

      ctx.font = `800 ${kinSize}px ${fontMeta.fontFamily}`;
      const wrapped = this.wrapLines(ctx, activeLine.text, areaWidth);
      const lineH = kinSize * 1.22;
      const startY = -((wrapped.length - 1) * lineH) / 2;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = theme.primary;
      ctx.shadowBlur = 18 + m.bass * 18;
      ctx.globalAlpha = Math.min(1, easeOut * 1.15);
      ctx.fillStyle = theme.text;

      wrapped.forEach((lineText, idx) => {
        ctx.fillText(lineText, 0, startY + idx * lineH);
      });
      ctx.restore();
      return;
    }

    if (config.lyricStyle === "scroll") {
      const scrollSize = Math.round(baseFontSize * 0.84);
      const centerY = isPortrait && config.visualPreset === "vinyl" ? h * 0.65 : h * 0.52;
      const rowSpacing = scrollSize * 2.55;

      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      for (let i = 0; i < lyrics.length; i++) {
        const dist = i - this.scrollIndexFloat;
        if (Math.abs(dist) > 2.6) continue;

        const isCurrent = !isGap && i === activeIdx;
        const y = centerY + dist * rowSpacing;
        const focusWeight = Math.max(0, 1 - Math.abs(dist) * 0.65);
        const scale = isCurrent ? 1.06 + m.bass * 0.03 : 0.88 + focusWeight * 0.08;

        ctx.save();
        ctx.translate(centerX, y);
        ctx.scale(scale, scale);
        ctx.font = `${isCurrent ? 700 : 600} ${scrollSize}px ${fontMeta.fontFamily}`;
        const wrapped = this.wrapLines(ctx, lyrics[i].text, areaWidth);
        const lineH = scrollSize * 1.2;
        const offsetStart = -((wrapped.length - 1) * lineH) / 2;

        if (isCurrent) {
          ctx.fillStyle = theme.text;
          ctx.globalAlpha = 1;
          ctx.shadowColor = theme.primary;
          ctx.shadowBlur = 16;
        } else {
          ctx.fillStyle = theme.mutedText;
          ctx.globalAlpha = Math.max(0.16, 0.72 - Math.abs(dist) * 0.25);
          ctx.shadowColor = "rgba(0,0,0,0.5)";
          ctx.shadowBlur = 6;
        }

        wrapped.forEach((lineText, idx) => {
          ctx.fillText(lineText, 0, offsetStart + idx * lineH);
        });
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    if (config.lyricStyle === "typewriter") {
      const activeLine = !isGap ? lyrics[activeIdx] : null;
      if (!activeLine) return;

      const typeSize = Math.round(baseFontSize * 0.9);
      const centerY = isPortrait && config.visualPreset === "vinyl" ? h * 0.65 : h * 0.52;
      const lineDur = Math.max(0.4, activeLine.endTime - activeLine.startTime);
      const progress = Math.min(1, Math.max(0, (currentTime - activeLine.startTime) / (lineDur * 0.85)));
      const charCount = Math.max(1, Math.floor(activeLine.text.length * progress));
      const typedText = activeLine.text.slice(0, charCount);
      const showCursor = Math.floor(currentTime * 3.5) % 2 === 0;

      ctx.save();
      ctx.font = `600 ${typeSize}px "JetBrains Mono", ${fontMeta.fontFamily}`;
      const wrapped = this.wrapLines(ctx, typedText + (showCursor ? "|" : " "), areaWidth);
      const lineH = typeSize * 1.35;
      const startY = centerY - ((wrapped.length - 1) * lineH) / 2;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 12;

      wrapped.forEach((lineText, idx) => {
        const y = startY + idx * lineH;
        const isLast = idx === wrapped.length - 1;
        if (isLast && showCursor && lineText.endsWith("|")) {
          const body = lineText.slice(0, -1);
          const bodyW = ctx.measureText(body).width;
          const totalW = ctx.measureText(lineText).width;
          const xStart = centerX - totalW / 2;
          ctx.textAlign = "left";
          ctx.fillStyle = theme.text;
          ctx.fillText(body, xStart, y);
          ctx.fillStyle = theme.primary;
          ctx.fillText("|", xStart + bodyW, y);
          ctx.textAlign = "center";
        } else {
          ctx.fillStyle = theme.text;
          ctx.fillText(lineText, centerX, y);
        }
      });

      if (activeIdx + 1 < lyrics.length) {
        ctx.font = `500 ${Math.round(typeSize * 0.52)}px "DM Sans", sans-serif`;
        ctx.fillStyle = theme.mutedText;
        ctx.globalAlpha = 0.45;
        ctx.fillText(lyrics[activeIdx + 1].text, centerX, centerY + lineH * 1.85);
      }
      ctx.restore();
      return;
    }

    if (config.lyricStyle === "glasscard") {
      const activeLine = !isGap ? lyrics[activeIdx] : lyrics[activeIdx];
      if (!activeLine) return;

      const cardFontSize = Math.round(baseFontSize * 0.86);
      const centerY = isPortrait && config.visualPreset === "vinyl" ? h * 0.65 : h * 0.52;
      ctx.save();
      ctx.font = `700 ${cardFontSize}px ${fontMeta.fontFamily}`;
      const wrapped = this.wrapLines(ctx, activeLine.text, areaWidth * 0.84);
      const nextLineText = activeIdx + 1 < lyrics.length ? lyrics[activeIdx + 1].text : "";
      const lineH = cardFontSize * 1.28;
      const boxW = Math.min(areaWidth * 0.94, areaWidth);
      const boxH = wrapped.length * lineH + (nextLineText ? cardFontSize * 1.45 : 0) + 54;
      const boxX = centerX - boxW / 2;
      const boxY = centerY - boxH / 2;

      // Frosted glass backdrop card
      ctx.fillStyle = "rgba(11, 13, 18, 0.58)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 20);
      ctx.fill();

      ctx.strokeStyle = isGap ? "rgba(255,255,255,0.12)" : theme.primary;
      ctx.globalAlpha = isGap ? 0.4 : 0.55;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.globalAlpha = isGap ? 0.55 : 1;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme.text;
      ctx.shadowColor = "rgba(0,0,0,0.4)";
      ctx.shadowBlur = 8;

      const textStartY = boxY + 28 + lineH / 2;
      wrapped.forEach((lineText, idx) => {
        ctx.fillText(lineText, centerX, textStartY + idx * lineH);
      });

      if (nextLineText) {
        ctx.font = `500 ${Math.round(cardFontSize * 0.56)}px "DM Sans", sans-serif`;
        ctx.fillStyle = theme.accent;
        ctx.globalAlpha = 0.62;
        const nextWrapped = this.wrapLines(ctx, nextLineText, boxW * 0.86);
        ctx.fillText(
          nextWrapped[0] || "",
          centerX,
          textStartY + wrapped.length * lineH + cardFontSize * 0.35
        );
      }
      ctx.restore();
      return;
    }

    if (config.lyricStyle === "staggered") {
      const activeLine = !isGap ? lyrics[activeIdx] : null;
      if (!activeLine) return;

      const stagSize = Math.round(baseFontSize * 0.92);
      const centerY = isPortrait && config.visualPreset === "vinyl" ? h * 0.64 : h * 0.5;
      const padMargin = areaWidth * 0.04;
      const leftX = areaLeft + padMargin;
      const rightX = areaLeft + areaWidth - padMargin;

      ctx.save();
      ctx.font = `800 ${stagSize}px ${fontMeta.fontFamily}`;
      const wrapped = this.wrapLines(ctx, activeLine.text, areaWidth * 0.82);
      const lineH = stagSize * 1.2;

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = theme.text;
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = 14;
      wrapped.forEach((lineText, idx) => {
        ctx.fillText(lineText, leftX, centerY - lineH * 0.6 + idx * lineH);
      });

      if (activeIdx + 1 < lyrics.length) {
        const nextSize = Math.round(stagSize * 0.66);
        ctx.font = `600 ${nextSize}px ${fontMeta.fontFamily}`;
        ctx.textAlign = "right";
        ctx.fillStyle = theme.secondary;
        ctx.globalAlpha = 0.72;
        const nextWrapped = this.wrapLines(ctx, lyrics[activeIdx + 1].text, areaWidth * 0.75);
        ctx.fillText(
          nextWrapped[0] || "",
          rightX,
          centerY + wrapped.length * lineH * 0.7 + nextSize * 0.6
        );
      }
      ctx.restore();
      return;
    }

    if (config.lyricStyle === "glow") {
      const activeLine = !isGap ? lyrics[activeIdx] : null;
      if (!activeLine) return;

      const glowSize = Math.round(baseFontSize * 1.04);
      const centerY = isPortrait && config.visualPreset === "vinyl" ? h * 0.65 : h * 0.52;
      const elapsed = Math.max(0, currentTime - activeLine.startTime);
      const fadeIn = Math.min(1, elapsed / 0.25);

      ctx.save();
      ctx.font = `800 ${glowSize}px ${fontMeta.fontFamily}`;
      const wrapped = this.wrapLines(ctx, activeLine.text, areaWidth);
      const lineH = glowSize * 1.24;
      const startY = centerY - ((wrapped.length - 1) * lineH) / 2;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // Soft echoed halo layer reacting to bass
      ctx.save();
      ctx.globalAlpha = (0.28 + m.bass * 0.35) * fadeIn;
      ctx.fillStyle = theme.primary;
      ctx.shadowColor = theme.primary;
      ctx.shadowBlur = 32 + m.bass * 26;
      const scale = 1.03 + m.bass * 0.05;
      ctx.translate(centerX, centerY);
      ctx.scale(scale, scale);
      ctx.translate(-centerX, -centerY);
      wrapped.forEach((lineText, idx) => {
        ctx.fillText(lineText, centerX, startY + idx * lineH);
      });
      ctx.restore();

      // Crisp foreground text
      ctx.globalAlpha = fadeIn;
      ctx.fillStyle = theme.text;
      ctx.shadowColor = theme.secondary;
      ctx.shadowBlur = 14;
      wrapped.forEach((lineText, idx) => {
        ctx.fillText(lineText, centerX, startY + idx * lineH);
      });
      ctx.restore();
      return;
    }

    // Default: "karaoke" — word-by-word highlighted sweep + previous & next lines
    const karSize = Math.round(baseFontSize * 0.94);
    const centerY = isPortrait && config.visualPreset === "vinyl" ? h * 0.65 : h * 0.52;

    ctx.save();
    ctx.textBaseline = "middle";

    // Previous line (subtle)
    if (activeIdx > 0) {
      const prevLine = lyrics[activeIdx - 1];
      ctx.font = `500 ${Math.round(karSize * 0.62)}px ${fontMeta.fontFamily}`;
      ctx.fillStyle = theme.mutedText;
      ctx.globalAlpha = 0.48;
      ctx.textAlign = "center";
      const prevWrapped = this.wrapLines(ctx, prevLine.text, areaWidth * 0.9);
      ctx.fillText(prevWrapped[prevWrapped.length - 1] || "", centerX, centerY - karSize * 2.25);
    }

    // Active karaoke line with word-level color sweep
    const activeLine = lyrics[activeIdx];
    if (activeLine) {
      ctx.font = `700 ${karSize}px ${fontMeta.fontFamily}`;
      const words =
        activeLine.words && activeLine.words.length > 0
          ? activeLine.words
          : activeLine.text.split(/\s+/).map((w) => ({
              word: w,
              startTime: activeLine.startTime,
              endTime: activeLine.endTime,
            }));

      // Group words into wrapped visual rows
      const spaceW = ctx.measureText(" ").width;
      const rows: Array<typeof words> = [];
      let currentRow: typeof words = [];
      let currentRowW = 0;

      for (const wObj of words) {
        const wWidth = ctx.measureText(wObj.word).width;
        if (currentRow.length > 0 && currentRowW + spaceW + wWidth > areaWidth) {
          rows.push(currentRow);
          currentRow = [wObj];
          currentRowW = wWidth;
        } else {
          currentRowW += (currentRow.length > 0 ? spaceW : 0) + wWidth;
          currentRow.push(wObj);
        }
      }
      if (currentRow.length > 0) rows.push(currentRow);

      const lineH = karSize * 1.28;
      const startY = centerY - ((rows.length - 1) * lineH) / 2;

      rows.forEach((row, rIdx) => {
        const rowText = row.map((w) => w.word).join(" ");
        const totalRowW = ctx.measureText(rowText).width;
        let cursorX = centerX - totalRowW / 2;
        const rowY = startY + rIdx * lineH;

        row.forEach((wObj) => {
          const wWidth = ctx.measureText(wObj.word).width;
          const progress = isGap
            ? 0
            : Math.max(
                0,
                Math.min(
                  1,
                  (currentTime - wObj.startTime) / Math.max(0.08, wObj.endTime - wObj.startTime)
                )
              );

          // Dim un-sung word base
          ctx.textAlign = "left";
          ctx.globalAlpha = isGap ? 0.55 : 0.42;
          ctx.fillStyle = theme.text;
          ctx.shadowColor = "rgba(0,0,0,0.65)";
          ctx.shadowBlur = 10;
          ctx.fillText(wObj.word, cursorX, rowY);

          // Swept highlighted portion
          if (progress > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(cursorX - 2, rowY - karSize * 0.75, wWidth * progress + 4, karSize * 1.5);
            ctx.clip();
            ctx.globalAlpha = 1;
            ctx.fillStyle = theme.accent;
            ctx.shadowColor = theme.primary;
            ctx.shadowBlur = 16;
            ctx.fillText(wObj.word, cursorX, rowY);
            ctx.restore();
          }

          cursorX += wWidth + spaceW;
        });
      });
    }

    // Upcoming next line
    if (activeIdx + 1 < lyrics.length) {
      const nextLine = lyrics[activeIdx + 1];
      ctx.font = `500 ${Math.round(karSize * 0.62)}px ${fontMeta.fontFamily}`;
      ctx.fillStyle = theme.mutedText;
      ctx.globalAlpha = 0.62;
      ctx.textAlign = "center";
      const nextWrapped = this.wrapLines(ctx, nextLine.text, areaWidth * 0.9);
      ctx.fillText(nextWrapped[0] || "", centerX, centerY + karSize * 2.25);
    }

    ctx.restore();
  }
}

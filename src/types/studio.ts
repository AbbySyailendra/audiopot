export interface LyricWord {
  word: string;
  startTime: number;
  endTime: number;
}

export interface LyricLine {
  id: string;
  startTime: number;
  endTime: number;
  text: string;
  section?: string;
  words?: LyricWord[];
}

export type VisualPresetId =
  | "aurora"
  | "spectrum"
  | "starlight"
  | "vinyl"
  | "prism";

export type LyricStyleId =
  | "karaoke"
  | "scroll"
  | "kinetic"
  | "subtitle"
  | "typewriter"
  | "glasscard"
  | "staggered"
  | "glow";

export type AspectRatioId = "16:9" | "9:16" | "1:1";

export type ColorThemeId =
  | "cobalt"
  | "amber"
  | "emerald"
  | "crimson"
  | "monochrome";

export type LyricFontId = "display" | "editorial" | "condensed";

export interface VisualConfig {
  visualPreset: VisualPresetId;
  lyricStyle: LyricStyleId;
  aspectRatio: AspectRatioId;
  colorTheme: ColorThemeId;
  lyricFont: LyricFontId;
  songTitle: string;
  artistName: string;
  coverArtUrl: string | null;
  showTitleCard: boolean;
  showSpectrum: boolean;
  particleIntensity: number; // 0 to 1
  lyricSizeScale: number; // 0.75 to 1.35
}

export interface TranscriptionResult {
  detectedLanguage: string;
  mood: string;
  estimatedBpm: number;
  lines: LyricLine[];
}

export type UserRole = "admin" | "user";
export type UserStatus = "active" | "suspended" | "pending";
export type InvoiceStatus = "paid" | "pending" | "failed" | "refunded";

export interface AdminPlan {
  id: number;
  code: string;
  name: string;
  priceMonthly: number;
  transcriptionQuotaMins: number;
  maxExportResolution: string;
  features: string[];
}

export interface AdminUser {
  id: number;
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  planId: number;
  planName: string;
  quotaMins: number;
  minutesUsed: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminInvoice {
  id: number;
  invoiceNumber: string;
  userId: number;
  userName: string;
  userEmail: string;
  planId: number;
  planName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  status: InvoiceStatus;
  paidAt: string | null;
  dueDate: string;
  notes: string | null;
  createdAt: string;
}

export interface AdminDashboardData {
  plans: AdminPlan[];
  users: AdminUser[];
  invoices: AdminInvoice[];
}


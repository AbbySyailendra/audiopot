import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";
import type {
  AdminDashboardData,
  AdminInvoice,
  AdminPlan,
  AdminUser,
  InvoiceStatus,
  UserRole,
  UserStatus,
} from "../src/types/studio.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_STORE_PATH = path.resolve(__dirname, "..", ".data", "admin-store.json");

interface LocalStoreState {
  nextUserId: number;
  nextInvoiceId: number;
  plans: AdminPlan[];
  users: Array<{
    id: number;
    fullName: string;
    email: string;
    role: UserRole;
    status: UserStatus;
    planId: number;
    minutesUsed: number;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  invoices: Array<{
    id: number;
    invoiceNumber: string;
    userId: number;
    planId: number;
    amount: number;
    currency: string;
    paymentMethod: string;
    status: InvoiceStatus;
    paidAt: string | null;
    dueDate: string;
    notes: string | null;
    createdAt: string;
  }>;
}

const INITIAL_LOCAL_STATE: LocalStoreState = {
  nextUserId: 9,
  nextInvoiceId: 9,
  plans: [
    {
      id: 1,
      code: "free",
      name: "Starter Gratis",
      priceMonthly: 0,
      transcriptionQuotaMins: 15,
      maxExportResolution: "720p",
      features: ["Upload MP3/M4A/WAV", "5 Animasi Visual Dasar", "Ekspor 720p WebM", "Kuota 15 menit/bulan"],
    },
    {
      id: 2,
      code: "creator",
      name: "Creator Pro",
      priceMonthly: 79000,
      transcriptionQuotaMins: 180,
      maxExportResolution: "1080p",
      features: ["Transkrip AI Prioritas", "8 Gaya Lirik Berjalan", "Potong & Ekspor 1080p", "Kuota 180 menit/bulan"],
    },
    {
      id: 3,
      code: "studio",
      name: "Studio Label",
      priceMonthly: 249000,
      transcriptionQuotaMins: 900,
      maxExportResolution: "1080p",
      features: ["Kuota 900 menit/bulan", "Kustom Sampul & Branding", "Manajemen Tim & Aset", "Dukungan Prioritas"],
    },
  ],
  users: [
    {
      id: 1,
      fullName: "Raka Pratama",
      email: "admin@audiopot.id",
      role: "admin",
      status: "active",
      planId: 3,
      minutesUsed: 142.5,
      lastLoginAt: "2026-12-20 19:45:00",
      createdAt: "2026-10-01 09:00:00",
    },
    {
      id: 2,
      fullName: "Nadia Kusuma",
      email: "nadia.kusuma@indiebeat.id",
      role: "user",
      status: "active",
      planId: 2,
      minutesUsed: 94.2,
      lastLoginAt: "2026-12-20 18:10:00",
      createdAt: "2026-10-14 11:20:00",
    },
    {
      id: 3,
      fullName: "Dimas Wijaya",
      email: "dimas@suaralangit.co.id",
      role: "user",
      status: "active",
      planId: 3,
      minutesUsed: 412.8,
      lastLoginAt: "2026-12-19 21:30:00",
      createdAt: "2026-10-22 14:15:00",
    },
    {
      id: 4,
      fullName: "Sinta Maharani",
      email: "sinta.m@melodika.id",
      role: "user",
      status: "active",
      planId: 2,
      minutesUsed: 38.0,
      lastLoginAt: "2026-12-20 11:20:00",
      createdAt: "2026-11-03 10:05:00",
    },
    {
      id: 5,
      fullName: "Bima Santoso",
      email: "bima.santoso@gmail.com",
      role: "user",
      status: "pending",
      planId: 2,
      minutesUsed: 0,
      lastLoginAt: null,
      createdAt: "2026-12-19 16:40:00",
    },
    {
      id: 6,
      fullName: "Clara Setiawan",
      email: "clara@rekamansore.id",
      role: "user",
      status: "active",
      planId: 1,
      minutesUsed: 11.4,
      lastLoginAt: "2026-12-18 15:05:00",
      createdAt: "2026-11-12 08:50:00",
    },
    {
      id: 7,
      fullName: "Fajar Nugroho",
      email: "fajar.n@beatmaker.id",
      role: "user",
      status: "suspended",
      planId: 2,
      minutesUsed: 179.9,
      lastLoginAt: "2026-12-10 09:12:00",
      createdAt: "2026-11-10 13:00:00",
    },
    {
      id: 8,
      fullName: "Tania Putri",
      email: "tania.putri@vokalstudio.id",
      role: "user",
      status: "active",
      planId: 1,
      minutesUsed: 6.25,
      lastLoginAt: "2026-12-20 14:40:00",
      createdAt: "2026-12-02 17:10:00",
    },
  ],
  invoices: [
    {
      id: 1,
      invoiceNumber: "INV-202612-001",
      userId: 3,
      planId: 3,
      amount: 249000,
      currency: "IDR",
      paymentMethod: "Virtual Account BCA",
      status: "paid",
      paidAt: "2026-12-05 10:15:00",
      dueDate: "2026-12-05",
      notes: "Perpanjangan Studio Label Desember",
      createdAt: "2026-12-05 09:00:00",
    },
    {
      id: 2,
      invoiceNumber: "INV-202612-002",
      userId: 2,
      planId: 2,
      amount: 79000,
      currency: "IDR",
      paymentMethod: "QRIS",
      status: "paid",
      paidAt: "2026-12-01 08:42:00",
      dueDate: "2026-12-01",
      notes: "Langganan Creator Pro bulanan",
      createdAt: "2026-12-01 08:30:00",
    },
    {
      id: 3,
      invoiceNumber: "INV-202612-003",
      userId: 4,
      planId: 2,
      amount: 79000,
      currency: "IDR",
      paymentMethod: "Kartu Kredit",
      status: "paid",
      paidAt: "2026-12-10 14:20:00",
      dueDate: "2026-12-10",
      notes: "Upgrade ke Creator Pro",
      createdAt: "2026-12-10 14:15:00",
    },
    {
      id: 4,
      invoiceNumber: "INV-202612-004",
      userId: 5,
      planId: 2,
      amount: 79000,
      currency: "IDR",
      paymentMethod: "Virtual Account Mandiri",
      status: "pending",
      paidAt: null,
      dueDate: "2026-12-24",
      notes: "Menunggu pembayaran aktivasi Creator Pro",
      createdAt: "2026-12-19 16:42:00",
    },
    {
      id: 5,
      invoiceNumber: "INV-202612-005",
      userId: 7,
      planId: 2,
      amount: 79000,
      currency: "IDR",
      paymentMethod: "QRIS",
      status: "failed",
      paidAt: null,
      dueDate: "2026-12-10",
      notes: "Pembayaran kedaluwarsa - akun ditangguhkan",
      createdAt: "2026-12-10 08:00:00",
    },
    {
      id: 6,
      invoiceNumber: "INV-202611-019",
      userId: 3,
      planId: 3,
      amount: 249000,
      currency: "IDR",
      paymentMethod: "Virtual Account BCA",
      status: "paid",
      paidAt: "2026-11-05 09:30:00",
      dueDate: "2026-11-05",
      notes: "Tagihan Studio Label November",
      createdAt: "2026-11-05 09:00:00",
    },
    {
      id: 7,
      invoiceNumber: "INV-202611-014",
      userId: 2,
      planId: 2,
      amount: 79000,
      currency: "IDR",
      paymentMethod: "QRIS",
      status: "paid",
      paidAt: "2026-11-01 11:04:00",
      dueDate: "2026-11-01",
      notes: "Tagihan Creator Pro November",
      createdAt: "2026-11-01 10:50:00",
    },
    {
      id: 8,
      invoiceNumber: "INV-202612-006",
      userId: 6,
      planId: 2,
      amount: 79000,
      currency: "IDR",
      paymentMethod: "Transfer Bank",
      status: "refunded",
      paidAt: "2026-12-12 16:00:00",
      dueDate: "2026-12-12",
      notes: "Permintaan pengembalian dana downgrade ke Starter",
      createdAt: "2026-12-12 15:10:00",
    },
  ],
};

let mysqlPool: mysql.Pool | null = null;

function getMysqlPool(): mysql.Pool | null {
  if (!process.env.MYSQL_HOST || !process.env.MYSQL_DATABASE) {
    return null;
  }
  if (!mysqlPool) {
    mysqlPool = mysql.createPool({
      host: process.env.MYSQL_HOST,
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || "root",
      password: process.env.MYSQL_PASSWORD || "",
      database: process.env.MYSQL_DATABASE,
      waitForConnections: true,
      connectionLimit: 10,
    });
  }
  return mysqlPool;
}

function readLocalStore(): LocalStoreState {
  if (!fs.existsSync(LOCAL_STORE_PATH)) {
    fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
    fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(INITIAL_LOCAL_STATE, null, 2), "utf8");
    return structuredClone(INITIAL_LOCAL_STATE);
  }
  const raw = fs.readFileSync(LOCAL_STORE_PATH, "utf8");
  return JSON.parse(raw) as LocalStoreState;
}

function writeLocalStore(state: LocalStoreState): void {
  fs.mkdirSync(path.dirname(LOCAL_STORE_PATH), { recursive: true });
  fs.writeFileSync(LOCAL_STORE_PATH, JSON.stringify(state, null, 2), "utf8");
}

function nowTimestamp(): string {
  return new Date().toISOString().slice(0, 19).replace("T", " ");
}

export async function getAdminDashboardData(): Promise<AdminDashboardData> {
  const pool = getMysqlPool();
  if (pool) {
    try {
      const [planRows] = await pool.query<mysql.RowDataPacket[]>(
        "SELECT id, code, name, price_monthly, transcription_quota_mins, max_export_resolution, features_json FROM plans ORDER BY id ASC"
      );
      const [userRows] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT u.id, u.full_name, u.email, u.role, u.status, u.plan_id, u.minutes_used, u.last_login_at, u.created_at,
                p.name AS plan_name, p.transcription_quota_mins AS quota_mins
         FROM users u
         JOIN plans p ON p.id = u.plan_id
         ORDER BY u.id DESC`
      );
      const [invoiceRows] = await pool.query<mysql.RowDataPacket[]>(
        `SELECT i.id, i.invoice_number, i.user_id, i.plan_id, i.amount, i.currency, i.payment_method, i.status, i.paid_at, i.due_date, i.notes, i.created_at,
                u.full_name AS user_name, u.email AS user_email, p.name AS plan_name
         FROM invoices i
         JOIN users u ON u.id = i.user_id
         JOIN plans p ON p.id = i.plan_id
         ORDER BY i.id DESC`
      );

      const plans: AdminPlan[] = planRows.map((r) => ({
        id: Number(r.id),
        code: String(r.code),
        name: String(r.name),
        priceMonthly: Number(r.price_monthly),
        transcriptionQuotaMins: Number(r.transcription_quota_mins),
        maxExportResolution: String(r.max_export_resolution),
        features: Array.isArray(r.features_json)
          ? r.features_json.map(String)
          : JSON.parse(String(r.features_json || "[]")),
      }));

      const users: AdminUser[] = userRows.map((r) => ({
        id: Number(r.id),
        fullName: String(r.full_name),
        email: String(r.email),
        role: r.role as UserRole,
        status: r.status as UserStatus,
        planId: Number(r.plan_id),
        planName: String(r.plan_name),
        quotaMins: Number(r.quota_mins),
        minutesUsed: Number(r.minutes_used),
        lastLoginAt: r.last_login_at ? String(r.last_login_at) : null,
        createdAt: String(r.created_at),
      }));

      const invoices: AdminInvoice[] = invoiceRows.map((r) => ({
        id: Number(r.id),
        invoiceNumber: String(r.invoice_number),
        userId: Number(r.user_id),
        userName: String(r.user_name),
        userEmail: String(r.user_email),
        planId: Number(r.plan_id),
        planName: String(r.plan_name),
        amount: Number(r.amount),
        currency: String(r.currency),
        paymentMethod: String(r.payment_method),
        status: r.status as InvoiceStatus,
        paidAt: r.paid_at ? String(r.paid_at) : null,
        dueDate: String(r.due_date).slice(0, 10),
        notes: r.notes ? String(r.notes) : null,
        createdAt: String(r.created_at),
      }));

      return { plans, users, invoices };
    } catch (err) {
      console.warn("[AdminStore] MySQL tidak terhubung, menggunakan penyimpanan lokal:", err);
    }
  }

  const state = readLocalStore();
  const planMap = new Map(state.plans.map((p) => [p.id, p]));
  const userMap = new Map(state.users.map((u) => [u.id, u]));

  const users: AdminUser[] = [...state.users]
    .sort((a, b) => b.id - a.id)
    .map((u) => {
      const plan = planMap.get(u.planId) || state.plans[0];
      return {
        ...u,
        planName: plan.name,
        quotaMins: plan.transcriptionQuotaMins,
      };
    });

  const invoices: AdminInvoice[] = [...state.invoices]
    .sort((a, b) => b.id - a.id)
    .map((inv) => {
      const usr = userMap.get(inv.userId);
      const plan = planMap.get(inv.planId) || state.plans[0];
      return {
        ...inv,
        userName: usr?.fullName || "Pengguna Terhapus",
        userEmail: usr?.email || "-",
        planName: plan.name,
      };
    });

  return { plans: state.plans, users, invoices };
}

export async function createAdminUser(input: {
  fullName: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  planId: number;
}): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    try {
      await pool.query(
        "INSERT INTO users (full_name, email, password_hash, role, status, plan_id, minutes_used) VALUES (?, ?, ?, ?, ?, ?, 0)",
        [
          input.fullName.trim(),
          input.email.trim().toLowerCase(),
          "$2b$10$generatedLocalUserHashPlaceholder",
          input.role,
          input.status,
          input.planId,
        ]
      );
      return;
    } catch (err) {
      if ((err as { code?: string }).code === "ER_DUP_ENTRY") {
        throw new Error("Email tersebut sudah terdaftar.");
      }
      throw err;
    }
  }

  const state = readLocalStore();
  const normalizedEmail = input.email.trim().toLowerCase();
  if (state.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
    throw new Error("Email tersebut sudah terdaftar.");
  }
  state.users.push({
    id: state.nextUserId++,
    fullName: input.fullName.trim(),
    email: normalizedEmail,
    role: input.role,
    status: input.status,
    planId: input.planId,
    minutesUsed: 0,
    lastLoginAt: null,
    createdAt: nowTimestamp(),
  });
  writeLocalStore(state);
}

export async function updateAdminUser(
  id: number,
  patch: Partial<{
    fullName: string;
    email: string;
    role: UserRole;
    status: UserStatus;
    planId: number;
    minutesUsed: number;
  }>
): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    const fields: string[] = [];
    const values: unknown[] = [];
    if (patch.fullName !== undefined) {
      fields.push("full_name = ?");
      values.push(patch.fullName.trim());
    }
    if (patch.email !== undefined) {
      fields.push("email = ?");
      values.push(patch.email.trim().toLowerCase());
    }
    if (patch.role !== undefined) {
      fields.push("role = ?");
      values.push(patch.role);
    }
    if (patch.status !== undefined) {
      fields.push("status = ?");
      values.push(patch.status);
    }
    if (patch.planId !== undefined) {
      fields.push("plan_id = ?");
      values.push(patch.planId);
    }
    if (patch.minutesUsed !== undefined) {
      fields.push("minutes_used = ?");
      values.push(patch.minutesUsed);
    }
    if (fields.length > 0) {
      values.push(id);
      await pool.query(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`, values);
    }
    return;
  }

  const state = readLocalStore();
  const target = state.users.find((u) => u.id === id);
  if (!target) throw new Error("Pengguna tidak ditemukan.");
  if (patch.fullName !== undefined) target.fullName = patch.fullName.trim();
  if (patch.email !== undefined) target.email = patch.email.trim().toLowerCase();
  if (patch.role !== undefined) target.role = patch.role;
  if (patch.status !== undefined) target.status = patch.status;
  if (patch.planId !== undefined) target.planId = patch.planId;
  if (patch.minutesUsed !== undefined) target.minutesUsed = patch.minutesUsed;
  writeLocalStore(state);
}

export async function deleteAdminUser(id: number): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await pool.query("DELETE FROM users WHERE id = ?", [id]);
    return;
  }
  const state = readLocalStore();
  state.users = state.users.filter((u) => u.id !== id);
  state.invoices = state.invoices.filter((inv) => inv.userId !== id);
  writeLocalStore(state);
}

export async function createAdminInvoice(input: {
  userId: number;
  planId: number;
  amount: number;
  paymentMethod: string;
  status: InvoiceStatus;
  dueDate: string;
  notes?: string;
}): Promise<void> {
  const ym = new Date().toISOString().slice(0, 7).replace("-", "");
  const suffix = String(Math.floor(100 + Math.random() * 900));
  const invoiceNumber = `INV-${ym}-${suffix}`;
  const paidAt = input.status === "paid" ? nowTimestamp() : null;

  const pool = getMysqlPool();
  if (pool) {
    await pool.query(
      "INSERT INTO invoices (invoice_number, user_id, plan_id, amount, currency, payment_method, status, paid_at, due_date, notes) VALUES (?, ?, ?, ?, 'IDR', ?, ?, ?, ?, ?)",
      [
        invoiceNumber,
        input.userId,
        input.planId,
        input.amount,
        input.paymentMethod,
        input.status,
        paidAt,
        input.dueDate,
        input.notes || null,
      ]
    );
    return;
  }

  const state = readLocalStore();
  state.invoices.push({
    id: state.nextInvoiceId++,
    invoiceNumber,
    userId: input.userId,
    planId: input.planId,
    amount: input.amount,
    currency: "IDR",
    paymentMethod: input.paymentMethod,
    status: input.status,
    paidAt,
    dueDate: input.dueDate,
    notes: input.notes || null,
    createdAt: nowTimestamp(),
  });
  writeLocalStore(state);
}

export async function updateAdminInvoiceStatus(id: number, status: InvoiceStatus): Promise<void> {
  const paidAt = status === "paid" ? nowTimestamp() : null;
  const pool = getMysqlPool();
  if (pool) {
    await pool.query("UPDATE invoices SET status = ?, paid_at = ? WHERE id = ?", [
      status,
      paidAt,
      id,
    ]);
    return;
  }

  const state = readLocalStore();
  const inv = state.invoices.find((i) => i.id === id);
  if (!inv) throw new Error("Invoice tidak ditemukan.");
  inv.status = status;
  inv.paidAt = status === "paid" ? nowTimestamp() : status === "refunded" ? inv.paidAt : null;
  writeLocalStore(state);
}

export async function deleteAdminInvoice(id: number): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    await pool.query("DELETE FROM invoices WHERE id = ?", [id]);
    return;
  }
  const state = readLocalStore();
  state.invoices = state.invoices.filter((i) => i.id !== id);
  writeLocalStore(state);
}

export async function updateAdminPlan(
  id: number,
  patch: Partial<{
    name: string;
    priceMonthly: number;
    transcriptionQuotaMins: number;
    maxExportResolution: string;
  }>
): Promise<void> {
  const pool = getMysqlPool();
  if (pool) {
    const fields: string[] = [];
    const values: unknown[] = [];
    if (patch.name !== undefined) {
      fields.push("name = ?");
      values.push(patch.name.trim());
    }
    if (patch.priceMonthly !== undefined) {
      fields.push("price_monthly = ?");
      values.push(patch.priceMonthly);
    }
    if (patch.transcriptionQuotaMins !== undefined) {
      fields.push("transcription_quota_mins = ?");
      values.push(patch.transcriptionQuotaMins);
    }
    if (patch.maxExportResolution !== undefined) {
      fields.push("max_export_resolution = ?");
      values.push(patch.maxExportResolution);
    }
    if (fields.length > 0) {
      values.push(id);
      await pool.query(`UPDATE plans SET ${fields.join(", ")} WHERE id = ?`, values);
    }
    return;
  }

  const state = readLocalStore();
  const plan = state.plans.find((p) => p.id === id);
  if (!plan) throw new Error("Paket tidak ditemukan.");
  if (patch.name !== undefined) plan.name = patch.name.trim();
  if (patch.priceMonthly !== undefined) plan.priceMonthly = patch.priceMonthly;
  if (patch.transcriptionQuotaMins !== undefined) {
    plan.transcriptionQuotaMins = patch.transcriptionQuotaMins;
  }
  if (patch.maxExportResolution !== undefined) {
    plan.maxExportResolution = patch.maxExportResolution;
  }
  writeLocalStore(state);
}

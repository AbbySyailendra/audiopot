import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Receipt,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
  XCircle,
  RotateCcw,
} from "lucide-react";
import type {
  AdminDashboardData,
  AdminInvoice,
  AdminPlan,
  AdminUser,
  InvoiceStatus,
  UserRole,
  UserStatus,
} from "../types/studio";

interface AdminPageProps {
  onBackToStudio: () => void;
  onOpenDocs: () => void;
}

type AdminSubTab = "users" | "billing" | "plans" | "mysql";

function formatIDR(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export const AdminPage: React.FC<AdminPageProps> = ({ onBackToStudio, onOpenDocs }) => {
  const [subTab, setSubTab] = useState<AdminSubTab>("users");
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);

  // Filters
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState<"all" | UserStatus>("all");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<"all" | InvoiceStatus>("all");

  // User modal state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [userForm, setUserForm] = useState<{
    fullName: string;
    email: string;
    role: UserRole;
    status: UserStatus;
    planId: number;
    minutesUsed: number;
  }>({
    fullName: "",
    email: "",
    role: "user",
    status: "active",
    planId: 1,
    minutesUsed: 0,
  });

  // Invoice modal state
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceForm, setInvoiceForm] = useState<{
    userId: number;
    planId: number;
    amount: number;
    paymentMethod: string;
    status: InvoiceStatus;
    dueDate: string;
    notes: string;
  }>({
    userId: 1,
    planId: 2,
    amount: 79000,
    paymentMethod: "QRIS",
    status: "pending",
    dueDate: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10),
    notes: "",
  });

  // Plan edit modal state
  const [editingPlan, setEditingPlan] = useState<AdminPlan | null>(null);
  const [planForm, setPlanForm] = useState<{
    name: string;
    priceMonthly: number;
    transcriptionQuotaMins: number;
    maxExportResolution: string;
  }>({
    name: "",
    priceMonthly: 0,
    transcriptionQuotaMins: 15,
    maxExportResolution: "720p",
  });

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/dashboard");
      const json = (await res.json()) as AdminDashboardData & { error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal memuat data admin.");
      setData(json);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memuat data admin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const mutateApi = async (url: string, method: string, body?: unknown) => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      const json = (await res.json()) as AdminDashboardData & { error?: string };
      if (!res.ok) throw new Error(json.error || "Operasi gagal diproses.");
      setData(json);
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Terjadi kesalahan.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const kpis = useMemo(() => {
    const users = data?.users || [];
    const invoices = data?.invoices || [];
    const activeUsers = users.filter((u) => u.status === "active").length;
    const paidSubs = users.filter((u) => u.planId > 1 && u.status === "active").length;
    const paidRevenue = invoices
      .filter((i) => i.status === "paid")
      .reduce((acc, i) => acc + i.amount, 0);
    const pendingAmount = invoices
      .filter((i) => i.status === "pending")
      .reduce((acc, i) => acc + i.amount, 0);
    const pendingCount = invoices.filter((i) => i.status === "pending").length;

    return {
      totalUsers: users.length,
      activeUsers,
      paidSubs,
      paidRevenue,
      pendingAmount,
      pendingCount,
    };
  }, [data]);

  const filteredUsers = useMemo(() => {
    const users = data?.users || [];
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userStatusFilter !== "all" && u.status !== userStatusFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.planName.toLowerCase().includes(q)
      );
    });
  }, [data?.users, userSearch, userStatusFilter]);

  const filteredInvoices = useMemo(() => {
    const invoices = data?.invoices || [];
    return invoices.filter((i) =>
      invoiceStatusFilter === "all" ? true : i.status === invoiceStatusFilter
    );
  }, [data?.invoices, invoiceStatusFilter]);

  const openCreateUser = () => {
    setEditingUser(null);
    setUserForm({
      fullName: "",
      email: "",
      role: "user",
      status: "active",
      planId: data?.plans[0]?.id || 1,
      minutesUsed: 0,
    });
    setUserModalOpen(true);
  };

  const openEditUser = (user: AdminUser) => {
    setEditingUser(user);
    setUserForm({
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      status: user.status,
      planId: user.planId,
      minutesUsed: user.minutesUsed,
    });
    setUserModalOpen(true);
  };

  const handleSubmitUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = editingUser
      ? await mutateApi(`/api/admin/users/${editingUser.id}`, "PATCH", userForm)
      : await mutateApi("/api/admin/users", "POST", userForm);
    if (ok) setUserModalOpen(false);
  };

  const openCreateInvoiceForUser = (user?: AdminUser) => {
    const defaultUser = user || data?.users[0];
    const defaultPlan =
      data?.plans.find((p) => p.id === (user?.planId && user.planId > 1 ? user.planId : 2)) ||
      data?.plans[1] ||
      data?.plans[0];

    setInvoiceForm({
      userId: defaultUser?.id || 1,
      planId: defaultPlan?.id || 2,
      amount: defaultPlan?.priceMonthly || 79000,
      paymentMethod: "QRIS",
      status: "pending",
      dueDate: new Date(Date.now() + 5 * 86400_000).toISOString().slice(0, 10),
      notes: "",
    });
    setInvoiceModalOpen(true);
  };

  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await mutateApi("/api/admin/invoices", "POST", invoiceForm);
    if (ok) setInvoiceModalOpen(false);
  };

  const openEditPlan = (plan: AdminPlan) => {
    setEditingPlan(plan);
    setPlanForm({
      name: plan.name,
      priceMonthly: plan.priceMonthly,
      transcriptionQuotaMins: plan.transcriptionQuotaMins,
      maxExportResolution: plan.maxExportResolution,
    });
  };

  const handleSubmitPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPlan) return;
    const ok = await mutateApi(`/api/admin/plans/${editingPlan.id}`, "PATCH", planForm);
    if (ok) setEditingPlan(null);
  };

  const renderUserStatus = (status: UserStatus) => {
    if (status === "active") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Aktif
        </span>
      );
    }
    if (status === "suspended") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
          <XCircle className="w-3.5 h-3.5 shrink-0" />
          Ditangguhkan
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        Pending
      </span>
    );
  };

  const renderInvoiceStatus = (status: InvoiceStatus) => {
    if (status === "paid") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          Lunas
        </span>
      );
    }
    if (status === "pending") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          Menunggu
        </span>
      );
    }
    if (status === "refunded") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          Refund
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        Gagal
      </span>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-bold text-white tracking-tight">
            Admin — Manajemen User & Billing
          </h1>
          <p className="text-sm text-slate-400">
            Kelola akun pengguna, kuota transkripsi audio, paket langganan, serta transaksi tagihan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenDocs}
            className="px-3.5 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            Panduan Instalasi
          </button>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Studio
          </button>
          <button
            type="button"
            onClick={openCreateUser}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah User
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs sm:text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* 4-Column KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1">
          <div className="text-xs text-slate-400">Total Pengguna</div>
          <div className="font-mono text-2xl font-bold text-white">{kpis.totalUsers}</div>
          <div className="text-xs text-slate-500 font-mono">{kpis.activeUsers} akun aktif</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1">
          <div className="text-xs text-slate-400">Pendapatan Terbayar</div>
          <div className="font-mono text-2xl font-bold text-white">
            {formatIDR(kpis.paidRevenue)}
          </div>
          <div className="text-xs text-slate-500">Akumulasi invoice lunas</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1">
          <div className="text-xs text-slate-400">Pelanggan Berbayar</div>
          <div className="font-mono text-2xl font-bold text-white">{kpis.paidSubs}</div>
          <div className="text-xs text-slate-500">Creator Pro & Studio Label</div>
        </div>
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-4 space-y-1">
          <div className="text-xs text-slate-400">Tagihan Menunggu</div>
          <div className="font-mono text-2xl font-bold text-white">
            {formatIDR(kpis.pendingAmount)}
          </div>
          <div className="text-xs text-slate-500 font-mono">{kpis.pendingCount} invoice tertunda</div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#12151E] border border-white/[0.08]">
          {[
            { id: "users" as const, label: "Pengguna" },
            { id: "billing" as const, label: "Billing & Invoice" },
            { id: "plans" as const, label: "Paket Langganan" },
            { id: "mysql" as const, label: "Database & SQL" },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                subTab === tab.id
                  ? "bg-blue-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {subTab === "billing" && (
          <button
            type="button"
            onClick={() => openCreateInvoiceForUser()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Receipt className="w-3.5 h-3.5" />
            Buat Invoice
          </button>
        )}
      </div>

      {loading ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-8 text-center text-sm text-slate-400">
          Memuat data manajemen user dan billing...
        </div>
      ) : (
        <>
          {/* TAB 1: USERS */}
          {subTab === "users" && (
            <div className="rounded-xl border border-white/[0.08] bg-[#12151E] overflow-hidden">
              <div className="p-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cari nama, email, atau paket..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D12] border border-white/[0.06]">
                  {[
                    { id: "all" as const, label: "Semua" },
                    { id: "active" as const, label: "Aktif" },
                    { id: "pending" as const, label: "Pending" },
                    { id: "suspended" as const, label: "Ditangguhkan" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setUserStatusFilter(f.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        userStatusFilter === f.id
                          ? "bg-[#1C202E] text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400 bg-[#0B0D12]/40">
                      <th className="py-3 px-4 font-semibold">Pengguna</th>
                      <th className="py-3 px-4 font-semibold">Peran</th>
                      <th className="py-3 px-4 font-semibold">Paket</th>
                      <th className="py-3 px-4 font-semibold text-right">Kuota Terpakai</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-500">
                          Tidak ada pengguna yang cocok dengan filter.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => {
                        const pct = Math.min(
                          100,
                          Math.round((u.minutesUsed / Math.max(1, u.quotaMins)) * 100)
                        );
                        return (
                          <tr key={u.id} className="hover:bg-white/[0.02] transition-colors">
                            <td className="py-3 px-4">
                              <div className="font-medium text-white">{u.fullName}</div>
                              <div className="text-[11px] text-slate-400">{u.email}</div>
                            </td>
                            <td className="py-3 px-4 text-slate-300">
                              {u.role === "admin" ? "Admin" : "Kreator"}
                            </td>
                            <td className="py-3 px-4 text-slate-200 font-medium">{u.planName}</td>
                            <td className="py-3 px-4 text-right font-mono">
                              <div className="text-slate-200">
                                {u.minutesUsed.toFixed(1)} / {u.quotaMins} mnt
                              </div>
                              <div className="w-24 ml-auto mt-1 h-1 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className="h-full bg-blue-500"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="py-3 px-4">{renderUserStatus(u.status)}</td>
                            <td className="py-3 px-4 text-right">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditUser(u)}
                                  title="Edit pengguna"
                                  className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openCreateInvoiceForUser(u)}
                                  title="Buat tagihan untuk pengguna ini"
                                  className="p-1.5 rounded text-slate-400 hover:text-blue-400 hover:bg-blue-500/10 cursor-pointer"
                                >
                                  <Receipt className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    mutateApi(`/api/admin/users/${u.id}`, "PATCH", {
                                      status: u.status === "active" ? "suspended" : "active",
                                    })
                                  }
                                  title={
                                    u.status === "active"
                                      ? "Tangguhkan akun"
                                      : "Aktifkan kembali akun"
                                  }
                                  className="p-1.5 rounded text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 cursor-pointer"
                                >
                                  {u.status === "active" ? (
                                    <UserX className="w-3.5 h-3.5" />
                                  ) : (
                                    <UserCheck className="w-3.5 h-3.5" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => mutateApi(`/api/admin/users/${u.id}`, "DELETE")}
                                  title="Hapus pengguna"
                                  className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: BILLING & INVOICES */}
          {subTab === "billing" && (
            <div className="rounded-xl border border-white/[0.08] bg-[#12151E] overflow-hidden">
              <div className="p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-semibold text-slate-300">
                  Riwayat Tagihan & Pembayaran
                </div>
                <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0B0D12] border border-white/[0.06]">
                  {[
                    { id: "all" as const, label: "Semua" },
                    { id: "paid" as const, label: "Lunas" },
                    { id: "pending" as const, label: "Menunggu" },
                    { id: "failed" as const, label: "Gagal" },
                    { id: "refunded" as const, label: "Refund" },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setInvoiceStatusFilter(f.id)}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        invoiceStatusFilter === f.id
                          ? "bg-[#1C202E] text-white"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-white/[0.08] text-slate-400 bg-[#0B0D12]/40">
                      <th className="py-3 px-4 font-semibold">No. Invoice</th>
                      <th className="py-3 px-4 font-semibold">Pelanggan</th>
                      <th className="py-3 px-4 font-semibold">Paket & Metode</th>
                      <th className="py-3 px-4 font-semibold text-right">Nominal</th>
                      <th className="py-3 px-4 font-semibold">Jatuh Tempo</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {filteredInvoices.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-10 text-center text-slate-500">
                          Belum ada invoice untuk filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredInvoices.map((inv: AdminInvoice) => (
                        <tr key={inv.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3 px-4 font-mono text-white font-medium">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-white font-medium">{inv.userName}</div>
                            <div className="text-[11px] text-slate-400">{inv.userEmail}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-200">{inv.planName}</div>
                            <div className="text-[11px] text-slate-400">{inv.paymentMethod}</div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-white font-semibold">
                            {formatIDR(inv.amount)}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-400">{inv.dueDate}</td>
                          <td className="py-3 px-4">{renderInvoiceStatus(inv.status)}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {inv.status !== "paid" && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    mutateApi(`/api/admin/invoices/${inv.id}`, "PATCH", {
                                      status: "paid",
                                    })
                                  }
                                  className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 text-[11px] font-medium cursor-pointer"
                                >
                                  Tandai Lunas
                                </button>
                              )}
                              {inv.status === "paid" && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() =>
                                    mutateApi(`/api/admin/invoices/${inv.id}`, "PATCH", {
                                      status: "refunded",
                                    })
                                  }
                                  className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-[11px] font-medium cursor-pointer"
                                >
                                  Refund
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => mutateApi(`/api/admin/invoices/${inv.id}`, "DELETE")}
                                title="Hapus invoice"
                                className="p-1.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PLANS */}
          {subTab === "plans" && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(data?.plans || []).map((plan) => {
                const subCount = (data?.users || []).filter((u) => u.planId === plan.id).length;
                return (
                  <div
                    key={plan.id}
                    className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-base font-bold text-white">{plan.name}</div>
                          <div className="text-xs text-slate-400 font-mono mt-0.5">
                            {subCount} pengguna · Maks {plan.maxExportResolution}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEditPlan(plan)}
                          className="p-1.5 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="font-mono text-2xl font-bold text-white">
                        {formatIDR(plan.priceMonthly)}
                        <span className="text-xs font-normal text-slate-400"> / bulan</span>
                      </div>

                      <div className="text-xs text-blue-400 font-mono">
                        Kuota Transkrip: {plan.transcriptionQuotaMins} menit/bulan
                      </div>

                      <ul className="space-y-1.5 pt-2 border-t border-white/[0.08] text-xs text-slate-300">
                        {plan.features.map((feat, idx) => (
                          <li key={idx}>· {feat}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 4: DATABASE & SQL */}
          {subTab === "mysql" && (
            <div className="rounded-xl border border-white/[0.08] bg-[#12151E] p-5 space-y-5">
              <div className="space-y-1.5">
                <h2 className="font-display text-base font-semibold text-white">
                  Koneksi MySQL (config.php) & Impor Langsung (.sql)
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Untuk setup tercepat di Laragon / phpMyAdmin / HeidiSQL tanpa menjalankan migration & seeder, langsung impor satu file{" "}
                  <span className="font-mono text-blue-300">database/audiopot.sql</span> dan atur koneksi di{" "}
                  <span className="font-mono text-blue-300">config.php</span>.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="rounded-lg bg-[#0B0D12] border border-white/[0.08] p-4 space-y-2">
                  <div className="font-semibold text-white">File Siap Pakai (Tanpa Migration)</div>
                  <ul className="space-y-1 font-mono text-slate-300">
                    <li>config.php (Koneksi PDO & mysqli)</li>
                    <li>database/audiopot.sql (Struktur + Data Awal)</li>
                    <li>.env (Konfigurasi Node.js server.ts)</li>
                  </ul>
                </div>

                <div className="rounded-lg bg-[#0B0D12] border border-white/[0.08] p-4 space-y-2">
                  <div className="font-semibold text-white">Impor Cepat via Laragon / Terminal</div>
                  <pre className="font-mono text-slate-200 leading-relaxed overflow-x-auto">
{`# 1. Lewat phpMyAdmin / HeidiSQL:
#    Pilih Import -> database/audiopot.sql -> Go

# 2. Atau via MySQL CLI Laragon:
mysql -u root < database/audiopot.sql`}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* User Create / Edit Modal */}
      {userModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitUser}
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12151E] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                {editingUser ? "Edit Data Pengguna" : "Tambah Pengguna Baru"}
              </h3>
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Nama Lengkap</label>
                <input
                  required
                  type="text"
                  value={userForm.fullName}
                  onChange={(e) => setUserForm((p) => ({ ...p, fullName: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Email</label>
                <input
                  required
                  type="email"
                  value={userForm.email}
                  onChange={(e) => setUserForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Peran</label>
                  <select
                    value={userForm.role}
                    onChange={(e) =>
                      setUserForm((p) => ({ ...p, role: e.target.value as UserRole }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="user">Kreator</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Status</label>
                  <select
                    value={userForm.status}
                    onChange={(e) =>
                      setUserForm((p) => ({ ...p, status: e.target.value as UserStatus }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="active">Aktif</option>
                    <option value="pending">Pending</option>
                    <option value="suspended">Ditangguhkan</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Paket Langganan</label>
                  <select
                    value={userForm.planId}
                    onChange={(e) => setUserForm((p) => ({ ...p, planId: Number(e.target.value) }))}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                  >
                    {(data?.plans || []).map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </select>
                </div>
                {editingUser && (
                  <div className="space-y-1">
                    <label className="text-slate-300 font-medium">Kuota Terpakai (mnt)</label>
                    <input
                      type="number"
                      step={0.5}
                      min={0}
                      value={userForm.minutesUsed}
                      onChange={(e) =>
                        setUserForm((p) => ({ ...p, minutesUsed: Number(e.target.value) || 0 }))
                      }
                      className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white font-mono focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUserModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Invoice Create Modal */}
      {invoiceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitInvoice}
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12151E] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">Buat Invoice Baru</h3>
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Pengguna</label>
                <select
                  value={invoiceForm.userId}
                  onChange={(e) => setInvoiceForm((p) => ({ ...p, userId: Number(e.target.value) }))}
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                >
                  {(data?.users || []).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName} ({u.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Paket</label>
                  <select
                    value={invoiceForm.planId}
                    onChange={(e) => {
                      const nextPlanId = Number(e.target.value);
                      const found = data?.plans.find((pl) => pl.id === nextPlanId);
                      setInvoiceForm((p) => ({
                        ...p,
                        planId: nextPlanId,
                        amount: found ? found.priceMonthly : p.amount,
                      }));
                    }}
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                  >
                    {(data?.plans || []).map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Nominal (IDR)</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={invoiceForm.amount}
                    onChange={(e) =>
                      setInvoiceForm((p) => ({ ...p, amount: Number(e.target.value) || 0 }))
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Metode Pembayaran</label>
                  <select
                    value={invoiceForm.paymentMethod}
                    onChange={(e) =>
                      setInvoiceForm((p) => ({ ...p, paymentMethod: e.target.value }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="QRIS">QRIS</option>
                    <option value="Virtual Account BCA">Virtual Account BCA</option>
                    <option value="Virtual Account Mandiri">Virtual Account Mandiri</option>
                    <option value="Kartu Kredit">Kartu Kredit</option>
                    <option value="Transfer Bank">Transfer Bank</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Status Awal</label>
                  <select
                    value={invoiceForm.status}
                    onChange={(e) =>
                      setInvoiceForm((p) => ({ ...p, status: e.target.value as InvoiceStatus }))
                    }
                    className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="pending">Menunggu</option>
                    <option value="paid">Lunas</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Jatuh Tempo</label>
                <input
                  required
                  type="date"
                  value={invoiceForm.dueDate}
                  onChange={(e) => setInvoiceForm((p) => ({ ...p, dueDate: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white font-mono focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Catatan</label>
                <input
                  type="text"
                  value={invoiceForm.notes}
                  onChange={(e) => setInvoiceForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Contoh: Perpanjangan paket bulanan"
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setInvoiceModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Buat Invoice"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Plan Edit Modal */}
      {editingPlan && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitPlan}
            className="w-full max-w-md rounded-xl border border-white/15 bg-[#12151E] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-white">
                Edit Paket: {editingPlan.name}
              </h3>
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="p-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Nama Paket</label>
                <input
                  required
                  type="text"
                  value={planForm.name}
                  onChange={(e) => setPlanForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Harga Bulanan (IDR)</label>
                  <input
                    required
                    type="number"
                    min={0}
                    value={planForm.priceMonthly}
                    onChange={(e) =>
                      setPlanForm((p) => ({ ...p, priceMonthly: Number(e.target.value) || 0 }))
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-slate-300 font-medium">Kuota Transkrip (menit)</label>
                  <input
                    required
                    type="number"
                    min={1}
                    value={planForm.transcriptionQuotaMins}
                    onChange={(e) =>
                      setPlanForm((p) => ({
                        ...p,
                        transcriptionQuotaMins: Number(e.target.value) || 1,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-lg bg-[#0B0D12] border border-white/15 text-white font-mono focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Resolusi Maksimal</label>
                <select
                  value={planForm.maxExportResolution}
                  onChange={(e) =>
                    setPlanForm((p) => ({ ...p, maxExportResolution: e.target.value }))
                  }
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0B0D12] border border-white/15 text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingPlan(null)}
                className="px-4 py-2 rounded-lg text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Paket"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

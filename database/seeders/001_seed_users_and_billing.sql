-- Audiopot MySQL Seeder 001
-- Data awal paket langganan, pengguna, langganan aktif, dan riwayat tagihan/billing

INSERT IGNORE INTO `plans` (`id`, `code`, `name`, `price_monthly`, `transcription_quota_mins`, `max_export_resolution`, `features_json`) VALUES
(1, 'free', 'Starter Gratis', 0, 15, '720p', '["Upload MP3/M4A/WAV", "5 Animasi Visual Dasar", "Ekspor 720p WebM", "Kuota 15 menit/bulan"]'),
(2, 'creator', 'Creator Pro', 79000, 180, '1080p', '["Transkrip AI Prioritas", "8 Gaya Lirik Berjalan", "Potong & Ekspor 1080p", "Kuota 180 menit/bulan"]'),
(3, 'studio', 'Studio Label', 249000, 900, '1080p', '["Kuota 900 menit/bulan", "Kustom Sampul & Branding", "Manajemen Tim & Aset", "Dukungan Prioritas"]');

INSERT IGNORE INTO `users` (`id`, `full_name`, `email`, `password_hash`, `role`, `status`, `plan_id`, `minutes_used`, `last_login_at`) VALUES
(1, 'Raka Pratama', 'admin@audiopot.id', '$2b$10$demoAdminHashPlaceholder0000000000000000000000000001', 'admin', 'active', 3, 142.50, '2026-12-20 19:45:00'),
(2, 'Nadia Kusuma', 'nadia.kusuma@indiebeat.id', '$2b$10$demoUserHashPlaceholder0000000000000000000000000002', 'user', 'active', 2, 94.20, '2026-12-20 18:10:00'),
(3, 'Dimas Wijaya', 'dimas@suaralangit.co.id', '$2b$10$demoUserHashPlaceholder0000000000000000000000000003', 'user', 'active', 3, 412.80, '2026-12-19 21:30:00'),
(4, 'Sinta Maharani', 'sinta.m@melodika.id', '$2b$10$demoUserHashPlaceholder0000000000000000000000000004', 'user', 'active', 2, 38.00, '2026-12-20 11:20:00'),
(5, 'Bima Santoso', 'bima.santoso@gmail.com', '$2b$10$demoUserHashPlaceholder0000000000000000000000000005', 'user', 'pending', 2, 0.00, NULL),
(6, 'Clara Setiawan', 'clara@rekamansore.id', '$2b$10$demoUserHashPlaceholder0000000000000000000000000006', 'user', 'active', 1, 11.40, '2026-12-18 15:05:00'),
(7, 'Fajar Nugroho', 'fajar.n@beatmaker.id', '$2b$10$demoUserHashPlaceholder0000000000000000000000000007', 'user', 'suspended', 2, 179.90, '2026-12-10 09:12:00'),
(8, 'Tania Putri', 'tania.putri@vokalstudio.id', '$2b$10$demoUserHashPlaceholder0000000000000000000000000008', 'user', 'active', 1, 6.25, '2026-12-20 14:40:00');

INSERT IGNORE INTO `subscriptions` (`id`, `user_id`, `plan_id`, `billing_cycle`, `status`, `current_period_start`, `current_period_end`, `auto_renew`) VALUES
(1, 1, 3, 'yearly', 'active', '2026-01-01', '2026-12-31', 1),
(2, 2, 2, 'monthly', 'active', '2026-12-01', '2027-01-01', 1),
(3, 3, 3, 'monthly', 'active', '2026-12-05', '2027-01-05', 1),
(4, 4, 2, 'monthly', 'active', '2026-12-10', '2027-01-10', 1),
(5, 5, 2, 'monthly', 'trialing', '2026-12-19', '2027-01-19', 1),
(6, 7, 2, 'monthly', 'past_due', '2026-11-10', '2026-12-10', 0);

INSERT IGNORE INTO `invoices` (`id`, `invoice_number`, `user_id`, `plan_id`, `amount`, `currency`, `payment_method`, `status`, `paid_at`, `due_date`, `notes`) VALUES
(1, 'INV-202612-001', 3, 3, 249000, 'IDR', 'Virtual Account BCA', 'paid', '2026-12-05 10:15:00', '2026-12-05', 'Perpanjangan Studio Label Desember'),
(2, 'INV-202612-002', 2, 2, 79000, 'IDR', 'QRIS', 'paid', '2026-12-01 08:42:00', '2026-12-01', 'Langganan Creator Pro bulanan'),
(3, 'INV-202612-003', 4, 2, 79000, 'IDR', 'Kartu Kredit', 'paid', '2026-12-10 14:20:00', '2026-12-10', 'Upgrade ke Creator Pro'),
(4, 'INV-202612-004', 5, 2, 79000, 'IDR', 'Virtual Account Mandiri', 'pending', NULL, '2026-12-24', 'Menunggu pembayaran aktivasi Creator Pro'),
(5, 'INV-202612-005', 7, 2, 79000, 'IDR', 'QRIS', 'failed', NULL, '2026-12-10', 'Pembayaran kedaluwarsa - akun ditangguhkan'),
(6, 'INV-202611-019', 3, 3, 249000, 'IDR', 'Virtual Account BCA', 'paid', '2026-11-05 09:30:00', '2026-11-05', 'Tagihan Studio Label November'),
(7, 'INV-202611-014', 2, 2, 79000, 'IDR', 'QRIS', 'paid', '2026-11-01 11:04:00', '2026-11-01', 'Tagihan Creator Pro November'),
(8, 'INV-202612-006', 6, 2, 79000, 'IDR', 'Transfer Bank', 'refunded', '2026-12-12 16:00:00', '2026-12-12', 'Permintaan pengembalian dana downgrade ke Starter');

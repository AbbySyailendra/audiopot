<?php
/**
 * Audiopot — Konfigurasi Koneksi Database MySQL (Laragon / VPS / cPanel)
 *
 * Cara pakai:
 * 1. Impor file `database/audiopot.sql` ke phpMyAdmin atau HeidiSQL di Laragon.
 * 2. Sesuaikan nilai host, user, password, dan nama database di bawah ini (atau via file `.env`).
 * 3. Sertakan file ini di skrip PHP Anda: `require_once __DIR__ . '/config.php';`
 */

declare(strict_types=1);

if (!function_exists('audiopotLoadEnv')) {
    function audiopotLoadEnv(string $envPath): void
    {
        if (!is_file($envPath) || !is_readable($envPath)) {
            return;
        }
        $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
        if ($lines === false) {
            return;
        }
        foreach ($lines as $line) {
            $trimmed = trim($line);
            if ($trimmed === '' || strpos($trimmed, '#') === 0) {
                continue;
            }
            $pos = strpos($trimmed, '=');
            if ($pos === false) {
                continue;
            }
            $key = trim(substr($trimmed, 0, $pos));
            $val = trim(substr($trimmed, $pos + 1));
            $val = trim($val, "\"'");
            if ($key !== '' && getenv($key) === false) {
                putenv("{$key}={$val}");
                $_ENV[$key] = $val;
            }
        }
    }
}

audiopotLoadEnv(__DIR__ . '/.env');

if (!defined('DB_HOST')) {
    define('DB_HOST', getenv('MYSQL_HOST') ?: '127.0.0.1');
}
if (!defined('DB_PORT')) {
    define('DB_PORT', getenv('MYSQL_PORT') ?: '3306');
}
if (!defined('DB_NAME')) {
    define('DB_NAME', getenv('MYSQL_DATABASE') ?: 'audiopot');
}
if (!defined('DB_USER')) {
    define('DB_USER', getenv('MYSQL_USER') !== false ? (string) getenv('MYSQL_USER') : 'root');
}
if (!defined('DB_PASS')) {
    define('DB_PASS', getenv('MYSQL_PASSWORD') !== false ? (string) getenv('MYSQL_PASSWORD') : '');
}
if (!defined('DB_CHARSET')) {
    define('DB_CHARSET', 'utf8mb4');
}

/**
 * Mengembalikan instance PDO siap pakai untuk query aman (prepared statements).
 */
if (!function_exists('audiopotGetPdo')) {
    function audiopotGetPdo(): PDO
    {
        static $pdo = null;
        if ($pdo instanceof PDO) {
            return $pdo;
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=%s',
            DB_HOST,
            DB_PORT,
            DB_NAME,
            DB_CHARSET
        );

        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ]);

        return $pdo;
    }
}

/**
 * Inisialisasi koneksi default ($pdo dan $conn mysqli) agar langsung bisa dipakai.
 */
$pdo = null;
$conn = null;

try {
    if (class_exists('PDO')) {
        $pdo = audiopotGetPdo();
    }
    if (class_exists('mysqli')) {
        $conn = @new mysqli(DB_HOST, DB_USER, DB_PASS, DB_NAME, (int) DB_PORT);
        if ($conn && !$conn->connect_errno) {
            $conn->set_charset(DB_CHARSET);
        }
    }
} catch (Throwable $e) {
    error_log('Audiopot DB connection failed: ' . $e->getMessage());
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'ok'    => false,
        'error' => 'Koneksi database MySQL gagal. Pastikan MySQL Laragon aktif dan database audiopot sudah diimpor.',
    ]);
    exit;
}

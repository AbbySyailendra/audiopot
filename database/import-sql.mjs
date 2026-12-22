import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function importAudiopotSql() {
  const host = process.env.MYSQL_HOST || "127.0.0.1";
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || "root";
  const password = process.env.MYSQL_PASSWORD || "";
  const sqlFile = path.resolve(__dirname, "audiopot.sql");

  if (!fs.existsSync(sqlFile)) {
    console.error("[ERROR] File database/audiopot.sql tidak ditemukan.");
    process.exit(1);
  }

  const sql = fs.readFileSync(sqlFile, "utf8");
  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
    connectTimeout: 5000,
  });

  try {
    await connection.query(sql);
    console.log("[OK] File database/audiopot.sql berhasil diimpor ke MySQL.");
  } finally {
    await connection.end();
  }
}

importAudiopotSql().catch((err) => {
  console.error("[Info] Impor MySQL dilewati:", err?.message || err);
  process.exit(1);
});

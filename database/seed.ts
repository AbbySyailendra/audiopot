import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runSeeders() {
  const host = process.env.MYSQL_HOST || "127.0.0.1";
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || "root";
  const password = process.env.MYSQL_PASSWORD || "";
  const database = process.env.MYSQL_DATABASE || "audiopot";

  console.log(`[MySQL] Menjalankan seeder ke database '${database}' (${user}@${host}:${port})...`);

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    database,
    multipleStatements: true,
  });

  try {
    const seedersDir = path.resolve(__dirname, "seeders");
    const files = fs
      .readdirSync(seedersDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(seedersDir, file), "utf8");
      console.log(`[Seed] Menjalankan: ${file}`);
      await connection.query(sql);
      console.log(`[OK] Selesai: ${file}`);
    }
    console.log("[Selesai] Semua seeder berhasil dimasukkan.");
  } finally {
    await connection.end();
  }
}

runSeeders().catch((err) => {
  console.error("[Error Seeder MySQL]", err.message || err);
  process.exit(1);
});

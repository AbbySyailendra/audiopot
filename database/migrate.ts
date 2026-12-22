import "dotenv/config";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import mysql from "mysql2/promise";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function runMigrations() {
  const host = process.env.MYSQL_HOST || "127.0.0.1";
  const port = Number(process.env.MYSQL_PORT || 3306);
  const user = process.env.MYSQL_USER || "root";
  const password = process.env.MYSQL_PASSWORD || "";
  const database = process.env.MYSQL_DATABASE || "audiopot";

  console.log(`[MySQL] Menghubungkan ke ${user}@${host}:${port}...`);

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await connection.query(`USE \`${database}\`;`);

    await connection.query(`
      CREATE TABLE IF NOT EXISTS \`_migrations\` (
        \`id\` INT UNSIGNED NOT NULL AUTO_INCREMENT,
        \`filename\` VARCHAR(191) NOT NULL,
        \`applied_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`uq_migration_filename\` (\`filename\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const migrationsDir = path.resolve(__dirname, "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const [existing] = await connection.query<mysql.RowDataPacket[]>(
        "SELECT id FROM `_migrations` WHERE filename = ? LIMIT 1",
        [file]
      );
      if (existing.length > 0) {
        console.log(`[Skip] Migrasi sudah diterapkan: ${file}`);
        continue;
      }

      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`[Run] Menjalankan migrasi: ${file}`);
      await connection.query(sql);
      await connection.query("INSERT INTO `_migrations` (filename) VALUES (?)", [file]);
      console.log(`[OK] Migrasi selesai: ${file}`);
    }

    if (process.argv.includes("--seed")) {
      const seedersDir = path.resolve(__dirname, "seeders");
      if (fs.existsSync(seedersDir)) {
        const seedFiles = fs
          .readdirSync(seedersDir)
          .filter((f) => f.endsWith(".sql"))
          .sort();
        for (const sFile of seedFiles) {
          const seedSql = fs.readFileSync(path.join(seedersDir, sFile), "utf8");
          console.log(`[Seed] Menjalankan seeder: ${sFile}`);
          await connection.query(seedSql);
          console.log(`[OK] Seeder selesai: ${sFile}`);
        }
      }
    }

    console.log(`[Selesai] Database MySQL '${database}' siap digunakan.`);
  } finally {
    await connection.end();
  }
}

runMigrations().catch((err) => {
  console.error("[Error Migrasi MySQL]", err.message || err);
  process.exit(1);
});

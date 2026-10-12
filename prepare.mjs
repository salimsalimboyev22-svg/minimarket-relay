// Telefon sahifasini (dist/ dan) relay serveri uchun tayyorlaydi: relay/public/ ga ko'chiradi.
// Ishlatish: avval `npm run build`, keyin `npm run relay:prepare`.
import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(here, "..", "dist");
const out = path.join(here, "public");

if (!existsSync(path.join(dist, "scanner.html"))) {
  console.error("dist/scanner.html topilmadi. Avval `npm run build` ni ishga tushiring.");
  process.exit(1);
}
rmSync(out, { recursive: true, force: true });
// Faqat telefon sahifasi kerak: kassaning asosiy dasturi (index.html, main-*, sql-wasm) relay'ga kirmaydi
cpSync(dist, out, {
  recursive: true,
  filter: (src) => {
    const name = path.basename(src);
    if (name === "index.html" || name.startsWith("main-") || name.startsWith("sql-wasm")) return false;
    return true;
  },
});
console.log("relay/public tayyor");

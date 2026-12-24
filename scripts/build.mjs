import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(root, "..", "..", "..");
const require = createRequire(path.join(repoRoot, "package.json"));
const { build } = require("esbuild");

const DEFAULT_CSV = path.resolve(
  repoRoot,
  "..",
  "learnharness-personal",
  "arabic_books_verified_quotes.csv",
);
const EXEMPLARS_JSON = path.join(root, "src", "exemplars.json");
const DIST_DIR = path.join(root, "dist");

/** Parse RFC-4180 CSV with UTF-8 BOM support. */
function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  if (rows.length < 2) return [];

  const header = rows[0].map((h) => h.trim());
  const out = [];
  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i];
    if (cols.every((c) => !c.trim())) continue;
    const rec = {};
    for (let j = 0; j < header.length; j += 1) {
      rec[header[j]] = (cols[j] ?? "").trim();
    }
    out.push(rec);
  }
  return out;
}

const csvPath = process.env.ARABIC_EXEMPLARS_CSV || DEFAULT_CSV;
if (fs.existsSync(csvPath)) {
  const records = parseCsv(fs.readFileSync(csvPath, "utf-8"));
  if (records.length < 4) {
    throw new Error(`Expected at least 4 exemplars in ${csvPath}, found ${records.length}`);
  }
  const exemplars = records.map((r, idx) => {
    const quote = r["النص_المقتبس"] || "";
    if (!quote) {
      throw new Error(`Row ${idx + 1} is missing النص_المقتبس`);
    }
    if (/[A-Za-z]/.test(quote)) {
      throw new Error(`Row ${idx + 1} contains forbidden Latin characters in quote`);
    }
    return {
      id: Number.parseInt(r["المعرف"] || String(idx + 1), 10),
      book: r["الكتاب"] || "",
      author: r["المؤلف"] || "",
      page: r["الصفحة"] || "",
      domain: r["المجال"] || "",
      topic: r["الموضوع"] || "",
      wordCount: Number.parseInt(r["عدد_الكلمات"] || "0", 10),
      score: Number.parseFloat(r["التقييم"] || "90"),
      quote,
      evaluatorNote: r["ملاحظة_المقيم"] || "",
    };
  });
  fs.mkdirSync(path.dirname(EXEMPLARS_JSON), { recursive: true });
  fs.writeFileSync(EXEMPLARS_JSON, JSON.stringify(exemplars, null, 2) + "\n", "utf-8");
  console.log(`[arabic-style-exemplars] compiled ${exemplars.length} exemplars from ${csvPath}`);
} else if (!fs.existsSync(EXEMPLARS_JSON)) {
  throw new Error(`Neither CSV (${csvPath}) nor cached ${EXEMPLARS_JSON} exists.`);
}

fs.mkdirSync(DIST_DIR, { recursive: true });

await build({
  entryPoints: [path.join(root, "src", "backend.ts")],
  outfile: path.join(DIST_DIR, "backend.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  sourcemap: false,
});

fs.writeFileSync(
  path.join(DIST_DIR, "manifest.json"),
  JSON.stringify(
    {
      apiVersion: 1,
      id: "arabic-style-exemplars",
      name: "Arabic Style Exemplars (BM25)",
      version: "0.1.0",
      minAppVersion: "0.6.1",
      description:
        "Retrieves 4 domain-matched classical Arabic technical prose exemplars via BM25 to anchor Teacher linguistic style (arXiv:2605.20626).",
      backend: "backend.cjs",
    },
    null,
    2,
  ) + "\n",
);

console.log("[arabic-style-exemplars] built dist/backend.cjs and dist/manifest.json");

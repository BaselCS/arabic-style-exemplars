export interface ArabicExemplar {
  id: number;
  book: string;
  author: string;
  page: string;
  domain: string;
  topic: string;
  wordCount: number;
  score: number;
  quote: string;
  evaluatorNote: string;
}

export interface RetrievalHit {
  exemplar: ArabicExemplar;
  bm25: number;
  combinedScore: number;
  matchedTerms: string[];
}

export interface RetrieveOptions {
  topic: string;
  domain?: string;
  k?: number;
  maxPerBook?: number;
  excludeIds?: readonly number[];
}

const ARABIC_DIACRITICS_RE = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const NON_WORD_RE = /[^\u0621-\u064AA-Za-z0-9]+/g;

const ARABIC_STOPWORDS = new Set([
  "في", "من", "علي", "الي", "عن", "ان", "كان", "يكون", "كانت", "تكون",
  "هذا", "هذه", "ذلك", "تلك", "الذي", "التي", "الذين", "هو", "هي", "هم",
  "ما", "لا", "قد", "او", "ثم", "بل", "كما", "كل", "بين", "عند", "بعد",
  "قبل", "غير", "دون", "فان", "وان", "لان", "لانه", "لانها", "اليها",
  "عليه", "عليها", "منه", "منها", "فيه", "فيها", "انه", "انها", "ايضا",
  "كذلك", "انما", "فاذا", "واذا", "اذا", "فقد", "وقد", "بعض", "نحو",
  "مثل", "حتي", "اما", "فاما", "فهو", "وهي", "وهو", "له", "لها", "لهم",
  "به", "بها", "مما", "عما", "حيث", "ليس", "ليست", "مع", "اي", "ايها",
  "تلك", "ذات", "ذو", "ذي", "فقط", "اكثر", "اقل", "جدا", "هنا", "هناك",
]);

/**
 * Cross-domain conceptual & rhetorical expansion bridge.
 * Maps modern STEM / CS / ML / Math / Philosophy / History queries (Arabic or English)
 * onto the epistemic and structural Arabic concepts present in the 30 verified exemplars
 * so BM25 retrieves the strongest stylistic match even on modern topics (e.g., FastAPI, Linear Algebra).
 */
const DOMAIN_BRIDGES: Array<{ triggers: string[]; expansions: string[]; excludePhrases?: string[] }> = [
  {
    triggers: [
      "رياضيات", "جبر", "خطي", "مصفوف", "متجه", "احداثي", "هندس", "مسافه", "ابعاد",
      "فيثاغورس", "برهان", "بديهي", "معادل", "تحويل", "زاوي", "خط", "سطح", "مخروط",
      "مقدار", "نسبه", "تفاضل", "تكامل", "داله", "فضاء",
      "math", "linear", "algebra", "matrix", "matrices", "vector", "eigen",
      "geometry", "coordinate", "proof", "theorem", "calculus", "metric", "dimension",
    ],
    excludePhrases: [
      "هندسه البرمجيات", "هندسه الانظمه", "هندسه النظم", "هندسه البيانات",
      "هندسه الحاسوب", "هندسه الشبكات", "هندسه السحابه", "هندسه المنصات",
      "هندسه الذكاء", "هندسه الوكلاء", "هندسه برمجيات", "هندسه انظمه",
    ],
    expansions: [
      "احداثي", "مسافه", "هندس", "ابعاد", "فيثاغورس", "برهان", "قياس",
      "خط", "سطح", "مخروط", "مقدار", "ثبوت", "استقلال", "طرف",
    ],
  },
  {
    triggers: [
      "فيزياء", "طاقه", "حركه", "جهد", "كتله", "سرعه", "ضوء", "نسبيه", "زمان",
      "مكان", "زمكان", "ذره", "نووي", "اشعاع", "قوه", "موجه", "حراره", "بصري",
      "انعكاس", "انكسار", "ميكانيك", "كهرب", "مغناطيس",
      "physics", "mechanics", "energy", "kinetic", "potential", "relativity",
      "quantum", "nuclear", "atom", "force", "momentum", "wave", "optics", "light",
    ],
    expansions: [
      "طاقه", "حركه", "جهد", "موضع", "سرعه", "ضوء", "نسبيه", "زمان",
      "مكان", "كتله", "ذره", "اشعاع", "انعكاس", "انكسار", "ماده",
    ],
  },
  {
    triggers: [
      "منطق", "خوارزم", "برمج", "نظام", "انظمه", "معمار", "شبك", "قاعد", "بيان", "كود",
      "تزامن", "خادم", "ذاكر", "تصنيف", "حصر", "استدلال", "مغالط", "جدل", "تحقق",
      "هياكل", "بنيه", "مترجم", "واجهه", "تتبع", "مراقب", "سجل", "وكيل", "وكلاء",
      "رصد", "تدقيق", "تشغيل", "اختبار",
      "algorithm", "code", "coding", "programming", "software", "system", "systems", "api",
      "fastapi", "async", "database", "sql", "logic", "compiler", "rust", "python",
      "typescript", "architecture", "structure", "complexity", "protocol", "network",
      "tracing", "trace", "span", "telemetry", "opentelemetry", "observability",
      "agent", "agents", "langgraph", "logging", "monitoring", "distributed",
    ],
    expansions: [
      "منطق", "جدل", "قياس", "استدلال", "مغالط", "حصر", "تركيب",
      "اصول", "تحقق", "تمييز", "معاني", "استقامه", "مبدا",
    ],
  },
  {
    triggers: [
      "تعلم", "اله", "ذكاء", "اصطناع", "نموذج", "تدريب", "احتمال", "احصاء",
      "ادراك", "تمييز", "خطا", "غلط", "معاير", "حدس", "معرفه", "تشابه", "اختلاف",
      "انحدار", "تعميم", "تصنيف", "عصبي", "بايز",
      "machine", "learning", "ml", "ai", "llm", "neural", "deep", "model",
      "statistics", "probability", "inference", "bayes", "classification",
      "regression", "generalization", "bias", "variance", "perception", "optimization",
    ],
    expansions: [
      "ادراك", "حدس", "قياس", "معرفه", "غلط", "تشابه", "اختلاف",
      "تكرار", "اعتبار", "تجربه", "تمييز", "نوعي", "مائيه",
    ],
  },
  {
    triggers: [
      "لغه", "بلاغ", "معجم", "نحو", "صرف", "ادب", "تاريخ", "فلسف", "نص",
      "دلال", "سياق", "اسلوب", "ترجم", "تعمي", "تشفير",
      "linguistics", "language", "history", "philosophy", "rhetoric",
      "semantics", "nlp", "corpus", "cryptography", "cipher",
    ],
    expansions: [
      "لغه", "معجم", "بلاغ", "حصر", "تركيب", "اصول", "منطق", "جدل", "كلم", "مختصر",
    ],
  },
];

export function normalizeArabic(input: string): string {
  return input
    .toLowerCase()
    .replace(ARABIC_DIACRITICS_RE, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي");
}

export function lightStemArabic(token: string): string {
  if (!/^[\u0621-\u064A]+$/.test(token)) return token;
  let t = token;
  for (const pre of ["وال", "بال", "كال", "فال", "لل", "ال"]) {
    if (t.startsWith(pre) && t.length - pre.length >= 3) {
      t = t.slice(pre.length);
      break;
    }
  }
  if (t.length >= 5 && /^[وفبكل]/.test(t)) {
    t = t.slice(1);
  }
  for (const suf of ["ون", "ين", "ات", "ها", "هم", "هن", "كم", "نا"]) {
    if (t.endsWith(suf) && t.length - suf.length >= 3) {
      t = t.slice(0, -suf.length);
      break;
    }
  }
  return t;
}

export function tokenize(text: string): string[] {
  const normalized = normalizeArabic(text);
  const raw = normalized.split(NON_WORD_RE).filter((w) => w.length >= 2);
  const tokens: string[] = [];
  for (const w of raw) {
    if (ARABIC_STOPWORDS.has(w)) continue;
    const stemmed = lightStemArabic(w);
    if (stemmed.length >= 2 && !ARABIC_STOPWORDS.has(stemmed)) {
      tokens.push(stemmed);
    }
  }
  return tokens;
}

function expandQueryTokens(rawQuery: string, baseTokens: string[]): string[] {
  const normalized = normalizeArabic(rawQuery);
  const expanded = [...baseTokens];
  const seenBridge = new Set<number>();

  for (let i = 0; i < DOMAIN_BRIDGES.length; i += 1) {
    const bridge = DOMAIN_BRIDGES[i];
    if (!bridge) continue;
    let candidateText = normalized;
    let candidateTokens = baseTokens;
    if (bridge.excludePhrases?.length) {
      let stripped = normalized;
      let changed = false;
      for (const phrase of bridge.excludePhrases) {
        const np = normalizeArabic(phrase);
        if (stripped.includes(np)) {
          stripped = stripped.split(np).join(" ");
          changed = true;
        }
      }
      if (changed) {
        candidateText = stripped;
        candidateTokens = tokenize(stripped);
      }
    }
    const hit = bridge.triggers.some((trig) => {
      const nt = normalizeArabic(trig);
      return candidateText.includes(nt) || candidateTokens.some((tok) => tok.startsWith(nt) || nt.startsWith(tok));
    });
    if (hit && !seenBridge.has(i)) {
      seenBridge.add(i);
      for (const term of bridge.expansions) {
        expanded.push(lightStemArabic(normalizeArabic(term)));
      }
    }
  }
  return expanded;
}

interface IndexedDoc {
  exemplar: ArabicExemplar;
  tf: Map<string, number>;
  length: number;
}

export class ArabicExemplarBM25 {
  private readonly docs: IndexedDoc[];
  private readonly df: Map<string, number>;
  private readonly avgdl: number;
  private readonly k1 = 1.5;
  private readonly b = 0.75;

  constructor(exemplars: readonly ArabicExemplar[]) {
    this.df = new Map<string, number>();
    let totalLen = 0;

    this.docs = exemplars.map((exemplar) => {
      // Field weighting: topic (3x), domain (2x), book (1x), quote body (1x)
      const weightedTokens = [
        ...tokenize(exemplar.topic),
        ...tokenize(exemplar.topic),
        ...tokenize(exemplar.topic),
        ...tokenize(exemplar.domain),
        ...tokenize(exemplar.domain),
        ...tokenize(exemplar.book),
        ...tokenize(exemplar.quote),
      ];
      const tf = new Map<string, number>();
      for (const tok of weightedTokens) {
        tf.set(tok, (tf.get(tok) ?? 0) + 1);
      }
      for (const uniqueTok of tf.keys()) {
        this.df.set(uniqueTok, (this.df.get(uniqueTok) ?? 0) + 1);
      }
      totalLen += weightedTokens.length;
      return { exemplar, tf, length: weightedTokens.length };
    });

    this.avgdl = this.docs.length > 0 ? totalLen / this.docs.length : 1;
  }

  get size(): number {
    return this.docs.length;
  }

  retrieve(options: RetrieveOptions): RetrievalHit[] {
    const k = Math.max(1, Math.min(options.k ?? 4, this.docs.length));
    const maxPerBook = Math.max(1, options.maxPerBook ?? 2);
    const excludeSet = new Set(options.excludeIds ?? []);

    const rawQuery = [options.topic, options.domain ?? ""].filter(Boolean).join(" ");
    const baseTokens = tokenize(rawQuery);
    const queryTokens = expandQueryTokens(rawQuery, baseTokens);
    const uniqueQueryTokens = Array.from(new Set(queryTokens));
    const n = this.docs.length;

    const scored: RetrievalHit[] = this.docs.map((doc) => {
      let bm25 = 0;
      const matchedTerms: string[] = [];

      for (const term of uniqueQueryTokens) {
        const freq = doc.tf.get(term) ?? 0;
        if (freq === 0) continue;
        const df = this.df.get(term) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        const denom = freq + this.k1 * (1 - this.b + (this.b * doc.length) / this.avgdl);
        bm25 += idf * ((freq * (this.k1 + 1)) / denom);
        matchedTerms.push(term);
      }

      // Small deterministic quality tie-breaker favoring 95–98% verified exemplars
      // without overriding genuine BM25 topical relevance.
      const qualityBonus = Math.max(0, doc.exemplar.score - 90) * 0.015;
      return {
        exemplar: doc.exemplar,
        bm25: Number(bm25.toFixed(4)),
        combinedScore: Number((bm25 + qualityBonus).toFixed(4)),
        matchedTerms,
      };
    });

    scored.sort((a, b) => {
      if (b.combinedScore !== a.combinedScore) return b.combinedScore - a.combinedScore;
      if (b.exemplar.score !== a.exemplar.score) return b.exemplar.score - a.exemplar.score;
      return a.exemplar.id - b.exemplar.id;
    });

    const selected: RetrievalHit[] = [];
    const selectedIds = new Set<number>();
    const bookCounts = new Map<string, number>();

    const pickFrom = (pool: RetrievalHit[], enforceBookCap: boolean) => {
      for (const hit of pool) {
        if (selected.length >= k) break;
        if (selectedIds.has(hit.exemplar.id)) continue;
        const currentBookCount = bookCounts.get(hit.exemplar.book) ?? 0;
        if (enforceBookCap && currentBookCount >= maxPerBook) continue;
        selected.push(hit);
        selectedIds.add(hit.exemplar.id);
        bookCounts.set(hit.exemplar.book, currentBookCount + 1);
      }
    };

    const nonExcluded = scored.filter((h) => !excludeSet.has(h.exemplar.id));
    // Pass 1: Respect exclusions + book diversity cap (<= 2 per book)
    pickFrom(nonExcluded, true);
    // Pass 2: Relax book cap if needed while still respecting exclusions
    if (selected.length < k) pickFrom(nonExcluded, false);
    // Pass 3: Relax exclusions only if caller excluded nearly the entire corpus
    if (selected.length < k) pickFrom(scored, true);
    if (selected.length < k) pickFrom(scored, false);

    return selected;
  }
}

/** Optional runtime CSV override parser (UTF-8 / BOM, RFC-4180). */
export function parseExemplarsCsv(csvText: string): ArabicExemplar[] {
  const clean = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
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

  const header = (rows[0] ?? []).map((h) => h.trim());
  const out: ArabicExemplar[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const cols = rows[i];
    if (!cols || cols.every((c) => !c.trim())) continue;
    const rec: Record<string, string> = {};
    for (let j = 0; j < header.length; j += 1) {
      const key = header[j];
      if (key) rec[key] = (cols[j] ?? "").trim();
    }
    const quote = rec["النص_المقتبس"] ?? "";
    if (!quote || /[A-Za-z]/.test(quote)) continue;
    out.push({
      id: Number.parseInt(rec["المعرف"] || String(out.length + 1), 10),
      book: rec["الكتاب"] ?? "",
      author: rec["المؤلف"] ?? "",
      page: rec["الصفحة"] ?? "",
      domain: rec["المجال"] ?? "",
      topic: rec["الموضوع"] ?? "",
      wordCount: Number.parseInt(rec["عدد_الكلمات"] || "0", 10),
      score: Number.parseFloat(rec["التقييم"] || "90"),
      quote,
      evaluatorNote: rec["ملاحظة_المقيم"] ?? "",
    });
  }
  return out;
}

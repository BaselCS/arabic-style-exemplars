import fs from "node:fs";
import path from "node:path";
import bundledExemplars from "./exemplars.json";
import {
  ArabicExemplarBM25,
  parseExemplarsCsv,
  type ArabicExemplar,
  type RetrievalHit,
} from "./bm25.ts";

const EXEMPLAR_COUNT = 4;
const MAX_PER_BOOK = 2;
const BASELINE_EXEMPLAR_IDS = [6, 23] as const;

function selectBaselineExemplars(exemplars: readonly ArabicExemplar[]): ArabicExemplar[] {
  const byId = new Map(exemplars.map((ex) => [ex.id, ex]));
  const selected: ArabicExemplar[] = [];
  const selectedIds = new Set<number>();
  const usedBooks = new Set<string>();

  for (const id of BASELINE_EXEMPLAR_IDS) {
    const match = byId.get(id);
    if (match) {
      selected.push(match);
      selectedIds.add(match.id);
      usedBooks.add(match.book);
    }
  }

  if (selected.length < 2) {
    const ranked = [...exemplars].sort((a, b) => (b.score !== a.score ? b.score - a.score : a.id - b.id));
    for (const ex of ranked) {
      if (selected.length >= 2) break;
      if (selectedIds.has(ex.id) || usedBooks.has(ex.book)) continue;
      selected.push(ex);
      selectedIds.add(ex.id);
      usedBooks.add(ex.book);
    }
    for (const ex of ranked) {
      if (selected.length >= 2) break;
      if (selectedIds.has(ex.id)) continue;
      selected.push(ex);
      selectedIds.add(ex.id);
    }
  }

  return selected;
}

function buildStyleInstructions(baselines: readonly ArabicExemplar[]): string {
  const baselineBlocks = baselines
    .map(
      (ex, idx) =>
        `### مرجع ثابت ${idx + 1} [معرف #${ex.id} | ${ex.book} — ${ex.author}]\n> ${ex.quote}`,
    )
    .join("\n\n");

  return `# مهارة المحاكاة الأسلوبية بالاسترجاع (Arabic 4-Shot Style ICL — arXiv:2605.20626)

أداة \`retrieve_arabic_style_exemplars\` متاحة لك لاسترجاع **4 أمثلة** محققة من التراث العلمي العربي الرصين عبر خوارزمية \`BM25\` مطابقةً لموضوع الدرس.

## قواعد التشغيل الإلزامية (وكيل المعلم فقط)
1. **بوابة الاستدعاء المنفرد قبل أي صياغة (شرط صارم):** استدعِ \`retrieve_arabic_style_exemplars\` **كأول أداة منفردة في الدور** — **قبل** كتابة أي مسودة للشرح في التفكير (\`thinking\`)، و**قبل** استدعاء \`plan_init\` أو \`research\` أو توجيه شرح للمتعلم. لا تصغ نص الرد إلا **بعد** وصول الأمثلة الأربعة وقراءتها.
2. **توقيت الاستدعاء والاستئناف:** استدعِها مرةً واحدة عند مفتتح الجلسة التعليمية، أو عند تخطيط درس جديد، أو عند الانتقال إلى حقل معرفي مغاير، **وكذلك فورًا في أول رد داخل جلسة مستأنفة أو بعد ضغط السياق (\`compaction\`) إذا لم تظهر نتيجة الأداة في السجل المرئي لك**. لا تُكرّر استدعاءها في كل رد قصير ما دامت نتيجتها ماثلة في السجل.
3. **المحاكاة الأسلوبية لا المضمونية:** الأمثلة المسترجعة (والمثالان الثابتان أدناه) هي **مرجع السبك اللغوي (Style Anchor)** طوال الجلسة:
   - **حاكِ:** إيجاز العبارة العلمية، متانة السبك النحوي، الربط البرهاني والسببي (\`لأن، فإن، وإذا تقرر ذلك، ومن ثمّ، غير أن\`)، ودقة التمييز بين الحدّ والعرض.
   - **اجتنب:** نقل موضوع الأمثلة (كالبصريات أو النسبية أو الميكانيكا) إلى درس لا صلة له بها، واجتنب الغريب المهجور والسجع المتكلّف والإنشاء العاطفي، ولا تذكر للمتعلم أنك استدعيت أمثلة أو أداة أسلوبية.
4. **الفصل الذهني وضبط السلامة اللغوية:** ابنِ الحجة العلمية أو الرياضية أو البرمجية أولًا بدقة تامة، ثم اصبغها صامتًا بإيقاع الأمثلة مع الالتزام التام بالنبرة الجافة (\`Dry register\`) وسياسة القائمة البيضاء للألفاظ التقنية. قبل إخراج الرد، تحقّق من سلامة التركيب النحوي والعددي: لا تُعلن عددًا ثم تعدّ غيره داخل جملة اعتراضية مربكة، ولا تحشر فكرتين داخل شرطة اعتراضية واحدة، واضبط بالتشكيل الكلمات التي يلتبس معناها من دونه (مثل \`مُصدِر\` لا \`مُصدر\`).

## مرجع السبك الأساسي الدائم (مثالان ثابتان)
اعتمد هذين النصين مرجع سبك فوريًا دائمًا في كل دور — حتى قبل الاسترجاع أو بعد ضغط السياق — وتُكمّلهما أداة \`retrieve_arabic_style_exemplars\` بأربعة أمثلة مطابقة لموضوع الدرس عبر \`BM25\`:

${baselineBlocks}`;
}

interface RetrieveToolInput {
  topic: string;
  domain?: string;
  excludeIds?: number[];
}

interface MinimalPluginContext {
  dataDirectory: string;
  signal: AbortSignal;
  registerInstructions(contribution: { agents: readonly ("prober" | "teacher" | "practice")[]; text: string }): () => void;
  registerTools(contribution: {
    agents: readonly ("prober" | "teacher" | "practice")[];
    create: (context: { chatId: string; agent: "prober" | "teacher" | "practice" }) => Array<{
      name: string;
      label: string;
      description: string;
      executionMode?: "parallel" | "sequential";
      parameters: Record<string, unknown>;
      execute: (
        toolCallId: string,
        input: RetrieveToolInput,
        signal: AbortSignal,
      ) => Promise<{ content: Array<{ type: "text"; text: string }>; details: Record<string, unknown> }>;
    }>;
  }): () => void;
}

function loadCorpus(dataDirectory: string): { exemplars: ArabicExemplar[]; source: "custom-csv" | "bundled" } {
  const customPath = path.join(dataDirectory, "custom-exemplars.csv");
  try {
    if (fs.existsSync(customPath)) {
      const parsed = parseExemplarsCsv(fs.readFileSync(customPath, "utf-8"));
      if (parsed.length >= EXEMPLAR_COUNT) {
        return { exemplars: parsed, source: "custom-csv" };
      }
    }
  } catch {
    // Fall back cleanly to the verified bundled corpus.
  }
  return { exemplars: bundledExemplars as ArabicExemplar[], source: "bundled" };
}

function formatExemplarsForTeacher(hits: RetrievalHit[], input: RetrieveToolInput): string {
  const lines: string[] = [
    `## مراجع السبك اللغوي المسترجعة (${hits.length} أمثلة — BM25 لموضوع: «${input.topic}»${input.domain ? ` | التخصص: ${input.domain}` : ""})`,
    "استعمل هذه النصوص الأربعة مرجعًا للإيقاع والسبك البرهاني والوضوح العلمي فقط؛ لا تنقل مضمونها إلى غير موضعه، ولا تُشر إليها في خطابك للمتعلم:",
    "",
  ];

  hits.forEach((hit, index) => {
    const ex = hit.exemplar;
    lines.push(
      `### مثال ${index + 1} [معرف #${ex.id} | ${ex.book} — ${ex.author} | ${ex.domain}]`,
      `**الموضوع:** ${ex.topic}`,
      `> ${ex.quote}`,
      "",
    );
  });

  lines.push(
    "### خلاصة المحاكاة المطلوبة",
    "- اكتب الشرح القادم بجزالة هذه النصوص وربطها السببي المحكم، مع الحفاظ التام على النبرة الجافة ودقة المصطلح والقائمة البيضاء التقنية.",
  );

  return lines.join("\n");
}

export function activate(ctx: MinimalPluginContext): void {
  const { exemplars, source } = loadCorpus(ctx.dataDirectory);
  const retriever = new ArabicExemplarBM25(exemplars);
  const styleInstructions = buildStyleInstructions(selectBaselineExemplars(exemplars));

  ctx.registerInstructions({
    agents: ["teacher"],
    text: styleInstructions,
  });

  ctx.registerTools({
    agents: ["teacher"],
    create: (context) => [
      {
        name: "retrieve_arabic_style_exemplars",
        label: "Arabic Style Exemplars (BM25)",
        executionMode: "sequential",
        description:
          "Retrieve 4 domain-matched classical Arabic technical prose exemplars via BM25 to anchor the Teacher's linguistic style. Call ALONE first before drafting prose, plan_init, or research; also call on resumed or compacted sessions if absent from visible history.",
        parameters: {
          type: "object",
          properties: {
            topic: {
              type: "string",
              minLength: 1,
              maxLength: 300,
              description: "موضوع الدرس الحالي أو المفهوم المراد شرحه (بالعربية أو الإنجليزية).",
            },
            domain: {
              type: "string",
              maxLength: 120,
              description: "الحقل المعرفي العام اختياريًا (مثل: الرياضيات، تعلم الآلة، البرمجة، الفيزياء، المنطق).",
            },
            excludeIds: {
              type: "array",
              items: { type: "integer", minimum: 1 },
              maxItems: 26,
              description: "معرفات أمثلة سبق استرجاعها لتفادي التكرار عند تغيّر الموضوع.",
            },
          },
          required: ["topic"],
          additionalProperties: false,
        },
        execute: async (_toolCallId, input, signal) => {
          if (signal.aborted || ctx.signal.aborted) {
            throw new Error("arabic-style-exemplars tool call cancelled");
          }

          const hits = retriever.retrieve({
            topic: input.topic,
            domain: input.domain,
            k: EXEMPLAR_COUNT,
            maxPerBook: MAX_PER_BOOK,
            excludeIds: input.excludeIds,
          });

          return {
            content: [{ type: "text", text: formatExemplarsForTeacher(hits, input) }],
            details: {
              chatId: context.chatId,
              agent: context.agent,
              corpusSize: retriever.size,
              corpusSource: source,
              query: { topic: input.topic, domain: input.domain ?? null },
              count: hits.length,
              exemplars: hits.map((h) => ({
                id: h.exemplar.id,
                book: h.exemplar.book,
                author: h.exemplar.author,
                domain: h.exemplar.domain,
                topic: h.exemplar.topic,
                qualityScore: h.exemplar.score,
                bm25: h.bm25,
                matchedTerms: h.matchedTerms,
              })),
            },
          };
        },
      },
    ],
  });
}

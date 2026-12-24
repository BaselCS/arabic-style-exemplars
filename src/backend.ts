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

function buildStyleInstructions(): string {
  return `# مهارة انتقاء المصطلحات التقنية والهندسية (Arabic Technical Terminology Lookup)

تتوفر لك أداة \`retrieve_arabic_style_exemplars\` لاسترجاع **4 نصوص مرجعية** من التراث العلمي العربي عبر \`BM25\` عند الحاجة إلى **اختيار مصطلح تقني أو هندسي دقيق أو تحسين ترجمته العربية**.

## قواعد التشغيل (وكيل المعلم فقط)
1. **استدعاء عند الحاجة فقط (لا تستدعِها دون داعٍ):**
   - استدعِ \`retrieve_arabic_style_exemplars\` **فقط** عندما تحتاج فعليًا إلى انتقاء مصطلح تقني أو هندسي دقيق، أو صياغة صفة علمية موجزة بدل ترجمة حرفية ركيكة أو عبارة منفية مطوّلة، أو تفسير مفهوم تقني جديد في سياقه.
   - **لا تستدعِها** دون داعٍ في الردود العادية أو الترحيب أو الأسئلة القصيرة أو عندما تكون المصطلحات واضحة ومستقرة أصلًا، ولا تُكرّر استدعاءها ما دامت نتيجتها كافية في السجل المرئي.
2. **نطاق الأثر: اختيار المصطلحات فقط — لا تغيير التركيب اللغوي العام:**
   - وظيفة هذه المهارة محصورة في **انتقاء المصطلحات والألفاظ التقنية والهندسية الدقيقة وترتيب العبارة الهندسية المباشرة** لضمان أفضل ترجمة عربية سلسة ومفهومة.
   - **حافظ على التركيب اللغوي العام سلسًا وطبيعيًا:** لا تُعِد ترتيب الكلام العام، ولا تحوّل الجمل الشرحية أو الانتقالية إلى أسلوب تراثي متكلّف.
   - **مثال تطبيقي فارق:**
     - صياغة ركيكة (تُجنَّب): «فالنماذج اللغوية نماذج غير قادرة ولا تستطيع ولا تفهم» *(نفي مكرّر وترجمة حرفية ثقيلة وربط مفتعل)*.
     - صياغة محكمة وسلسة (مطلوبة): «النماذج اللغوية هي نماذج عاجزة، نسّاءة، جهولة» *(تركيب لغوي عام سلس وطبيعي، مع انتقاء ألفاظ دقيقة موجزة يسهل فهمها وتطبيقها)*.
3. **الاستفادة من السياق الكامل لتفسير المصطلح:**
   - عند النظر في النصوص المسترجعة (أو المعاجم في سياقها)، **لا مانع من أخذ السياق الكامل واستثماره لتفسير المصطلح وضبط حدوده الدقيقة**، بشرط أن يبقى أثر المراجع محصورًا في **دقة اختيار المصطلح وتفسيره** لا في تغيير بنية الكلام العام.
4. **ضوابط السلامة وعدم تسرّب المضمون:**
   - لا تنقل موضوع الأمثلة التراثية (كالبصريات أو النسبية أو الميكانيكا) إلى درس لا صلة له بها، واجتنب الغريب المهجور والسجع المتكلّف والإنشاء العاطفي، ولا تذكر للمتعلم أنك استدعيت أمثلة أو أداة.
   - التزم بالنبرة الجافة (\`Dry register\`) وسياسة القائمة البيضاء للألفاظ التقنية، واضبط بالتشكيل الكلمات التي يلتبس معناها من دونه (مثل \`مُصدِر\` لا \`مُصدر\`).`;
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
    `## مراجع انتقاء المصطلحات التقنية والهندسية (${hits.length} أمثلة — BM25 لموضوع: «${input.topic}»${input.domain ? ` | التخصص: ${input.domain}` : ""})`,
    "لك أن تأخذ السياق الكامل لهذه النصوص لفهم دقة المصطلح وتفسيره، لكن استخلص منها **انتقاء المصطلحات والألفاظ التقنية والهندسية الدقيقة فقط**؛ أبقِ التركيب اللغوي العام سلسًا وطبيعيًا، ولا تنقل مضمونها إلى غير موضعه، ولا تُشر إليها في خطابك للمتعلم:",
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
    "### خلاصة التوظيف المطلوب",
    "- **انتقِ المصطلح واللفظ الموجز الدقيق فقط** (مثل تحويل العبارات المنفية المترهلة كـ «غير قادرة ولا تستطيع ولا تفهم» إلى ألفاظ سلسة دقيقة كـ «عاجزة، نسّاءة، جهولة»)، ولا بأس باستيعاب السياق الكامل لتفسير المصطلح.",
    "- **لا تغيّر التركيب اللغوي العام** ولا تُعِد ترتيب الجمل الشرحية والانتقالية بأسلوب تراثي، مع الحفاظ التام على النبرة الجافة والقائمة البيضاء التقنية.",
  );

  return lines.join("\n");
}

export function activate(ctx: MinimalPluginContext): void {
  const { exemplars, source } = loadCorpus(ctx.dataDirectory);
  const retriever = new ArabicExemplarBM25(exemplars);
  const styleInstructions = buildStyleInstructions();

  ctx.registerInstructions({
    agents: ["teacher"],
    text: styleInstructions,
  });

  ctx.registerTools({
    agents: ["teacher"],
    create: (context) => [
      {
        name: "retrieve_arabic_style_exemplars",
        label: "Arabic Technical Terminology (BM25)",
        executionMode: "sequential",
        description:
          "On-demand lookup of 4 domain-matched classical Arabic scientific exemplars via BM25, used ONLY when selecting, translating, or tightening technical and engineering terminology (e.g., replacing verbose literal phrasing with crisp, accurate Arabic terms). Do NOT call routinely or without need; full context may be read to explain a term, but never alter general sentence structure or conversational flow.",
        parameters: {
          type: "object",
          properties: {
            topic: {
              type: "string",
              minLength: 1,
              maxLength: 300,
              description: "المصطلح التقني أو المفهوم الهندسي المراد اختيار لفظه العربي الدقيق أو تفسيره (بالعربية أو الإنجليزية).",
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

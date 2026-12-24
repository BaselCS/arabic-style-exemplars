import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const pluginRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distDir = path.join(pluginRoot, "dist");
const backend = require(path.join(distDir, "backend.cjs"));
const manifest = JSON.parse(fs.readFileSync(path.join(distDir, "manifest.json"), "utf-8"));
const exemplars = JSON.parse(fs.readFileSync(path.join(pluginRoot, "src", "exemplars.json"), "utf-8"));

function createHarness(dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "arabic-style-test-"))) {
  const controller = new AbortController();
  const instructions = [];
  const toolRegistrations = [];

  backend.activate({
    dataDirectory,
    signal: controller.signal,
    registerInstructions(entry) {
      instructions.push(entry);
      return () => {};
    },
    registerTools(entry) {
      toolRegistrations.push(entry);
      return () => {};
    },
  });

  const teacherTools = toolRegistrations.flatMap((r) =>
    r.agents.includes("teacher") ? r.create({ chatId: "test-chat", agent: "teacher" }) : [],
  );
  const tool = teacherTools.find((t) => t.name === "retrieve_arabic_style_exemplars");
  return { instructions, toolRegistrations, tool, controller, dataDirectory };
}

describe("arabic-style-exemplars plugin contract", () => {
  it("ships valid manifest and 30 pure-Arabic verified exemplars", () => {
    assert.equal(manifest.apiVersion, 1);
    assert.equal(manifest.id, "arabic-style-exemplars");
    assert.equal(manifest.backend, "backend.cjs");
    assert.equal(exemplars.length, 30);
    for (const ex of exemplars) {
      assert.ok(ex.quote.length > 0, `empty quote for #${ex.id}`);
      assert.ok(!/[A-Za-z]/.test(ex.quote), `Latin char leaked in #${ex.id}`);
      assert.ok(ex.score >= 90, `score < 90 in #${ex.id}`);
    }
  });

  it("targets teacher agent ONLY (never prober or practice)", () => {
    const { instructions, toolRegistrations, tool } = createHarness();
    assert.equal(instructions.length, 1);
    assert.deepEqual(instructions[0].agents, ["teacher"]);
    assert.match(instructions[0].text, /retrieve_arabic_style_exemplars/);
    assert.match(instructions[0].text, /استدعاء عند الحاجة فقط/);
    assert.match(instructions[0].text, /المصطلحات والألفاظ التقنية والهندسية/);
    assert.match(instructions[0].text, /لا تُعِد ترتيب الكلام العام/);
    assert.match(instructions[0].text, /أخذ السياق الكامل/);
    assert.match(instructions[0].text, /عاجزة، نسّاءة، جهولة/);
    assert.doesNotMatch(instructions[0].text, /### مرجع ثابت/);
    assert.doesNotMatch(instructions[0].text, /كأول أداة منفردة/);
    assert.equal(toolRegistrations.length, 1);
    assert.deepEqual(toolRegistrations[0].agents, ["teacher"]);
    assert.ok(tool, "retrieve_arabic_style_exemplars tool must be registered");
    assert.equal(tool.executionMode, "sequential");
  });

  it("retrieves exactly 4 diverse domain-matched exemplars across varied STEM/CS topics", async () => {
    const { tool } = createHarness();
    const cases = [
      { topic: "التحويلات الخطية والمصفوفات وتغيير الإحداثيات", domain: "الرياضيات" },
      { topic: "طاقة الحركة وطاقة الوضع وسرعة الضوء في النسبية", domain: "الفيزياء" },
      { topic: "البرمجة غير المتزامنة FastAPI async event loop", domain: "البرمجة" },
      { topic: "فرط التخصيص والتعميم والاستدلال الإحصائي في تعلم الآلة", domain: "تعلم الآلة" },
      { topic: "الفرق بين البرهان الجدلي والمغالطة المنطقية", domain: "المنطق" },
      { topic: "انكسار الضوء وتشكل المخروط البصري", domain: "البصريات" },
    ];

    for (const c of cases) {
      const res = await tool.execute("call-1", c, new AbortController().signal);
      assert.equal(res.details.count, 4, `expected 4 exemplars for ${c.topic}`);
      assert.equal(res.details.exemplars.length, 4);
      assert.equal(res.details.corpusSize, 30);

      // Verify source diversity: max 2 exemplars from any single book
      const perBook = new Map();
      for (const item of res.details.exemplars) {
        perBook.set(item.book, (perBook.get(item.book) ?? 0) + 1);
      }
      for (const [book, count] of perBook.entries()) {
        assert.ok(count <= 2, `book "${book}" exceeded diversity cap (${count}) for "${c.topic}"`);
      }

      // Formatted output includes all 4 numbered examples and anti-bleed instruction
      const text = res.content[0].text;
      assert.match(text, /### مثال 1/);
      assert.match(text, /### مثال 2/);
      assert.match(text, /### مثال 3/);
      assert.match(text, /### مثال 4/);
      assert.match(text, /لا تنقل مضمونها/);
      assert.match(text, /السياق الكامل/);
      assert.match(text, /لا تغيّر التركيب اللغوي العام/);
    }

    // Domain relevance spot-checks:
    const mathRes = await tool.execute(
      "call-math",
      { topic: "استقلال المسافة عن الإحداثيات والفضاء رباعي الأبعاد", domain: "الرياضيات" },
      new AbortController().signal,
    );
    const mathIds = mathRes.details.exemplars.map((e) => e.id);
    assert.ok(mathIds.includes(2) || mathIds.includes(3), `expected Relativity geometry quotes (#2/#3), got ${mathIds}`);

    const logicRes = await tool.execute(
      "call-logic",
      { topic: "المغالطة السفسطائية والجدل في المنطق", domain: "المنطق" },
      new AbortController().signal,
    );
    const logicIds = logicRes.details.exemplars.map((e) => e.id);
    assert.ok(logicIds.includes(7), `expected Ibn Khaldun logic quote (#7), got ${logicIds}`);

    const energyRes = await tool.execute(
      "call-energy",
      { topic: "طاقة الحركة وطاقة الجهد في الميكانيكا", domain: "الفيزياء" },
      new AbortController().signal,
    );
    const energyIds = energyRes.details.exemplars.map((e) => e.id);
    assert.ok(energyIds.includes(6), `expected Atom mechanics quote (#6), got ${energyIds}`);

    // Software/systems engineering ("هندسة البرمجيات") must NOT trigger Euclidean geometry bridge
    const tracingRes = await tool.execute(
      "call-tracing",
      {
        topic: "تتبع التنفيذ (Execution Tracing) وبنية السجل والقياس في أنظمة الوكلاء",
        domain: "هندسة البرمجيات والأنظمة",
      },
      new AbortController().signal,
    );
    const tracingMatched = tracingRes.details.exemplars.flatMap((e) => e.matchedTerms);
    assert.ok(
      !tracingMatched.includes("يثاغورس") && !tracingMatched.includes("احداثي"),
      `geometry bridge leaked into software engineering query: ${tracingMatched}`,
    );
    const tracingIds = tracingRes.details.exemplars.map((e) => e.id);
    assert.ok(tracingIds.includes(7), `expected Ibn Khaldun logic/systems quote (#7), got ${tracingIds}`);
  });

  it("supports excludeIds for topic pivots without repetition", async () => {
    const { tool } = createHarness();
    const first = await tool.execute(
      "call-a",
      { topic: "تعلم الآلة والاستدلال", domain: "تعلم الآلة" },
      new AbortController().signal,
    );
    const firstIds = first.details.exemplars.map((e) => e.id);
    const second = await tool.execute(
      "call-b",
      { topic: "تعلم الآلة والاستدلال", domain: "تعلم الآلة", excludeIds: firstIds },
      new AbortController().signal,
    );
    const secondIds = second.details.exemplars.map((e) => e.id);
    assert.equal(secondIds.length, 4);
    for (const id of secondIds) {
      assert.ok(!firstIds.includes(id), `excluded id #${id} reappeared`);
    }
  });

  it("honors abort signal cleanly", async () => {
    const { tool } = createHarness();
    const ac = new AbortController();
    ac.abort();
    await assert.rejects(
      () => tool.execute("call-abort", { topic: "الرياضيات" }, ac.signal),
      /cancelled/,
    );
  });
});

import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { createFauxCore, fauxAssistantMessage, fauxToolCall } from "@earendil-works/pi-ai";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lh-arabic-style-e2e-"));
const data = path.join(tmp, "data");
process.env.LH_DATA_DIR = data;
process.env.LH_AUTH_FILE = path.join(tmp, "auth.json");
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { createPluginHost } = await import("../../../../src/server/plugin-host.ts");
const { createTeacherAgent } = await import("../../../../src/agent/teacher-agent.ts");
const { chatStore } = await import("../../../../src/store/chats.ts");

test("arabic-style-exemplars loads in real LearnHarness plugin host and runs for teacher only", async (t) => {
  const pluginsDir = path.join(data, "plugins");
  fs.mkdirSync(pluginsDir, { recursive: true });
  fs.cpSync(
    path.resolve(import.meta.dirname, "..", "dist"),
    path.join(pluginsDir, "arabic-style-exemplars", "dist"),
    { recursive: true },
  );

  const faux = createFauxCore({});
  faux.setResponses([
    fauxAssistantMessage(
      [
        fauxToolCall(
          "retrieve_arabic_style_exemplars",
          { topic: "المصفوفات والتحويلات الخطية", domain: "الرياضيات" },
          { id: "style_call_1" },
        ),
      ],
      { stopReason: "toolUse" },
    ),
    fauxAssistantMessage(
      "إذا تقرر أن التحويل الخطي يحفظ الجمع والضرب القياسي، فإن المصفوفة تمثيله العددي في أساس معلوم.",
    ),
  ]);

  const host = createPluginHost({
    directory: pluginsDir,
    appVersion: "0.6.1",
    createServices: () => ({
      learning: { directory: data } as never,
      inference: {} as never,
      agents: { dispose: async () => {} } as never,
      workers: {} as never,
      createBackgroundTool: () => {
        throw new Error("not used");
      },
    }),
  });
  t.after(() => host.dispose());

  await host.initialize();
  await host.setEnabled("arabic-style-exemplars", true);

  const pkg = host.list().find((p) => p.manifest?.id === "arabic-style-exemplars");
  assert.equal(pkg?.status, "active", JSON.stringify(host.list()));
  assert.equal(pkg?.error, undefined);

  const chat = chatStore.createChat("Arabic style E2E proof");
  const teacher = createTeacherAgent(undefined, {
    chatId: chat.id,
    engine: { model: faux.getModel(), streamFn: faux.streamSimple },
    pluginContributions: host.agentContributions,
  });

  // Teacher receives both instructions and tool
  assert.match(teacher.state.systemPrompt, /retrieve_arabic_style_exemplars/);
  assert.ok(
    teacher.state.tools.some((tool) => tool.name === "retrieve_arabic_style_exemplars"),
    "teacher must receive retrieve_arabic_style_exemplars tool",
  );

  // Prober & Practice receive neither
  const proberContrib = host.agentContributions({ chatId: chat.id, agent: "prober" }, []);
  const practiceContrib = host.agentContributions({ chatId: chat.id, agent: "practice" }, []);
  assert.equal(proberContrib.instructions.length, 0);
  assert.equal(proberContrib.tools.length, 0);
  assert.equal(practiceContrib.instructions.length, 0);
  assert.equal(practiceContrib.tools.length, 0);

  // Run an actual simulated teacher turn invoking the tool
  await teacher.prompt("اشرح لي التحويلات الخطية.");
  const toolResult = teacher.state.messages.find(
    (m) => m.role === "toolResult" && m.toolName === "retrieve_arabic_style_exemplars",
  ) as { details: { count: number; exemplars: Array<{ id: number; book: string; bm25: number }> }; content: Array<{ text: string }> } | undefined;

  assert.ok(toolResult, "toolResult must be stored in native teacher transcript");
  assert.equal(toolResult.details.count, 4);
  assert.match(toolResult.content[0]?.text ?? "", /### مثال 1/);
  assert.match(toolResult.content[0]?.text ?? "", /### مثال 4/);
});

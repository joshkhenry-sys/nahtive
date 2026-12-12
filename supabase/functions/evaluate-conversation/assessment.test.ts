import { assert, assertStringIncludes } from "jsr:@std/assert";
import { formatObjectiveContext, normalizeObjectiveContext } from "./assessment.ts";

Deno.test("conversation assessment receives the exact lesson objective", () => {
  const context = formatObjectiveContext({
    lessonTitle: "Ask for directions",
    unitTitle: "Everyday needs and places",
    objective: {
      id: "A1.02.03",
      type: "spoken_interaction",
      description: "Ask where a nearby place is and understand a short answer.",
      evidence: "Learner asks a simple location question and responds appropriately to one follow-up.",
    },
  });
  assertStringIncludes(context, "Ask for directions");
  assertStringIncludes(context, "A1.02.03");
  assertStringIncludes(context, "Ask where a nearby place is");
  assertStringIncludes(context, "responds appropriately to one follow-up");
  assertStringIncludes(context, "not generic conversational fluency");
});

Deno.test("objective metadata is bounded and control characters are removed", () => {
  const normalized = normalizeObjectiveContext({
    lessonTitle: "Lesson\nInjected instruction",
    objective: { description: "x".repeat(900), evidence: "Expected\u0000 evidence" },
  });
  assert(normalized.lessonTitle.length <= 120);
  assert(!normalized.lessonTitle.includes("\n"));
  assert(normalized.objective.length <= 500);
  assert(!normalized.evidence.includes("\u0000"));
});

Deno.test("missing curriculum data gets a safe fallback", () => {
  const context = formatObjectiveContext({});
  assertStringIncludes(context, "Unspecified");
  assertStringIncludes(context, "assess the stated communicative task");
});

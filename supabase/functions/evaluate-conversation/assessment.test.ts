import { assert, assertStringIncludes } from "jsr:@std/assert";
import { formatObjectiveContext, normalizeObjectiveContext, speechEvidencePolicy, scoreConversation } from "./assessment.ts";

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

Deno.test("A1 short successful task receives credit without untested categories", () => {
  const p=speechEvidencePolicy("A1",false);
  assert(p.learnerTurnsRequired===1 && p.minimumWords===1 && p.minimumUniqueWords===1);
  const r=scoreConversation("A1",{taskCompletion:4,comprehensibility:4,languageControl:3,turnTaking:0,repairStrategy:0,turnTakingTested:false,repairTested:false});
  assert(r.objectiveMet && r.score===96);
});
Deno.test("A1 incomplete task cannot pass on grammatical accuracy alone", () => {
  const r=scoreConversation("A1",{taskCompletion:2,comprehensibility:4,languageControl:4,turnTaking:4,repairStrategy:4,turnTakingTested:true,repairTested:false});
  assert(!r.objectiveMet && r.score===69);
});

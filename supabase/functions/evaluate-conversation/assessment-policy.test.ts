import {
  getConversationEvidenceRequirements,
  hasSufficientConversationEvidence,
} from "./assessment-policy.ts";
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("A1 accepts one meaningful spoken response without a word-count penalty", () => {
  assertEquals(getConversationEvidenceRequirements("A1"), {
    learnerTurns: 1,
    minimumWords: 1,
    minimumUniqueWords: 1,
  });
  assertEquals(hasSufficientConversationEvidence("A1", 1, ["Ana"]), true);
});

Deno.test("A1 still requires actual microphone transcript evidence", () => {
  assertEquals(hasSufficientConversationEvidence("A1", 0, []), false);
});

Deno.test("A2 requires two learner turns and a little connected language", () => {
  assertEquals(getConversationEvidenceRequirements("A2"), {
    learnerTurns: 2,
    minimumWords: 5,
    minimumUniqueWords: 3,
  });
  assertEquals(hasSufficientConversationEvidence("A2", 2, ["Sí", "puedo", "el", "viernes", "por", "la", "tarde"]), true);
  assertEquals(hasSufficientConversationEvidence("A2", 1, ["Sí", "puedo", "el", "viernes", "por", "la", "tarde"]), false);
});

Deno.test("B1 through C2 require three turns and progressively independent evidence", () => {
  for (const level of ["B1", "B2", "C1", "C2"] as const) {
    assertEquals(getConversationEvidenceRequirements(level), {
      learnerTurns: 3,
      minimumWords: 9,
      minimumUniqueWords: 4,
    });
    assertEquals(hasSufficientConversationEvidence(level, 3, [
      "Bueno", "podemos", "hacerlo", "mañana", "si", "te", "parece", "mejor", "así",
    ]), true);
  }
});

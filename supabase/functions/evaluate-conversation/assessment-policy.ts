export type CEFRLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export type ConversationEvidenceRequirements = {
  learnerTurns: number;
  minimumWords: number;
  minimumUniqueWords: number;
};

/**
 * Evidence floors are intentionally light at A1: a single meaningful word
 * can complete a beginner task. The evaluator judges relevance and task
 * completion; raw length is never used as a proxy for proficiency.
 */
export function getConversationEvidenceRequirements(
  level: CEFRLevel,
): ConversationEvidenceRequirements {
  if (level === "A1") {
    return { learnerTurns: 1, minimumWords: 1, minimumUniqueWords: 1 };
  }
  if (level === "A2") {
    return { learnerTurns: 2, minimumWords: 5, minimumUniqueWords: 3 };
  }
  return { learnerTurns: 3, minimumWords: 9, minimumUniqueWords: 4 };
}

export function hasSufficientConversationEvidence(
  level: CEFRLevel,
  learnerTurns: number,
  spokenWords: string[],
): boolean {
  const requirements = getConversationEvidenceRequirements(level);
  const uniqueWords = new Set(
    spokenWords
      .map((word) => word.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""))
      .filter((word) => word.length > 1),
  );
  return learnerTurns >= requirements.learnerTurns &&
    spokenWords.length >= requirements.minimumWords &&
    uniqueWords.size >= requirements.minimumUniqueWords;
}

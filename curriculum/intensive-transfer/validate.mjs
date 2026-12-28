import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const THREADS = ["plans", "services"];
const normalize = s => String(s ?? "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const present = s => typeof s === "string" && s.trim().length > 0;

/** Content checks, not proficiency validation. */
export function validateBank(bank, knownUnits) {
  const errors = [];
  if (bank?.version !== 1 || bank?.releaseStatus !== "draft" || !Array.isArray(bank?.checkpoints)) return ["Invalid draft bank contract"];
  const ids = new Set();
  for (const c of bank.checkpoints) {
    const fail = msg => errors.push(c.id + ": " + msg);
    if (ids.has(c.id)) fail("duplicate ID");
    ids.add(c.id);
    const index = LEVELS.indexOf(c.level);
    if (index < 0 || !THREADS.includes(c.thread)) { fail("unknown level/thread"); continue; }
    if (c.id !== c.level + "-IM-" + c.thread.toUpperCase() + "-01") fail("unexpected stable ID");
    const prior = index === 0 ? null : LEVELS[index - 1] + "-IM-" + c.thread.toUpperCase() + "-01";
    if (c.prerequisiteCheckpointId !== prior) fail("broken progression link");
    if (c.status !== "draft_native_review_required") fail("native review gate");
    if (![c.title,c.outcome,c.speaking?.goalEn,c.speaking?.partnerFollowUpEs,c.speaking?.transferGoalEn,c.writing?.goalEn].every(present)) fail("missing task");
    if (!Array.isArray(c.unitIds) || !c.unitIds.length || !c.unitIds.every(u => u.startsWith(c.level+"-U") && (!knownUnits || knownUnits.has(u)))) fail("invalid curriculum unit link");
    if (!Array.isArray(c.practiceLanguage) || c.practiceLanguage.length < 3 || !c.practiceLanguage.every(present)) fail("missing practice-language targets");
    if (normalize(c.listening?.sourceEs) === normalize(c.reading?.sourceEs)) fail("reused source");
    for (const [name,evidenceType] of [["listening","unaided_reception"],["reading","independent_reading"]]) {
      const q = c[name];
      if (!q || ![q.sourceEs,q.questionEn,q.correct].every(present) || !Array.isArray(q.options) || q.options.length !== 3 || !q.options.every(present) || new Set(q.options.map(normalize)).size !== 3 || !q.options.includes(q.correct) || q.evidenceType !== evidenceType) fail("invalid " + name);
    }
    if (c.speaking?.evidenceType !== "independent_interaction" || c.writing?.evidenceType !== "independent_writing") fail("missing independent evidence classification");
    if (!Array.isArray(c.observableCriteria) || c.observableCriteria.length < 3 || !c.observableCriteria.every((v,i) => v.id === "task-"+(i+1) && present(v.description))) fail("invalid observable criteria");
  }
  for (const level of LEVELS) for (const thread of THREADS) {
    const items = bank.checkpoints.filter(c => c.level === level && c.thread === thread);
    if (items.length !== 1) errors.push(level + "/" + thread + ": expected exactly one pilot");
    for (const c of items) if (c.prerequisiteCheckpointId && !ids.has(c.prerequisiteCheckpointId)) errors.push(c.id + ": predecessor missing");
  }
  return errors;
}

/** Evidence eligibility only; does not compute a CEFR grade or use transcript artifacts as errors. */
export function classifyEvidence({ attempted, assisted, technicalFailure, sourceAvailable, firstIndependentAttempt }) {
  if (technicalFailure || sourceAvailable !== true) return "unobservable";
  if (attempted !== true) return "not_attempted";
  if (assisted !== false || firstIndependentAttempt !== true) return "practice_only";
  return "eligible_for_review";
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const bank = JSON.parse(fs.readFileSync(new URL("./checkpoints.json",import.meta.url),"utf8"));
  const errors = validateBank(bank);
  if (errors.length) { console.error(errors.join("\n")); process.exitCode = 1; }
  else console.log("Passed structural validation: "+bank.checkpoints.length+" draft checkpoints");
}

import { getCEFRScope, validateCEFRScope } from "./cefr-curriculum-scope.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const units = [
  "A1.01","A1.02","A1.03","A1.04",
  "A2.01","A2.02","A2.03","A2.04",
  "B1.01","B1.02","B1.03","B1.04",
  "B2.01","B2.02","B2.03","B2.04",
  "C1.01","C1.02","C1.03","C1.04",
  "C2.01","C2.02","C2.03","C2.04"
];

Deno.test("all 24 curriculum units and 96 objectives resolve to a CEFR scope", () => {
  let objectiveCount = 0;
  for (const code of units) {
    const level = code.slice(0, 2);
    for (let objectiveNumber = 1; objectiveNumber <= 4; objectiveNumber++) {
      const objectiveId = code.slice(0, 2) + "-U" + Number(code.slice(3)).toString().padStart(2, "0") + "-OBJ" + objectiveNumber;
      const scope = getCEFRScope(level, { code }, { id: objectiveId, type: "listening", objective: "Test objective", evidence: "Test evidence" });
      assert(scope !== null, `Missing CEFR scope for ${code}`);
      assert(scope.unitCode === code, `Wrong unit mapping for ${code}`);
      assert(scope.assignmentValid, `Objective ${objectiveId} should match ${code}`);
      objectiveCount++;
    }
  }
  assert(objectiveCount === 96, "Expected exactly 96 curriculum objective mappings");
});

Deno.test("CEFR bands preserve intentionally shorter A2 listening and broader higher-level review bands", () => {
  const levels = ["A1","A2","B1","B2","C1","C2"];
  const listening: number[] = [];
  const response: number[] = [];
  for (const level of levels) {
    const scope = getCEFRScope(level, { code: level + ".01" }, { id: level + "-U01-OBJ1" });
    assert(scope !== null, `Missing level profile for ${level}`);
    listening.push(scope.listeningReviewWords);
    response.push(scope.responseReviewWords);
  }
  // The A2 difficulty calibration intentionally shortened its listening review
  // band (commit a94c720) without lowering the independent response band.
  assert(listening[0] === 48, "Preserve the A1 listening review threshold");
  assert(listening[1] === 40, "Preserve the intentionally shorter A2 listening threshold");
  assert(response[1] === 16, "Preserve the calibrated A2 independent response threshold");
  assert(listening[2] > Math.max(listening[0], listening[1]), "B1 listening must exceed both beginner bands");
  for (let i = 3; i < levels.length; i++) {
    assert(listening[i] > listening[i - 1], "Higher-level listening review bands must rise");
  }
  for (let i = 1; i < levels.length; i++) {
    assert(response[i] > response[i - 1], "Independent response review bands must rise by level");
  }
});

Deno.test("A2 review band detects excessive listening and independent response", () => {
  const scope = getCEFRScope("A2", { code: "A2.01" }, { id: "A2-U01-OBJ1" });
  const lesson = {level:"A2", blindListening:{promptEs:Array(81).fill("palabra").join(" ")}, opiScenario:{targetEs:Array(33).fill("palabra").join(" ")}};
  const errors = validateCEFRScope(lesson, scope);
  assert(errors.length === 2, "Both calibrated A2 severe overruns must be flagged");
});

Deno.test("scope guard rejects severe listening and target-response overruns", () => {
  const scope = getCEFRScope("A1", { code: "A1.02" }, { id: "A1-U02-OBJ1" });
  const lesson = {
    level: "A1",
    blindListening: { promptEs: Array(100).fill("palabra").join(" ") },
    opiScenario: { targetEs: Array(30).fill("palabra").join(" ") }
  };
  const errors = validateCEFRScope(lesson, scope);
  assert(errors.length === 2, "Both severe overruns should be flagged");
});

Deno.test("scope guard rejects a mismatched lesson level", () => {
  const scope = getCEFRScope("B1", { code: "B1.03" }, { id: "B1-U03-OBJ2" });
  const errors = validateCEFRScope({ level: "A2" }, scope);
  assert(errors.some(error => error.includes("does not match")), "Mismatched CEFR level must be rejected");
});

Deno.test("unknown units do not receive guessed constraints", () => {
  assert(getCEFRScope("A2", { code: "A2.99" }, { id: "A2-U99-OBJ1" }) === null, "Unknown unit must not receive guessed scope");
  assert(getCEFRScope("A3", { code: "A3.01" }, {}) === null, "Unknown level must not receive guessed scope");
});

Deno.test("scope guard rejects mismatched unit and objective identifiers", () => {
  const scope = getCEFRScope("A2", { code: "A2.01" }, { id: "B1-U01-OBJ1" });
  const errors = validateCEFRScope({ level: "A2" }, scope);
  assert(errors.some(error => error.includes("identifiers do not match")), "Mismatched objective ID must be rejected");
});

Deno.test("scope guard rejects a unit from a different selected level", () => {
  const scope = getCEFRScope("A1", { code: "A2.01" }, { id: "A2-U01-OBJ1" });
  const errors = validateCEFRScope({ level: "A1" }, scope);
  assert(errors.some(error => error.includes("identifiers do not match")), "Mismatched unit level must be rejected");
});

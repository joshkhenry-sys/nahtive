import { getCEFRScope, validateCEFRScope, getProgressionBand, validateProgressionBand } from "./cefr-curriculum-scope.ts";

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

Deno.test("each CEFR level has progressively broader listening and response review bands", () => {
  const levels = ["A1","A2","B1","B2","C1","C2"];
  const listening: number[] = [];
  const response: number[] = [];
  for (const level of levels) {
    const scope = getCEFRScope(level, { code: level + ".01" }, { id: level + "-U01-OBJ1" });
    assert(scope !== null, `Missing level profile for ${level}`);
    listening.push(scope.listeningReviewWords);
    response.push(scope.responseReviewWords);
  }
  for (let i = 1; i < levels.length; i++) {
    assert(listening[i] > listening[i - 1], "Listening review bands must rise by level");
    assert(response[i] > response[i - 1], "Independent response review bands must rise by level");
  }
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

Deno.test("all advanced units have entry or developing progression guardrails", () => {
  for (const level of ["B2","C1","C2"]) {
    for (let unit = 1; unit <= 12; unit++) {
      const u = String(unit).padStart(2,"0");
      for (let step = 1; step <= 6; step++) {
        const band = getProgressionBand(level,{code:level+"."+u},{id:level+"-U"+u+"-OBJ"+step});
        assert(band !== null, "Missing advanced band");
        assert(band.band === level+(unit===1 && step<=2 ? "_entry_bridge" : "_developing"), "Incorrect band");
        const words=(n:number)=>Array(n).fill("palabra").join(" ");
        const lesson={blindListening:{promptEs:words(band.listeningWords)},chunkDrill:{shadowEs:words(band.shadowWords)},opiScenario:{targetEs:words(band.responseWords)}};
        assert(validateProgressionBand(lesson,band).length===0,"At-limit models should pass");
        lesson.blindListening.promptEs=words(band.listeningWords+1);
        lesson.chunkDrill.shadowEs=words(band.shadowWords+1);
        lesson.opiScenario.targetEs=words(band.responseWords+1);
        assert(validateProgressionBand(lesson,band).length===3,"All overruns must fail");
      }
    }
  }
});
Deno.test("advanced phase7 grammar requires meaningful modeled transfer", () => {
  for (const [level,unit,step] of [["B1","08","3"],["B2","01","3"],["C1","01","4"],["C2","02","4"]]) {
    const scope=getCEFRScope(level,{code:level+"."+unit},{id:level+"-U"+unit+"-OBJ"+step},true);
    assert(scope?.assignmentValid && scope.objectiveType==="grammar","Expected real grammar objective");
    const completion={activityType:"completion",baseEs:"Si ___ tiempo",correct:"Si tengo tiempo",cueEn:"Complete the phrase"};
    const transform={activityType:"transform",baseEs:"Si tengo tiempo, iré.",correct:"Si tuviera tiempo, iría.",cueEn:"Make it hypothetical."};
    assert(validateCEFRScope({level,patternDrill:completion,patternPractice:completion},scope).some(e=>e.includes("modeled transformation")),"Completion alone must fail");
    assert(validateCEFRScope({level,patternDrill:completion,patternPractice:transform},scope).length===0,"Meaningful transform should pass");
    for(const bad of [{...transform,baseEs:"Si ___ tiempo"},{...transform,correct:transform.baseEs},{...transform,baseEs:""},{...transform,correct:""}])
      assert(validateCEFRScope({level,patternDrill:completion,patternPractice:bad},scope).some(e=>e.includes("modeled transformation")),"Invalid transform must fail");
  }
});

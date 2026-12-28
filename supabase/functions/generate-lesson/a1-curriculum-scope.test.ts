import { getA1Scope, validateA1Scope } from "./a1-curriculum-scope.ts";
import { PHASE7_FOUNDATION } from "./phase7-foundation.ts";
import { PHASE2_UNITS } from "./phase2-curriculum.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sampleLesson(overrides: Record<string, unknown> = {}) {
  return {
    blindListening: { promptEs: "Hola. Me llamo Ana." },
    chunkDrill: { chunkEs: "Me llamo Ana.", shadowEs: "Me llamo Ana." },
    patternDrill: { baseEs: "Me llamo Ana.", correct: "Me llamo Ana.", options: ["Me llamo Ana.", "Hola, Ana."] },
    assemble: { targetEs: "Me llamo Ana.", tiles: ["Ana", "llamo", "Me", "."] },
    opiScenario: { targetEs: "Me llamo Ana.", acceptedResponses: ["Soy Ana."] },
    ...overrides
  };
}

Deno.test("A1 first-name scope accepts short taught name language", () => {
  const scope = getA1Scope("A1", { id: "A1-U01-OBJ1" });
  assert(scope?.code === "A1.01.01", "first A1 objective should resolve to the name lesson");
  assert(validateA1Scope(sampleLesson(), scope).length === 0, "taught name phrases should pass");
});

Deno.test("A1 first-name scope rejects origin and age structures", () => {
  const scope = getA1Scope("A1", { id: "A1-U01-OBJ1" });
  const lesson = sampleLesson({
    blindListening: { promptEs: "Hola. Soy de Denver." },
    opiScenario: { targetEs: "Tengo 25 años.", acceptedResponses: ["Tengo 30 años."] }
  });
  assert(validateA1Scope(lesson, scope).length >= 2, "origin and age language must be rejected in lesson one");
});

Deno.test("A1 origin lesson permits soy de but rejects age", () => {
  const scope = getA1Scope("A1", { id: "A1-U01-OBJ2" });
  const lesson = sampleLesson({ opiScenario: { targetEs: "Soy de Denver.", acceptedResponses: ["Soy de México."] } });
  assert(validateA1Scope(lesson, scope).length === 0, "origin response should pass");
  lesson.opiScenario.targetEs = "Tengo 25 años.";
  assert(validateA1Scope(lesson, scope).length > 0, "age response must fail");
});

Deno.test("A1 age lesson permits tengo años but rejects gustar", () => {
  const scope = getA1Scope("A1", { id: "A1-U01-OBJ3" });
  const lesson = sampleLesson({ patternPractice: { activityType: "transform", baseEs: "Tengo dieciocho años.", cueEn: "Change the age to twenty.", correct: "Tengo veinte años." }, opiScenario: { targetEs: "Tengo veinte años.", acceptedResponses: ["Tengo dieciocho años."] } });
  assert(validateA1Scope(lesson, scope).length === 0, "age expression should pass");
  lesson.chunkDrill.chunkEs = "Me gusta el rock.";
  assert(validateA1Scope(lesson, scope).length > 0, "untaught gustar must fail");
});

Deno.test("A1 scope is not applied to other levels or unknown objectives", () => {
  assert(getA1Scope("A2", { id: "A1-U01-OBJ1" }) === null, "A2 must not receive A1 constraints");
  assert(getA1Scope("A1", { id: "unknown" }) === null, "unknown objectives must not receive a guessed scope");
});

Deno.test("Every canonical A1 objective has specialized scope", () => {
  const all = {...PHASE7_FOUNDATION, ...Object.fromEntries(Object.entries(PHASE2_UNITS).map(([k,v]) => [k,v.objectives]))};
  const entries = Object.entries(all).filter(([k]) => k.startsWith("A1.")).flatMap(([,v]) => Object.entries(v));
  assert(entries.length === 64, "Expected 64 A1 objectives");
  for (const [id,obj] of entries) {
    const scope = getA1Scope("A1",{id});
    assert(scope?.objectiveType === obj.type, "Missing or incorrect objective scope: "+id);
    if (obj.type === "grammar") {
      const incomplete = {patternDrill:{activityType:"completion"},patternPractice:{activityType:"completion"}};
      assert(validateA1Scope(incomplete,scope).some(e => e.includes("single-change")), "Two fill-ins should fail: "+id);
      const disguised = {patternPractice:{activityType:"transform",baseEs:"Tengo ____ años.",correct:"Tengo veinte años.",cueEn:"Say twenty."}};
      assert(validateA1Scope(disguised,scope).some(e => e.includes("single-change")), "Disguised transform should fail: "+id);
    }
  }
});

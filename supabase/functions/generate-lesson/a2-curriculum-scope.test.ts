import { getA2Scope, validateA2Scope } from "./a2-curriculum-scope.ts";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function sampleLesson(overrides: Record<string, unknown> = {}) {
  return {
    blindListening: { promptEs: "¿Quieres quedar el viernes? Sí, pero el viernes no puedo. ¿Y el sábado? Perfecto." },
    chunkDrill: { chunkEs: "¿Quieres quedar?", shadowEs: "¿Quieres quedar el viernes?" },
    patternDrill: { baseEs: "Quedamos el viernes.", correct: "Quedamos el sábado.", options: ["Quedamos el sábado.", "Quedamos el viernes."] },
    assemble: { targetEs: "Quedamos el sábado.", tiles: ["sábado.", "el", "Quedamos"] },
    opiScenario: { targetEs: "No puedo el viernes. ¿Y si quedamos el sábado?", acceptedResponses: ["El sábado me viene bien."] },
    ...overrides
  };
}

Deno.test("all 16 A2 objectives resolve to an explicit micro-scope", () => {
  for (let unit = 1; unit <= 4; unit++) {
    for (let objective = 1; objective <= 4; objective++) {
      const id = `A2-U0${unit}-OBJ${objective}`;
      const scope = getA2Scope("A2", { id });
      assert(scope !== null, `Missing A2 scope for ${id}`);
      assert(scope.code.startsWith(`A2.0${unit}.`), `Wrong unit mapping for ${id}`);
      assert(scope.objective.length > 20, `Scope objective is incomplete for ${id}`);
    }
  }
});

Deno.test("scope is not applied to other CEFR levels or unknown objectives", () => {
  assert(getA2Scope("A1", { id: "A2-U01-OBJ1" }) === null, "A2 rules must not apply to A1");
  assert(getA2Scope("B1", { id: "A2-U01-OBJ1" }) === null, "A2 rules must not apply to B1");
  assert(getA2Scope("A2", { id: "A2-U99-OBJ1" }) === null, "Unknown unit must not receive guessed scope");
});

Deno.test("A2 plan-making scope accepts familiar connected language", () => {
  const scope = getA2Scope("A2", { id: "A2-U01-OBJ1" });
  assert(validateA2Scope(sampleLesson(), scope).length === 0, "A familiar plan exchange should pass");
});

Deno.test("A2 scope rejects hidden conditional and subjunctive structures", () => {
  const scope = getA2Scope("A2", { id: "A2-U01-OBJ1" });
  const lesson = sampleLesson({
    blindListening: { promptEs: "Si pudiera, habría cambiado la cita." },
    opiScenario: { targetEs: "Quisiera que vinieras mañana." }
  });
  assert(validateA2Scope(lesson, scope).length > 0, "Untaught advanced forms must be rejected");
});

Deno.test("A2 listening and independent response overruns are flagged for review", () => {
  const scope = getA2Scope("A2", { id: "A2-U04-OBJ2" });
  const lesson = sampleLesson({
    blindListening: { promptEs: Array(120).fill("ayer").join(" ") },
    opiScenario: { targetEs: Array(45).fill("después").join(" ") }
  });
  const errors = validateA2Scope(lesson, scope);
  assert(errors.length === 2, "Both severe overruns should be flagged");
});

Deno.test("A2 scopes keep objectives distinct instead of teaching every unit skill at once", () => {
  const listening = getA2Scope("A2", { id: "A2-U02-OBJ1" });
  const speaking = getA2Scope("A2", { id: "A2-U02-OBJ2" });
  assert(listening?.code !== speaking?.code, "Listening and interaction objectives must remain distinct");
  assert(listening?.speakingLimit.includes("Listening objective only"), "Listening objective must not demand speaking performance");
});

Deno.test("A2 pilot JSON contains exactly the 16 objective scopes with no duplicate lesson codes", async () => {
  const pilotUrl = new URL("../../../curriculum/a2/a2-pilot-sequence.v1.json", import.meta.url);
  const pilot = JSON.parse(await Deno.readTextFile(pilotUrl));
  const lessons = pilot.units.flatMap((unit: any) => unit.lessons);
  assert(pilot.level === "A2", "Pilot must be labeled A2");
  assert(pilot.units.length === 4, "Pilot must contain four A2 units");
  assert(lessons.length === 16, "Pilot must contain sixteen objective lessons");
  assert(new Set(lessons.map((lesson: any) => lesson.objectiveId)).size === 16, "Objective IDs must be unique");
  assert(new Set(lessons.map((lesson: any) => lesson.lessonCode)).size === 16, "Lesson codes must be unique");
  for (const lesson of lessons) {
    assert(getA2Scope("A2", { id: lesson.objectiveId }) !== null, `No enforced scope for pilot objective ${lesson.objectiveId}`);
    assert(lesson.newLanguage.length >= 1 && lesson.newLanguage.length <= 4, `Uncontrolled language load in ${lesson.lessonCode}`);
  }
});

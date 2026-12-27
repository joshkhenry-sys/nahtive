export type LifecycleKind = "welcome" | "first_lesson_reminder" | "weekly_return";
export type LifecycleInput = { enabled: boolean; optedIn: boolean; verified: boolean; accountActive: boolean; ageHours: number; idleHours: number; completedLessons: number; sentKinds: readonly LifecycleKind[] };
export function chooseLifecycleEmail(input: LifecycleInput): LifecycleKind | null {
  if (!input.enabled || !input.optedIn || !input.verified || !input.accountActive) return null;
  if (![input.ageHours,input.idleHours,input.completedLessons].every(n => Number.isFinite(n) && n >= 0)) return null;
  if (input.ageHours <= 24 && !input.sentKinds.includes("welcome")) return "welcome";
  if (input.ageHours >= 48 && input.ageHours <= 168 && input.idleHours >= 48 && input.completedLessons === 0 && !input.sentKinds.includes("first_lesson_reminder")) return "first_lesson_reminder";
  if (input.completedLessons > 0 && input.idleHours >= 168 && !input.sentKinds.includes("weekly_return")) return "weekly_return";
  return null;
}
const templates: Record<LifecycleKind,{subject:string;body:string}> = {
  welcome: {subject:"Welcome to Ñahtive",body:"Start with practical Spanish you can use today. Your first lesson is waiting at https://nahtive.com/."},
  first_lesson_reminder: {subject:"Ready for your first Spanish lesson?",body:"Start with a short lesson and build confidence one conversation at a time. https://nahtive.com/"},
  weekly_return: {subject:"Keep your Spanish moving forward",body:"Pick up where you left off with your next Spanish lesson. https://nahtive.com/"}
};
export function lifecycleMessage(kind: LifecycleKind, unsubscribeUrl: string, postalAddress: string) {
  const url = new URL(unsubscribeUrl);
  if (url.origin !== "https://nahtive.com" || !postalAddress.trim()) throw new Error("Missing valid email compliance configuration");
  const template = templates[kind];
  return {subject:template.subject,text:template.body+"\n\nUnsubscribe: "+url.href+"\n"+postalAddress.trim()};
}

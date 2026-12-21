/**
 * User-maintained question bank extensions.
 *
 * The approved public JSON banks remain immutable. Extensions are private
 * Vault assets and are included automatically in encrypted Vault backups.
 */
export const USER_BANK_FORMAT = "UNIFIED-USER-QUESTION-BANK";
export const USER_BANK_VERSION = 1;
const MODULES = new Set(["CE", "EOW", "OOW", "MST"]);

function assertModule(moduleId) {
  if (!MODULES.has(moduleId)) throw new Error("Unknown question-bank module: " + moduleId);
}
function clean(value, label, max = 12000) {
  if (typeof value !== "string" || !value.trim() || value.length > max) {
    throw new TypeError(label + " must be a non-empty string within the allowed length.");
  }
  return value.trim();
}
function validateEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new TypeError("User bank entry must be an object.");
  if (typeof entry.id !== "string" || !entry.id.trim()) throw new TypeError("User bank entry ID is required.");
  if (!Number.isInteger(entry.sectionNumber) || entry.sectionNumber < 1) throw new TypeError("A valid section number is required.");
  if (!["Easy", "Medium", "Hard"].includes(entry.difficulty)) throw new TypeError("Unsupported question difficulty.");
  return Object.freeze({
    id: entry.id,
    sectionNumber: entry.sectionNumber,
    sectionTitle: clean(entry.sectionTitle || "Section " + entry.sectionNumber, "Section title", 300),
    question: clean(entry.question, "Question"),
    expectedAnswer: String(entry.expectedAnswer || "").trim().slice(0, 12000),
    difficulty: entry.difficulty,
    sourceInterviewId: String(entry.sourceInterviewId || "").slice(0, 200),
    createdAt: typeof entry.createdAt === "string" ? entry.createdAt : new Date().toISOString()
  });
}
export function validateUserQuestionBank(moduleId, payload) {
  assertModule(moduleId);
  if (!payload || payload.format !== USER_BANK_FORMAT || payload.version !== USER_BANK_VERSION ||
      payload.moduleId !== moduleId || !Array.isArray(payload.entries)) {
    throw new Error("Stored user question bank has an unsupported format.");
  }
  const ids = new Set();
  const entries = payload.entries.map(validateEntry);
  for (const entry of entries) {
    if (ids.has(entry.id)) throw new Error("Duplicate user bank question ID: " + entry.id);
    ids.add(entry.id);
  }
  return Object.freeze({ format: USER_BANK_FORMAT, version: USER_BANK_VERSION, moduleId, entries });
}
export function addUserQuestionBankEntry(moduleId, currentPayload, sourceQuestion) {
  assertModule(moduleId);
  const current = currentPayload
    ? validateUserQuestionBank(moduleId, currentPayload)
    : { format: USER_BANK_FORMAT, version: USER_BANK_VERSION, moduleId, entries: [] };
  const entry = validateEntry(sourceQuestion);
  const duplicate = current.entries.some(item =>
    item.question.toLocaleLowerCase() === entry.question.toLocaleLowerCase() &&
    item.sectionNumber === entry.sectionNumber
  );
  if (duplicate) throw new Error("This question already exists in the user-maintained bank for this section.");
  return Object.freeze({
    format: USER_BANK_FORMAT,
    version: USER_BANK_VERSION,
    moduleId,
    entries: [...current.entries, entry]
  });
}

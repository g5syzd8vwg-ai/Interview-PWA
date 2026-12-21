/**
 * Interview-scoped auditor questions.
 *
 * These records are deliberately separate from the approved public question
 * banks. They can be added to a bank only through an explicit, reviewed
 * promotion workflow; they never silently alter an approved source bank.
 */
export const AUDITOR_QUESTION_SCHEMA_VERSION = 1;

export function createAuditorQuestion({ idFactory, sectionNumber, sectionTitle, question, expectedAnswer = "", difficulty = "Medium", now = new Date().toISOString() }) {
  if (typeof idFactory !== "function") throw new TypeError("A secure question ID factory is required.");
  const text = String(question ?? "").trim();
  if (!text) throw new Error("Auditor question text is required.");
  if (!Number.isInteger(Number(sectionNumber)) || Number(sectionNumber) < 1) throw new Error("A valid section number is required.");
  if (!["Easy", "Medium", "Hard"].includes(difficulty)) throw new Error("Unsupported question difficulty.");
  return {
    id: idFactory(),
    schemaVersion: AUDITOR_QUESTION_SCHEMA_VERSION,
    source: "auditor",
    sectionNumber: Number(sectionNumber),
    sectionTitle: String(sectionTitle ?? "").trim(),
    question: text,
    expectedAnswer: String(expectedAnswer ?? "").trim(),
    difficulty,
    candidateAnswer: "",
    comment: "",
    evaluation: "",
    createdAt: now,
    bankPromotion: null
  };
}

export function validateAuditorQuestions(value, { sectionNumbers = null, grades = null } = {}) {
  if (value === undefined) return true; // Backward compatibility with existing Vault records.
  if (!Array.isArray(value)) throw new TypeError("auditorQuestions must be an array.");
  const ids = new Set();
  for (const [index, item] of value.entries()) {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error(`Auditor question ${index + 1} is invalid.`);
    if (item.schemaVersion !== AUDITOR_QUESTION_SCHEMA_VERSION || item.source !== "auditor") throw new Error(`Auditor question ${index + 1} has an unsupported source or schema.`);
    if (typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) throw new Error(`Auditor question ${index + 1} has a missing or duplicate ID.`);
    ids.add(item.id);
    if (!Number.isInteger(item.sectionNumber) || item.sectionNumber < 1) throw new Error(`Auditor question ${item.id} has an invalid section number.`);
    if (sectionNumbers && !sectionNumbers.includes(item.sectionNumber)) throw new Error(`Auditor question ${item.id} references an unknown section.`);
    for (const field of ["question", "expectedAnswer", "candidateAnswer", "comment", "sectionTitle", "createdAt"]) {
      if (typeof item[field] !== "string") throw new Error(`Auditor question ${item.id} has an invalid ${field}.`);
    }
    if (!item.question.trim() || !["Easy", "Medium", "Hard"].includes(item.difficulty)) throw new Error(`Auditor question ${item.id} has invalid text or difficulty.`);
    if (typeof item.evaluation !== "string" || (grades && !grades.includes(item.evaluation))) throw new Error(`Auditor question ${item.id} has an unsupported evaluation.`);
    if (item.bankPromotion !== null && (!item.bankPromotion || item.bankPromotion.status !== "approved" || typeof item.bankPromotion.bankId !== "string" || typeof item.bankPromotion.questionId !== "string")) {
      throw new Error(`Auditor question ${item.id} has invalid bank-promotion metadata.`);
    }
  }
  return true;
}

/**
 * Produces a downloadable promotion proposal. This is not an automatic write
 * to the approved bank; owner review and explicit bank-specific integration
 * remain required.
 */
export function createBankPromotionProposal(question, { moduleId, bankId }) {
  validateAuditorQuestions([question]);
  if (!["CE", "EOW", "OOW", "MST"].includes(moduleId) || typeof bankId !== "string" || !bankId) {
    throw new Error("A supported module and target bank are required.");
  }
  return {
    schemaVersion: 1,
    status: "pending_owner_review",
    moduleId,
    bankId,
    source: "interview_auditor_question",
    createdAt: new Date().toISOString(),
    question: {
      id: question.id,
      sectionNumber: question.sectionNumber,
      sectionTitle: question.sectionTitle,
      question: question.question,
      expectedAnswer: question.expectedAnswer,
      difficulty: question.difficulty
    }
  };
}

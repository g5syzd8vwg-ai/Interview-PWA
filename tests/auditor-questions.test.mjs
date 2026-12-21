import test from "node:test";
import assert from "node:assert/strict";
import {
  createAuditorQuestion,
  validateAuditorQuestions,
  createBankPromotionProposal
} from "../platform/auditor-questions.mjs";

const sample = () => createAuditorQuestion({
  idFactory: () => "auditor-1",
  sectionNumber: 3,
  sectionTitle: "COLREG",
  question: "Explain the action required in a crossing situation.",
  expectedAnswer: "Apply the COLREG rules and assess risk of collision.",
  difficulty: "Hard",
  now: "2026-12-21T10:00:00.000Z"
});

test("creates and validates an interview-scoped auditor question", () => {
  const question = sample();
  assert.equal(question.source, "auditor");
  assert.equal(question.sectionNumber, 3);
  assert.equal(validateAuditorQuestions([question]), true);
});

test("keeps legacy records without auditorQuestions valid", () => {
  assert.equal(validateAuditorQuestions(undefined), true);
});

test("rejects duplicate IDs, unknown sections and invalid grades", () => {
  const question = sample();
  assert.throws(() => validateAuditorQuestions([question, question]), /duplicate ID/);
  assert.throws(() => validateAuditorQuestions([question], { sectionNumbers: [1, 2] }), /unknown section/);
  assert.throws(() => validateAuditorQuestions([{ ...question, evaluation: "Unrated" }], { grades: ["", "Good"] }), /unsupported evaluation/);
});

test("creates a pending review proposal instead of mutating an approved bank", () => {
  const proposal = createBankPromotionProposal(sample(), { moduleId: "OOW", bankId: "oow-bank-r1" });
  assert.equal(proposal.status, "pending_owner_review");
  assert.equal(proposal.question.question, sample().question);
});

import test from "node:test";
import assert from "node:assert/strict";
import { addUserQuestionBankEntry, validateUserQuestionBank } from "../platform/user-question-bank.mjs";

const item = {
  id: "auditor-01", sectionNumber: 2, sectionTitle: "Safety",
  question: "Describe the enclosed-space entry precautions.",
  expectedAnswer: "Risk assessment, permit, isolation, atmosphere testing and rescue readiness.",
  difficulty: "Hard", sourceInterviewId: "interview-1", createdAt: "2026-12-21T10:00:00.000Z"
};

test("creates and validates a user-maintained module bank", () => {
  const bank = addUserQuestionBankEntry("CE", null, item);
  assert.equal(bank.entries.length, 1);
  assert.equal(validateUserQuestionBank("CE", bank).entries[0].question, item.question);
});

test("rejects duplicate questions in the same section and cross-module payloads", () => {
  const bank = addUserQuestionBankEntry("CE", null, item);
  assert.throws(() => addUserQuestionBankEntry("CE", bank, { ...item, id: "auditor-02" }), /already exists/);
  assert.throws(() => validateUserQuestionBank("EOW", bank), /unsupported format/);
});

test("rejects malformed entries and unknown modules", () => {
  assert.throws(() => addUserQuestionBankEntry("CE", null, { ...item, question: " " }), /Question/);
  assert.throws(() => addUserQuestionBankEntry("ER", null, item), /Unknown question-bank module/);
});

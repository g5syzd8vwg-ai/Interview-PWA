import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createCEAdapter, CE_PROFILES } from "../modules/ce/adapter.mjs";
import { createEOWAdapter, EOW_PROFILES } from "../modules/eow/adapter.mjs";
import { createOOWAdapter, OOW_PROFILES } from "../modules/oow/adapter.mjs";
import { createMSTAdapter, MST_PROFILES, MST_FORM_SECTIONS } from "../modules/mst/adapter.mjs";

const load = async name => JSON.parse(await readFile(new URL("../data/" + name + "-question-bank.json", import.meta.url), "utf8"));
const now = "2026-12-21T10:00:00.000Z";

test("CE supports multiple independently assessed approved questions in one competency", async () => {
  const adapter = createCEAdapter({ questionBank: await load("ce"), random: () => 0 });
  const record = await adapter.createDraft({ profile: CE_PROFILES[0], purpose: "Initial", now });
  const primary = record.questions[0];
  const second = adapter.eligibleQuestions(primary.section_number).find(q => q.id !== primary.question_id);
  const next = await adapter.addBankQuestion(record, primary.section_number, second.id);
  assert.equal(next.questions[0].question_id, primary.question_id);
  assert.equal(next.additionalBankQuestions.length, 1);
  assert.equal(next.additionalBankQuestions[0].question_id, second.id);
  await adapter.validateRecord(next);
});

test("EOW additional bank questions retain rank eligibility", async () => {
  const adapter = createEOWAdapter({ questionBank: await load("eow"), random: () => 0 });
  const record = await adapter.createDraft({ profile: EOW_PROFILES[0], purpose: "Newcomer", now });
  const primary = record.questions[0];
  const second = adapter.eligibleQuestions(primary.section_number, record.candidate.rank).find(q => q.id !== primary.question_id);
  const next = await adapter.addBankQuestion(record, primary.section_number, second.id);
  assert.equal(next.additionalBankQuestions[0].question_id, second.id);
  await adapter.validateRecord(next);
});

test("OOW supports multiple approved questions in one section", async () => {
  const adapter = createOOWAdapter({ questionBank: await load("oow"), random: () => 0 });
  const record = await adapter.createDraft({ profile: OOW_PROFILES[0], purpose: "Initial", now });
  const primary = record.questions[0];
  const second = adapter.eligibleQuestions(primary.section_number).find(q => q.id !== primary.question_id);
  const next = await adapter.addBankQuestion(record, primary.section_number, second.id);
  assert.equal(next.additionalBankQuestions[0].question_id, second.id);
  await adapter.validateRecord(next);
});

test("MST supports multiple approved questions in one Form 001 item", async () => {
  const adapter = createMSTAdapter({ questionBank: await load("mst"), random: () => 0 });
  const record = await adapter.createDraft({ profile: MST_PROFILES[0], purpose: "Newcomer", initialData: { rank: "Master" }, now });
  const formNo = MST_FORM_SECTIONS[0].formNo;
  const primary = record.sections[String(formNo)];
  const second = adapter.approvedQuestionsForForm(formNo).find(q => q.id !== primary.questionId);
  const next = await adapter.addBankQuestion(record, formNo, second.id);
  assert.equal(next.sections[String(formNo)].questionId, primary.questionId);
  assert.equal(next.additionalBankQuestions[0].questionId, second.id);
  await adapter.validateRecord(next);
});

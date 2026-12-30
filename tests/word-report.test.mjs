import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../word-report.mjs", import.meta.url), "utf8");
const app = await readFile(new URL("../unified-app.mjs", import.meta.url), "utf8");

test("CE Word export fills the original Rev.2 DOCX instead of rebuilding its layout", () => {
  assert.ok(source.includes("Form-001-CE-Rev2-Dec-2026-Blank.docx"));
  assert.ok(source.includes("fetch(TEMPLATE_URL"));
  assert.ok(source.includes('e.name==="word/document.xml"'));
  assert.ok(source.includes("fillCE(xml,record)"));
  assert.ok(source.includes("return writeZip(entries)"));
  assert.ok(!source.includes("function ceXml("));
});

test("CE export maps the full Form 001 record, including all 14 competency rows", () => {
  for (const field of [
    "cand.date", "cand.vessel", "cand.rank", "cand.name", "cand.idNumber",
    "record.contracts", "record.experienceAssessment", "record.inspectionExperience",
    "r.questions", "record.acceptable", "record.overallAssessmentComments",
    "record.remarks", "record.interviewer"
  ]) assert.ok(source.includes(field), "Missing mapping for " + field);
  assert.ok(source.includes("qs.length!==14"));
  assert.ok(source.includes("competency row"));
  assert.ok(source.includes('setAttributeNS(W,"w:val","16")'), "Question runs must explicitly set 8 pt (16 half-points).");
  assert.ok(source.includes("8 pt for question text"));
});

test("Word export handler awaits template loading and surfaces export errors", () => {
  assert.ok(app.includes("await downloadWordReport(state.activeRecord)"));
  assert.ok(app.includes("Word report export failed"));
});

test("CE template asset is present in the Pages deployment package", async () => {
  const workflow = await readFile(new URL("../.github/workflows/deploy-test-pages.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("cp -R data modules platform assets dist/"));
  assert.ok(workflow.includes("'assets/**'"));
});

test("MST Word export uses the approved Master Form 001 template and maps its questionnaire data", () => {
  assert.ok(source.includes("Form-001-MST-Word-Template.docx"));
  assert.ok(source.includes("function fillMST(xml, record)"));
  assert.ok(source.includes("MST_FORM_SECTIONS"));
  assert.ok(source.includes('record.sections?.[String(section.formNo)]'));
  assert.ok(source.includes("record.additionalBankQuestions"));
  assert.ok(source.includes("record.auditorQuestions"));
  assert.ok(source.includes("inspectionIndexes = [0, 1, 2, 3, 4, 6, 7, 8, 12]"));
  assert.ok(source.includes('record.module==="MST"?await mstTemplateBlob(record):genericXml(record)'));
  assert.ok(!source.includes("Section undefined: undefined"));
});

test("MST Word template asset is packaged as an actual DOCX file", async () => {
  const template = await readFile(new URL("../assets/templates/Form-001-MST-Word-Template.docx", import.meta.url));
  assert.ok(template.length > 50000);
  assert.equal(template.subarray(0, 2).toString("ascii"), "PK");
});

/**
 * Template-preserving Word export for CE (Form 001 Rev.2 / Dec.2026).
 * Other modules retain the generic editable report export.
 */
const TEMPLATE_URL = "./assets/templates/Form-001-CE-Rev2-Dec-2026-Blank.docx";
const MST_TEMPLATE_URL = "./assets/templates/Form-001-MST-Word-Template.docx";
import { MST_FORM_SECTIONS } from "./modules/mst/adapter.mjs";
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const clean = v => String(v ?? "").trim();
const escName = v => clean(v).replace(/[^\\p{L}\\p{N}-]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 60);
const formDate = v => { const m=String(v||"").match(/^(\\d{4})-(\\d{2})-(\\d{2})$/); return m ? m[3]+"."+m[2]+"."+m[1] : clean(v); };
const rankShort = v => ({ "Chief Engineer":"CH-ENG", "Second Engineer":"2ND ENG" }[v] || v || "");
const qRows = r => (r.questions||[]).slice().sort((a,b)=>Number(a.section_number)-Number(b.section_number));

function crc32(bytes) {
  let c = -1;
  for (const b of bytes) { c ^= b; for (let k=0;k<8;k++) c=(c>>>1)^((c&1)?0xEDB88320:0); }
  return (c ^ -1) >>> 0;
}
const u16=(v,o,n)=>v.setUint16(o,n,true), u32=(v,o,n)=>v.setUint32(o,n>>>0,true);
const read16=(v,o)=>v.getUint16(o,true), read32=(v,o)=>v.getUint32(o,true);
async function transform(bytes, format, mode) {
  const C = mode === "inflate" ? DecompressionStream : CompressionStream;
  let stream;
  try { stream = new C(format); } catch { throw new Error("This browser cannot process the DOCX compression format. Please use the latest Chrome, Edge or Safari."); }
  const writer = stream.writable.getWriter();
  const promise = new Response(stream.readable).arrayBuffer();
  await writer.write(bytes); await writer.close();
  return new Uint8Array(await promise);
}
function locateEocd(v, bytes) {
  for (let p=bytes.length-22; p>=Math.max(0,bytes.length-65558); p--) if(read32(v,p)===0x06054b50) return p;
  throw new Error("The original Word template is not a valid ZIP/DOCX file.");
}
async function readZip(bytes) {
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength), e=locateEocd(v,bytes);
  const count=read16(v,e+10), start=read32(v,e+16), dec=new TextDecoder(), enc=new TextEncoder(), entries=[];
  let p=start;
  for(let i=0;i<count;i++) {
    if(read32(v,p)!==0x02014b50) throw new Error("Invalid DOCX central directory.");
    const flags=read16(v,p+8), method=read16(v,p+10), time=read16(v,p+12), date=read16(v,p+14);
    const crc=read32(v,p+16), csize=read32(v,p+20), usize=read32(v,p+24);
    const nl=read16(v,p+28), xl=read16(v,p+30), cl=read16(v,p+32), disk=read16(v,p+34);
    const ext=read32(v,p+38), off=read32(v,p+42);
    if(disk!==0 || csize===0xffffffff || usize===0xffffffff || off===0xffffffff) throw new Error("ZIP64 or multi-disk DOCX templates are not supported.");
    const name=dec.decode(bytes.subarray(p+46,p+46+nl));
    const localName=read16(v,off+26), localExtra=read16(v,off+28), dataStart=off+30+localName+localExtra;
    const compressed=bytes.slice(dataStart,dataStart+csize);
    entries.push({name,flags,method,time,date,crc,csize,usize,ext,extra:bytes.slice(p+46+nl,p+46+nl+xl),comment:bytes.slice(p+46+nl+xl,p+46+nl+xl+cl),compressed,encName:enc.encode(name)});
    p+=46+nl+xl+cl;
  }
  return entries;
}
async function writeZip(entries) {
  const locals=[], centrals=[]; let offset=0;
  for(const e of entries) {
    const name=e.encName, data=e.compressed, localExtra=new Uint8Array(0);
    const l=new Uint8Array(30+name.length+localExtra.length+data.length), lv=new DataView(l.buffer);
    u32(lv,0,0x04034b50);u16(lv,4,20);u16(lv,6,e.flags&~8);u16(lv,8,e.method);u16(lv,10,e.time);u16(lv,12,e.date);
    u32(lv,14,e.crc);u32(lv,18,data.length);u32(lv,22,e.usize);u16(lv,26,name.length);u16(lv,28,0);
    l.set(name,30);l.set(data,30+name.length);locals.push(l);
    const extra=e.extra||new Uint8Array(0), comment=e.comment||new Uint8Array(0);
    const c=new Uint8Array(46+name.length+extra.length+comment.length),cv=new DataView(c.buffer);
    u32(cv,0,0x02014b50);u16(cv,4,0x031e);u16(cv,6,20);u16(cv,8,e.flags&~8);u16(cv,10,e.method);
    u16(cv,12,e.time);u16(cv,14,e.date);u32(cv,16,e.crc);u32(cv,20,data.length);u32(cv,24,e.usize);
    u16(cv,28,name.length);u16(cv,30,extra.length);u16(cv,32,comment.length);u16(cv,34,0);u16(cv,36,0);u32(cv,38,e.ext);u32(cv,42,offset);
    c.set(name,46);c.set(extra,46+name.length);c.set(comment,46+name.length+extra.length);centrals.push(c);offset+=l.length;
  }
  const centralSize=centrals.reduce((n,x)=>n+x.length,0), end=new Uint8Array(22),v=new DataView(end.buffer);
  u32(v,0,0x06054b50);u16(v,4,0);u16(v,6,0);u16(v,8,entries.length);u16(v,10,entries.length);u32(v,12,centralSize);u32(v,16,offset);u16(v,20,0);
  const all=new Uint8Array(offset+centralSize+22);let p=0;
  for(const x of [...locals,...centrals,end]) {all.set(x,p);p+=x.length;}
  return new Blob([all],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}
function cellText(cell) { return Array.from(cell.getElementsByTagNameNS(W,"t")); }
function setCell(cell, value, {append=false}={}) {
  const texts=cellText(cell), first=texts[0];
  if(first) {
    if(append) first.textContent=(first.textContent||"")+clean(value);
    else first.textContent=clean(value);
    for(const t of texts.slice(1)) t.textContent="";
    if(clean(value)) first.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");
  } else if(clean(value)) {
    const p=cell.getElementsByTagNameNS(W,"p")[0] || cell.appendChild(cell.ownerDocument.createElementNS(W,"w:p"));
    const run=cell.ownerDocument.createElementNS(W,"w:r"),t=cell.ownerDocument.createElementNS(W,"w:t");
    t.textContent=String(value);t.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");run.appendChild(t);p.appendChild(run);
  }
}
function addParagraph(cell, value) {
  if(!clean(value)) return;
  const doc=cell.ownerDocument, templateP=cell.getElementsByTagNameNS(W,"p")[0];
  const templateRun=templateP?.getElementsByTagNameNS(W,"r")[0];
  const p=doc.createElementNS(W,"w:p"),r=doc.createElementNS(W,"w:r"),t=doc.createElementNS(W,"w:t");
  // Inherit the paragraph and character formatting from the competency heading
  // already present in the original Rev.2 template cell.
  const pPr=templateP?.getElementsByTagNameNS(W,"pPr")[0];
  const rPr=templateRun?.getElementsByTagNameNS(W,"rPr")[0];
  if(pPr) p.appendChild(pPr.cloneNode(true));
  if(rPr) {
    const questionRPr=rPr.cloneNode(true);
    // The approved filled Rev.2 reference uses 8 pt for question text,
    // while competency headings remain 11 pt. Explicitly override both
    // Word size properties so inherited styles cannot enlarge the question.
    let size=questionRPr.getElementsByTagNameNS(W,"sz")[0];
    if(!size) { size=doc.createElementNS(W,"w:sz"); questionRPr.appendChild(size); }
    size.setAttributeNS(W,"w:val","16");
    let complexSize=questionRPr.getElementsByTagNameNS(W,"szCs")[0];
    if(!complexSize) { complexSize=doc.createElementNS(W,"w:szCs"); questionRPr.appendChild(complexSize); }
    complexSize.setAttributeNS(W,"w:val","16");
    r.appendChild(questionRPr);
  } else {
    const questionRPr=doc.createElementNS(W,"w:rPr");
    const size=doc.createElementNS(W,"w:sz"); size.setAttributeNS(W,"w:val","16");
    const complexSize=doc.createElementNS(W,"w:szCs"); complexSize.setAttributeNS(W,"w:val","16");
    questionRPr.appendChild(size); questionRPr.appendChild(complexSize); r.appendChild(questionRPr);
  }
  t.textContent=String(value);t.setAttributeNS("http://www.w3.org/XML/1998/namespace","xml:space","preserve");
  r.appendChild(t);p.appendChild(r);cell.appendChild(p);
}
function fillCE(xml, record) {
  const doc=new DOMParser().parseFromString(xml,"application/xml");
  if(doc.getElementsByTagName("parsererror").length) throw new Error("The original DOCX document.xml is malformed.");
  const tables=Array.from(doc.getElementsByTagNameNS(W,"tbl"));
  if(tables.length<8) throw new Error("The Rev.2 template structure is incomplete (expected 8 tables).");
  const rows=t=>Array.from(t.getElementsByTagNameNS(W,"tr")).map(tr=>Array.from(tr.children).filter(x=>x.namespaceURI===W&&x.localName==="tc"));
  const c=(ti,ri,ci)=>rows(tables[ti])[ri]?.[ci];
  const cand=record.candidate||{}, iv=record.interviewer||{};
  setCell(c(0,0,0),formDate(cand.date),{append:true});setCell(c(0,0,1),cand.vessel,{append:true});
  setCell(c(0,1,1),[rankShort(cand.rank),cand.name].filter(Boolean).join(" / "));
  setCell(c(0,2,1),cand.idNumber);
  (record.contracts||[]).slice(0,3).forEach((x,i)=>{setCell(c(1,i+1,0),x.company);setCell(c(1,i+1,1),x.vessel);setCell(c(1,i+1,2),x.rankPeriod);});
  (record.experienceAssessment||[]).slice(0,5).forEach((x,i)=>setCell(c(2,i+1,1),x.remarks));
  const exp=record.experienceAssessment||[];
  if(exp[5]) setCell(c(2,6,1),exp[5].remarks);
  (record.inspectionExperience||[]).slice(0,7).forEach((x,i)=>{setCell(c(3,i+1,1),x.yes?"✓":"");setCell(c(3,i+1,2),x.no?"✓":"");setCell(c(3,i+1,3),x.comments);});
  const qs=qRows(record);
  if(qs.length!==14) throw new Error("CE report requires exactly 14 competency records; found "+qs.length+".");
  qs.forEach((q,i)=>{
    const cell=c(4,i+1,1), comments=c(4,i+1,2);
    if(!cell||!comments) throw new Error("The Rev.2 template is missing competency row "+(i+1)+".");
    const question=q.question_text||q.question||"";
    addParagraph(cell,question);
    const assessment=[q.comment,q.evaluation||q.grade].filter(Boolean).join("\n");
    setCell(comments,assessment);
  });
  setCell(c(5,0,0),"CANDIDATE ACCEPTABLE: "+(record.acceptable||"NOT SELECTED"));
  const conclusion=c(6,0,0);setCell(conclusion,record.overallAssessmentComments||"");
  const remarks=c(6,1,0);setCell(remarks,record.remarks||"");
  (record.additionalBankQuestions||[]).forEach((q,i)=>addParagraph(remarks,"ADDITIONAL APPROVED BANK QUESTION "+(i+1)+" — "+(q.section_title||("Section "+q.section_number))+": "+q.question_text+" | Comments: "+(q.comment||"")+" | Evaluation: "+(q.evaluation||"Not assessed")));
  (record.auditorQuestions||[]).forEach((q,i)=>addParagraph(remarks,"AUDITOR-ADDED QUESTION "+(i+1)+" — "+(q.sectionTitle||("Section "+q.sectionNumber))+": "+q.question+" | Candidate answer: "+(q.candidateAnswer||"")+" | Comments: "+(q.comment||"")+" | Evaluation: "+(q.evaluation||"Not assessed")));
  setCell(c(7,1,1),record.purpose==="Promotion"?"": "✓",{append:true});
  setCell(c(7,2,1),record.purpose==="Promotion"?"✓":"",{append:true});
  setCell(c(7,1,2),iv.name,{append:true});setCell(c(7,2,2),iv.position,{append:true});
  setCell(c(7,3,2),formDate(iv.date),{append:true});
  return new XMLSerializer().serializeToString(doc);
}
async function ceTemplateBlob(record) {
  const response=await fetch(TEMPLATE_URL,{cache:"no-store"});
  if(!response.ok) throw new Error("Could not load the original Form 001 Rev.2 template (HTTP "+response.status+").");
  const entries=await readZip(new Uint8Array(await response.arrayBuffer()));
  const target=entries.find(e=>e.name==="word/document.xml");
  if(!target) throw new Error("The original Word template has no word/document.xml part.");
  if(target.method!==8) throw new Error("Unsupported compression method in original DOCX document.xml.");
  const source=await transform(target.compressed,"deflate-raw","inflate");
  const xml=new TextDecoder().decode(source), updated=new TextEncoder().encode(fillCE(xml,record));
  target.compressed=await transform(updated,"deflate-raw","deflate");target.usize=updated.length;target.csize=target.compressed.length;target.crc=crc32(updated);
  return writeZip(entries);
}

// MST Word export: fill the approved Master Form 001 Word design rather than
// generating a generic text-only document. The original template preserves
// fonts, table geometry, logo, header/footer fields and page-number fields.
function directRows(table) {
  return Array.from(table.children).filter(node => node.namespaceURI === W && node.localName === "tr");
}
function directCells(row) {
  return Array.from(row.children).filter(node => node.namespaceURI === W && node.localName === "tc");
}
function directParagraphs(cell) {
  return Array.from(cell.children).filter(node => node.namespaceURI === W && node.localName === "p");
}
function directRuns(paragraph) {
  return Array.from(paragraph.children).filter(node => node.namespaceURI === W && node.localName === "r");
}
function setRunText(run, value) {
  const doc = run.ownerDocument;
  for (const child of Array.from(run.children)) {
    if (!(child.namespaceURI === W && child.localName === "rPr")) run.removeChild(child);
  }
  const t = doc.createElementNS(W, "w:t");
  t.textContent = String(value ?? "");
  if (String(value ?? "").startsWith(" ") || String(value ?? "").endsWith(" ")) {
    t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
  }
  run.appendChild(t);
  return run;
}
function replaceCellRuns(cell, values, templateIndexes = []) {
  const paragraphs = directParagraphs(cell);
  const paragraph = paragraphs[0] || cell.appendChild(cell.ownerDocument.createElementNS(W, "w:p"));
  const templates = directRuns(paragraph);
  for (const child of Array.from(paragraph.children)) {
    if (!(child.namespaceURI === W && child.localName === "pPr")) paragraph.removeChild(child);
  }
  values.forEach((value, index) => {
    const sourceIndex = templateIndexes[index] ?? Math.min(index, Math.max(0, templates.length - 1));
    const source = templates[sourceIndex] || templates[templates.length - 1];
    const run = source ? source.cloneNode(true) : cell.ownerDocument.createElementNS(W, "w:r");
    setRunText(run, value);
    paragraph.appendChild(run);
  });
  for (const extra of paragraphs.slice(1)) extra.parentNode.removeChild(extra);
}
function setCellLabelValue(cell, label, value) {
  const paragraph = directParagraphs(cell)[0];
  const runs = paragraph ? directRuns(paragraph) : [];
  replaceCellRuns(cell, [label, value], [0, Math.max(0, runs.length - 1)]);
}
function mstDateParts(value) {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return { day: clean(value), suffix: "", monthYear: "" };
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" :
    ({1:"st",2:"nd",3:"rd"}[day % 10] || "th");
  const months = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return { day: String(day), suffix: suffix, monthYear: "-" + (months[month - 1] || "") + "., " + year };
}
function setMstDateCell(cell, value) {
  const parts = mstDateParts(value);
  const paragraph = directParagraphs(cell)[0];
  const runs = paragraph ? directRuns(paragraph) : [];
  if (runs.length >= 5) {
    const indexes = runs.length >= 6 ? [0, 1, 3, 4, 5] : [0, 1, 2, 3, 4];
    replaceCellRuns(cell, ["Date:", " ", parts.day, parts.suffix, parts.monthYear], indexes);
  } else {
    setCell(cell, "Date: " + (clean(value) ? parts.day + parts.suffix + parts.monthYear : ""));
  }
}
function makeParagraphFromTemplate(template, text) {
  const paragraph = template.cloneNode(true);
  for (const child of Array.from(paragraph.children)) {
    if (!(child.namespaceURI === W && child.localName === "pPr")) paragraph.removeChild(child);
  }
  const sourceRun = directRuns(template)[0];
  const run = sourceRun ? sourceRun.cloneNode(true) : paragraph.ownerDocument.createElementNS(W, "w:r");
  setRunText(run, text);
  paragraph.appendChild(run);
  return paragraph;
}
function replaceCellParagraphs(cell, values, templateIndex = 0) {
  const templates = directParagraphs(cell);
  const first = templates[0] || cell.ownerDocument.createElementNS(W, "w:p");
  const fallback = templates[Math.min(templateIndex, templates.length - 1)] || first;
  for (const child of Array.from(cell.children)) {
    if (!(child.namespaceURI === W && child.localName === "tcPr")) cell.removeChild(child);
  }
  const lines = values.length ? values : [""];
  lines.forEach((value, index) => {
    const template = index === 0 ? first : fallback;
    cell.appendChild(makeParagraphFromTemplate(template, value));
  });
}
function splitMstQuestionText(value) {
  return String(value ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}
function gradeLine(value) {
  const grade = clean(value);
  return grade ? "Grade: " + grade : "";
}
function mstQuestionEntries(record) {
  const entries = [];
  const extras = Array.isArray(record.additionalBankQuestions) ? record.additionalBankQuestions : [];
  const auditor = Array.isArray(record.auditorQuestions) ? record.auditorQuestions : [];
  for (const section of MST_FORM_SECTIONS) {
    const baseline = record.sections?.[String(section.formNo)] || {};
    entries.push({
      kind: "baseline",
      number: String(section.formNo) + ".",
      title: section.title,
      prompts: splitMstQuestionText(baseline.questionText),
      comments: [clean(baseline.comment), gradeLine(baseline.grade)].filter(Boolean)
    });
    for (const item of extras.filter(row => Number(row.formNo ?? row.section_number) === section.formNo)) {
      const id = clean(item.questionId || item.question_id);
      entries.push({
        kind: "additional",
        number: id || (String(section.formNo) + ".A"),
        title: section.title + " — Additional approved question",
        prompts: splitMstQuestionText(item.questionText || item.question_text),
        comments: [clean(item.comment), gradeLine(item.grade || item.evaluation)].filter(Boolean)
      });
    }
    let ownIndex = 0;
    for (const item of auditor.filter(row => Number(row.sectionNumber) === section.formNo)) {
      ownIndex += 1;
      entries.push({
        kind: "auditor",
        number: String(section.formNo) + ".A" + ownIndex,
        title: section.title + " — Auditor-added question",
        prompts: splitMstQuestionText(item.question),
        comments: [
          clean(item.candidateAnswer) ? "Candidate answer: " + clean(item.candidateAnswer) : "",
          clean(item.comment) ? "Auditor comments: " + clean(item.comment) : "",
          clean(item.evaluation) ? "Evaluation: " + clean(item.evaluation) : ""
        ].filter(Boolean)
      });
    }
  }
  return entries;
}
function splitMstRemarks(value, count = 5, maxChars = 88) {
  const text = String(value ?? "").trim();
  if (!text) return Array.from({ length: count }, () => "");
  const explicit = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const source = explicit.length > 1 ? explicit.join(" ") : text;
  const words = source.split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && (line + " " + word).length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + " " + word : word;
    }
  }
  if (line) lines.push(line);
  if (lines.length > count) {
    lines[count - 1] = lines.slice(count - 1).join(" ");
    lines.length = count;
  }
  while (lines.length < count) lines.push("");
  return lines;
}
function fillMST(xml, record) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) {
    throw new Error("The original MST Word template document.xml is malformed.");
  }
  const tables = Array.from(doc.getElementsByTagNameNS(W, "tbl"));
  if (tables.length < 8) throw new Error("The MST Word template structure is incomplete (expected 8 tables).");
  const rows = table => directRows(table).map(row => directCells(row));
  const cell = (tableIndex, rowIndex, cellIndex) => rows(tables[tableIndex])[rowIndex]?.[cellIndex];
  const candidate = record.candidate || {};
  const interviewer = record.interviewer || {};

  setMstDateCell(cell(0, 0, 0), candidate.date);
  setCellLabelValue(cell(0, 0, 1), "Vessel: ", candidate.vessel);
  setCellLabelValue(cell(0, 1, 0), "Rank / Name: ", [candidate.rank, candidate.name].filter(Boolean).join(" "));
  setCellLabelValue(cell(0, 2, 0), "ID number: ", candidate.idNumber);

  const contracts = Array.isArray(record.contracts) ? record.contracts : [];
  for (let index = 0; index < 3; index += 1) {
    const item = contracts[index] || {};
    setCell(cell(1, index + 1, 0), item.company);
    setCell(cell(1, index + 1, 1), item.vessel);
    setCell(cell(1, index + 1, 2), item.rankPeriod);
  }

  const initial = record.initial || {};
  const initialValues = [initial.shipType, initial.tradingArea, initial.cargo, initial.mixedCrew, initial.english];
  initialValues.forEach((value, index) => setCell(cell(2, index + 1, 1), value));

  // Form 001 Word reference contains nine inspection rows. The PWA schema also
  // stores four supplementary inspection areas, which are not part of this form.
  const inspectionIndexes = [0, 1, 2, 3, 4, 6, 7, 8, 12];
  inspectionIndexes.forEach((sourceIndex, rowIndex) => {
    const item = record.inspections?.[sourceIndex] || {};
    setCell(cell(3, rowIndex + 1, 1), item.choice === "yes" ? "x" : "");
    setCell(cell(3, rowIndex + 1, 2), item.choice === "no" ? "x" : "");
    setCell(cell(3, rowIndex + 1, 3), item.comments);
  });

  const questionnaire = tables[4];
  const questionnaireRows = directRows(questionnaire);
  const prototypeRow = questionnaireRows[1];
  if (!questionnaireRows[0] || !prototypeRow) {
    throw new Error("The MST Word template has no questionnaire row prototype.");
  }
  const entries = mstQuestionEntries(record);
  for (const existing of questionnaireRows.slice(1)) existing.parentNode.removeChild(existing);
  for (const entry of entries) {
    const row = prototypeRow.cloneNode(true);
    const cells = directCells(row);
    if (cells.length < 3) throw new Error("The MST questionnaire row prototype must contain three cells.");
    setCell(cells[0], entry.number);
    replaceCellParagraphs(cells[1], [entry.title, ...entry.prompts], 1);
    replaceCellParagraphs(cells[2], entry.comments, 0);
    questionnaire.appendChild(row);
  }

  const acceptable = record.acceptable === "yes" ? "YES" :
    record.acceptable === "no" ? "NO" : "NOT SELECTED";
  replaceCellRuns(cell(5, 0, 0), ["CANDIDATE ACCEPTABLE: (YES/NO)   ", acceptable], [0, 4]);

  splitMstRemarks(record.remarks).forEach((line, index) => setCell(cell(6, index, 0), line));

  const newcomer = ["Newcomer", "newcomer"].includes(record.purpose);
  const promotion = ["Promotion", "promotion"].includes(record.purpose);
  setCell(cell(7, 1, 0), record.method === "office" ? "Office:  face to face" : "Office:");
  setCell(cell(7, 2, 0), record.method === "camera" ? "Web Camera: Yes" : "Web Camera:");
  setCell(cell(7, 3, 0), record.method === "telephone" ? "Telephone* Yes" : "Telephone*");
  setCell(cell(7, 1, 1), newcomer ? "Newcomer: Yes" : "Newcomer");
  setCell(cell(7, 2, 1), promotion ? "Promotion: Yes" : "Promotion");
  setCellLabelValue(cell(7, 1, 2), "Name: ", interviewer.name);
  setCellLabelValue(cell(7, 2, 2), "Position: ", interviewer.position);
  setMstDateCell(cell(7, 3, 2), interviewer.date);

  return new XMLSerializer().serializeToString(doc);
}
async function mstTemplateBlob(record) {
  const response = await fetch(MST_TEMPLATE_URL, { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Could not load the original Form 001 MST Word template (HTTP " + response.status + ").");
  }
  const entries = await readZip(new Uint8Array(await response.arrayBuffer()));
  const target = entries.find(entry => entry.name === "word/document.xml");
  if (!target) throw new Error("The original MST Word template has no word/document.xml part.");
  if (target.method !== 8) throw new Error("Unsupported compression method in original MST DOCX document.xml.");
  const source = await transform(target.compressed, "deflate-raw", "inflate");
  const updated = new TextEncoder().encode(fillMST(new TextDecoder().decode(source), record));
  target.compressed = await transform(updated, "deflate-raw", "deflate");
  target.usize = updated.length;
  target.csize = target.compressed.length;
  target.crc = crc32(updated);
  return writeZip(entries);
}

// Generic non-CE export intentionally retains its existing compact structure.
function genericXml(r) {
  const esc=v=>String(v??"").replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]));
  const p=v=>"<w:p><w:r><w:t xml:space='preserve'>"+esc(v)+"</w:t></w:r></w:p>";
  const body=[p("SEAFARER INTERVIEW REPORT"),p("Candidate: "+(r.candidate?.name||"")),p("Vessel: "+(r.candidate?.vessel||"")),p("Date: "+(r.candidate?.date||"")),p("Conclusion: "+(r.acceptable||"")),p("Remarks: "+(r.remarks||"")),...(r.additionalBankQuestions||[]).flatMap((q,i)=>[p("ADDITIONAL APPROVED BANK QUESTION "+(i+1)+" — "+(q.section_title||("Section "+q.section_number))+": "+q.question_text),p("Comments: "+(q.comment||"")),p("Evaluation: "+(q.evaluation||"Not assessed"))]),...(r.auditorQuestions||[]).flatMap((q,i)=>[p("AUDITOR-ADDED QUESTION "+(i+1)+" — "+(q.sectionTitle||("Section "+q.sectionNumber))+": "+q.question),p("Candidate answer: "+(q.candidateAnswer||"")),p("Auditor comments: "+(q.comment||"")),p("Evaluation: "+(q.evaluation||"Not assessed"))])].join("");
  const doc="<?xml version='1.0' encoding='UTF-8'?><w:document xmlns:w='"+W+"'><w:body>"+body+"<w:sectPr/></w:body></w:document>";
  const enc=new TextEncoder(), data=enc.encode(doc), name=enc.encode("word/document.xml"), crc=crc32(data);
  const l=new Uint8Array(30+name.length+data.length),v=new DataView(l.buffer);u32(v,0,0x04034b50);u16(v,4,20);u16(v,6,0);u16(v,8,0);u32(v,14,crc);u32(v,18,data.length);u32(v,22,data.length);u16(v,26,name.length);l.set(name,30);l.set(data,30+name.length);
  const ct=enc.encode("<?xml version='1.0'?><Types xmlns='http://schemas.openxmlformats.org/package/2006/content-types'><Default Extension='rels' ContentType='application/vnd.openxmlformats-package.relationships+xml'/><Default Extension='xml' ContentType='application/xml'/><Override PartName='/word/document.xml' ContentType='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml'/></Types>");
  const rel=enc.encode("<?xml version='1.0'?><Relationships xmlns='http://schemas.openxmlformats.org/package/2006/relationships'><Relationship Id='rId1' Type='http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument' Target='word/document.xml'/></Relationships>");
  const files=[["[Content_Types].xml",ct],["_rels/.rels",rel],["word/document.xml",data]], locals=[],centrals=[];let off=0;
  for(const [n,d] of files){const nb=enc.encode(n),cr=crc32(d),a=new Uint8Array(30+nb.length+d.length),av=new DataView(a.buffer);u32(av,0,0x04034b50);u16(av,4,20);u32(av,14,cr);u32(av,18,d.length);u32(av,22,d.length);u16(av,26,nb.length);a.set(nb,30);a.set(d,30+nb.length);locals.push(a);const z=new Uint8Array(46+nb.length),zv=new DataView(z.buffer);u32(zv,0,0x02014b50);u16(zv,4,20);u16(zv,6,20);u32(zv,16,cr);u32(zv,20,d.length);u32(zv,24,d.length);u16(zv,28,nb.length);u32(zv,42,off);z.set(nb,46);centrals.push(z);off+=a.length;}
  const size=centrals.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),ev=new DataView(end.buffer);u32(ev,0,0x06054b50);u16(ev,8,3);u16(ev,10,3);u32(ev,12,size);u32(ev,16,off);
  return new Blob([...locals,...centrals,end],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}
export async function downloadWordReport(record) {
  if(!record||!record.candidate) throw new TypeError("A valid interview record is required.");
  const blob=record.module==="CE"?await ceTemplateBlob(record):record.module==="MST"?await mstTemplateBlob(record):genericXml(record);
  const url=URL.createObjectURL(blob),a=document.createElement("a");
  a.href=url;a.download="Form-001-"+record.module+"-"+(escName(record.candidate.name)||"Candidate")+"-"+(escName(record.candidate.date)||"Interview")+".docx";
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

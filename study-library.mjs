const $ = selector => document.querySelector(selector);
let catalog = null;
let activeSource = "ALL";
let searchTerm = "";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
}

function flattenItems(source) {
  if (source.id === "MUSAGULOVA_CHERNICHENKO_2019") {
    return (source.sections || []).map(item => ({
      ...item, sourceId: source.id, sourceTitle: source.title,
      pageLabel: `PDF page(s) ${item.pages}`, kind: "Assessment section"
    }));
  }
  return (source.lessons || []).map(item => ({
    ...item, sourceId: source.id, sourceTitle: source.title,
    pages: item.startPage === item.endPage ? String(item.startPage) : `${item.startPage}–${item.endPage}`,
    pageLabel: `PDF pages ${item.startPage}–${item.endPage}`, kind: "Professional lesson"
  }));
}

function render() {
  const host = $("#study-library-results");
  if (!host || !catalog) return;
  const sources = catalog.sources.filter(s => activeSource === "ALL" || s.id === activeSource);
  const items = sources.flatMap(flattenItems).filter(item => {
    const haystack = [item.title, item.titleRu, item.sourceTitle, item.kind, ...(item.focus || [])].join(" ").toLowerCase();
    return !searchTerm || haystack.includes(searchTerm);
  });
  host.innerHTML = items.length ? items.map(item => `
    <article class="study-item">
      <div class="study-item-top"><span class="study-kind">${escapeHtml(item.kind)}</span><span class="study-pages">${escapeHtml(item.pageLabel || `PDF pages ${item.pages}`)}</span></div>
      <h3>${escapeHtml(item.title)}</h3>
      ${item.titleRu ? `<p class="study-translation">${escapeHtml(item.titleRu)}</p>` : ""}
      <p class="study-source">${escapeHtml(item.sourceTitle)}</p>
      <div class="study-tags">${(item.focus || []).map(tag => `<span>${escapeHtml(tag)}</span>`).join("")}</div>
    </article>`).join("") : '<p class="muted">No matching study sections. Change the search term or source filter.</p>';
  $("#study-library-count").textContent = `${items.length} sections / lessons`;
}

export async function initStudyLibrary() {
  const host = $("#study-library-results");
  if (!host) return;
  try {
    const response = await fetch("./data/study-library-catalog.json");
    if (!response.ok) throw new Error("Study catalog could not be loaded.");
    catalog = await response.json();
    const sourceSelect = $("#study-source");
    sourceSelect.innerHTML = '<option value="ALL">All sources</option>' + catalog.sources.map(s =>
      `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)} (${s.year})</option>`
    ).join("");
    $("#study-search").addEventListener("input", event => {
      searchTerm = event.target.value.trim().toLowerCase();
      render();
    });
    sourceSelect.addEventListener("change", event => {
      activeSource = event.target.value;
      render();
    });
    render();
  } catch (error) {
    host.innerHTML = `<p class="form-message">${escapeHtml(error.message || error)}</p>`;
  }
}

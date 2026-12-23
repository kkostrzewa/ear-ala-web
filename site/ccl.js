// Suggested form values from the item's entry on the Commerce Control List.
// The engine's `suggestions` gives what the model's generated tables read from
// the entry; this file words it, compares it with the answers in the form and
// draws the entry's text. It never says what an ECCN controls, and no wording
// here may read as "no license required".
(function (root) {
  "use strict";

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // The fields that get a suggestion. `from` names the engine's answer.
  const FIELDS = [
    { key: "columns", path: "chart.columns", section: 7, label: "Country Chart columns", from: "columns" },
    { key: "refers", path: "chart.refers_to_any_other_provision", section: 7, label: "Refers to another provision", from: "refers_to_other_provision" },
    { key: "beyond", path: "chart.refers_to_other_provision", section: 7, label: "Refers to one other than §§ 742.4(a) and 742.6(a)", from: "refers_beyond_742_4_a_and_742_6_a" },
    { key: "a5", path: "gp.facts.worldwide.ns_entry_references_a_5", section: 8, label: "References § 742.4(a)(5)", from: "cites_742_4_a_5", cite: "§ 742.4(a)(5)" },
    { key: "a10", path: "gp.facts.worldwide.rs_entry_references_a_10", section: 8, label: "References § 742.6(a)(10)", from: "cites_742_6_a_10", cite: "§ 742.6(a)(10)" },
    { key: "a15", path: "gp.facts.worldwide.rs_entry_references_a_15", section: 8, label: "References § 742.6(a)(15)", from: "cites_742_6_a_15", cite: "§ 742.6(a)(15)" },
  ];

  const entryOf = (eccn) => eccn.split(".")[0];
  const noEntry = (eccn, date) => eccn === "EAR99"
    ? "EAR99 items have no entry on the Commerce Control List."
    : `The Commerce Control List as of ${date} has no entry ${entryOf(eccn)}. Check the ECCN.`;

  // Why the Country Chart table gives nothing.
  const WHY_CHART = {
    NoRow: (e) => `The license requirements table of ${entryOf(e)} has no row for ${e}. It may be controlled under another entry or by another agency. Read the entry.`,
    DeeperParagraphNeeded: (e) => `Paragraphs within ${e} have different controls. Enter a deeper paragraph in section 1.`,
    ParagraphNotListed: (e) => `The controls of ${entryOf(e)} differ by paragraph, and it lists no paragraph ${e}. Check the ECCN.`,
    NotReadable: (e) => `The license requirements of ${entryOf(e)} could not be read reliably. Read the entry and answer yourself.`,
    NoEntry: noEntry,
  };
  // The same for one reference.
  const WHY_CITE = {
    DeeperParagraphNeeded: (e, cite) => `The entry references ${cite} for part of ${e} only. Enter a deeper paragraph in section 1.`,
    NotReadable: (e, cite) => `The entry references ${cite} in words that could not be read reliably. Read the entry and answer yourself.`,
    NoEntry: (e, cite, date) => noEntry(e, date),
  };
  const CITED = { Cited: "yes", NotCited: "no", NotCitedForParagraph: "no" };

  // What the engine answered -> { eccn, chart, fields: { key: { value, why } },
  // warnings }. A value of null means no suggestion, and `why` says why.
  function read(eccn, r, date) {
    const fields = {};
    for (const f of FIELDS) {
      const v = r[f.from];
      if (f.cite) {
        const value = CITED[v] || null;
        fields[f.key] = { value, why: value ? "" : (WHY_CITE[v] || WHY_CITE.NotReadable)(eccn, f.cite, date) };
      } else if (r.chart === "Read") {
        fields[f.key] = { value: f.key === "columns" ? [...v] : v ? "yes" : "no", why: "" };
      } else {
        fields[f.key] = { value: null, why: (WHY_CHART[r.chart] || WHY_CHART.NotReadable)(eccn, date) };
      }
    }
    const warnings = [];
    if (r.states_requirement_in_words) {
      warnings.push(`The entry states a license requirement in words, for some or all destinations. <strong>No Country Chart column shows it, so
        the answers on this page may miss it.</strong> Read the table in the entry's text.`);
    }
    if (r.chart === "Read" && !r.columns.length) {
      warnings.push(`The entry names no Country Chart column for this paragraph. <strong>That is not the same as "no license required".</strong>`);
    }
    if (r.literal_reading_of_9a604_y) {
      warnings.push(`The columns rest on a literal reading of the entry that may be wrong: its NS and RS rows do not except .y until June 1, 2027.
        This is question 167 of the <a href="#" data-tab-link="questions">questions for legal review</a>.`);
    }
    if (r.named_by_742_4_a_5_and_742_6_a_10_but_not_citing) {
      warnings.push(`§§ 742.4(a)(5) and 742.6(a)(10) name this entry in their deemed export exclusions, as if they reached it, but the entry references
        neither. The suggested "no" may be wrong. This is question 165 of the <a href="#" data-tab-link="questions">questions for legal review</a>.`);
    }
    return { eccn, chart: r.chart, fields, warnings, inWords: Boolean(r.states_requirement_in_words) };
  }

  const isBlank = (v) => !v || !v.length;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const columnName = (c) => c.replace(/^([A-Z]{2})(\d)$/, "$1 Column $2");
  const valueText = (v) => Array.isArray(v) ? (v.length ? v.map(columnName).join(", ") : "none named") : v;

  // The line under a field: where its value stands against the suggestion.
  function noteHtml(field, s, current, date) {
    if (!s) return `<span class="badge">No suggestion</span> Enter the item's ECCN in section 1.`;
    const { value, why } = s.fields[field.key];
    if (value === null) {
      return `<span class="badge warn">No suggestion</span> ${isBlank(current) ? "Left blank. " : "This is your own answer. "}${esc(why)}`;
    }
    const src = `from the text of ${esc(entryOf(s.eccn))}, eCFR as of ${esc(date)}`;
    if (same(value, current)) {
      return `<span class="badge sugg">Suggestion</span> ${esc(valueText(value))}, ${src}. Check it, and change it if it is wrong.`;
    }
    return `<span class="badge warn">Not the suggestion</span> ${isBlank(current) ? "This is blank." : "This is your own answer."}
      Suggested: <strong>${esc(valueText(value))}</strong>, ${src}.
      <button type="button" class="link" data-suggest="${field.key}">Use the suggestion</button>`;
  }

  // The summary under the ECCN in section 1.
  function summaryHtml(s, ccl) {
    if (!s) return "";
    const e = ccl.entries[entryOf(s.eccn)];
    if (!e) return `<p><span class="badge warn">No suggestions</span> ${esc(noEntry(s.eccn, ccl.ecfr_date))}</p>`;
    const lines = new Map(); // one line for the fields that share a reason
    for (const f of FIELDS) {
      const { value, why } = s.fields[f.key];
      const k = value === null ? why : f.key;
      const l = lines.get(k) || { value, why, labels: [] };
      l.labels.push(`${f.label} (section ${f.section})`);
      lines.set(k, l);
    }
    return `<p><strong>${rich(e.heading)}</strong></p>
      <p>Suggested from the entry's text, eCFR as of ${esc(ccl.ecfr_date)}. These are suggestions to check, not answers:</p>
      <ul>${[...lines.values()].map((l) => l.value === null
        ? `<li>${esc(l.labels.join("; "))}: <strong>left blank.</strong> ${esc(l.why)}</li>`
        : `<li>${esc(l.labels[0])}: <strong>${esc(valueText(l.value))}</strong></li>`).join("")}</ul>
      ${s.warnings.map((w) => `<p>${w}</p>`).join("")}
      <p class="small">The classification stays your judgment, and the page may not notice a paragraph that does not exist. It suggests nothing for
        the entry's "NS controlled" question below or its License Exceptions (section 9).
        <button type="button" class="link" data-show-entry="1">Read the entry's text</button></p>`;
  }

  // Text with superscripts and subscripts: a string, or a list of strings and
  // { sup } or { sub }.
  function rich(t) {
    if (!Array.isArray(t)) return esc(t);
    return t.map((x) => typeof x === "string" ? esc(x)
      : x.sup !== undefined ? `<sup>${rich(x.sup)}</sup>` : x.sub !== undefined ? `<sub>${rich(x.sub)}</sub>` : esc(JSON.stringify(x))).join("");
  }

  function blockHtml(b) {
    if (b.table) {
      const rows = (list, tag) => (list || []).map((r) => "<tr>" + r.map((c) => `<${tag}>${rich(c)}</${tag}>`).join("") + "</tr>").join("");
      return `<div class="scroll"><table class="ccl">${b.table.caption ? `<caption>${[].concat(b.table.caption).map(rich).join(" ")}</caption>` : ""}
        <thead>${rows(b.table.head, "th")}</thead><tbody>${rows(b.table.body, "td")}</tbody>${b.table.foot ? `<tfoot>${rows(b.table.foot, "td")}</tfoot>` : ""}</table></div>`;
    }
    if (b.note !== undefined) return `<div class="cclnote"><strong>${rich(b.note)}</strong>${b.paragraphs.map((p) => `<p>${rich(p)}</p>`).join("")}</div>`;
    if (b.heading !== undefined) return `<p><strong>${rich(b.heading)}</strong></p>`;
    if (b.image !== undefined) return `<p class="missing">[A formula stands here in the eCFR as a picture. This page does not show it.]</p>`;
    return `<p>${rich(b.text)}</p>`;
  }

  // The entry's own text, with the date it is from.
  function entryHtml(s, ccl) {
    const key = s && entryOf(s.eccn), e = s && ccl.entries[key];
    if (!e) return `<p class="none">${s ? esc(noEntry(s.eccn, ccl.ecfr_date)) : "Enter the item's ECCN in section 1 to see its entry on the Commerce Control List."}</p>`;
    const refused = Object.hasOwn(ccl.refused, key)
      ? `<details class="special"><summary>Why the license requirements of ${esc(key)} could not be read</summary><p class="small">${esc(ccl.refused[key])}</p></details>` : "";
    return `<div class="label">The text of ${esc(key)}, eCFR as of ${esc(ccl.ecfr_date)}</div>
      <div class="entry" tabindex="0" role="region" aria-label="Text of ${esc(key)}"><p><strong>${rich(e.heading)}</strong></p>
        ${(e.editorial_notes || []).concat(e.blocks).map(blockHtml).join("")}</div>
      <div class="help">Notes that cover several entries, such as those at the start of a category, are not shown here. Read them in the
        <a href="https://www.ecfr.gov/current/title-15/subtitle-B/chapter-VII/subchapter-C/part-774/appendix-Supplement%20No.%201%20to%20Part%20774" target="_blank" rel="noopener">Commerce Control List</a>,
        which may have changed since ${esc(ccl.ecfr_date)}.</div>${refused}`;
  }

  const api = { FIELDS, read, isBlank, same, noteHtml, summaryHtml, entryHtml, rich };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Ccl = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

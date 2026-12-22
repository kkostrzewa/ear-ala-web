// The sync status strip: how much of the EAR the model implements, and whether
// its quotes still match the eCFR. The facts come from a file that ear-ala
// publishes (ear-ala README, "Sync status file"). This only words and shows
// them. Anything missing or unreadable is left out or shown as unknown, never
// as in sync.
(function (root) {
  "use strict";

  const URL = "https://raw.githubusercontent.com/kkostrzewa/ear-ala/status/sync-status.json";
  // The file is refreshed weekly: this old means that two runs were missed.
  const MAX_AGE_DAYS = 15;
  const DISCLAIMER = "This project is not legal advice.";
  // Shown in every state: "in sync" is about the quotes, not the code.
  const NOT_REVIEWED = "No person has reviewed the code.";
  const SCOPE_NOTE = "Covers only the text the model quotes, not the Commerce Control List (Part 774). " +
    "No person has reviewed the code against the regulation. " + DISCLAIMER;
  const LABELS = { in_sync: ["=", "In sync"], drifted: ["≠", "Out of date"], unknown: ["?", "Unknown"] };

  const isDate = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d));
  const date = (d) => (isDate(d) ? d : null);
  const days = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
  const percent = (n) => (typeof n === "number" && n >= 0 && n <= 100 ? `~${Math.round(n)}%` : null);
  const strings = (a) => (Array.isArray(a) ? a.filter((x) => typeof x === "string") : []);
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const short = (c) => (typeof c === "string" && c ? c.slice(0, 7) : "unknown commit");
  const cite = (c) => (/^\d/.test(c) ? "§ " + c : c);

  function changed(r) {
    const p = strings(r.changed_paragraphs).length;
    const t = strings(r.changed_tables).length;
    return [p && plural(p, "paragraph"), t && plural(t, "table")].filter(Boolean).join(" and ");
  }

  function driftText(r) {
    const n = r.days_out_of_date;
    const c = changed(r);
    return "Quoted text out of date" + (Number.isInteger(n) && n > 0 ? ` by at least ${plural(n, "day")}` : "") +
      (c ? ` (${c} changed)` : "") + ".";
  }

  // Which model the file describes, compared with the one this page runs.
  function compareModels(s, model) {
    if (s.model_commit && s.model_commit === model.model_commit) return { same: true, applies: true };
    const a = date(model.model_commit_date);
    const b = date(s.model_commit_date);
    const at = (c, d) => `(${short(c)}${d ? ", " + d : ""})`;
    const mine = at(model.model_commit, a);
    const theirs = at(s.model_commit, b);
    const line = a && b && a !== b
      ? `This page runs ${a < b ? "an older" : "a newer"} model ${mine} than the one described here ${theirs}.`
      : `This page runs a different model ${mine} from the one described here ${theirs}.`;
    // Quotes taken on another date are not the quotes that were checked.
    if (date(s.pinned_date) && s.pinned_date === model.snapshot_date) {
      return { applies: true, line: line + " The figures are for the one described here." };
    }
    return { applies: false, line: line + ` This page quotes the eCFR as of ${date(model.snapshot_date) || "an unknown date"}` +
      `${date(s.pinned_date) ? `, that one as of ${s.pinned_date}` : ""}, so its sync result does not apply to this page.` };
  }

  // What to show. `s` is the parsed file, or null if it could not be loaded;
  // `model` is EAR_LAW; `today` is YYYY-MM-DD (UTC).
  function view(s, model, today) {
    const usable = s && typeof s === "object" && s.schema_version === 1 && Object.hasOwn(LABELS, s.state);
    if (!usable) {
      return { state: "unknown", text: "Sync status unknown.", version: null, rows: [], note: SCOPE_NOTE };
    }
    const last = date(s.last_successful_check);
    const checked = date(s.ecfr_date_checked);
    const age = last ? days(last, today) : NaN;
    const versions = compareModels(s, model || {});
    const fresh = age >= -1 && age <= MAX_AGE_DAYS;   // -1: the clock may be a day behind
    const state = s.state !== "unknown" && fresh && checked && versions.applies ? s.state : "unknown";

    const pct = percent(s.implemented_percent);
    const text = (pct ? `${pct} of EAR section text implemented. ` : "") + {
      in_sync: () => `Quoted text matches the eCFR as of ${checked}.`,
      drifted: () => driftText(s),
      unknown: () => "Sync status unknown" + (last ? `: last successful check was ${last}.` : "."),
    }[state]();

    // What the last successful check found, if that is not the answer above.
    const known = s.state === "unknown" ? s.last_successful_result : s;
    const result = known && typeof known === "object" ? known : {};
    const rows = [];
    const row = (name, value) => value && rows.push([name, value]);
    if (state === "unknown" && date(result.ecfr_date_checked)) {
      row("Last successful check found", result.state === "drifted" ? driftText(result)
        : result.state === "in_sync" ? `Quoted text matched the eCFR as of ${result.ecfr_date_checked}.` : null);
    }
    row("Changed paragraphs", strings(result.changed_paragraphs).map(cite).join(", "));
    row("Changed tables", strings(result.changed_tables).join(", "));
    row("Amended, our quotes unchanged", strings(result.amended_without_quote_change).map(cite).join(", "));
    row("Pinned text", date(s.pinned_date) && `eCFR as of ${s.pinned_date}`);
    row("eCFR date checked", date(result.ecfr_date_checked));
    row("Last successful check", last);
    row("Quoted", percent(s.quoted_percent) && `${percent(s.quoted_percent)} of EAR section text`);
    return { state, text, version: versions.line || null, rows,
      note: typeof s.scope_note === "string" && s.scope_note ? s.scope_note : SCOPE_NOTE };
  }

  // The parsed file, or null on any failure.
  async function load(fetcher, timeoutMs = 10000) {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), timeoutMs);
    try {
      const r = await fetcher(URL, { signal: stop.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      return r.ok ? await r.json() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  function lineHtml(v) {
    const [symbol, label] = LABELS[v.state];
    return `<span class="st"><span aria-hidden="true">${symbol}</span> ${label}:</span> ${esc(v.text)} <strong>${NOT_REVIEWED} ${DISCLAIMER}</strong>`;
  }
  function detailsHtml(v) {
    return (v.rows.length ? `<table class="meta">${v.rows.map(([k, x]) =>
      `<tr><th scope="row">${esc(k)}</th><td>${esc(x)}</td></tr>`).join("")}</table>` : "") +
      `<p class="small">${esc(v.note)}</p>`;
  }

  function show(v, doc) {
    const el = (id) => doc.getElementById(id);
    el("sync").className = "sync " + v.state;
    el("sync-line").innerHTML = lineHtml(v);
    el("sync-version").textContent = v.version || "";
    el("sync-version").hidden = !v.version;
    el("sync-details").innerHTML = detailsHtml(v);
  }

  const api = { view, load, lineHtml, detailsHtml, URL, MAX_AGE_DAYS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else {
    root.SyncStatus = api;
    load(root.fetch.bind(root)).then((s) =>
      show(view(s, root.EAR_LAW, new Date().toISOString().slice(0, 10)), root.document));
  }
})(typeof globalThis !== "undefined" ? globalThis : this);

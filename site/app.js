// ear-ala explorer: the form, the result with its trace, and the reading pages.
// Plain JavaScript, no build step, so the site runs from a folder on disk.
(function () {
  "use strict";

  const E = window.EarAla;
  const LAW = window.EAR_LAW;
  const { parseEccn, parseEccnList, formatEccn } = window.Eccn;

  // ---------------------------------------------------------------- helpers

  const $ = (sel, el = document) => el.querySelector(sel);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // Light Markdown for the model's commentary: `code`, **bold**, numbered or
  // bulleted lists (with indented continuation lines), and plain paragraphs.
  function md(text) {
    const out = [];
    let list = null; // {tag, items}
    const closeList = () => {
      if (list) out.push(`<${list.tag}${list.start ? ` start="${list.start}"` : ""}>` + list.items.map((i) => "<li>" + inline(i) + "</li>").join("") + `</${list.tag}>`);
      list = null;
    };
    let para = [];
    const closePara = () => {
      const t = para.join(" ");
      // Short "§ 734.9(b), National Security rule" lines head a group.
      if (para.length) out.push(/^§ /.test(t) && t.length < 80 ? "<h4>" + inline(t) + "</h4>" : "<p>" + inline(t) + "</p>");
      para = [];
    };
    for (const line of String(text).split("\n")) {
      const item = /^\s*([*-]|(\d+)\.)\s+(.*)$/.exec(line);
      if (item) {
        closePara();
        const tag = item[2] ? "ol" : "ul";
        if (!list || list.tag !== tag) {
          closeList();
          list = { tag, items: [] };
          if (item[2]) list.start = +item[2];
        }
        list.items.push(item[3]);
      } else if (list && /^\s{2,}\S/.test(line)) {
        list.items[list.items.length - 1] += " " + line.trim();
      } else if (!line.trim()) {
        closeList();
        closePara();
      } else {
        closeList();
        para.push(line.trim());
      }
    }
    closeList();
    closePara();
    return out.join("");
  }
  function inline(t) {
    return esc(t)
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  }

  // "CongoDemocraticRepublic" -> "Congo Democratic Republic"
  function countryName(c) {
    if (c === "OtherCountry") return "Any other country";
    if (c === "CrimeaRegionOfUkraine") return "Crimea region of Ukraine (temporarily occupied)";
    return c.replace(/([a-z])([A-Z])/g, "$1 $2");
  }
  function groupName(g) {
    return g.replace(/^([DE])(\d)$/, "$1:$2");
  }
  const anchorId = (heading) => "p-" + heading.replace(/[^A-Za-z0-9]+/g, "-");

  // Paragraph lookup for the trace.
  const PARAS = new Map();
  for (const d of LAW.docs) for (const b of d.blocks) if (b.kind === "paragraph") PARAS.set(b.heading, b);
  const KNOWN = new Set(PARAS.keys());

  // ------------------------------------------------------------------ form

  // Which rules use each input, from ear-ala's README table.
  const FIELDS = {
    item: [
      { key: "classification", type: "eccn", label: "The item's ECCN", ph: "e.g. 3A090.a, 9A515.x, EAR99",
        help: "Classification is a judgment call. Give the paragraph, not just the entry, where (h) or (k) may apply: a bare 3B001 matches nothing in the (k) list." },
      { key: "located_outside_us", type: "bool", label: "The item is located outside the United States", def: true,
        help: "The introductory text of § 734.9 limits every rule to foreign-produced items located outside the United States." },
      { key: "kind", type: "kind", label: "What kind of item it is", help: "Used by (h)(1)(i)(B)(2). Integrated circuits are also \"components\"; choose the most specific kind." },
      { key: "ns_controlled", type: "bool", label: "Its ECCN carries national security (NS) controls",
        help: "Used by (b). Stands in for a Commerce Control List lookup, which is not modelled yet." },
      { key: "for_items", type: "eccns", label: "What the item is \"for\" (ECCNs, optional)", ph: "e.g. 3A090",
        help: "Only where a list names an item by what it is for, as in \"3E001 (for 3A090)\". Leave empty otherwise." },
      { key: "in_supp6_part746", type: "bool", label: "Identified in supplement no. 6 to part 746", help: "Used by (f). A tariff-code lookup that is not modelled." },
      { key: "in_supp7_part746", type: "bool", label: "Identified in supplement no. 7 to part 746", help: "Used by (f) and (j). A tariff-code lookup that is not modelled." },
    ],
    lineage: [
      { key: "direct_product_of", label: "\"Technology\" or \"software\" the item is a \"direct product\" of",
        help: "Prong (i) of every rule. Which technology an item came from is a judgment about lineage." },
      { key: "produced_by_plant_from", label: "\"Technology\" or \"software\" that the plant (or 'major component' of a plant) that made the item is a \"direct product\" of",
        help: "Prong (ii) of every rule." },
      { key: "contains_produced_by_foreign_plant_from", label: "For commodities the item contains that a plant outside the United States made: the \"technology\" or \"software\" behind that plant",
        help: "Used by (k)(1)(ii)(B). List only plants outside the United States." },
    ],
    transaction: [
      { key: "destinations_known", type: "countries", label: "Destinations there is \"knowledge\" the item is headed to",
        help: "Used by (f), (h), (j), (k). \"Knowledge\" (§ 772.1) is a judgment, so you list what is known." },
      { key: "party_headquarters", type: "countries", label: "Headquarters of every party to the transaction, and of each party's ultimate parent",
        help: "Used by (h), Note 6 to (h)(2)(ii). A fact about the parties, with no knowledge standard." },
      { key: "known_incorporation_into_non_ear99", type: "bool", label: "Known to be incorporated into a \"part\", \"component\", \"computer\" or \"equipment\" that is not EAR99",
        help: "Used by (h)(2)." },
      { key: "known_developer_headquarters", type: "countries", label: "For \"technology\": known headquarters of the developer and its ultimate parent",
        help: "Used by (h)(2)." },
      { key: "known_for_mask_or_ic_production", type: "bool", label: "Known to be for the \"production\" of a mask or an integrated circuit wafer or die",
        help: "Used by (h)(2)." },
      { key: "known_supercomputer_use_locations", type: "countries", label: "Where a \"supercomputer\" the item is known to be for is located or destined",
        help: "Used by (i)(2)(i)." },
      { key: "known_supercomputer_part_locations", type: "countries", label: "Where a \"supercomputer\" is located or destined, when the item is known to go into (or help develop or produce) a \"part\", \"component\" or \"equipment\" for it",
        help: "Used by (i)(2)(ii)." },
      { key: "known_cat3to9_incorporation_locations", type: "countries", label: "Where a Category 3–9 or supplement no. 7 \"part\", \"component\" or \"equipment\" the item is known to go into (or help develop or produce) is located or destined",
        help: "Used by (j)(2)(ii)." },
      { key: "known_government_parties", type: "countries", label: "Countries whose government is known to be a party to the transaction",
        help: "Used by (j)(3)." },
      { key: "known_ccl_or_supp6_7_incorporation_locations", type: "countries", label: "Where a CCL or supplement no. 6 or 7 \"part\", \"component\" or \"equipment\" the item is known to go into (or help develop or produce) is produced or destined",
        help: "Used by (f)(2)." },
    ],
  };

  const KIND_LABELS = {
    IntegratedCircuit: "Integrated circuit",
    Computer: "\"Computer\"",
    ElectronicAssembly: "\"Electronic assembly\"",
    Component: "\"Component\"",
    OtherKind: "None of these",
  };

  function blankTech() {
    return { classification: "", us_origin: true, subject_to_ear: true, requires_written_assurance: false, for_items: "" };
  }
  function blankState() {
    const s = { destination: "OtherCountry", item: {}, lineage: {}, transaction: {} };
    for (const f of FIELDS.item) s.item[f.key] = f.type === "bool" ? Boolean(f.def) : f.type === "kind" ? "OtherKind" : "";
    for (const f of FIELDS.lineage) s.lineage[f.key] = [];
    for (const f of FIELDS.transaction) s.transaction[f.key] = f.type === "bool" ? false : [];
    return s;
  }

  const EXAMPLES = [
    {
      label: "9A515 spacecraft part, made with U.S. 9E515 technology, shipped to China",
      set(s) {
        s.item.classification = "9A515.x";
        s.lineage.direct_product_of = [{ ...blankTech(), classification: "9E515" }];
        s.destination = "China";
      },
    },
    {
      label: "3A090.a chip, made with U.S. 3E001 technology; buyer headquartered in China, headed there",
      set(s) {
        s.item.classification = "3A090.a";
        s.item.kind = "IntegratedCircuit";
        s.lineage.direct_product_of = [{ ...blankTech(), classification: "3E001" }];
        s.destination = "China";
        s.transaction.destinations_known = ["China"];
        s.transaction.party_headquarters = ["China"];
      },
    },
    {
      label: "Same chip, but the buyer is headquartered in Vietnam",
      set(s) {
        EXAMPLES[1].set(s);
        s.destination = "Vietnam";
        s.transaction.destinations_known = ["Vietnam"];
        s.transaction.party_headquarters = ["Vietnam"];
      },
    },
    {
      label: "EAR99 item made with U.S. 3E001 technology, known to be headed to Russia",
      set(s) {
        s.item.classification = "EAR99";
        s.lineage.direct_product_of = [{ ...blankTech(), classification: "3E001" }];
        s.destination = "Russia";
        s.transaction.destinations_known = ["Russia"];
      },
    },
    {
      label: "Same EAR99 item, but identified in supplement no. 7 to part 746",
      set(s) {
        EXAMPLES[3].set(s);
        s.item.in_supp7_part746 = true;
      },
    },
    {
      label: "9A515 item located in the United States",
      set(s) {
        EXAMPLES[0].set(s);
        s.item.located_outside_us = false;
      },
    },
  ];

  let state = blankState();

  function countrySelect(value, attrs = "") {
    return `<select ${attrs}>` +
      E.countries.map((c) => `<option value="${c}"${c === value ? " selected" : ""}>${esc(countryName(c))}</option>`).join("") +
      "</select>";
  }

  function groupsBadge(c) {
    const gs = [...E.countryGroups(c)].map(groupName);
    return gs.length ? `<span class="groups">Country Groups ${gs.join(", ")}</span>` : `<span class="groups">in none of D:1–D:5, E:1, E:2</span>`;
  }

  function fieldHtml(path, f, value) {
    const id = path + "." + f.key;
    const help = f.help ? `<div class="help">${inline(f.help)}</div>` : "";
    if (f.type === "bool") {
      return `<div class="field bool"><label><input type="checkbox" data-path="${id}"${value ? " checked" : ""}> ${esc(f.label)}</label>${help}</div>`;
    }
    if (f.type === "kind") {
      const opts = [...E.itemKinds].map((k) => `<option value="${k}"${k === value ? " selected" : ""}>${esc(KIND_LABELS[k] || k)}</option>`).join("");
      return `<div class="field"><label>${esc(f.label)}<select data-path="${id}">${opts}</select></label>${help}</div>`;
    }
    if (f.type === "countries") {
      const chips = value.map((c, i) =>
        `<span class="chip">${esc(countryName(c))}<button type="button" data-remove="${id}" data-index="${i}" aria-label="Remove ${esc(countryName(c))}">×</button></span>`).join("");
      return `<div class="field"><div class="label">${esc(f.label)}</div><div class="chips">${chips || '<span class="none">none</span>'}</div>` +
        `<select data-add="${id}"><option value="">Add a country…</option>` +
        E.countries.filter((c) => !value.includes(c)).map((c) => `<option value="${c}">${esc(countryName(c))}</option>`).join("") +
        `</select>${help}</div>`;
    }
    // eccn / eccns
    return `<div class="field"><label>${esc(f.label)}<input type="text" data-path="${id}" value="${esc(value)}" placeholder="${esc(f.ph || "")}" spellcheck="false"></label><div class="err" data-err="${id}"></div>${help}</div>`;
  }

  function techRowsHtml(f, rows) {
    const body = rows.map((r, i) => {
      const p = `lineage.${f.key}.${i}`;
      return `<div class="tech">
        <label>ECCN<input type="text" data-path="${p}.classification" value="${esc(r.classification)}" placeholder="e.g. 3E001" spellcheck="false"></label>
        <label>For (optional)<input type="text" data-path="${p}.for_items" value="${esc(r.for_items)}" placeholder="e.g. 3B001" spellcheck="false"></label>
        <label class="b"><input type="checkbox" data-path="${p}.us_origin"${r.us_origin ? " checked" : ""}> U.S.-origin</label>
        <label class="b"><input type="checkbox" data-path="${p}.subject_to_ear"${r.subject_to_ear ? " checked" : ""}> Subject to the EAR</label>
        <label class="b" title="Supp. 2 to Part 748 (o)(3)(i); § 740.6. Used by (b)."><input type="checkbox" data-path="${p}.requires_written_assurance"${r.requires_written_assurance ? " checked" : ""}> Requires a written assurance</label>
        <button type="button" class="link" data-remove-tech="${f.key}" data-index="${i}">Remove</button>
        <div class="err" data-err="${p}"></div>
      </div>`;
    }).join("");
    return `<div class="field"><div class="label">${esc(f.label)}</div>${body || '<div class="none">none</div>'}
      <button type="button" class="add" data-add-tech="${f.key}">+ Add technology or software</button>
      <div class="help">${inline(f.help)}</div></div>`;
  }

  function renderForm() {
    const s = state;
    $("#fields").innerHTML = `
      <fieldset><legend>1. The item</legend>${FIELDS.item.map((f) => fieldHtml("item", f, s.item[f.key])).join("")}</fieldset>
      <fieldset><legend>2. Where it came from</legend>
        ${FIELDS.lineage.map((f) => techRowsHtml(f, s.lineage[f.key])).join("")}
        <div class="help">For each, the ECCN and three facts: whether it is of U.S. origin, whether it is subject to the EAR,
          and whether it requires a written assurance. "For" is only needed where a list says, for example, "3E001 (for 3B commodities)".</div>
      </fieldset>
      <fieldset><legend>3. Where it is going</legend>
        <div class="field"><label>Destination${countrySelect(s.destination, 'data-path="destination"')}</label>
          <div class="help">${groupsBadge(s.destination)}. Used by (b), (c) and (d), which test the destination itself.
            The model knows only the countries some modelled rule names; choose "Any other country" otherwise.</div></div>
      </fieldset>
      <fieldset><legend>4. What is known about the transaction</legend>
        ${FIELDS.transaction.map((f) => fieldHtml("transaction", f, s.transaction[f.key])).join("")}
      </fieldset>`;
  }

  function setPath(path, value) {
    const parts = path.split(".");
    let o = state;
    for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
    o[parts[parts.length - 1]] = value;
  }
  function getPath(path) {
    return path.split(".").reduce((o, k) => o[k], state);
  }

  // Build the engine's input; collect per-field errors.
  function buildInput() {
    const errors = {};
    const tryParse = (path, fn) => {
      try { return fn(); } catch (e) { errors[path] = e.message; return undefined; }
    };
    const s = state;
    const tech = (key) => s.lineage[key].map((r, i) => {
      const p = `lineage.${key}.${i}`;
      return {
        classification: tryParse(p, () => parseEccn(r.classification)),
        us_origin: r.us_origin, subject_to_ear: r.subject_to_ear,
        requires_written_assurance: r.requires_written_assurance,
        for_items: tryParse(p, () => parseEccnList(r.for_items)) || [],
      };
    });
    const item = {
      classification: tryParse("item.classification", () => parseEccn(s.item.classification)),
      located_outside_us: s.item.located_outside_us,
      direct_product_of: tech("direct_product_of"),
      produced_by_plant_from: tech("produced_by_plant_from"),
      ns_controlled: s.item.ns_controlled,
      contains_produced_by_foreign_plant_from: tech("contains_produced_by_foreign_plant_from"),
      for_items: tryParse("item.for_items", () => parseEccnList(s.item.for_items)) || [],
      kind: s.item.kind,
      in_supp7_part746: s.item.in_supp7_part746,
      in_supp6_part746: s.item.in_supp6_part746,
    };
    return { input: { item, destination: s.destination, transaction: { ...s.transaction } }, errors };
  }

  // ---------------------------------------------------------------- result

  const STEP_LABELS = {
    applies: "The rule applies",
    product_scope_met: "Product scope met",
    country_scope_met: "Country scope met",
    destination_scope_met: "Destination scope met",
    end_use_scope_met: "End-use scope met",
    party_gate_met: "Party test met (Note 6)",
    product_scope: "Product scope",
    direct_product_prong: "Prong (i): \"direct product\" of qualifying technology or software, and the item qualifies",
    plant_prong: "Prong (ii): made by a plant that is a \"direct product\" of qualifying technology or software, and the item qualifies",
    contains_prong: "Third prong: contains a commodity made by such a plant",
    met: "Product scope met",
    item_qualifies_for_direct_product: "The item qualifies for prong (i)",
    item_qualifies_for_plant: "The item qualifies for prong (ii)",
    item_qualifies_for_contains: "The item qualifies for the third prong",
  };
  const labelFor = (name) => STEP_LABELS[name] || (name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, " "));

  function valueHtml(v) {
    if (v === true) return '<span class="v yes">yes</span>';
    if (v === false) return '<span class="v no">no</span>';
    return "";
  }

  function chips(paragraphs) {
    return paragraphs
      .slice()
      .sort()
      .map((h) => `<button type="button" class="pchip" data-para="${esc(h)}">${esc(h.replace(/^§ /, "§ "))}</button>`)
      .join(" ");
  }

  function stepsHtml(steps, inProduct) {
    const shown = steps.filter((s) =>
      !s.isFunction && !["item", "destination", "transaction"].includes(s.name) &&
      (!s.isInput || s.definedByCaller) && !(inProduct && s.name === "met"));
    if (inProduct) shown.sort((a, b) => Number(a.isInput) - Number(b.isInput));
    return "<ul class=\"steps\">" + shown.map((s) => {
      const sub = s.sub ? stepsHtml(s.sub.steps, true) : "";
      const v = s.sub ? valueHtml(s.sub.steps.find((x) => x.name === "met")?.value) : valueHtml(s.value);
      return `<li><span class="sl">${esc(labelFor(s.name))}</span> ${v} ${chips(s.paragraphs)}${sub}</li>`;
    }).join("") + "</ul>";
  }

  let lastResult = null;

  function renderResult() {
    const { input, errors } = buildInput();
    document.querySelectorAll("[data-err]").forEach((el) => (el.textContent = ""));
    for (const [p, m] of Object.entries(errors)) {
      const el = document.querySelector(`[data-err="${CSS.escape(p)}"]`);
      if (el) el.textContent = m;
    }
    const out = $("#result");
    if (Object.keys(errors).length) {
      out.innerHTML = `<div class="verdict pending"><h2>Fix the highlighted fields</h2><p>The model runs once every ECCN is readable.</p></div>`;
      lastResult = null;
      return;
    }
    const r = E.evaluate(input);
    if (r.error) {
      out.innerHTML = `<div class="verdict error"><h2>The model could not run</h2><p>${esc(r.error)}</p></div>`;
      return;
    }
    const trace = JSON.parse(r.trace);
    lastResult = { input, result: r };
    const rules = window.TraceExplain.explain(trace, KNOWN);
    const met = rules.filter((x) => x.applies);
    let head;
    if (r.subject_to_ear) {
      head = `<div class="verdict yes"><h2>Subject to the EAR under § 734.9</h2>
        <p>Rules that apply: ${met.map((x) => `<a href="#${anchorId(x.title)}" data-goto="${esc(x.title)}">${esc(x.title)}</a>`).join("; ")}.</p></div>`;
    } else if (met.length && !input.item.located_outside_us) {
      head = `<div class="verdict no"><h2>Not subject to the EAR under the modelled rules</h2>
        <p>The tests of ${met.map((x) => esc(x.title.replace(/ FDP rule$/, ""))).join(", ")} are met, but the
        ${chips(["§ 734.9 introductory text"])} limits § 734.9 to items located outside the United States.</p></div>`;
    } else {
      head = `<div class="verdict no"><h2>Not subject to the EAR under the modelled rules</h2>
        <p>None of the modelled rules applies. Paragraphs (e) and (g) are not modelled yet, so this does not cover them.</p></div>`;
    }
    const cards = rules.map((x) => `
      <details class="rule ${x.applies ? "met" : ""}"${x.applies ? " open" : ""}>
        <summary><span class="dot"></span>${esc(x.title)} <span class="rv">${x.applies ? "applies" : "does not apply"}</span></summary>
        ${stepsHtml(x.steps, false)}
      </details>`).join("");
    out.innerHTML = head + `
      <p class="caveat">Applied to your answers on the left, which the model takes as given. Click a § to read its text.</p>
      <h3>How each rule came out</h3>${cards}
      <div class="quote-pop" id="quote-pop" hidden></div>
      <p class="small">Not modelled: § 734.9(a) (definitions), (e) (Entity List footnotes) and (g) (Russia/Belarus military end user).
        The model stops at "subject to the EAR"; whether a license is needed is a separate question.</p>
      <p class="small"><button type="button" class="link" id="dl-trace">Download the full execution trace (JSON)</button></p>`;
  }

  function showQuote(heading, anchorEl) {
    const b = PARAS.get(heading);
    const pop = $("#quote-pop");
    if (!b || !pop) return;
    pop.hidden = false;
    pop.innerHTML = `<div class="qh"><strong>${esc(b.heading)}</strong>
      <button type="button" class="link" data-goto="${esc(b.heading)}">Open in the rules</button>
      <button type="button" class="link" id="pop-close">Close</button></div>
      <blockquote class="reg">${esc(b.quote)}</blockquote>
      ${b.notes.map(md).join("")}
      ${b.sync && b.sync.drafting_notes ? `<div class="question"><strong>Question for legal review.</strong> ${inline(b.sync.drafting_notes)}</div>` : ""}`;
    anchorEl.closest("li, .verdict, details")?.after(pop);
  }

  // ------------------------------------------------------------- the rules

  function syncBadge(b) {
    const s = b.sync;
    if (!s) return '<span class="badge warn">not in the sync manifest</span>';
    const reviewedCurrent = s.code_reviewed_against === s.text_hash;
    const human = s.reviewed_by && !/Not yet reviewed by a person/.test(s.reviewed_by);
    return `<span class="badge">${esc(s.status)}</span>` +
      (s.in_force && s.in_force !== "yes" ? `<span class="badge warn">in force: ${esc(s.in_force)}</span>` : "") +
      (reviewedCurrent ? "" : '<span class="badge warn">code not reviewed against this text</span>') +
      `<span class="badge ${human ? "ok" : "warn"}" title="${esc(s.reviewed_by || "")}">${human ? "reviewed by a person" : "not yet reviewed by a person"}</span>`;
  }

  function renderRules() {
    const html = LAW.docs.map((d) => d.blocks.map((b) => {
      if (b.kind === "heading") {
        const tag = "h" + Math.min(b.level + 1, 4);
        return `<${tag} id="${anchorId(b.text)}">${esc(b.text)}</${tag}>` + b.notes.map(md).join("") +
          (b.code.length ? `<div class="code">${b.code.map((c) => `<pre>${esc(c.text)}</pre>`).join("")}</div>` : "");
      }
      const q = b.sync && b.sync.drafting_notes;
      return `<article class="para${q ? " has-q" : ""}" id="${anchorId(b.heading)}">
        <div class="ph"><h4>${esc(b.heading)}</h4>${syncBadge(b)}</div>
        <blockquote class="reg">${esc(b.quote)}</blockquote>
        ${b.notes.length ? `<div class="notes">${b.notes.map(md).join("")}</div>` : ""}
        ${q ? `<div class="question"><strong>Question for legal review.</strong> ${inline(q)}</div>` : ""}
        ${b.code.length ? `<div class="code">${b.code.map((c) => `<pre>${esc(c.text)}</pre>`).join("")}</div>` : ""}
        <div class="src">${esc(b.file)}, line ${b.line}</div>
      </article>`;
    }).join("")).join("");
    $("#rules").innerHTML = html;
  }

  function renderQuestions() {
    const qs = LAW.docs.flatMap((d) => d.blocks.filter((b) => b.kind === "paragraph" && b.sync && b.sync.drafting_notes));
    // Link "§ 734.9(b)" style mentions in the curated list to the rules page.
    const curated = LAW.readme_questions ? md(LAW.readme_questions) : "<p>None recorded.</p>";
    $("#questions").innerHTML = `
      <h2>The main questions</h2>
      <div class="curated">${curated}</div>
      <h2>Every note recorded against a paragraph</h2>
      <p>The model's sync manifest keeps a note on each paragraph where a reading was taken, the text looks
        inconsistent, or a fact is left to the user. Some are open questions; others only record the reading.</p>
      <ol class="qlist">` + qs.map((b) => `
      <li><div class="qhd"><a href="#${anchorId(b.heading)}" data-goto="${esc(b.heading)}">${esc(b.heading)}</a></div>
        <div class="question">${inline(b.sync.drafting_notes)}</div>
        <details><summary>The text</summary><blockquote class="reg">${esc(b.quote)}</blockquote></details></li>`).join("") + "</ol>";
  }

  function renderAbout() {
    const paras = [...PARAS.values()];
    const human = paras.filter((b) => b.sync && b.sync.reviewed_by && !/Not yet reviewed by a person/.test(b.sync.reviewed_by)).length;
    $("#about").innerHTML = `
      <h2>What this is</h2>
      <p>An executable reading of 15 CFR § 734.9, the Foreign-Direct Product rules. It answers one question:
        given the facts you supply about a foreign-produced item, do paragraphs (b), (c), (d), (f), (h), (i), (j) or (k)
        make it subject to the EAR, and under which rule? It stops there. It does not say whether a license is needed.</p>
      <p>The rules are written in <a href="https://catala-lang.org/">Catala</a>, a language designed for translating
        legislation into code paragraph by paragraph. The same Catala code is compiled to JavaScript for this page, so
        everything runs in your browser. Nothing you enter leaves your computer.</p>
      <h2>What it does not decide</h2>
      <p>Classification, "direct product" lineage, "knowledge" and Entity List status are judgment calls. They are
        inputs you supply, never computed. The answer is only as good as they are.</p>
      <h2>How to help</h2>
      <p>The most useful review is of the <a href="#" data-tab-link="questions">questions for legal review</a>: each is a
        reading the model takes where the text is unclear. Next is whether the plain-English reading under each quoted
        paragraph in <a href="#" data-tab-link="rules">Read the rules</a> is right. To report a result that looks wrong,
        use "Copy a link to this scenario" on the form and send the link.</p>
      <h2>Version</h2>
      <table class="meta">
        <tr><th>Regulation text</th><td>eCFR as of ${esc(LAW.snapshot_date || "unknown")}</td></tr>
        <tr><th>Model</th><td>ear-ala commit <code>${esc(LAW.model_commit.slice(0, 7))}</code> (${esc(LAW.model_commit_date)})</td></tr>
        <tr><th>Quoted paragraphs</th><td>${paras.length}</td></tr>
        <tr><th>Reviewed by a person</th><td>${human} of ${paras.length}</td></tr>
      </table>
      <h2>Disclaimer</h2>
      <p><strong>This project is not legal advice.</strong> It is an experimental model that no lawyer has reviewed yet,
        and its answers may be wrong, incomplete or out of date. Do not rely on it to decide whether an item is subject
        to the EAR or needs a license.</p>`;
  }

  // ------------------------------------------------------------ navigation

  function showTab(name) {
    document.querySelectorAll(".tabs [data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
    document.querySelectorAll(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + name));
  }
  function goto(heading) {
    showTab("rules");
    const el = document.getElementById(anchorId(heading));
    if (el) {
      el.scrollIntoView({ block: "start" });
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 1600);
    }
  }

  // Scenario in the URL hash, so a result can be sent back as a link.
  function encodeState() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(state))));
  }
  function loadFromHash() {
    const m = /^#s=(.+)$/.exec(location.hash);
    if (!m) return false;
    try {
      const s = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      state = Object.assign(blankState(), s);
      return true;
    } catch {
      return false;
    }
  }

  function wire() {
    document.querySelectorAll(".tabs [data-tab]").forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));
    $("#example").innerHTML += EXAMPLES.map((x, i) => `<option value="${i}">${esc(x.label)}</option>`).join("");
    $("#example").addEventListener("change", (e) => {
      if (e.target.value === "") return;
      state = blankState();
      EXAMPLES[+e.target.value].set(state);
      renderForm();
      renderResult();
    });
    $("#reset").addEventListener("click", () => {
      state = blankState();
      $("#example").value = "";
      renderForm();
      renderResult();
    });
    $("#share").addEventListener("click", async (e) => {
      const url = location.href.replace(/#.*$/, "") + "#s=" + encodeState();
      history.replaceState(null, "", url);
      try {
        await navigator.clipboard.writeText(url);
        e.target.textContent = "Link copied";
      } catch {
        e.target.textContent = "Link is in the address bar";
      }
      setTimeout(() => (e.target.textContent = "Copy a link to this scenario"), 2500);
    });

    const form = $("#form");
    form.addEventListener("input", (e) => {
      const p = e.target.dataset.path;
      if (!p) return;
      setPath(p, e.target.type === "checkbox" ? e.target.checked : e.target.value);
      if (p === "destination" || e.target.tagName === "SELECT") renderForm();
      renderResult();
    });
    form.addEventListener("change", (e) => {
      const add = e.target.dataset.add;
      if (add && e.target.value) {
        getPath(add).push(e.target.value);
        renderForm();
        renderResult();
      }
    });
    form.addEventListener("click", (e) => {
      const t = e.target;
      if (t.dataset.remove) {
        getPath(t.dataset.remove).splice(+t.dataset.index, 1);
      } else if (t.dataset.addTech) {
        state.lineage[t.dataset.addTech].push(blankTech());
      } else if (t.dataset.removeTech) {
        state.lineage[t.dataset.removeTech].splice(+t.dataset.index, 1);
      } else return;
      renderForm();
      renderResult();
    });

    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-para], [data-goto], [data-tab-link], #pop-close, #dl-trace");
      if (!t) return;
      if (t.id === "pop-close") { $("#quote-pop").hidden = true; return; }
      if (t.id === "dl-trace" && lastResult) {
        const blob = new Blob([JSON.stringify({ input: lastResult.input, trace: JSON.parse(lastResult.result.trace) }, null, 1)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "ear-ala-trace.json";
        a.click();
        return;
      }
      e.preventDefault();
      if (t.dataset.para) showQuote(t.dataset.para, t);
      else if (t.dataset.goto) goto(t.dataset.goto);
      else if (t.dataset.tabLink) showTab(t.dataset.tabLink);
    });
    $("#show-code").addEventListener("change", (e) => document.body.classList.toggle("show-code", e.target.checked));
  }

  // ------------------------------------------------------------------ start

  if (!E || !LAW) {
    $("#result").innerHTML = '<div class="verdict error"><h2>The model did not load</h2><p>engine.js or data/law.js is missing.</p></div>';
    return;
  }
  loadFromHash();
  wire();
  renderForm();
  renderResult();
  renderRules();
  renderQuestions();
  renderAbout();
})();

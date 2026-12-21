// Smoke tests for the built site: the compiled engine, the ECCN parser and
// the trace explanation. Run with: node tests/run.mjs
// These check the wiring, not the law: ear-ala's own Catala tests do that.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const site = new URL("../site/", import.meta.url).pathname;
const engine = require(site + "engine.js");
const E = engine.EarAla || globalThis.EarAla;
const { parseEccn, formatEccn } = require(site + "eccn.js");
const { explain, explainItem, explainScope, allHeadings } = require(site + "trace.js");
const lawSrc = readFileSync(site + "data/law.js", "utf8");
const LAW = JSON.parse(lawSrc.slice(lawSrc.indexOf("=") + 1).trim().replace(/;$/, ""));
const paragraphs = new Set(
  LAW.docs.flatMap((d) => d.blocks.filter((b) => b.kind === "paragraph").map((b) => b.heading)),
);
const allBlockHeadings = new Set(LAW.docs.flatMap((d) => d.blocks.map((b) => b.heading || b.text)));

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log("ok   " + name);
  } catch (e) {
    failures++;
    console.log("FAIL " + name + "\n     " + e.message);
  }
}

const nothingKnown = {
  destinations_known: [], known_incorporation_into_non_ear99: false,
  known_developer_headquarters: [], known_for_mask_or_ic_production: false,
  party_headquarters: [], known_supercomputer_use_locations: [],
  known_supercomputer_part_locations: [], known_cat3to9_incorporation_locations: [],
  known_government_parties: [], known_ccl_or_supp6_7_incorporation_locations: [],
};
const usTech = (eccn) => ({
  classification: parseEccn(eccn), us_origin: true, subject_to_ear: true,
  requires_written_assurance: false, for_items: [],
});
const item = (eccn, over = {}) => ({
  classification: parseEccn(eccn), located_outside_us: true, direct_product_of: [],
  produced_by_plant_from: [], ns_controlled: false,
  contains_produced_by_foreign_plant_from: [], for_items: [], kind: "OtherKind",
  in_supp7_part746: false, in_supp6_part746: false, ...over,
});
const facts = (over = {}) => ({ us_origin: false, from_enc_items: false, exclusions: [], ...over });
const dm = (over = {}) => ({
  form: "Commodity", total_value: 1000, us_content: [], app_exceeds_4a003b: false,
  app_exceeds_4a994b: false, destination_computer_tier3: false,
  for_advanced_node_ic_production: false, first_exporting_country_controls_it: false,
  military_commodity: false, excluded_by_742_4a4_or_742_6a6: false, to_footnote5_entity: false,
  known_advanced_node_logic_or_dram_production: false, one_time_report_filed: false, ...over,
});
const content = (eccn, value, over = {}) => ({
  classification: parseEccn(eccn), form: "Commodity", value, controlled: true, at_only: false,
  integrated_circuit: false, memory_circuit: false,
  encryption_authorization: "NoEncryptionAuthorization", ...over,
});
const run = (input) => {
  input = { facts: facts(), de_minimis: dm(), ...input };
  const r = E.evaluate(input);
  if (r.error) throw new Error("engine error: " + r.error);
  return { ...r, trace: JSON.parse(r.trace) };
};

test("ECCN parser round-trips", () => {
  for (const s of ["3A090", "3B001.c.1", "3A001.z", "9E515.y.1", "EAR99"]) {
    assert.equal(formatEccn(parseEccn(s)), s);
  }
  assert.deepEqual(parseEccn("3b001.a.4").paragraph, [["L", 1], ["N", 4]]);
  assert.throws(() => parseEccn("3X001"));
});

test("country tables come from the model", () => {
  assert.ok(E.countries.includes("China"));
  assert.ok(E.countries.includes("OtherCountry"));
  assert.deepEqual([...E.countryGroups("Macau")].sort(), ["D1", "D3", "D4"]);
});

test("9x515 item from U.S. 9E515 technology to China: (c) applies", () => {
  const r = run({ destination: "China", transaction: nothingKnown,
    item: item("9A515.a", { direct_product_of: [usTech("9E515")] }) });
  assert.ok(r.subject_to_ear);
  assert.ok(r.fdp_rules.includes("NineX515"));
  assert.deepEqual([...r.grounds], ["ForeignDirectProduct"]);
  const c = explainItem(r.trace, paragraphs).rules.find((x) => x.variable === "rule_c");
  assert.equal(c.applies, true);
  assert.equal(c.title, "§ 734.9(c) 9x515 FDP rule");
  const country = c.steps.find((s) => s.name === "country_scope_met");
  assert.deepEqual(country.paragraphs, ["§ 734.9(c)(2)"]);
});

test("same item located in the United States: § 734.3(a)(1), not § 734.9", () => {
  const r = run({ destination: "China", transaction: nothingKnown,
    item: item("9A515.a", { direct_product_of: [usTech("9E515")], located_outside_us: false }) });
  assert.equal(r.subject_to_ear, true);
  assert.deepEqual([...r.grounds], ["InUnitedStates"]);
  assert.deepEqual([...r.fdp_rules], []);
});

test("EAR99 item with no U.S. lineage: nothing applies", () => {
  const r = run({ destination: "OtherCountry", transaction: nothingKnown, item: item("EAR99") });
  assert.equal(r.subject_to_ear, false);
});

test("3A090.a chip from U.S. 3E001 technology, China party and destination: (h) applies", () => {
  const r = run({ destination: "China",
    transaction: { ...nothingKnown, destinations_known: ["China"], party_headquarters: ["China"] },
    item: item("3A090.a", { direct_product_of: [usTech("3E001")], kind: "IntegratedCircuit" }) });
  assert.deepEqual([...r.fdp_rules], ["AdvancedComputing"]);
});

test("de minimis: 30 % controlled U.S. content to Vietnam is above the 25 % level", () => {
  const r = run({ destination: "Vietnam", transaction: nothingKnown, item: item("EAR99"),
    de_minimis: dm({ us_content: [content("3A001", 300)] }) });
  assert.deepEqual([...r.grounds], ["AboveDeMinimis"]);
  assert.equal(r.us_content_share, 0.3);
  const x = explainItem(r.trace, paragraphs);
  const d = x.deMinimis.steps.find((s) => s.name === "twenty_five_percent_rule_available");
  assert.equal(d.value, true);
  assert.ok(d.paragraphs.includes("§ 734.4(d)"));
});

test("de minimis: 20 % is within the 25 % rule, money is passed in dollars", () => {
  const r = run({ destination: "Vietnam", transaction: nothingKnown, item: item("EAR99"),
    de_minimis: dm({ total_value: 1000.5, us_content: [content("3A001", 200.1)] }) });
  assert.equal(r.subject_to_ear, false);
  assert.ok(Math.abs(r.us_content_share - 0.2) < 1e-9);
});

test("no de minimis level: U.S. 9A515.a content to China", () => {
  const r = run({ destination: "China", transaction: nothingKnown, item: item("EAR99"),
    de_minimis: dm({ us_content: [content("9A515.a", 1)] }) });
  assert.deepEqual([...r.no_de_minimis_reasons], ["NineX515Or600SeriesAtoX"]);
  assert.deepEqual([...r.grounds], ["NoDeMinimisLevel"]);
});

test("exclusion: published U.S.-origin software, and the fired paragraph is traced", () => {
  const r = run({ destination: "OtherCountry", transaction: nothingKnown, item: item("4D001"),
    facts: facts({ us_origin: true, exclusions: ["Published"] }) });
  assert.equal(r.subject_to_ear, false);
  assert.equal(r.excluded, true);
  const ex = explainItem(r.trace, paragraphs).steps.find((s) => s.name === "excluded");
  assert.deepEqual(ex.fired, ["§ 734.3(b)(3)(i)"]);
});

test("enumerations the form offers come from the model", () => {
  assert.ok(E.exclusions.includes("Published"));
  assert.deepEqual([...E.forms], ["Commodity", "Software", "Technology"]);
  assert.ok(E.encryptionAuthorizations.includes("EncB1"));
});

test("every § heading in the trace exists in the extracted text", () => {
  const r = run({ destination: "China", transaction: nothingKnown,
    item: item("9A515.a", { direct_product_of: [usTech("9E515")] }),
    de_minimis: dm({ us_content: [content("3A001", 300)] }) });
  const missing = [...allHeadings(r.trace)].filter((h) => h.startsWith("§ ") && !allBlockHeadings.has(h));
  assert.deepEqual(missing, []);
});

test("every quoted paragraph has a sync entry", () => {
  const none = LAW.docs.flatMap((d) => d.blocks)
    .filter((b) => b.kind === "paragraph" && !b.sync).map((b) => b.cite);
  assert.deepEqual(none, []);
});

const chart = (over) => {
  const r = E.chart({ classification: null, columns: [], refers_to_other_provision: false,
    listed_in_footnote_10: false, ...over });
  if (r.error) throw new Error("engine error: " + r.error);
  return { ...r, trace: JSON.parse(r.trace) };
};

test("chart: the § 738.4(b)(3) sample, 2A000.a (NS 2, AT 1) to Chad", () => {
  const r = chart({ destination: "Chad", classification: parseEccn("2A000.a"), columns: ["NS2", "AT1"] });
  assert.equal(r.outcome, "LicenseRequired");
  assert.deepEqual([...r.grounds].map((g) => ({ ...g })), [{ column: "NS2" }]);
  assert.deepEqual([...r.marked_columns], ["NS2"]);
  const m = explainScope(r.trace, paragraphs, "CountryChart").steps.find((s) => s.name === "marked_columns");
  assert.ok(m.paragraphs.includes("§ 738.3(d)"), m.paragraphs.join(", "));
});

test("chart: footnote 7 ground and pass-through footnotes", () => {
  const r = chart({ destination: "India", classification: parseEccn("6A003.b.4.b"), columns: ["RS2", "AT1"] });
  assert.deepEqual([...r.grounds].map((g) => ({ ...g })), [{ footnote: 7 }]);
  assert.deepEqual([...r.footnotes_to_check], [7]);
});

test("chart: cross-reference rows and destinations not on the chart", () => {
  assert.equal(chart({ destination: "Cuba" }).cross_reference, "SeePart746");
  assert.equal(chart({ destination: "NorthKorea", columns: ["NS1"] }).cross_reference, "SeeSections742_19And746_4");
  assert.equal(chart({ destination: "OtherCountry", columns: ["NS1"] }).outcome, "NotOnChart");
  assert.equal(chart({ destination: "Canada", columns: ["NS1"], refers_to_other_provision: true }).outcome,
    "NoChartRequirementButSeeOtherProvision");
});

test("chart columns and every chart row come from the model", () => {
  assert.equal(E.chartColumns.length, 16);
  assert.ok(E.countries.includes("Chad") && E.countries.includes("Liechtenstein"));
});

test("bad input is reported, not thrown", () => {
  const r = E.evaluate({ destination: "Atlantis", transaction: nothingKnown, item: item("EAR99"),
    facts: facts(), de_minimis: dm() });
  assert.match(r.error, /Atlantis/);
});

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");

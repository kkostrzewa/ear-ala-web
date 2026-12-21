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
const { explain, allHeadings } = require(site + "trace.js");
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
const run = (input) => {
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
  assert.ok(r.applicable_rules.includes("NineX515"));
  const c = explain(r.trace, paragraphs).find((x) => x.variable === "rule_c");
  assert.equal(c.applies, true);
  assert.equal(c.title, "§ 734.9(c) 9x515 FDP rule");
  const country = c.steps.find((s) => s.name === "country_scope_met");
  assert.deepEqual(country.paragraphs, ["§ 734.9(c)(2)"]);
});

test("same item located in the United States: nothing applies", () => {
  const r = run({ destination: "China", transaction: nothingKnown,
    item: item("9A515.a", { direct_product_of: [usTech("9E515")], located_outside_us: false }) });
  assert.equal(r.subject_to_ear, false);
  assert.deepEqual([...r.applicable_rules], []);
});

test("EAR99 item with no U.S. lineage: nothing applies", () => {
  const r = run({ destination: "OtherCountry", transaction: nothingKnown, item: item("EAR99") });
  assert.equal(r.subject_to_ear, false);
});

test("3A090.a chip from U.S. 3E001 technology, China party and destination: (h) applies", () => {
  const r = run({ destination: "China",
    transaction: { ...nothingKnown, destinations_known: ["China"], party_headquarters: ["China"] },
    item: item("3A090.a", { direct_product_of: [usTech("3E001")], kind: "IntegratedCircuit" }) });
  assert.deepEqual([...r.applicable_rules], ["AdvancedComputing"]);
});

test("every § heading in the trace exists in the extracted text", () => {
  const r = run({ destination: "China", transaction: nothingKnown,
    item: item("9A515.a", { direct_product_of: [usTech("9E515")] }) });
  const missing = [...allHeadings(r.trace)].filter((h) => h.startsWith("§ ") && !allBlockHeadings.has(h));
  assert.deepEqual(missing, []);
});

test("every quoted paragraph has a sync entry", () => {
  const none = LAW.docs.flatMap((d) => d.blocks)
    .filter((b) => b.kind === "paragraph" && !b.sync).map((b) => b.cite);
  assert.deepEqual(none, []);
});

test("bad input is reported, not thrown", () => {
  const r = E.evaluate({ destination: "Atlantis", transaction: nothingKnown, item: item("EAR99") });
  assert.match(r.error, /Atlantis/);
});

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");

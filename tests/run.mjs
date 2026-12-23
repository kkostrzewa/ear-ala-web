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
const cclSrc = readFileSync(site + "data/ccl.js", "utf8");
const CCL = JSON.parse(cclSrc.slice(cclSrc.indexOf("=") + 1).trim().replace(/;$/, ""));
const Ccl = require(site + "ccl.js");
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
  informed_by_bis_subject_to_ear: false,
  known_footnote1_incorporation_or_use: false,
  known_footnote1_party: false,
  known_footnote3_incorporation_or_use: false,
  known_footnote3_party: false,
  known_footnote4_incorporation_or_use: false,
  known_footnote4_party: false,
  known_footnote5_incorporation: false,
  known_footnote5_party: false,
  known_advanced_node_facility_incorporation_locations: [],
  known_advanced_node_facility_party_locations: [],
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
const noInfo = {
  published: { unclassified: true, made_public_without_restriction: false, submitted_to: "NotSubmitted",
    submitted_for_publication: false, firearm_files_posted_online: false },
  fundamental_research: { arises_from_fundamental_research: false, free_to_publish_apart_from_review: false,
    prepublication_review: "NoReview" },
  patents: { contained_in: [], invention_secrecy_order: false },
  standards: { released_for_standards_related_activity: false, anti_terrorism_only: false,
    cryptographic_paragraph_conditions: false, for_9a515_a_4: false, standard_published: false,
    intent_standard_published: false },
};
const facts = (over = {}) => ({ us_origin: false, from_enc_items: false, exclusions: [], ...noInfo, ...over });
const dm = (over = {}) => ({
  form: "Commodity", total_value: 1000, us_content: [], app_exceeds_4a003b: false,
  app_exceeds_4a994b: false, destination_computer_tier3: false,
  for_advanced_node_ic_production: false, first_exporting_country_controls_it: false,
  military_commodity: false, to_footnote5_entity: false,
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
    facts: facts({ us_origin: true, published: { ...noInfo.published, made_public_without_restriction: true } }) });
  assert.equal(r.subject_to_ear, false);
  assert.equal(r.excluded, true);
  const ex = explainItem(r.trace, paragraphs).steps.find((s) => s.name === "excluded");
  assert.deepEqual(ex.fired, ["§ 734.3(b)(3)(i)"]);
});

test("the facts of §§ 734.7, 734.8 and 734.10 each reach the model", () => {
  const excludedBy = (over, eccn = "4D001") => {
    const r = run({ destination: "OtherCountry", transaction: nothingKnown, item: item(eccn), facts: facts({ us_origin: true, ...over }) });
    return explainItem(r.trace, paragraphs).steps.find((s) => s.name === "excluded").fired;
  };
  const p = (o) => ({ published: { ...noInfo.published, ...o } });
  assert.deepEqual(excludedBy({}), []);
  assert.deepEqual(excludedBy(p({ submitted_to: "OpenConferenceOrganizers", submitted_for_publication: true })), ["§ 734.3(b)(3)(i)"]);
  assert.deepEqual(excludedBy(p({ made_public_without_restriction: true, unclassified: false })), []);
  assert.deepEqual(excludedBy(p({ made_public_without_restriction: true, firearm_files_posted_online: true })), []);
  const research = { arises_from_fundamental_research: true, free_to_publish_apart_from_review: true };
  assert.deepEqual(excludedBy({ fundamental_research: { ...research, prepublication_review: "PatentRightsOnly" } }), ["§ 734.3(b)(3)(ii)"]);
  assert.deepEqual(excludedBy({ fundamental_research: { ...research, prepublication_review: "OtherReview" } }), []);
  const patent = { contained_in: ["PatentOrOpenApplication"], invention_secrecy_order: false };
  assert.deepEqual(excludedBy({ patents: patent }), ["§ 734.3(b)(3)(iv)"]);
  assert.deepEqual(excludedBy({ patents: { ...patent, invention_secrecy_order: true } }), []);
  const std = (o) => ({ standards: { ...noInfo.standards, released_for_standards_related_activity: true, ...o } });
  assert.deepEqual(excludedBy(std({ anti_terrorism_only: true, standard_published: true })), ["§ 734.3(b)(3)(iv)"]);
  assert.deepEqual(excludedBy(std({ cryptographic_paragraph_conditions: true, intent_standard_published: true }), "5E002"), ["§ 734.3(b)(3)(iv)"]);
  assert.deepEqual(excludedBy(std({ for_9a515_a_4: true, standard_published: true }), "9E515.a"), ["§ 734.3(b)(3)(iv)"]);
});

test("a BIS notice is a ground of its own, traced to § 734.9(a)(3)", () => {
  const r = run({ destination: "OtherCountry", transaction: { ...nothingKnown, informed_by_bis_subject_to_ear: true }, item: item("EAR99") });
  assert.deepEqual([...r.fdp_rules], ["IsInformed"]);
  assert.deepEqual([...r.grounds], ["ForeignDirectProduct"]);
  const s = explainItem(r.trace, paragraphs).fdpSteps.find((x) => x.name === "informed_by_bis");
  assert.equal(s.value, true);
  assert.deepEqual(s.paragraphs, ["§ 734.9(a)(3)"]);
});

test("§ 734.9(e) and (g): each Entity List fact reaches the model, traced to its paragraph", () => {
  const rules = (eccn, tech, over) => {
    const r = run({ destination: "Germany", transaction: { ...nothingKnown, ...over }, item: item(eccn, { direct_product_of: [usTech(tech)] }) });
    const applied = explainItem(r.trace, paragraphs).rules.filter((x) => x.applies).map((x) => x.title);
    return [[...r.fdp_rules], applied];
  };
  const [f1, f4, f5] = ["(e)(1) Footnote 1", "(e)(2) Footnote 4"].map((t) => "§ 734.9" + t)
    .concat("§ 734.9(e)(3) Footnote 5 and \"advanced-node integrated circuits\"");
  assert.deepEqual(rules("EAR99", "5E991", {}), [[], []]);
  for (const k of ["known_footnote1_incorporation_or_use", "known_footnote1_party"])
    assert.deepEqual(rules("EAR99", "5E991", { [k]: true }), [["EntityListFootnote1"], [f1]], k);
  for (const k of ["known_footnote3_incorporation_or_use", "known_footnote3_party"])
    assert.deepEqual(rules("EAR99", "2E001", { [k]: true }), [["RussiaBelarusMilitary"],
      ["§ 734.9(g) Russia/Belarus-Military End User and Procurement FDP rule"]], k);
  for (const k of ["known_footnote4_incorporation_or_use", "known_footnote4_party"])
    assert.deepEqual(rules("EAR99", "5E002", { [k]: true }), [["EntityListFootnote4"], [f4]], k);
  for (const k of ["known_footnote5_incorporation", "known_footnote5_party"])
    assert.deepEqual(rules("3B993", "3E993", { [k]: true }), [["EntityListFootnote5"], [f5]], k);
  for (const k of ["known_advanced_node_facility_incorporation_locations", "known_advanced_node_facility_party_locations"])
    assert.deepEqual(rules("3B993", "3E993", { [k]: ["China"] }), [["EntityListFootnote5"], [f5]], k);
});

test("every transaction field the form offers is one the engine reads, and the reverse", () => {
  const src = readFileSync(new URL("../engine/src/engine.ml", import.meta.url), "utf8");
  const read = [.../let transaction \(v[\s\S]*?\n  }/.exec(src)[0].matchAll(/v "(\w+)"/g)].map((m) => m[1]).sort();
  const form = /\n    transaction: \[([\s\S]*?)\n    \],/.exec(readFileSync(site + "app.js", "utf8"))[1];
  assert.deepEqual([...form.matchAll(/\{ key: "(\w+)"/g)].map((m) => m[1]).sort(), read);
  assert.deepEqual(Object.keys(nothingKnown).sort(), read);
});

test("every button that closes a notice is one the click handler listens for", () => {
  const app = readFileSync(site + "app.js", "utf8");
  const ids = [...app.matchAll(/id="([\w-]+-done)"/g)].map((m) => m[1]);
  const listened = /e\.target\.closest\("(\[data-para\][^\n]*)"\)/.exec(app)[1].split(", ");
  assert.ok(ids.length >= 4);
  for (const id of ids) {
    assert.ok(listened.includes("#" + id), id);
    assert.ok(app.includes(`t.id === "${id}"`), id);
  }
});

test("enumerations the form offers come from the model", () => {
  assert.ok(E.exclusions.includes("CatalogCourse"));
  // Older links may hold these; app.js asks for the new facts instead (RETIRED).
  for (const x of ["Published", "FundamentalResearch", "PatentInformation"]) assert.ok(!E.exclusions.includes(x), x);
  // The form's defaults are the first of each.
  assert.equal(E.submissionRecipients[0], "NotSubmitted");
  assert.equal(E.prepublicationReviews[0], "NoReview");
  assert.equal(E.patentDocuments.length, 4);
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

const GP = require(site + "gp.js");
const gpRun = (over = {}, factsOver = {}) => {
  const f = GP.toFacts({ ...GP.blankFacts(), ...factsOver });
  const { for_items = [], columns = [], ...rest } = over;
  const r = E.generalProhibitions({ destination: "Germany", activity: "Export", deemed: false, transaction: nothingKnown,
    facts: facts({ us_origin: true }), de_minimis: dm(), item: item("EAR99", { located_outside_us: false }),
    chart: { columns, refers_to_other_provision: false, listed_in_footnote_10: false },
    ns_facts: f.ns, rs_facts: { ...f.rs, for_items: for_items.map(parseEccn) }, russia_facts: GP.blankRussia(), ...rest });
  if (r.error) throw new Error("engine error: " + r.error);
  return { ...r, trace: JSON.parse(r.trace) };
};

test("General Prohibitions: a transfer within China, with the requirement next to the answers", () => {
  const r = gpRun({ destination: "China", activity: "TransferInCountry", item: item("3A090.a"), columns: ["NS1", "RS1", "AT1"] });
  assert.deepEqual([...r.prohibitions].slice(0, 3), ["DoesNotApply", "DoesNotApply", "DoesNotApply"]);
  assert.deepEqual([...r.rs_requirements], ["RsAdvancedComputing"]);
  assert.deepEqual([...r.prohibitions].slice(3), Array(7).fill("NotModelled"));
});

test("General Prohibitions: what the item is for reaches the model", () => {
  const over = { item: item("5D001", { located_outside_us: false }), columns: ["AT1"] };
  assert.equal(gpRun(over).license_to_all_destinations, false);
  const r = gpRun({ ...over, for_items: ["5A001.f.1"] });
  assert.equal(r.license_to_all_destinations, true);
  assert.equal(r.prohibitions[0], "Applies");
});

test("General Prohibitions: Three applies on a requirement of part 742, and is otherwise not modelled", () => {
  const over = { destination: "China", activity: "Reexport", facts: facts(),
    item: item("9A515", { direct_product_of: [usTech("9E515")] }) };
  const r = gpRun({ ...over, columns: ["NS1", "RS1"] });
  assert.deepEqual([...r.fdp_rules], ["NineX515"]);
  assert.deepEqual([...r.ns_requirements, ...r.rs_requirements], ["NsColumn1", "RsColumn1"]);
  assert.equal(r.prohibitions[2], "Applies");
  assert.equal(gpRun(over).prohibitions[2], "NotModelled");
});

test("General Prohibitions: Hong Kong is left open", () => {
  const r = gpRun({ destination: "HongKong", item: item("3A090.a", { located_outside_us: false }) });
  assert.equal(r.prohibitions[0], "NotModelled");
  assert.deepEqual([...r.rs_hong_kong_not_determined], ["RsAdvancedComputing"]);
});

test("General Prohibitions: places and yes/no answers reach the model", () => {
  const b = GP.blankFacts();
  const it = { item: item("0A919", { located_outside_us: true }), activity: "Reexport", columns: ["RS1"], destination: "Iraq" };
  const by = (v) => [...gpRun(it, { military: { military_deployment: v } }).rs_requirements];
  assert.deepEqual(by(""), ["RsMilitaryCommodities"]);
  assert.deepEqual(by("NotADeployment"), ["RsMilitaryCommodities"]);
  assert.deepEqual(by("Germany"), []);
  assert.deepEqual(by("UnitedStates"), []);
  const fn5 = (v) => [...gpRun({ item: item("3B993", { located_outside_us: false }) }, { other: { ...b.other, to_footnote_5_entity: v } }).rs_requirements];
  assert.deepEqual([fn5(""), fn5("no"), fn5("yes")], [[], [], ["RsFootnote5Entity"]]);
});

test("General Prohibitions: the model works out the ground § 742.6(a)(11) asks about", () => {
  const b = GP.blankFacts();
  const other = { other: { ...b.other, to_footnote_5_entity: "yes" } };
  const go = (over) => gpRun({ activity: "Reexport", destination: "Germany", facts: facts(), item: item("3B993", { direct_product_of: [usTech("3E993")] }),
    transaction: { ...nothingKnown, ...over } }, other);
  const e3 = go({ known_footnote5_party: true });
  assert.equal(e3.subject_under_734_4_a_9_or_734_9_e_3, true);
  assert.deepEqual([[...e3.rs_requirements], e3.prohibitions[2]], [[], "NotModelled"]);
  const notice = go({ informed_by_bis_subject_to_ear: true });
  assert.equal(notice.subject_under_734_4_a_9_or_734_9_e_3, false);
  assert.deepEqual([[...notice.rs_requirements], notice.prohibitions[2]], [["RsFootnote5Entity"], "Applies"]);
});

test("§ 734.4(a)(8): the exclusion comes from the reexport facts, and the two results agree", () => {
  const b = GP.blankFacts();
  const go = (percent, hq, over = {}) => {
    const f = GP.toFacts({ ...b, equipment: { ...b.equipment, entity_location: "Japan", entity_and_parent_headquarters: hq } });
    const input = { destination: "China", transaction: nothingKnown, facts: facts(), item: item("3B001.c"),
      de_minimis: dm({ total_value: 100, us_content: [content("3A001", percent, { integrated_circuit: true })] }) };
    const gp = { ...input, activity: "Reexport", deemed: false,
      chart: { columns: [], refers_to_other_provision: false, listed_in_footnote_10: false },
      ns_facts: f.ns, rs_facts: { ...f.rs, for_items: [] }, russia_facts: GP.blankRussia(), ...over };
    const r = run(gp), g = E.generalProhibitions(gp), alone = run(input);
    if (g.error) throw new Error("engine error: " + g.error);
    assert.equal(r.subject_to_ear, g.subject_to_ear);
    assert.equal(r.a8_status, g.a8_status);
    // Without the facts, the item is never taken out of the EAR.
    assert.deepEqual([alone.subject_to_ear, alone.a8_status], [true, "AppliesExclusionNotStated"]);
    return [r.subject_to_ear, r.a8_status, g.ns_requirements.length, g.ns_hong_kong_not_determined.length, g.a_8_exclusion_undone_by_other_ground];
  };
  assert.deepEqual(go(1, ["Japan"]), [false, "NotAppliedExcluded", 0, 0, false]);
  assert.deepEqual(go(40, ["Japan"]), [true, "NotAppliedExcluded", 1, 0, true]);
  assert.deepEqual(go(1, ["China"]), [true, "Applies", 1, 0, false]);
  assert.deepEqual(go(1, ["HongKong"]), [true, "AppliesIfHongKongIsChina", 0, 1, false]);
  assert.deepEqual(go(40, ["HongKong"]), [true, "AppliesIfHongKongIsChina", 1, 0, true]);
  assert.deepEqual(go(1, []), [true, "AppliesExclusionNotStated", 1, 0, false]);
  assert.deepEqual(go(1, ["Japan"], { deemed: true }), [true, "Applies", 0, 0, false]);
});

test("§ 734.4(a)(8): the page has words for every status the model can give, and never clears the item", () => {
  assert.deepEqual([...E.a8Statuses].sort(), Object.keys(GP.A8).sort());
  assert.doesNotMatch(Object.values(GP.A8).join() + GP.A8_READING, /no license|excluded_by/i);
});

test("General Prohibitions: the model works out the ground §§ 742.4(a)(4)(ii) and 742.6(a)(6)(i)(A)(2) ask about", () => {
  const b = GP.blankFacts();
  // "yes" is an answer an old link can still hold: it must change nothing.
  const equipment = { ...b.equipment, entity_location: "Japan", entity_and_parent_headquarters: ["Japan"], subject_under_734_4_a_8_or_734_9_k: "yes" };
  const go = (over) => gpRun({ activity: "Reexport", destination: "China", facts: facts(), item: item("3B001.c", { direct_product_of: [usTech("3E992")] }),
    transaction: { ...nothingKnown, destinations_known: ["China"] }, ...over }, GP.readFacts({ equipment }));
  const k = go();
  assert.equal(k.subject_under_734_4_a_8_or_734_9_k, true);
  assert.deepEqual([[...k.ns_requirements, ...k.rs_requirements], k.prohibitions[2]], [[], "NotModelled"]);
  const usOrigin = go({ facts: facts({ us_origin: true }) });
  assert.equal(usOrigin.subject_under_734_4_a_8_or_734_9_k, false);
  assert.deepEqual([...usOrigin.ns_requirements, ...usOrigin.rs_requirements], ["NsSemiconductorEquipment", "RsSemiconductorEquipment"]);
  assert.equal(usOrigin.prohibitions[0], "Applies");
});

test("§ 746.8(a): each answer reaches the model, and the page has words for all it can return", () => {
  const go = (over, russia = {}) => {
    const r = gpRun({ destination: "Russia", activity: "Reexport", facts: facts(), item: item("3A001", { direct_product_of: [usTech("3E991")] }),
      transaction: { ...nothingKnown, destinations_known: ["Russia"] }, russia_facts: { ...GP.blankRussia(), ...russia }, ...over });
    return [[...r.russia_requirements], [...r.russia_excluded].map((x) => [x.requirement, x.exclusion]),
      r.russia_coalition_exclusion_not_determined, r.russia_a_1_despite_coalition_exclusion, r.prohibitions[2], r.prohibitions[5]];
  };
  const fdp = "RussiaBelarusCrimeaFdp";
  assert.deepEqual(go(), [["AnyEccn", fdp], [], true, false, "Applies", "Applies"]);
  assert.deepEqual(go({}, { shipped_from: "China" }), [["AnyEccn", fdp], [], false, false, "Applies", "Applies"]);
  assert.deepEqual(go({}, { shipped_from: "Germany" }), [["AnyEccn"], [[fdp, "CoalitionCountry"]], false, true, "Applies", "Applies"]);
  const phone = { activity: "Export", facts: facts({ us_origin: true }), item: item("5A992.c", { located_outside_us: false }) };
  assert.deepEqual(go(phone, { civil_end_user: "WhollyOwnedUs" })[0], ["AnyEccn"]);
  assert.deepEqual(go(phone, { civil_end_user: "WhollyOwnedUs", classified_in_accordance_with_740_17: true }),
    [[], [["AnyEccn", "MassMarketEncryption"]], false, false, "DoesNotApply", "NotModelled"]);
  assert.deepEqual(go({ ...phone, item: item("EAR99", { located_outside_us: false }) }), [[], [], false, false, "DoesNotApply", "NotModelled"]);

  assert.deepEqual(Object.keys(GP.CIVIL_END_USERS).sort(), [...E.civilEndUsers].sort());
  assert.deepEqual(Object.keys(GP.RUSSIA_REQUIREMENTS).sort(), [...E.russiaRequirements].sort());
  assert.deepEqual(Object.keys(GP.RUSSIA_EXCLUSIONS).sort(), [...E.russiaExclusions].sort());
  for (const [cite] of [...Object.values(GP.RUSSIA_REQUIREMENTS), ...Object.values(GP.RUSSIA_EXCLUSIONS)]) assert.ok(paragraphs.has(cite), cite);
  // The questions the page points to are the ones it means.
  for (const words of ["157. The coalition exclusion, (a)(12)(iii)(A)", "158. (a)(12)(iii) excludes", "159. (a)(12)(ii) says"])
    assert.ok(LAW.readme_questions.includes("\n" + words), words);
});

test("§ 746.8(a): the form's fields are the ones the engine reads; a damaged link gives blanks", () => {
  const src = readFileSync(new URL("../engine/src/engine.ml", import.meta.url), "utf8");
  const read = [.../let russia_facts \(v[\s\S]*?\n  }/.exec(src)[0].matchAll(/v "(\w+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(GP.RUSSIA_FIELDS.map((f) => f.key).sort(), read);
  assert.deepEqual(Object.keys(GP.blankRussia()).sort(), read);
  const from = (s) => GP.readRussia(s, [...E.countries], [...E.civilEndUsers]);
  for (const bad of [undefined, null, 5, { shipped_from: "Atlantis", civil_end_user: ["WhollyOwnedUs"], classified_in_accordance_with_740_17: "yes" }])
    assert.deepEqual(from(bad), GP.blankRussia());
  const good = { shipped_from: "Germany", civil_end_user: "WhollyOwnedUs", classified_in_accordance_with_740_17: true };
  assert.deepEqual(from(good), good);
});

test("General Prohibitions: every form field is one the engine reads, and the reverse", () => {
  const src = readFileSync(new URL("../engine/src/engine.ml", import.meta.url), "utf8");
  for (const [to, fn] of [["ns", "ns_facts"], ["rs", "rs_facts"]]) {
    const body = new RegExp(`let ${fn} \\(v[\\s\\S]*?\\n  }`).exec(src)[0];
    const read = [...body.matchAll(/v "(\w+)"/g)].map((m) => m[1]).filter((k) => k !== "for_items").sort();
    const offered = GP.GROUPS.flatMap((g) => g.fields.filter((f) => f.to === to).map((f) => f.key)).sort();
    assert.deepEqual(offered, read);
  }
});

test("General Prohibitions: blanks are reported until answered, and \"no\" is an answer", () => {
  const f = GP.blankFacts();
  const every = { ns: [], rs: [] };
  for (const g of GP.GROUPS) for (const x of g.fields) every[x.to].push(x.key);
  assert.equal(GP.blanks(f, every).groups.length, GP.GROUPS.length);
  assert.equal(GP.blanks(f, every).others, 0);
  assert.deepEqual(GP.blanks(f, { ns: [], rs: [] }), { groups: [], others: every.ns.length + every.rs.length });
  for (const g of GP.GROUPS) for (const x of g.fields) f[g.key][x.key] = x.type === "tri" ? "no" : x.type === "places" ? ["China"] : "China";
  assert.deepEqual(GP.blanks(f, every), { groups: [], others: 0 });
});

const matter = (over) => {
  const { classification = "3A090.a", ...rest } = over;
  const r = E.factsThatMatter({ classification: parseEccn(classification), destination: "Germany", activity: "Export", deemed: "no", ...rest });
  return { ns: [...r.ns], rs: [...r.rs] };
};

test("General Prohibitions: which blanks can matter is the model's answer, for the ECCN as entered", () => {
  assert.deepEqual(matter({ classification: "2A000.a" }), { ns: ["ns_entry_references_a_5"], rs: ["rs_entry_references_a_10", "rs_entry_references_a_15"] });
  const etcher = { destination: "China", activity: "Reexport" };
  assert.ok(matter({ ...etcher, classification: "3B001.c" }).rs.includes("entity_location"));
  assert.ok(!matter({ ...etcher, classification: "3B001" }).rs.includes("entity_location"));
  // A blank "deemed" is not "no": the facts of both cases are listed.
  const e = { classification: "3E001", deemed: "yes" };
  assert.ok(matter(e).rs.includes("employed_as_of_2024_09_06"));
  assert.ok(!matter({ ...e, deemed: "no" }).rs.includes("employed_as_of_2024_09_06"));
  assert.ok(matter({ ...e, deemed: "" }).rs.includes("employed_as_of_2024_09_06"));
  assert.throws(() => matter({ deemed: "perhaps" }));
});

test("General Prohibitions: every fact the model can name is a field of the form", () => {
  const src = readFileSync(new URL("../engine/src/engine.ml", import.meta.url), "utf8");
  for (const [to, fn] of [["ns", "ns_fact_field"], ["rs", "rs_fact_field"]]) {
    const body = new RegExp(`let ${fn} [\\s\\S]*?\\n\\n`).exec(src)[0];
    const named = [...body.matchAll(/-> "(\w+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(named, GP.GROUPS.flatMap((g) => g.fields.filter((f) => f.to === to).map((f) => f.key)).sort());
  }
});

test("General Prohibitions: answers from a damaged link are dropped, good ones kept", () => {
  for (const bad of [null, 5, { camera: null }, { equipment: { entity_and_parent_headquarters: "China" } }, { nonsense: { x: "yes" } }]) {
    assert.deepEqual(GP.readFacts(bad), GP.blankFacts());
  }
  const f = GP.blankFacts();
  f.equipment.entity_and_parent_headquarters = ["China"];
  f.camera.frame_rate_over_60_hz = "no";
  assert.deepEqual(GP.readFacts(JSON.parse(JSON.stringify(f))), f);
});

test("General Prohibitions: names, labels and paragraphs match the model", () => {
  assert.deepEqual([...E.nsRequirements, ...E.rsRequirements].sort(), Object.keys(GP.REQUIREMENTS).sort());
  assert.deepEqual([...E.activities].sort(), Object.keys(GP.ACTIVITIES).sort());
  for (const [cite] of Object.values(GP.REQUIREMENTS)) assert.ok(paragraphs.has(cite), cite);
  for (const [, , cite] of GP.PROHIBITIONS.filter(([, name]) => name)) assert.ok(paragraphs.has(cite), cite);
  assert.deepEqual(GP.PROHIBITIONS.filter(([, name]) => name).map(([n]) => n), ["One", "Two", "Three", "Six"]);
  assert.doesNotMatch(Object.values(GP.OUTCOMES).join(), /no license/i);
});

test("General Prohibitions: every § heading in the trace exists in the extracted text", () => {
  const r = gpRun({ destination: "China", item: item("3B001.c", { located_outside_us: false }), columns: ["NS2", "RS2", "AT1"] });
  const missing = [...allHeadings(r.trace)].filter((h) => h.startsWith("§ ") && !allBlockHeadings.has(h));
  assert.deepEqual(missing, []);
});

const X = require(site + "exceptions.js");
// `le(key, over, answers)` runs one exception on form answers, as the page does.
const leInput = ({ eccn = "9A610", destination = "Germany", activity = "Export", columns = [], ...rest } = {}, answers = {}) => {
  const b = X.blankAnswers();
  return { classification: parseEccn(eccn), destination, activity, columns, refers_to_other_provision: false, listed_in_footnote_10: false,
    restriction_facts: X.toFields(X.FACTS, { ...b.facts, ...answers.facts }),
    lvs_facts: X.toFields(X.LVS_FIELDS, { ...b.lvs, ...answers.lvs }),
    ...X.toFields(X.GBS_FIELDS, { ...b.gbs, ...answers.gbs }), ...rest };
};
const le = (key, over, answers) => {
  const r = E[key](leInput(over, answers));
  if (r.error) throw new Error("engine error: " + r.error);
  return { ...r, restrictions: [...r.restrictions], unmet_terms: [...r.unmet_terms], trace: JSON.parse(r.trace) };
};
const order = { has_lvs_value: "yes", lvs_value: "5,000", selling_price: "4500", shipping_charges: "0", market_price: "4500",
  annual_value_to_consignee: "4500", order_terms_finalized: "yes", order_split_or_structured: "no", evasion: "no",
  ei_component_or_spare_part: "no", supports_previously_authorized_commodity: "no" };
const leMatter = (over, provision = X.EXCEPTIONS[0].provision) => [...E.restrictionFactsThatMatter({ ...leInput(over), provision })];

// Amounts keep their cents and may exceed 32 bits of cents: § 740.2(a)(16) turns on $25,000,000.
test("License Exceptions: large amounts reach the model to the cent", () => {
  const bars = (v) => le("lvs", {}, { lvs: order, facts: { contract_600_series_mde_value: v } }).restrictions;
  assert.ok(!bars("24,999,999.99").includes("A16"));
  assert.ok(bars("$25,000,000").includes("A16"));
});

test("License Exceptions: LVS and GBS answer \"not available\" or \"not modelled\", with the reasons", () => {
  const sample = { eccn: "2A000.a", destination: "Chad", columns: ["NS2", "AT1"] };
  const ok = le("lvs", sample, { lvs: order });
  assert.deepEqual([ok.availability, ok.unmet_terms, ok.restrictions], ["NotModelled", [], []]);
  const over = le("lvs", sample, { lvs: { ...order, market_price: "5000.01" } });
  assert.deepEqual([over.availability, over.unmet_terms], ["NotAvailable", ["ValueLimitExceeded"]]);
  assert.ok(le("lvs", sample, { lvs: { ...order, has_lvs_value: "no" } }).unmet_terms.includes("NotEligibleCommodity"));
  const gbs = le("gbs", sample, { gbs: { gbs_yes: "yes" } });
  assert.deepEqual([gbs.availability, gbs.chart_outcome, [...gbs.chart_grounds].map((g) => g.column)], ["NotModelled", "LicenseRequired", ["NS2"]]);
  assert.deepEqual(le("gbs", sample).unmet_terms, ["NotGbsYesCommodity"]);
});

test("License Exceptions: every answer about § 740.2 reaches the model", () => {
  const src = readFileSync(new URL("../engine/src/engine.ml", import.meta.url), "utf8");
  const fn = (name) => new RegExp(`let ${name} [\\s\\S]*?\\n\\n`).exec(src)[0];
  const keys = X.FACTS.map((f) => f.key).sort();
  // The compiler checks that every field and every name of the model is there; these, that each is wired to its own.
  const read = [...fn("restriction_facts").matchAll(/(\w+) =\s+(?:bool_f v|countries v|money \(field v) "(\w+)"/g)];
  assert.deepEqual(read.map((m) => m[2]).sort(), keys);
  for (const m of read) assert.equal(m[1], m[2]);
  const camel = (k) => k.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  const named = [...fn("restriction_fact_field").matchAll(/\| (\w+) -> "(\w+)"/g)];
  assert.deepEqual(named.map((m) => m[2]).sort(), keys);
  for (const m of named) assert.equal(m[1], camel(m[2]));
  const lvs = [...fn("lvs_facts").matchAll(/v "(\w+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(lvs, X.LVS_FIELDS.map((f) => f.key).sort());
  // Places and yes/no.
  const hk = { destination: "HongKong", eccn: "3A001", columns: ["NS1"] };
  assert.ok(le("lvs", hk).restrictions.includes("A19"));
  assert.ok(!le("lvs", hk, { facts: { hk_import_license_or_statement: "yes" } }).restrictions.includes("A19"));
  const from = (c) => le("lvs", { activity: "Reexport" }, { facts: { shipped_from: c } }).restrictions.includes("A12");
  assert.deepEqual([from([]), from(["UnitedStates"]), from(["China"])], [false, false, true]);
});

test("License Exceptions: a provision as typed", () => {
  const paths = { "740.9(a)(4)": [["Lo", 1], ["Ar", 4]], "§ 740.11 (b)(2)(ii)": [["Lo", 2], ["Ar", 2], ["Ro", 2]],
    "740.17(b)(3)(iii)(B)": [["Lo", 2], ["Ar", 3], ["Ro", 3], ["Up", 2]], "740.12(i)": [["Lo", 9]], "740.9(a)(1)(xiv)": [["Lo", 1], ["Ar", 1], ["Ro", 14]], "740.10": [] };
  for (const [s, path] of Object.entries(paths)) {
    const p = X.parseProvision(s);
    assert.deepEqual(p.paragraph, path);
    assert.equal(X.formatProvision(p), "§ " + s.replace(/[§\s]/g, ""));
  }
  for (const bad of ["", "TMP", "740", "740.2(a)", "740.9(4)", "740.9(A)", "740.9(a)(0)", "740.9(a)(1)(iiii)", "740.9(a)(1)(i)(A)(1)", "740.9(a)(4), 740.10", "744.9(a)"]) {
    assert.throws(() => X.parseProvision(bad), undefined, bad);
  }
});

test("License Exceptions: another provision is checked against § 740.2, by its exact paragraph", () => {
  const on = (s) => {
    const r = E.restrictionsOn({ ...leInput({ eccn: "3A992", destination: "Pakistan", columns: ["AT1"] }), provision: X.parseProvision(s) });
    if (r.error) throw new Error("engine error: " + r.error);
    assert.deepEqual([...allHeadings(JSON.parse(r.trace))].filter((h) => h.startsWith("§ ") && !allBlockHeadings.has(h)), []);
    return [r.availability, [...r.restrictions]];
  };
  assert.deepEqual(on("740.9(a)(4)"), ["NotModelled", []]);
  for (const s of ["740.9", "740.9(a)", "740.9(a)(2)"]) assert.deepEqual(on(s), ["NotAvailable", ["A25"]]);
  assert.match(E.restrictionsOn({ ...leInput({ destination: "Atlantis" }), provision: X.parseProvision("740.9") }).error, /Atlantis/);
});

test("License Exceptions: names, labels and paragraphs match the model", () => {
  assert.deepEqual([...E.restrictions].sort(), Object.keys(X.RESTRICTIONS).sort());
  assert.deepEqual([...E.lvsTerms].sort(), Object.keys(X.TERMS.lvs).sort());
  assert.deepEqual([...E.gbsTerms].sort(), Object.keys(X.TERMS.gbs).sort());
  for (const t of [X.RESTRICTIONS, X.TERMS.lvs, X.TERMS.gbs]) for (const [cite] of Object.values(t)) assert.ok(paragraphs.has(cite), cite);
  for (const c of ["§ 740.1(a)", "§ 740.2(a)(2)"]) assert.ok(paragraphs.has(c), c);
  assert.deepEqual([...E.exceptionRoutes].map((r) => r in X.ROUTES), Array(10).fill(true));
  assert.deepEqual([0, 3, 4, 5].map((i) => E.exceptionRoutes[i]), ["Part740", "NoException", "Part744", "Part746"]);
});

test("License Exceptions: no answer says that one is available", () => {
  assert.deepEqual(Object.keys(X.AVAILABILITY), ["NotAvailable", "NotModelled"]);
  assert.deepEqual(Object.values(X.AVAILABILITY), ["Not available, on your answers", "Not determined"]);
  const src = readFileSync(new URL("../engine/src/engine.ml", import.meta.url), "utf8");
  assert.match(src, /\| Available ->\s+failwith/);
});

test("License Exceptions: blanks are reported with the restriction they can matter to", () => {
  const facts = X.blankAnswers().facts;
  const b = X.blanks(facts, leMatter({ destination: "HongKong", eccn: "3A001" }), ["A19"]);
  assert.deepEqual(Object.keys(b.onBars), ["A19"]);
  assert.ok(b.couldBar.some((c) => c.restrictions.includes("A17")));
  assert.ok(!b.couldBar.some((c) => c.restrictions.includes("A19")));
  const none = X.blanks({ ...facts, hk_import_license_or_statement: "no", party_on_unverified_list: "no" }, leMatter({ destination: "HongKong", eccn: "3A001" }), ["A19"]);
  assert.deepEqual(none.onBars, {});
  assert.ok(!none.couldBar.some((c) => c.restrictions.includes("A17")));
  // The provision, with its paragraph, reaches the model.
  const p = (section, paragraph) => leMatter({}, { section, paragraph }).some((x) => x.fact === "usg_end_user");
  assert.deepEqual([p(11, [["Lo", 2]]), p(11, [["Lo", 1]]), p(3, [])], [true, false, false]);
  assert.throws(() => p(11, [["Xx", 1]]));
});

test("License Exceptions: an exception waits for its own answers", () => {
  const b = X.blankAnswers();
  assert.equal(X.missing(X.LVS_FIELDS, b.lvs).length, X.LVS_FIELDS.length - 1);   // the LVS value is asked for after "yes"
  assert.equal(X.missing(X.LVS_FIELDS, { ...b.lvs, has_lvs_value: "yes" }).length, X.LVS_FIELDS.length - 1);
  assert.deepEqual(X.missing(X.LVS_FIELDS, order), []);
  assert.equal(X.missing(X.GBS_FIELDS, b.gbs).length, 1);
});

test("License Exceptions: answers from an old or damaged link", () => {
  for (const bad of [undefined, null, 5, { facts: null }, { facts: { shipped_from: "China", usg_end_user: 1 } }, { nonsense: {} }]) {
    assert.deepEqual(X.readAnswers(bad), X.blankAnswers());
  }
  const a = X.blankAnswers();
  a.lvs.lvs_value = "5000"; a.facts.shipped_from = ["China"];
  assert.deepEqual(X.readAnswers(JSON.parse(JSON.stringify(a))), a);
  for (const bad of ["abc", "-1", "1e999"]) assert.throws(() => X.parseDollars(bad));
});

test("License Exceptions: every § heading in the traces exists in the extracted text", () => {
  for (const r of [le("lvs", { columns: ["NS1", "RS1"] }, { lvs: order }), le("gbs", { columns: ["NS1", "RS1"] })]) {
    assert.deepEqual([...allHeadings(r.trace)].filter((h) => h.startsWith("§ ") && !allBlockHeadings.has(h)), []);
  }
});

test("bad input is reported, not thrown", () => {
  assert.match(E.lvs(leInput({ destination: "Atlantis" })).error, /Atlantis/);
  const r = E.evaluate({ destination: "Atlantis", transaction: nothingKnown, item: item("EAR99"),
    facts: facts(), de_minimis: dm() });
  assert.match(r.error, /Atlantis/);
});

// ------------------------------------------------- the sync status strip
// tests/status/ holds a sample of ear-ala's status file for each state.
const Sync = require(site + "status.js");
const sample = (name, over = {}) => ({
  ...JSON.parse(readFileSync(new URL(`./status/${name}.json`, import.meta.url), "utf8")), ...over });
const sameModel = (s) => ({ model_commit: s.model_commit, model_commit_date: s.model_commit_date, snapshot_date: s.pinned_date });
const see = (s, today, model = sameModel(s)) => Sync.view(s, model, today);

test("sync: in sync", () => {
  const v = see(sample("in_sync"), "2026-12-23");
  assert.equal(v.state, "in_sync");
  assert.equal(v.text, "~7% of EAR section text implemented. Quoted text matches the eCFR as of 2026-12-18.");
  assert.equal(v.version, null);
});

test("sync: drifted", () => {
  const v = see(sample("drifted"), "2027-01-12");
  assert.equal(v.state, "drifted");
  assert.equal(v.text, "~7% of EAR section text implemented. Quoted text out of date by at least 12 days (2 paragraphs changed).");
  const html = Sync.detailsHtml(v);
  for (const x of ["§ 742.4(a)(5)(i), § 742.6(a)(7)", "eCFR as of 2026-12-15", "~10% of EAR section text", "No person has reviewed"]) {
    assert.ok(html.includes(x), x);
  }
});

test("sync: a number that is missing or zero is left out", () => {
  const over = { days_out_of_date: 0, implemented_percent: null, changed_paragraphs: ["742.6(a)(7)"], changed_tables: ["Supplement No. 1 to Part 740"] };
  assert.equal(see(sample("drifted", over), "2027-01-12").text, "Quoted text out of date (1 paragraph and 1 table changed).");
});

test("sync: unknown, with the drift found by the last successful check", () => {
  const v = see(sample("unknown"), "2027-01-19");
  assert.equal(v.state, "unknown");
  assert.equal(v.text, "~7% of EAR section text implemented. Sync status unknown: last successful check was 2027-01-11.");
  assert.deepEqual(v.rows[0], ["Last successful check found", "Quoted text out of date by at least 12 days (2 paragraphs changed)."]);
});

test("sync: a check over 15 days old is unknown", () => {
  assert.equal(see(sample("in_sync"), "2027-01-06").state, "in_sync");   // 15 days
  const v = see(sample("in_sync"), "2027-01-07");
  assert.equal(v.state, "unknown");
  assert.match(v.text, /unknown: last successful check was 2026-12-22\.$/);
  assert.equal(see(sample("in_sync"), "2026-12-01").state, "unknown");    // dated in the future
});

test("sync: an unreadable file is unknown, never in sync", () => {
  for (const s of [null, "x", [], {}, sample("in_sync", { schema_version: 2 }), sample("in_sync", { state: "constructor" })]) {
    assert.equal(Sync.view(s, LAW, "2026-12-23").text, "Sync status unknown.");
  }
  for (const over of [{ ecfr_date_checked: null }, { last_successful_check: null }, { last_successful_check: "soon" }]) {
    assert.equal(see(sample("in_sync", over), "2026-12-23").state, "unknown");
  }
});

test("sync: another model with the same eCFR date keeps the result and says so", () => {
  const s = sample("in_sync");
  const v = see(s, "2026-12-23", { model_commit: "e1dae3ab", model_commit_date: "2026-12-21", snapshot_date: s.pinned_date });
  assert.equal(v.state, "in_sync");
  assert.match(v.version, /^This page runs an older model \(e1dae3a, 2026-12-21\) than the one described here/);
  const sameDay = see(s, "2026-12-23", { ...sameModel(s), model_commit: "abc" });
  assert.match(sameDay.version, /runs a different model/);
});

test("sync: a model quoting another eCFR date is unknown", () => {
  const s = sample("in_sync");
  const v = see(s, "2026-12-23", { ...sameModel(s), model_commit: "abc", snapshot_date: "2026-11-01" });
  assert.equal(v.state, "unknown");
  assert.match(v.version, /does not apply to this page/);
});

test("sync: every state has its own symbol and word, the disclaimer, and no overclaim", () => {
  const seen = new Set();
  for (const [name, today] of [["in_sync", "2026-12-23"], ["drifted", "2027-01-12"], ["unknown", "2027-01-19"]]) {
    const v = see(sample(name), today);
    const line = Sync.lineHtml(v);
    seen.add(/<span class="st">.*?<\/span> (.*?)<\/span>/.exec(line)[1]);
    assert.ok(line.includes("This project is not legal advice."));
    assert.ok(line.includes("No person has reviewed the code."));
    assert.doesNotMatch(line + v.version + Sync.detailsHtml(v), /verified|current|up to date/i);
  }
  assert.equal(seen.size, 3);
});

test("sync: text from the file is escaped", () => {
  const v = see(sample("drifted", { scope_note: "<img src=x>", changed_paragraphs: ["<b>"] }), "2027-01-12");
  assert.doesNotMatch(Sync.detailsHtml(v), /<img|<b>/);
});

{
  const ok = (body) => async () => ({ ok: true, json: async () => JSON.parse(body) });
  const hang = (_, { signal }) => new Promise((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));
  const results = {
    good: await Sync.load(ok('{"state":"in_sync"}')),
    offline: await Sync.load(async () => { throw new TypeError("Failed to fetch"); }),
    notFound: await Sync.load(async () => ({ ok: false, status: 404 })),
    notJson: await Sync.load(ok("<html>")),
    timeout: await Sync.load(hang, 20),
  };
  test("sync: a failed load gives nothing, and so unknown", () => {
    assert.deepEqual(results, { good: { state: "in_sync" }, offline: null, notFound: null, notJson: null, timeout: null });
  });
}

// ------------------------------------------- suggestions from the CCL entry
const suggest = (eccn) => Ccl.read(eccn, E.suggestions(parseEccn(eccn)), CCL.ecfr_date);
const suggestedValues = (s) => Object.fromEntries(Object.entries(s.fields).map(([k, v]) => [k, v.value]));

test("suggestions: a readable paragraph gives columns and references", () => {
  assert.deepEqual(suggestedValues(suggest("3B001.c.1.a")),
    { columns: ["AT1"], refers: "yes", beyond: "no", a5: "yes", a10: "yes", a15: "no" });
  assert.equal(suggest("3B001.c.1.a").warnings.length, 1); // a requirement stated in words
});

test("suggestions: an unread field has no value and a reason", () => {
  const why = { "1B233.a": /has no row for 1B233\.a/, "3B001.c": /Enter a deeper paragraph/, "2B001.a": /could not be read reliably/,
    "9A999": /has no entry 9A999/, EAR99: /EAR99 items have no entry/, "3B001.z.9": /lists no paragraph 3B001\.z\.9/ };
  for (const [eccn, re] of Object.entries(why)) {
    const f = suggest(eccn).fields;
    for (const k of ["columns", "refers", "beyond"]) {
      assert.equal(f[k].value, null, eccn);
      assert.match(f[k].why, re);
    }
  }
  assert.equal(suggest("3B001.c").fields.a5.value, null);
  assert.equal(suggest("3E001").fields.a15.value, null);
});

test("suggestions: every entry gives an answer, and the refused ones are those with a reason", () => {
  const refused = [];
  for (const eccn of Object.keys(CCL.entries)) {
    const s = suggest(eccn);
    assert.notEqual(s.chart, "NoEntry", eccn);
    if (s.chart === "NotReadable") refused.push(eccn);
    for (const f of Ccl.FIELDS) {
      const { value, why } = s.fields[f.key];
      assert.ok(value === null ? why : !why, eccn + " " + f.key);
      const html = Ccl.noteHtml(f, s, f.key === "columns" ? [] : "", CCL.ecfr_date);
      assert.doesNotMatch(html, /no license (is )?required|undefined|null/i);
      if (value === null) assert.match(html, /No suggestion.*Left blank/);
    }
    const page = Ccl.summaryHtml(s, CCL) + Ccl.entryHtml(s, CCL);
    assert.doesNotMatch(page, /undefined|\[object/, eccn);
    // The page never says it, except to deny it.
    assert.doesNotMatch(page.replace(/not the same as "no license required"/g, ""), /"no license required"/, eccn);
  }
  assert.deepEqual(refused.sort(), Object.keys(CCL.refused).sort());
});

test("suggestions: an empty list of columns, 9A604.y and 3E001 carry a warning", () => {
  assert.match(suggest("0B999").warnings.join(), /names no Country Chart column.*not the same as "no license required"/s);
  assert.match(suggest("9A604.y").warnings.join(), /question 167/);
  assert.match(suggest("3E001").warnings.join(), /question 165/);
  assert.match(LAW.readme_questions, /^165\. (?=[\s\S]*^167\. )/m);
});

test("suggestions: a changed answer is marked as the user's own, and can go back", () => {
  const s = suggest("3B001.c.1.a"), f = Ccl.FIELDS[0];
  assert.match(Ccl.noteHtml(f, s, ["AT1"], CCL.ecfr_date), /badge sugg/);
  assert.match(Ccl.noteHtml(f, s, ["NS2"], CCL.ecfr_date), /your own answer[\s\S]*data-suggest="columns"/);
  assert.match(Ccl.noteHtml(f, null, [], CCL.ecfr_date), /Enter the item's ECCN/);
});

test("entry text: superscripts, missing pictures and the date are shown", () => {
  assert.equal(Ccl.rich(["2 × 10", { sup: "−4" }, " <ohm>"]), "2 × 10<sup>−4</sup> &lt;ohm&gt;");
  assert.match(Ccl.entryHtml(suggest("3B001"), CCL), /formula stands here/);
  assert.match(Ccl.entryHtml(suggest("9A005"), CCL), /88 FR 71936/);
  assert.match(Ccl.entryHtml(suggest("3B001"), CCL), new RegExp("eCFR as of " + CCL.ecfr_date));
  assert.equal(CCL.ecfr_date, LAW.snapshot_date);
  assert.equal(CCL.disclaimer, "This project is not legal advice.");
});

if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");

// Form fields, labels and input conversion for the License Exceptions of part
// 740: LVS (S740_3), GBS (S740_4) and the restrictions of § 740.2 (S740_2), which
// are also run alone on any other provision the user names.
// Labels and plumbing only: whether a term is met, a restriction applies or a
// fact can matter is for the model to say.
//
// The model never says that an exception is available, and neither may a text
// here. It has no "unknown" either. So LVS and GBS wait for their own answers,
// and a blank answer about § 740.2 goes in as "no" and is reported: it can hide
// a restriction, and it can also be the only reason for one.
(function (root) {
  "use strict";

  // Field types: "tri" (blank, yes, no), "money", "text", and "places" (a list of
  // countries and the United States).
  const LVS_FIELDS = [
    { key: "has_lvs_value", type: "tri", label: "The item's ECCN entry on the Commerce Control List gives an LVS value in dollars", help: "§ 740.3(a). Answer \"No\" for \"LVS: N/A\", or if there is no such line." },
    { key: "lvs_value", type: "money", label: "That LVS value (US$)", ph: "e.g. 5000", needs: "has_lvs_value" },
    { key: "selling_price", type: "money", label: "Actual selling price of the commodities in the order under this ECCN entry (US$)", ph: "e.g. 4500", help: "§ 740.3(c)(2). One order, one ECCN entry: check each entry of the order on its own (§ 740.3(d)(3)). You may leave out the value of the containers, but not that of content that would not itself need a license." },
    { key: "shipping_charges", type: "money", label: "Shipping charges included in that price (US$)", ph: "0 if none" },
    { key: "market_price", type: "money", label: "Their current market price to the same type of purchaser in the United States (US$)", help: "§ 740.3(c)(2)." },
    { key: "annual_value_to_consignee", type: "money", label: "Total value of exports this calendar year, to the same ultimate or intermediate consignee, of commodities under this ECCN (US$)", help: "§ 740.3(d)(2). Include this shipment, shipments through other intermediate consignees, and exports not made under LVS (as the model reads it)." },
    { key: "order_terms_finalized", type: "tri", label: "There is an \"order\", and the kinds, quantities and selling prices of its commodities are final", help: "§ 740.3(c)(1)." },
    { key: "order_split_or_structured", type: "tri", label: "The order was split, presented as several orders, or structured or adjusted to meet the LVS value", help: "§ 740.3(d)(1)(ii) and (iii). A judgment." },
    { key: "evasion", type: "tri", label: "LVS is being used in some other way to evade license requirements", help: "§ 740.3(d)(4). A judgment." },
    { key: "ei_component_or_spare_part", type: "tri", label: "The item is a component or spare part controlled for \"EI\" reasons under ECCN 5A002", help: "§ 740.3(d)(5)." },
    { key: "supports_previously_authorized_commodity", type: "tri", label: "It is destined to support a commodity previously authorized for export or reexport", help: "§ 740.3(d)(5). Answer \"No\" if the item is not such a component or spare part." },
  ];
  const GBS_FIELDS = [
    { key: "gbs_yes", type: "tri", label: "The item's ECCN entry on the Commerce Control List says \"GBS: Yes\"", help: "§ 740.4." },
  ];

  // Any other provision, checked against § 740.2 alone.
  const OTHER_FIELDS = [
    { key: "provision", type: "text", label: "Provision relied on", ph: "e.g. 740.9(a)(4)", help: "The section of part 740 and the paragraph that authorizes the transaction. The model does not check that it exists or that its own terms are met." },
    { key: "exact", type: "tri", label: "That is the exact paragraph that authorizes the transaction, not one above it", help: "Some restrictions in § 740.2 allow only certain paragraphs. A provision given less exactly can look barred when the paragraph itself is not. Answer \"Yes\" if the section has no paragraph to name." },
  ];

  // The facts of § 740.2, for any License Exception.
  const GROUPS = [
    { key: "general", title: "Any item (§ 740.2(a)(1), (a)(17), note to (a), (c))", fields: [
      { key: "authorization_suspended_or_revoked", type: "tri", label: "Your authorization to use a License Exception has been suspended or revoked", help: "§ 740.2(a)(1), (b), (c)." },
      { key: "party_on_unverified_list", type: "tri", label: "A party to the transaction is on the Unverified List", help: "§ 740.2(a)(17). Supplement no. 6 to part 744; § 748.5 says who is a party." },
      { key: "bis_notice_required_not_submitted", type: "tri", label: "BIS has said that a notice must be submitted before using any License Exception, and none has been", help: "§ 740.2(c)." },
      { key: "exclusive_jurisdiction_of_other_agency", type: "tri", label: "The item is subject to the exclusive export control jurisdiction of another U.S. Government agency", help: "Note to § 740.2(a). Section 6 asks something similar for § 734.3(b)(1); that answer is not used here." },
    ] },
    { key: "requirements", title: "Licenses required by parts 742 and 746 (§ 740.2(a)(4), (6), (10), (22))", fields: [
      { key: "subject_to_742_7", type: "tri", label: "The item is subject to the license requirements of § 742.7 (crime control)", help: "§ 740.2(a)(4). § 742.7 is not modelled." },
      { key: "subject_to_742_11", type: "tri", label: "The commodity is subject to the license requirements of § 742.11 (specially designed implements of torture and similar)", help: "§ 740.2(a)(10). § 742.11 is not modelled." },
      { key: "license_required_by_limited_sanction", type: "tri", label: "A license is required based on the limited sanctions on Russia or Belarus", help: "§ 740.2(a)(6). Of part 746, only § 746.8(a)(1) to (a)(3) are modelled, for the General Prohibitions; that answer is not used here." },
      { key: "listed_in_part_746", type: "tri", label: "Part 746 lists this License Exception, or the part of it relied on, for this destination", help: "§ 740.2(a)(6). It matters for sanctioned destinations. If the answer differs between License Exceptions, check them one at a time." },
      { key: "eligible_for_740_24", type: "tri", label: "The item is eligible for § 740.24 (License Exception IEC)", help: "§ 740.2(a)(22). § 740.24 is not modelled." },
    ] },
    { key: "item", title: "What the item is (§ 740.2(a)(3), (5), (7), (9), (14), (27))", fields: [
      { key: "interception_item", type: "tri", label: "It is primarily useful for surreptitious interception of communications, or related software, under the ECCNs § 740.2(a)(3) lists" },
      { key: "interception_technology", type: "tri", label: "It is the \"technology\" in the last sentence of § 740.2(a)(3): 5E980, or 5E001.a for the items named there" },
      { key: "consigned_to_usg_official_use", type: "tri", label: "It is consigned to and for the official use of a U.S. Government agency", help: "§ 740.2(a)(3)." },
      { key: "mt_part_of_vehicle_or_replacement_quantities", type: "tri", label: "It goes as part of a spacecraft, manned aircraft, land vehicle or marine vehicle, or in quantities appropriate for replacement parts for one", help: "§ 740.2(a)(5)(ii)(A)." },
      { key: "mt_one_for_one_replacement", type: "tri", label: "It is a one-for-one replacement for equipment previously legally exported, reexported or transferred (in-country)", help: "§ 740.2(a)(5)(ii)(B)." },
      { key: "infrared_or_image_intensifier_technology", type: "tri", label: "It is \"technology\" described in § 740.2(a)(7)(i) or (ii) (infrared focal plane arrays, image intensifier tubes)", help: "A technical judgment." },
      { key: "associated_3d_3e_software_or_technology", type: "tri", label: "It is software or technology \"associated\" with the 3B items § 740.2(a)(9)(i) lists", help: "A judgment." },
      { key: "a9_ii_other_listed_item", type: "tri", label: "It is the associated software or technology in § 740.2(a)(9)(ii)(A), or is listed in (B)" },
      { key: "item_specific_0y521_exception", type: "tri", label: "Supplement no. 5 to part 774 names this License Exception for the item's 0Y521 entry", help: "§ 740.2(a)(14). The supplement is not modelled. If the answer differs between License Exceptions, check them one at a time." },
      { key: "a27_technology_for_listed_commodities", type: "tri", label: "It is 3E001 or 6E001 \"technology\" for the commodities § 740.2(a)(27) lists" },
    ] },
    { key: "places", title: "Where it comes from and who receives it (§ 740.2(a)(9)(ii), (12), (19), (20), (26))", fields: [
      { key: "recipient_headquarters", type: "places", label: "Headquarters of the entity the item goes to and of its ultimate parent company", help: "§ 740.2(a)(9)(ii). Sections 5 and 8 ask something similar for other rules; those answers are not used here." },
      { key: "shipped_from", type: "places", label: "Where the item is shipped from", help: "§ 740.2(a)(12), (20)." },
      { key: "manufactured_in", type: "places", label: "Where the item was manufactured", help: "§ 740.2(a)(12)." },
      { key: "hk_import_license_or_statement", type: "tri", label: "The exporter or reexporter to Hong Kong has received a Hong Kong import license, or a written statement that none is required", help: "§ 740.2(a)(19)(i), (ii)." },
      { key: "hk_export_license_or_statement", type: "tri", label: "The reexporter from Hong Kong has received a Hong Kong export license, or a written statement that none is required", help: "§ 740.2(a)(20)(i), (ii)." },
      { key: "uae_parties_approved_for_sta", type: "tri", label: "In the United Arab Emirates, the ultimate consignee and every end user are approved for License Exception STA in supplement no. 8 to part 740", help: "§ 740.2(a)(26)." },
    ] },
    { key: "military", title: "\"600 series\" contracts and firearms (§ 740.2(a)(15), (16), (21), (23))", fields: [
      { key: "contract_600_series_mde_value", type: "money", label: "Value of \"600 Series Major Defense Equipment\" in the contract the items are sold under (US$)", ph: "0 if none", help: "§ 740.2(a)(15), (16). Apply the definition in § 772.1." },
      { key: "usg_end_user", type: "tri", label: "The export is to U.S. Government end users", help: "§ 740.2(a)(15), (16)." },
      { key: "firearms_value", type: "money", label: "Value of the semi-automatic firearms or shotguns under 0A506, 0A507 or 0A508 in the contract or export (US$)", ph: "0 if none", help: "§ 740.2(a)(23)." },
      { key: "to_usg_personnel_or_agencies", type: "tri", label: "They go to personnel and agencies of the U.S. Government", help: "§ 740.2(a)(23)." },
      { key: "nato_agency_official_use", type: "tri", label: "They are for official use by an agency of NATO", help: "§ 740.2(a)(23)." },
      { key: "usml_i_h_2_defense_article", type: "tri", label: "A \"defense article\" or \"foreign defense article\" described in USML Category I(h)(2) is incorporated into the firearm, or is known to be going to be", help: "§ 740.2(a)(21). A question of ITAR jurisdiction and \"knowledge\"." },
    ] },
  ];
  const FACTS = GROUPS.flatMap((g) => g.fields);

  // The model's names: the paragraph each comes from, and a label.
  const RESTRICTIONS = {
    A1: ["§ 740.2(a)(1)", "authorization suspended or revoked"],
    A3: ["§ 740.2(a)(3)", "surreptitious interception"],
    A4: ["§ 740.2(a)(4)", "items under § 742.7"],
    A5i: ["§ 740.2(a)(5)(i)", "MT-controlled items, outside Country Groups D:4 and D:5"],
    A5ii: ["§ 740.2(a)(5)(ii)", "MT-controlled items, to Country Groups D:4 and D:5"],
    A6: ["§ 740.2(a)(6)", "sanctioned destinations and limited sanctions"],
    A7: ["§ 740.2(a)(7)", "infrared and image intensifier technology"],
    A8: ["§ 740.2(a)(8)", "2A983, 2A984 and related software and technology"],
    A9i: ["§ 740.2(a)(9)(i)", "semiconductor manufacturing equipment, to Macau or Country Group D:5"],
    A9ii: ["§ 740.2(a)(9)(ii)", "advanced computing items"],
    A9iiNote1: ["§ 740.2(a)(9)(ii) Note 1", "3A090.c under NAC or ACA"],
    A10: ["§ 740.2(a)(10)", "commodities under § 742.11"],
    A11: ["§ 740.2(a)(11)", "0A919 military commodities"],
    A12: ["§ 740.2(a)(12)", "9x515 and \"600 series\" items, Country Group D:5 or Hong Kong"],
    A13Sta: ["§ 740.2(a)(13)", "MT-controlled \"600 series\" items under STA"],
    A13GovOnly: ["§ 740.2(a)(13)", "ECCN paragraphs eligible only for GOV"],
    A13Listed: ["§ 740.2(a)(13)", "exports of \"600 series\" items: not one of the exceptions listed"],
    A14: ["§ 740.2(a)(14)", "0Y521 items"],
    A15: ["§ 740.2(a)(15)", "\"600 series\" items in a large contract, outside Country Group A:5"],
    A16: ["§ 740.2(a)(16)", "\"600 series\" items in a large contract, Country Group A:5"],
    A17: ["§ 740.2(a)(17)", "party on the Unverified List"],
    A18: ["§ 740.2(a)(18)", "MT-controlled 9x515 items under STA"],
    A19: ["§ 740.2(a)(19)", "to Hong Kong without its import license or statement"],
    A20: ["§ 740.2(a)(20)", "from Hong Kong without its export license or statement"],
    A21: ["§ 740.2(a)(21)", "firearms with a USML Category I(h)(2) article"],
    A22: ["§ 740.2(a)(22)", "items eligible for § 740.24"],
    A23: ["§ 740.2(a)(23)", "semi-automatic firearms and shotguns in a large contract"],
    A25: ["§ 740.2(a)(25)", "certain items to Pakistan"],
    A26: ["§ 740.2(a)(26)", "STA to the United Arab Emirates"],
    A27: ["§ 740.2(a)(27)", "items eligible only for GOV or STA"],
    NoteToA: ["§ 740.2(a) Note", "exclusive jurisdiction of another agency"],
    ParagraphC: ["§ 740.2(c)", "notice required by BIS"],
  };
  const TERMS = {
    lvs: {
      NotEligibleCommodity: ["§ 740.3(a)", "it is not a commodity with an LVS value"],
      DestinationNotEligible: ["§ 740.3(b)", "the destination is not eligible"],
      ValueLimitExceeded: ["§ 740.3(d)(1)(i)", "the net value is over the LVS value"],
      NotAnOrder: ["§ 740.3(c)(1)", "there is no order with final terms"],
      OrderSplitOrStructured: ["§ 740.3(d)(1)(ii)", "the order was split or structured to meet the LVS value"],
      AnnualLimitExceeded: ["§ 740.3(d)(2)", "the annual value to the consignee is over the limit"],
      Evasion: ["§ 740.3(d)(4)", "LVS is used to evade license requirements"],
      EncryptionPartNotSupporting: ["§ 740.3(d)(5)", "the encryption component or spare part does not support a previously authorized commodity"],
    },
    gbs: {
      NotGbsYesCommodity: ["§ 740.4", "it is not a commodity identified by \"GBS: Yes\""],
      DestinationNotEligible: ["§ 740.4", "the destination is not eligible"],
      NotNationalSecurityOnly: ["§ 740.4", "the Country Chart does not indicate a license requirement for national security reasons only"],
    },
  };
  const EXCEPTIONS = [
    { key: "lvs", name: "LVS", title: "Shipments of limited value (LVS)", cite: "§ 740.3", fields: LVS_FIELDS,
      provision: { section: 3, paragraph: [] } },
    { key: "gbs", name: "GBS", title: "Shipments to Country Group B countries (GBS)", cite: "§ 740.4", fields: GBS_FIELDS,
      provision: { section: 4, paragraph: [] } },
  ];
  // "740.9(a)(4)" -> { section: 9, paragraph: [["Lo", 1], ["Ar", 4]] }. The CFR's
  // levels are (a), (1), (i), (A), so the place of a step says how to read it.
  // Syntax only: whether the paragraph exists is not checked.
  const ROMAN = ["", "i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix"];
  const roman = (n) => "x".repeat(Math.floor(n / 10)) + ROMAN[n % 10];
  const LEVELS = [
    ["Lo", /^[a-z]$/, (t) => t.charCodeAt(0) - 96, (n) => String.fromCharCode(96 + n), "a lower-case letter, such as (a)"],
    ["Ar", /^[1-9]\d?$/, (t) => +t, String, "a number, such as (1)"],
    ["Ro", /^[ivx]+$/, (t) => Array.from({ length: 39 }, (_, i) => i + 1).find((n) => roman(n) === t), roman, "a roman numeral, such as (i)"],
    ["Up", /^[A-Z]$/, (t) => t.charCodeAt(0) - 64, (n) => String.fromCharCode(64 + n), "a capital letter, such as (A)"],
  ];
  function parseProvision(raw) {
    const s = String(raw).replace(/^\s*§/, "").replace(/\s+/g, "");
    const m = /^740\.([1-9]\d?)((?:\([A-Za-z0-9]+\))*)$/.exec(s);
    if (!m) throw new Error("Enter one provision of part 740, such as 740.9(a)(4).");
    if (+m[1] <= 2) throw new Error("§§ 740.1 and 740.2 are not License Exceptions. Enter the section of the exception, such as 740.9(a)(4).");
    const steps = [...m[2].matchAll(/\((\w+)\)/g)].map((x) => x[1]);
    if (steps.length > LEVELS.length) throw new Error("Stop at the capital letter, such as (A): the model does not read lower levels.");
    return { section: +m[1], paragraph: steps.map((t, i) => {
      const [name, shape, read, , words] = LEVELS[i];
      const n = shape.test(t) ? read(t) : undefined;
      if (!n) throw new Error(`"(${t})" should be ${words}.`);
      return [name, n];
    }) };
  }
  const formatProvision = (p) => `§ 740.${p.section}` + p.paragraph.map(([, n], i) => `(${LEVELS[i][3](n)})`).join("");

  // The model's two answers. It has a third, "Available", which it never gives
  // and the engine reports as an error.
  const AVAILABILITY = { NotAvailable: "Not available, on your answers", NotModelled: "Not determined" };
  // For a provision checked against § 740.2 alone.
  const BARRED = "Barred by § 740.2, on your answers";
  // Which License Exceptions can overcome a General Prohibition (§ 740.1(a)).
  const ROUTES = {
    Part740: "One in part 740, if its terms are met",
    Part746: "Only as part 746 provides",
    Part744: "Part 744 decides",
    NoException: "None",
  };

  const empty = (fields) => Object.fromEntries(fields.map((f) => [f.key, f.type === "places" ? [] : ""]));
  const blankAnswers = () => ({ lvs: empty(LVS_FIELDS), gbs: empty(GBS_FIELDS), other: empty(OTHER_FIELDS), facts: empty(FACTS) });

  // Answers read from a link: keeps those of a known field and the right type.
  function readAnswers(saved) {
    const s = blankAnswers();
    for (const [k, fields] of [["lvs", LVS_FIELDS], ["gbs", GBS_FIELDS], ["other", OTHER_FIELDS], ["facts", FACTS]]) {
      for (const f of fields) {
        const v = ((saved || {})[k] || {})[f.key];
        if (f.type === "places" ? Array.isArray(v) && v.every((x) => typeof x === "string") : typeof v === "string") s[k][f.key] = v;
      }
    }
    return s;
  }

  // An amount as typed, "$24,999,999.99", as a number of dollars.
  function parseDollars(raw) {
    const t = String(raw).replace(/[$,\s]/g, "");
    const v = Number(t);
    if (!t || !Number.isFinite(v) || v < 0) throw new Error("Enter an amount in US dollars, e.g. 150.");
    return v;
  }
  const isBlank = (v) => (typeof v === "string" ? !v.trim() : !v.length);

  // Form answers -> the engine's fields. A blank becomes "no", $0 or an empty
  // list. The model's lists hold countries other than the United States.
  // `money(key, raw)` reads an amount, and may report an error.
  function toFields(fields, answers, money = (_, raw) => parseDollars(raw)) {
    return Object.fromEntries(fields.map((f) => {
      const v = answers[f.key];
      return [f.key, f.type === "tri" ? v === "yes"
        : f.type === "places" ? v.filter((c) => c !== "UnitedStates")
        : isBlank(v) ? 0 : money(f.key, v)];
    }));
  }

  // The labels of an exception's own questions that still need an answer. One
  // with `needs` is only asked for once that question is answered "yes".
  const missing = (fields, answers) => fields
    .filter((f) => isBlank(answers[f.key]) && !(f.needs && answers[f.needs] !== "yes"))
    .map((f) => f.label);

  // The blank answers about § 740.2 that can matter to an exception. `pairs` is
  // what the engine's restrictionFactsThatMatter returned; `applying` the
  // restrictions that apply on the answers given. Returns
  //   onBars: { restriction: [labels] }, blanks that can matter to those;
  //   couldBar: [{ label, restrictions }], blanks that can matter to others.
  function blanks(facts, pairs, applying) {
    const onBars = {}, couldBar = [];
    for (const f of FACTS) {
      if (!isBlank(facts[f.key])) continue;
      const rs = [...pairs].filter((p) => p.fact === f.key).map((p) => p.restriction);
      for (const r of rs.filter((x) => applying.includes(x))) (onBars[r] = onBars[r] || []).push(f.label);
      const others = rs.filter((x) => !applying.includes(x));
      if (others.length) couldBar.push({ label: f.label, restrictions: others });
    }
    return { onBars, couldBar };
  }

  const api = { LVS_FIELDS, GBS_FIELDS, OTHER_FIELDS, GROUPS, FACTS, RESTRICTIONS, TERMS, EXCEPTIONS, AVAILABILITY, BARRED, ROUTES,
    blankAnswers, readAnswers, parseDollars, parseProvision, formatProvision, toFields, missing, blanks };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LicenseExceptions = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

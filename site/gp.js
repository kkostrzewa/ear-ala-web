// Form fields, labels and input conversion for the General Prohibitions
// (S736_2.GeneralProhibitions). Labels and plumbing only: which answers matter
// for an item, and what follows from them, is for the model to say.
//
// Every fact here can be left blank. The model has no "unknown": a blank goes
// in as "no" (or as nothing listed), which can hide a license requirement. So
// blanks() reports them and the page shows them next to the result. Which of
// them can matter for an item is the model's answer (E.factsThatMatter).
(function (root) {
  "use strict";

  // Field types: "tri" (blank, yes, no), "place" (the United States or a
  // country) and "places" (a list of those).
  const GROUPS = [
    { key: "camera", title: "Thermal cameras, 6A003.b.4.b (§§ 742.4(a)(2) and (3), 742.6(a)(2) and (4))", fields: [
      { to: "rs", key: "frame_rate_over_60_hz", type: "tri", label: "The frame rate is over 60 Hz", help: "§§ 742.4(a)(3), 742.6(a)(2)." },
      { to: "rs", key: "over_111000_elements", type: "tri", label: "The focal plane array has more than 111,000 elements", help: "§§ 742.4(a)(3), 742.6(a)(2)." },
      { to: "rs", key: "to_be_embedded_in_civil_product", type: "tri", label: "It is being exported or reexported to be embedded in a civil product", help: "§ 742.6(a)(2)(ii), (iv)." },
      { to: "rs", key: "fully_packaged_consumer_product", type: "tri", label: "It is fully packaged for use as a consumer-ready civil product", help: "§ 742.6(a)(4)(ii)." },
      { to: "rs", key: "authorized_under_a_2_iii", type: "tri", label: "The export or reexport is authorized by the terms of a BIS license described in § 742.6(a)(2)(iii)", help: "Depends on the license, and on whether the recipient is a \"civil end-user\"." },
      { to: "rs", key: "authorized_under_a_2_v", type: "tri", label: "The export or reexport is authorized by the terms of a BIS license described in § 742.6(a)(2)(v)", help: "Depends on the license, and on whether the recipient is an \"authorized company\"." },
    ] },
    { key: "military", title: "Military commodities, 0A919 (§ 742.6(a)(3))", fields: [
      { to: "rs", key: "military_deployment", type: "place", extra: [["NotADeployment", "No, not part of a military deployment"]],
        label: "Reexported as part of a military deployment by a unit of the government of", help: "§ 742.6(a)(3)." },
    ] },
    { key: "equipment", title: "Semiconductor manufacturing equipment (§§ 734.4(a)(8), 742.4(a)(4), 742.6(a)(6)(i)(A))", fields: [
      { to: "rs", key: "entity_location", type: "place", label: "Where the entity reexporting or exporting from abroad is located", help: "Not where the item is shipped from, and not where the entity is headquartered." },
      { to: "rs", key: "entity_in_equivalent_controls_country", type: "tri", label: "That country has implemented equivalent controls for these items", help: "A judgment: the item is on the country's export control list and the country applies the same license review policy." },
      { to: "rs", key: "entity_and_parent_headquarters", type: "places", label: "Headquarters of that entity and of its ultimate parent company", help: "§§ 742.4(a)(4)(ii), 742.6(a)(6)(i)(A)(2). § 734.4(a)(8) asks about the same exclusion, so these answers can also decide whether the item is subject to the EAR." },
    ] },
    { key: "abroad", title: "3E001 \"technology\" exported from abroad (§ 742.6(a)(6)(ii))", fields: [
      { to: "rs", key: "exported_from", type: "place", label: "Where the export from abroad originates", help: "Enter an export from abroad as a reexport." },
      { to: "rs", key: "developer_and_parent_headquarters", type: "places", label: "Headquarters of the entity that developed the \"technology\" and of its ultimate parent company" },
      { to: "rs", key: "direct_product_of_software_subject_to_ear", type: "tri", label: "The \"technology\" is the direct product of \"software\" subject to the EAR" },
      { to: "rs", key: "for_production_of_listed_commodities", type: "tri", label: "It is for the \"production\" of commodities in 3A090, 4A090, 3A001.z, 4A003.z, 4A004.z, 4A005.z, 5A002.z, 5A004.z or 5A992.z" },
    ] },
    { key: "computing", title: "Advanced computing items: consignee and end users (§ 742.6(a)(6)(iii))", fields: [
      { to: "rs", key: "ultimate_consignee_and_parent_headquarters", type: "places", label: "Headquarters of the ultimate consignee and of its ultimate parent company", help: "Note 1 to § 742.6(a)(6)(iii)(A)(1)." },
      { to: "rs", key: "end_users_and_parents_headquarters", type: "places", label: "Headquarters of the end users and of their ultimate parent companies", help: "Note 1 to § 742.6(a)(6)(iii)(A)(1)." },
      { to: "rs", key: "follows_743_10_reporting", type: "tri", label: "The exporter, reexporter or transferor follows the reporting requirements in § 743.10", help: "Note 1 to § 742.6(a)(6)(iii)(A)(1)." },
      { to: "rs", key: "consignee_and_all_end_users_approved_in_uae", type: "tri", label: "The ultimate consignee and all end users are approved entities in the United Arab Emirates listed in supplement no. 8 to part 740, approved to receive these items", help: "§ 742.6(a)(6)(iii)(A)(2)." },
    ] },
    { key: "worldwide", title: "ECCNs that reference a worldwide NS or RS requirement (§§ 742.4(a)(5), 742.6(a)(10) and (15))", fields: [
      { to: "ns", key: "ns_entry_references_a_5", type: "tri", label: "The ECCN has an NS license requirement that references § 742.4(a)(5) for this item" },
      { to: "rs", key: "rs_entry_references_a_10", type: "tri", label: "The ECCN has an RS license requirement that references § 742.6(a)(10) for this item" },
      { to: "rs", key: "rs_entry_references_a_15", type: "tri", label: "The ECCN has an RS license requirement that references § 742.6(a)(15) for this item" },
      { to: "ns", key: "for_items_named_in_a_5_ii_B", type: "tri", label: "For a deemed export or reexport: the \"software\" or \"technology\" is for the items § 742.4(a)(5)(ii)(B)(1) names" },
      { to: "rs", key: "employed_as_of_2024_09_06", type: "tri", label: "For a deemed export or reexport: the person was already an employee or contractor, as of September 6, 2024, of an entity subject to the control", help: "§§ 742.4(a)(5)(ii)(A), 742.6(a)(10)(ii)(A)." },
      { to: "rs", key: "prohibited_person_under_part_744", type: "tri", label: "For a deemed export or reexport: the person is a prohibited person under part 744", help: "For example, on the Entity List, the Unverified List or the Military End-User List. Part 744 is not modelled." },
    ] },
    { key: "other", title: "Space station and Footnote 5 entities (§ 742.6(a)(7) and (11))", fields: [
      { to: "rs", key: "for_international_space_station", type: "tri", label: "It is for use in, with, or for the International Space Station, including launch to it", help: "§ 742.6(a)(7)." },
      { to: "rs", key: "to_footnote_5_entity", type: "tri", label: "It goes to an entity with a Footnote 5 designation on the Entity List", help: "§ 742.6(a)(11). Section 2 asks the same for § 734.4(a)(9), and section 5 asks whether such an entity is a party, for § 734.9(e)(3)." },
    ] },
  ];

  const ACTIVITIES = {
    Export: "An export from the United States",
    Reexport: "A reexport, or an export from abroad",
    TransferInCountry: "A transfer (in-country)",
  };
  const OUTCOMES = { Applies: "Applies", DoesNotApply: "Does not apply, on your answers", NotModelled: "Not modelled" };
  // The ten answers. The ones with no name here are those the model does not quote yet.
  const PROHIBITIONS = [
    ["One", "Export and reexport of controlled items to listed countries", "§ 736.2(b)(1)"],
    ["Two", "Reexport of foreign-made items with more than a de minimis amount of controlled U.S. content", "§ 736.2(b)(2)(i)"],
    ["Three", "Foreign-direct product (FDP) rules", "§ 736.2(b)(3)(i)"],
    ["Four"], ["Five"],
    ["Six", "Export, reexport, and transfer (in-country) to embargoed destinations (Embargo)", "§ 736.2(b)(6)(i)"],
    ["Seven"], ["Eight"], ["Nine"], ["Ten"],
  ];
  // The model's requirement names: the paragraph each comes from, and a label.
  const REQUIREMENTS = {
    NsColumn1: ["§ 742.4(a)(1)", "NS Column 1"],
    NsColumn2: ["§ 742.4(a)(2)", "NS Column 2"],
    NsCameras: ["§ 742.4(a)(3)", "NS, certain 6A003.b.4.b cameras"],
    NsSemiconductorEquipment: ["§ 742.4(a)(4)(i)", "NS, semiconductor manufacturing equipment and associated software and technology"],
    NsWorldwide: ["§ 742.4(a)(5)(i)", "NS, any destination worldwide"],
    RsColumn1: ["§ 742.6(a)(1)", "RS Column 1"],
    RsThermalCameras: ["§ 742.6(a)(2)(i)", "RS Column 1, thermal imaging cameras"],
    RsMilitaryCommodities: ["§ 742.6(a)(3)", "RS Column 1, military commodities"],
    RsColumn2: ["§ 742.6(a)(4)(i)", "RS Column 2"],
    RsConsumerCameras: ["§ 742.6(a)(4)(ii)", "RS Column 2, consumer-ready thermal imaging cameras"],
    RsIraq: ["§ 742.6(a)(5)", "RS, Iraq"],
    RsSemiconductorEquipment: ["§ 742.6(a)(6)(i)(A)(1)", "RS, semiconductor manufacturing equipment and associated software and technology"],
    RsHighBandwidthMemory: ["§ 742.6(a)(6)(i)(B)", "RS, High Bandwidth Memory"],
    RsExportFromMacauOrD5: ["§ 742.6(a)(6)(ii)", "RS, export from abroad originating in Macau or Country Group D:5"],
    RsAdvancedComputing: ["§ 742.6(a)(6)(iii)(A)", "RS, advanced computing items"],
    RsDotYItems: ["§ 742.6(a)(7)", "RS, .y items to China, Russia or Venezuela"],
    RsSpacecraft: ["§ 742.6(a)(9)", "RS Column 1, spacecraft and related items"],
    RsWorldwide: ["§ 742.6(a)(10)(i)", "RS, any destination worldwide"],
    RsFootnote5Entity: ["§ 742.6(a)(11)", "RS, Footnote 5 entity"],
    RsPakistan: ["§ 742.6(a)(12)", "RS, Pakistan"],
    RsShotgunSilencers: ["§ 742.6(a)(14)", "RS, 0A502.f commodities"],
    RsWorldwideWithTransfers: ["§ 742.6(a)(15)", "RS, any destination worldwide, transfers (in-country) included"],
  };

  // § 746.8(a)(1) to (a)(3). These are apart from GROUPS because a blank here cannot
  // hide a requirement: the model lets the requirement stand, and says when the
  // country the item is shipped from could change that.
  const RUSSIA_FIELDS = [
    { key: "shipped_from", type: "country", label: "For a reexport or an export from abroad: the country the item is shipped from",
      help: "§ 746.8(a)(12)(iii). Where the shipment leaves from, not where the item was made or where a company is headquartered. This is a reading: question 158 of the questions for legal review." },
    { key: "civil_end_user", type: "choice", names: "civilEndUsers", label: "The item is for this civil end user", help: "§ 746.8(a)(12)(ii). Used for some mass market encryption items to or within Russia or Belarus. Who owns or is headquartered where is your call." },
    { key: "classified_in_accordance_with_740_17", type: "bool", label: "It is a 5A992.c or 5D992.c item that has been \"classified in accordance with § 740.17\"",
      help: "§ 746.8(a)(12)(ii). § 740.17 is not modelled, so this is your call." },
  ];
  const CIVIL_END_USERS = {
    NoneOfThese: "None of these, or not known",
    WhollyOwnedUs: "(A) A wholly owned U.S. subsidiary, branch, or sales office",
    JointVentureOfUsCompanies: "(B) A joint venture between two or more U.S. companies, or its wholly owned subsidiary, branch, or sales office",
    JointVentureUsWithA5OrA6: "(C) A joint venture between U.S. companies and companies headquartered in Country Group A:5 or A:6 countries, or its wholly owned subsidiary, branch, or sales office",
    WhollyOwnedA5OrA6: "(D) A wholly owned subsidiary, branch, or sales office of a company headquartered in a Country Group A:5 or A:6 country",
    JointVentureOfA5OrA6Companies: "(E) A joint venture between two or more companies headquartered in Country Group A:5 or A:6, or its wholly owned subsidiary, branch, or sales office",
    DiplomaticOrConsularA5OrA6: "(F) Official business of a diplomatic or consular mission of the government of a Country Group A:5 or A:6 destination",
  };
  const RUSSIA_REQUIREMENTS = {
    AnyEccn: ["§ 746.8(a)(1)", "Items classified in any ECCN, to or within Russia or Belarus"],
    RussiaBelarusCrimeaFdp: ["§ 746.8(a)(2)", "Items subject to the EAR under the Russia/Belarus/Temporarily occupied Crimea region of Ukraine FDP rule"],
    MilitaryEndUserFdp: ["§ 746.8(a)(3)", "Items subject to the EAR under the Russia/Belarus-Military End User and Procurement FDP rule"],
  };
  // The paragraph and a label, then the reading the exclusion rests on, if any.
  const RUSSIA_EXCLUSIONS = {
    DeemedExportOrReexport: ["§ 746.8(a)(12)(i)", "deemed exports and deemed reexports"],
    MassMarketEncryption: ["§ 746.8(a)(12)(ii)", "mass market encryption items for listed civil end users",
      "The text says that these items \"do not require a license\". The model reads that as lifting (a)(1), (a)(2) and (a)(3), even if an entity with a footnote 3 designation is a party. This is question 159."],
    CoalitionCountry: ["§ 746.8(a)(12)(iii)(A)", "items shipped from, or transferred within, a country in supplement no. 3 to part 746",
      "\"From\" a listed country is read as where the shipment leaves from. This is question 158."],
  };
  const RUSSIA_NOTES = {
    notDetermined: `<strong>This may depend on where the item is shipped from, which section 8 does not say.</strong> If it leaves from a country
      in supplement no. 3 to part 746, (a)(2) and (a)(3) would not apply. The model lets them stand.`,
    a1DespiteCoalition: `<strong>(a)(1) is counted here on a reading that may be wrong.</strong> The item is subject to the EAR only through
      § 734.9(f) or (g). The exclusion for supplement no. 3 countries lifts (a)(2) and (a)(3) and does not name (a)(1), so the model lets (a)(1)
      stand. On the other reading, none of (a)(1) to (a)(3) would require a license. This is question 157 of the questions for legal review.`,
  };

  function blankRussia() {
    return { shipped_from: "", civil_end_user: "NoneOfThese", classified_in_accordance_with_740_17: false };
  }

  // Answers read from a link: keeps those the model knows.
  function readRussia(saved, countries, civilEndUsers) {
    const s = blankRussia(), v = saved || {};
    if (countries.includes(v.shipped_from)) s.shipped_from = v.shipped_from;
    if (civilEndUsers.includes(v.civil_end_user)) s.civil_end_user = v.civil_end_user;
    s.classified_in_accordance_with_740_17 = v.classified_in_accordance_with_740_17 === true;
    return s;
  }

  function blankFacts() {
    const s = {};
    for (const g of GROUPS) {
      s[g.key] = {};
      for (const f of g.fields) s[g.key][f.key] = f.type === "places" ? [] : "";
    }
    return s;
  }

  // Answers read from a link: keeps those of a known field and the right type.
  function readFacts(saved) {
    const s = blankFacts();
    for (const g of GROUPS) {
      for (const f of g.fields) {
        const v = ((saved || {})[g.key] || {})[f.key];
        if (f.type === "places" ? Array.isArray(v) && v.every((x) => typeof x === "string") : typeof v === "string") s[g.key][f.key] = v;
      }
    }
    return s;
  }

  // Form answers -> the engine's ns_facts and rs_facts. A blank becomes "no",
  // the United States for a place, or not a deployment: no fact given.
  function toFacts(facts) {
    const out = { ns: {}, rs: {} };
    for (const g of GROUPS) {
      for (const f of g.fields) {
        const v = facts[g.key][f.key];
        out[f.to][f.key] = f.type === "tri" ? v === "yes"
          : f.type === "places" ? v.slice()
          : v || (f.extra ? f.extra[0][0] : "UnitedStates");
      }
    }
    return out;
  }

  // The blank answers that can matter, by group, and how many others are blank:
  // { groups: [{ title, labels }], others }. `matter` is what the engine's
  // factsThatMatter returned: the names of the facts, { ns, rs }.
  function blanks(facts, matter) {
    let others = 0;
    const groups = GROUPS.map((g) => ({ title: g.title, labels: g.fields.filter((f) => {
      if (facts[g.key][f.key].length) return false;
      const can = [...matter[f.to]].includes(f.key);
      if (!can) others++;
      return can;
    }).map((f) => f.label) })).filter((g) => g.labels.length);
    return { groups, others };
  }

  // What § 734.4(a)(8) did, by the model's own answer (a8_status). Null: nothing to say.
  const A8 = {
    NotReached: null,
    Applies: null,
    AppliesExclusionNotStated: `<strong>This rests on missing answers.</strong> § 734.4(a)(8) sets no de minimis level for the item
      unless it is excluded from the license requirement in § 742.4(a)(4) or § 742.6(a)(6). The model takes it as not excluded, because
      section 8 does not say what kind of transaction this is, or where the entity and its ultimate parent are headquartered.`,
    AppliesIfHongKongIsChina: `<strong>This depends on Hong Kong.</strong> As written, § 734.4(a)(8) would not reach the item, because
      of the exclusions from the license requirement in § 742.4(a)(4) and § 742.6(a)(6). The model does not rely on that, because the entity or its
      ultimate parent is headquartered in Hong Kong and the text does not say whether that counts as China: it applies § 734.4(a)(8).`,
    NotAppliedExcluded: `<strong>This rests on your answers about the reexporting entity.</strong> § 734.4(a)(8) would set no de minimis
      level for the item, unless it is excluded from the license requirement in § 742.4(a)(4) or § 742.6(a)(6). On your answers in
      section 8 it is, so § 734.4(a)(8) does not apply. An item that is subject to the EAR in another way can still need a license under
      those sections. If one of those answers is wrong, the item may be subject to the EAR and need a license.`,
  };
  // The model's a_8_exclusion_undone_by_other_ground.
  const A8_READING = `<strong>§§ 742.4(a)(4) and 742.6(a)(6)(i)(A) are counted here, on a reading that may be wrong.</strong> On your
    answers in section 8, their exclusions, as written, would cover the item if § 734.4(a)(8) made it subject to the EAR. The item is subject to the EAR
    in another way, so the model does not exclude it. On the other reading, the exclusions could cover it. This is question 151 of the
    questions for legal review.`;

  const api = { A8, A8_READING, GROUPS, ACTIVITIES, OUTCOMES, PROHIBITIONS, REQUIREMENTS, RUSSIA_FIELDS, CIVIL_END_USERS,
    RUSSIA_REQUIREMENTS, RUSSIA_EXCLUSIONS, RUSSIA_NOTES, blankRussia, readRussia, blankFacts, readFacts, toFacts, blanks };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Prohibitions = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

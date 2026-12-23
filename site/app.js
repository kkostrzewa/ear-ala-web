// ear-ala explorer: the form, the result with its trace, and the reading pages.
// Plain JavaScript, no build step, so the site runs from a folder on disk.
(function () {
  "use strict";

  const E = window.EarAla;
  const LAW = window.EAR_LAW;
  const { parseEccn, parseEccnList, formatEccn } = window.Eccn;
  const GP = window.Prohibitions;
  const X = window.LicenseExceptions;
  const CCL = window.EAR_CCL;
  const S = window.Ccl;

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
    if (c === "UnitedStates") return "United States";
    if (c === "CrimeaRegionOfUkraine") return "Crimea region of Ukraine (temporarily occupied)";
    if (c === "DnrRegionOfUkraine") return "DNR region of Ukraine (so-called Donetsk People's Republic)";
    if (c === "LnrRegionOfUkraine") return "LNR region of Ukraine (so-called Luhansk People's Republic)";
    if (c === "NorthKorea") return "North Korea";
    if (c === "SouthKorea") return "South Korea";
    if (c === "CongoDemocraticRepublic") return "Congo (Democratic Republic of the)";
    if (c === "CongoRepublic") return "Congo (Republic of the)";
    if (c === "CoteDIvoire") return "Côte d'Ivoire";
    if (c === "Turkiye") return "Türkiye";
    if (c === "Curacao") return "Curaçao";
    return c.replace(/([a-z])([A-Z])/g, "$1 $2");
  }
  function groupName(g) {
    return g.replace(/^([A-E])(\d)$/, "$1:$2");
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
        help: "An item in the United States is subject to the EAR under § 734.3(a)(1). The introductory text of § 734.9 limits every FDP rule to foreign-produced items located outside the United States." },
      { key: "kind", type: "kind", label: "What kind of item it is", help: "Used by (h)(1)(i)(B)(2). Integrated circuits are also \"components\"; choose the most specific kind." },
      { key: "ns_controlled", type: "bool", label: "Its ECCN carries national security (NS) controls",
        help: "Used by (b). Stands in for a Commerce Control List lookup, which is not modelled yet." },
      { key: "for_items", type: "eccns", label: "What the item is \"for\" (ECCNs)", ph: "e.g. 3A090.a, 5A001.f.1",
        help: "Some lists name an item by what it is for, as in \"3E001 (for 3A090)\". Used by § 734.9(h), § 738.3(a)(1) (such as 5D001 or 5E001.a for 5A001.f.1) and § 742.6(a). List every one; one listed item can be enough for a requirement. For \"software\" or \"technology\" that is for other \"software\", list the commodities that \"software\" is for. Left blank, a license requirement can be missed." },
      { key: "in_supp6_part746", type: "bool", label: "Identified in supplement no. 6 to part 746", help: "Used by (f). A tariff-code lookup that is not modelled." },
      { key: "in_supp7_part746", type: "bool", label: "Identified in supplement no. 7 to part 746", help: "Used by (f) and (j). A tariff-code lookup that is not modelled." },
    ],
    lineage: [
      { key: "direct_product_of", label: "\"Technology\" or \"software\" the item is a \"direct product\" of",
        help: "Prong (i) of every rule. Which technology an item came from is a judgment about lineage." },
      { key: "produced_by_plant_from", label: "\"Technology\" or \"software\" that the plant (or 'major component' of a plant) that made the item is a \"direct product\" of",
        help: "Prong (ii) of every rule." },
      { key: "contains_produced_by_foreign_plant_from", label: "For commodities the item contains that a plant outside the United States made: the \"technology\" or \"software\" behind that plant",
        help: "Used by (e)(3)(i)(B)(2) and (k)(1)(ii)(B). List only plants outside the United States." },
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
      { key: "informed_by_bis_subject_to_ear", type: "bool", label: "BIS has informed the person that the item is subject to the EAR under § 734.9",
        help: "§ 734.9(a)(3): by specific notice, or by amending the EAR. A ground of its own, for an item outside the United States. The absence of a notice excuses nothing." },
      { key: "known_footnote1_incorporation_or_use", type: "bool", label: "Known to be incorporated into, or used in the \"production\" or \"development\" of, a \"part\", \"component\" or \"equipment\" produced, purchased or ordered by an entity with a footnote 1 designation on the Entity List",
        help: "Used by (e)(1)(ii)(A). Only an entity that carries the footnote itself: the sentences of (e) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote1_party", type: "bool", label: "An entity with a footnote 1 designation on the Entity List is known to be a party to any transaction involving the item",
        help: "Used by (e)(1)(ii)(B). For example as purchaser, intermediate or ultimate consignee, or end user. Only an entity that carries the footnote itself: the sentences of (e) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote3_incorporation_or_use", type: "bool", label: "Known to be incorporated into, or used in the \"production\" or \"development\" of, a \"part\", \"component\" or \"equipment\" produced, purchased or ordered by an entity with a footnote 3 designation on the Entity List",
        help: "Used by (g)(2)(i). Only an entity that carries the footnote itself: the sentences of (g) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote3_party", type: "bool", label: "An entity with a footnote 3 designation on the Entity List is known to be a party to any transaction involving the item",
        help: "Used by (g)(2)(ii). For example as purchaser, intermediate or ultimate consignee, or end user. The rule turns on the footnote 3 designation, not on whether the entity is a military end user. Only an entity that carries the footnote itself: the sentences of (g) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote4_incorporation_or_use", type: "bool", label: "Known to be incorporated into, or used in the \"production\" or \"development\" of, a \"part\", \"component\" or \"equipment\" produced, purchased or ordered by an entity with a footnote 4 designation on the Entity List",
        help: "Used by (e)(2)(ii)(A). Only an entity that carries the footnote itself: the sentences of (e) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote4_party", type: "bool", label: "An entity with a footnote 4 designation on the Entity List is known to be a party to any transaction involving the item",
        help: "Used by (e)(2)(ii)(B). Only an entity that carries the footnote itself: the sentences of (e) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote5_incorporation", type: "bool", label: "Known to be going to be incorporated into a \"part\", \"component\" or \"equipment\" produced, purchased or ordered by an entity with a footnote 5 designation on the Entity List",
        help: "Used by (e)(3)(ii)(A), which names incorporation only, not use in production. Only an entity that carries the footnote itself: the sentences of (e) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_footnote5_party", type: "bool", label: "An entity with a footnote 5 designation on the Entity List is known to be a party to any transaction involving the item",
        help: "Used by (e)(3)(ii)(B). Sections 2 and 8 ask about footnote 5 entities too, for other paragraphs. Only an entity that carries the footnote itself: the sentences of (e) that extend it to 50 percent owned entities are stayed until January 10, 2027, and not applied here." },
      { key: "known_advanced_node_facility_incorporation_locations", type: "countries", label: "Where a \"facility\" that produces logic or DRAM \"advanced-node integrated circuits\" is located, if the item is known to be going into a \"part\", \"component\" or \"equipment\" produced, purchased or ordered by an entity located there",
        help: "Used by (e)(3)(ii)(A). What a facility makes is a judgment." },
      { key: "known_advanced_node_facility_party_locations", type: "countries", label: "Where a \"facility\" that produces logic or DRAM \"advanced-node integrated circuits\" is located, if an entity located there is known to be a party to any transaction involving the item",
        help: "Used by (e)(3)(ii)(B). What a facility makes is a judgment." },
    ],
  };

  // § 734.3 facts and § 734.4 de minimis facts.
  const ORIGIN_FIELDS = [
    { key: "us_origin", type: "bool", label: "The item is of U.S. origin",
      help: "§ 734.3(a)(2): U.S.-origin items are subject to the EAR wherever they are." },
    { key: "from_enc_items", type: "bool", label: "It was developed or produced from U.S.-origin encryption items exported under License Exception ENC, and § 740.17(a) makes it subject to the EAR",
      help: "Note to § 734.3(a)(4). § 740.17 is not modelled, so this is your call." },
  ];
  const DM_FIELDS = [
    { key: "form", type: "form", label: "The foreign-made item is",
      help: "§ 734.3(a)(3) and § 734.4 pair commodities with U.S. commodities (and bundled software), software with software, and technology with technology. Other U.S. content is not de minimis content." },
    { key: "total_value", type: "money", label: "Total value of the foreign-made item (US$)", ph: "e.g. 1000",
      help: "Needed only if you list U.S. content. Supplement no. 2 to part 734 says how to value it; the model only divides." },
  ];
  const DM_SPECIAL = [
    { key: "one_time_report_filed", label: "For technology: the one-time report for commingled technology has been filed", help: "§ 734.4(c)(3), (d)(3)." },
    { key: "app_exceeds_4a003b", label: "A computer whose Adjusted Peak Performance exceeds the level in 4A003.b", help: "§ 734.4(a)(1)." },
    { key: "destination_computer_tier3", label: "The destination is a Computer Tier 3 destination", help: "§ 734.4(a)(1). Not defined in the modelled text, so your call." },
    { key: "app_exceeds_4a994b", label: "A computer whose Adjusted Peak Performance exceeds the level in 4A994.b", help: "§ 734.4(a)(1), for Cuba, Iran and North Korea." },
    { key: "for_advanced_node_ic_production", label: "Equipment destined for \"development\" or \"production\" of \"advanced-node integrated circuits\" (paragraph (1) of the § 772.1 definition)", help: "§ 734.4(a)(3), with an item classified 3B993.f.1." },
    { key: "first_exporting_country_controls_it", label: "The country it was first exported from lists this commodity on its export control list", help: "§ 734.4(a)(3) and its footnote (Japan, the Netherlands)." },
    { key: "military_commodity", label: "A \"military commodity\" (§ 772.1)", help: "§ 734.4(a)(5), with U.S. 0A919.a.1 content." },
    { key: "to_footnote5_entity", label: "Destined for an entity with a Footnote 5 designation on the Entity List", help: "§ 734.4(a)(9)." },
    { key: "known_advanced_node_logic_or_dram_production", label: "\"Knowledge\" that it will be used in the \"production\" of logic or DRAM \"advanced-node integrated circuits\"", help: "§ 734.4(a)(9), for an end-user \"facility\" in Macau or D:5 (taken to be the destination)." },
  ];
  const FORM_LABELS = { Commodity: "A commodity", Software: "Software", Technology: "Technology" };
  const ENC_LABELS = {
    NoEncryptionAuthorization: "No ENC authorization, or not 5A002/5B002/5D002/5A004",
    PubliclyAvailableSourceCode: "(b)(1)(i) Public 5D002 source code meeting § 742.15(b)",
    EncAfterClassificationB3: "(b)(1)(ii) ENC after classification, § 740.17(b)(3)",
    EncAfterClassificationB2: "(b)(1)(iii) ENC after classification, § 740.17(b)(2)",
    EncB1: "(b)(1)(iv) ENC under § 740.17(b)(1)",
  };
  const EXCLUSIONS = {
    ExclusivelyState: ["§ 734.3(b)(1)(i)", "Exclusively controlled by the State Department (ITAR, U.S. Munitions List)"],
    ExclusivelyTreasuryOfac: ["§ 734.3(b)(1)(ii)", "Exclusively controlled by Treasury (OFAC)"],
    ExclusivelyNrc: ["§ 734.3(b)(1)(iii)", "Exclusively controlled by the Nuclear Regulatory Commission"],
    ExclusivelyDoe: ["§ 734.3(b)(1)(iv)", "Exclusively controlled by the Department of Energy"],
    PatentApplicationUnderPto: ["§ 734.3(b)(1)(v)", "Technology in a patent application whose export is approved under PTO regulations"],
    ForeignMilitarySale: ["§ 734.3(b)(1)(vi)", "Sold, leased or loaned by DoD under the Foreign Military Sales program"],
    PrintedMatter: ["§ 734.3(b)(2)", "Printed books, music, maps and the other printed matter listed"],
    CatalogCourse: ["§ 734.3(b)(3)(iii)", "Released by instruction in a catalog course or teaching lab"],
    NonProprietarySystemDescription: ["§ 734.3(b)(3)(v)", "Non-proprietary system descriptions"],
    TelemetryData: ["§ 734.3(b)(3)(vi)", "Telemetry data (Note 2 to Category 9, Product Group E)"],
    PublicEncryptionObjectCode: ["§ 734.3(b)(2) and (b)(3) Note", "Publicly available 5D002 object code whose source code meets § 742.15(b)"],
    NotTechnology: ["§ 734.3(b)(3) Note", "Information that is not \"technology\" (§ 772.1)"],
  };
  // The exclusions the model works out itself, from the facts §§ 734.7, 734.8
  // and 734.10 need. Labels and defaults only: the model decides.
  const FACT_GROUPS = [
    { key: "published", title: "Published, § 734.7 (exclusion (b)(3)(i))", fields: [
      { key: "unclassified", type: "bool", def: true, label: "The \"technology\" or \"software\" is unclassified", help: "§ 734.7(a). Not classified for national security purposes." },
      { key: "made_public_without_restriction", type: "bool", label: "It has been made available to the public without restrictions upon its further dissemination",
        help: "§ 734.7(a). A judgment; (a)(1) to (a)(4) give examples: subscriptions, open libraries, unlimited distribution at a conference, posting on public Internet sites." },
      { key: "submitted_to", type: "choice", names: "submissionRecipients", label: "Or: it was submitted to", help: "§ 734.7(a)(5)." },
      { key: "submitted_for_publication", type: "bool", label: "It was submitted with the intention that it be made publicly available if accepted for publication or presentation", help: "§ 734.7(a)(5). Counts only with a recipient above." },
      { key: "firearm_files_posted_online", type: "bool", label: "It is \"software\" or \"technology\" for producing a firearm, or a firearm frame or receiver, controlled under 0A501, 0A506, 0A507 or 0A509, posted on the internet in a format ready for a machine tool or additive manufacturing equipment",
        help: "§ 734.7(c): it then remains subject to the EAR. The ECCNs are the firearm's, not the file's." },
    ] },
    { key: "fundamental_research", title: "Fundamental research, § 734.8 (exclusion (b)(3)(ii))", fields: [
      { key: "arises_from_fundamental_research", type: "bool", label: "It arises during, or results from, fundamental research", help: "§ 734.8(a), applying the definition in (c) and the notes. A judgment." },
      { key: "free_to_publish_apart_from_review", type: "bool", label: "The researchers are free to publish it without restriction, apart from any prepublication review", help: "§ 734.8(b)." },
      { key: "prepublication_review", type: "choice", names: "prepublicationReviews", label: "Prepublication review", help: "§ 734.8(b)(1) to (3) and Note 2. Once a review is over and its restrictions are gone, choose \"None\"." },
    ] },
    { key: "patents", title: "Patents, § 734.10(a) (exclusion (b)(3)(iv))", fields: [
      { key: "contained_in", type: "checks", names: "patentDocuments", label: "The \"technology\" is contained in", help: "§ 734.10(a)(1) to (4)." },
      { key: "invention_secrecy_order", type: "bool", label: "It is covered by an invention secrecy order", help: "§ 734.3(b)(3)(iv)." },
    ] },
    { key: "standards", title: "Standards-related activity, § 734.10(b) (exclusion (b)(3)(iv))", fields: [
      { key: "released_for_standards_related_activity", type: "bool", label: "It is released for a \"standards-related activity\"", help: "§ 734.10(b). A judgment. The exclusion also needs one condition from (b)(1) and one from (b)(2)." },
      { key: "anti_terrorism_only", type: "bool", label: "It is controlled on the CCL for anti-terrorism reasons only", help: "§ 734.10(b)(1)(ii). The model reads (b)(1)(i), EAR99, from the item's classification." },
      { key: "cryptographic_paragraph_conditions", type: "bool", label: "It is specifically for the \"development\", \"production\" or \"use\" of cryptographic functionality, and for the equipment or software (b)(1)(iii) names", help: "§ 734.10(b)(1)(iii). The model also checks the ECCN paragraph." },
      { key: "for_9a515_a_4", type: "bool", label: "It is \"technology\" for 9A515.a.4", help: "§ 734.10(b)(1)(iv). The model also checks the ECCN paragraph." },
      { key: "standard_published", type: "bool", label: "The activity is for a \"published\" standard", help: "§ 734.10(b)(2)(i)." },
      { key: "intent_standard_published", type: "bool", label: "The activity occurs with the intent that the resulting standard will be \"published\"", help: "§ 734.10(b)(2)(ii)." },
    ] },
  ];
  const CHOICE_LABELS = {
    ...GP.CIVIL_END_USERS,
    NotSubmitted: "Not submitted to any of these",
    CoAuthorsEditorsOrReviewers: "(a)(5)(i) Co-authors, or editors or reviewers of journals, magazines, newspapers or trade publications",
    FundamentalResearchers: "(a)(5)(ii) Researchers conducting fundamental research",
    OpenConferenceOrganizers: "(a)(5)(iii) Organizers of open conferences or other open gatherings",
    NoReview: "None",
    PatentRightsOnly: "(b)(1) Solely to protect patent rights, with no more than a temporary delay",
    SponsorProprietaryOnly: "(b)(2) By a sponsor, solely to protect proprietary information it furnished",
    FederalAgencyOrFfrdc: "(b)(3) Within a Federal agency's or FFRDC's own system, for its scientists and engineers",
    VoluntaryUsgReviewComplied: "Note 2: voluntary U.S. government review, and released consistently with it",
    OtherReview: "Any other review",
    PatentOrOpenApplication: "(a)(1) A patent, or an open (published) patent application",
    ForeignOriginApplicationForExecution: "(a)(2) A patent or application prepared wholly from foreign-origin technology, sent to the foreign inventor to be executed and returned for U.S. filing",
    ApplicationAuthorizedForForeignFiling: "(a)(3) An application (or amendment, modification, supplement or division) authorized for foreign filing under 37 CFR part 5",
    ApplicationForInventorSignature: "(a)(4) An application sent abroad before, or within six months after, the U.S. filing to obtain an inventor's signature",
  };
  // Exclusions that older links ticked directly, and where their facts are now.
  const RETIRED = {
    Published: "Published (§ 734.7)",
    FundamentalResearch: "Fundamental research (§ 734.8)",
    PatentInformation: "Patent information (§ 734.10)",
  };
  // An answer in older links that the model now works out (§ 734.4(a)(8)).
  const OLD_A8_EXCLUSION = "excluded_by_742_4a4_or_742_6a6";
  const GROUNDS = {
    InUnitedStates: ["§ 734.3(a)(1)", "it is in the United States"],
    UsOrigin: ["§ 734.3(a)(2)", "it is of U.S. origin"],
    NoDeMinimisLevel: ["§ 734.3(a)(3)(i)", "it has controlled U.S. content for which there is no de minimis level"],
    AboveDeMinimis: ["§ 734.3(a)(3)(ii)", "its controlled U.S. content exceeds the de minimis levels"],
    ForeignDirectProduct: ["§ 734.3(a)(4)", "§ 734.9 applies (a Foreign-Direct Product rule, or a notice from BIS)"],
    EncryptionFromEnc: ["§ 734.3(a)(4) Note", "it was made from U.S. encryption items exported under License Exception ENC"],
  };

  const KIND_LABELS = {
    IntegratedCircuit: "Integrated circuit",
    Computer: "\"Computer\"",
    ElectronicAssembly: "\"Electronic assembly\"",
    Component: "\"Component\"",
    OtherKind: "None of these",
  };

  // Country Chart column headers, as the chart labels them (supp. no. 1 to part 738).
  const REASONS = {
    CB: "Chemical and biological weapons", NP: "Nuclear nonproliferation", NS: "National security",
    MT: "Missile tech", RS: "Regional stability", FC: "Firearms convention", CC: "Crime control",
    AT: "Anti-terrorism",
  };
  const columnName = (c) => c.replace(/^([A-Z]{2})(\d)$/, "$1 Column $2");
  const CHART_FIELDS = [
    { key: "refers_to_any_other_provision", type: "tri", label: "The ECCN's entry refers you to another section of the EAR for a license requirement",
      help: "§ 738.4(a)(1). Any section counts, § 742.4(a) and § 742.6(a) included. A blank counts as \"no\"." },
    { key: "refers_to_other_provision", type: "tri", label: "It refers you to one other than § 742.4(a) or § 742.6(a)",
      help: "§ 738.4(a)(1). Answer \"no\" if the only sections named are § 742.4(a) and § 742.6(a), such as § 742.6(a)(6) for 3A090: the model reads those itself. It does not apply any other section; it only tells you to. A blank counts as \"no\"." },
    { key: "listed_in_footnote_10", type: "bool", label: "The item is in the list of ECCNs in footnote 10 to the chart (certain firearms)",
      help: "Footnote 10 applies to Australia and the United Kingdom. Some entries depend on facts the ECCN does not carry, such as a shotgun's barrel length, so this is your call." },
  ];

  function blankTech() {
    return { classification: "", us_origin: true, subject_to_ear: true, requires_written_assurance: false, for_items: "" };
  }
  function blankContent() {
    return { classification: "", form: "Commodity", value: "", controlled: true, at_only: false,
      integrated_circuit: false, memory_circuit: false, encryption_authorization: "NoEncryptionAuthorization" };
  }
  function blankState() {
    const s = { destination: "OtherCountry", item: {}, lineage: {}, transaction: {},
      origin: { us_origin: false, from_enc_items: false, exclusions: [] },
      info: {}, retired: [], beforeEntityList: false, beforeFootnote3: false, beforeA8: false,
      gp: { activity: "", deemed: "", facts: GP.blankFacts(), russia: GP.blankRussia() },
      le: X.blankAnswers(),
      dm: { form: "Commodity", total_value: "", us_content: [] },
      chart: { columns: [], refers_to_any_other_provision: "", refers_to_other_provision: "", listed_in_footnote_10: false } };
    for (const g of FACT_GROUPS) {
      s.info[g.key] = {};
      for (const f of g.fields) s.info[g.key][f.key] = f.type === "bool" ? Boolean(f.def) : f.type === "checks" ? [] : E[f.names][0];
    }
    for (const f of DM_SPECIAL) s.dm[f.key] = false;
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
        s.gp.activity = "Reexport";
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
        s.gp.activity = "Reexport";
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
        s.gp.activity = "Reexport";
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
        s.gp.activity = "Export";
      },
    },
    {
      label: "De minimis: foreign machine, 30 % controlled U.S. 3A001 content, to Vietnam",
      set(s) {
        s.item.classification = "EAR99";
        s.dm.total_value = "1000";
        s.dm.us_content = [{ ...blankContent(), classification: "3A001", value: "300" }];
        s.destination = "Vietnam";
        s.gp.activity = "Reexport";
      },
    },
    {
      label: "De minimis: same machine with 20 % U.S. content (within the 25 % rule)",
      set(s) {
        EXAMPLES[6].set(s);
        s.dm.us_content[0].value = "200";
      },
    },
    {
      label: "De minimis: same 20 % machine, to Iran (only the 10 % rule applies)",
      set(s) {
        EXAMPLES[7].set(s);
        s.destination = "Iran";
      },
    },
    {
      label: "No de minimis level: any U.S. 9A515.a content, to China",
      set(s) {
        s.item.classification = "EAR99";
        s.dm.total_value = "1000";
        s.dm.us_content = [{ ...blankContent(), classification: "9A515.a", value: "1" }];
        s.destination = "China";
        s.gp.activity = "Reexport";
      },
    },
    {
      label: "Country Chart: the sample in § 738.4(b)(3), a 2A000.a item (NS 2, AT 1) exported to Chad",
      set(s) {
        s.item.classification = "2A000.a";
        s.item.located_outside_us = false;
        s.origin.us_origin = true;
        s.destination = "Chad";
        s.chart.columns = ["NS2", "AT1"];
        s.gp.activity = "Export";
      },
    },
    {
      label: "Country Chart: 6A003.b.4.b (RS 2, AT 1) exported to India, footnote 7",
      set(s) {
        s.item.classification = "6A003.b.4.b";
        s.item.located_outside_us = false;
        s.origin.us_origin = true;
        s.destination = "India";
        s.chart.columns = ["RS2", "AT1"];
        s.gp.activity = "Export";
      },
    },
    {
      label: "General Prohibitions: U.S.-origin 3A090.a chip transferred within China (no prohibition names it, but § 742.6(a) requires a license)",
      set(s) {
        s.item.classification = "3A090.a";
        s.item.kind = "IntegratedCircuit";
        s.origin.us_origin = true;
        s.destination = "China";
        s.chart.columns = ["NS1", "RS1", "AT1"];
        s.gp.activity = "TransferInCountry";
        s.gp.deemed = "no";
      },
    },
    {
      label: "General Prohibitions: 5D001 software for 5A001.f.1 exported to Germany (license for all destinations)",
      set(s) {
        s.item.classification = "5D001";
        s.item.for_items = "5A001.f.1";
        s.item.located_outside_us = false;
        s.origin.us_origin = true;
        s.destination = "Germany";
        s.chart.columns = ["AT1"];
        s.gp.activity = "Export";
        s.gp.deemed = "no";
      },
    },
    {
      label: "License Exceptions: the § 738.4(b)(3) sample to Chad, with a made-up LVS value and prices (LVS and GBS stay \"not determined\")",
      set(s) {
        EXAMPLES.find((x) => x.label.startsWith("Country Chart: the sample")).set(s);
        s.gp.deemed = "no";
        Object.assign(s.le.lvs, { has_lvs_value: "yes", lvs_value: "5000", selling_price: "4500", shipping_charges: "0",
          market_price: "4500", annual_value_to_consignee: "4500", order_terms_finalized: "yes", order_split_or_structured: "no",
          evasion: "no", ei_component_or_spare_part: "no", supports_previously_authorized_commodity: "no" });
        s.le.gbs.gbs_yes = "yes";
      },
    },
    {
      label: "License Exceptions: \"600 series\" part to Germany under a contract with $25,000,000 of major defense equipment (§ 740.2(a)(16))",
      set(s) {
        s.item.classification = "9A610.x";
        s.item.located_outside_us = false;
        s.origin.us_origin = true;
        s.destination = "Germany";
        s.chart.columns = ["NS1", "RS1", "AT1"];
        s.gp.activity = "Export";
        s.gp.deemed = "no";
        Object.assign(s.le.lvs, { has_lvs_value: "yes", lvs_value: "1500", selling_price: "1000", shipping_charges: "0",
          market_price: "1000", annual_value_to_consignee: "1000", order_terms_finalized: "yes", order_split_or_structured: "no",
          evasion: "no", ei_component_or_spare_part: "no", supports_previously_authorized_commodity: "no" });
        s.le.gbs.gbs_yes = "no";
        s.le.facts.contract_600_series_mde_value = "25,000,000";
        s.le.facts.usg_end_user = "no";
      },
    },
    {
      label: "License Exceptions: 3A992 to Pakistan under § 740.9(a)(4), one of the paragraphs § 740.2(a)(25) allows",
      set(s) {
        s.item.classification = "3A992";
        s.item.located_outside_us = false;
        s.origin.us_origin = true;
        s.destination = "Pakistan";
        s.chart.columns = ["AT1"];
        s.gp.activity = "Export";
        s.gp.deemed = "no";
        s.le.other = { provision: "740.9(a)(4)", exact: "yes" };
      },
    },
    {
      label: "Exclusion: published U.S.-origin software",
      set(s) {
        s.item.classification = "4D001";
        s.origin.us_origin = true;
        s.info.published.made_public_without_restriction = true;
        s.gp.activity = "Export";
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
    return gs.length ? `<span class="groups">Country Groups ${gs.join(", ")}</span>` : `<span class="groups">in no Country Group</span>`;
  }

  // ---------------------------------------------------------- suggestions

  // What the model's tables read from the entry of the ECCN in section 1, or
  // null while there is no readable ECCN.
  let suggested = null;
  const suggestionSlot = (key) => `<div class="suggest line" data-sugg="${key}"></div>`;

  function readSuggestions() {
    try {
      const c = parseEccn(state.item.classification);
      return S.read(formatEccn(c), E.suggestions(c), CCL.ecfr_date);
    } catch {
      return null;
    }
  }

  // Puts a value in the state and in the form, without drawing the form again:
  // the user may be typing in it.
  function setSuggested(f, value) {
    setPath(f.path, Array.isArray(value) ? value.slice() : value);
    if (f.key === "columns") document.querySelectorAll("[data-col]").forEach((x) => (x.checked = value.includes(x.dataset.col)));
    else {
      const el = document.querySelector(`[data-path="${f.path}"]`);
      el.value = value;
      if (value) el.closest("details")?.setAttribute("open", "");
    }
  }
  const blankFor = (f) => (f.key === "columns" ? [] : "");

  // The ECCN changed: these answers were about the old one, so each becomes the
  // new suggestion, or blank if there is none.
  function eccnChanged() {
    const next = readSuggestions();
    if ((next && next.eccn) === (suggested && suggested.eccn)) return;
    suggested = next;
    for (const f of S.FIELDS) setSuggested(f, next && next.fields[f.key].value !== null ? next.fields[f.key].value : blankFor(f));
    showSuggestions();
  }

  function showSuggestions() {
    for (const f of S.FIELDS) {
      const el = document.querySelector(`[data-sugg="${f.key}"]`);
      if (el) el.innerHTML = S.noteHtml(f, suggested, getPath(f.path), CCL.ecfr_date);
    }
    const summary = $("#ccl-summary"), html = S.summaryHtml(suggested, CCL);
    summary.hidden = !html;
    summary.innerHTML = html;
    const box = $("#ccl-entry"), shown = suggested ? suggested.eccn : "";
    if (box.dataset.eccn !== shown) {
      box.dataset.eccn = shown;
      box.innerHTML = S.entryHtml(suggested, CCL);
    }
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
    if (f.type === "form") {
      const opts = [...E.forms].map((k) => `<option value="${k}"${k === value ? " selected" : ""}>${esc(FORM_LABELS[k] || k)}</option>`).join("");
      return `<div class="field"><label>${esc(f.label)}<select data-path="${id}">${opts}</select></label>${help}</div>`;
    }
    if (f.type === "tri") {
      const opts = [["", "Not answered"], ["yes", "Yes"], ["no", "No"]].map(([k, l]) => `<option value="${k}"${k === value ? " selected" : ""}>${l}</option>`).join("");
      const sugg = S.FIELDS.find((x) => x.path === id);
      return `<div class="field"><label>${esc(f.label)}<select data-path="${id}">${opts}</select></label>${sugg ? suggestionSlot(sugg.key) : ""}${help}</div>`;
    }
    if (f.type === "place") {
      const opts = [["", "Not answered"], ...(f.extra || []), ...["UnitedStates", ...E.countries].map((c) => [c, countryName(c)])]
        .map(([k, l]) => `<option value="${k}"${k === value ? " selected" : ""}>${esc(l)}</option>`).join("");
      return `<div class="field"><label>${esc(f.label)}<select data-path="${id}">${opts}</select></label>${help}</div>`;
    }
    if (f.type === "country") {
      const opts = [["", "Not answered"], ...E.countries.map((c) => [c, countryName(c)])]
        .map(([k, l]) => `<option value="${k}"${k === value ? " selected" : ""}>${esc(l)}</option>`).join("");
      return `<div class="field"><label>${esc(f.label)}<select data-path="${id}">${opts}</select></label>${help}</div>`;
    }
    if (f.type === "choice") {
      const opts = [...E[f.names]].map((k) => `<option value="${k}"${k === value ? " selected" : ""}>${esc(CHOICE_LABELS[k] || k)}</option>`).join("");
      return `<div class="field"><label>${esc(f.label)}<select data-path="${id}">${opts}</select></label>${help}</div>`;
    }
    if (f.type === "checks") {
      return `<div class="field"><div class="label">${esc(f.label)}</div>` + [...E[f.names]].map((k) =>
        `<label class="excl"><input type="checkbox" data-list="${id}" value="${k}"${value.includes(k) ? " checked" : ""}> ${esc(CHOICE_LABELS[k] || k)}</label>`).join("") + `${help}</div>`;
    }
    if (f.type === "money") {
      return `<div class="field"><label>${esc(f.label)}<input type="text" inputmode="decimal" data-path="${id}" value="${esc(value)}" placeholder="${esc(f.ph || "")}"></label><div class="err" data-err="${id}"></div>${help}</div>`;
    }
    if (f.type === "countries" || f.type === "places") {
      const all = f.type === "places" ? ["UnitedStates", ...E.countries] : E.countries;
      const chips = value.map((c, i) =>
        `<span class="chip">${esc(countryName(c))}<button type="button" data-remove="${id}" data-index="${i}" aria-label="Remove ${esc(countryName(c))}">×</button></span>`).join("");
      return `<div class="field"><div class="label">${esc(f.label)}</div><div class="chips">${chips || '<span class="none">none</span>'}</div>` +
        `<select data-add="${id}"><option value="">Add a country…</option>` +
        all.filter((c) => !value.includes(c)).map((c) => `<option value="${c}">${esc(countryName(c))}</option>`).join("") +
        `</select>${help}</div>`;
    }
    // eccn / eccns
    return `<div class="field"><label>${esc(f.label)}<input type="text" data-path="${id}" value="${esc(value)}" placeholder="${esc(f.ph || "")}" spellcheck="false"></label><div class="err" data-err="${id}"></div>${help}</div>` +
      (id === "item.classification" ? '<div class="suggest" id="ccl-summary" role="status"></div>' : "");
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

  function contentRowsHtml(rows) {
    const encOpts = (v) => [...E.encryptionAuthorizations].map((k) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(ENC_LABELS[k] || k)}</option>`).join("");
    const formOpts = (v) => [...E.forms].map((k) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(k)}</option>`).join("");
    const cb = (p, k, r, label, title) =>
      `<label class="b"${title ? ` title="${esc(title)}"` : ""}><input type="checkbox" data-path="${p}.${k}"${r[k] ? " checked" : ""}> ${label}</label>`;
    const body = rows.map((r, i) => {
      const p = `dm.us_content.${i}`;
      return `<div class="tech">
        <label>ECCN<input type="text" data-path="${p}.classification" value="${esc(r.classification)}" placeholder="e.g. 3A001.a.1" spellcheck="false"></label>
        <label>Kind<select data-path="${p}.form">${formOpts(r.form)}</select></label>
        <label>Value (US$)<input type="text" inputmode="decimal" data-path="${p}.value" value="${esc(r.value)}" placeholder="e.g. 150"></label>
        ${cb(p, "controlled", r, "Controlled", "Supplement no. 2 to part 734: would it need a license to the destination? Uncontrolled content is not counted.")}
        ${cb(p, "at_only", r, "AT-only software", "Notes (3) to § 734.4(c)(1) and (d)(1).")}
        ${cb(p, "integrated_circuit", r, "Integrated circuit", "§ 734.4(a)(8), (a)(9).")}
        ${cb(p, "memory_circuit", r, "Memory circuit", "§ 734.4(a)(1).")}
        <label>Category 5, Part 2 basis<select data-path="${p}.encryption_authorization">${encOpts(r.encryption_authorization)}</select></label>
        <button type="button" class="link" data-remove-content="${i}">Remove</button>
        <div class="err" data-err="${p}"></div>
      </div>`;
    }).join("");
    return `<div class="field"><div class="label">Controlled U.S.-origin content in it</div>${body || '<div class="none">none</div>'}
      <button type="button" class="add" data-add-content="1">+ Add U.S. content</button>
      <div class="help">List each U.S.-origin commodity it incorporates, software bundled with it, or software or technology commingled into it.
        Whether content is "controlled" and what it is worth are your calls under supplement no. 2 to part 734.
        Classify to the paragraph where § 734.4(a) names one, e.g. 9A515.a, 0A919.a.1, 9E003.h.</div></div>`;
  }

  function exclusionsHtml(chosen) {
    return `<div class="field"><div class="label">Other exclusions in § 734.3(b) that apply</div>` +
      Object.entries(EXCLUSIONS).filter(([k]) => E.exclusions.includes(k)).map(([k, [cite, label]]) =>
        `<label class="excl"><input type="checkbox" data-excl="${k}"${chosen.includes(k) ? " checked" : ""}> ${esc(label)} <span class="cite">${esc(cite.replace(/^§ 734\.3/, ""))}</span></label>`).join("") +
      `<div class="help">Each is a judgment, such as whether the ITAR controls an item exclusively.
        An exclusion takes the item out of the EAR whatever the grounds in § 734.3(a).</div></div>`;
  }

  // The fact groups. A group is open if an answer in it differs from the default.
  function factGroupsHtml(info) {
    const blank = blankState().info;
    return `<div class="help">For published information, fundamental research, patents and standards, answer the facts
        below: the model then works out whether the exclusion applies.</div>` + FACT_GROUPS.map((g) => {
      const open = JSON.stringify(info[g.key]) !== JSON.stringify(blank[g.key]);
      return `<details class="special"${open ? " open" : ""}><summary>${esc(g.title)}</summary>
        ${g.fields.map((f) => fieldHtml("info." + g.key, f, info[g.key][f.key])).join("")}</details>`;
    }).join("");
  }

  function chartHtml(c) {
    const byReason = {};
    for (const col of E.chartColumns) (byReason[col.slice(0, 2)] = byReason[col.slice(0, 2)] || []).push(col);
    const boxes = Object.entries(byReason).map(([r, cols]) =>
      `<div class="colgroup"><span class="reason">${esc(REASONS[r] || r)}</span>` +
      cols.map((col) => `<label class="b"><input type="checkbox" data-col="${col}"${c.columns.includes(col) ? " checked" : ""}> ${esc(col.slice(0, 2) + " " + col.slice(2))}</label>`).join("") +
      "</div>").join("");
    return `<div class="field" id="ccl-entry"></div>
      <div class="field"><div class="label">Country Chart column identifiers in the item's ECCN</div>
        <div class="columns">${boxes}</div>${suggestionSlot("columns")}
        <div class="help">§ 738.4(a)(2)(i). Read them from the "License Requirements" section of the ECCN, keeping only the
          reasons for control that cover the item's own paragraph (in the § 738.4(b)(3) sample, NP applies to 2A000.b
          but not to 2A000.a). EAR99 items have none. The Commerce Control List is not modelled, so this is your input, even where the
          page suggests it. Changing the ECCN in section 1 replaces the columns and the answers below that have a suggestion.</div></div>
      ${CHART_FIELDS.map((f) => fieldHtml("chart", f, c[f.key])).join("")}`;
  }

  function gpFormHtml(gp) {
    const opts = [["", "Choose…"], ...[...E.activities].map((k) => [k, GP.ACTIVITIES[k] || k])]
      .map(([k, l]) => `<option value="${k}"${k === gp.activity ? " selected" : ""}>${esc(l)}</option>`).join("");
    const blank = GP.blankFacts();
    return `<div class="field"><label>The transaction is<select data-path="gp.activity">${opts}</select></label>
        <div class="help">§§ 734.13, 734.14 and 734.16 define these. The model quotes them, but this page does not work out which one applies.</div></div>
      ${fieldHtml("gp", { key: "deemed", type: "tri", label: "It is a deemed export or a deemed reexport",
        help: "§§ 734.13(b), 734.14(b). The destination is then the foreign person's most recent country of citizenship or permanent residency." }, gp.deemed)}
      <div class="help">General Prohibition One also reads the license requirements of §§ 742.4(a) and 742.6(a). Answer the groups
        below that fit the item. A blank counts as "no", which can hide a license requirement, so the result lists the blanks that
        can matter for the item.</div>` +
      GP.GROUPS.map((g) => {
        const open = JSON.stringify(gp.facts[g.key]) !== JSON.stringify(blank[g.key]);
        return `<details class="special"${open ? " open" : ""}><summary>${esc(g.title)}</summary>
          ${g.fields.map((f) => fieldHtml("gp.facts." + g.key, f, gp.facts[g.key][f.key])).join("")}</details>`;
      }).join("") +
      `<div class="help">General Prohibitions Three and Six also read the license requirements of § 746.8(a)(1) to (a)(3), on Russia, Belarus and
        items that § 734.9(f) and (g) catch. The next group is for the exclusions from them. If you leave it blank, the requirements stand.</div>
      <details class="special"${JSON.stringify(gp.russia) !== JSON.stringify(GP.blankRussia()) ? " open" : ""}><summary>Exclusions from § 746.8(a)(1) to (a)(3) (§ 746.8(a)(12))</summary>
        ${GP.RUSSIA_FIELDS.map((f) => fieldHtml("gp.russia", f, gp.russia[f.key])).join("")}</details>`;
  }

  function leFormHtml(le) {
    const blank = X.blankAnswers();
    const group = (title, fields, path, answers, empty) => {
      const open = fields.some((f) => JSON.stringify(answers[f.key]) !== JSON.stringify(empty[f.key]));
      return `<details class="special"${open ? " open" : ""}><summary>${esc(title)}</summary>
        ${fields.map((f) => fieldHtml(path, f, answers[f.key])).join("")}</details>`;
    };
    return `<div class="help">The model checks two License Exceptions, LVS and GBS, against their own terms and the restrictions
        of § 740.2. Each runs once its own questions are answered. For any other provision of part 740, name it below: the
        model checks it against § 740.2 only, not against its own terms.</div>` +
      X.EXCEPTIONS.map((x) => group(`${x.title}, ${x.cite}`, x.fields, "le." + x.key, le[x.key], blank[x.key])).join("") +
      group("Any other License Exception, against § 740.2 only", X.OTHER_FIELDS, "le.other", le.other, blank.other) +
      `<div class="help">The groups below are the facts § 740.2 asks about, for every License Exception checked here. Some resemble questions above;
        those answers are not used here, because the rules ask for different things. A blank counts as "no", as $0 or as no country,
        so the result lists the blanks that can matter.</div>` +
      X.GROUPS.map((g) => group(g.title, g.fields, "le.facts", le.facts, blank.facts)).join("");
  }

  function renderForm() {
    const s = state;
    const specialOpen = DM_SPECIAL.some((f) => s.dm[f.key]);
    // Groups the user has opened stay open when the form is drawn again.
    const wasOpen = new Set([...document.querySelectorAll("#fields details[open] > summary")].map((x) => x.textContent));
    $("#fields").innerHTML = `
      <fieldset><legend>1. The item</legend>${FIELDS.item.map((f) => fieldHtml("item", f, s.item[f.key])).join("")}
        ${ORIGIN_FIELDS.map((f) => fieldHtml("origin", f, s.origin[f.key])).join("")}</fieldset>
      <fieldset><legend>2. U.S. content (de minimis, § 734.4)</legend>
        ${DM_FIELDS.map((f) => fieldHtml("dm", f, s.dm[f.key])).join("")}
        ${contentRowsHtml(s.dm.us_content)}
        <details class="special"${specialOpen ? " open" : ""}><summary>Facts only some § 734.4 cases need</summary>
          ${DM_SPECIAL.map((f) => fieldHtml("dm", { ...f, type: "bool" }, s.dm[f.key])).join("")}
        </details>
      </fieldset>
      <fieldset><legend>3. Where it came from (Foreign-Direct Product rules, § 734.9)</legend>
        ${FIELDS.lineage.map((f) => techRowsHtml(f, s.lineage[f.key])).join("")}
        <div class="help">For each, the ECCN and three facts: whether it is of U.S. origin, whether it is subject to the EAR,
          and whether it requires a written assurance. "For" is only needed where a list says, for example, "3E001 (for 3B commodities)".</div>
      </fieldset>
      <fieldset><legend>4. Where it is going</legend>
        <div class="field"><label>Destination${countrySelect(s.destination, 'data-path="destination"')}</label>
          <div class="help">${groupsBadge(s.destination)}. Used by § 734.4 and by § 734.9(b), (c) and (d), which test the destination itself.
            Every row of the Commerce Country Chart is listed. For a territory, possession, dependency or department
            that is not, choose its country (§ 738.3(b)); for example, the Cayman Islands is the United Kingdom.
            A few places with no row, such as Hong Kong, are listed on their own because a provision names them.</div></div>
      </fieldset>
      <fieldset><legend>5. What is known about the transaction (§ 734.9)</legend>
        ${FIELDS.transaction.map((f) => fieldHtml("transaction", f, s.transaction[f.key])).join("")}
      </fieldset>
      <fieldset><legend>6. Exclusions</legend>${factGroupsHtml(s.info)}${exclusionsHtml(s.origin.exclusions)}</fieldset>
      <fieldset><legend>7. License requirement under the Commerce Country Chart (§ 738.4)</legend>${chartHtml(s.chart)}</fieldset>
      <fieldset><legend>8. The transaction, for General Prohibitions One to Three and Six (§ 736.2(b))</legend>${gpFormHtml(s.gp)}</fieldset>
      <fieldset><legend>9. License Exceptions (part 740)</legend>${leFormHtml(s.le)}</fieldset>`;
    document.querySelectorAll("#fields details > summary").forEach((x) => { if (wasOpen.has(x.textContent)) x.parentElement.open = true; });
    suggested = readSuggestions();
    showSuggestions();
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
    const dollars = (path, raw) => tryParse(path, () => X.parseDollars(raw));
    const us_content = s.dm.us_content.map((r, i) => {
      const p = `dm.us_content.${i}`;
      return {
        classification: tryParse(p, () => parseEccn(r.classification)),
        form: r.form, value: dollars(p, r.value), controlled: r.controlled, at_only: r.at_only,
        integrated_circuit: r.integrated_circuit, memory_circuit: r.memory_circuit,
        encryption_authorization: r.encryption_authorization,
      };
    });
    let total_value = 0;
    if (us_content.length) {
      total_value = dollars("dm.total_value", s.dm.total_value);
      if (total_value === 0) errors["dm.total_value"] = "The total value must be more than zero.";
    }
    const de_minimis = { form: s.dm.form, total_value, us_content };
    for (const f of DM_SPECIAL) de_minimis[f.key] = s.dm[f.key];
    const facts = { us_origin: s.origin.us_origin, from_enc_items: s.origin.from_enc_items, exclusions: s.origin.exclusions.slice(),
      ...s.info };
    const chart = { destination: s.destination, classification: item.classification,
      columns: s.chart.columns.slice(), 
      // A reference to a section other than those two is also a reference.
      refers_to_other_provision: [s.chart.refers_to_any_other_provision, s.chart.refers_to_other_provision].includes("yes"),
      listed_in_footnote_10: s.chart.listed_in_footnote_10 };
    const input = { item, destination: s.destination, transaction: { ...s.transaction }, facts, de_minimis };
    const gpFacts = GP.toFacts(s.gp.facts);
    // Without an activity there is nothing to ask: the page says so.
    const gp = s.gp.activity ? { ...input, activity: s.gp.activity, deemed: s.gp.deemed === "yes",
      // The General Prohibitions read §§ 742.4(a) and 742.6(a) themselves, and ask only about others.
      chart: { ...chart, refers_to_other_provision: s.chart.refers_to_other_provision === "yes" },
      ns_facts: gpFacts.ns, rs_facts: { ...gpFacts.rs, for_items: item.for_items }, russia_facts: { ...s.gp.russia } } : null;
    const leFields = (key, fields) => X.toFields(fields, s.le[key], (f, raw) => dollars(`le.${key}.${f}`, raw));
    const lvs_facts = leFields("lvs", X.LVS_FIELDS), gbs = leFields("gbs", X.GBS_FIELDS), restriction_facts = leFields("facts", X.FACTS);
    const le = s.gp.activity ? { ...chart, activity: s.gp.activity, restriction_facts, lvs_facts, ...gbs } : null;
    if (s.le.other.provision.trim()) {
      const provision = tryParse("le.other.provision", () => X.parseProvision(s.le.other.provision));
      if (le && provision) le.provision = provision;
    }
    return { input, chart, gp, le, errors };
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
    // § 734.3
    a1_in_united_states: "(a)(1) In the United States",
    a2_us_origin: "(a)(2) Of U.S. origin",
    a3_foreign_made_with_controlled_us_content: "(a)(3) Foreign-made, with controlled U.S. content of a matching kind",
    a3_i_no_de_minimis_level: "(a)(3)(i) No de minimis level for that content",
    a3_ii_above_de_minimis: "(a)(3)(ii) Content above the de minimis levels",
    a4_a5_foreign_direct_product: "(a)(4), (a)(5) A Foreign-Direct Product rule applies",
    enc_note_applies: "Note to (a)(4) Made from U.S. encryption items exported under ENC",
    excluded: "(b) An exclusion applies",
    published: "Published (§ 734.7)",
    a5_submitted: "Submitted for publication or presentation (§ 734.7(a)(5))",
    s734_7_b_remains_subject: "Encryption software that remains subject to the EAR (§ 734.7(b))",
    s734_7_c_remains_subject: "Firearm files that remain subject to the EAR (§ 734.7(c))",
    fundamental_research: "Fundamental research, intended to be published (§ 734.8(a))",
    intended_to_be_published: "Intended to be published (§ 734.8(b))",
    patent_information: "Contained in a listed patent document (§ 734.10(a))",
    standards_related_activity: "Released for a standards-related activity, conditions met (§ 734.10(b))",
    b1_eligible_item: "A condition in § 734.10(b)(1) is met",
    b2_published_standard: "A condition in § 734.10(b)(2) is met",
    // § 736.2(b)
    gp1_in_scope: "One: an export of an item subject to the EAR, or a reexport of a U.S.-origin item",
    controlled_for_a_reason: "One and Two: controlled for a reason indicated in its ECCN",
    gp2_in_scope: "Two: a reexport of a foreign-made item subject to the EAR",
    gp2_a_above_de_minimis: "Two: more than a de minimis amount of controlled U.S. content",
    gp3_in_scope: "Three: a reexport or transfer (in-country) of an item subject to the EAR under § 734.9",
    // § 734.9(a)(3)
    informed_by_bis: "BIS has informed the person",
    // §§ 740.3 and 740.4
    eligible_commodity: "An eligible commodity",
    eligible_destination: "An eligible destination",
    net_value: "Net value",
    within_value_limit: "Net value within the LVS value",
    within_annual_limit: "Annual value to the consignee within 12 times the LVS value",
    encryption_part_supporting: "Not an \"EI\" component or spare part of 5A002, or it supports a previously authorized commodity",
    national_security_only: "The Country Chart indicates a requirement for national security reasons only",
    // § 734.4
    a1_high_performance_computer: "(a)(1) Computer above the APP level, with U.S. semiconductors",
    a2_encryption_technology: "(a)(2) Encryption technology with U.S. 5E002 technology",
    a3_advanced_node_equipment: "(a)(3) 3B993.f.1 equipment for advanced-node ICs",
    a4_technology_9e003: "(a)(4) Technology drawn from U.S. 9E003 technology",
    a5_military_commodity_0a919: "(a)(5) \"Military commodity\" with U.S. 0A919.a.1, to D:5",
    a6_i_9x515_or_600_series_a_to_x: "(a)(6)(i) U.S. 9x515 or \"600 series\" .a–.x content, to D:5",
    a6_ii_9x515_or_600_series_y: "(a)(6)(ii) U.S. 9x515 or \"600 series\" .y content, to E:1, E:2, Belarus, China or Russia",
    a8_sme_with_us_ic: "(a)(8) Listed SME with a U.S. integrated circuit, to Macau or D:5",
    a9_footnote5_with_us_ic: "(a)(9) Other 3B item with a U.S. integrated circuit, Footnote 5 or advanced-node end use",
    b_category5_part2_requirements_unmet: "(b) Category 5, Part 2 content that does not meet (b)(1)",
    no_de_minimis_level: "No de minimis level",
    counted_content_value: "Value of the counted U.S. content",
    us_content_share: "Share of the item's value",
    ten_percent_rule_available: "(c) The 10 % rule is available",
    ten_percent_rule: "(c) The 10 % rule excludes the reexport",
    twenty_five_percent_rule_available: "(d) The 25 % rule is available (not E:1 or E:2)",
    twenty_five_percent_rule: "(d) The 25 % rule excludes the reexport",
    bundled_software_needs_own_assessment: "Bundled software must be assessed on its own (notes (3))",
    dm_excluded: "The 10 % or 25 % rule excludes the reexport",
    // § 738.4
    marked_columns: "Columns with an \"X\" for the destination",
    footnote_7_applies: "Footnote 7 (India, RS Column 2) applies",
    footnote_10_applies: "Footnote 10 (Australia, United Kingdom) applies",
  };
  // Variables shown elsewhere in the result, or plumbing.
  const HIDDEN = new Set(["item", "destination", "transaction", "facts", "de_minimis_facts", "grounds",
    "subject_to_ear", "fdp_rules", "no_de_minimis_reasons", "us_content_share", "no_level_reasons",
    "content_in_scope", "excluded_hidden", "a8_status", "exclusion_from_742", "reexport_facts"]);
  const labelFor = (name) => STEP_LABELS[name] || (name.charAt(0).toUpperCase() + name.slice(1).replace(/_/g, " "));

  function valueHtml(v, name) {
    if (v === true) return '<span class="v yes">yes</span>';
    if (v === false) return '<span class="v no">no</span>';
    if (name === "us_content_share" && v != null) return `<span class="v">${pct(rational(v))}</span>`;
    if ((name === "counted_content_value" || name === "net_value") && v != null) return `<span class="v">$${esc(v)}</span>`;
    return "";
  }
  // The trace writes decimals as exact rationals, e.g. "3/10".
  const rational = (v) => {
    const m = /^(-?[\d.]+)\/([\d.]+)$/.exec(String(v));
    return m ? +m[1] / +m[2] : +v;
  };
  const pct = (x) => (Math.round(x * 10000) / 100).toString() + " %";

  function chips(paragraphs) {
    return paragraphs
      .slice()
      .sort()
      .map((h) => `<button type="button" class="pchip" data-para="${esc(h)}">${esc(h.replace(/^§ /, "§ "))}</button>`)
      .join(" ");
  }

  function stepsHtml(steps, inProduct, extraShown) {
    const shown = steps.filter((s) =>
      !s.isFunction && (!HIDDEN.has(s.name) || (extraShown && extraShown.has(s.name))) &&
      (!s.isInput || s.definedByCaller) && !(inProduct && s.name === "met"));
    if (inProduct) shown.sort((a, b) => Number(a.isInput) - Number(b.isInput));
    return "<ul class=\"steps\">" + shown.map((s) => {
      const sub = s.sub ? stepsHtml(s.sub.steps, true) : "";
      const v = s.sub ? valueHtml(s.sub.steps.find((x) => x.name === "met")?.value) : valueHtml(s.value, s.name);
      // For "excluded", show only the paragraphs whose exclusion applied.
      const paras = s.name === "excluded" ? s.fired : s.paragraphs;
      return `<li><span class="sl">${esc(labelFor(s.name))}</span> ${v} ${chips(paras)}${sub}</li>`;
    }).join("") + "</ul>";
  }

  let lastResult = null;
  let typing = 0;

  function renderResult() {
    clearTimeout(typing);
    const { input, chart, gp, le, errors } = buildInput();
    document.querySelectorAll("[data-err]").forEach((el) => (el.textContent = ""));
    for (const [p, m] of Object.entries(errors)) {
      const el = document.querySelector(`[data-err="${CSS.escape(p)}"]`);
      if (el) el.textContent = m;
    }
    const out = $("#result");
    if (Object.keys(errors).length) {
      out.innerHTML = `<div class="verdict pending"><h2>Fix the highlighted fields</h2><p>The model runs once every ECCN, amount and provision is readable.</p></div>`;
      lastResult = null;
      return;
    }
    // The same facts as for the General Prohibitions, so the two answers agree.
    const r = E.evaluate(gp || input);
    if (r.error) {
      out.innerHTML = `<div class="verdict error"><h2>The model could not run</h2><p>${esc(r.error)}</p></div>`;
      return;
    }
    const trace = JSON.parse(r.trace);
    const cr = E.chart(chart);
    const gr = gp ? E.generalProhibitions(gp) : null;
    lastResult = { input, result: r, chartInput: chart, chart: cr, gpInput: gp, gp: gr, leInput: le, le: {} };
    const leHtml = exceptionsResultHtml(le, r.subject_to_ear, lastResult.le);
    const x = window.TraceExplain.explainItem(trace, KNOWN);
    // § 734.9(a)(3) is a test of the § 734.9 scope itself, not a rule with a scope of its own.
    const rules = [...x.rules, { title: "§ 734.9(a)(3)", label: "§ 734.9(a)(3) Informed by BIS",
      applies: r.fdp_rules.includes("IsInformed"), steps: x.fdpSteps.filter((st) => st.name === "informed_by_bis") }];
    const step = (name) => x.steps.find((st) => st.name === name);
    const groundsHtml = r.grounds.map((g) => `<li>${esc(GROUNDS[g][1])} ${chips([GROUNDS[g][0]])}</li>`).join("");
    const firedExcl = (step("excluded") || {}).fired || [];
    let head;
    if (r.subject_to_ear) {
      head = `<div class="verdict yes"><h2>Subject to the EAR</h2>
        <p>Because, under § 734.3(a):</p><ul>${groundsHtml}</ul>
        ${r.fdp_rules.length ? `<p>Under § 734.9, these apply: ${rules.filter((y) => y.applies).map((y) => `<a href="#${anchorId(y.title)}" data-goto="${esc(y.title)}">${esc(y.label || y.title)}</a>`).join("; ")}.</p>` : ""}</div>`;
    } else if (r.grounds.length && r.excluded) {
      head = `<div class="verdict no"><h2>Not subject to the EAR: excluded by § 734.3(b)</h2>
        <p>The item would otherwise be subject to the EAR, because:</p><ul>${groundsHtml}</ul>
        <p>But this exclusion takes it out: ${chips(firedExcl)}</p></div>`;
    } else {
      head = `<div class="verdict no"><h2>Not subject to the EAR under the modelled rules</h2>
        <p>No ground in § 734.3(a) is met. This does not cover the 50 percent ownership sentences
          of § 734.9(e) and (g), which are stayed until January 10, 2027 and not applied here.</p></div>`;
    }
    // What § 734.4(a)(8) did: the model's own finding.
    const a8 = GP.A8[r.a8_status] ? `<p class="note">${GP.A8[r.a8_status]} ${chips(["§ 734.4(a)(8)"])}</p>` : "";
    const bundled = r.bundled_software_needs_own_assessment
      ? `<p class="note">The commodity is excluded, but bundled U.S.-origin software that is neither AT-only nor EAR99 must be assessed on its own ${chips(["§ 734.4(c)(1) Note (3)"])}.</p>` : "";
    // "excluded" in § 734.4 means the de minimis rules exclude the reexport.
    const dmSteps = (x.deMinimis ? x.deMinimis.steps : [])
      .map((st) => (st.name === "excluded" ? { ...st, name: "dm_excluded" } : st));
    const dmApplies = step("a3_foreign_made_with_controlled_us_content")?.value === true;
    const dmCard = dmApplies ? `
      <details class="rule ${r.grounds.some((g) => g === "NoDeMinimisLevel" || g === "AboveDeMinimis") ? "met" : ""}" open>
        <summary><span class="dot"></span>§ 734.4 De minimis U.S. content <span class="rv">counted share ${pct(r.us_content_share)}</span></summary>
        ${stepsHtml(dmSteps, false, new Set(["us_content_share"]))}
      </details>`
      : `<p class="small">No controlled U.S. content of a kind that matches the item, so § 734.3(a)(3) and § 734.4 do not come into play.</p>`;
    const cards = rules.map((y) => `
      <details class="rule ${y.applies ? "met" : ""}"${y.applies ? " open" : ""}>
        <summary><span class="dot"></span>${esc(y.label || y.title)} <span class="rv">${y.applies ? "applies" : "does not apply"}</span></summary>
        ${stepsHtml(y.steps, false)}
      </details>`).join("");
    out.innerHTML = retiredHtml() + entryWarningsHtml() + beforeEntityListHtml() + beforeFootnote3Html() + beforeA8Html() + head + a8 + bundled + `
      <h3>General Prohibitions (§ 736.2(b))</h3>${gpResultHtml(input, gr)}
      <h3>License Exceptions (part 740)</h3>${leHtml}
      <h3>License requirement under the Commerce Country Chart (§ 738.4)</h3>${chartResultHtml(chart, cr, r.subject_to_ear)}
      <h3>Why it is or is not subject to the EAR</h3>` + `
      <p class="caveat">Applied to your answers on the left, which the model takes as given. Click a § to read its text.</p>
      <h3>§ 734.3: grounds and exclusions</h3>
      <div class="rule met-none">${stepsHtml(x.steps, false)}</div>
      <h3>§ 734.4: de minimis</h3>${dmCard}
      <h3>§ 734.9: Foreign-Direct Product rules</h3>${cards}
      <div class="quote-pop" id="quote-pop" hidden></div>
      <p class="small">Not modelled: the 50 percent ownership sentences of § 734.9(e) and (g)
        (stayed until January 10, 2027),
        and supplement no. 2 to part 734 (how to value content and decide what is "controlled"), which you apply yourself.
        For licensing, this page runs General Prohibitions One to Three, part of Six, the Commerce Country Chart and the license
        requirements in §§ 738.3(a)(1), 742.4(a), 742.6(a) and 746.8(a)(1) to (a)(3), and checks License Exceptions LVS and GBS in part. It checks any
        other License Exception against § 740.2 only, if you name it. It does not check General Prohibitions Four, Five and Seven to Ten,
        the rest of Six and of part 746, or the Commerce Control List (part 774), which are not modelled. So no result here means that no license is required, or that a License Exception is available.</p>
      <p class="small"><button type="button" class="link" id="dl-trace">Download the full execution trace (JSON)</button></p>`;
  }

  // What § 746.8(a)(1) to (a)(3) require, by the model's own answer. Finding none
  // is never "no license required": (a)(4) to (a)(8) are not modelled.
  function russiaHtml(gr) {
    const label = (r) => { const [cite, text] = GP.RUSSIA_REQUIREMENTS[r] || [null, r]; return `${esc(text)} ${cite ? chips([cite]) : ""}`; };
    const lifted = gr.russia_excluded.length ? `<p>An exclusion lifted these, on your answers:</p><ul>${gr.russia_excluded.map((x) => {
      const [cite, text] = GP.RUSSIA_EXCLUSIONS[x.exclusion] || [null, x.exclusion];
      return `<li>${label(x.requirement)}, by the exclusion for ${esc(text)} ${cite ? chips([cite]) : ""}</li>`;
    }).join("")}</ul>
      ${[...new Set(gr.russia_excluded.map((x) => (GP.RUSSIA_EXCLUSIONS[x.exclusion] || [])[2]).filter(Boolean))].map((t) => `<p>${esc(t)}</p>`).join("")}
      <p>If one of those answers is wrong, a license may be required. The exclusion lifts requirements of § 746.8 only.</p>` : "";
    const notes = (gr.russia_coalition_exclusion_not_determined ? `<p>${GP.RUSSIA_NOTES.notDetermined} ${chips(["§ 746.8(a)(12)(iii)"])}</p>` : "") +
      (gr.russia_a_1_despite_coalition_exclusion ? `<p>${GP.RUSSIA_NOTES.a1DespiteCoalition}
        <a href="#" data-tab-link="questions">Questions for legal review</a></p>` : "");
    const rest = `§ 746.8(a)(4) to (a)(8), other sections of part 746 and part 744 can also require a license, and are not modelled.`;
    return gr.russia_requirements.length
      ? `<div class="verdict yes"><h2>§ 746.8(a)(1) to (a)(3), Russia and Belarus: license required</h2>
          <ul>${[...gr.russia_requirements].map((r) => `<li>${label(r)}</li>`).join("")}</ul>
          <p>§ 746.8(c) limits which License Exceptions can overcome these. It is not modelled.</p>${notes}${lifted}<p>${rest}</p></div>`
      : `<div class="verdict no"><h2>§ 746.8(a)(1) to (a)(3), Russia and Belarus: no requirement found on your answers</h2>
          <p>${gr.subject_to_ear ? "" : "They reach only items subject to the EAR. "}That is not the same as "no license required". ${rest}</p>${lifted}</div>`;
  }

  // The ten answers, with what §§ 742.4(a) and 742.6(a) require above them:
  // General Prohibition One does not name transfers (in-country), so a
  // requirement can stand although no prohibition modelled here applies.
  function gpResultHtml(input, gr) {
    if (!gr) {
      return `<div class="verdict pending"><h2>Not run: choose the kind of transaction</h2>
        <p>Say in section 8 whether it is an export, a reexport or a transfer (in-country).</p></div>`;
    }
    if (gr.error) return `<div class="verdict error"><h2>The General Prohibitions could not be run</h2><p>${esc(gr.error)}</p></div>`;
    const reqs = (names) => "<ul>" + names.map((n) => {
      const [cite, label] = GP.REQUIREMENTS[n] || [null, n];
      return `<li>${esc(label)} ${cite ? chips([cite]) : ""}</li>`;
    }).join("") + "</ul>";
    const found = [...gr.ns_requirements, ...gr.rs_requirements];
    const hk = [...gr.ns_hong_kong_not_determined, ...gr.rs_hong_kong_not_determined];
    // The model's own finding. Its license requirement is in part 744, so say so in the box itself.
    const see744 = gr.subject_under_734_4_a_9_or_734_9_e_3
      ? `<p><strong>Check § 744.11 for a license requirement: it is not modelled.</strong> The item is subject to the EAR under § 734.4(a)(9) or
          § 734.9(e)(3), so § 742.6(a)(11) does not apply and refers to § 744.11 instead ${chips(["§ 742.6(a)(11)"])}.</p>` : "";
    const reading = gr.a_8_exclusion_undone_by_other_ground
      ? `<p>${GP.A8_READING} ${chips(["§ 742.4(a)(4)(ii)(B)", "§ 742.6(a)(6)(i)(A)(2)(ii)"])}
          <a href="#" data-tab-link="questions">Questions for legal review</a></p>` : "";
    const box = found.length
      ? `<div class="verdict yes"><h2>§§ 742.4(a) and 742.6(a): license required, unless a License Exception applies</h2>
          <p>These stand whichever prohibition below applies, and even if none does:</p>${reqs(found)}${see744}${reading}</div>`
      : `<div class="verdict no"><h2>§§ 742.4(a) and 742.6(a): no requirement found on your answers</h2>
          <p>${gr.subject_to_ear ? "" : "They reach only items subject to the EAR. "}That is not the same as "no license required": other reasons
            for control and other parts of the EAR are outside them.</p>${see744}${reading}</div>`;

    const s = state;
    const blank = [
      ...(input.item.for_items.length ? [] : ["<strong>what the item is \"for\"</strong> (section 1)"]),
      ...(s.chart.columns.length ? [] : ["Country Chart columns (section 7; an EAR99 item has none)"]),
      // An EAR99 item has no entry to refer anywhere.
      ...(s.chart.refers_to_other_provision || !input.item.classification ? [] : ["whether the ECCN's entry refers you to a section other than § 742.4(a) or § 742.6(a) (section 7)"]),
      ...(s.gp.deemed ? [] : ["deemed export or reexport"]),
    ];
    // Which facts can matter is the model's answer, for the ECCN as entered.
    const facts = GP.blanks(s.gp.facts, E.factsThatMatter({ classification: input.item.classification,
      destination: input.destination, activity: s.gp.activity, deemed: s.gp.deemed }));
    blank.push(...facts.groups.map((g) => `${esc(g.title)}:<ul>${g.labels.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`));
    const othersHtml = facts.others ? `<p>For the ECCN exactly as you entered it, this destination and this kind of transaction, the other
      blank questions in section 8 (${facts.others}) change nothing in §§ 742.4(a) and 742.6(a) as modelled. If the item is in a more specific
      paragraph of the ECCN, enter that paragraph: other questions can then matter. This does not mean that no license is required.</p>` : "";
    const blankHtml = blank.length || facts.others ? `<div class="note" id="gp-blanks">${blank.length
      ? `<strong>Blank answers count as "no", which can hide a license requirement.</strong>
        These can matter here:<ul>${blank.map((b) => `<li>${b}</li>`).join("")}</ul>` : ""}${othersHtml}</div>` : "";

    const open = [];
    if (hk.length) open.push(`These would also require a license if Hong Kong is to be treated as China, which the model does not decide:${reqs(hk)}`);
    if (gr.license_to_all_destinations) open.push(`The item is in the list of ECCNs that need a license for all destinations ${chips(["§ 738.3(a)(1)"])}.`);
    if (gr.ccl_requirement_not_in_742_6) open.push(`The Commerce Control List states a regional stability requirement for this item and destination that § 742.6(a) does not ${chips(["§ 736.2(b)(1)(ii)"])}. The model does not apply it.`);
    if (gr.uncoded_chart_footnotes.length) open.push(`The destination's chart row has footnotes that the model does not apply: ${[...gr.uncoded_chart_footnotes].join(", ")}. They are quoted under the chart below.`);
    if (gr.general_order_6_to_check) open.push("General Order No. 6 (supplement no. 1 to part 736) may authorize this deemed export or reexport. It is not modelled.");
    if (gr.fdp_rules.length) open.push("§ 734.9 catches the item. Each of its rules has its own license requirement, most of them in parts that are not modelled.");
    const openHtml = open.length ? `<ul class="footnotes">${open.map((x) => `<li>${x}</li>`).join("")}</ul>` : "";

    const routes = [...E.exceptionRoutes];
    const rows = [...gr.prohibitions].map((o, i) => {
      const [n, name, cite] = GP.PROHIBITIONS[i];
      return `<tr><th scope="row">${n}</th><td>${name ? esc(name) + " " + chips([cite]) : ""}</td><td class="${esc(o)}">${esc(GP.OUTCOMES[o] || o)}</td><td>${esc(X.ROUTES[routes[i]] || routes[i])}</td></tr>`;
    }).join("");
    const shown = ["gp1_in_scope", "controlled_for_a_reason", "gp2_in_scope", "gp2_a_above_de_minimis", "gp3_in_scope"];
    const steps = window.TraceExplain.explainScope(JSON.parse(gr.trace), KNOWN, "GeneralProhibitions").steps.filter((st) => shown.includes(st.name));
    return box + russiaHtml(gr) + blankHtml + `
      <div class="scroll"><table class="gps"><caption>The ten General Prohibitions</caption>
        <thead><tr><th scope="col" colspan="2">Prohibition</th><th scope="col">Answer</th><th scope="col">License Exception that can overcome it ${chips(["§ 740.1(a)"])}</th></tr></thead>
        <tbody>${rows}</tbody></table></div>
      <p class="small">"Applies" means that a license is needed unless a License Exception or other authorization overcomes the
        prohibition. The answers do not count any License Exception; the section below checks some of them, in part. "Not modelled" never means "no license required": Four to Ten turn on embargoes, end
        users, end uses and denial orders, among others, which you must check. Of those, the model reads only part of Six: it applies where
        § 746.8(a)(1) to (a)(3) require a license to Russia, Belarus or the temporarily occupied Crimea region of Ukraine.</p>` + openHtml +
      `<details class="rule"><summary><span class="dot"></span>How the model read One to Three</summary>${stepsHtml(steps, false)}</details>`;
  }

  // LVS and GBS, another provision if the user names one (against § 740.2 alone),
  // and a reminder that part 740 has others. Nothing here changes an
  // answer above. `ran` receives each result, for the trace download.
  function exceptionsResultHtml(le, subject, ran) {
    const others = `<div class="verdict pending"><h2>Every other License Exception: not modelled</h2>
      <p>Part 740 has others, and one of them may apply. This page checks only LVS and GBS against their own terms. If you name
        another provision in section 9, it checks that one against § 740.2 only.</p></div>`;
    if (!le) {
      return `<div class="verdict pending"><h2>License Exceptions: not run. Choose the kind of transaction</h2>
        <p>Say in section 8 whether it is an export, a reexport or a transfer (in-country).</p></div>` + others;
    }
    const s = state;
    const shown = [], couldBar = new Map();
    const other = le.provision && { key: "other", name: X.formatProvision(le.provision), cite: "§ 740.2", fields: X.OTHER_FIELDS,
      provision: le.provision };
    const html = [...X.EXCEPTIONS, ...(other ? [other] : [])].map((x) => {
      const isOther = x === other;
      const box = (cls, title, body) => `<div class="verdict ${cls}" id="le-${x.key}"><h2>${esc(x.name)}${isOther ? "" : ` (${esc(x.cite)})`}: ${esc(title)}</h2>${body}</div>`;
      const missing = X.missing(x.fields, s.le[x.key]);
      if (missing.length) {
        return box("pending", "not run", `<p>Section 9 still needs answers to:</p><ul>${missing.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`);
      }
      if (isOther && s.le.other.exact !== "yes") {
        return box("pending", "not run", `<p>Enter the exact paragraph that authorizes the transaction. Some restrictions allow only certain
          paragraphs, so a provision given less exactly can look barred when the paragraph itself is not.</p>`);
      }
      const r = isOther ? E.restrictionsOn(le) : E[x.key](le);
      if (r.error) return box("error", "the model could not run", `<p>${esc(r.error)}</p>`);
      ran[x.key] = r;
      shown.push(x.name);
      const restrictions = [...r.restrictions], unmet = [...(r.unmet_terms || [])];
      const pairs = E.restrictionFactsThatMatter({ provision: x.provision, classification: le.classification,
        destination: le.destination, activity: le.activity });
      const b = X.blanks(s.le.facts, pairs, restrictions);
      for (const c of b.couldBar) {
        const m = couldBar.get(c.label) || {};
        for (const q of c.restrictions) (m[q] = m[q] || []).push(x.name);
        couldBar.set(c.label, m);
      }
      const item = ([cite, label], blanks) => `<li>${esc(label)} ${chips([cite])}${blanks
        ? `<br><span class="small">This bar can rest on a blank answer: ${blanks.map(esc).join("; ")}.</span>` : ""}</li>`;
      const reasons = [...unmet.map((t) => item(X.TERMS[x.key][t] || [x.cite, t])),
        ...restrictions.map((q) => item(X.RESTRICTIONS[q] || ["§ 740.2(a)", q], b.onBars[q]))];
      const body = r.availability === "NotAvailable"
        ? (!unmet.length && restrictions.every((q) => b.onBars[q]) ? "<p><strong>Every reason can rest on a blank answer. Answer those first.</strong></p>" : "") +
          `<p>Because:</p><ul>${reasons.join("")}</ul>` +
          (isOther ? `<p class="small">If a paragraph below ${esc(x.name)} authorizes the transaction, enter that one: the restriction may allow it.
            Its own terms were not checked either way.</p>` : "")
        : isOther ? `<p>The model found no bar in § 740.2, but it <strong>cannot say that ${esc(x.name)} is available</strong>. It did not check
            that this provision exists or that its own terms are met. Nor does it check whether a General Prohibition bars it
            ${chips(["§ 740.2(a)(2)"])}, or parts 744 and 746 beyond what you answered.</p>`
        : `<p>The model found no unmet term and no bar, but it <strong>cannot say that ${esc(x.name)} is available</strong>. It does not
            check whether a General Prohibition bars it ${chips(["§ 740.2(a)(2)"])}, or parts 744 and 746 beyond what you answered.</p>`;
      const chart = x.key === "gbs" ? `<p class="small">What it read from the Country Chart: ${esc(chartRead(r))}. "National security reasons
          only" is read from the chart's columns and footnotes 7 and 10 alone (question 82 of the
          <a href="#" data-tab-link="questions">questions for legal review</a>). So a requirement found elsewhere on this page, such as one for
          regional stability under § 742.6(a), does not count against GBS here, although it might in law.</p>` : "";
      const title = isOther && r.availability === "NotAvailable" ? X.BARRED : X.AVAILABILITY[r.availability] || r.availability;
      const cls = r.availability === "NotAvailable" ? "no" : "pending";
      if (isOther) return box(cls, title, body);
      const names = ["eligible_commodity", "eligible_destination", "net_value", "within_value_limit", "within_annual_limit",
        "encryption_part_supporting", "national_security_only"];
      const steps = window.TraceExplain.explainScope(JSON.parse(r.trace), KNOWN, x.name).steps.filter((st) => names.includes(st.name));
      return box(cls, title, body + chart) +
        `<details class="rule"><summary><span class="dot"></span>How the model read ${esc(x.cite)}</summary>${stepsHtml(steps, false)}</details>`;
    }).join("");

    const blank = [];
    if (shown.length && !s.chart.columns.length) blank.push("<li>Country Chart columns (section 7; an EAR99 item has none)</li>");
    for (const [label, byRestriction] of couldBar) {
      const bars = Object.entries(byRestriction).map(([q, names]) => chips([(X.RESTRICTIONS[q] || ["§ 740.2(a)"])[0]]) +
        (names.length < shown.length ? ` (${esc(names.join(", "))} only)` : "")).join(" ");
      blank.push(`<li>${esc(label)}: ${bars}</li>`);
    }
    const blankHtml = blank.length ? `<div class="note" id="le-blanks"><strong>Blank answers count as "no", which can hide a bar.</strong>
      These can matter, each to the paragraph named:<ul>${blank.join("")}</ul></div>` : "";
    return (subject ? "" : `<p class="small">The item is not subject to the EAR under the modelled rules; License Exceptions matter only for items that are.</p>`) +
      html + others + blankHtml;
  }

  // What GBS read from the Country Chart, in words.
  function chartRead(r) {
    const grounds = [...r.chart_grounds].map((g) => (g.column ? columnName(g.column) : `footnote ${g.footnote}`)).join(", ");
    return {
      LicenseRequired: `a license requirement (${grounds})`,
      NoChartRequirement: "no requirement",
      NoChartRequirementButSeeOtherProvision: "no requirement, but the ECCN refers to another provision",
      CrossReference: "no cells for this destination, only a reference to other parts",
      NotOnChart: "no row for this destination",
    }[r.chart_outcome] || r.chart_outcome;
  }

  // What the entry says that no answer in the form can carry.
  function entryWarningsHtml() {
    if (!suggested || !suggested.warnings.length) return "";
    return `<div class="note" id="entry-warnings"><strong>Before you rely on this, read the text of the entry in section 7.</strong>
      ${suggested.warnings.map((w) => `<p>${w}</p>`).join("")}</div>`;
  }

  // An older link ticked an exclusion that the model now works out from facts.
  // The answer below does not count it, so say so until the user has dealt with it.
  function retiredHtml() {
    if (!state.retired.length) return "";
    return `<div class="verdict pending" role="alert"><h2>This link needs new answers</h2>
      <p>It was made with an older version of the form and ticked: <strong>${state.retired.map((k) => esc(RETIRED[k])).join("; ")}</strong>.
        The model now works this out from facts, which the link does not hold, so <strong>the result below does not count it</strong>.
        Answer the questions in section 6 of the form.</p>
      <p><button type="button" class="link" id="retired-done">I have answered them</button></p></div>`;
  }

  // The same for § 734.9(g), which the form asks about since a later version.
  function beforeFootnote3Html() {
    if (!state.beforeFootnote3) return "";
    return `<div class="verdict pending" role="alert"><h2>This link needs new answers</h2>
      <p>It was made before the form asked about entities with a footnote 3 designation on the Entity List, § 734.9(g).
        <strong>The result below counts those questions as "no"</strong>, which can hide that the item is subject to the EAR.
        Answer them in section 5 of the form.</p>
      <p><button type="button" class="link" id="footnote3-done">I have answered them</button></p></div>`;
  }

  // A link made before the form asked about § 734.9(e). Its answers do not cover
  // that paragraph, so say so until the user has dealt with it.
  function beforeEntityListHtml() {
    if (!state.beforeEntityList) return "";
    return `<div class="verdict pending" role="alert"><h2>This link needs new answers</h2>
      <p>It was made before the form asked about the Entity List rules, § 734.9(e). <strong>The result below counts those
        questions as "no"</strong>, which can hide that the item is subject to the EAR. Answer them in section 5 of the form.
        The model now also works out whether § 734.4(a)(9) or § 734.9(e)(3) applies, which section 8 used to ask; any answer in the
        link is not used.</p>
      <p><button type="button" class="link" id="entity-list-done">I have answered them</button></p></div>`;
  }

  // A link made when the form asked whether the item is excluded for § 734.4(a)(8),
  // and answered "yes".
  function beforeA8Html() {
    if (!state.beforeA8) return "";
    return `<div class="verdict pending" role="alert"><h2>This link needs new answers</h2>
      <p>It was made with an older version of the form and ticked: <strong>excluded from the license requirement in § 742.4(a)(4) or
        § 742.6(a)(6)</strong>, for § 734.4(a)(8). The model now works this out from the kind of transaction and the facts about the
        reexporting entity, so <strong>the result below does not use that answer</strong>. Check those questions in section 8 of the form.</p>
      <p><button type="button" class="link" id="a8-done">I have checked them</button></p></div>`;
  }

  // A footnote's text, as quoted in the generated chart module ("7 Note that ...").
  function footnoteText(n) {
    for (const d of LAW.docs) for (const b of d.blocks) for (const t of b.notes || []) {
      const m = /^(\d+) ([\s\S]*)$/.exec(t);
      if (m && +m[1] === n && /Country Chart/.test(d.title)) return m[2];
    }
    return null;
  }
  const footnoteHeading = (n) => `§ Supp. 1 to Part 738, footnote ${n}`;

  function chartResultHtml(input, cr, subject) {
    if (cr.error) return `<div class="verdict error"><h2>The chart could not be read</h2><p>${esc(cr.error)}</p></div>`;
    const dest = input.destination === "OtherCountry" ? "this destination" : esc(countryName(input.destination));
    const P = (...h) => chips(h);
    let box;
    if (cr.outcome === "LicenseRequired") {
      const items = cr.grounds.map((g) => g.column
        ? `<li>an "X" in ${esc(columnName(g.column))} for ${dest} ${P("§ 738.3(d)", "§ 738.4(a)(2)(ii)(A)")}</li>`
        : `<li>footnote ${g.footnote} to the chart ${P(footnoteHeading(g.footnote))}</li>`).join("");
      box = `<div class="verdict yes"><h2>The chart requires a license, unless a License Exception applies</h2>
        <p>Each of these must be overcome by a License Exception. This page checks License Exceptions only in part (above):</p><ul>${items}</ul></div>`;
    } else if (cr.outcome === "CrossReference") {
      const where = cr.cross_reference === "SeePart746" ? "part 746" : "§§ 742.19 and 746.4";
      box = `<div class="verdict pending"><h2>The chart does not answer this for ${dest}</h2>
        <p>Its row has no cells, only a reference: "See ${esc(where)} of the EAR to determine whether a license is required". That part is not modelled.</p></div>`;
    } else if (cr.outcome === "NotOnChart" && input.destination !== "OtherCountry") {
      box = `<div class="verdict pending"><h2>The chart does not answer this for ${dest}</h2>
        <p>It has no row for this destination, and the model does not decide whether another row applies ${P("§ 738.3(b)")}.
          That is not the same as "no license required".</p></div>`;
    } else if (cr.outcome === "NotOnChart") {
      box = `<div class="verdict pending"><h2>${dest.charAt(0).toUpperCase() + dest.slice(1)} is not a row of the chart</h2>
        <p>A territory, possession, dependency or department takes the row of its country ${P("§ 738.3(b)")}. Choose that country as the destination.</p></div>`;
    } else if (!input.columns.length) {
      box = `<div class="verdict pending"><h2>No column identifiers entered</h2>
        <p>${suggested && suggested.chart === "Read" && !suggested.fields.columns.value.length
          ? `The item's entry names no column for its paragraph, so the chart does not answer this. That is not the same as "no license required": read the entry in section 7.`
          : "Tick the item's Country Chart columns in section 7 to read the chart. An EAR99 item has none, and the chart does not apply to it."}</p></div>`;
    } else {
      const other = cr.outcome === "NoChartRequirementButSeeOtherProvision";
      const unanswered = !other && !state.chart.refers_to_any_other_provision;
      box = `<div class="verdict no"><h2>No "X" for these columns and ${dest}</h2>
        <p>The chart does not require a license ${P("§ 738.4(a)(2)(ii)(B)")}. That is not the same as "no license required":
          the text adds "Provided that General Prohibitions Four through Ten do not apply" (part 736, not modelled)${other
            ? `, and the ECCN refers you to another section of the EAR, which you must check ${P("§ 738.4(a)(1)")}` : ""}.</p>${unanswered
            ? `<p>Section 7 does not say whether the ECCN's entry refers you to another section of the EAR. If it does, a license may be required under that section ${P("§ 738.4(a)(1)")}.</p>` : ""}</div>`;
    }
    const notes = cr.footnotes_to_check.filter((n) => !cr.grounds.some((g) => g.footnote === n));
    const notesHtml = notes.length ? `<p>Footnotes on the row for ${dest}, which this page does not apply:</p><ul class="footnotes">` +
      notes.map((n) => {
        const t = footnoteText(n);
        return `<li><strong>${n}</strong> ${t ? esc(t) : ""}${PARAS.has(footnoteHeading(n)) ? " " + P(footnoteHeading(n)) : ""}</li>`;
      }).join("") + "</ul>" : "";
    const steps = window.TraceExplain.explainScope(JSON.parse(cr.trace), KNOWN, "CountryChart").steps
      .filter((st) => ["marked_columns", "footnote_7_applies", "footnote_10_applies"].includes(st.name));
    const marked = cr.marked_columns.length ? cr.marked_columns.map(columnName).join(", ") : "none";
    return (subject ? "" : `<p class="small">The item is not subject to the EAR under the modelled rules above; the chart matters only for items that are.</p>`) +
      box + `<p class="small">Outside the chart, § 738.3(a)(1) lists ECCNs that need a license for all destinations
        ${P("§ 738.3(a)(1)")}. General Prohibition One, above, counts them.</p>` + notesHtml +
      `<details class="rule"><summary><span class="dot"></span>How the model read the chart <span class="rv">marked: ${esc(marked)}</span></summary>
        ${stepsHtml(steps, false, new Set(["marked_columns"]))}</details>`;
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
      <p>An executable reading of parts of the Export Administration Regulations: 15 CFR § 734.3 (items
        subject to the EAR), §§ 734.7, 734.8 and 734.10 (published information, fundamental research, patents and
        standards), § 734.4 (de minimis U.S. content), § 734.9 (the Foreign-Direct Product rules),
        § 736.2(b)(1) to (3) (General Prohibitions One to Three) and part of (b)(6) (Six), §§ 738.3 and 738.4 with the Commerce Country Chart, and the
        license requirements in §§ 742.4(a), 742.6(a) and 746.8(a)(1) to (a)(3), and License Exceptions LVS (§ 740.3) and GBS (§ 740.4) with the
        restrictions of § 740.2. It answers four questions: given the facts you supply about
        an item, is it "subject to the EAR", on which grounds, and does an exclusion in § 734.3(b) take it out? Given
        the item's Country Chart columns, does the chart require a license to the destination? And do General Prohibitions One
        to Three and Six apply, and do §§ 742.4(a), 742.6(a) and 746.8(a)(1) to (a)(3) require a license? And does an unmet term or a restriction make LVS or GBS
        unavailable? Of § 734.9,
        paragraphs (a)(3) and (b) to (k) are modelled, but not the 50 percent ownership sentences of (e) and (g), which are
        stayed until January 10, 2027. The page does not say whether a license is
        needed in the end: General Prohibitions Four, Five and Seven to Ten, and most of Six, are not modelled. It never says that a License Exception is available,
        and it checks the own terms of no exception but LVS and GBS. Any other
        provision of part 740 that you name is checked against § 740.2 only.</p>
      <p>The rules are written in <a href="https://catala-lang.org/">Catala</a>, a language designed for translating
        legislation into code paragraph by paragraph. The same Catala code is compiled to JavaScript for this page, so
        everything runs in your browser. Nothing you enter leaves your computer.</p>
      <h2>What it does not decide</h2>
      <p>Classification, the Country Chart columns it gives, "direct product" lineage, "knowledge", Entity List
        status, what an ECCN entry says about LVS and GBS, whether U.S. content is "controlled" and what it is worth, and the facts behind an exclusion are judgment calls. They are inputs you
        supply, never computed. For de minimis the model only does the arithmetic. The answer is only as good as the
        inputs.</p>
      <p>For six fields about the item's entry on the Commerce Control List, the page suggests a value that a program read from the entry's text
        (eCFR as of ${esc(CCL.ecfr_date)}). Where it could not read the entry reliably, it leaves the fields blank and says so. Check each
        suggestion against the text shown beside it. No suggestion, and no blank, means "no license required".</p>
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
      const b = blankState();
      const next = { ...b, ...s, origin: { ...b.origin, ...(s.origin || {}) }, dm: { ...b.dm, ...(s.dm || {}) },
        chart: { ...b.chart, ...(s.chart || {}) }, transaction: { ...b.transaction, ...(s.transaction || {}) } };
      next.info = Object.fromEntries(FACT_GROUPS.map((g) => [g.key, { ...b.info[g.key], ...((s.info || {})[g.key] || {}) }]));
      const sg = s.gp || {};
      next.gp = { ...b.gp, ...sg, facts: GP.readFacts(sg.facts), russia: GP.readRussia(sg.russia, [...E.countries], [...E.civilEndUsers]) };
      next.le = X.readAnswers(s.le);
      // Older links hold a tick box here: ticked is "yes", and unticked is not an answer.
      const was = next.chart.refers_to_other_provision;
      next.chart.refers_to_other_provision = was === true ? "yes" : ["yes", "no"].includes(was) ? was : "";
      const any = next.chart.refers_to_any_other_provision;
      next.chart.refers_to_any_other_provision = was === true ? "yes" : ["yes", "no"].includes(any) ? any : "";
      const isRetired = (k) => Object.hasOwn(RETIRED, k) && !E.exclusions.includes(k);
      next.retired = [...new Set([...(s.retired || []), ...next.origin.exclusions])].filter(isRetired);
      next.beforeEntityList = Boolean(s.beforeEntityList) || !Object.hasOwn(s.transaction || {}, "known_footnote1_party");
      next.beforeFootnote3 = Boolean(s.beforeFootnote3) || !Object.hasOwn(s.transaction || {}, "known_footnote3_party");
      next.beforeA8 = Boolean(s.beforeA8) || next.dm[OLD_A8_EXCLUSION] === true;
      delete next.dm[OLD_A8_EXCLUSION];
      next.origin.exclusions = next.origin.exclusions.filter((k) => !isRetired(k));
      state = next;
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
      // The example's own answers stay; the blanks get the suggestions.
      const s = readSuggestions();
      for (const f of S.FIELDS) if (s && S.isBlank(getPath(f.path)) && s.fields[f.key].value !== null) setPath(f.path, s.fields[f.key].value);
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
      const col = e.target.dataset.col;
      if (col) {
        const list = state.chart.columns;
        if (e.target.checked && !list.includes(col)) list.push(col);
        if (!e.target.checked) list.splice(list.indexOf(col), 1);
        // Keep the chart's column order, so results list grounds in that order.
        list.sort((a, b) => E.chartColumns.indexOf(a) - E.chartColumns.indexOf(b));
        showSuggestions();
        renderResult();
        return;
      }
      const ex = e.target.dataset.excl;
      if (ex) {
        const list = state.origin.exclusions;
        if (e.target.checked && !list.includes(ex)) list.push(ex);
        if (!e.target.checked) list.splice(list.indexOf(ex), 1);
        renderResult();
        return;
      }
      if (e.target.dataset.list) {
        const list = getPath(e.target.dataset.list);
        if (e.target.checked && !list.includes(e.target.value)) list.push(e.target.value);
        if (!e.target.checked) list.splice(list.indexOf(e.target.value), 1);
        renderResult();
        return;
      }
      const p = e.target.dataset.path;
      if (!p) return;
      setPath(p, e.target.type === "checkbox" ? e.target.checked : e.target.value);
      if (p === "destination") renderForm();   // its Country Groups are shown
      if (p === "item.classification") eccnChanged();
      else if (S.FIELDS.some((f) => f.path === p)) showSuggestions();
      // A run takes about 0.1 s, so while text is typed, wait for a pause.
      clearTimeout(typing);
      if (e.target.type === "text") typing = setTimeout(renderResult, 200);
      else renderResult();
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
      if (t.dataset.showEntry) {
        $("#ccl-entry").scrollIntoView({ block: "start" });
        return;
      }
      if (t.dataset.suggest) {
        const f = S.FIELDS.find((x) => x.key === t.dataset.suggest);
        setSuggested(f, suggested.fields[f.key].value);
        showSuggestions();
        renderResult();
        return;
      }
      if (t.dataset.remove) {
        getPath(t.dataset.remove).splice(+t.dataset.index, 1);
      } else if (t.dataset.addTech) {
        state.lineage[t.dataset.addTech].push(blankTech());
      } else if (t.dataset.removeTech) {
        state.lineage[t.dataset.removeTech].splice(+t.dataset.index, 1);
      } else if (t.dataset.addContent) {
        state.dm.us_content.push(blankContent());
      } else if (t.dataset.removeContent) {
        state.dm.us_content.splice(+t.dataset.removeContent, 1);
      } else return;
      renderForm();
      renderResult();
    });

    document.addEventListener("click", (e) => {
      const t = e.target.closest("[data-para], [data-goto], [data-tab-link], #pop-close, #dl-trace, #retired-done, #entity-list-done, #footnote3-done, #a8-done");
      if (!t) return;
      if (t.id === "pop-close") { $("#quote-pop").hidden = true; return; }
      if (t.id === "entity-list-done") { state.beforeEntityList = false; renderResult(); return; }
      if (t.id === "footnote3-done") { state.beforeFootnote3 = false; renderResult(); return; }
      if (t.id === "a8-done") { state.beforeA8 = false; renderResult(); return; }
      if (t.id === "retired-done") { state.retired = []; renderResult(); return; }
      if (t.id === "dl-trace" && lastResult) {
        const blob = new Blob([JSON.stringify({ input: lastResult.input, trace: JSON.parse(lastResult.result.trace),
          chart_input: lastResult.chartInput, chart_trace: JSON.parse(lastResult.chart.trace),
          general_prohibitions_input: lastResult.gpInput, general_prohibitions_trace: lastResult.gp ? JSON.parse(lastResult.gp.trace) : null,
          license_exceptions_input: lastResult.leInput,
          license_exceptions_traces: Object.fromEntries(Object.entries(lastResult.le).map(([k, v]) => [k, JSON.parse(v.trace)])) }, null, 1)], { type: "application/json" });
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

  if (!E || !LAW || !CCL) {
    $("#result").innerHTML = '<div class="verdict error"><h2>The model did not load</h2><p>engine.js, data/law.js or data/ccl.js is missing.</p></div>';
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

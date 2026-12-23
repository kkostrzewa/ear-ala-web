(* Browser entry point for the ear-ala Catala model.

   Exposes a global [EarAla] object with:
   - [evaluate(input)]: runs S734_3.ItemsSubjectToEar (which calls the
     § 734.4 de minimis and § 734.9 FDP scopes) on a plain JS object (shape
     documented in site/app.js) and returns { subject_to_ear, grounds,
     excluded, fdp_rules, no_de_minimis_reasons, us_content_share,
     bundled_software_needs_own_assessment, trace } where [trace] is the
     Catala runtime's own execution trace, as a JSON string.
   - [chart(input)]: runs S738_4.CountryChart (§ 738.4, the Commerce Country
     Chart) on { destination, classification, columns,
     refers_to_other_provision, listed_in_footnote_10 } and returns
     { outcome, cross_reference, grounds, marked_columns, footnotes_to_check,
     trace }. Each ground is { column } or { footnote }.
   - [generalProhibitions(input)]: runs S736_2.GeneralProhibitions (§ 736.2(b))
     on the input of [evaluate] plus { activity, deemed, chart, ns_facts,
     rs_facts, russia_facts } and returns the ten answers in [prohibitions], what
     §§ 742.4(a) and 742.6(a) require in [ns_requirements] and
     [rs_requirements], what § 746.8(a)(1) to (a)(3) require in
     [russia_requirements], those an exclusion lifted in [russia_excluded] as
     { requirement, exclusion }, the points left open, and [trace]. A place in
     [rs_facts] is "UnitedStates" or a country's name. [russia_facts.shipped_from]
     is a country's name, or "" if it is not stated.
   - [factsThatMatter(input)]: takes { classification, destination, activity,
     deemed } ("yes", "no" or "" for not known) and returns { ns, rs }: the
     fields of [ns_facts] and [rs_facts] that can change an answer of
     [generalProhibitions], whatever the other answers are. It says nothing
     about [for_items] and the other inputs.
   - [lvs(input)] and [gbs(input)]: run S740_3.LicenseExceptionLvs (§ 740.3) and
     S740_4.LicenseExceptionGbs (§ 740.4), each with the restrictions of
     § 740.2, on { classification, columns, destination, activity,
     restriction_facts } plus { lvs_facts } or { gbs_yes,
     refers_to_other_provision, listed_in_footnote_10 }. They return
     { availability, unmet_terms, restrictions, trace }; gbs also returns what it
     read from the Country Chart. [availability] is "NotAvailable" or
     "NotModelled"; "Available" would be an error.
   - [restrictionsOn(input)]: runs S740_2.RestrictionsOnLicenseExceptions
     alone, for any provision of part 740, on { provision, classification,
     columns, destination, activity, restriction_facts }. Returns
     { availability, restrictions, trace }.
   - [restrictionFactsThatMatter(input)]: takes { provision, classification,
     destination, activity }, a provision being { section, paragraph }, and
     returns pairs { restriction, fact }: the fields of [restriction_facts] that
     can change whether that restriction of § 740.2 applies, whatever the other
     answers are.
   - [suggestions(classification)]: what the generated Commerce Control List
     tables read from the entry's text for a classification (null for EAR99).
     Suggestions for form fields, never an answer. Returns { chart, columns,
     refers_to_other_provision, refers_beyond_742_4_a_and_742_6_a,
     states_requirement_in_words, literal_reading_of_9a604_y,
     cites_742_4_a_5, cites_742_6_a_10, cites_742_6_a_15,
     named_by_742_4_a_5_and_742_6_a_10_but_not_citing }. [chart] is the name of
     the table's answer; the four fields after [columns], and [columns], are
     null unless it is "Read". The three [cites_...] are names of answers.
   - [exceptionRoutes]: for each of the ten General Prohibitions, which Part's
     License Exceptions can overcome it (§ 740.1(a)).
   - [countryGroups(name)]: the Country Groups (Supp. 1 to Part 740) the
     model puts a destination in.
   - [countries], [itemKinds], [exclusions], [submissionRecipients],
     [prepublicationReviews], [patentDocuments], [forms],
     [encryptionAuthorizations], [chartColumns], [activities],
     [a8Statuses],
     [nsRequirements], [rsRequirements], [restrictions], [lvsTerms],
     [gbsTerms], [civilEndUsers], [russiaRequirements], [russiaExclusions]: the
     constructor names the form and
     the result use.

   Nothing here decides anything about the regulation: it only converts
   between JS values and the generated OCaml types. *)

open Js_of_ocaml
open Catala_runtime
module U = Js.Unsafe
module T = Ear_types
module G = Supp1_740_country_groups
module E = Enum_tables

let field (o : 'a) (k : string) : U.any = U.get o (Js.string k)
let to_bool (v : U.any) : bool = Js.to_bool (U.coerce v)
let to_str (v : U.any) : string = Js.to_string (U.coerce v)

let to_int (v : U.any) : Z.t =
  Z.of_int (int_of_float (Js.float_of_number (U.coerce v)))

(* JS loose equality: true for both null and undefined *)
let present (v : U.any) : bool = not (U.equals v (U.inject Js.null))

let to_array (f : U.any -> 'b) (v : U.any) : 'b array =
  if present v then
    Array.map f (Js.to_array (U.coerce v))
  else [||]

let bool_f o k = to_bool (field o k)

let step (v : U.any) : T.ParagraphStep.t =
  let kind = to_str (U.get v 0) and n = to_int (U.get v 1) in
  match kind with
  | "L" -> T.ParagraphStep.Letter n
  | "N" -> T.ParagraphStep.Numeral n
  | s -> failwith ("unknown paragraph step: " ^ s)

(* null or undefined means EAR99 *)
let classification (v : U.any) : T.Classification.t =
  if not (present v) then
    T.Classification.Ear99
  else
    T.Classification.Ccl
      {
        T.Eccn.category = to_int (field v "category");
        product_group = E.product_group_of_string (to_str (field v "group"));
        entry_number = to_int (field v "entry");
        paragraph = to_array step (field v "paragraph");
      }

let tech (v : U.any) : T.TechnologyOrSoftware.t =
  {
    T.TechnologyOrSoftware.classification = classification (field v "classification");
    us_origin = bool_f v "us_origin";
    subject_to_ear = bool_f v "subject_to_ear";
    requires_written_assurance = bool_f v "requires_written_assurance";
    for_items = to_array classification (field v "for_items");
  }

let item (v : U.any) : T.ForeignProducedItem.t =
  {
    T.ForeignProducedItem.classification = classification (field v "classification");
    located_outside_us = bool_f v "located_outside_us";
    direct_product_of = to_array tech (field v "direct_product_of");
    produced_by_plant_from = to_array tech (field v "produced_by_plant_from");
    ns_controlled = bool_f v "ns_controlled";
    contains_produced_by_foreign_plant_from =
      to_array tech (field v "contains_produced_by_foreign_plant_from");
    for_items = to_array classification (field v "for_items");
    kind = E.item_kind_of_string (to_str (field v "kind"));
    in_supp7_part746 = bool_f v "in_supp7_part746";
    in_supp6_part746 = bool_f v "in_supp6_part746";
  }

let country (v : U.any) : G.Country.t = E.country_of_string (to_str v)
let countries o k = to_array country (field o k)

let transaction (v : U.any) : S734_9.Transaction.t =
  {
    S734_9.Transaction.destinations_known = countries v "destinations_known";
    known_incorporation_into_non_ear99 =
      bool_f v "known_incorporation_into_non_ear99";
    known_developer_headquarters = countries v "known_developer_headquarters";
    known_for_mask_or_ic_production = bool_f v "known_for_mask_or_ic_production";
    party_headquarters = countries v "party_headquarters";
    known_supercomputer_use_locations =
      countries v "known_supercomputer_use_locations";
    known_supercomputer_part_locations =
      countries v "known_supercomputer_part_locations";
    known_cat3to9_incorporation_locations =
      countries v "known_cat3to9_incorporation_locations";
    known_government_parties = countries v "known_government_parties";
    known_ccl_or_supp6_7_incorporation_locations =
      countries v "known_ccl_or_supp6_7_incorporation_locations";
    informed_by_bis_subject_to_ear = bool_f v "informed_by_bis_subject_to_ear";
    known_footnote1_incorporation_or_use =
      bool_f v "known_footnote1_incorporation_or_use";
    known_footnote1_party =
      bool_f v "known_footnote1_party";
    known_footnote3_incorporation_or_use =
      bool_f v "known_footnote3_incorporation_or_use";
    known_footnote3_party =
      bool_f v "known_footnote3_party";
    known_footnote4_incorporation_or_use =
      bool_f v "known_footnote4_incorporation_or_use";
    known_footnote4_party =
      bool_f v "known_footnote4_party";
    known_footnote5_incorporation =
      bool_f v "known_footnote5_incorporation";
    known_footnote5_party =
      bool_f v "known_footnote5_party";
    known_advanced_node_facility_incorporation_locations =
      countries v "known_advanced_node_facility_incorporation_locations";
    known_advanced_node_facility_party_locations =
      countries v "known_advanced_node_facility_party_locations";
  }

(* Dollars as a JS number -> Catala money, rounded to the cent. *)
let money (v : U.any) : money =
  let x = if present v then Js.float_of_number (U.coerce v) else 0. in
  money_of_cents_integer (Z.of_float (Float.round (x *. 100.)))

(* The facts §§ 734.7, 734.8 and 734.10 need for the exclusions in
   § 734.3(b)(3)(i), (ii) and (iv). *)
let published (v : U.any) : S734_3.PublishedFacts.t =
  {
    S734_3.PublishedFacts.unclassified = bool_f v "unclassified";
    made_public_without_restriction = bool_f v "made_public_without_restriction";
    submitted_to = E.submission_recipient_of_string (to_str (field v "submitted_to"));
    submitted_for_publication = bool_f v "submitted_for_publication";
    firearm_files_posted_online = bool_f v "firearm_files_posted_online";
  }

let fundamental_research (v : U.any) : S734_3.FundamentalResearchFacts.t =
  {
    S734_3.FundamentalResearchFacts.arises_from_fundamental_research =
      bool_f v "arises_from_fundamental_research";
    free_to_publish_apart_from_review = bool_f v "free_to_publish_apart_from_review";
    prepublication_review =
      E.prepublication_review_of_string (to_str (field v "prepublication_review"));
  }

let patents (v : U.any) : S734_3.PatentFacts.t =
  {
    S734_3.PatentFacts.contained_in =
      to_array (fun x -> E.patent_document_of_string (to_str x)) (field v "contained_in");
    invention_secrecy_order = bool_f v "invention_secrecy_order";
  }

let standards (v : U.any) : S734_3.StandardsFacts.t =
  {
    S734_3.StandardsFacts.released_for_standards_related_activity =
      bool_f v "released_for_standards_related_activity";
    anti_terrorism_only = bool_f v "anti_terrorism_only";
    cryptographic_paragraph_conditions = bool_f v "cryptographic_paragraph_conditions";
    for_9a515_a_4 = bool_f v "for_9a515_a_4";
    standard_published = bool_f v "standard_published";
    intent_standard_published = bool_f v "intent_standard_published";
  }

let scope_facts (v : U.any) : S734_3.ScopeFacts.t =
  {
    S734_3.ScopeFacts.us_origin = bool_f v "us_origin";
    from_enc_items = bool_f v "from_enc_items";
    exclusions =
      to_array (fun x -> E.exclusion_of_string (to_str x)) (field v "exclusions");
    published = published (field v "published");
    fundamental_research = fundamental_research (field v "fundamental_research");
    patents = patents (field v "patents");
    standards = standards (field v "standards");
  }

let us_content (v : U.any) : S734_4.UsOriginContent.t =
  {
    S734_4.UsOriginContent.classification = classification (field v "classification");
    form = E.form_of_string (to_str (field v "form"));
    value = money (field v "value");
    controlled = bool_f v "controlled";
    at_only = bool_f v "at_only";
    integrated_circuit = bool_f v "integrated_circuit";
    memory_circuit = bool_f v "memory_circuit";
    encryption_authorization =
      E.encryption_authorization_of_string (to_str (field v "encryption_authorization"));
  }

let de_minimis (v : U.any) : S734_4.DeMinimisFacts.t =
  {
    S734_4.DeMinimisFacts.form = E.form_of_string (to_str (field v "form"));
    total_value = money (field v "total_value");
    us_content = to_array us_content (field v "us_content");
    app_exceeds_4a003b = bool_f v "app_exceeds_4a003b";
    app_exceeds_4a994b = bool_f v "app_exceeds_4a994b";
    destination_computer_tier3 = bool_f v "destination_computer_tier3";
    for_advanced_node_ic_production = bool_f v "for_advanced_node_ic_production";
    first_exporting_country_controls_it = bool_f v "first_exporting_country_controls_it";
    military_commodity = bool_f v "military_commodity";
    to_footnote5_entity = bool_f v "to_footnote5_entity";
    known_advanced_node_logic_or_dram_production =
      bool_f v "known_advanced_node_logic_or_dram_production";
    one_time_report_filed = bool_f v "one_time_report_filed";
  }

let js_strings (a : string array) =
  Js.array (Array.map (fun s -> Js.string s) a)

let place (v : U.any) : S734_13.Place.t =
  match to_str v with
  | "UnitedStates" -> S734_13.Place.UnitedStates
  | s -> S734_13.Place.Abroad (E.country_of_string s)

let places o k = to_array place (field o k)

(* What the exclusion in § 734.4(a)(8) turns on: the members of the same names that
   [general_prohibitions] reads. Without an activity they are not stated. *)
let reexport_facts (input : U.any) : S734_3.StatedReexportFacts.t =
  match Js.Optdef.to_option (Js.def (field input "activity")) with
  | None -> S734_3.StatedReexportFacts.NotStated
  | Some activity ->
    let rs = field input "rs_facts" in
    S734_3.StatedReexportFacts.Stated
      {
        S734_3.ReexportFacts.activity =
          S736_2.activity_734_13 (E.activity_of_string (to_str activity));
        deemed = bool_f input "deemed";
        entity_location = place (field rs "entity_location");
        entity_in_equivalent_controls_country =
          bool_f rs "entity_in_equivalent_controls_country";
        entity_and_parent_headquarters = places rs "entity_and_parent_headquarters";
      }

let evaluate (input : U.any) =
  reset_trace ();
  let result_or_error =
    try
      let r =
        S734_3.items_subject_to_ear
          {
            S734_3.ItemsSubjectToEar_in.item_in = item (field input "item");
            destination_in = country (field input "destination");
            transaction_in = transaction (field input "transaction");
            facts_in = scope_facts (field input "facts");
            de_minimis_facts_in = de_minimis (field input "de_minimis");
            reexport_facts_in = reexport_facts input;
          }
      in
      Ok r
    with
    | Error (err, _, msg) ->
      Stdlib.Error
        (error_message err ^ match msg with Some m -> ": " ^ m | None -> "")
    | Failure m -> Stdlib.Error m
  in
  let trace = Json.trace (retrieve_trace ()) in
  match result_or_error with
  | Ok r ->
    let open S734_3.ItemsSubjectToEar in
    U.obj
      [|
        ("subject_to_ear", U.inject (Js.bool r.subject_to_ear));
        ("grounds", U.inject (js_strings (Array.map E.ground_to_string r.grounds)));
        ("excluded", U.inject (Js.bool r.excluded));
        ("fdp_rules", U.inject (js_strings (Array.map E.fdp_rule_to_string r.fdp_rules)));
        ( "no_de_minimis_reasons",
          U.inject
            (js_strings
               (Array.map E.no_de_minimis_level_to_string r.no_de_minimis_reasons)) );
        ("a8_status", U.inject (Js.string (E.a8_status_to_string r.a8_status)));
        ( "us_content_share",
          U.inject (Js.number_of_float (decimal_to_float r.us_content_share)) );
        ( "bundled_software_needs_own_assessment",
          U.inject (Js.bool r.bundled_software_needs_own_assessment) );
        ("trace", U.inject (Js.string trace));
      |]
  | Stdlib.Error m ->
    U.obj
      [|
        ("error", U.inject (Js.string m)); ("trace", U.inject (Js.string trace));
      |]

let js_integers (a : integer array) =
  U.inject (Js.array (Array.map (fun z -> Js.number_of_float (Z.to_float z)) a))

(* A Country Chart outcome: its name, its grounds and its cross-reference. *)
let chart_outcome (o : S738_4.Outcome.t) =
  let ground (g : S738_4.Ground.t) =
    match g with
    | ChartColumn c ->
      U.obj [| ("column", U.inject (Js.string (E.column_to_string c))) |]
    | ChartFootnote n ->
      U.obj [| ("footnote", U.inject (Js.number_of_float (Z.to_float n))) |]
  in
  let name, grounds, xref =
    match o with
    | LicenseRequired gs -> ("LicenseRequired", gs, None)
    | NoChartRequirement -> ("NoChartRequirement", [||], None)
    | NoChartRequirementButSeeOtherProvision ->
      ("NoChartRequirementButSeeOtherProvision", [||], None)
    | CrossReference n -> ("CrossReference", [||], Some (E.no_cells_to_string n))
    | NotOnChart -> ("NotOnChart", [||], None)
  in
  (name, U.inject (Js.array (Array.map ground grounds)), xref)

(* § 738.4: the Commerce Country Chart. *)
let chart (input : U.any) =
  reset_trace ();
  let module C = S738_4 in
  let result_or_error =
    try
      Ok
        (C.country_chart
           {
             C.CountryChart_in.destination_in = country (field input "destination");
             classification_in = classification (field input "classification");
             columns_in =
               to_array (fun x -> E.column_of_string (to_str x)) (field input "columns");
             refers_to_other_provision_in = bool_f input "refers_to_other_provision";
             listed_in_footnote_10_in = bool_f input "listed_in_footnote_10";
           })
    with
    | Error (err, _, msg) ->
      Stdlib.Error
        (error_message err ^ match msg with Some m -> ": " ^ m | None -> "")
    | Failure m -> Stdlib.Error m
  in
  let trace = Json.trace (retrieve_trace ()) in
  let columns a = js_strings (Array.map E.column_to_string a) in
  match result_or_error with
  | Ok r ->
    let outcome, grounds, xref = chart_outcome r.C.CountryChart.outcome in
    U.obj
      [|
        ("outcome", U.inject (Js.string outcome));
        ( "cross_reference",
          match xref with
          | Some x -> U.inject (Js.string x)
          | None -> U.inject Js.null );
        ("grounds", grounds);
        ("marked_columns", U.inject (columns r.C.CountryChart.marked_columns));
        ("footnotes_to_check", js_integers r.C.CountryChart.footnotes_to_check);
        ("trace", U.inject (Js.string trace));
      |]
  | Stdlib.Error m ->
    U.obj
      [|
        ("error", U.inject (Js.string m)); ("trace", U.inject (Js.string trace));
      |]

(* § 736.2(b): the General Prohibitions. *)
let deployment (v : U.any) : S742_6.Deployment.t =
  match to_str v with
  | "NotADeployment" -> S742_6.Deployment.NotADeployment
  | _ -> S742_6.Deployment.DeploymentByUnitOf (place v)

let ns_facts (v : U.any) : S736_2.NsOnlyFacts.t =
  {
    S736_2.NsOnlyFacts.ns_entry_references_a_5 = bool_f v "ns_entry_references_a_5";
    for_items_named_in_a_5_ii_B = bool_f v "for_items_named_in_a_5_ii_B";
  }

let rs_facts (v : U.any) : S742_6.RsFacts.t =
  {
    S742_6.RsFacts.frame_rate_over_60_hz = bool_f v "frame_rate_over_60_hz";
    over_111000_elements =
      bool_f v "over_111000_elements";
    to_be_embedded_in_civil_product =
      bool_f v "to_be_embedded_in_civil_product";
    fully_packaged_consumer_product =
      bool_f v "fully_packaged_consumer_product";
    authorized_under_a_2_iii =
      bool_f v "authorized_under_a_2_iii";
    authorized_under_a_2_v =
      bool_f v "authorized_under_a_2_v";
    entity_in_equivalent_controls_country =
      bool_f v "entity_in_equivalent_controls_country";
    direct_product_of_software_subject_to_ear =
      bool_f v "direct_product_of_software_subject_to_ear";
    for_production_of_listed_commodities =
      bool_f v "for_production_of_listed_commodities";
    follows_743_10_reporting =
      bool_f v "follows_743_10_reporting";
    consignee_and_all_end_users_approved_in_uae =
      bool_f v "consignee_and_all_end_users_approved_in_uae";
    for_international_space_station =
      bool_f v "for_international_space_station";
    rs_entry_references_a_10 =
      bool_f v "rs_entry_references_a_10";
    rs_entry_references_a_15 =
      bool_f v "rs_entry_references_a_15";
    employed_as_of_2024_09_06 =
      bool_f v "employed_as_of_2024_09_06";
    prohibited_person_under_part_744 =
      bool_f v "prohibited_person_under_part_744";
    to_footnote_5_entity =
      bool_f v "to_footnote_5_entity";
    military_deployment = deployment (field v "military_deployment");
    entity_location = place (field v "entity_location");
    entity_and_parent_headquarters = places v "entity_and_parent_headquarters";
    for_items = to_array classification (field v "for_items");
    exported_from = place (field v "exported_from");
    developer_and_parent_headquarters = places v "developer_and_parent_headquarters";
    ultimate_consignee_and_parent_headquarters =
      places v "ultimate_consignee_and_parent_headquarters";
    end_users_and_parents_headquarters = places v "end_users_and_parents_headquarters";
  }

let russia_facts (v : U.any) : S746_8.Facts.t =
  {
    S746_8.Facts.shipped_from =
      (match to_str (field v "shipped_from") with
       | "" -> S746_8.ShippedFrom.NotStated
       | s -> S746_8.ShippedFrom.Country (E.country_of_string s));
    civil_end_user = E.civil_end_user_of_string (to_str (field v "civil_end_user"));
    classified_in_accordance_with_740_17 =
      bool_f v "classified_in_accordance_with_740_17";
  }

let general_prohibitions (input : U.any) =
  reset_trace ();
  let chart_v = field input "chart" in
  let result_or_error =
    try
      Ok
        (S736_2.general_prohibitions
           {
             S736_2.GeneralProhibitions_in.item_in = item (field input "item");
             destination_in = country (field input "destination");
             activity_in = E.activity_of_string (to_str (field input "activity"));
             deemed_in = bool_f input "deemed";
             transaction_in = transaction (field input "transaction");
             scope_facts_in = scope_facts (field input "facts");
             de_minimis_facts_in = de_minimis (field input "de_minimis");
             chart_facts_in =
               {
                 S736_2.ChartFacts.columns =
                   to_array (fun x -> E.column_of_string (to_str x)) (field chart_v "columns");
                 refers_to_other_provision = bool_f chart_v "refers_to_other_provision";
                 listed_in_footnote_10 = bool_f chart_v "listed_in_footnote_10";
               };
             ns_facts_in = ns_facts (field input "ns_facts");
             rs_facts_in = rs_facts (field input "rs_facts");
             russia_facts_in = russia_facts (field input "russia_facts");
           })
    with
    | Error (err, _, msg) ->
      Stdlib.Error
        (error_message err ^ match msg with Some m -> ": " ^ m | None -> "")
    | Failure m -> Stdlib.Error m
  in
  let trace = Json.trace (retrieve_trace ()) in
  match result_or_error with
  | Ok r ->
    let open S736_2.GeneralProhibitions in
    let ns a = U.inject (js_strings (Array.map E.ns_requirement_to_string a)) in
    let rs a = U.inject (js_strings (Array.map E.rs_requirement_to_string a)) in
    let flag b = U.inject (Js.bool b) in
    let russia r = U.inject (Js.string (E.russia_requirement_to_string r)) in
    let lifted (x : S746_8.ExcludedRequirement.t) =
      U.obj
        [|
          ("requirement", russia x.requirement);
          ("exclusion", U.inject (Js.string (E.russia_exclusion_to_string x.exclusion)));
        |]
    in
    U.obj
      [|
        ( "prohibitions",
          U.inject
            (js_strings
               (Array.map E.gp_outcome_to_string
                  [| r.gp1; r.gp2; r.gp3; r.gp4; r.gp5; r.gp6; r.gp7; r.gp8; r.gp9; r.gp10 |])) );
        ("subject_to_ear", flag r.subject_to_ear);
        ("ns_requirements", ns r.ns_requirements);
        ("rs_requirements", rs r.rs_requirements);
        ("russia_requirements", U.inject (Js.array (Array.map russia r.russia_requirements)));
        ("russia_excluded", U.inject (Js.array (Array.map lifted r.russia_excluded)));
        ( "russia_coalition_exclusion_not_determined",
          flag r.russia_coalition_exclusion_not_determined );
        ( "russia_a_1_despite_coalition_exclusion",
          flag r.russia_a_1_despite_coalition_exclusion );
        ("ns_hong_kong_not_determined", ns r.ns_hong_kong_not_determined);
        ("rs_hong_kong_not_determined", rs r.rs_hong_kong_not_determined);
        ("general_order_6_to_check", flag r.general_order_6_to_check);
        ("license_to_all_destinations", flag r.license_to_all_destinations);
        ("ccl_requirement_not_in_742_6", flag r.ccl_requirement_not_in_742_6);
        ( "subject_under_734_4_a_9_or_734_9_e_3",
          flag r.subject_under_734_4_a_9_or_734_9_e_3 );
        ( "subject_under_734_4_a_8_or_734_9_k",
          flag r.subject_under_734_4_a_8_or_734_9_k );
        ("a_8_exclusion_undone_by_other_ground", flag r.a_8_exclusion_undone_by_other_ground);
        ("a8_status", U.inject (Js.string (E.a8_status_to_string r.a8_status)));
        ("uncoded_chart_footnotes", js_integers r.uncoded_chart_footnotes);
        ("fdp_rules", U.inject (js_strings (Array.map E.fdp_rule_to_string r.fdp_rules)));
        ("trace", U.inject (Js.string trace));
      |]
  | Stdlib.Error m ->
    U.obj
      [|
        ("error", U.inject (Js.string m)); ("trace", U.inject (Js.string trace));
      |]

(* The model's names for the facts -> the fields of [ns_facts] and [rs_facts]
   above. A new fact stops the build until it is added here. *)
let ns_fact_field : S736_2.NsOnlyFact.t -> string = function
  | NsEntryReferencesA5 -> "ns_entry_references_a_5"
  | ForItemsNamedInA5IiB -> "for_items_named_in_a_5_ii_B"

let rs_fact_field : S742_6.Fact.t -> string = function
  | FrameRateOver60Hz -> "frame_rate_over_60_hz"
  | Over111000Elements -> "over_111000_elements"
  | ToBeEmbeddedInCivilProduct -> "to_be_embedded_in_civil_product"
  | FullyPackagedConsumerProduct -> "fully_packaged_consumer_product"
  | AuthorizedUnderA2Iii -> "authorized_under_a_2_iii"
  | AuthorizedUnderA2V -> "authorized_under_a_2_v"
  | MilitaryDeployment -> "military_deployment"
  | EntityLocation -> "entity_location"
  | EntityInEquivalentControlsCountry -> "entity_in_equivalent_controls_country"
  | EntityAndParentHeadquarters -> "entity_and_parent_headquarters"
  | ExportedFrom -> "exported_from"
  | DeveloperAndParentHeadquarters -> "developer_and_parent_headquarters"
  | DirectProductOfSoftwareSubjectToEar -> "direct_product_of_software_subject_to_ear"
  | ForProductionOfListedCommodities -> "for_production_of_listed_commodities"
  | UltimateConsigneeAndParentHeadquarters -> "ultimate_consignee_and_parent_headquarters"
  | EndUsersAndParentsHeadquarters -> "end_users_and_parents_headquarters"
  | Follows74310Reporting -> "follows_743_10_reporting"
  | ConsigneeAndAllEndUsersApprovedInUae -> "consignee_and_all_end_users_approved_in_uae"
  | ForInternationalSpaceStation -> "for_international_space_station"
  | RsEntryReferencesA10 -> "rs_entry_references_a_10"
  | RsEntryReferencesA15 -> "rs_entry_references_a_15"
  | EmployedAsOf20240906 -> "employed_as_of_2024_09_06"
  | ProhibitedPersonUnderPart744 -> "prohibited_person_under_part_744"
  | ToFootnote5Entity -> "to_footnote_5_entity"

let facts_that_matter (input : U.any) =
  let r =
    S736_2.facts_that_matter
      {
        S736_2.FactsThatMatter_in.classification_in =
          classification (field input "classification");
        destination_in = country (field input "destination");
        activity_in = E.activity_of_string (to_str (field input "activity"));
        deemed_in =
          (match to_str (field input "deemed") with
           | "yes" -> S736_2.Deemed.Yes
           | "no" -> S736_2.Deemed.No
           | "" -> S736_2.Deemed.NotKnown
           | s -> failwith ("not yes, no or blank: " ^ s));
      }
  in
  U.obj
    [|
      ("ns", U.inject (js_strings (Array.map ns_fact_field r.ns_facts)));
      ("rs", U.inject (js_strings (Array.map rs_fact_field r.rs_facts)));
    |]

(* Part 740: License Exceptions. *)
let restriction_facts (v : U.any) : S740_2.RestrictionFacts.t =
  {
    S740_2.RestrictionFacts.authorization_suspended_or_revoked =
      bool_f v "authorization_suspended_or_revoked";
    interception_item =
      bool_f v "interception_item";
    interception_technology =
      bool_f v "interception_technology";
    consigned_to_usg_official_use =
      bool_f v "consigned_to_usg_official_use";
    subject_to_742_7 =
      bool_f v "subject_to_742_7";
    mt_part_of_vehicle_or_replacement_quantities =
      bool_f v "mt_part_of_vehicle_or_replacement_quantities";
    mt_one_for_one_replacement =
      bool_f v "mt_one_for_one_replacement";
    license_required_by_limited_sanction =
      bool_f v "license_required_by_limited_sanction";
    listed_in_part_746 =
      bool_f v "listed_in_part_746";
    infrared_or_image_intensifier_technology =
      bool_f v "infrared_or_image_intensifier_technology";
    associated_3d_3e_software_or_technology =
      bool_f v "associated_3d_3e_software_or_technology";
    a9_ii_other_listed_item =
      bool_f v "a9_ii_other_listed_item";
    recipient_headquarters =
      countries v "recipient_headquarters";
    subject_to_742_11 =
      bool_f v "subject_to_742_11";
    shipped_from =
      countries v "shipped_from";
    manufactured_in =
      countries v "manufactured_in";
    item_specific_0y521_exception =
      bool_f v "item_specific_0y521_exception";
    contract_600_series_mde_value =
      money (field v "contract_600_series_mde_value");
    usg_end_user =
      bool_f v "usg_end_user";
    party_on_unverified_list =
      bool_f v "party_on_unverified_list";
    hk_import_license_or_statement =
      bool_f v "hk_import_license_or_statement";
    hk_export_license_or_statement =
      bool_f v "hk_export_license_or_statement";
    usml_i_h_2_defense_article =
      bool_f v "usml_i_h_2_defense_article";
    eligible_for_740_24 =
      bool_f v "eligible_for_740_24";
    firearms_value =
      money (field v "firearms_value");
    to_usg_personnel_or_agencies =
      bool_f v "to_usg_personnel_or_agencies";
    nato_agency_official_use =
      bool_f v "nato_agency_official_use";
    uae_parties_approved_for_sta =
      bool_f v "uae_parties_approved_for_sta";
    a27_technology_for_listed_commodities =
      bool_f v "a27_technology_for_listed_commodities";
    exclusive_jurisdiction_of_other_agency =
      bool_f v "exclusive_jurisdiction_of_other_agency";
    bis_notice_required_not_submitted =
      bool_f v "bis_notice_required_not_submitted";
  }

(* The model's names for the facts -> the fields of [restriction_facts] above. A
   new fact stops the build until it is added here. *)
let restriction_fact_field : S740_2.Fact.t -> string = function
  | AuthorizationSuspendedOrRevoked -> "authorization_suspended_or_revoked"
  | InterceptionItem -> "interception_item"
  | InterceptionTechnology -> "interception_technology"
  | ConsignedToUsgOfficialUse -> "consigned_to_usg_official_use"
  | SubjectTo7427 -> "subject_to_742_7"
  | MtPartOfVehicleOrReplacementQuantities -> "mt_part_of_vehicle_or_replacement_quantities"
  | MtOneForOneReplacement -> "mt_one_for_one_replacement"
  | LicenseRequiredByLimitedSanction -> "license_required_by_limited_sanction"
  | ListedInPart746 -> "listed_in_part_746"
  | InfraredOrImageIntensifierTechnology -> "infrared_or_image_intensifier_technology"
  | Associated3d3eSoftwareOrTechnology -> "associated_3d_3e_software_or_technology"
  | A9IiOtherListedItem -> "a9_ii_other_listed_item"
  | RecipientHeadquarters -> "recipient_headquarters"
  | SubjectTo74211 -> "subject_to_742_11"
  | ShippedFrom -> "shipped_from"
  | ManufacturedIn -> "manufactured_in"
  | ItemSpecific0y521Exception -> "item_specific_0y521_exception"
  | Contract600SeriesMdeValue -> "contract_600_series_mde_value"
  | UsgEndUser -> "usg_end_user"
  | PartyOnUnverifiedList -> "party_on_unverified_list"
  | HkImportLicenseOrStatement -> "hk_import_license_or_statement"
  | HkExportLicenseOrStatement -> "hk_export_license_or_statement"
  | UsmlIH2DefenseArticle -> "usml_i_h_2_defense_article"
  | EligibleFor74024 -> "eligible_for_740_24"
  | FirearmsValue -> "firearms_value"
  | ToUsgPersonnelOrAgencies -> "to_usg_personnel_or_agencies"
  | NatoAgencyOfficialUse -> "nato_agency_official_use"
  | UaePartiesApprovedForSta -> "uae_parties_approved_for_sta"
  | A27TechnologyForListedCommodities -> "a27_technology_for_listed_commodities"
  | ExclusiveJurisdictionOfOtherAgency -> "exclusive_jurisdiction_of_other_agency"
  | BisNoticeRequiredNotSubmitted -> "bis_notice_required_not_submitted"

let cfr_step (v : U.any) : S740_2.CfrStep.t =
  let n = to_int (U.get v 1) in
  match to_str (U.get v 0) with
  | "Lo" -> S740_2.CfrStep.Lo n
  | "Ar" -> S740_2.CfrStep.Ar n
  | "Ro" -> S740_2.CfrStep.Ro n
  | "Up" -> S740_2.CfrStep.Up n
  | s -> failwith ("unknown paragraph step: " ^ s)

let provision (v : U.any) : S740_2.Provision.t =
  {
    S740_2.Provision.section = to_int (field v "section");
    paragraph = to_array cfr_step (field v "paragraph");
  }

(* The model never answers "available". If a later one does, the page has no words
   for it, and must not show it as something else. *)
let availability : S740_2.Availability.t -> string = function
  | NotAvailable -> "NotAvailable"
  | NotModelled -> "NotModelled"
  | Available ->
    failwith "the model answered that a License Exception is available, which this page does not expect"

(* Runs [f] and converts its result to fields, with the trace; an error of the
   model becomes { error, trace }. *)
let with_trace (f : unit -> (string * U.any) list) =
  reset_trace ();
  let fields =
    try f () with
    | Error (err, _, msg) ->
      [ ( "error",
          U.inject
            (Js.string
               (error_message err ^ match msg with Some m -> ": " ^ m | None -> "")) ) ]
    | Failure m -> [ ("error", U.inject (Js.string m)) ]
  in
  let trace = Json.trace (retrieve_trace ()) in
  U.obj (Array.of_list (fields @ [ ("trace", U.inject (Js.string trace)) ]))

let restrictions_out a =
  ("restrictions", U.inject (js_strings (Array.map E.restriction_to_string a)))
let availability_out a =
  ("availability", U.inject (Js.string (availability a)))

let chart_columns (input : U.any) =
  to_array (fun x -> E.column_of_string (to_str x)) (field input "columns")
let activity (input : U.any) = E.activity_of_string (to_str (field input "activity"))

let lvs_facts (v : U.any) : S740_3.LvsFacts.t =
  {
    S740_3.LvsFacts.lvs =
      (if bool_f v "has_lvs_value" then
         S740_3.LvsValue.LvsLimit (money (field v "lvs_value"))
       else S740_3.LvsValue.NoLvsValue);
    selling_price = money (field v "selling_price");
    shipping_charges = money (field v "shipping_charges");
    market_price = money (field v "market_price");
    order_terms_finalized = bool_f v "order_terms_finalized";
    order_split_or_structured = bool_f v "order_split_or_structured";
    annual_value_to_consignee = money (field v "annual_value_to_consignee");
    evasion = bool_f v "evasion";
    ei_component_or_spare_part = bool_f v "ei_component_or_spare_part";
    supports_previously_authorized_commodity =
      bool_f v "supports_previously_authorized_commodity";
  }

let lvs (input : U.any) =
  with_trace (fun () ->
      let r =
        S740_3.license_exception_lvs
          {
            S740_3.LicenseExceptionLvs_in.classification_in =
              classification (field input "classification");
            columns_in = chart_columns input;
            destination_in = country (field input "destination");
            activity_in = activity input;
            facts_in = lvs_facts (field input "lvs_facts");
            restriction_facts_in = restriction_facts (field input "restriction_facts");
          }
      in
      let open S740_3.LicenseExceptionLvs in
      [
        availability_out r.availability;
        ("unmet_terms", U.inject (js_strings (Array.map E.lvs_term_to_string r.unmet_terms)));
        restrictions_out r.restrictions;
      ])

let gbs (input : U.any) =
  with_trace (fun () ->
      let r =
        S740_4.license_exception_gbs
          {
            S740_4.LicenseExceptionGbs_in.classification_in =
              classification (field input "classification");
            columns_in = chart_columns input;
            destination_in = country (field input "destination");
            activity_in = activity input;
            gbs_yes_in = bool_f input "gbs_yes";
            refers_to_other_provision_in = bool_f input "refers_to_other_provision";
            listed_in_footnote_10_in = bool_f input "listed_in_footnote_10";
            restriction_facts_in = restriction_facts (field input "restriction_facts");
          }
      in
      let open S740_4.LicenseExceptionGbs in
      let outcome, grounds, _ = chart_outcome r.chart_outcome in
      [
        availability_out r.availability;
        ("unmet_terms", U.inject (js_strings (Array.map E.gbs_term_to_string r.unmet_terms)));
        restrictions_out r.restrictions;
        ("chart_outcome", U.inject (Js.string outcome));
        ("chart_grounds", grounds);
        ("uncoded_chart_footnotes", js_integers r.uncoded_chart_footnotes);
      ])

(* § 740.2 alone, for any provision of part 740: its own terms are not checked. *)
let restrictions_on (input : U.any) =
  with_trace (fun () ->
      let r =
        S740_2.restrictions_on_license_exceptions
          {
            S740_2.RestrictionsOnLicenseExceptions_in.provision_in =
              provision (field input "provision");
            classification_in = classification (field input "classification");
            columns_in = chart_columns input;
            destination_in = country (field input "destination");
            activity_in = activity input;
            facts_in = restriction_facts (field input "restriction_facts");
          }
      in
      let open S740_2.RestrictionsOnLicenseExceptions in
      [ availability_out r.availability; restrictions_out r.restrictions ])

let restriction_facts_that_matter (input : U.any) =
  let r =
    S740_2.facts_that_matter
      {
        S740_2.FactsThatMatter_in.provision_in = provision (field input "provision");
        classification_in = classification (field input "classification");
        destination_in = country (field input "destination");
        activity_in = activity input;
      }
  in
  Js.array
    (Array.map
       (fun (p : S740_2.FactForRestriction.t) ->
         U.obj
           [|
             ("restriction", U.inject (Js.string (E.restriction_to_string p.restriction)));
             ("fact", U.inject (Js.string (restriction_fact_field p.fact)));
           |])
       r.facts)

(* What the generated tables read from the item's entry on the Commerce Control
   List. No scope uses them, so there is no trace. *)
let suggestions (v : U.any) =
  let module Q = Supp1_774_chart_columns in
  let module S = Supp1_774_section_references in
  let c = classification v in
  let name, read =
    match Q.requirements c with
    | Q.Answer.Read r -> ("Read", Some r)
    | NoRow -> ("NoRow", None)
    | DeeperParagraphNeeded -> ("DeeperParagraphNeeded", None)
    | ParagraphNotListed -> ("ParagraphNotListed", None)
    | NotReadable -> ("NotReadable", None)
    | NoEntry -> ("NoEntry", None)
  in
  (* null, not false, where the entry was not read *)
  let of_read f = match read with Some r -> f r | None -> U.inject Js.null in
  let flag f = of_read (fun r -> U.inject (Js.bool (f r))) in
  let cites f = U.inject (Js.string (E.reference_answer_to_string (f c))) in
  U.obj
    [|
      ("chart", U.inject (Js.string name));
      ( "columns",
        of_read (fun r ->
            U.inject (js_strings (Array.map E.column_to_string r.Q.Requirements.columns))) );
      ( "refers_to_other_provision",
        flag (fun r -> r.Q.Requirements.refers_to_other_provision) );
      ( "refers_beyond_742_4_a_and_742_6_a",
        flag (fun r -> r.Q.Requirements.refers_beyond_742_4_a_and_742_6_a) );
      ( "states_requirement_in_words",
        flag (fun r -> r.Q.Requirements.states_requirement_in_words) );
      ( "literal_reading_of_9a604_y",
        flag (fun r -> r.Q.Requirements.literal_reading_of_9a604_y) );
      ("cites_742_4_a_5", cites S.cites_742_4_a_5);
      ("cites_742_6_a_10", cites S.cites_742_6_a_10);
      ("cites_742_6_a_15", cites S.cites_742_6_a_15);
      ( "named_by_742_4_a_5_and_742_6_a_10_but_not_citing",
        U.inject (Js.bool (S.named_by_742_4_a_5_and_742_6_a_10_but_not_citing c)) );
    |]

(* § 740.1(a), for General Prohibitions One to Ten. *)
let exception_routes () =
  js_strings
    (Array.init 10 (fun i ->
         E.exception_route_to_string (S740_2.exception_route (Z.of_int (i + 1)))))

let country_groups (name : U.any) =
  let c = country name in
  E.country_group_names
  |> Array.to_list
  |> List.filter (fun g ->
         G.in_country_group c (E.country_group_of_string g))
  |> Array.of_list
  |> js_strings

let () =
  Js.export "EarAla"
    (U.obj
       [|
         ("evaluate", U.inject (Js.wrap_callback evaluate));
         ("chart", U.inject (Js.wrap_callback chart));
         ("generalProhibitions", U.inject (Js.wrap_callback general_prohibitions));
         ("factsThatMatter", U.inject (Js.wrap_callback facts_that_matter));
         ("lvs", U.inject (Js.wrap_callback lvs));
         ("gbs", U.inject (Js.wrap_callback gbs));
         ("restrictionsOn", U.inject (Js.wrap_callback restrictions_on));
         ( "restrictionFactsThatMatter",
           U.inject (Js.wrap_callback restriction_facts_that_matter) );
         ("suggestions", U.inject (Js.wrap_callback suggestions));
         ("exceptionRoutes", U.inject (exception_routes ()));
         ("restrictions", U.inject (js_strings E.restriction_names));
         ("lvsTerms", U.inject (js_strings E.lvs_term_names));
         ("gbsTerms", U.inject (js_strings E.gbs_term_names));
         ("activities", U.inject (js_strings E.activity_names));
         ("a8Statuses", U.inject (js_strings E.a8_status_names));
         ("nsRequirements", U.inject (js_strings E.ns_requirement_names));
         ("rsRequirements", U.inject (js_strings E.rs_requirement_names));
         ("civilEndUsers", U.inject (js_strings E.civil_end_user_names));
         ("russiaRequirements", U.inject (js_strings E.russia_requirement_names));
         ("russiaExclusions", U.inject (js_strings E.russia_exclusion_names));
         ("countryGroups", U.inject (Js.wrap_callback country_groups));
         ("countries", U.inject (js_strings E.country_names));
         ("itemKinds", U.inject (js_strings E.item_kind_names));
         ("exclusions", U.inject (js_strings E.exclusion_names));
         ("submissionRecipients", U.inject (js_strings E.submission_recipient_names));
         ("prepublicationReviews", U.inject (js_strings E.prepublication_review_names));
         ("patentDocuments", U.inject (js_strings E.patent_document_names));
         ("forms", U.inject (js_strings E.form_names));
         ( "encryptionAuthorizations",
           U.inject (js_strings E.encryption_authorization_names) );
         ("chartColumns", U.inject (js_strings E.column_names));
       |])

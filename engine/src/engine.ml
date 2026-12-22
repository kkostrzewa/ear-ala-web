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
     rs_facts } and returns the ten answers in [prohibitions], what
     §§ 742.4(a) and 742.6(a) require in [ns_requirements] and
     [rs_requirements], the points left open, and [trace]. A place in
     [rs_facts] is "UnitedStates" or a country's name.
   - [factsThatMatter(input)]: takes { classification, destination, activity,
     deemed } ("yes", "no" or "" for not known) and returns { ns, rs }: the
     fields of [ns_facts] and [rs_facts] that can change an answer of
     [generalProhibitions], whatever the other answers are. It says nothing
     about [for_items] and the other inputs.
   - [countryGroups(name)]: the Country Groups (Supp. 1 to Part 740) the
     model puts a destination in.
   - [countries], [itemKinds], [exclusions], [submissionRecipients],
     [prepublicationReviews], [patentDocuments], [forms],
     [encryptionAuthorizations], [chartColumns], [activities],
     [nsRequirements], [rsRequirements]: the constructor names the form and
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
    excluded_by_742_4a4_or_742_6a6 = bool_f v "excluded_by_742_4a4_or_742_6a6";
    to_footnote5_entity = bool_f v "to_footnote5_entity";
    known_advanced_node_logic_or_dram_production =
      bool_f v "known_advanced_node_logic_or_dram_production";
    one_time_report_filed = bool_f v "one_time_report_filed";
  }

let js_strings (a : string array) =
  Js.array (Array.map (fun s -> Js.string s) a)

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
  let int_of (z : integer) = Js.number_of_float (Z.to_float z) in
  let columns a = js_strings (Array.map E.column_to_string a) in
  let ground (g : C.Ground.t) =
    match g with
    | C.Ground.ChartColumn c ->
      U.obj [| ("column", U.inject (Js.string (E.column_to_string c))) |]
    | C.Ground.ChartFootnote n -> U.obj [| ("footnote", U.inject (int_of n)) |]
  in
  match result_or_error with
  | Ok r ->
    let outcome, grounds, xref =
      match r.C.CountryChart.outcome with
      | C.Outcome.LicenseRequired gs -> ("LicenseRequired", gs, None)
      | C.Outcome.NoChartRequirement -> ("NoChartRequirement", [||], None)
      | C.Outcome.NoChartRequirementButSeeOtherProvision ->
        ("NoChartRequirementButSeeOtherProvision", [||], None)
      | C.Outcome.CrossReference n ->
        ("CrossReference", [||], Some (E.no_cells_to_string n))
      | C.Outcome.NotOnChart -> ("NotOnChart", [||], None)
    in
    U.obj
      [|
        ("outcome", U.inject (Js.string outcome));
        ( "cross_reference",
          match xref with
          | Some x -> U.inject (Js.string x)
          | None -> U.inject Js.null );
        ("grounds", U.inject (Js.array (Array.map ground grounds)));
        ("marked_columns", U.inject (columns r.C.CountryChart.marked_columns));
        ( "footnotes_to_check",
          U.inject (Js.array (Array.map int_of r.C.CountryChart.footnotes_to_check)) );
        ("trace", U.inject (Js.string trace));
      |]
  | Stdlib.Error m ->
    U.obj
      [|
        ("error", U.inject (Js.string m)); ("trace", U.inject (Js.string trace));
      |]

(* § 736.2(b): the General Prohibitions. *)
let place (v : U.any) : S734_13.Place.t =
  match to_str v with
  | "UnitedStates" -> S734_13.Place.UnitedStates
  | s -> S734_13.Place.Abroad (E.country_of_string s)

let places o k = to_array place (field o k)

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
    subject_under_734_4_a_8_or_734_9_k =
      bool_f v "subject_under_734_4_a_8_or_734_9_k";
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
    subject_under_734_4_a_9_or_734_9_e_3 =
      bool_f v "subject_under_734_4_a_9_or_734_9_e_3";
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
        ("ns_hong_kong_not_determined", ns r.ns_hong_kong_not_determined);
        ("rs_hong_kong_not_determined", rs r.rs_hong_kong_not_determined);
        ("general_order_6_to_check", flag r.general_order_6_to_check);
        ("license_to_all_destinations", flag r.license_to_all_destinations);
        ("ccl_requirement_not_in_742_6", flag r.ccl_requirement_not_in_742_6);
        ( "uncoded_chart_footnotes",
          U.inject
            (Js.array
               (Array.map (fun z -> Js.number_of_float (Z.to_float z)) r.uncoded_chart_footnotes)) );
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
  | SubjectUnder7344A8Or7349K -> "subject_under_734_4_a_8_or_734_9_k"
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
  | SubjectUnder7344A9Or7349E3 -> "subject_under_734_4_a_9_or_734_9_e_3"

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
         ("activities", U.inject (js_strings E.activity_names));
         ("nsRequirements", U.inject (js_strings E.ns_requirement_names));
         ("rsRequirements", U.inject (js_strings E.rs_requirement_names));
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

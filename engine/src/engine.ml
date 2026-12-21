(* Browser entry point for the ear-ala Catala model.

   Exposes a global [EarAla] object with:
   - [evaluate(input)]: runs S734_9.ForeignDirectProductRules on a plain JS
     object (shape documented in site/app.js) and returns
     { applicable_rules, subject_to_ear, trace } where [trace] is the Catala
     runtime's own execution trace, as a JSON string.
   - [countryGroups(name)]: the Country Groups (Supp. 1 to Part 740) the
     model puts a destination in.
   - [countries], [itemKinds]: the constructor names the form offers.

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
  }

let js_strings (a : string array) =
  Js.array (Array.map (fun s -> Js.string s) a)

let evaluate (input : U.any) =
  reset_trace ();
  let result_or_error =
    try
      let r =
        S734_9.foreign_direct_product_rules
          {
            S734_9.ForeignDirectProductRules_in.item_in = item (field input "item");
            destination_in = country (field input "destination");
            transaction_in = transaction (field input "transaction");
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
    U.obj
      [|
        ( "applicable_rules",
          U.inject
            (js_strings
               (Array.map E.fdp_rule_to_string
                  r.S734_9.ForeignDirectProductRules.applicable_rules)) );
        ("subject_to_ear", U.inject (Js.bool r.subject_to_ear));
        ("trace", U.inject (Js.string trace));
      |]
  | Stdlib.Error m ->
    U.obj
      [|
        ("error", U.inject (Js.string m)); ("trace", U.inject (Js.string trace));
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
         ("countryGroups", U.inject (Js.wrap_callback country_groups));
         ("countries", U.inject (js_strings E.country_names));
         ("itemKinds", U.inject (js_strings E.item_kind_names));
       |])

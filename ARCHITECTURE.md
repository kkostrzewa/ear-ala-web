# Architecture

How ear-ala-web is built, how it runs in the browser, and how it depends on
[ear-ala](https://github.com/kkostrzewa/ear-ala), the Catala model of the
Export Administration Regulations (15 CFR 730–774).

> **Disclaimer.** This project is not legal advice. It is an experimental
> model, and its answers may be wrong, incomplete or out of date. See
> `README.md` and `NOTICE`.

## The two repositories

| | ear-ala | ear-ala-web |
|---|---|---|
| What it is | The model: regulation text quoted verbatim, Catala code under each quote, tests | A static web page that runs the model in the browser and shows its reasoning |
| Source of truth for | The regulation text, its reading, the code, review status, legal questions | Nothing about the law. Only the form, the conversion of values and the display |
| Language | Catala 1.3.2, Python tools | OCaml glue (`engine/`), JavaScript (`site/`), Python build tools |
| Checks | `clerk test`, `sync_check.py`, weekly eCFR drift check (GitHub Actions) | `tests/run.mjs` smoke tests and the disclaimer check, before each Pages deploy |
| Rules for agents | `ear-ala/CLAUDE.md` | `CLAUDE.md` here: do not re-implement the law, do not edit quoted text |

ear-ala-web holds ear-ala as a **git submodule** pinned to one commit. The
web page always shows that commit's model, never a newer one by accident,
and its About tab names the commit and the eCFR snapshot date.

```mermaid
flowchart LR
  subgraph model["ear-ala (model repository)"]
    direction TB
    ecfr["source/ecfr/DATE/*.xml<br/>pinned eCFR snapshot"]
    catala["ear/part_*/*.catala_en<br/>quotes + Catala code"]
    sync["ear/part_*/sync.toml<br/>hashes, review status, drafting notes"]
    readme["README.md<br/>Questions for legal review"]
    version["VERSION.md<br/>snapshot date"]
    tests["tests/*.catala_en<br/>clerk test"]
    ecfr -- "quoted word for word" --> catala
    catala --- sync
    catala --- tests
  end

  subgraph web["ear-ala-web (this repository)"]
    direction TB
    sub["ear-ala/<br/>git submodule, pinned commit"]
    build["tools/build.sh"]
    engine["site/engine.js<br/>compiled model"]
    law["site/data/law.js<br/>quotes, notes, sync status"]
    ui["site/index.html, app.js,<br/>trace.js, eccn.js, style.css"]
    sub --> build
    build --> engine
    build --> law
    engine --> ui
    law --> ui
  end

  model -- "submodule bump<br/>(by hand)" --> sub
  ui -- "GitHub Pages<br/>(pages.yml)" --> pages(["kkostrzewa.github.io/ear-ala-web"])
```

The dependency runs one way. ear-ala knows nothing about the web page.
ear-ala-web depends on ear-ala's compiled scopes and on the conventions of
its source files (listed under "Coupling" below).

## Build: from the model to `site/`

`tools/build.sh` turns the pinned model into three generated files. All are
committed, so the site works from a plain clone or download with no build
step, and the Pages workflow only uploads `site/`.

```mermaid
flowchart TD
  sub["ear-ala/ (submodule)"]
  subgraph s1["1. Catala to OCaml"]
    clerk["clerk build -b ocaml --trace<br/>(output in a temp dir; submodule stays clean)"]
    gen["engine/gen/<br/>libcatala + ear modules<br/>(Test_helpers removed,<br/>large integers made exact by tools/fix_integers.py)"]
    enums["tools/gen_enums.py<br/>reads the generated .mli files"]
    tables["engine/gen/ear/Enum_tables.ml<br/>string to constructor tables"]
    clerk --> gen --> enums --> tables
  end
  subgraph s2["2. OCaml to JavaScript"]
    glue["engine/src/engine.ml<br/>JS to model types and back"]
    dune["dune build --profile release<br/>js_of_ocaml --opt 3, -linkall"]
    ejs["site/engine.js<br/>(header records the ear-ala commit)"]
    glue --> dune --> ejs
  end
  subgraph s3["3. Text and status"]
    extract["tools/extract_law.py"]
    ljs["site/data/law.js<br/>window.EAR_LAW"]
    extract --> ljs
    extractccl["tools/extract_ccl.py"]
    cjs["site/data/ccl.js<br/>window.EAR_CCL"]
    extractccl --> cjs
  end
  smoke["4. node tests/run.mjs"]
  sub --> clerk
  gen --> dune
  tables --> dune
  sub --> extract
  sub --> extractccl
  ejs --> smoke
  ljs --> smoke
  cjs --> smoke
```

1. **Catala to OCaml.** Catala 1.3.2 has no JavaScript backend, so
   `clerk build -b ocaml --trace` compiles the model to OCaml. `--trace`
   compiles in Catala's execution trace: every definition the model evaluates
   is recorded with its source position and the headings above it.
   `tools/fix_integers.py` then rewrites integers beyond 32 bits, which Catala
   writes as native OCaml integers and JavaScript would truncate, as exact ones
   ($25,000,000 is 2500000000 cents). The model is right as it stands, so this
   is done here and not in ear-ala.
2. **Enumeration tables.** `tools/gen_enums.py` reads the generated `.mli`
   files and writes `Enum_tables.ml`, which maps constructor names (countries,
   Country Groups, item kinds, FDP rules, chart columns, …) to strings and
   back. The form's drop-downs come from these tables, so they always match
   the model.
3. **OCaml to JavaScript.** `engine/src/engine.ml` is the only hand-written
   OCaml. It converts plain JS objects to the model's input types, calls the
   scopes and converts the outputs back. dune and js_of_ocaml compile it,
   with the generated model and `zarith_stubs_js` for arbitrary-precision
   numbers, into `site/engine.js`. js_of_ocaml runs with `--Werror`, so an
   integer that is still too large stops the build.
4. **Text and status.** `tools/extract_law.py` reads the `.catala_en` files
   listed in its `ROOTS`, each Part's `sync.toml`, ear-ala's README ("Questions
   for legal review") and `VERSION.md`, and writes `site/data/law.js`. It copies
   quotes exactly; it never edits regulation text. `tools/extract_ccl.py` copies
   the text of the Commerce Control List entries and the reasons why the model's
   Country Chart table refuses some of them to `site/data/ccl.js`. It stops if the
   text and the table are of different eCFR dates.
5. **Smoke tests.** `tests/run.mjs` loads the built files in Node and checks
   the wiring: the ECCN parser, the enumeration tables, known scenarios end to
   end, that every `§` heading in a trace exists in the extracted text, that
   every quoted paragraph has a sync entry, and that bad input is reported
   rather than thrown. It does not test the law; ear-ala's `clerk test` does
   that.

## Runtime: what happens in the browser

There is no server. `index.html` loads ten scripts in order, and nothing the
user enters leaves the page (a shared scenario travels in the URL fragment,
which browsers do not send to the server).

```mermaid
flowchart LR
  idx["index.html"] --> e["engine.js<br/>window.EarAla"]
  idx --> l["data/law.js<br/>window.EAR_LAW"]
  idx --> cd["data/ccl.js<br/>window.EAR_CCL"]
  idx --> cc["ccl.js<br/>suggestions, entry text"]
  idx --> s["status.js<br/>sync status strip"]
  gh["ear-ala status branch<br/>sync-status.json"] -. "fetched on load" .-> s
  l --> s
  idx --> c["eccn.js<br/>parseEccn, formatEccn"]
  idx --> t["trace.js<br/>explain, explainItem, explainScope"]
  idx --> g["gp.js<br/>General Prohibitions fields and labels"]
  idx --> x["exceptions.js<br/>License Exceptions fields and labels"]
  idx --> a["app.js<br/>form, tabs, rendering"]
  a --> e
  a --> l
  a --> c
  a --> t
  a --> g
  a --> x
  a --> cc
  a --> cd
  t --> l
```

```mermaid
sequenceDiagram
  actor U as User
  participant A as app.js
  participant C as eccn.js
  participant E as engine.js (EarAla)
  participant M as Compiled Catala scopes
  participant T as trace.js
  participant L as law.js (EAR_LAW)

  U->>A: fill in the form (facts and judgment calls)
  A->>C: parseEccn("3A090") for each ECCN typed
  C-->>A: {category, group, entry, paragraph}
  A->>E: evaluate(input)
  E->>M: S734_3.ItemsSubjectToEar (calls § 734.4 and § 734.9 scopes)
  M-->>E: outputs + Catala trace
  E-->>A: {subject_to_ear, grounds, excluded, fdp_rules, …, trace (JSON)}
  A->>E: chart(input)
  E->>M: S738_4.CountryChart
  M-->>E: outcome + trace
  E-->>A: {outcome, grounds, marked_columns, footnotes_to_check, trace}
  A->>E: generalProhibitions(input), once the kind of transaction is chosen
  E->>M: S736_2.GeneralProhibitions
  M-->>E: ten answers, § 742.4(a), § 742.6(a) and § 746.8(a) requirements, trace
  E-->>A: {prohibitions, ns_requirements, rs_requirements, …, trace}
  A->>E: lvs(input) and gbs(input), once their own questions are answered
  E->>M: S740_3.LicenseExceptionLvs, S740_4.LicenseExceptionGbs (both call § 740.2)
  M-->>E: unmet terms, restrictions, availability, trace
  E-->>A: {availability, unmet_terms, restrictions, …, trace}
  A->>T: explain(trace, known paragraph headings)
  T-->>A: evaluated definitions grouped by "§ cite" heading
  A->>L: look up each cite
  L-->>A: verbatim quote, commentary, sync and review status
  A-->>U: result, each test linked to its paragraph
```

### The pieces

| File | Role |
|---|---|
| `engine.js` | The model, compiled. Exposes `EarAla.evaluate`, `EarAla.chart`, `EarAla.generalProhibitions`, `EarAla.factsThatMatter`, `EarAla.lvs`, `EarAla.gbs`, `EarAla.restrictionsOn`, `EarAla.restrictionFactsThatMatter`, `EarAla.exceptionRoutes`, `EarAla.suggestions`, `EarAla.countryGroups` and the constructor lists the form offers (`countries`, `itemKinds`, `exclusions`, `submissionRecipients`, `prepublicationReviews`, `patentDocuments`, `forms`, `encryptionAuthorizations`, `chartColumns`, `activities`, `nsRequirements`, `rsRequirements`, `restrictions`, `lvsTerms`, `gbsTerms`). |
| `data/law.js` | `window.EAR_LAW`: `model_commit`, `model_commit_date`, `snapshot_date`, `docs` (per file: headings and paragraph blocks with `cite`, `quote`, `notes`, `code`, `sync`) and `readme_questions`. |
| `data/ccl.js` | `window.EAR_CCL`: the text of the Commerce Control List `entries`, their `ecfr_date`, and `refused`: why the Country Chart table could not read an entry. |
| `ccl.js` | Words the suggestions that `EarAla.suggestions` gives for an ECCN, compares them with the answers in the form, and draws the entry's text. It says nothing about what an ECCN controls. No suggestion is given where the model gives none, with the reason. |
| `status.js` | The sync status strip. Fetches `sync-status.json` from ear-ala's `status` branch (raw.githubusercontent.com, which allows cross-origin reads) and words it. Anything missing, unreadable or over 15 days old is shown as unknown. It compares the file's `model_commit` with `law.js`: a different commit is said on the page, and a different eCFR date makes the state unknown, because the result is then about other quotes. |
| `eccn.js` | Parses ECCNs as typed ("3B001.c.1", "EAR99") into the paragraph-path shape the model uses (letters a–z as 1–26), and back. Syntax only: it says nothing about what an ECCN controls. |
| `gp.js` | The form fields, labels and input conversion for the General Prohibitions. The model has no "unknown", so a blank goes in as "no"; this file lists the blanks and the page shows them. It never says which facts matter for an ECCN. |
| `exceptions.js` | The same for License Exceptions LVS and GBS and the restrictions of § 740.2, and the parser for a provision as typed ("740.9(a)(4)"; syntax only). It has words for "not available" and "not determined" only: the engine reports an answer of "available" as an error. |
| `trace.js` | Groups the Catala trace by the innermost `#### § <cite>` heading of the code that ran. It knows the heading convention, not the regulation. |
| `app.js` | The four tabs (Check an item, Read the rules, Questions for legal review, About), the form state, the scenario link (`#s=…`) and the rendering. |

### Why the trace can be explained without knowing the law

Every quoted paragraph in ear-ala sits under a `#### § <cite>` heading, and
its code goes directly underneath. Catala records the headings above each
definition in the source position of every trace node. So "which paragraphs
did this answer depend on" is a grouping of the model's own trace by heading.
`trace.js` does that grouping and nothing else, and `app.js` then shows the
quote stored under the same heading in `law.js`.

## Rules that keep the two in step

* **No law in this repository.** Code here converts values, groups the trace
  and renders. It never tests an ECCN, a country or any other condition from
  the regulation. If the page needs a new answer, the model must compute it.
* **No regulation text edited here.** Quotes come from ear-ala through
  `extract_law.py`. A wrong quote is fixed in ear-ala.
* **Judgment calls stay inputs.** Classification, "direct product" lineage,
  "knowledge", Entity List status and the like are form fields, as they are
  model inputs.
* **The disclaimer** is in `README.md`, `NOTICE`, `site/index.html` and this
  file; `tools/check_disclaimer.py` checks them before every commit and
  before each deploy.

## Coupling: what in ear-ala this repository relies on

A change to any of these in ear-ala needs a matching change here, at the next
submodule bump.

| ear-ala | Used by | Breaks if |
|---|---|---|
| Scopes `S734_3.ItemsSubjectToEar`, `S738_4.CountryChart`, `S736_2.GeneralProhibitions`, `S740_3.LicenseExceptionLvs`, `S740_4.LicenseExceptionGbs`, `S740_2.RestrictionsOnLicenseExceptions`, the two `FactsThatMatter` and their input and output structures | `engine/src/engine.ml` | A field is added, renamed or retyped: the OCaml no longer compiles. |
| Enumerations listed in `ENUMS` (module and type names) | `tools/gen_enums.py` | An enumeration is renamed or moved to another module. |
| The `.catala_en` files listed in `ROOTS` | `tools/extract_law.py` | A file is renamed, or a new top-level file is added and not listed (its paragraphs are then missing from the page). |
| `#### § <cite>` headings, quote as the first paragraph after them | `extract_law.py`, `trace.js` | The heading convention changes. |
| `Supp1_774_chart_columns.requirements` and the functions of `Supp1_774_section_references` | `engine.ml` (`suggestions`) | An answer or a field is added or renamed: the OCaml no longer compiles, or `site/ccl.js` has no words for it. |
| `ear/part_774/supp1_774_entries.json` and the list under "## Entries refused" in the chart columns module | `tools/extract_ccl.py` | A block of a new kind is added, or the list changes its form (the build then stops). |
| Questions 165 and 167 in the README | warnings in `site/ccl.js` | The questions are renumbered. |
| `sync.toml` fields (`text_hash`, `reviewed_by`, `drafting_notes`, …) | `extract_law.py`, "Read the rules" badges | Fields are renamed. |
| `## Questions for legal review` section in README.md | `extract_law.py` | The heading is renamed. |
| "as of YYYY-MM-DD" in VERSION.md | `extract_law.py` (About tab) | The wording changes. |
| `sync-status.json` on the `status` branch, `schema_version` 1 (fields in ear-ala's README) | `site/status.js`, at run time and not at a submodule bump | The file moves or its version goes up: the strip says unknown. |
| `Test_helpers` module | `build.sh` removes it from the build | It is renamed. |

## Moving to a newer model

```mermaid
sequenceDiagram
  participant M as ear-ala main
  participant W as ear-ala-web branch
  participant B as tools/build.sh
  participant P as GitHub Pages

  Note over M: model change merged (clerk test, sync check pass in CI)
  W->>M: git -C ear-ala pull origin main
  W->>B: tools/build.sh
  B-->>W: site/engine.js, law.js, ccl.js rebuilt, smoke tests pass
  Note over W: update engine.ml, app.js, ROOTS or ENUMS if the model's interface changed
  W->>W: python3 tools/check_disclaimer.py
  W->>W: commit submodule bump + rebuilt files together, PR, merge
  W->>P: push to main runs pages.yml (disclaimer, smoke tests, deploy)
```

The submodule bump and the rebuilt `engine.js`, `law.js` and `ccl.js` go in one
commit, so the committed site always matches the commit it names.

## Extending the page to new parts of the model

The page covers the scopes `engine.ml` calls. When ear-ala adds a new
top-level scope, or the page is to run one it does not run yet, the page needs, in this repository:

1. a new export in `engine/src/engine.ml` converting its inputs and outputs;
2. any new enumerations added to `ENUMS` in `tools/gen_enums.py`;
3. the new `.catala_en` files added to `ROOTS` in `tools/extract_law.py`;
4. form fields and result rendering in `site/app.js`;
5. a smoke test in `tests/run.mjs` that the new scope runs and its trace maps
   to quoted paragraphs.

None of these steps decides anything about the law; if one seems to need
to, the logic belongs in ear-ala.

## Deployment and checks

`.github/workflows/pages.yml` runs on every push to `main` (and by hand). It
checks the disclaimer, runs the smoke tests in Node 22, and publishes `site/`
to GitHub Pages. It does not rebuild the model: the published page is
exactly the committed `site/`. The model's own tests run in ear-ala's CI, not
here.

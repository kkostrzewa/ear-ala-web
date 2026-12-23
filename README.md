# ear-ala-web

Browser interface for [ear-ala](https://github.com/kkostrzewa/ear-ala): enter
the judgment calls, see whether an item is subject to the EAR under § 734.3
(including de minimis, § 734.4, the Foreign-Direct Product rules, § 734.9, and
the exclusions in §§ 734.7, 734.8 and 734.10),
whether the Commerce Country Chart (§ 738.4) requires a license to the
destination, whether General Prohibitions One to Three and part of Six (§ 736.2(b)) apply,
whether § 746.8(a)(1) to (a)(3) (Russia and Belarus) require a license, and
what bars License Exceptions LVS (§ 740.3) and GBS (§ 740.4), traced to the
verbatim regulation text.

> **Disclaimer.** This project is not legal advice. It is an experimental
> model that no lawyer has reviewed, and its answers may be wrong, incomplete
> or out of date. Do not rely on it to decide whether an item is subject to
> the EAR or needs a license. Check the current regulations and consult the
> Bureau of Industry and Security or qualified export-control counsel. The
> same disclaimer is in `NOTICE`, which redistributions must keep
> (Apache-2.0, section 4(d)).

## Using it

Go to <https://kkostrzewa.github.io/ear-ala-web/>, or open
`site/index.html` from a clone or download. That is all: there is no server and
nothing to install, and nothing you enter leaves your computer. To hand it to
someone, send them the `site/` folder (or a zip of it).

The page has four tabs:

* **Check an item.** A form for the facts and judgment calls the model takes
  as inputs (classification, U.S. origin, U.S. content and its value,
  "direct product" lineage, "knowledge", Entity List footnotes, the destination, the § 734.3(b)
  exclusions and the facts behind them, the item's Country Chart column
  identifiers, the kind of transaction, and the facts §§ 742.4(a), 742.6(a),
  746.8(a)(12) and 740.2 to 740.4 ask about). The result
  gives the § 734.3(a) grounds that make the item subject to the EAR and any
  exclusion that takes it out, then what §§ 742.4(a), 742.6(a) and
  746.8(a)(1) to (a)(3) require and the ten General Prohibitions (Four, Five and Seven
  to Ten are always "not modelled", and Six never "does not apply"), then License Exceptions LVS and GBS, then what the Commerce Country Chart says for
  the destination (§ 738.4: each "X" or footnote that requires a license, or
  why the chart does not answer), then the § 734.4 de minimis tests and every
  § 734.9 rule, each test with the paragraph it comes from. "No X" is not "no
  license required": most of General Prohibitions Four to Ten is not modelled.
  For LVS and GBS the answer is "not available, on your answers", with each unmet
  term and each § 740.2 restriction, or "not determined": the model never says
  that a License Exception is available, and neither does the page, which also
  says that it does not check the own terms of the others in part 740. If you
  name another provision, such as § 740.9(a)(4), it checks that one against
  § 740.2 alone: "barred" or "not determined". It asks for the exact paragraph,
  because § 740.2 often allows only some. An exception does not run
  until its own questions are answered, because a blank price would be $0.
  A blank answer counts as "no", which can hide a license requirement, so the
  result lists the blanks that can matter for the item. Which ones can is the
  model's answer (`S736_2.FactsThatMatter`, `S740_2.FactsThatMatter`), for the
  ECCN exactly as entered. A bar that can rest on a blank answer says so.
  Whether § 734.4(a)(8) excludes an item is the model's answer too, from the facts
  about the reexporting entity. The page says when it rests on missing answers, on
  Hong Kong or on a reading that may be wrong, and warns on an old link that
  answered it directly. A blank answer about the § 746.8(a)(12) exclusions lets the
  requirement stand, and the page says when the country of shipment could change that.
  When you enter the item's ECCN, the page suggests six answers read from the text of its
  entry on the Commerce Control List: the Country Chart columns, whether the entry
  refers to another provision (and to one other than §§ 742.4(a) and 742.6(a)), and
  whether it references § 742.4(a)(5), § 742.6(a)(10) or (a)(15). Each is marked as a
  suggestion, can be changed, and stands beside the entry's own text and its eCFR date.
  Where the entry could not be read reliably, where paragraphs within the one entered
  differ, or where no row covers it, the field stays blank and the page says which: that
  is never "no license required". Changing the ECCN replaces all six. Opening a link does not:
  its answers stay, and the page shows where they differ from the suggestions. The
  classification itself stays your call.
  Click a paragraph to read its text. "Copy a link to this scenario" puts the
  whole form in a link, so a result can be sent back for discussion. If a newer
  form asks for facts that an old link does not hold, the page says so.
* **Read the rules.** Every quoted paragraph, word for word from the eCFR,
  with the model's plain-English reading under it, its sync and review status,
  and (optionally) the Catala code.
* **Questions for legal review.** The list from ear-ala's README, then every
  note recorded against a paragraph in its sync manifest.
* **About.** Scope, what stays an input, and which model and eCFR snapshot the
  page was built from.

Under the disclaimer, on every tab, a strip says how much of the EAR ear-ala
implements and whether its quotes still match the eCFR: *in sync*, *out of
date* or *unknown*. The page reads this from a file that ear-ala publishes on
GitHub, which is the only request it makes to another site; it sends nothing
you entered. If the file cannot be loaded, or its last successful check is over
15 days old, the strip says *unknown*. It also says so if the page runs another
model than the one the file describes. *In sync* is about the quoted text only,
so in every state the strip also says that no person has reviewed the code.

## How it works

`ARCHITECTURE.md` describes the build, the runtime and the relationship with
ear-ala in more detail, with diagrams.

```
ear-ala/ (git submodule)  --clerk build -b ocaml --trace-->  OCaml
OCaml  --dune + js_of_ocaml-->  site/engine.js
ear-ala/*.catala_en, sync.toml, README  --tools/extract_law.py-->  site/data/law.js
ear-ala/ear/part_774 (entry text)  --tools/extract_ccl.py-->  site/data/ccl.js
```

* **The model is not re-implemented here.** Catala 1.3.2 has no JavaScript
  backend, so the model is compiled to OCaml by Catala and then to JavaScript
  by js_of_ocaml. `engine/src/engine.ml` only converts form values to the
  model's types and back, and runs `S734_3.ItemsSubjectToEar`, which calls the
  § 734.4 and § 734.9 scopes, `S738_4.CountryChart` for the chart,
  `S736_2.GeneralProhibitions`, `S740_3.LicenseExceptionLvs`,
  `S740_4.LicenseExceptionGbs` and, for any other provision,
  `S740_2.RestrictionsOnLicenseExceptions`. Money is entered in dollars and passed to the
  model in cents; the model does the de minimis arithmetic.
* **The trace is Catala's own.** The OCaml is generated with `--trace`, so the
  compiled model records each definition it evaluates with its source
  position. Each position carries the headings above it in the `.catala_en`
  file, and every quoted paragraph sits under a `#### § <cite>` heading, so
  `site/trace.js` can group the evaluation by paragraph without knowing
  anything about the regulation.
* **The model is pinned.** `ear-ala` is a submodule at a fixed commit. The
  About tab shows that commit. To move to a newer model, update the submodule
  and rebuild.

## Building

Needs the Catala 1.3.2 toolchain from `ear-ala/tools/setup_catala.sh`, plus,
in the same opam switch:

```bash
opam install js_of_ocaml-compiler js_of_ocaml zarith_stubs_js
```

Then:

```bash
git submodule update --init
git -C ear-ala pull origin main   # only to move to a newer model
tools/build.sh                    # writes site/engine.js, site/data/law.js and ccl.js, runs the tests
python3 tools/check_disclaimer.py
```

The built files are committed, so the site works straight from a clone or a
download, with no build. Each push to `main` publishes `site/` to GitHub Pages
(`.github/workflows/pages.yml`), after the disclaimer check and smoke tests.

## Layout

```
ARCHITECTURE.md          how the site is built and how it depends on ear-ala
ear-ala/                 the model (git submodule)
engine/src/engine.ml     JS <-> model types; exports window.EarAla
tools/build.sh           model -> site/engine.js, site/data/law.js, site/data/ccl.js
tools/fix_integers.py    keeps integers beyond 32 bits exact in JavaScript
tools/gen_enums.py       string <-> constructor tables read from the generated .mli
tools/extract_law.py     quotes, commentary, code, sync status -> site/data/law.js
tools/extract_ccl.py     text of the Commerce Control List entries -> site/data/ccl.js
tools/check_disclaimer.py  fails if the disclaimer is missing
site/                    the static site (open index.html)
tests/run.mjs            smoke tests of the built engine and the trace wiring
```

`tests/run.mjs` checks the wiring, not the law. The model's own tests in
`ear-ala/tests` check the law as the model reads it.

## License

Apache License 2.0; see `LICENSE` and `NOTICE`. The quoted regulation text is
a U.S. Government work in the public domain and is not covered by the license.

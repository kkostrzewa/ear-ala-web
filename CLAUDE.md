# Instructions for agents working in this repository

Read `README.md` first. The model itself, and its rules for agents, live in
the `ear-ala` submodule (`ear-ala/CLAUDE.md`, `ear-ala/PLAN.md`).

## Disclaimer: always keep it

This project must always say that it is not legal advice.

* `README.md`, `NOTICE` and `site/index.html` must each contain the exact
  sentence "This project is not legal advice." Keep the banner at the top of
  the page, visible on every tab.
* Run `python3 tools/check_disclaimer.py` before every commit.
* Any new user-facing page or document carries the same disclaimer.

## Do not re-implement the law here

* The answer and the trace come from the compiled Catala model. Code in this
  repo converts values and groups the model's own trace by paragraph. It must
  not test ECCNs, countries or any other condition from the regulation.
* Quoted text comes from the model by `tools/extract_law.py`. Never edit
  regulation text in this repo; fix it in `ear-ala`.
* Judgment calls (classification, "direct product" lineage, "knowledge",
  Entity List status) stay form inputs.

## Changing the model

Don't edit `ear-ala/` from here. Change ear-ala in its own repository, then
move the submodule and run `tools/build.sh`. Commit the rebuilt
`site/engine.js` and `site/data/law.js` with the submodule bump.

## License

Apache-2.0 (`LICENSE`, `NOTICE`).

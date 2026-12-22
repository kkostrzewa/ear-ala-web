// Turn the Catala runtime's execution trace into a per-paragraph explanation.
//
// The trace is produced by the compiled model itself (Catala's --trace). Each
// node carries the source position of the code that ran, including the
// "law_headings" above it in the .catala_en file. Quoted paragraphs sit under
// "#### § <cite>" headings, so a node whose innermost heading is "§ <cite>"
// came from code written under that paragraph. Nothing here interprets the
// regulation: it only groups what the model evaluated by paragraph.
(function (root) {
  "use strict";

  function innerHeading(pos) {
    return pos && pos.law_headings && pos.law_headings.length ? pos.law_headings[0] : null;
  }

  // All paragraph headings ("§ 734.9(c)(2)") under a node, excluding nested
  // scope calls, which are explained separately.
  function paragraphsUnder(nodes, known, acc) {
    for (const n of nodes || []) {
      const h = innerHeading(n.pos);
      if (h && known.has(h)) acc.add(h);
      if (n.element.kind === "exception" && n.element.cons_pos) {
        const hc = innerHeading(n.element.cons_pos);
        if (hc && known.has(hc)) acc.add(hc);
      }
      if (n.element.kind !== "scope_call") paragraphsUnder(n.trace, known, acc);
    }
    return acc;
  }

  // Explain one scope call: its variables, their values, and the paragraphs
  // whose code defined them.
  function explainScopeCall(call, known) {
    const steps = [];
    // Definitions of the callee's inputs given by the caller, e.g.
    // "definition product_scope.item_qualifies_for_plant equals ...", arrive
    // as exception nodes naming the variable.
    const fromCaller = {};
    for (const n of call.trace || []) {
      const e = n.element;
      if (e.kind === "exception" && e.var) {
        const set = (fromCaller[e.var.name] = fromCaller[e.var.name] || new Set());
        paragraphsUnder([n], known, set);
      }
    }
    for (const n of call.trace || []) {
      const e = n.element;
      if (e.kind !== "scope_var") continue;
      const paras = new Set(fromCaller[e.name] || []);
      paragraphsUnder(n.trace, known, paras);
      const nested = (n.trace || []).find((c) => c.element.kind === "scope_call");
      let value = n.value;
      // Context variables with a default arrive as {"Present": [value, position]}.
      if (value && typeof value === "object" && Array.isArray(value.Present)) value = value.Present[0];
      // Paragraphs whose rule fired: exceptions that evaluated to true, e.g.
      // the one exclusion in § 734.3(b) that applies.
      const fired = new Set();
      for (const c of n.trace || []) {
        if (c.element.kind === "exception" && c.value === true) paragraphsUnder([c], known, fired);
      }
      const step = {
        name: e.name,
        fired: [...fired],
        value,
        isInput: e.input === "only_input",
        // An input whose definition the caller wrote under a quoted paragraph,
        // e.g. item_qualifies_for_direct_product in a product scope.
        definedByCaller: Boolean(fromCaller[e.name] && fromCaller[e.name].size),
        isFunction: n.value === "<function>",
        declHeadings: (e.decl_pos && e.decl_pos.law_headings) || [],
        paragraphs: [...paras],
      };
      if (nested) step.sub = explainScopeCall(nested, known);
      steps.push(step);
    }
    return { scope: call.element.name, steps };
  }

  // known: Set of paragraph headings, e.g. "§ 734.9(c)(2)".
  function explain(trace, known) {
    const rules = [];
    for (const n of trace) {
      const e = n.element;
      if (e.kind !== "scope_var") continue;
      const call = (n.trace || []).find((c) => c.element.kind === "scope_call");
      if (!call) continue;
      const x = explainScopeCall(call, known);
      const applies = x.steps.find((s) => s.name === "applies");
      rules.push({
        variable: e.name,
        scope: x.scope,
        applies: applies ? applies.value === true : null,
        // The "## § 734.9(c) 9x515 FDP rule" heading that declares the scope.
        title: applies ? applies.declHeadings[1] || applies.declHeadings[0] : x.scope,
        steps: x.steps,
      });
    }
    return rules;
  }

  // The top-level § 734.3 scope: its own variables (the grounds in (a) and the
  // exclusions in (b)), the § 734.4 de minimis call, and the § 734.9 FDP rules
  // inside the "fdp" sub-scope, with that scope's own variables ("fdpSteps").
  function explainItem(trace, known) {
    const top = explainScopeCall({ element: { name: "ItemsSubjectToEar" }, trace }, known);
    const callOf = (name) => {
      const v = trace.find((n) => n.element.kind === "scope_var" && n.element.name === name);
      return v && (v.trace || []).find((c) => c.element.kind === "scope_call");
    };
    const fdpCall = callOf("fdp");
    const dmCall = callOf("de_minimis");
    return {
      steps: top.steps.filter((s) => !s.sub),
      rules: fdpCall ? explain(fdpCall.trace, known) : [],
      fdpSteps: fdpCall ? explainScopeCall(fdpCall, known).steps.filter((s) => !s.sub) : [],
      deMinimis: dmCall ? explainScopeCall(dmCall, known) : null,
    };
  }

  // Every paragraph heading the trace mentions, for consistency checks.
  function allHeadings(trace, acc) {
    acc = acc || new Set();
    for (const n of trace || []) {
      for (const p of [n.pos, n.element.decl_pos, n.element.cons_pos]) {
        for (const h of (p && p.law_headings) || []) acc.add(h);
      }
      allHeadings(n.trace, acc);
    }
    return acc;
  }

  // A scope run on its own (not as a sub-scope), e.g. § 738.4's CountryChart.
  function explainScope(trace, known, name) {
    return explainScopeCall({ element: { name }, trace }, known);
  }

  const api = { explain, explainItem, explainScope, allHeadings };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TraceExplain = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

// Parse ECCNs typed by a person into the shape the engine expects.
// "EAR99" -> null; "3A001.a.4" -> {category:3, group:"A", entry:1,
// paragraph:[["L",1],["N",4]]}. Letters a-z are 1-26, as in ear-ala's
// common/ear_types.catala_en.
(function (root) {
  "use strict";

  function parseEccn(raw) {
    const s = String(raw || "").trim();
    if (!s) throw new Error("Enter an ECCN, or EAR99.");
    if (/^ear\s*99$/i.test(s)) return null;
    const m = /^(\d)([A-Ea-e])(\d{3})((?:\.[A-Za-z0-9]+)*)$/.exec(s);
    if (!m) throw new Error(`"${s}" is not an ECCN such as 3A090, 3B001.c.1 or EAR99.`);
    const paragraph = m[4]
      .split(".")
      .filter(Boolean)
      .map((step) => {
        if (/^[a-zA-Z]$/.test(step)) return ["L", step.toLowerCase().charCodeAt(0) - 96];
        if (/^\d+$/.test(step)) return ["N", parseInt(step, 10)];
        throw new Error(`"${step}" in ${s} is not a single letter or a number.`);
      });
    return {
      category: parseInt(m[1], 10),
      group: m[2].toUpperCase(),
      entry: parseInt(m[3], 10),
      paragraph,
    };
  }

  function parseEccnList(raw) {
    return String(raw || "")
      .split(/[,;\s]+/)
      .filter(Boolean)
      .map(parseEccn);
  }

  function formatEccn(c) {
    if (!c) return "EAR99";
    const steps = c.paragraph.map(([k, n]) => (k === "L" ? String.fromCharCode(96 + n) : String(n)));
    return `${c.category}${c.group}${String(c.entry).padStart(3, "0")}` + steps.map((x) => "." + x).join("");
  }

  const api = { parseEccn, parseEccnList, formatEccn };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Eccn = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

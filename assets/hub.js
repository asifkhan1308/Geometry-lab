// All tools page: search and the Ready / Planned filter.
(() => {
  const q = document.getElementById("hubq"), none = document.getElementById("hubnone"), btns = [...document.querySelectorAll(".hubf button")];
  let f = "all";
  function run() {
    const words = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean); let shown = 0;
    document.querySelectorAll(".hubsec").forEach((sec) => {
      let n = 0;
      sec.querySelectorAll(".hubc").forEach((c) => {
        const plan = c.classList.contains("plan"), ok = (f === "all" || (f === "plan") === plan) && words.every((w) => c.dataset.k.includes(w));
        c.hidden = !ok; if (ok) n++;
      });
      sec.hidden = !n; shown += n;
    });
    none.hidden = !!shown;
  }
  q.addEventListener("input", run);
  btns.forEach((b) => b.addEventListener("click", () => { f = b.dataset.f; btns.forEach((x) => x.setAttribute("aria-pressed", String(x === b))); run(); }));
  const p = new URLSearchParams(location.search).get("q"); if (p) { q.value = p; run(); }
  addEventListener("keydown", (e) => { if (e.key === "/" && document.activeElement !== q && !e.target.closest("input,textarea,select")) { e.preventDefault(); q.focus(); } });
})();

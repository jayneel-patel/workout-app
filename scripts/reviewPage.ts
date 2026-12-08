/** Single-file UI for the V8 review server. All data is inserted with textContent (never innerHTML). */
export const PAGE_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Import spot-check</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  :root { --bg:#0f1115; --card:#181b22; --line:#2a2f3a; --text:#e6e8ee; --dim:#9aa3b2; --ok:#2ea043; --bad:#f85149; --warn:#d29922; }
  * { box-sizing: border-box; }
  body { margin:0; font:14px/1.45 -apple-system, system-ui, sans-serif; background:var(--bg); color:var(--text); }
  header { position:sticky; top:0; z-index:5; background:#12151bee; backdrop-filter:blur(6px); border-bottom:1px solid var(--line); padding:10px 16px; }
  h1 { font-size:16px; margin:0 0 6px; }
  .bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
  select, input[type=search], button { background:#222733; color:var(--text); border:1px solid var(--line); border-radius:6px; padding:5px 8px; font:inherit; }
  button { cursor:pointer; } button:hover { background:#2b3140; }
  .stats span { margin-right:12px; color:var(--dim); } .stats b { color:var(--text); }
  main { max-width:1300px; margin:0 auto; padding:16px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:10px; margin-bottom:16px; overflow:hidden; }
  .card.s-matches { border-left:4px solid var(--ok); } .card.s-mismatch { border-left:4px solid var(--bad); } .card.s-unsure { border-left:4px solid var(--warn); }
  .head { padding:8px 12px; display:flex; flex-wrap:wrap; gap:8px; align-items:center; border-bottom:1px solid var(--line); }
  .title { font-weight:600; } .chip { font-size:11px; padding:1px 7px; border-radius:20px; background:#2a3042; color:#b8c2d8; }
  .cols { display:grid; grid-template-columns:1fr 1fr; } @media (max-width:900px){ .cols { grid-template-columns:1fr; } }
  .col { padding:8px 12px; min-width:0; } .col + .col { border-left:1px solid var(--line); }
  .col h3 { margin:0 0 4px; font-size:12px; color:var(--dim); text-transform:uppercase; letter-spacing:.05em; }
  pre { margin:0; white-space:pre-wrap; word-break:break-word; font:12.5px/1.45 ui-monospace, Menlo, monospace; }
  .review { padding:10px 12px; border-top:1px solid var(--line); display:flex; flex-wrap:wrap; gap:12px; align-items:flex-start; }
  .choices label { margin-right:12px; cursor:pointer; }
  textarea { flex:1 1 380px; min-height:56px; background:#10131a; color:var(--text); border:1px solid var(--line); border-radius:6px; padding:6px 8px; font:inherit; resize:vertical; }
  .saved { font-size:12px; color:var(--dim); min-width:80px; } .stale { color:var(--warn); }
  .pager { text-align:center; margin:12px 0 40px; }
</style>
</head>
<body>
<header>
  <h1>Import spot-check — compare your original notes with what would be stored</h1>
  <div class="bar">
    <select id="fStatus">
      <option value="all">All sessions</option><option value="unreviewed">Not reviewed yet</option>
      <option value="mismatch">Doesn't match</option><option value="unsure">Not sure</option><option value="matches">Matches</option>
      <option value="commented">Has a comment</option>
    </select>
    <select id="fReason"><option value="">Any reason</option></select>
    <select id="fFile"><option value="">Any file</option></select>
    <input id="fSearch" type="search" placeholder="Search text…" />
    <a href="/api/export"><button type="button">Download mismatches + comments</button></a>
  </div>
  <div class="stats" id="stats" style="margin-top:6px"></div>
</header>
<main id="list"></main>
<div class="pager"><button id="more" type="button">Show more</button></div>
<script>
(function () {
  var state = { cards: [], reviews: {}, summary: {} };
  var shown = 0, PAGE = 15, filtered = [];
  var $ = function (id) { return document.getElementById(id); };
  var timers = {};

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function reviewFor(c) { var r = state.reviews[c.key]; return r && r.textSha256 === c.textSha256 ? r : null; }

  function renderStats() {
    var s = state.summary, box = $("stats"); box.textContent = "";
    [["Reviewed", s.matches + s.mismatch + s.unsure + " / " + s.total], ["Match", s.matches], ["Mismatch", s.mismatch], ["Not sure", s.unsure], ["Remaining", s.unreviewed]]
      .forEach(function (p) { var sp = el("span", null, p[0] + " "); sp.appendChild(el("b", null, String(p[1]))); box.appendChild(sp); });
    if (s.stale) box.appendChild(el("span", "stale", s.stale + " review(s) are stale (source text changed)"));
  }

  function save(c, patch, indicator, card) {
    indicator.textContent = "Saving…";
    fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json", "X-Review": "1" }, body: JSON.stringify(Object.assign({ key: c.key }, patch)) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "failed"); return j; }); })
      .then(function (j) {
        state.reviews[c.key] = j.review; state.summary = j.summary; renderStats();
        indicator.textContent = "Saved ✓"; card.className = "card" + (j.review.status ? " s-" + j.review.status : "");
      })
      .catch(function (e) { indicator.textContent = "NOT saved: " + e.message; });
  }

  function buildCard(c) {
    var r = reviewFor(c);
    var card = el("div", "card" + (r && r.status ? " s-" + r.status : ""));
    var head = el("div", "head");
    head.appendChild(el("span", "title", c.file + " · lines " + c.startLine + "–" + c.endLine));
    head.appendChild(el("span", null, c.isoDate || "no date"));
    c.reasons.forEach(function (x) { head.appendChild(el("span", "chip", x.replace(/_/g, " "))); });
    card.appendChild(head);
    var cols = el("div", "cols");
    var a = el("div", "col"); a.appendChild(el("h3", null, "Original (verbatim)")); a.appendChild(el("pre", null, c.original));
    var b = el("div", "col"); b.appendChild(el("h3", null, "What would be stored")); b.appendChild(el("pre", null, c.parsed));
    cols.appendChild(a); cols.appendChild(b); card.appendChild(cols);

    var rev = el("div", "review"), choices = el("div", "choices"), saved = el("div", "saved", r ? "Saved ✓" : "");
    [["matches", "✔ Matches"], ["mismatch", "✘ Doesn't match"], ["unsure", "? Not sure"]].forEach(function (o) {
      var lab = el("label"), inp = document.createElement("input");
      inp.type = "radio"; inp.name = "st-" + c.key; inp.value = o[0]; inp.checked = !!(r && r.status === o[0]);
      inp.addEventListener("change", function () { save(c, { status: o[0] }, saved, card); });
      lab.appendChild(inp); lab.appendChild(document.createTextNode(" " + o[1])); choices.appendChild(lab);
    });
    var ta = document.createElement("textarea");
    ta.placeholder = "Comment — e.g. “line 3 should be 135 not 185”, “this was at the other gym”, “the 5 is partial reps”…";
    ta.value = r ? r.comment : "";
    ta.addEventListener("input", function () {
      saved.textContent = "Typing…"; clearTimeout(timers[c.key]);
      timers[c.key] = setTimeout(function () { save(c, { comment: ta.value }, saved, card); }, 500);
    });
    ta.addEventListener("blur", function () { clearTimeout(timers[c.key]); if (saved.textContent === "Typing…") save(c, { comment: ta.value }, saved, card); });
    rev.appendChild(choices); rev.appendChild(ta); rev.appendChild(saved); card.appendChild(rev);
    return card;
  }

  function applyFilter() {
    var st = $("fStatus").value, reason = $("fReason").value, file = $("fFile").value, q = $("fSearch").value.toLowerCase();
    filtered = state.cards.filter(function (c) {
      var r = reviewFor(c), s = r ? r.status : null;
      if (st === "unreviewed" && s) return false;
      if ((st === "mismatch" || st === "unsure" || st === "matches") && s !== st) return false;
      if (st === "commented" && !(r && r.comment.trim())) return false;
      if (reason && c.reasons.indexOf(reason) < 0) return false;
      if (file && c.file !== file) return false;
      if (q && (c.original + "\n" + c.parsed + "\n" + (r ? r.comment : "")).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    $("list").textContent = ""; shown = 0; more();
  }
  function more() {
    filtered.slice(shown, shown + PAGE).forEach(function (c) { $("list").appendChild(buildCard(c)); });
    shown = Math.min(filtered.length, shown + PAGE);
    $("more").textContent = shown < filtered.length ? "Show more (" + (filtered.length - shown) + " left)" : filtered.length + " session(s) shown";
    $("more").disabled = shown >= filtered.length;
  }

  fetch("/api/state").then(function (r) { return r.json(); }).then(function (s) {
    state = s; renderStats();
    var reasons = {}, files = {};
    s.cards.forEach(function (c) { files[c.file] = 1; c.reasons.forEach(function (x) { reasons[x] = 1; }); });
    Object.keys(reasons).sort().forEach(function (x) { var o = el("option", null, x.replace(/_/g, " ")); o.value = x; $("fReason").appendChild(o); });
    Object.keys(files).forEach(function (x) { var o = el("option", null, x); o.value = x; $("fFile").appendChild(o); });
    ["fStatus", "fReason", "fFile"].forEach(function (id) { $(id).addEventListener("change", applyFilter); });
    $("fSearch").addEventListener("input", applyFilter); $("more").addEventListener("click", more);
    applyFilter();
  });
})();
</script>
</body>
</html>`;

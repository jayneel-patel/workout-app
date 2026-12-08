/**
 * Local spot-check review page (V8).
 *   npm run verify:review                    open http://127.0.0.1:4173
 *   npm run verify:review -- --seed 7 --port 5000
 * Mark each session "Matches / Doesn't match / Not sure" and leave a comment; everything autosaves to
 * data-private/verification/review-seed-<seed>.json (git-ignored). Binds to localhost only.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { renderParsedSession } from "../src/lib/validation/sampling";
import { applyReview, hashText, loadReviews, saveReviews, sessionKey, summarizeReviews } from "../src/lib/validation/reviewStore";
import { loadSample } from "./sampleBuild";
import { PAGE_HTML } from "./reviewPage";

const args = process.argv.slice(2);
const arg = (n: string, d: string) => (args.includes(n) ? args[args.indexOf(n) + 1]! : d);
const seed = Number(arg("--seed", "20260101"));
const port = Number(arg("--port", "4173"));
const dir = path.resolve(args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "data-samples");

const { files, sample } = loadSample(dir, seed);
const byFile = new Map(files.map((f) => [f.fileName, f]));
const parserVersion = files[0]?.parserVersion ?? "unknown";
const reviewPath = path.resolve(`data-private/verification/review-seed-${seed}.json`);
const store = loadReviews(reviewPath, seed, parserVersion);

const cards = sample.map((s) => {
  const sess = byFile.get(s.file)!.sessions[s.index]!;
  const key = sessionKey(s.file, s.startLine);
  return {
    key,
    file: s.file,
    startLine: sess.startLine,
    endLine: sess.endLine,
    isoDate: s.isoDate,
    reasons: s.reasons,
    original: sess.rawText,
    parsed: renderParsedSession(sess),
    textSha256: hashText(sess.rawText),
  };
});
const cardByKey = new Map(cards.map((c) => [c.key, c]));
const hashes = Object.fromEntries(cards.map((c) => [c.key, c.textSha256]));

function json(res: http.ServerResponse, code: number, body: unknown) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function exportMarkdown(): string {
  const rows = cards
    .map((c) => ({ c, r: store.reviews[c.key] }))
    .filter(({ c, r }) => r && r.textSha256 === c.textSha256 && (r.status === "mismatch" || r.status === "unsure" || r.comment.trim()));
  const out = [`# Review notes (seed ${seed})`, ""];
  for (const { c, r } of rows) {
    out.push(`## ${c.file} lines ${c.startLine}–${c.endLine} (${c.isoDate ?? "no date"}) — ${r!.status ?? "comment only"}`, "", r!.comment.trim() || "(no comment)", "", "```", c.original, "```", "");
  }
  return out.join("\n");
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(PAGE_HTML);
    }
    if (req.method === "GET" && url.pathname === "/api/state") {
      return json(res, 200, { seed, parserVersion, cards, reviews: store.reviews, summary: summarizeReviews(store, cards.length, hashes) });
    }
    if (req.method === "GET" && url.pathname === "/api/export") {
      res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": `attachment; filename="review-notes-seed-${seed}.md"` });
      return res.end(exportMarkdown());
    }
    if (req.method === "POST" && url.pathname === "/api/review") {
      // Custom header blocks cross-site form posts (browsers would need a CORS preflight we never grant).
      if (req.headers["x-review"] !== "1") return json(res, 403, { error: "forbidden" });
      let body = "";
      req.on("data", (d) => {
        body += d;
        if (body.length > 20000) req.destroy();
      });
      req.on("end", () => {
        try {
          const input = JSON.parse(body) as { key?: string; status?: unknown; comment?: unknown };
          const card = input.key ? cardByKey.get(input.key) : undefined;
          if (!card) return json(res, 404, { error: "unknown session" });
          const review = applyReview(store, card.key, card.textSha256, input);
          saveReviews(reviewPath, store);
          json(res, 200, { review, summary: summarizeReviews(store, cards.length, hashes) });
        } catch (e) {
          json(res, 400, { error: (e as Error).message });
        }
      });
      return;
    }
    json(res, 404, { error: "not found" });
  } catch (e) {
    json(res, 500, { error: (e as Error).message });
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Review page: http://127.0.0.1:${port}  (${cards.length} sessions, seed ${seed})`);
  console.log(`Saving to: ${path.relative(process.cwd(), reviewPath)} (git-ignored). Ctrl+C to stop.`);
  if (!fs.existsSync(reviewPath)) saveReviews(reviewPath, store);
});

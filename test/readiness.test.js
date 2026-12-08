// Checks the judgement itself: weights, verdicts, evidence and the release-note draft.
// Run: node --test "test/*.test.js"
const assert = require("node:assert/strict");
const test = require("node:test");
const { evaluate, draftReleaseNote, WEIGHTS } = require("../src/lib/readiness");

/**
 * A clean epic: two finished children, nothing blocking, an approved pull request, a note.
 *
 * :param overrides: Values to replace.
 * :return: The input readiness.js judges.
 */
function cleanInput(overrides = {}) {
  return {
    issue: { key: "ACME-42", summary: "Checkout v2", status: "In Progress", url: "https://acme.atlassian.net/browse/ACME-42" },
    children: [
      { key: "ACME-43", summary: "New cart", status: "Done", done: true, url: "https://acme.atlassian.net/browse/ACME-43" },
      { key: "ACME-44", summary: "Tax rules", status: "Done", done: true, url: "https://acme.atlassian.net/browse/ACME-44" },
    ],
    blockers: [],
    pullRequests: [
      { id: "17", title: "Checkout v2", url: "https://github.com/acme/shop/pull/17", approved: true, reviewers: ["sam"] },
    ],
    releaseNote: { present: true, source: "the release note comment", url: "https://acme.atlassian.net/browse/ACME-42" },
    dataGaps: [],
    ...overrides,
  };
}

test("a clean epic is Ready at 100", () => {
  const report = evaluate(cleanInput());
  assert.equal(report.score, 100);
  assert.equal(report.verdict, "ready");
  assert.equal(report.verdictLabel, "Ready");
  assert.equal(report.evidence.length, 0);
  assert.deepEqual(report.counts.children, { total: 2, done: 2, open: 0 });
  assert.match(report.reasons[0], /Every child issue is done/);
});

test("the weights add up the way the app documents them", () => {
  assert.equal(WEIGHTS.children + WEIGHTS.maxBlocker + WEIGHTS.maxPullRequest + WEIGHTS.releaseNote, 120);
  // Four open blockers cost the full 45, not 60.
  const blocked = evaluate(cleanInput({
    blockers: [1, 2, 3, 4].map((index) => ({
      key: `ACME-5${index}`,
      summary: `Blocker ${index}`,
      status: "In Progress",
      assignee: "Sam",
      url: `https://acme.atlassian.net/browse/ACME-5${index}`,
    })),
  }));
  assert.equal(blocked.penalties.blockers, 45);
  assert.equal(blocked.score, 55);
  assert.equal(blocked.verdict, "at-risk");
});

test("open children cost their share of 40", () => {
  const input = cleanInput();
  input.children = [
    ...input.children,
    { key: "ACME-45", summary: "Gift cards", status: "To Do", done: false, url: "https://acme.atlassian.net/browse/ACME-45" },
    { key: "ACME-46", summary: "Saved cards", status: "In Progress", done: false, url: "https://acme.atlassian.net/browse/ACME-46" },
  ];
  const report = evaluate(input);
  // 2 of 4 open: round(0.5 × 40) = 20.
  assert.equal(report.penalties.children, 20);
  assert.equal(report.score, 80);
  assert.equal(report.verdict, "ready");
  assert.equal(report.evidence.filter((item) => item.kind === "child").length, 2);
});

test("an unapproved pull request costs 10, and a missing release note 15", () => {
  const report = evaluate(cleanInput({
    pullRequests: [
      { id: "17", title: "Checkout v2", url: "https://github.com/acme/shop/pull/17", approved: false, reviewers: ["sam"] },
      { id: "18", title: "Refunds", url: "https://github.com/acme/shop/pull/18", approved: false, reviewers: [] },
      { id: "19", title: "Docs", url: "https://github.com/acme/shop/pull/19", approved: true, reviewers: ["kim"] },
    ],
    releaseNote: { present: false, source: "", url: "https://acme.atlassian.net/browse/ACME-42" },
  }));
  assert.equal(report.penalties.pullRequests, 20);
  assert.equal(report.penalties.releaseNote, 15);
  assert.equal(report.score, 65);
  assert.equal(report.verdict, "at-risk");
  const kinds = report.evidence.map((item) => item.kind);
  assert.deepEqual(kinds, ["pull-request", "pull-request", "release-note"]);
  assert.ok(report.evidence.every((item) => item.url));
});

test("a blocked release is Blocked below 50", () => {
  const report = evaluate(cleanInput({
    children: [1, 2, 3].map((index) => ({
      key: `ACME-6${index}`,
      summary: `Work ${index}`,
      status: "To Do",
      done: false,
      url: `https://acme.atlassian.net/browse/ACME-6${index}`,
    })),
    blockers: [
      { key: "ACME-70", summary: "Auth outage", status: "Open", assignee: "", url: "https://acme.atlassian.net/browse/ACME-70" },
    ],
    releaseNote: { present: false, source: "", url: "https://acme.atlassian.net/browse/ACME-42" },
  }));
  // 40 (all children open) + 15 (one blocker) + 15 (no note) = 70.
  assert.equal(report.score, 30);
  assert.equal(report.verdict, "blocked");
  assert.match(report.reasons.join(" "), /ACME-70/);
});

test("an approval state that could not be read is a gap, not a fault", () => {
  const report = evaluate(cleanInput({
    pullRequests: [
      { id: "21", title: "Checkout v2", url: "https://github.com/acme/shop/pull/21", approved: null, reviewers: [] },
    ],
  }));
  assert.equal(report.penalties.pullRequests, 0);
  assert.equal(report.score, 100);
  assert.equal(report.dataGaps.length, 1);
  assert.match(report.dataGaps[0], /no readable approval state/);
});

test("pull request data that could not be read is reported, not scored", () => {
  const report = evaluate(cleanInput({ pullRequests: null }));
  assert.equal(report.score, 100);
  assert.equal(report.counts.pullRequests, null);
  assert.equal(report.counts.unapprovedPullRequests, null);
});

test("every evidence item names the issue or the pull request it came from", () => {
  const report = evaluate(cleanInput({
    children: [
      { key: "ACME-43", summary: "New cart", status: "In Progress", done: false, url: "https://acme.atlassian.net/browse/ACME-43" },
    ],
    blockers: [
      { key: "ACME-70", summary: "Auth outage", status: "Open", assignee: "Kim", url: "https://acme.atlassian.net/browse/ACME-70" },
    ],
    releaseNote: { present: false, source: "", url: "https://acme.atlassian.net/browse/ACME-42" },
  }));
  assert.deepEqual(report.evidence.map((item) => item.kind), ["blocker", "child", "release-note"]);
  assert.match(report.evidence[0].detail, /Auth outage — Open, Kim/);
  assert.ok(report.evidence.every((item) => item.url.startsWith("https://acme.atlassian.net/")));
});

test("the release-note draft lists the finished work and what is left out", () => {
  const draft = draftReleaseNote(
    { key: "ACME-42", summary: "Checkout v2" },
    [
      { key: "ACME-43", summary: "New cart", done: true },
      { key: "ACME-44", summary: "Tax rules", done: false },
    ],
  );
  assert.match(draft, /Release note — ACME-42: Checkout v2/);
  assert.match(draft, /- New cart \(ACME-43\)/);
  assert.match(draft, /Not in this release: ACME-44/);
  assert.doesNotMatch(draft, /Tax rules \(ACME-44\)/);
});

test("a draft with no finished work says so instead of inventing one", () => {
  const draft = draftReleaseNote({ key: "ACME-42", summary: "Checkout v2" }, [
    { key: "ACME-43", summary: "New cart", done: false },
  ]);
  assert.match(draft, /No finished work/);
});

// Checks the mapping from recorded Jira payloads to the data readiness.js judges.
// The fixtures are shaped like the real REST answers: search/jql, issue, comment and the
// development panel.
const assert = require("node:assert/strict");
const test = require("node:test");
const {
  statusOf,
  browseUrl,
  mapChildren,
  mapBlockers,
  adfText,
  releaseNoteFrom,
  mapPullRequests,
  mapGraphPullRequests,
} = require("../src/lib/jira-map");

const SITE = "https://acme.atlassian.net";

/**
 * One issue, as Jira returns it in a search.
 */
function issue(key, summary, statusName, categoryKey, extra = {}) {
  return {
    key: key,
    fields: {
      summary: summary,
      status: { name: statusName, statusCategory: { key: categoryKey, name: categoryKey === "done" ? "Done" : "In Progress" } },
      issuetype: { name: "Story" },
      assignee: { displayName: "Kim Do-yun" },
      ...extra,
    },
  };
}

/**
 * A "Blocks" link on this issue.
 *
 * :param inward: True when the other issue blocks this one.
 * :param other: The other issue's payload.
 */
function blocksLink(inward, other) {
  return {
    id: "1",
    type: { name: "Blocks", inward: "is blocked by", outward: "blocks" },
    inwardIssue: inward ? other : undefined,
    outwardIssue: inward ? undefined : other,
  };
}

/**
 * An ADF comment.
 */
function comment(text, author = "Sam Lee") {
  return {
    id: "10001",
    author: { displayName: author },
    body: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: text }] }] },
  };
}

test("a status counts as done only when its category is done", () => {
  assert.equal(statusOf(issue("ACME-1", "A", "Done", "done")).done, true);
  assert.equal(statusOf(issue("ACME-1", "A", "In Progress", "indeterminate")).done, false);
  assert.equal(statusOf(issue("ACME-1", "A", "To Do", "new")).done, false);
  assert.deepEqual(statusOf({}), { name: "Unknown", done: false });
});

test("browse links are built from the site URL", () => {
  assert.equal(browseUrl(SITE, "ACME-42"), "https://acme.atlassian.net/browse/ACME-42");
  assert.equal(browseUrl(`${SITE}/`, "ACME-42"), "https://acme.atlassian.net/browse/ACME-42");
  assert.equal(browseUrl("", "ACME-42"), "");
});

test("children come out of a search answer with their status and link", () => {
  const children = mapChildren(
    {
      issues: [
        issue("ACME-43", "New cart", "Done", "done"),
        issue("ACME-44", "Tax rules", "In Progress", "indeterminate"),
      ],
    },
    SITE,
  );
  assert.equal(children.length, 2);
  assert.equal(children[0].done, true);
  assert.equal(children[1].done, false);
  assert.equal(children[1].assignee, "Kim Do-yun");
  assert.equal(children[1].url, `${SITE}/browse/ACME-44`);
  assert.deepEqual(mapChildren({}, SITE), []);
});

test("blockers are open issues that block this one, never the other way round", () => {
  const payload = issue("ACME-42", "Checkout v2", "In Progress", "indeterminate", {
    issuelinks: [
      blocksLink(true, issue("ACME-70", "Auth outage", "Open", "new")),
      blocksLink(true, issue("ACME-71", "Old blocker", "Done", "done")),
      blocksLink(false, issue("ACME-72", "Something we block", "Open", "new")),
      { id: "9", type: { name: "Relates" }, inwardIssue: issue("ACME-73", "Related", "Open", "new") },
    ],
  });
  const blockers = mapBlockers(payload, SITE);
  assert.equal(blockers.length, 1);
  assert.equal(blockers[0].key, "ACME-70");
  assert.equal(blockers[0].assignee, "Kim Do-yun");
  assert.equal(blockers[0].url, `${SITE}/browse/ACME-70`);
});

test("a release note is a label or a comment that starts with the words", () => {
  const labelled = releaseNoteFrom(issue("ACME-42", "A", "In Progress", "indeterminate", { labels: ["release-note"] }), null, SITE);
  assert.equal(labelled.present, true);
  assert.match(labelled.source, /label/);

  const commented = releaseNoteFrom(
    issue("ACME-42", "A", "In Progress", "indeterminate", { labels: [] }),
    { comments: [comment("Release note: checkout now retries twice."), comment("Unrelated chat")] },
    SITE,
  );
  assert.equal(commented.present, true);
  assert.match(commented.source, /Sam Lee/);

  const none = releaseNoteFrom(
    issue("ACME-42", "A", "In Progress", "indeterminate", { labels: [] }),
    { comments: [comment("Looks good to me")] },
    SITE,
  );
  assert.equal(none.present, false);
  assert.equal(none.url, `${SITE}/browse/ACME-42`);
});

test("Atlassian document text is read out of the paragraph nodes", () => {
  assert.equal(adfText(comment("Hello team").body).trim(), "Hello team");
  assert.equal(adfText("plain"), "plain");
  assert.equal(adfText(null), "");
});

test("pull requests come from the development panel with their reviews", () => {
  const summary = { summary: { pullrequest: { overall: { count: 2 } } } };
  const detail = {
    detail: [
      {
        pullRequests: [
          { id: 17, name: "Checkout v2", url: "https://github.com/acme/shop/pull/17", status: "OPEN", reviewers: [{ name: "sam", approved: true }] },
          { id: 18, name: "Refunds", url: "https://github.com/acme/shop/pull/18", status: "OPEN", reviewers: [{ name: "kim", approved: false }] },
        ],
      },
    ],
  };
  const pullRequests = mapPullRequests(summary, detail);
  assert.equal(pullRequests.length, 2);
  assert.equal(pullRequests[0].approved, true);
  assert.equal(pullRequests[1].approved, false);
  assert.deepEqual(pullRequests[1].reviewers, ["kim"]);
});

test("pull requests the panel cannot detail are unknown, not zero", () => {
  // The summary says two exist; the detail returned nothing.
  assert.equal(mapPullRequests({ summary: { pullrequest: { overall: { count: 2 } } } }, { detail: [] }), null);
  // No pull requests at all is a real zero.
  assert.deepEqual(mapPullRequests({ summary: { pullrequest: { overall: { count: 0 } } } }, { detail: [] }), []);
});

test("Teamwork Graph pull requests carry no approval state", () => {
  const mapped = mapGraphPullRequests({
    data: {
      jiraWorkItemLinkedExternalPullRequests: {
        edges: [{ node: { id: "ari:1", title: "Checkout v2", url: "https://github.com/acme/shop/pull/17", status: "OPEN" } }],
      },
    },
    errors: null,
  });
  assert.equal(mapped.length, 1);
  assert.equal(mapped[0].approved, null);
  assert.equal(mapped[0].url, "https://github.com/acme/shop/pull/17");
  // A graph error gives nothing usable.
  assert.equal(mapGraphPullRequests({ data: null, errors: [{ message: "denied" }] }), null);
});

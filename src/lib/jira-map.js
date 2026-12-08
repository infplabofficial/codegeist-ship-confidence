// Mapping from Jira REST payloads to the small shape readiness.js judges.
//
// Pure functions: no Forge import, no network. jira.js fetches, this turns the answers into
// data, and the tests run this file with recorded payloads.

/**
 * Read an issue's status.
 *
 * :param issue: A Jira issue payload with fields.status.
 * :return: {name, done} or a safe guess when the status is missing.
 */
function statusOf(issue) {
  const status = (issue && issue.fields && issue.fields.status) || null;
  if (!status) {
    return { name: "Unknown", done: false };
  }
  const category = status.statusCategory || {};
  const done = category.key === "done" || String(category.name || "").toLowerCase() === "done";
  return { name: status.name || "Unknown", done: done };
}

/**
 * Build the browse link for an issue.
 *
 * :param siteUrl: The site's base URL, such as https://acme.atlassian.net.
 * :param key: The issue key.
 * :return: The link, or "" when there is no site URL.
 */
function browseUrl(siteUrl, key) {
  return siteUrl ? `${String(siteUrl).replace(/\/$/, "")}/browse/${encodeURIComponent(key)}` : "";
}

/**
 * Read a person's display name from an Atlassian user object.
 *
 * :param user: The user object, or null.
 * :return: The name, or "".
 */
function displayName(user) {
  if (!user) {
    return "";
  }
  return user.displayName || user.name || user.accountId || "";
}

/**
 * Turn a JQL search answer into child issues.
 *
 * :param response: The payload of POST /rest/api/3/search/jql.
 * :param siteUrl: The site's base URL.
 * :return: The child issues, in the order Jira returned them.
 */
function mapChildren(response, siteUrl) {
  const issues = (response && response.issues) || [];
  return issues.map((issue) => {
    const status = statusOf(issue);
    const fields = issue.fields || {};
    return {
      key: issue.key,
      summary: fields.summary || "(no summary)",
      status: status.name,
      done: status.done,
      type: (fields.issuetype && fields.issuetype.name) || "",
      assignee: displayName(fields.assignee),
      url: browseUrl(siteUrl, issue.key),
    };
  });
}

/**
 * Collect the issues that block this one.
 *
 * Jira's "Blocks" link is read from this side: an inward issue is one that blocks this
 * issue, an outward issue is one this issue blocks. A blocker that is already done does not
 * count.
 *
 * :param issue: The issue payload, with fields.issuelinks.
 * :param siteUrl: The site's base URL.
 * :return: The open blockers.
 */
function mapBlockers(issue, siteUrl) {
  const links = (issue && issue.fields && issue.fields.issuelinks) || [];
  const blockers = [];
  for (const link of links) {
    const type = (link.type && link.type.name) || "";
    const linked = link.inwardIssue || null;
    if (type !== "Blocks" || !linked) {
      continue;
    }
    const status = statusOf(linked);
    if (status.done) {
      continue;
    }
    blockers.push({
      key: linked.key,
      summary: (linked.fields && linked.fields.summary) || "(no summary)",
      status: status.name,
      assignee: displayName(linked.fields && linked.fields.assignee),
      url: browseUrl(siteUrl, linked.key),
    });
  }
  return blockers;
}

/**
 * Collect every text run from an Atlassian document.
 *
 * :param node: An ADF node, or a plain string.
 * :return: The text, joined with spaces.
 */
function adfText(node) {
  if (!node) {
    return "";
  }
  if (typeof node === "string") {
    return node;
  }
  if (Array.isArray(node)) {
    return node.map(adfText).join(" ");
  }
  if (typeof node.text === "string") {
    return node.text;
  }
  return adfText(node.content || []);
}

/**
 * Decide whether a release note exists for this issue.
 *
 * A note counts when the issue carries the "release-note" label, or when one of its comments
 * starts with "Release note" (case-insensitive). Comments are the place a team writes it in
 * practice, and both are visible to every reader of the issue.
 *
 * :param issue: The issue payload, with fields.labels.
 * :param comments: The payload of GET /rest/api/3/issue/{key}/comment, or null.
 * :param siteUrl: The site's base URL.
 * :return: {present, source, url}.
 */
function releaseNoteFrom(issue, comments, siteUrl) {
  const fields = (issue && issue.fields) || {};
  const labels = Array.isArray(fields.labels) ? fields.labels : [];
  if (labels.includes("release-note") || labels.includes("release-note-ready")) {
    return { present: true, source: "the issue's release-note label", url: browseUrl(siteUrl, issue.key) };
  }
  const list = (comments && comments.comments) || [];
  for (const comment of list) {
    const text = adfText(comment.body).trim();
    if (/^release note\b/i.test(text)) {
      return {
        present: true,
        source: `the release note comment by ${displayName(comment.author) || "a teammate"}`,
        url: browseUrl(siteUrl, issue.key),
      };
    }
  }
  return { present: false, source: "", url: browseUrl(siteUrl, issue.key) };
}

/**
 * Turn the development panel's answer into pull requests.
 *
 * :param summary: The payload of /rest/dev-status/1.0/issue/summary, or null.
 * :param detail: The payload of /rest/dev-status/1.0/issue/detail, or null.
 * :return: The pull requests, or null when the panel gave nothing to read.
 */
function mapPullRequests(summary, detail) {
  const pullRequests = [];
  const details = (detail && detail.detail) || [];
  for (const repository of details) {
    for (const pullRequest of repository.pullRequests || []) {
      const reviewers = (pullRequest.reviewers || []).map((reviewer) => ({
        name: reviewer.name || reviewer.displayName || "",
        approved: reviewer.approved === true,
      }));
      pullRequests.push({
        id: String(pullRequest.id || ""),
        title: pullRequest.name || pullRequest.title || "",
        url: pullRequest.url || "",
        status: pullRequest.status || "",
        approved: reviewers.some((reviewer) => reviewer.approved),
        reviewers: reviewers.filter((reviewer) => reviewer.name).map((reviewer) => reviewer.name),
      });
    }
  }
  if (pullRequests.length) {
    return pullRequests;
  }
  // The summary alone tells us pull requests exist, but not whether they were approved.
  const overall = summary && summary.summary && summary.summary.pullrequest && summary.summary.pullrequest.overall;
  if (overall && overall.count > 0) {
    return null;
  }
  return [];
}

/**
 * Turn Teamwork Graph's linked pull requests into the same shape, with approval unknown.
 *
 * :param result: The GraphQL result, {data, errors}.
 * :return: The pull requests, or null when the graph gave nothing usable.
 */
function mapGraphPullRequests(result) {
  const connection = result && result.data && result.data.jiraWorkItemLinkedExternalPullRequests;
  const edges = (connection && connection.edges) || [];
  if (!edges.length) {
    return result && result.errors && result.errors.length ? null : [];
  }
  return edges.map((edge) => {
    const node = edge.node || {};
    return {
      id: String(node.id || ""),
      title: node.title || node.name || "",
      url: node.url || "",
      status: node.status || "",
      approved: null,
      reviewers: [],
    };
  });
}

module.exports = {
  statusOf,
  browseUrl,
  displayName,
  mapChildren,
  mapBlockers,
  adfText,
  releaseNoteFrom,
  mapPullRequests,
  mapGraphPullRequests,
};

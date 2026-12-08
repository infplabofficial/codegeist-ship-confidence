// Gathers a release's evidence from Jira, then judges it.
//
// The panel, the Rovo agent, the MCP tools and the comment all call this file, so they all
// report the same numbers. JiraClient is injected so the tests can drive it with recorded
// payloads.
const { JiraClient } = require("./jira");
const { mapChildren, mapBlockers, releaseNoteFrom, mapPullRequests, mapGraphPullRequests } = require("./jira-map");
const { evaluate, draftReleaseNote } = require("./readiness");
const graph = require("./graph");

// The fields every read needs. `issuelinks` carries the blockers, `labels` the release note.
const FIELDS = ["summary", "status", "issuetype", "assignee", "labels", "issuelinks", "parent"];

/**
 * Check that a string looks like a Jira issue key.
 *
 * @param {string} key The candidate.
 * @returns {string} The key, upper-cased.
 * @throws {Error} When it is not a key.
 */
function requireKey(key) {
  const value = String(key || "").trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(value)) {
    throw new Error(`"${key || ""}" is not a Jira issue key. Give one such as ACME-42.`);
  }
  return value;
}

/**
 * Collect the evidence for one issue.
 *
 * @param {Object} options
 * @param {string} options.epicKey The issue to judge.
 * @param {Object} [options.client] A JiraClient, or a stand-in with the same methods.
 * @param {string} [options.cloudId] The site's cloud id, for the Teamwork Graph.
 * @param {Function} [options.requestTeamworkGraph] An optional graph caller, for tests.
 * @returns {Promise<Object>} The normalised input readiness.js judges.
 */
async function collect({ epicKey, client, cloudId = "", requestTeamworkGraph }) {
  const jira = client || new JiraClient();
  const key = requireKey(epicKey);
  const siteUrl = await jira.serverUrl();
  const issue = await jira.issue(key, FIELDS);
  const children = mapChildren(await jira.children(key), siteUrl);
  const blockers = mapBlockers(issue, siteUrl);
  const comments = await jira.comments(key);
  const releaseNote = releaseNoteFrom(issue, comments, siteUrl);
  const dataGaps = [];

  // Pull requests come from Jira's development panel. When that panel cannot say which ones
  // were approved, the Teamwork Graph is asked for the list, and the gap is reported.
  let pullRequests = null;
  const development = await jira.development(issue.id);
  if (development) {
    pullRequests = mapPullRequests(development.summary, development.detail);
    if (pullRequests === null) {
      dataGaps.push("Jira's development panel lists pull requests but did not return their reviews.");
    }
  } else {
    dataGaps.push("Jira's development panel could not be read for this issue; pull requests are not counted.");
  }
  if (pullRequests === null) {
    const result = await graph.linkedPullRequests({ cloudId: cloudId, issueId: issue.id, requestTeamworkGraph: requestTeamworkGraph });
    if (result.ok) {
      const mapped = mapGraphPullRequests(result.data);
      if (mapped && mapped.length) {
        pullRequests = mapped;
        dataGaps.push("Pull requests came from the Teamwork Graph, which does not say whether each was approved, so the review rule was not applied.");
      } else {
        dataGaps.push("Neither Jira's development panel nor the Teamwork Graph returned a linked pull request.");
      }
    } else {
      dataGaps.push(result.reason);
    }
  }

  const fields = issue.fields || {};
  return {
    issue: {
      key: issue.key,
      summary: fields.summary || "(no summary)",
      status: (fields.status && fields.status.name) || "Unknown",
      url: `${siteUrl}/browse/${issue.key}`,
    },
    children: children,
    blockers: blockers,
    pullRequests: pullRequests,
    releaseNote: releaseNote,
    dataGaps: dataGaps,
  };
}

/**
 * Judge one issue's readiness.
 *
 * @param {Object} options As collect().
 * @returns {Promise<Object>} The readiness report.
 */
async function readinessReport(options) {
  const input = await collect(options);
  const report = evaluate(input);
  report.comment = commentText(report);
  return report;
}

/**
 * List only the open blockers of one issue.
 *
 * @param {Object} options As collect().
 * @returns {Promise<Object>} {issue, blockers, count}.
 */
async function blockerList(options) {
  const input = await collect(options);
  return {
    issue: input.issue,
    blockers: input.blockers,
    count: input.blockers.length,
  };
}

/**
 * Draft a release note for one issue.
 *
 * @param {Object} options As collect().
 * @returns {Promise<Object>} {issue, draft}.
 */
async function releaseNoteDraft(options) {
  const input = await collect(options);
  return {
    issue: input.issue,
    draft: draftReleaseNote(input.issue, input.children),
  };
}

/**
 * The comment the app posts on the issue: verdict first, then the evidence.
 *
 * @param {Object} report The readiness report.
 * @returns {string} The comment text.
 */
function commentText(report) {
  const lines = [
    `Ship Confidence: ${report.verdictLabel} — ${report.score}/100`,
    "",
    ...report.reasons.map((reason) => `- ${reason}`),
  ];
  if (report.evidence.length) {
    lines.push("", "Evidence:");
    for (const item of report.evidence.slice(0, 12)) {
      lines.push(`- ${item.label}: ${item.detail}${item.url ? ` (${item.url})` : ""}`);
    }
  }
  for (const gap of report.dataGaps) {
    lines.push("", `Not checked: ${gap}`);
  }
  lines.push("", "Posted by Ship Confidence from this issue's Jira data.");
  return lines.join("\n");
}

module.exports = { collect, readinessReport, blockerList, releaseNoteDraft, commentText, requireKey, FIELDS };

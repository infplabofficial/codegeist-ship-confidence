// The Rovo functions: the same reports the panel shows, as plain text for an agent.
//
// The `action` modules in manifest.yml point here: getShipReadiness, listBlockers,
// draftReleaseNote and postReadinessComment. An agent trigger can also call the read ones
// from an Automation rule; the write one is a comment and is only run when asked.
//
// Every handler returns text, not JSON: an agent reads the words and passes them on.
const service = require("./lib/service");
const { JiraClient } = require("./lib/jira");

/**
 * Read the issue key an action was given, from its inputs or from the issue it is open on.
 *
 * @param {Object} payload The action's payload: its inputs plus a context object.
 * @returns {string} The key.
 */
function keyFrom(payload) {
  const input = payload || {};
  const context = input.context || {};
  const jira = context.jira || {};
  return String(input.epicKey || jira.issueKey || "").trim().toUpperCase();
}

/**
 * A one-line-per-fact summary of a report.
 *
 * @param {Object} report The readiness report.
 * @returns {string} The text an agent reads.
 */
function reportText(report) {
  const lines = [
    `${report.issue.key} — ${report.issue.summary}`,
    `Verdict: ${report.verdictLabel} (${report.score}/100). ${report.sentence}`,
    `Children: ${report.counts.children.done} done, ${report.counts.children.open} open of ${report.counts.children.total}.`,
    `Open blockers: ${report.counts.blockers}.`,
  ];
  if (report.counts.pullRequests === null) {
    lines.push("Linked pull requests: not readable on this site.");
  } else {
    lines.push(`Linked pull requests: ${report.counts.pullRequests}, ${report.counts.unapprovedPullRequests} without an approval.`);
  }
  if (report.evidence.length) {
    lines.push("", "Why:");
    for (const item of report.evidence.slice(0, 12)) {
      lines.push(`- ${item.label}: ${item.detail}${item.url ? ` ${item.url}` : ""}`);
    }
  }
  if (report.dataGaps.length) {
    lines.push("", "Not checked:");
    for (const gap of report.dataGaps) {
      lines.push(`- ${gap}`);
    }
  }
  lines.push("", `Issue: ${report.issue.url}`);
  return lines.join("\n");
}

/**
 * The get-ship-readiness action.
 *
 * @param {Object} payload {epicKey, context}.
 * @returns {Promise<string>} The report as text.
 */
async function getShipReadiness(payload) {
  const key = keyFrom(payload);
  try {
    const report = await service.readinessReport({
      epicKey: key,
      cloudId: (payload && payload.context && payload.context.cloudId) || "",
    });
    return reportText(report);
  } catch (error) {
    return `Ship Confidence could not judge ${key || "that issue"}: ${String(error.message || error)}`;
  }
}

/**
 * The list-ship-blockers action.
 *
 * @param {Object} payload {epicKey, context}.
 * @returns {Promise<string>} The blockers as text.
 */
async function listBlockers(payload) {
  const key = keyFrom(payload);
  try {
    const result = await service.blockerList({
      epicKey: key,
      cloudId: (payload && payload.context && payload.context.cloudId) || "",
    });
    if (!result.blockers.length) {
      return `Nothing blocks ${result.issue.key}. Every "Blocks" link on it points at a finished issue.`;
    }
    const lines = [`${result.count} open ${result.count === 1 ? "blocker" : "blockers"} for ${result.issue.key}:`];
    for (const blocker of result.blockers) {
      lines.push(`- ${blocker.key} ${blocker.summary} — ${blocker.status}${blocker.assignee ? `, ${blocker.assignee}` : ", unassigned"} ${blocker.url}`);
    }
    return lines.join("\n");
  } catch (error) {
    return `Ship Confidence could not read the blockers of ${key || "that issue"}: ${String(error.message || error)}`;
  }
}

/**
 * The draft-release-note action.
 *
 * @param {Object} payload {epicKey, context}.
 * @returns {Promise<string>} The draft, or why it cannot be drafted.
 */
async function draftReleaseNote(payload) {
  const key = keyFrom(payload);
  try {
    const result = await service.releaseNoteDraft({
      epicKey: key,
      cloudId: (payload && payload.context && payload.context.cloudId) || "",
    });
    return result.draft;
  } catch (error) {
    return `Ship Confidence could not draft a note for ${key || "that issue"}: ${String(error.message || error)}`;
  }
}

/**
 * The post-readiness-comment action. It writes exactly one comment, on the issue it judged.
 *
 * @param {Object} payload {epicKey, context}.
 * @returns {Promise<string>} What was posted.
 */
async function postReadinessComment(payload) {
  const key = keyFrom(payload);
  try {
    const report = await service.readinessReport({
      epicKey: key,
      cloudId: (payload && payload.context && payload.context.cloudId) || "",
    });
    const jira = new JiraClient();
    await jira.comment(report.issue.key, report.comment);
    return `Posted the readiness verdict for ${report.issue.key} as a comment: ${report.verdictLabel}, ${report.score}/100. ${report.issue.url}`;
  } catch (error) {
    return `Ship Confidence could not comment on ${key || "that issue"}: ${String(error.message || error)}`;
  }
}

module.exports = {
  getShipReadiness,
  listBlockers,
  draftReleaseNote,
  postReadinessComment,
  handler: getShipReadiness,
};

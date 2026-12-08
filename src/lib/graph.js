// Teamwork Graph access, for the pull requests Jira's development panel sometimes cannot
// show.
//
// The graph is queried with a curated query,
// `jiraWorkItemLinkedExternalPullRequests`, through Forge's requestTeamworkGraph as the
// user. It is a documented Preview API: the field names below match the curated-query
// reference, and every failure is swallowed into {ok: false} so the report falls back to
// Jira's own development panel and says so. The app never depends on the graph for its
// verdict.
const api = require("@forge/api");

const LINKED_PULL_REQUESTS_QUERY = `query shipConfidenceLinkedPullRequests($id: ID!) {
  jiraWorkItemLinkedExternalPullRequests(id: $id, first: 20) {
    edges {
      node {
        id
        title
        url
        status
      }
    }
    pageInfo {
      hasNextPage
      endCursor
    }
  }
}`;

/**
 * Build the work item's ARI, the graph's id for an issue.
 *
 * @param {string} cloudId The site's cloud id, from the request context.
 * @param {string} issueId The numeric issue id.
 * @returns {string} The ARI.
 */
function workItemAri(cloudId, issueId) {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}

/**
 * Ask the graph for the pull requests linked to one work item.
 *
 * @param {Object} options {cloudId, issueId, requestTeamworkGraph} where the last is an
 *   optional function, for a caller that has one.
 * @returns {Promise<{ok: boolean, data: Object|null, reason: string}>} The raw GraphQL result.
 */
async function linkedPullRequests({ cloudId, issueId, requestTeamworkGraph }) {
  if (!cloudId || !issueId) {
    return { ok: false, data: null, reason: "The issue's site or id was not available." };
  }
  const ask = requestTeamworkGraph || ((query, variables) => api.asUser().requestTeamworkGraph(query, variables));
  try {
    const result = await ask(LINKED_PULL_REQUESTS_QUERY, { id: workItemAri(cloudId, issueId) });
    if (result && result.errors && result.errors.length) {
      return { ok: false, data: null, reason: `Teamwork Graph answered with ${result.errors.length} error(s).` };
    }
    return { ok: true, data: result ? result.data : null, reason: "" };
  } catch (error) {
    return { ok: false, data: null, reason: `Teamwork Graph could not be read: ${String(error.message || error).slice(0, 160)}` };
  }
}

module.exports = { linkedPullRequests, workItemAri, LINKED_PULL_REQUESTS_QUERY };

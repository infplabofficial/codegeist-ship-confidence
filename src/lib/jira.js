// Jira REST access for the app, through the Forge runtime.
//
// Only this file knows how to call Jira. It returns payloads; jira-map.js turns them into
// the shape readiness.js judges, so the judgement can be tested without a site.
const api = require("@forge/api");
const { route } = api;

/**
 * A small Jira client that runs as the user, so every read is filtered by their own
 * permissions and a comment is posted as them.
 */
class JiraClient {
  /**
   * @param {Function} requestJira An optional fetch, for a caller that has one. It takes a
   *   route and options and returns a Response.
   */
  constructor(requestJira) {
    this.requestJira = requestJira || ((target, options) => api.asUser().requestJira(target, options));
    this.siteUrl = "";
  }

  /**
   * Read a JSON answer, or throw with Jira's own status.
   *
   * @param {string} target The route.
   * @param {Object} options Fetch options.
   * @returns {Promise<Object>} The parsed body.
   */
  async json(target, options) {
    const response = await this.requestJira(target, {
      ...options,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...((options && options.headers) || {}),
      },
    });
    if (!response || !response.ok) {
      const status = response ? response.status : "no response";
      let detail = "";
      try {
        detail = await response.text();
      } catch (error) {
        detail = "";
      }
      throw new Error(`Jira answered ${status}${detail ? `: ${String(detail).slice(0, 200)}` : ""}.`);
    }
    return response.json();
  }

  /**
   * The site's base URL, for the links the panel shows. Read once and kept.
   *
   * @returns {Promise<string>} The base URL, without a trailing slash.
   */
  async serverUrl() {
    if (!this.siteUrl) {
      const info = await this.json(route`/rest/api/3/serverInfo`);
      this.siteUrl = String(info.baseUrl || "").replace(/\/$/, "");
    }
    return this.siteUrl;
  }

  /**
   * Read one issue.
   *
   * @param {string} key The issue key.
   * @param {string[]} fields The fields to return.
   * @returns {Promise<Object>} The issue payload.
   */
  async issue(key, fields) {
    const query = new URLSearchParams({ fields: fields.join(",") });
    return this.json(route`/rest/api/3/issue/${key}?${query.toString()}`);
  }

  /**
   * Find the child issues of an epic, story or sprint, with one JQL search.
   *
   * Jira Cloud answers `parent = KEY` for both team-managed and company-managed projects.
   * A site that refuses it gets one more try with the older `"Epic Link"` field, so the app
   * works on both.
   *
   * @param {string} key The parent issue key.
   * @returns {Promise<Object>} The search payload.
   */
  async children(key) {
    const jql = `parent = "${key}" ORDER BY status ASC, key ASC`;
    try {
      return await this.search(jql, ["summary", "status", "issuetype", "assignee", "parent"]);
    } catch (error) {
      const fallback = `"Epic Link" = "${key}" ORDER BY status ASC, key ASC`;
      return this.search(fallback, ["summary", "status", "issuetype", "assignee"]);
    }
  }

  /**
   * Run a JQL search.
   *
   * @param {string} jql The query.
   * @param {string[]} fields The fields to return.
   * @param {number} maxResults How many issues to ask for.
   * @returns {Promise<Object>} The search payload.
   */
  async search(jql, fields, maxResults = 100) {
    return this.json(route`/rest/api/3/search/jql`, {
      method: "POST",
      body: JSON.stringify({ jql: jql, fields: fields, maxResults: maxResults }),
    });
  }

  /**
   * Read an issue's comments.
   *
   * @param {string} key The issue key.
   * @returns {Promise<Object>} The comment payload, or null when it cannot be read.
   */
  async comments(key) {
    try {
      return await this.json(route`/rest/api/3/issue/${key}/comment?maxResults=100`);
    } catch (error) {
      return null;
    }
  }

  /**
   * Read Jira's development panel for an issue: the pull requests linked to it and their
   * reviews. Returns null when the site has no development data or the panel cannot be read
   * with this user's permissions, which the report then explains.
   *
   * @param {string} issueId The issue id.
   * @returns {Promise<{summary: Object, detail: Object}|null>} The payloads, or null.
   */
  async development(issueId) {
    try {
      const summary = await this.json(route`/rest/dev-status/1.0/issue/summary?issueId=${issueId}`);
      const detail = await this.json(
        route`/rest/dev-status/1.0/issue/detail?issueId=${issueId}&applicationType=GitHub&dataType=pullrequest`,
      );
      return { summary: summary, detail: detail };
    } catch (error) {
      return null;
    }
  }

  /**
   * Post a comment on an issue, as the user.
   *
   * @param {string} key The issue key.
   * @param {string} text The comment, in plain text.
   * @returns {Promise<Object>} The created comment.
   */
  async comment(key, text) {
    return this.json(route`/rest/api/3/issue/${key}/comment`, {
      method: "POST",
      body: JSON.stringify({
        body: {
          type: "doc",
          version: 1,
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: text }],
            },
          ],
        },
      }),
    });
  }
}

module.exports = { JiraClient };

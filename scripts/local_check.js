// Run the app's real readiness judgement against a live Jira site, outside Forge.
//
// It swaps the Forge-backed JiraClient for one that calls Jira REST with an API token,
// then prints the same report the issue panel and the Rovo tools build.
//
//   JIRA_SITE=https://x.atlassian.net JIRA_EMAIL=... JIRA_TOKEN=... \
//     node scripts/local_check.js ACME-1
const base64 = (s) => Buffer.from(s).toString("base64");

function restClient(site, email, token) {
  const auth = "Basic " + base64(`${email}:${token}`);
  const json = async (path, options = {}) => {
    const response = await fetch(site + path, {
      method: options.method || "GET",
      headers: {
        Authorization: auth,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: options.body,
    });
    if (!response.ok) {
      throw new Error(`Jira answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
    }
    return response.json();
  };
  return {
    async serverUrl() {
      const info = await json("/rest/api/3/serverInfo");
      return String(info.baseUrl || site).replace(/\/$/, "");
    },
    async issue(key, fields) {
      const query = new URLSearchParams({ fields: fields.join(",") });
      return json(`/rest/api/3/issue/${key}?${query.toString()}`);
    },
    async children(key) {
      const jql = `parent = "${key}" ORDER BY status ASC, key ASC`;
      try {
        return await json("/rest/api/3/search/jql", {
          method: "POST",
          body: JSON.stringify({ jql, fields: ["summary", "status", "issuetype", "assignee", "parent"], maxResults: 100 }),
        });
      } catch (error) {
        const fallback = `"Epic Link" = "${key}" ORDER BY status ASC, key ASC`;
        return json("/rest/api/3/search/jql", {
          method: "POST",
          body: JSON.stringify({ jql: fallback, fields: ["summary", "status", "issuetype", "assignee"], maxResults: 100 }),
        });
      }
    },
    async comments(key) {
      try {
        return await json(`/rest/api/3/issue/${key}/comment?maxResults=100`);
      } catch (error) {
        return null;
      }
    },
    async development(issueId) {
      try {
        const summary = await json(`/rest/dev-status/1.0/issue/summary?issueId=${issueId}`);
        const detail = await json(`/rest/dev-status/1.0/issue/detail?issueId=${issueId}&applicationType=GitHub&dataType=pullrequest`);
        return { summary, detail };
      } catch (error) {
        return null;
      }
    },
    async comment(key, text) {
      return json(`/rest/api/3/issue/${key}/comment`, {
        method: "POST",
        body: JSON.stringify({
          body: { type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
        }),
      });
    },
  };
}

async function main() {
  const key = process.argv[2] || "ACME-1";
  const site = process.env.JIRA_SITE.replace(/\/$/, "");
  const client = restClient(site, process.env.JIRA_EMAIL, process.env.JIRA_TOKEN);
  const service = require("../src/lib/service");

  const report = await service.readinessReport({ epicKey: key, client });
  console.log(JSON.stringify(report, null, 2));

  const blockers = await service.blockerList({ epicKey: key, client });
  console.log("\nBLOCKERS:", blockers.count, blockers.blockers.map((b) => `${b.key} ${b.status}`).join(", "));

  const draft = await service.releaseNoteDraft({ epicKey: key, client });
  console.log("\nRELEASE NOTE DRAFT:\n" + draft.draft);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

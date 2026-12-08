# Ship Confidence — a Forge app that answers "can we ship this sprint?"

**Codegeist 2026 submission · Category: Apps for Software Teams.**

An engineer opens a Jira epic, asks "can we ship this?", and gets a verdict — **Ready**,
**At risk** or **Blocked** — with the score, and every piece of evidence clickable: the
unfinished children, the issues still blocking it, the pull requests nobody approved, and a
release note that has not been written. A Rovo agent answers the same question in the chat
sidebar, the same tools are exposed over MCP, and one button records the verdict on the
issue as a comment.

The app explains the judgement; the person makes the call.

## What it adds to Jira

| Surface | Module | What a user gets |
| --- | --- | --- |
| Issue panel card | `jira:issuePanel` (UI Kit, `render: native`) | Score 0–100, verdict, evidence with links, "Post readiness comment" behind a confirmation |
| Rovo agent | `rovo:agent` | "Is this epic ready to ship?", conversation starters, four actions, a triage skill |
| Rovo MCP tools | `rovo:mcp` | `get-ship-readiness`, `list-ship-blockers`, `draft-release-note` for Rovo Studio agents and external MCP clients |
| Reusable playbook | `rovo:skill` | `ship-confidence-triage`: how to read the answer and what to advise |
| Automation | the `action` modules | An Automation rule can run the readiness check on a schedule and post the result |

## The judgement

```
score = 100
      − (share of child issues not in a done status) × 40
      − open "Blocks" issues × 15          (at most 45)
      − linked pull requests without an approval × 10   (at most 20)
      − no release note × 15

≥ 80 Ready · 50–79 At risk · < 50 Blocked
```

- A **child issue** counts as done only when its status category is *done* — the status's
  name does not matter.
- A **blocker** is an issue that a `Blocks` link says blocks this one and that is not done.
  An issue this one blocks is not a blocker.
- A **release note** exists when the issue carries the `release-note` label or has a comment
  that starts with "Release note".
- A **pull request** without an approving reviewer costs 10. When the approval state cannot
  be read, it is reported as a gap and **not scored** — the app never turns missing data
  into a fault.
- Every evidence line carries the Jira or pull-request URL it came from.

The panel says "Not checked" for anything it could not read, and the agent is told to pass
that on rather than guess.

## Where the data comes from

1. **Jira REST**, as the signed-in user (`asUser().requestJira`), so every read is filtered
   by their own permissions:
   - `POST /rest/api/3/search/jql` with `parent = "KEY"` for children (one fallback to
     `"Epic Link" = "KEY"` for a site that refuses `parent`);
   - `GET /rest/api/3/issue/{key}` for status, labels and `Blocks` links;
   - `GET /rest/api/3/issue/{key}/comment` for the release note;
   - `GET /rest/dev-status/1.0/issue/summary` and `/detail` for linked pull requests and
     their reviews.
2. **Teamwork Graph** (preview), when the development panel cannot say which pull requests
   were approved: a curated query, `jiraWorkItemLinkedExternalPullRequests`, through
   `asUser().requestTeamworkGraph`, with the work item's ARI. The graph does not expose
   review approvals, so those pull requests are counted as read but not scored, and the card
   says so.

Nothing is written except when a person presses **Post the comment**, which posts one
comment on the issue they were looking at.

## Files

```
manifest.yml                     the Forge app: issue panel, functions, actions, Rovo agent, Rovo MCP, skill
src/index.js                     the four Rovo action handlers (plain text for an agent)
src/resolvers/index.js           the issue panel's resolvers (getShipReadiness, listBlockers,
                                 draftReleaseNote, postReadinessComment)
src/frontend/index.jsx           the UI Kit issue panel card
src/lib/readiness.js             the score, the verdict, the evidence, the release-note draft (pure)
src/lib/jira-map.js              Jira REST payloads → the shape readiness.js judges (pure)
src/lib/jira.js                  the Jira REST client (asUser)
src/lib/graph.js                 the Teamwork Graph query, with its fallback
src/lib/service.js               gathers the evidence, then judges it; one path for panel, agent and MCP
skills/ship-confidence-triage/SKILL.md   the rovo:skill playbook
test/readiness.test.js           10 tests on the judgement
test/jira-map.test.js            9 tests on the mapping
docs/install-and-demo.md         step-by-step install, seed data, and the 5-minute demo
docs/submission-description.md   the English text for Devpost
docs/video-script.md             the five-minute shot list
```

## Install and try it

You need a free Atlassian Cloud developer site, the Forge CLI, and Node 22 (for the tests).

```bash
npm install -g @forge/cli      # once
forge login
cd codegeist-ship-confidence
npm install
forge create                   # or: forge register — then paste the new app id into manifest.yml
forge lint
forge deploy
forge install --upgrade --product jira
```

`forge install` prints the site and asks for the product; choose **Jira**. Open any issue,
press the **Ship Confidence** button above the activity panel, and type an epic key.

To iterate without deploying: `forge tunnel`, then reload the issue.

**Seed data:** `docs/install-and-demo.md` lists the five issues, two pull requests and one
comment that produce a Blocked epic, an At-risk epic and a Ready epic in about five minutes.

### Tests

```bash
npm test     # 19 tests, no site and no Forge runtime needed
```

They cover the weights and the three verdicts, the caps, approval states that could not be
read, every evidence line's URL, the release-note draft, the Jira payload mapping (children,
`Blocks` links in both directions, done blockers, ADF comments, development-panel reviews,
Teamwork Graph pull requests) and the "unknown, not zero" case for pull requests.

## Bonus prize write-ups

### Best Agents — `rovo:agent` + reusable `rovo:skill`

`ship-confidence-agent` is an app-based Rovo agent with a prompt about its role and
boundaries (verdict first, evidence with links, never invent data, never post without being
asked) and four actions. The how-to lives in a reusable `rovo:skill`,
`ship-confidence-triage`, which declares its tool dependencies, so the same playbook can be
given to another agent without copying the prompt. Conversation starters:
*Is this epic ready to ship? · What is blocking the release? · Draft a release note for this
epic. · Why is this sprint at risk?*

### Best app with Atlassian MCP — `rovo:mcp`

The same three read actions are exposed as MCP tools: `get-ship-readiness`,
`list-ship-blockers`, `draft-release-note`. Rovo Studio agents can use them, and an admin
who enables external MCP access can connect them to any MCP client at
`https://mcp.atlassian.com/forge/<appId>` — so a release check can run from Claude, Cursor
or a CI assistant, in the same words as in Jira. The `app.rovo` metadata (`tag`,
`description`, `keywords`) makes the tools discoverable, and is already in the manifest
ahead of the 5 January 2027 requirement.

### Best Teamwork Graph integration

When Jira's development panel cannot return review detail, the app reads the work item's
linked pull requests from the Teamwork Graph with the curated query
`jiraWorkItemLinkedExternalPullRequests`, scoped by `read:graph:issue:jira`. The result is
merged into the same evidence list, and because the graph does not carry review approvals,
those pull requests are marked as a gap instead of silently counting as unapproved. The app
works without the graph, so a site that has not enabled it still gets a full Jira-only
verdict.

## Limits and honest caveats

- **`forge lint`, `forge deploy` and a live install were not run for this build.** The
  environment had no Atlassian account and no Forge CLI, and no network access to the
  npm registry. The manifest was validated against the Forge manifest reference (module
  names, required fields, `app.rovo` metadata, action verbs, scopes) and its YAML parses
  cleanly, but the first `forge lint` on your machine is the real test; fix anything it
  flags before deploying.
- **Dependency versions are `latest`** for the `@forge/*` packages, so `npm install` picks
  the current UI Kit 2 set. If `@forge/react` moves to a major version with breaking
  component changes, pin it to the version Forge's own template uses.
- **`rovo:skill` and `rovo:mcp` are Preview modules.** They are supported but may change;
  the app's core card and the `rovo:agent` work without either.
- **A write action cannot run from an Automation rule.** Forge refuses actions with the verb
  `CREATE`, `UPDATE`, `DELETE` or `TRIGGER` when a Rovo agent is invoked by an automation
  rule, so `post-readiness-comment` is a chat and panel action; a scheduled rule can read and
  report, and the comment stays a person's click.
- **Development-panel data depends on the site.** A Jira site with no connected source
  repository returns no pull requests; the card says so in "Not checked" and the score does
  not punish it.
- **Teamwork Graph is best-effort.** Its curated field names are read from the published
  reference; if your site's schema differs, the query fails, the failure is reported, and
  the Jira-only verdict stands.
- The score is a summary of the evidence, not a policy. The app never blocks a deploy — it
  tells a person what stands in the way.

## Permissions

| Scope | Why |
| --- | --- |
| `read:jira-work` | issues, comments, development panel |
| `write:jira-work` | posting the readiness comment, when asked |
| `storage:app` | reserved for cached reports; the current build writes nothing |
| `read:graph:issue:jira` | Teamwork Graph: a work item and its linked pull requests |

The app reads as the user, so it can only see what they can see, and a comment it posts is
from them.

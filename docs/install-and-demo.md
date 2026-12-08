# Install, seed and demo

## 1. Before you start

- An Atlassian Cloud **developer** site (free): <https://developer.atlassian.com/platform/forge/developer-sites/>
- The Forge CLI (`npm install -g @forge/cli`), then `forge login`
- Node 22 for `npm test`

## 2. Get the app on your site

```bash
cd codegeist-ship-confidence
npm install
forge create            # or: forge register, then paste the id into manifest.yml
forge lint              # fix whatever it reports before deploying
forge deploy
forge install --upgrade --product jira
```

`forge install` asks which site. Choose it, then open any Jira issue: the **Ship Confidence**
button appears above the activity panel. Press it and type an epic key.

For a dev loop, run `forge tunnel` and reload the issue after each change; `forge deploy` is
only needed for `rovo:*` and `action` changes to reach Rovo.

## 3. Seed the demo data

Create a project with the key **ACME** (a team-managed *Software* project is fine), then:

| Key | Type | Summary | Status | Notes |
| --- | --- | --- | --- | --- |
| ACME-100 | Epic | Checkout v2 | In Progress | the issue the demo opens |
| ACME-101 | Story | New cart | **Done** | child of ACME-100 |
| ACME-102 | Story | Tax rules | **Done** | child of ACME-100 |
| ACME-103 | Story | Saved cards | In Progress | child of ACME-100 |
| ACME-104 | Story | Gift cards | To Do | child of ACME-100 |
| ACME-105 | Bug | Payment retry loop | In Progress | link **blocks** ACME-100 |
| ACME-106 | Bug | Tax rounding | **Done** | link blocks ACME-100 (a done blocker is ignored) |

- Set each child's **parent** to ACME-100 (team-managed) or its **Epic Link** (company-managed).
- On ACME-105, use **Link → Blocks** from ACME-105 to ACME-100. The link direction matters:
  the app counts the issue that blocks, not the one being blocked.

### Three states the demo shows

1. **Blocked (about 40/100).** As seeded. Evidence: ACME-105 blocks it, two children are
   open, no release note, and any linked pull request without an approval.
2. **At risk.** Close ACME-103, move ACME-105 to Done, and open a pull request from a
   connected repository so the development panel has something to read. The score rises and
   the verdict becomes *At risk* while the release note is still missing.
3. **Ready (100).** Close every child, and add a comment on ACME-100 that starts with
   `Release note:` — for example:

   > Release note: Checkout now keeps the cart, applies tax by region, and retries a failed
   > payment twice before asking the customer.

   The card turns *Ready*, and the evidence list is empty.

If your site has no connected repository, the card's **Not checked** line says the
development panel could not be read, and the score does not punish it — that is the
intended behaviour, not a bug.

## 4. The Rovo agent

The agent is installed with the app. Open the Rovo chat in Jira (the **Chat** button in the
top bar), pick **Ship Confidence**, and ask *Is this epic ready to ship? (ACME-100)*. The
agent calls `get-ship-readiness` and answers with the verdict, the score and the evidence
with links. *What is blocking the release?* calls `list-ship-blockers`.

Rovo features appear according to plan and licence; if the agent is not listed, the panel and
the MCP tools still work, and `forge deploy` output names the modules that were registered.

## 5. The MCP tools

- **Rovo Studio:** create a custom agent and add the tools `get-ship-readiness`,
  `list-ship-blockers` and `draft-release-note` from **Ship Confidence**.
- **External MCP client (Preview):** an org admin enables the app under **Apps → Sites →
  Connected apps**, then the client connects to
  `https://mcp.atlassian.com/forge/<appId>` (the UUID part of `app.id`) and authorises the
  site. The same three tools are then callable from Claude, Cursor or a CI assistant.

## 6. Five-minute demo outline

| Time | What to show |
| --- | --- |
| 0:00–0:30 | The problem: "is this sprint shippable?" lives in five places in Jira. |
| 0:30–1:30 | Open ACME-100, press **Ship Confidence**: Blocked, 40/100, the evidence list, each link opening the issue or PR. |
| 1:30–2:30 | Rovo chat: "Why is this epic at risk?" — the agent answers from the same tool, names ACME-105, and links it. |
| 2:30–3:20 | Close ACME-103 and ACME-105 in another tab, press **Check again**: the score moves, the verdict changes. |
| 3:20–4:00 | Add the `Release note:` comment, press **Check again**: Ready, 100, empty evidence. |
| 4:00–4:30 | Press **Post readiness comment**, read the modal, post, show the comment on the issue. |
| 4:30–5:00 | An external MCP client calling the same tool, and one line on what this means: the same judgement, wherever the team works. |

Record at 1440×900, keep the browser at 100%, and do not show anything the video does not
actually do.

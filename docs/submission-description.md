<!-- Draft text description for the Devpost submission. Replace the placeholders after installing. -->
# Ship Confidence — the release decision, with its evidence

## The problem

Every sprint ends with the same question, and nobody owns the answer. "Can we ship this?"
The answer is spread across Jira: an epic's children, an issue someone marked as blocking,
a pull request from last night that nobody reviewed, a release note that exists only in a
teammate's head. A release manager reconstructs that picture by hand, under time pressure,
and the reconstruction is different every week.

## What we built

**Ship Confidence** is an Atlassian Forge app for Jira that makes the judgement explicit.
Open an epic, press the panel, and get:

- a score from 0 to 100 and a verdict — **Ready**, **At risk** or **Blocked**;
- the reasons, in plain language;
- every piece of evidence with a link: the unfinished children, the blocking issues, the
  pull requests without an approval, the missing release note;
- one line saying what could **not** be checked, so a gap never masquerades as a pass.

The same judgement is available where the work happens:

- a **Rovo agent** in the chat sidebar, with conversation starters and a reusable
  `rovo:skill` playbook;
- **Rovo MCP tools** — `get-ship-readiness`, `list-ship-blockers`, `draft-release-note` — for
  Rovo Studio agents and external MCP clients such as Claude or Cursor;
- **Automation**: the same actions can run on a schedule and post the verdict;
- one write, and only when asked: posting the verdict as a comment on the issue.

## How the judgement works

```
score = 100
      − share of child issues not done × 40
      − open "Blocks" issues × 15 (max 45)
      − linked pull requests without an approval × 10 (max 20)
      − no release note × 15
```

Three decisions make it trustworthy:

1. **Done means the status category is done**, not a status name that happens to contain the
   word.
2. **A blocker has a direction.** Only issues that a `Blocks` link says block this one, and
   that are not done, count. An issue this one blocks is never a blocker.
3. **Unknown is not zero.** When Jira's development panel cannot return review approvals, the
   app says so and leaves that rule out of the score, instead of silently counting every pull
   request as unapproved.

Every number is computed from the same code path, so the card, the agent, the MCP tool and
the comment can never disagree.

## Teamwork Graph

When the development panel cannot say which pull requests were approved, the app asks the
Teamwork Graph for the work item's linked pull requests with the curated query
`jiraWorkItemLinkedExternalPullRequests`, under `read:graph:issue:jira`. Because the graph
does not carry review approvals, those pull requests are listed as evidence and flagged as a
gap rather than scored — the app never invents a review status. A site without the graph
still gets a complete Jira-only verdict.

## Why this is the right shape for an agent

An agent should not replace the release manager's decision; it should do the reading that
decision needs, and show its work. Ship Confidence is built that way:

- **It explains, it does not block.** The verdict is a summary of the evidence; the deploy
  button stays human.
- **It never invents.** No issue, status, reviewer or number appears that the tool did not
  return; the agent's prompt says so, and the data gaps are part of the answer.
- **Writes are narrow.** One comment, on one issue, behind a confirmation, from the person
  who asked.
- **It is reusable.** The skill packages the reading rules; the MCP tools let the same check
  run from outside Jira; the score's weights are documented and in one file.

## Impact

Every Jira site has this question, and most teams answer it with a meeting. Ship Confidence
turns it into a repeatable check that costs one button, works for a team of three or three
hundred, and can be improved by anyone: the weights, the evidence and the playbook are
plain, commented code and markdown.

[App installation](https://developer.atlassian.com/platform/forge/) · [source](https://github.com/)

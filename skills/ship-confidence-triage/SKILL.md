---
name: ship-confidence-triage
description: Decide whether a Jira epic or sprint should ship, and explain the decision from its blockers, unfinished children, pull requests without an approval and a missing release note. Use when a team asks for a go/no-go call, a release check, or why a release is at risk.
allowed-tools: get-ship-readiness list-ship-blockers
---

# Ship-confidence triage

Use this playbook when someone asks whether work is ready to ship, or why a release looks
risky. The judgement itself is made by the `get-ship-readiness` tool; this playbook says
how to read its answer and what to advise.

## Steps

1. Find the issue key. Use the key the user named. If they did not name one, use the issue
   they are looking at, or ask for the epic or sprint key. Never guess a key.

2. Call `get-ship-readiness` with that key. Read the verdict, the score and every evidence
   line. The tool only reads; it is safe to call more than once.

3. If the answer says the release is **Blocked** or **At risk**, call `list-ship-blockers`
   with the same key when the user needs the blocking work named on its own. Do not call it
   when the readiness answer already lists the blockers and the user asked for a verdict.

4. Answer in this order:
   - the verdict and the score, in one line;
   - the single biggest reason, in plain words;
   - the evidence, as a short list with issue keys and links;
   - one sentence on what would most improve the score.

## Reading the answer

- **Children** are the issue's own child issues. A child that is not in a done status
  category counts against the score, whatever its name.
- **Blockers** are issues that a "Blocks" link says block this one and that are not done.
  An issue this one blocks is not a blocker.
- **Pull requests** come from Jira's development panel. A pull request with no approving
  reviewer costs points. If the answer says the approval state could not be read, say that
  plainly and do not guess: judge from the rest.
- **Release note**: the issue either carries the `release-note` label or has a comment that
  starts with "Release note". If neither, the note is missing.

## Rules

- Never invent an issue, a status, a reviewer or a number. Everything comes from the tool.
- Never say a release is fine when the tool reports a data gap that could hide a problem;
  say what could not be checked.
- Do not post anything. `get-ship-readiness` and `list-ship-blockers` only read. Recording
  the verdict as a comment is a separate action the person must ask for.
- When the team disagrees with the score, explain which evidence produced it, and let them
  decide. The score is a summary of the evidence, not a policy.

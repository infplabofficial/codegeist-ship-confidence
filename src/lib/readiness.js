// The readiness judgement: pure functions over normalised Jira data.
//
// Nothing here calls Atlassian, so it can be tested without a site. Every number the panel
// and the agent report comes from this file, and every piece of evidence carries the link
// it came from.
//
// Weights (they add up to the 100 points a clean epic keeps):
//   unfinished child issues   up to 40  (the share still open)
//   open blockers            15 each, up to 45
//   pull requests without an approval  10 each, up to 20
//   no release note          15
const WEIGHTS = {
  children: 40,
  blocker: 15,
  maxBlocker: 45,
  pullRequest: 10,
  maxPullRequest: 20,
  releaseNote: 15,
};

const VERDICT = {
  ready: { key: "ready", label: "Ready", sentence: "Nothing here holds the release back." },
  atRisk: { key: "at-risk", label: "At risk", sentence: "It can ship, but these should be settled first." },
  blocked: { key: "blocked", label: "Blocked", sentence: "The release should wait." },
};

/**
 * Count a list's states.
 *
 * :param items: Items with a boolean `done`.
 * :return: {total, done, open}.
 */
function tally(items) {
  const total = items.length;
  const done = items.filter((item) => item.done).length;
  return { total: total, done: done, open: total - done };
}

/**
 * Build the evidence list, most serious first, each item with a weight and a link.
 *
 * :param input: The normalised data, as service.js builds it.
 * :param counts: The tallies.
 * :return: The evidence items.
 */
function buildEvidence(input, counts) {
  const evidence = [];
  for (const blocker of input.blockers) {
    evidence.push({
      kind: "blocker",
      weight: WEIGHTS.blocker,
      label: `${blocker.key} still blocks the release`,
      detail: `${blocker.summary} — ${blocker.status}${blocker.assignee ? `, ${blocker.assignee}` : ", unassigned"}`,
      url: blocker.url,
    });
  }
  for (const child of input.children.filter((entry) => !entry.done)) {
    evidence.push({
      kind: "child",
      weight: counts.total ? Math.round(WEIGHTS.children / counts.total) : 0,
      label: `${child.key} is not done`,
      detail: `${child.summary} — ${child.status}`,
      url: child.url,
    });
  }
  for (const pullRequest of input.pullRequests || []) {
    if (pullRequest.approved === false) {
      evidence.push({
        kind: "pull-request",
        weight: WEIGHTS.pullRequest,
        label: `${pullRequest.title || `Pull request ${pullRequest.id}`} has no approval`,
        detail: pullRequest.reviewers && pullRequest.reviewers.length
          ? `Reviewers: ${pullRequest.reviewers.join(", ")}`
          : "No reviewer has approved it",
        url: pullRequest.url,
      });
    }
  }
  if (!input.releaseNote || !input.releaseNote.present) {
    evidence.push({
      kind: "release-note",
      weight: WEIGHTS.releaseNote,
      label: "No release note",
      detail: "Add a comment that starts with \"Release note\" on this issue, or the page's own note.",
      url: input.issue.url,
    });
  }
  return evidence;
}

/**
 * Judge a release from the evidence.
 *
 * :param input: {issue, children, blockers, pullRequests, releaseNote, dataGaps}.
 *   pullRequests is null when the development data could not be read.
 * :return: {score, verdict, verdictLabel, sentence, evidence, reasons, counts, dataGaps}.
 */
function evaluate(input) {
  const counts = tally(input.children);
  const openShare = counts.total ? counts.open / counts.total : 0;
  const childPenalty = Math.round(openShare * WEIGHTS.children);
  const blockerPenalty = Math.min(input.blockers.length * WEIGHTS.blocker, WEIGHTS.maxBlocker);
  // Only an explicit "not approved" costs points. An approval state that could not be read
  // (null, as Teamwork Graph returns) is a data gap, not a fault.
  const unapproved = (input.pullRequests || []).filter((pullRequest) => pullRequest.approved === false).length;
  const unknownApprovals = (input.pullRequests || []).filter((pullRequest) => pullRequest.approved === null).length;
  const pullRequestPenalty = Math.min(unapproved * WEIGHTS.pullRequest, WEIGHTS.maxPullRequest);
  const releaseNotePenalty = input.releaseNote && input.releaseNote.present ? 0 : WEIGHTS.releaseNote;

  const penalty = childPenalty + blockerPenalty + pullRequestPenalty + releaseNotePenalty;
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const verdict = score >= 80 ? VERDICT.ready : score >= 50 ? VERDICT.atRisk : VERDICT.blocked;

  const reasons = [];
  if (input.blockers.length) {
    reasons.push(`${input.blockers.length} open ${input.blockers.length === 1 ? "blocker" : "blockers"}: ${input.blockers.map((blocker) => blocker.key).join(", ")}.`);
  }
  if (counts.open) {
    reasons.push(`${counts.open} of ${counts.total} child ${counts.total === 1 ? "issue is" : "issues are"} still open.`);
  }
  if (unapproved) {
    reasons.push(`${unapproved} linked ${unapproved === 1 ? "pull request has" : "pull requests have"} no approval.`);
  }
  if (!input.releaseNote || !input.releaseNote.present) {
    reasons.push("No release note on the issue.");
  }
  if (!reasons.length) {
    reasons.push("Every child issue is done, nothing blocks it, and the release note is written.");
  }
  const dataGaps = (input.dataGaps || []).slice();
  if (unknownApprovals) {
    dataGaps.push(`${unknownApprovals} linked pull ${unknownApprovals === 1 ? "request has" : "requests have"} no readable approval state, so the review rule was not applied to ${unknownApprovals === 1 ? "it" : "them"}.`);
  }

  return {
    score: score,
    verdict: verdict.key,
    verdictLabel: verdict.label,
    sentence: verdict.sentence,
    evidence: buildEvidence(input, counts),
    reasons: reasons,
    counts: {
      children: counts,
      blockers: input.blockers.length,
      pullRequests: input.pullRequests ? input.pullRequests.length : null,
      unapprovedPullRequests: input.pullRequests ? unapproved : null,
    },
    penalties: {
      children: childPenalty,
      blockers: blockerPenalty,
      pullRequests: pullRequestPenalty,
      releaseNote: releaseNotePenalty,
    },
    dataGaps: dataGaps,
    issue: input.issue,
    releaseNote: input.releaseNote || null,
  };
}

/**
 * Draft a release note from the finished child issues.
 *
 * :param issue: {key, summary}.
 * :param children: The child issues, with `done`, `summary` and `key`.
 * :return: The draft text, or a sentence saying why it cannot be drafted.
 */
function draftReleaseNote(issue, children) {
  const done = children.filter((child) => child.done);
  if (!done.length) {
    return `No finished work to describe yet: no child issue of ${issue.key} is done.`;
  }
  const lines = [
    `Release note — ${issue.key}: ${issue.summary}`,
    "",
    "Included:",
    ...done.map((child) => `- ${child.summary} (${child.key})`),
  ];
  const open = children.filter((child) => !child.done);
  if (open.length) {
    lines.push("", `Not in this release: ${open.map((child) => child.key).join(", ")}.`);
  }
  return lines.join("\n");
}

module.exports = { evaluate, draftReleaseNote, WEIGHTS, VERDICT };

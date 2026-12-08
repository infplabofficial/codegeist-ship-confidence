// The Jira issue panel: the readiness card.
//
// UI Kit (render: native). It reads a report from the resolver and renders the verdict, the
// evidence with links, and a single write: posting the verdict as a comment, after the person
// confirms it in a modal.
import React, { useCallback, useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import {
  Badge,
  Box,
  Button,
  Heading,
  Link,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  ProgressBar,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield,
  useProductContext,
} from "@forge/react";

const APPEARANCE = {
  ready: "added",
  "at-risk": "important",
  blocked: "removed",
};

/**
 * One evidence row: what it is, what it says, and the Jira link.
 *
 * @param {Object} props {item}.
 * @returns {React.Element} The row.
 */
function EvidenceRow({ item }) {
  return (
    <Stack space="space.050">
      <Text>
        <Text as="strong">{item.label}</Text>
        {item.detail ? ` — ${item.detail}` : ""}
      </Text>
      {item.url ? (
        <Link href={item.url} target="_blank">
          Open in Jira
        </Link>
      ) : null}
    </Stack>
  );
}

/**
 * The panel.
 *
 * @returns {React.Element} The card.
 */
export default function ShipConfidencePanel() {
  const context = useProductContext();
  const issue = (context && context.extension && context.extension.issue) || {};
  const [epicKey, setEpicKey] = useState(issue.key || "");
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [posting, setPosting] = useState(false);
  const [posted, setPosted] = useState("");

  /**
   * Read one report from the resolver.
   *
   * @param {string} key The issue key.
   */
  const load = useCallback(async (key) => {
    if (!key) {
      return;
    }
    setLoading(true);
    setError("");
    setPosted("");
    try {
      const answer = await invoke("getShipReadiness", { epicKey: key });
      if (answer && answer.ok) {
        setReport(answer.report);
      } else {
        setReport(null);
        setError((answer && answer.reason) || "The report could not be read.");
      }
    } catch (problem) {
      setReport(null);
      setError(String((problem && problem.message) || problem));
    } finally {
      setLoading(false);
    }
  }, []);

  // Check the issue the panel is open on, once.
  useEffect(() => {
    if (issue.key) {
      load(issue.key);
    }
  }, [issue.key, load]);

  /**
   * Post the verdict after the confirmation.
   */
  const post = async () => {
    if (!report) {
      return;
    }
    setPosting(true);
    try {
      const answer = await invoke("postReadinessComment", { epicKey: report.issue.key });
      if (answer && answer.ok) {
        setPosted(`Comment posted on ${report.issue.key}.`);
        setConfirming(false);
      } else {
        setError((answer && answer.reason) || "The comment was not posted.");
        setConfirming(false);
      }
    } catch (problem) {
      setError(String((problem && problem.message) || problem));
      setConfirming(false);
    } finally {
      setPosting(false);
    }
  };

  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Heading as="h3">Ship Confidence</Heading>
        <Text>Judge a release from this issue&apos;s own evidence: children, blockers, linked pull requests and the release note.</Text>
      </Stack>

      <Stack space="space.100">
        <Textfield
          name="epicKey"
          value={epicKey}
          placeholder="ACME-42"
          onChange={(event) => setEpicKey(event.target.value)}
        />
        <Button appearance="primary" onClick={() => load(epicKey.trim().toUpperCase())} isDisabled={loading || !epicKey.trim()}>
          Check readiness
        </Button>
      </Stack>

      {loading ? (
        <Stack space="space.100" alignInline="center">
          <Spinner size="small" />
          <Text>Reading Jira evidence…</Text>
        </Stack>
      ) : null}

      {error ? (
        <SectionMessage appearance="error" title="Could not judge this release">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {posted ? (
        <SectionMessage appearance="success" title="Recorded">
          <Text>{posted}</Text>
        </SectionMessage>
      ) : null}

      {report ? (
        <Stack space="space.200">
          <Stack space="space.100">
            <Stack space="space.050" alignInline="center">
              <Badge appearance={APPEARANCE[report.verdict] || "default"}>{report.verdictLabel}</Badge>
              <Text>
                <Text as="strong">{report.score}</Text>
                /100
              </Text>
            </Stack>
            <ProgressBar value={report.score} ariaLabel={`Readiness ${report.score} of 100`} />
            <Text>
              <Text as="strong">{report.issue.key}</Text>
              {` ${report.issue.summary}`}
            </Text>
            <Text>{report.sentence}</Text>
          </Stack>

          <Stack space="space.050">
            {report.reasons.map((reason, index) => (
              <Text key={`reason-${index}`}>{`• ${reason}`}</Text>
            ))}
          </Stack>

          {report.evidence.length ? (
            <Stack space="space.100">
              <Heading as="h4">Evidence</Heading>
              {report.evidence.slice(0, 12).map((item, index) => (
                <EvidenceRow key={`evidence-${index}`} item={item} />
              ))}
            </Stack>
          ) : (
            <SectionMessage appearance="success" title="Nothing outstanding">
              <Text>Every child issue is done, nothing blocks it, and the release note is written.</Text>
            </SectionMessage>
          )}

          {report.dataGaps.length ? (
            <SectionMessage appearance="warning" title="Not checked">
              <Stack space="space.050">
                {report.dataGaps.map((gap, index) => (
                  <Text key={`gap-${index}`}>{`• ${gap}`}</Text>
                ))}
              </Stack>
            </SectionMessage>
          ) : null}

          <Stack space="space.100" alignInline="center">
            <Button appearance="subtle" onClick={() => load(report.issue.key)}>
              Check again
            </Button>
            <Button onClick={() => setConfirming(true)}>Post readiness comment</Button>
            {report.issue.url ? (
              <Link href={report.issue.url} target="_blank">
                Open the issue
              </Link>
            ) : null}
          </Stack>
        </Stack>
      ) : null}

      <ModalTransition>
        {confirming && report ? (
          <Modal onClose={() => setConfirming(false)}>
            <ModalHeader>
              <ModalTitle appearance="warning">Post this verdict on {report.issue.key}?</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Text>This writes one comment on the issue, as you. Nothing else changes.</Text>
              <Box padding="space.100">
                <Text>{report.comment}</Text>
              </Box>
            </ModalBody>
            <ModalFooter>
              <Button appearance="primary" onClick={post} isDisabled={posting}>
                {posting ? "Posting…" : "Post the comment"}
              </Button>
              <Button appearance="subtle" onClick={() => setConfirming(false)} isDisabled={posting}>
                Don&apos;t post
              </Button>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

// Nothing imports this module, so tree shaking drops the panel from the production bundle
// unless the component is referenced once at the top level. Keep it, or the frame renders blank.
if (typeof window !== "undefined") {
  window.__shipConfidencePanel = ShipConfidencePanel;
}

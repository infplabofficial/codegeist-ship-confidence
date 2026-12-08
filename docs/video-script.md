# Five-minute video — shot list and voice-over

Codegeist requires a video under 5 minutes showing the app working. Record at 1440×900,
browser at 100%, cursor slow, and speak in your own voice (English, or Korean with English
subtitles).

Before the take: install the app, seed the data from `install-and-demo.md` in its **Blocked**
state, open ACME-100 in one tab and ACME-105 in another, and clear the Rovo chat.

| Time | Screen | Voice |
| --- | --- | --- |
| 0:00–0:25 | Jira board with several issues open | "Every sprint ends with one question: can we ship? The answer is somewhere in Jira — children, blockers, pull requests, a release note. Today each release manager rebuilds it by hand." |
| 0:25–0:55 | Open ACME-100, point at the **Ship Confidence** button, press it | "This is Ship Confidence. It reads the evidence for an epic and judges it. I press the panel on checkout v2." |
| 0:55–1:45 | The card: Blocked, 40/100, the reasons, the evidence list; click one blocker link and come back | "Blocked, forty out of a hundred. The reasons are specific: ACME-105 still blocks it, two of four children are open, no release note, and a pull request has no approval. Every line is a link to the issue or the pull request, so I can check the app rather than trust it." |
| 1:45–2:25 | Rovo chat, choose Ship Confidence, ask "Why is this epic at risk?" | "The same judgement lives in Rovo. I ask why the epic is at risk, and the agent answers from the same tool — same score, same evidence, with links." |
| 2:25–3:05 | Ask "What is blocking the release?" | "When I only want the blockers, it calls the blocker tool and names them, with status and owner." |
| 3:05–3:45 | Second tab: close ACME-103, move ACME-105 to Done; back to the panel, **Check again** | "Now I do the work. I close the open story and the blocking bug, come back, and check again. The score moves and the verdict changes — the app is reading live Jira, not a cached report." |
| 3:45–4:15 | Add the `Release note:` comment on ACME-100, **Check again** | "The release note was the last thing missing. I write it as a comment, check again: a hundred, Ready, nothing outstanding." |
| 4:15–4:40 | **Post readiness comment** → modal → **Post the comment** → the comment on the issue | "One write, and I have to confirm it: the verdict goes into the issue as a comment, so the release decision is recorded where the team already looks." |
| 4:40–5:00 | Rovo Studio or an MCP client calling `get-ship-readiness` | "The same three tools are exposed over Rovo MCP, so a Rovo Studio agent — or Claude, or Cursor — can run the identical check. One judgement, wherever the team works." |

If you show the MCP client, show a real call and a real answer; if the external MCP access is
not enabled on your site, cut that shot rather than describe it as if it were shown.

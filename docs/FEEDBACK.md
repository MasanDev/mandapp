# Tester feedback

`modules/feedback.js` adds a 💬 button above the teacher button. A tester points at something on the screen (or writes a
general comment), types or dictates the comment, and the app creates a GitHub issue in the private test repo
(`MasanDev/mandapp-tester`, label `feedback`). The screenshot goes to `feedback/<date>-<id>.jpg` in the same repo.

## Turning it on and off

- In the app: 我 → Settings → Tester feedback: the switch, the name on comments, repo and token. The repo and token are the
  same as for Test recordings (`studio-gh-repo`, `studio-gh-token` in localStorage).
- A setup link turns it on in one tap: `https://masandev.github.io/mandapp/#feedback-setup?name=Anna` (add `&token=…` only
  if that browser has no token yet; the link is removed from the address bar after it is used, and the fragment is never
  sent to a server).
- The token is a fine-grained GitHub token for `MasanDev/mandapp-tester` only, with **Issues** and **Contents**: read and write.
- Feedback only runs in **developer mode** (`core/dev.js`): open the app once with `?dev=1` (a `#feedback-setup` link
  also turns it on). `?dev=0` turns it off. The published app never shows it, so nothing has to change before publishing;
  revoke the token when testing ends.

## The issue

Title `[Bug|Design|Text|Idea] first line`. The body has the comment, then a `---` section with who, screen (`#view`), the
element (CSS selector and its text), device, app version (service worker cache name), the screenshot, and a hidden
`<!-- mandapp-feedback {json} -->` line with the same data for code.

Comments the tester writes in the app end with `<!-- mandapp-feedback-reply -->`. Approval is a comment starting with
`✅ Godkänt`, then the issue is closed (completed). Asking for changes is `🔁 Ändring önskas`, label `status:changes`, and a
closed issue is reopened.

## Status labels (exactly one while open)

| Label | Meaning | Set by |
|---|---|---|
| `status:new` | new, not started | the app |
| `status:working` | Claude is working on it | Claude |
| `status:review` | live on masandev.github.io/mandapp, ready to test | Claude, after merge and Pages deploy |
| `status:changes` | the tester asked for changes | the app |
| `needs-mattias` | a question of direction (new feature, taste, removing things): Mattias decides | Claude |
| closed, completed | approved by the tester | the app |
| closed, not planned | will not be done (Mattias decided) | Claude |

## Processing feedback (for Claude)

1. List open issues with label `feedback` and `status:new` or `status:changes` in `MasanDev/mandapp-tester`. Read the body,
   the screenshot and all comments (newest tester comment first for `status:changes`).
2. Check the research first (Mattias' rule, 2026-12-02): does the change touch an established language-learning method
   or finding? Read the SLA report (`/mnt/project-files/mandapp/sprakforskning/report.md`) and the sources for that
   exercise in `modules/info.js`. Write the research impact in the report to Mattias (one or two lines per change). If the
   change works against a method the app relies on (e.g. retrieval before seeing the answer, spacing, hidden pinyin from
   HSK 3, no automatic pronunciation verdicts), it is a direction question → `needs-mattias`, even if it is small.
3. Decide: small and clear (a bug, layout, wording, a control that is hard to find) → fix. A change of direction (new
   feature, removing or redesigning something, matters of taste, contradicting an earlier decision of Mattias) → add
   `needs-mattias`, comment what the question is, and tell Mattias; do not build it.
4. Set `status:working`, fix it on a branch in `MasanDev/mandapp`, one PR per issue or a small group, with
   `Feedback: MasanDev/mandapp-tester#N` in the PR body. Bump the `sw.js` cache version so the tester gets the update.
5. Before asking Mattias to merge: take before/after screenshots of the change (Playwright, iPhone size; a git worktree of
   main for before and the PR branch for after), save them as `/mnt/project-files/mandapp/feedback-bilder/prN-fore.png`
   and `prN-efter.png`, and attach them to the message to Mattias. Merge only after his ok.
6. Comment on the issue in Swedish, plainly: what changed and the PR link (end with the Claude Code footer).
7. After the PR is merged and GitHub Pages has deployed, set `status:review`. The tester then sees "Ready to test" and a
   green 💬 button.

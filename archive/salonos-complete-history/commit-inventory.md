# Commit inventory

## Snapshot anchor

- Preview head: `aff8c130a0a8bd733ace61d1e37e32ac4a411de5`
- Preview tree: `72b687b5e980e33ba9bba2f09014d98890831d18`
- Preview head date: 2026-12-29T13:45:24Z
- PR #16 squash commit: `b6fe55464887d7f9eb999bec4eaa53edb1e11f7e` (parent `1eadfe1df99e0d9ad778b1f0ca8a33181c538516`); current preview is a descendant of this commit.
- PR #16 original source head: `c5ff6efdf6995830ea6675f5980e3c762e48ea15`; its original commits are not all ancestors because GitHub squash-merged the PR.

## Divergent branch commit counts relative to preview

The exact head commit and tree SHA for every branch is preserved in `snapshots/branch-heads.json`. The following branches have unique commits not in the preview ancestry:

| Branch | Unique commits | Review |
|---|---:|---|
| base44/phase1-booking-operations | 18 | Squash-equivalent content already integrated by PR #16 |
| base44/phase1-setup-operations | 9 | PR #15 candidate; not integrated |
| base44/salonos-homepage | 1 | Original Base44 handoff components/data contract |
| chatgpt-access-test-2026-12-16 | 2 | Temporary access test; no file delta |
| deploy/arvan-vps | 14 | Earlier Docker/Nitro deployment candidate |
| experiment/ai-comparison-archive | 13 | Historical AI experiment reports/context |
| fix/mobile-identity-copy-and-docs | 4 | Includes read-only confirmation that Staging 0018 is present |
| main | 12 | Manual VPS preflight and domain diagnostics only |
| qa/staging-contract-ci-2026-12-20 | 4 | CI workflow adjustments |
| task/mobile-identity-otp-migration | 19 | OTP/legacy identity migration candidate; conflicts with current non-blocking verification policy |

All other branch heads are ancestors of preview or identical to it (zero unique commits by the compare API). The 24 immutable branch commit/tree pointers are the full snapshot index; Git history remains available through each commit's parent chain. No tag refs exist.

## Important commit anchors

- `7f4d8a045fa75aa0d8da0974c3523c3da4d8de9f`: common base between current preview and main; main has 12 later workflow commits, preview has the larger product integration history.
- `19e14eb8b36f8b546b9b91a4eb5ee8faefedfb59`: integrated feature stack (PR #10).
- `edbfac712ebc6a12d9982b10cf91f715aa9b4e1b`: Hark staging migration port (PR #9).
- `ba96d3eae876f64aa7eb53ee2d89bf12eb4f247b`: read-only Staging 0018 verification documentation.
- `615276db3c162c1e6307cfb295a4c7ae85981bc3`: latest mobile identity/OTP candidate.
- `bceb5ce50e957c073768dd213aca8ff3f8ac95d4`: latest setup dashboard candidate.


## Full commit records

`commit-history.json` now contains **249 unique commit records** captured from GitHub: every commit reachable from the 2026-12-29 preview baseline plus the commit sets unique to the ten divergent original branch heads. Records include full SHA, tree SHA, parent SHAs, author/committer, dates, message and branch-source labels. Records are deduplicated by commit SHA. The archive/integration branches were created after this capture and are not part of the original 24-branch inventory.

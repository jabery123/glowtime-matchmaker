# SalonOS complete history archive

This archive is an immutable-reference inventory captured from GitHub on 2026-12-29. It preserves every branch head and tree SHA, all 16 PR states, migration lineage and feature disposition. It does not rewrite or delete historical refs.

## Contents

- `branch-inventory.md`: all 24 branches, dates, SHA pointers, ahead/behind counts, PR links and value.
- `pull-request-inventory.md`: all 16 PRs, status, scope, file/commit counts and validation evidence.
- `commit-inventory.md`: branch divergence counts and key commit anchors.
- `commit-history.json`: 249 unique full commit records, parent/tree SHAs, messages, authors, dates and source branches.
- `migration-inventory.md`: current 0000–0018 chain, Staging evidence, numbering conflicts and Git blob SHAs.
- `feature-inventory.md`: capability status and integration disposition.
- `historical-decisions.md`: owner decisions and conflicts between old documents and current instructions.
- `snapshots/branch-heads.json`: immutable commit/tree SHA for every branch.
- `archive-manifest.json`: archive scope, counts and limitations.

## Recovery

Each branch snapshot can be retrieved by its commit SHA and reconstructed from its tree SHA using GitHub's Git database API or a normal Git clone/fetch. All original branches remain untouched. No tags were present.

## Important limitation

This is a SHA-addressed snapshot index, not a Git Bundle or ZIP archive. The execution environment could access GitHub's API but could not resolve GitHub during a local clone, so binary snapshots could not be generated. Do not mistake this index for an independent offline backup.

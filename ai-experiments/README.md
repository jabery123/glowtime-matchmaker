# AI Experiments Archive

This directory stores reviewable snapshots and reports from AI-assisted development experiments.

## Rules

- This archive is documentation/reference only. The application does not import or execute code from here.
- Never edit `main` during experiments. Use a dedicated experiment branch for runnable changes.
- Keep each AI's work in its own directory and group work by stage.
- For each stage, record the task, files changed, rationale, tests run, test results, and known limitations.
- Store proposed patches or snapshots here for comparison; apply approved changes to the project's real source files only on an experiment branch.
- Do not copy secrets, credentials, production data, or real customer information into this archive.
- Do not store database migrations here as a way to bypass the repository's database-change rules.

## Directory convention

```text
ai-experiments/
  base44/
    stage-01/
      report.md
      patch/
  primio/
    stage-01/
      report.md
      patch/
  project-context/
    PROJECT_CONTEXT.fa.md
    FINDINGS_REGISTER.fa.md
    OPERATING_PROMPT.fa.md
    CHANGELOG.md
  lovable/
    stage-01/
      report.md
      patch/
  chatgpt/
    stage-01/
      report.md
      patch/
  claude/
    stage-01/
      report.md
      patch/
```

A stage's `patch/` directory contains reference copies/diffs only. It is not part of the application's build or runtime.

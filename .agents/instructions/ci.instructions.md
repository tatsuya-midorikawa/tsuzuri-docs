---
description: "Use when editing .github/workflows/reference.yml, scripts/gen-docs.mjs, scripts/check-cli-docs.mjs, scripts/check-docs.mjs, or debugging CI failures in tsuzuri-docs."
applyTo: [".github/**", "scripts/**"]
---
# CI and reference verification workflow

- Treat a red `Language Reference Verification` (`reference.yml`) job as blocking. Compare with earlier runs on `main` (`gh run list --branch main --workflow reference.yml --limit 3`) to distinguish upstream `tsuzuri-lang` drift from errors introduced by the branch.
- How `reference.yml` selects checks:
  - On `pull_request` and `push` to `main`, when `scripts/` is unchanged, `Determine pages to verify` collects changed Markdown files (`README.md`, `docs/**/*.md`). If no Markdown page changed, the compiler checkout and build are skipped; if specific pages changed, `node scripts/check-docs.mjs $PAGES` runs on those pages only.
  - When `scripts/` changes, or on `workflow_dispatch` and the daily `schedule` run, `list` stays empty and the job runs `node scripts/gen-docs.mjs --check`, `node scripts/check-cli-docs.mjs`, and `node scripts/check-docs.mjs` across the entire repository against the latest `tatsuya-midorikawa/tsuzuri-lang` `main` compiler.
  - Because page-only PRs skip `check-cli-docs.mjs` in CI, always run `node scripts/gen-docs.mjs --check` and `node scripts/check-cli-docs.mjs` locally whenever updating CLI flags, environment variables, diagnostic codes, compiler versions, or `docs/stdlib/**` signatures.
- Decouple PR review rounds from CI runs:
  - Push review-iteration commits with `[skip ci]` while resolving `copilot-pull-request-reviewer` comments (settle within three rounds), then push a single commit without `[skip ci]` to trigger `reference.yml`.
  - Keep `[skip ci]` out of the pull request title, pull request description, and final commit before merging: a squash or merge commit on `main` containing `[skip ci]` suppresses `push` workflows on `main`. Check `gh run list --commit <sha>` after merging.
- Inspect CI failures directly with `gh run list --branch <branch>` and `gh run view <run-id> --log-failed` instead of asking the user to paste logs.

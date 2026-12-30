# tsuzuri-docs: instructions for documentation changes and pull request reviews

`tsuzuri-docs` is the official Japanese language reference for the Tsuzuri programming language, paired with the
compiler repository `tatsuya-midorikawa/tsuzuri-lang`. `AGENTS.md` holds the workflow and verification commands,
`.github/instructions/natural-japanese.instructions.md` defines the Japanese writing rules, and
`.github/instructions/no-ai-slop.instructions.md` defines code and script quality rules. Read those instead of
guessing; this file states what decides a review.

## Invariants of every change

- Documentation matches the Tsuzuri compiler and standard library (`tatsuya-midorikawa/tsuzuri-lang`): syntax,
  semantics, types, ownership and borrowing, `std/` signatures and subject-last argument order (`docs/stdlib/conventions.md`),
  CLI commands/flags/environment variables, diagnostic codes, and compiler version (`YYYY.MM.DD+stable.N`).
- Every executable `tsuzuri` code fence starts at column 1, passes `tsuzuri check`, produces identical results at
  `-O0` and `-O3` when marked with `run=`, and passes `tsuzuri test` when containing `test "..."`.
- Output and formatting are deterministic: blocks between `<!-- generated:NAME -->` and `<!-- /generated:NAME -->`
  come solely from `node scripts/gen-docs.mjs` (`--check` passes), relative file links and `#heading` fragment
  anchors resolve without duplicates, and all files use LF (`\n`) line endings with a trailing newline.
- Prose follows `.github/instructions/natural-japanese.instructions.md` and does not leak internal compiler ticket
  or decision IDs into user-facing reference pages (except historical release notes in `docs/compiler/stability.md`).

## What a review reports

Report every finding of these kinds in the first review, each with the concrete page, code example, or input that
fails and what goes wrong, one comment per root cause:

1. Statements, type signatures, parameter orders, semantics, or platform notes that contradict the Tsuzuri compiler
   or `std/` implementation.
2. Invalid, unchecked, or non-idiomatic `tsuzuri` code fences: indented fences skipped by `scripts/check-docs.mjs`,
   `-O0` vs `-O3` divergence, wrong type parameter syntax (`<T>` instead of `<'a>`), F#-style space before `()` on
   zero-argument definitions (`Vec.empty ()`), or no-op conversion round-trips.
3. Hand-edited or stale `<!-- generated:... -->` blocks, or undocumented CLI flags, environment variables,
   diagnostic codes, version strings, or public `std/` functions checked by `scripts/check-cli-docs.mjs`.
4. Broken relative links, missing `#heading` anchors, duplicate headings on the same page causing anchor collisions,
   or CRLF line endings.
5. Defects in `scripts/*.mjs`: parser/regex drift against Tsuzuri declarations (such as missing `io def` or leading
   `@attribute` lines), swallowed errors (`catch {}`), path/argument bugs, or non-deterministic output.
6. Clear violations of `.github/instructions/natural-japanese.instructions.md` (academic literal translations where
   standard software-engineering terms exist, colloquialisms, abstract filler words, or triple repetition).

When unsure whether something contradicts the compiler, report it and state what you could not verify.

## What a review does not report

Only these, and only when no defect of the kinds above is shown:

- Defensive guards or abstractions in `scripts/*.mjs` for a path whose invariant an earlier check or constant already
  establishes.
- Stylistic rewrites of unchanged paragraphs or pages outside the pull request's scope.
- Requirements outside the task (new pages, extra options, or speculative generalizations for future callers).
- A point already answered in a resolved thread, unless there is new evidence.

When writing documentation or scripts, follow the same rules: keep diffs minimal, accurate, and scoped to the task.

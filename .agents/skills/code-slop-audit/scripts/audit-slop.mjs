// Read-only AI Slop detector for tsuzuri-docs.
// Scans reference Markdown pages (`README.md`, `docs/**/*.md`), scripts (`scripts/*.mjs`),
// and agent customization mirrors (`.agents/`, `.github/`, `.claude/`) for deterministic AI Slop
// violations and structural watches.
//
// Usage:
//   node .claude/skills/code-slop-audit/scripts/audit-slop.mjs [--root DIR] [--diff [BASE]] [--json] [--strict]

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export const THRESHOLDS = Object.freeze({
  cloneWindowLines: 28,
});

const SOURCE_SCAN_TARGETS = [
  { file: 'README.md' },
  { dir: 'docs', exts: ['.md'] },
  { dir: 'scripts', exts: ['.mjs'] },
  { dir: '.agents', exts: ['.md', '.mjs'] },
  { file: '.github/copilot-instructions.md' },
  { dir: '.github/instructions', exts: ['.md'] },
  { dir: '.github/skills', exts: ['.md', '.mjs'] },
  { dir: '.claude', exts: ['.md', '.mjs'] },
];

const CHEERLEADER_COMMENT_RE =
  /^\s*\/\/(?![!/])\s*(?:Zero-edit exact match!|Here(?:'s| is) the (?:updated|fixed|new)\b|Let's now\b|Fixed the bug!|Voila!)/i;

const SELF_TALK_COMMENT_RE = /^\s*\/\/[/!]?\s*(?:Wait[:,]|Hmm\b|Oops\b|Actually,|YES\b)/;

const EXCLAMATION_COMMENT_RE = /^\s*\/\/[/!]?\s.*[A-Za-z`)\]"']!\s*$/;

const BANG_SPELLING_RE =
  /\b(?:assert|assert_eq|assert_ne|debug_assert|println|eprintln|print|vec|format|matches|todo|unreachable|panic|write|writeln|bail|include_str|concat|cfg|env|let|use|do|yield|return|match|and|macro_rules)!\s*$/;

const VOID_STATEMENT_RE = /^\s*void\s+[A-Za-z_$][\w$]*\s*;\s*$/;
const EMPTY_CATCH_RE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/;
const OPEN_CATCH_RE = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*$/;
const SINGLE_LINE_STRING_RE = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\\n]|\\.)*`/g;

const NOOP_TZ_ROUNDTRIP_PATTERNS = [
  { label: 'Vec.to_array (Vec.of_array ...)', re: /\bVec\.to_array\s*\(\s*Vec\.of_array\b/ },
  { label: 'Vec.of_array ... |> Vec.to_array', re: /\bVec\.of_array\b[^|\n]*\|>\s*Vec\.to_array\b/ },
  { label: 'Array.to_list (Array.of_list ...)', re: /\bArray\.to_list\s*\(\s*Array\.of_list\b/ },
  { label: 'Maybe.get ... |> Maybe.Some', re: /\bMaybe\.get\b[^|\n]*\|>\s*Maybe\.Some\b/ },
  { label: 'Maybe.Some (Maybe.get ...)', re: /\bMaybe\.Some\s*\(\s*Maybe\.get\b/ },
];

const ZERO_ARG_SPACE_UNIT_RE =
  /\b(?:Vec|SmallVec|SmallBytes|Map|Set|HashMap|HashSet)\.empty\s+\(\)|\bDefault\.default\s+\(\)/;

// Internal compiler ticket/decision IDs (`GA83`, `PR71`, `PW26`, `D-59`), excluding UAX #29 rules (`GB11`, `GB9c`).
const INTERNAL_TICKET_RE = /\b(?:G[A-Z]?\d{2}|P[WBRMXS-Z]\d{2}|D-\d{2})\b/g;
const UAX_CONTEXT_RE = /UAX\s*#29|ZWJ|書記素|文字結合/;

function commentSlop(line) {
  if (CHEERLEADER_COMMENT_RE.test(line) || SELF_TALK_COMMENT_RE.test(line)) {
    return 'conversational/cheerleader comment';
  }
  if (
    EXCLAMATION_COMMENT_RE.test(line) &&
    !BANG_SPELLING_RE.test(line) &&
    (line.split('`').length - 1) % 2 === 0
  ) {
    return 'comment ending with an exclamation mark';
  }
  return null;
}

function rel(root, absPath) {
  return path.relative(root, absPath).replace(/\\/g, '/');
}

function walkFiles(directory, exts, results = []) {
  if (!existsSync(directory)) return results;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (
      entry.name === 'node_modules' ||
      entry.name === 'target' ||
      entry.name === '.git' ||
      entry.name === '.tsuzuri' ||
      entry.name === '.tsuzuri-src'
    ) {
      continue;
    }
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, results);
    } else if (entry.isFile() && exts.some(ext => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

function collectChangedFiles(root, base) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const names = new Set(git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean));
  for (const range of [[`${base}...HEAD`], ['HEAD']]) {
    for (const name of git('diff', '--name-only', '--no-renames', '-z', ...range).split('\0')) {
      if (name) names.add(name);
    }
  }
  return new Set([...names].filter(file => existsSync(path.join(root, file))));
}

function listRelativeFiles(dir, baseDir = dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      listRelativeFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).replace(/\\/g, '/'));
    }
  }
  return out.sort();
}

function checkCustomizationMirrors(root, violations) {
  const agentsInstrDir = path.join(root, '.agents/instructions');
  const githubInstrDir = path.join(root, '.github/instructions');
  if (existsSync(agentsInstrDir) || existsSync(githubInstrDir)) {
    const aFiles = listRelativeFiles(agentsInstrDir);
    const gFiles = listRelativeFiles(githubInstrDir);
    const allInstr = new Set([...aFiles, ...gFiles]);
    for (const file of [...allInstr].sort()) {
      const aPath = path.join(agentsInstrDir, file);
      const gPath = path.join(githubInstrDir, file);
      if (!existsSync(aPath) || !existsSync(gPath)) {
        violations.push({
          id: 'customization_mirror_drift',
          file: existsSync(aPath) ? `.github/instructions/${file}` : `.agents/instructions/${file}`,
          line: 1,
          detail: `instruction file '${file}' must exist in both .agents/instructions/ and .github/instructions/`,
        });
      } else if (!readFileSync(aPath).equals(readFileSync(gPath))) {
        violations.push({
          id: 'customization_mirror_drift',
          file: `.agents/instructions/${file}`,
          line: 1,
          detail: `.agents/instructions/${file} and .github/instructions/${file} differ`,
        });
      }
    }
  }

  const agentsCopilot = path.join(root, '.agents/copilot-instructions.md');
  const githubCopilot = path.join(root, '.github/copilot-instructions.md');
  if (existsSync(agentsCopilot) || existsSync(githubCopilot)) {
    if (!existsSync(agentsCopilot) || !existsSync(githubCopilot)) {
      violations.push({
        id: 'customization_mirror_drift',
        file: existsSync(agentsCopilot) ? '.github/copilot-instructions.md' : '.agents/copilot-instructions.md',
        line: 1,
        detail: 'copilot-instructions.md must exist in both .agents/ and .github/',
      });
    } else if (!readFileSync(agentsCopilot).equals(readFileSync(githubCopilot))) {
      violations.push({
        id: 'customization_mirror_drift',
        file: '.agents/copilot-instructions.md',
        line: 1,
        detail: '.agents/copilot-instructions.md and .github/copilot-instructions.md differ',
      });
    }
  }

  const skillRoots = ['.claude/skills', '.agents/skills', '.github/skills'];
  const existingSkillRoots = skillRoots.filter(dir => existsSync(path.join(root, dir)));
  if (existingSkillRoots.length >= 1) {
    const skillNames = new Set();
    for (const dir of existingSkillRoots) {
      for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
        if (entry.isDirectory() && !entry.name.startsWith('.')) skillNames.add(entry.name);
      }
    }
    for (const skill of [...skillNames].sort()) {
      const canonicalDir = path.join(root, '.claude/skills', skill);
      if (!existsSync(canonicalDir)) {
        violations.push({
          id: 'customization_mirror_drift',
          file: `.claude/skills/${skill}`,
          line: 1,
          detail: `skill '${skill}' is missing from .claude/skills/`,
        });
        continue;
      }
      const canonicalFiles = listRelativeFiles(canonicalDir);
      for (const targetRoot of ['.agents/skills', '.github/skills']) {
        const mirrorDir = path.join(root, targetRoot, skill);
        if (!existsSync(mirrorDir)) {
          violations.push({
            id: 'customization_mirror_drift',
            file: `${targetRoot}/${skill}`,
            line: 1,
            detail: `skill '${skill}' is missing from ${targetRoot}/`,
          });
          continue;
        }
        const mirrorFiles = listRelativeFiles(mirrorDir);
        const union = new Set([...canonicalFiles, ...mirrorFiles]);
        for (const subFile of [...union].sort()) {
          const cFile = path.join(canonicalDir, subFile);
          const mFile = path.join(mirrorDir, subFile);
          if (!existsSync(cFile) || !existsSync(mFile)) {
            violations.push({
              id: 'customization_mirror_drift',
              file: `${targetRoot}/${skill}/${subFile}`,
              line: 1,
              detail: `skill file '${skill}/${subFile}' is not mirrored across .claude/, .agents/, and .github/`,
            });
          } else if (!readFileSync(cFile).equals(readFileSync(mFile))) {
            violations.push({
              id: 'customization_mirror_drift',
              file: `${targetRoot}/${skill}/${subFile}`,
              line: 1,
              detail: `${targetRoot}/${skill}/${subFile} differs from .claude/skills/${skill}/${subFile}`,
            });
          }
        }
      }
    }
  }
}

function checkGenDocsSyntaxSync(root, filterSet, violations) {
  const relPath = 'scripts/gen-docs.mjs';
  if (filterSet && !filterSet.has(relPath)) return;
  const fullPath = path.join(root, relPath);
  if (!existsSync(fullPath)) return;
  const text = readFileSync(fullPath, 'utf8');
  const fnMatch = /function\s+parseStdPage\b[\s\S]*?(?:\n\}|\}\s*$)/m.exec(text);
  if (!fnMatch) return;
  const body = fnMatch[0];
  const supportsIoDef = /\bio\b/.test(body);
  const supportsLeadingAttr = /@\[a-z_|startsWith\('@'\)/.test(body);
  if (!supportsIoDef || !supportsLeadingAttr) {
    violations.push({
      id: 'std_doc_syntax_drift',
      file: relPath,
      line: 1,
      detail: 'parseStdPage in scripts/gen-docs.mjs must recognize `io def` and `@[a-z_]+` leading attributes',
    });
  }
}

function detectIntraFileClones(relPath, lines, windowSize, watches) {
  const norm = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (
      !trimmed ||
      trimmed === '}' ||
      trimmed === '};' ||
      trimmed === '),' ||
      trimmed === ')' ||
      trimmed.startsWith('//')
    ) {
      continue;
    }
    norm.push({ line: i + 1, text: trimmed });
  }
  if (norm.length < windowSize * 2) return;
  const firstSeen = new Map();
  let lastReportedIdx = -windowSize;
  for (let i = 0; i + windowSize <= norm.length; i++) {
    const block = norm
      .slice(i, i + windowSize)
      .map(item => item.text)
      .join('\n');
    const prevLine = firstSeen.get(block);
    if (prevLine !== undefined) {
      if (i - lastReportedIdx >= windowSize) {
        watches.push({
          id: 'intra_file_exact_clone',
          file: relPath,
          line: norm[i].line,
          detail: `${windowSize}+ non-trivial lines duplicate lines starting at ${relPath}:${prevLine}`,
        });
        lastReportedIdx = i;
      }
    } else {
      firstSeen.set(block, norm[i].line);
    }
  }
}

function scanJsFile(relPath, lines, violations, watches) {
  const isAuditScript = relPath.includes('/skills/code-slop-audit/');
  let recentLoopLine = -100;
  let docBlockOpen = false;
  let docBlockClosedAt = -100;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trimStart();
    if (trimmed.startsWith('//')) continue;
    const code = raw.replace(/\/\/.*$/, '');
    if (!isAuditScript) {
      const unquoted = raw.replace(SINGLE_LINE_STRING_RE, "''");
      if (
        EMPTY_CATCH_RE.test(unquoted) ||
        (OPEN_CATCH_RE.test(unquoted) && (lines[i + 1] ?? '').trimStart().startsWith('}'))
      ) {
        violations.push({
          id: 'empty_catch',
          file: relPath,
          line: i + 1,
          detail: `empty catch block in '${raw.trim()}': handle the error, rethrow what is unexpected, or state in the block why it is ignored`,
        });
      }
      if (trimmed.startsWith('/**')) {
        if (docBlockClosedAt === i - 1) {
          violations.push({
            id: 'stacked_doc_comment',
            file: relPath,
            line: i,
            detail: 'a doc comment directly above another doc comment documents nothing: move it to its declaration or delete it',
          });
        }
        docBlockOpen = true;
      }
      if (docBlockOpen && raw.includes('*/')) {
        docBlockOpen = false;
        docBlockClosedAt = i;
      }
      if (VOID_STATEMENT_RE.test(code)) {
        violations.push({
          id: 'discarded_binding',
          file: relPath,
          line: i + 1,
          detail: `'${raw.trim()}' only silences an unused warning: remove the binding or the parameter`,
        });
      }
    }
    if (/\b(?:for|while)\s*\(/.test(code)) {
      recentLoopLine = i;
    } else if (!isAuditScript && i - recentLoopLine <= 6 && /\b(?:new\s+RegExp|readFileSync)\s*\(/.test(code)) {
      watches.push({
        id: 'loop_regexp_or_readfile',
        file: relPath,
        line: i + 1,
        detail: `hot-loop RegExp compilation or synchronous disk read near loop at line ${recentLoopLine + 1}`,
      });
    }
  }
}

function scanReferenceMarkdown(relPath, rawText, lines, violations, watches) {
  if (rawText.length > 0 && !rawText.endsWith('\n')) {
    violations.push({
      id: 'missing_trailing_newline',
      file: relPath,
      line: lines.length,
      detail: 'Markdown reference page lacks a trailing newline',
    });
  }

  const isStabilityHistory = relPath === 'docs/compiler/stability.md';
  let inTsuzuriFence = false;
  let skipNegativeExample = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inTsuzuriFence && /^[ \t]+```tsuzuri\b/.test(line)) {
      violations.push({
        id: 'indented_tsuzuri_fence',
        file: relPath,
        line: i + 1,
        detail: 'indented ```tsuzuri code fence is rejected by check-docs.mjs; start it at column 1',
      });
    }
    const openMatch = /^```tsuzuri(.*)$/.exec(line);
    if (!inTsuzuriFence && openMatch) {
      inTsuzuriFence = true;
      const info = openMatch[1] ?? '';
      skipNegativeExample = /\b(?:error|fail|nocheck|ignore)\b|\b[EW]\d{4}\b/.test(info);
      continue;
    }
    if (inTsuzuriFence && /^```\s*$/.test(line)) {
      inTsuzuriFence = false;
      skipNegativeExample = false;
      continue;
    }

    if (inTsuzuriFence && !skipNegativeExample) {
      const slop = commentSlop(line);
      if (slop) {
        violations.push({
          id: 'cheerleader_comment',
          file: relPath,
          line: i + 1,
          detail: `${slop} '${line.trim()}'`,
        });
      }
      const code = line.replace(/\/\/.*$/, '');
      for (const { label, re } of NOOP_TZ_ROUNDTRIP_PATTERNS) {
        if (re.test(code)) {
          violations.push({
            id: 'tz_noop_roundtrip',
            file: relPath,
            line: i + 1,
            detail: `no-op conversion round-trip '${label}' in tsuzuri code example`,
          });
        }
      }
      const zeroArg = ZERO_ARG_SPACE_UNIT_RE.exec(code);
      if (zeroArg) {
        violations.push({
          id: 'tz_zero_arg_space_unit',
          file: relPath,
          line: i + 1,
          detail: `F#-style space before '()' on 0-argument definition '${zeroArg[0]}' causes E1006; remove the space`,
        });
      }
    }

    if (!isStabilityHistory) {
      const matches = [...line.matchAll(INTERNAL_TICKET_RE)].map(m => m[0]);
      const nonUax = matches.filter(token => !(token.startsWith('GB') && UAX_CONTEXT_RE.test(line)));
      if (nonUax.length > 0) {
        watches.push({
          id: 'doc_internal_citation',
          file: relPath,
          line: i + 1,
          detail: `reference page cites internal ticket/decision ID (${nonUax.join(', ')})`,
        });
      }
    }
  }
}

export function auditSlop(root = defaultRoot, options = {}) {
  const violations = [];
  const watches = [];
  const diffBase = options.diffBase ?? null;
  const filterSet = diffBase ? collectChangedFiles(root, diffBase) : null;

  checkCustomizationMirrors(root, violations);
  checkGenDocsSyntaxSync(root, filterSet, violations);

  const candidatePaths = [];
  for (const target of SOURCE_SCAN_TARGETS) {
    if (target.file) {
      const full = path.join(root, target.file);
      if (existsSync(full)) candidatePaths.push(full);
    } else {
      walkFiles(path.join(root, target.dir), target.exts, candidatePaths);
    }
  }

  const scannedFiles = [];
  for (const absPath of candidatePaths) {
    const relPath = rel(root, absPath);
    if (filterSet && !filterSet.has(relPath)) continue;
    scannedFiles.push(relPath);

    const rawText = readFileSync(absPath, 'utf8');
    if (rawText.includes('\r\n')) {
      violations.push({
        id: 'crlf_line_endings',
        file: relPath,
        line: rawText.slice(0, rawText.indexOf('\r\n')).split('\n').length,
        detail: 'CRLF (\\r\\n) line endings detected; normalize to LF (\\n)',
      });
    }

    const text = rawText.replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    const isAuditSelf = relPath.includes('/skills/code-slop-audit/');
    const isJs = relPath.endsWith('.mjs');
    const isTestFile = relPath.endsWith('.test.mjs');
    const isReferencePage = relPath === 'README.md' || relPath.startsWith('docs/');

    if (isJs && !isAuditSelf) {
      for (let i = 0; i < lines.length; i++) {
        const slop = commentSlop(lines[i]);
        if (slop) {
          violations.push({
            id: 'cheerleader_comment',
            file: relPath,
            line: i + 1,
            detail: `${slop} '${lines[i].trim()}'`,
          });
        }
      }
      scanJsFile(relPath, lines, violations, watches);
      if (!isTestFile) {
        detectIntraFileClones(relPath, lines, options.cloneWindowLines ?? THRESHOLDS.cloneWindowLines, watches);
      }
    } else if (isReferencePage) {
      scanReferenceMarkdown(relPath, rawText, lines, violations, watches);
    }
  }

  scannedFiles.sort();
  const sortItems = list =>
    list.sort((a, b) => a.id.localeCompare(b.id) || a.file.localeCompare(b.file) || a.line - b.line);
  sortItems(violations);
  sortItems(watches);

  return {
    scope: diffBase ? `diff:${diffBase}` : 'repository',
    scannedFileCount: scannedFiles.length,
    violations,
    watches,
  };
}

export function renderMarkdownReport(report) {
  const lines = [
    '# AI Slop Audit Report (tsuzuri-docs)',
    '',
    `- Scope: \`${report.scope}\``,
    `- Scanned files: ${report.scannedFileCount}`,
    `- Violations: ${report.violations.length}`,
  ];
  for (const v of report.violations) {
    lines.push(`  - [VIOLATION] \`${v.id}\` at \`${v.file}:${v.line}\` — ${v.detail}`);
  }
  lines.push(`- Advisory watches: ${report.watches.length}`);
  for (const w of report.watches) {
    lines.push(`  - [WATCH] \`${w.id}\` at \`${w.file}:${w.line}\` — ${w.detail}`);
  }
  return lines.join('\n') + '\n';
}

export function parseArgs(argv) {
  const options = { root: defaultRoot, diffBase: null, json: false, strict: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') {
      options.json = true;
    } else if (arg === '--strict') {
      options.strict = true;
    } else if (arg === '--diff') {
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        options.diffBase = next;
        i++;
      } else {
        options.diffBase = 'origin/main';
      }
    } else if (arg === '--root') {
      const value = argv[++i];
      if (!value) throw new Error('--root requires a directory path');
      options.root = path.resolve(value);
    } else {
      throw new Error('Usage: audit-slop.mjs [--root DIR] [--diff [BASE]] [--json] [--strict]');
    }
  }
  return options;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const report = auditSlop(opts.root, opts);
    if (opts.json) {
      process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    } else {
      process.stdout.write(renderMarkdownReport(report));
    }
    if (opts.strict && report.violations.length > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}

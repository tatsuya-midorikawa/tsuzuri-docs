import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditSlop, parseArgs, renderMarkdownReport } from './audit-slop.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const scriptPath = fileURLToPath(new URL('./audit-slop.mjs', import.meta.url));

function makeHealthyFixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'tz-docs-slop-audit-'));
  for (const dir of [
    'docs/stdlib/text',
    'docs/compiler',
    'scripts',
    '.agents/instructions',
    '.github/instructions',
    '.claude/skills/sample/scripts',
    '.agents/skills/sample/scripts',
    '.github/skills/sample/scripts',
  ]) {
    mkdirSync(path.join(root, dir), { recursive: true });
  }

  const copilot = '# tsuzuri-docs review rules\n';
  writeFileSync(path.join(root, '.agents/copilot-instructions.md'), copilot);
  writeFileSync(path.join(root, '.github/copilot-instructions.md'), copilot);

  const instr = '---\nname: no-ai-slop\napplyTo: "**"\n---\n# No AI Slop\n';
  writeFileSync(path.join(root, '.agents/instructions/no-ai-slop.instructions.md'), instr);
  writeFileSync(path.join(root, '.github/instructions/no-ai-slop.instructions.md'), instr);

  const skillDoc = '---\nname: sample\ndescription: "Sample skill."\n---\n# Sample\n';
  for (const prefix of ['.claude', '.agents', '.github']) {
    writeFileSync(path.join(root, `${prefix}/skills/sample/SKILL.md`), skillDoc);
    writeFileSync(path.join(root, `${prefix}/skills/sample/scripts/run.mjs`), 'export const ok = true;\n');
  }

  writeFileSync(
    path.join(root, 'README.md'),
    [
      '# Tsuzuri Reference',
      '',
      '```tsuzuri run=120',
      '// 5! is 120, and computation expressions support `let!`',
      'let v: Vec<i64> = Vec.empty()',
      '120',
      '```',
      '',
    ].join('\n'),
  );
  // UAX #29 rule GB11 and stability.md release history must not trigger watches.
  writeFileSync(
    path.join(root, 'docs/stdlib/text/unicode.md'),
    '# Unicode\n\nUAX #29 の絵文字 ZWJ 列 GB11 に従います。\n',
  );
  writeFileSync(
    path.join(root, 'docs/compiler/stability.md'),
    '# Stability\n\n- オペーク化（GE03 / D-76）\n',
  );
  writeFileSync(
    path.join(root, 'scripts/gen-docs.mjs'),
    [
      '// Reads std doc blocks.',
      'export function parseStdPage(text) {',
      '  return /^(?:@[a-z_]+(?:\\([^)\\n]*\\))?\\s+)*(?:export )?(?:const |pure |io )?def\\b/.test(text);',
      '}',
      'try {',
      '  parseStdPage("");',
      '} catch {',
      '  // Ignored during dry check.',
      '}',
      '',
    ].join('\n'),
  );
  return root;
}

test('healthy tsuzuri-docs fixture passes with zero violations and zero watches', () => {
  const root = makeHealthyFixture();
  try {
    const report = auditSlop(root);
    assert.deepEqual(report.violations, []);
    assert.deepEqual(report.watches, []);
    assert.match(renderMarkdownReport(report), /Violations: 0/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('every deterministic AI Slop violation class and structural watch is detected', () => {
  const root = makeHealthyFixture();
  try {
    writeFileSync(path.join(root, '.github/instructions/no-ai-slop.instructions.md'), '# Drifted\n');

    writeFileSync(
      path.join(root, 'docs/stdlib/text/bad.md'),
      [
        '# Bad Page (GA83 / D-59)',
        '',
        '  ```tsuzuri',
        '  let x = 1',
        '  ```',
        '',
        '```tsuzuri',
        '// Voila!',
        'let v: Vec<i64> = Vec.empty ()',
        'Vec.to_array (Vec.of_array [1, 2])',
        '```',
      ].join('\r\n'),
    );

    const repeated = Array.from({ length: 10 }, (_, idx) => `  const item${idx} = list[${idx}];`).join('\n');
    writeFileSync(
      path.join(root, 'scripts/gen-docs.mjs'),
      [
        '// Fixed the bug!',
        '/** Orphaned doc comment. */',
        '/** Actual doc comment. */',
        'function parseStdPage(line) { return /^(?:pure\\s+)?def\\s+/.test(line); }',
        'export function scan(list) {',
        '  try { parseStdPage(""); } catch {}',
        '  for (const x of list) {',
        '    const re = new RegExp(x);',
        '    void re;',
        '  }',
        repeated,
        repeated,
        '}',
        '',
      ].join('\n'),
    );

    const report = auditSlop(root, { cloneWindowLines: 8 });
    const violationIds = new Set(report.violations.map(v => v.id));
    const watchIds = new Set(report.watches.map(w => w.id));

    for (const expected of [
      'cheerleader_comment',
      'crlf_line_endings',
      'customization_mirror_drift',
      'discarded_binding',
      'empty_catch',
      'indented_tsuzuri_fence',
      'missing_trailing_newline',
      'stacked_doc_comment',
      'std_doc_syntax_drift',
      'tz_noop_roundtrip',
      'tz_zero_arg_space_unit',
    ]) {
      assert.ok(violationIds.has(expected), `expected violation '${expected}', got: ${[...violationIds].join(', ')}`);
    }

    for (const expectedWatch of ['doc_internal_citation', 'intra_file_exact_clone', 'loop_regexp_or_readfile']) {
      assert.ok(watchIds.has(expectedWatch), `expected watch '${expectedWatch}', got: ${[...watchIds].join(', ')}`);
    }

    const cli = spawnSync(process.execPath, [scriptPath, '--root', root, '--strict'], { encoding: 'utf8' });
    assert.equal(cli.status, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('--diff limits file scanning to changed paths and parseArgs validates flags', () => {
  assert.deepEqual(parseArgs(['--json', '--strict', '--diff']), {
    root: repository,
    diffBase: 'origin/main',
    json: true,
    strict: true,
  });

  const root = makeHealthyFixture();
  try {
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: root });
    writeFileSync(path.join(root, 'docs/stdlib/text/legacy.md'), '# Legacy\n\n```tsuzuri\nlet v = Vec.empty ()\n```\n');
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync('git', ['commit', '-q', '-m', 'base'], { cwd: root });

    writeFileSync(path.join(root, 'docs/stdlib/text/clean.md'), '# Clean\n\n```tsuzuri\nlet v: Vec<i64> = Vec.empty()\n```\n');
    const diffReport = auditSlop(root, { diffBase: 'HEAD' });
    assert.deepEqual(diffReport.violations, []);
    assert.equal(diffReport.scannedFileCount, 1);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('live tsuzuri-docs repository passes deterministic AI Slop checks with zero violations', () => {
  const report = auditSlop(repository);
  assert.deepEqual(report.violations, []);
  assert.ok(report.scannedFileCount > 100);
});

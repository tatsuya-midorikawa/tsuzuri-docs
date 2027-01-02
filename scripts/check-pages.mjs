// Validates the GitHub Pages site (`_pages/`):
// 1. Required static files, LF line endings, trailing newlines, English default (`<html lang="en"`), and zero external CDNs/fonts
// 2. Freshness of generated bundles (`_pages/spec-data.js`, `_pages/ref-index.js`, `_pages/ref-chunks/*.js`) against `docs/**/*.md`
// 3. 5-language structural parity (`en`, `ja`, `zh`, `ko`, `es`), valid placeholders, and valid code/diagram references
// 4. Internal `#chapter`, `#chapter/section`, and `#ref/...` link and heading-anchor integrity across all Guide and 152 Reference pages
// 5. `tsuzuri check`, `tsuzuri run` (`-O0` and `-O3`), and `tsuzuri test` on every Tsuzuri snippet in `_pages/guide-shared.js`
//    whenever the Tsuzuri compiler binary is available (or `--require-compiler` is passed)
//
// usage: node scripts/check-pages.mjs [--require-compiler] [--jobs N] [--bin PATH] [--tsuzuri-repo PATH]

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import vm from 'node:vm';

import { buildExpectedPagesFiles } from './build-pages.mjs';
import { defaultCompiler, defaultTsuzuriRepo } from './gen-docs.mjs';

const execFileAsync = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const REQUIRED_STATIC_FILES = [
    '_pages/index.html',
    '_pages/favicon.svg',
    '_pages/styles.css',
    '_pages/spec-data.js',
    '_pages/ref-index.js',
    '_pages/guide-shared.js',
    '_pages/guide-en-ja.js',
    '_pages/guide-zh-ko-es.js',
    '_pages/app.js',
];

const SUPPORTED_LANGS = ['en', 'ja', 'zh', 'ko', 'es'];
const ALLOWED_PLACEHOLDERS = new Set([
    'compilerVersion',
    'tag',
    'extensionVersion',
    'stdlibModules',
    'refCount',
    'hostsCount',
    'count',
]);

const EXTERNAL_SCRIPT_OR_LINK_RE = /<(?:script|link)\b[^>]*(?:src|href)="https?:\/\//i;
const CSS_EXTERNAL_IMPORT_RE = /@import\s+(?:url\()?\s*['"]?https?:\/\//i;
const PLACEHOLDER_FIND_RE = /\{\{([^}]+)\}\}/g;
const HTML_ID_RE = /\bid="([^"]+)"/g;
const INTERNAL_HASH_HREF_RE = /href="#([^"]+)"/g;

function readUtf8(absPath) {
    return readFileSync(absPath, 'utf8');
}

function collectPlaceholders(value, found = []) {
    if (typeof value === 'string') {
        for (const match of value.matchAll(PLACEHOLDER_FIND_RE)) {
            found.push(match[1]);
        }
        return found;
    }
    if (Array.isArray(value)) {
        for (const item of value) collectPlaceholders(item, found);
        return found;
    }
    if (value && typeof value === 'object') {
        for (const val of Object.values(value)) collectPlaceholders(val, found);
    }
    return found;
}

function collectInternalLinksFromObject(value, out = []) {
    if (typeof value === 'string') {
        if (value.startsWith('#')) out.push(value.slice(1));
        for (const match of value.matchAll(INTERNAL_HASH_HREF_RE)) {
            out.push(match[1]);
        }
        return out;
    }
    if (Array.isArray(value)) {
        for (const item of value) collectInternalLinksFromObject(item, out);
        return out;
    }
    if (value && typeof value === 'object') {
        for (const val of Object.values(value)) collectInternalLinksFromObject(val, out);
    }
    return out;
}

let requireCompiler = false;
let tsuzuriRepo = defaultTsuzuriRepo();
let bin;
let jobs = Math.min(8, Math.max(1, availableParallelism()));

for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i];
    if (arg === '--require-compiler') requireCompiler = true;
    else if (arg === '--jobs' && i + 1 < process.argv.length) jobs = Math.max(1, Number(process.argv[++i]));
    else if (arg === '--bin' && i + 1 < process.argv.length) bin = resolve(process.argv[++i]);
    else if (arg === '--tsuzuri-repo' && i + 1 < process.argv.length) tsuzuriRepo = resolve(process.argv[++i]);
    else throw new Error(`Unknown argument: ${arg}`);
}

const compiler = bin ?? defaultCompiler(tsuzuriRepo);
const hasCompiler = existsSync(compiler);
if (requireCompiler) {
    assert.ok(hasCompiler, `Tsuzuri compiler binary not found: ${compiler}`);
}

// 1. Required files, LF endings, English default, and zero external dependencies
const staticContents = new Map();
for (const relFile of REQUIRED_STATIC_FILES) {
    const abs = join(root, relFile);
    assert.ok(existsSync(abs), `Missing required Pages file: ${relFile}`);
    const content = readUtf8(abs);
    assert.ok(!content.includes('\r'), `${relFile}: CRLF line endings are not allowed`);
    assert.ok(content.endsWith('\n'), `${relFile}: missing trailing newline`);
    staticContents.set(relFile, content);
}

const indexHtml = staticContents.get('_pages/index.html');
const stylesCss = staticContents.get('_pages/styles.css');
assert.match(indexHtml, /<html\s+lang="en"/, '_pages/index.html must default to lang="en"');
assert.ok(!EXTERNAL_SCRIPT_OR_LINK_RE.test(indexHtml), '_pages/index.html must not load external scripts or stylesheets');
assert.ok(!CSS_EXTERNAL_IMPORT_RE.test(stylesCss), '_pages/styles.css must not import external stylesheets or fonts');

// 2. Generated bundle freshness against docs/**/*.md
const expected = buildExpectedPagesFiles({ baseRoot: root, compiler: hasCompiler ? compiler : undefined, tsuzuriRepo });
for (const [relFile, expectedText] of expected.files) {
    const abs = join(root, relFile);
    assert.ok(existsSync(abs), `Missing generated bundle ${relFile}; run 'node scripts/build-pages.mjs'`);
    const actualText = readUtf8(abs);
    assert.equal(actualText, expectedText, `Stale generated bundle ${relFile}; run 'node scripts/build-pages.mjs'`);
}
const chunksDir = join(root, '_pages/ref-chunks');
assert.ok(existsSync(chunksDir), 'Missing _pages/ref-chunks directory');
for (const entry of readdirSync(chunksDir)) {
    const relChunk = `_pages/ref-chunks/${entry}`;
    assert.ok(expected.files.has(relChunk), `Unexpected extra chunk ${relChunk}; run 'node scripts/build-pages.mjs'`);
}

// 3. Evaluate _pages data scripts in an isolated VM sandbox and verify 5-language parity
const sandbox = { globalThis: {} };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

for (const scriptRel of [
    '_pages/spec-data.js',
    '_pages/ref-index.js',
    '_pages/guide-shared.js',
    '_pages/guide-en-ja.js',
    '_pages/guide-zh-ko-es.js',
]) {
    vm.runInContext(staticContents.get(scriptRel), sandbox, { filename: scriptRel });
}
for (const [relFile, content] of expected.files) {
    if (relFile.startsWith('_pages/ref-chunks/')) {
        vm.runInContext(content, sandbox, { filename: relFile });
    }
}

const shared = sandbox.TSUZURI_GUIDE_SHARED;
const guideLangs = sandbox.TSUZURI_GUIDE_LANGS;
const refIndex = sandbox.TSUZURI_REF_INDEX;
const refPages = sandbox.TSUZURI_REF_PAGES;

assert.ok(shared && guideLangs && refIndex && refPages, 'Pages global data objects failed to initialize');
const chapterIds = shared.parts.flatMap((part) => part.chapters);
assert.ok(chapterIds.length >= 12, 'Expected visual guide chapters to be registered');

const enBase = guideLangs.en;
assert.ok(enBase, 'Missing default English dictionary in TSUZURI_GUIDE_LANGS');

for (const lang of SUPPORTED_LANGS) {
    const entry = guideLangs[lang];
    assert.ok(entry, `Missing language '${lang}' in TSUZURI_GUIDE_LANGS`);
    for (const uiKey of Object.keys(enBase.ui)) {
        assert.equal(typeof entry.ui[uiKey], 'string', `${lang}.ui.${uiKey} must be a string`);
    }
    for (const refKey of Object.keys(enBase.refLabels)) {
        if (refKey === 'groups') continue;
        assert.ok(entry.refLabels[refKey], `${lang}.refLabels.${refKey} must be non-empty`);
    }
    for (const grpKey of Object.keys(enBase.refLabels.groups)) {
        assert.ok(entry.refLabels.groups[grpKey], `${lang}.refLabels.groups.${grpKey} must be non-empty`);
    }
    for (const part of shared.parts) {
        assert.ok(entry.parts[part.id]?.title, `${lang}.parts.${part.id}.title missing`);
    }
    for (const cid of chapterIds) {
        const meta = shared.chaptersMeta[cid];
        assert.ok(meta, `Missing chaptersMeta for '${cid}'`);
        assert.ok(meta.tileSvg && meta.tileSvg.startsWith('<svg'), `Missing SVG tile for '${cid}'`);
        for (const refSlug of meta.refSlugs || []) {
            assert.ok(refPages[refSlug], `Chapter '${cid}' references unknown refSlug '${refSlug}'`);
        }

        const baseCh = enBase.chapters[cid];
        const locCh = entry.chapters[cid];
        assert.ok(locCh, `${lang}.chapters.${cid} missing`);
        assert.ok(locCh.title && locCh.summary && locCh.lead, `${lang}.chapters.${cid} missing title/summary/lead`);
        assert.deepEqual(
            locCh.sections.map((s) => s.id),
            baseCh.sections.map((s) => s.id),
            `${lang}.chapters.${cid} section IDs differ from English`,
        );

        for (const sec of locCh.sections) {
            for (const block of sec.blocks) {
                if (block.type === 'code') {
                    assert.ok(shared.codeBlocks[block.id], `${lang}.${cid}.${sec.id} references missing code block '${block.id}'`);
                } else if (block.type === 'diagram') {
                    assert.ok(shared.diagrams[block.id], `${lang}.${cid}.${sec.id} references missing diagram '${block.id}'`);
                } else if (block.type === 'split') {
                    assert.ok(shared.codeBlocks[block.left?.codeId], `Missing left split codeId in ${lang}.${cid}`);
                    assert.ok(shared.codeBlocks[block.right?.codeId], `Missing right split codeId in ${lang}.${cid}`);
                }
            }
        }
    }

    for (const placeholder of collectPlaceholders(entry)) {
        assert.ok(ALLOWED_PLACEHOLDERS.has(placeholder), `Unknown placeholder '{{${placeholder}}}' in language '${lang}'`);
    }
}

// 4. Verify all internal #hash links across Guide tracks/chapters and all 152 rendered Reference pages
const guideSectionsByChapter = new Map(
    chapterIds.map((cid) => [cid, new Set(enBase.chapters[cid].sections.map((s) => s.id))]),
);
const refIdsBySlug = new Map();
for (const [slug, payload] of Object.entries(refPages)) {
    const ids = new Set();
    for (const match of payload.html.matchAll(HTML_ID_RE)) {
        ids.add(match[1]);
    }
    refIdsBySlug.set(slug, ids);
}

let verifiedLinks = 0;
function assertValidInternalHash(rawHash, originLabel) {
    const clean = decodeURIComponent(rawHash.replaceAll('&amp;', '&'));
    if (clean === 'home' || clean === 'main') {
        verifiedLinks += 1;
        return;
    }
    if (clean.startsWith('ref/')) {
        const rest = clean.slice(4);
        if (refIdsBySlug.has(rest)) {
            verifiedLinks += 1;
            return;
        }
        const slash = rest.lastIndexOf('/');
        assert.ok(slash > 0, `${originLabel}: invalid reference link '#${clean}'`);
        const slug = rest.slice(0, slash);
        const anchor = rest.slice(slash + 1);
        assert.ok(refIdsBySlug.has(slug), `${originLabel}: unknown reference slug '${slug}' in '#${clean}'`);
        assert.ok(refIdsBySlug.get(slug).has(anchor), `${originLabel}: missing anchor '${anchor}' on reference page '${slug}'`);
        verifiedLinks += 1;
        return;
    }
    const slash = clean.indexOf('/');
    const cid = slash >= 0 ? clean.slice(0, slash) : clean;
    const secId = slash >= 0 ? clean.slice(slash + 1) : '';
    assert.ok(guideSectionsByChapter.has(cid), `${originLabel}: unknown guide chapter '${cid}' in '#${clean}'`);
    if (secId) {
        assert.ok(guideSectionsByChapter.get(cid).has(secId), `${originLabel}: missing section '${secId}' in guide chapter '${cid}'`);
    }
    verifiedLinks += 1;
}

for (const lang of SUPPORTED_LANGS) {
    for (const hash of collectInternalLinksFromObject(guideLangs[lang])) {
        assertValidInternalHash(hash, `guide:${lang}`);
    }
}
for (const [slug, payload] of Object.entries(refPages)) {
    for (const match of payload.html.matchAll(INTERNAL_HASH_HREF_RE)) {
        assertValidInternalHash(match[1], `ref:${slug}`);
    }
}

// 5. Compile, run (-O0 / -O3), and test every Tsuzuri code block in _pages/guide-shared.js when compiler is available
let checkedProjects = 0;
let executedRuns = 0;
let executedTests = 0;

if (hasCompiler) {
    const temporary = mkdtempSync(join(tmpdir(), 'tsuzuri-pages-check-'));
    try {
        const projectMap = new Map();
        for (const [id, block] of Object.entries(shared.codeBlocks)) {
            if (block.lang !== 'tsuzuri') continue;
            const key = block.project || id;
            const project = projectMap.get(key) ?? { key, files: new Map(), expectedRun: undefined, hasTest: false };
            const fileName = block.file || 'Main.tz';
            assert.ok(!project.files.has(fileName), `Duplicate file '${fileName}' in guide project '${key}'`);
            project.files.set(fileName, `${block.code}\n`);
            if (block.run !== undefined) project.expectedRun = block.run;
            if (block.test) project.hasTest = true;
            projectMap.set(key, project);
        }

        const tasks = [...projectMap.values()];
        let cursor = 0;
        const workerCount = Math.min(jobs, Math.max(1, tasks.length));
        await Promise.all(Array.from({ length: workerCount }, async (_, workerId) => {
            const cacheDir = join(temporary, `cache-${workerId}`);
            mkdirSync(cacheDir, { recursive: true });
            while (cursor < tasks.length) {
                const task = tasks[cursor++];
                const dir = mkdtempSync(join(temporary, `${task.key}-`));
                for (const [fileName, source] of task.files) {
                    writeFileSync(join(dir, fileName), source, 'utf8');
                }
                const entryFile = task.files.has('Main.tz') ? 'Main.tz' : task.files.keys().next().value;
                const invoke = async (args) => {
                    try {
                        const { stdout } = await execFileAsync(compiler, args, {
                            encoding: 'utf8',
                            maxBuffer: 4 * 1024 * 1024,
                            env: { ...process.env, TSUZURI_KG: '0', TSUZURI_CACHE_DIR: cacheDir },
                        });
                        return stdout;
                    } catch (error) {
                        throw new Error(`_pages guide snippet '${task.key}': ${error.stderr ?? error.message}`, { cause: error });
                    }
                };
                await invoke(['check', join(dir, entryFile)]);
                checkedProjects += 1;
                if (task.expectedRun !== undefined) {
                    for (const opt of ['-O0', '-O3']) {
                        const out = await invoke(['run', dir, opt]);
                        assert.equal(out.trim(), task.expectedRun, `_pages guide snippet '${task.key}' (${opt})`);
                        executedRuns += 1;
                    }
                }
                if (task.hasTest) {
                    await invoke(['test', dir]);
                    executedTests += 1;
                }
            }
        }));
    } finally {
        rmSync(temporary, { recursive: true, force: true });
    }
}

const compilerSummary = hasCompiler
    ? `${checkedProjects} guide examples checked, ${executedRuns} runs (-O0/-O3), ${executedTests} test suites`
    : 'compiler binary not present (static & bundle checks only)';

console.log(
    `Pages verified: ${SUPPORTED_LANGS.length} languages (default en), ${chapterIds.length} guide chapters, ${Object.keys(refPages).length} reference pages, ${verifiedLinks} internal links, ${compilerSummary}.`,
);

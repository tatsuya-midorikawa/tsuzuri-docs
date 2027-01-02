// Generates deterministic static reference bundles and specification metadata for GitHub Pages (`_pages/`).
// Converts `docs/index.md` and all `docs/**/*.md` pages into `_pages/spec-data.js`, `_pages/ref-index.js`,
// and on-demand `_pages/ref-chunks/*.js` bundles with zero external runtime dependencies.
//
// usage: node scripts/build-pages.mjs [--check] [--bin PATH] [--tsuzuri-repo PATH]

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defaultCompiler, defaultTsuzuriRepo } from './gen-docs.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const PART_HUES = {
    0: 218,
    1: 218,
    2: 196,
    3: 175,
    4: 245,
    5: 268,
    6: 155,
    7: 34,
    8: 205,
    9: 336,
};

const STDLIB_GROUP_KEYS = [
    { prefix: 'stdlib/conventions', key: 'stdlib-conventions', chunk: 'part-8-core' },
    { prefix: 'stdlib/core/', key: 'stdlib-core', chunk: 'part-8-core' },
    { prefix: 'stdlib/collections/', key: 'stdlib-collections', chunk: 'part-8-collections' },
    { prefix: 'stdlib/text/', key: 'stdlib-text', chunk: 'part-8-text' },
    { prefix: 'stdlib/numeric/', key: 'stdlib-numeric', chunk: 'part-8-numeric' },
    { prefix: 'stdlib/memory/', key: 'stdlib-memory', chunk: 'part-8-memory' },
    { prefix: 'stdlib/sync/', key: 'stdlib-sync', chunk: 'part-8-sync' },
    { prefix: 'stdlib/sys/', key: 'stdlib-sys', chunk: 'part-8-sys' },
    { prefix: 'stdlib/encoding/', key: 'stdlib-encoding', chunk: 'part-8-encoding' },
    { prefix: 'stdlib/testing/', key: 'stdlib-testing', chunk: 'part-8-testing' },
];

const COMPILER_GROUP_BY_HEADER = [
    { match: 'CLI', key: 'compiler-cli' },
    { match: '診断', key: 'compiler-diag' },
    { match: 'ホスト相互運用', key: 'compiler-interop' },
    { match: '知識グラフ', key: 'compiler-kg' },
];

const TZ_KEYWORDS = new Set([
    'record', 'union', 'pure', 'io', 'const', 'def', 'rec', 'and', 'let', 'let!', 'mut',
    'match', 'with', 'when', 'if', 'then', 'elif', 'else', 'for', 'in', 'do', 'while',
    'to', 'downto', 'return', 'return!', 'use', 'use!', 'do!', 'and!', 'match!', 'yield', 'yield!',
    'ref', 'own', 'deref', 'as', 'of', 'new', 'try', 'finally', 'raise', 'tzroutine', 'select',
    'default', 'class', 'instance', 'deriving', 'dyn', 'using', 'namespace', 'export', 'extern',
    'view', 'test', 'assert', 'where', 'private', 'type', 'fn', 'true', 'false', 'break', 'continue',
]);

const TZ_TYPES = new Set([
    'i8', 'i16', 'i32', 'i64', 'i128', 'i8u', 'i16u', 'i32u', 'i64u', 'i128u', 'ubyte', 'isize', 'usize',
    'f16', 'f32', 'f64', 'f128', 'd32', 'd64', 'd128', 'r64', 'r128',
    'fix64', 'fix128', 'bigint', 'bool', 'char', 'utf8char', 'string', 'utf8string', 'unit',
    'Array', 'FixedArray', 'List', 'Seq', 'Iter', 'Iterator', 'Result', 'Maybe', 'IO',
    'Channel', 'SendOnly', 'ReceiveOnly', 'DataChannel', 'Vec', 'SmallVec', 'SmallBytes',
    'Map', 'Set', 'HashMap', 'HashSet', 'PriorityQueue', 'Matrix', 'MatrixView', 'Tensor',
    'Rc', 'Arc', 'Weak', 'Arena', 'BumpArena', 'Mutex', 'RwMutex', 'Atomic', 'Context', 'Lazy',
]);

const TZ_TOKEN_RE = /(\/\/[^\n]*|u8\$"(?:[^"\\]|\\.)*"|\$"(?:[^"\\]|\\.)*"|u8"(?:[^"\\]|\\.)*"|b"(?:[^"\\]|\\.)*"|"(?:[^"\\]|\\.)*"|b?'(?:[^'\\]|\\.)*'|@[a-z_][a-z0-9_]*|'(?:[a-z_][a-z0-9_]*)\b|0x[0-9a-fA-F_]+(?:i(?:8|16|32|64|128)u?|ubyte)?|0b[01_]+(?:i(?:8|16|32|64|128)u?|ubyte)?|\b\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?(?:i(?:8|16|32|64|128)u?|ubyte|f(?:16|32|64|128)|d(?:32|64|128)|r(?:64|128)|fix(?:64|128)|n)?\b|\b(?:let|use|do|and|match|return|yield)!|\b[A-Za-z_][A-Za-z0-9_]*\b|\|>|>>|<<|::|->|<-|\.\.=|\.\.<|<\.\.<|<\.\.|\?[A-Za-z_]*|\^\d+)/g;

const SH_COMMENT_RE = /(^|\s)(#[^\n]*)/gm;
const TOML_KEY_RE = /^(\s*)([A-Za-z0-9_.-]+)(\s*=)/gm;
const TOML_SECTION_RE = /^(\s*\[+[^\]]+\]+)/gm;
const JSON_KEY_RE = /("(?:[^"\\]|\\.)*")(\s*:)/g;
const QUOTED_STR_RE = /("(?:[^"\\]|\\.)*")/g;

const GENERATED_COMMENT_RE = /^<!--\s*\/?generated:[^\n]*-->$/;
const HEADING_LINE_RE = /^(#{1,6})\s+(.+?)\s*$/;
const FENCE_OPEN_RE = /^([ \t]{0,6})```([^\n]*)$/;
const HR_LINE_RE = /^(?:---|\*\*\*|___)\s*$/;
const TABLE_SEP_CELL_RE = /^:?-{2,}:?$/;
const UL_ITEM_RE = /^([ \t]*)[-*+]\s+([\s\S]*)$/;
const OL_ITEM_RE = /^([ \t]*)\d+\.\s+([\s\S]*)$/;
const BLOCKQUOTE_RE = /^>\s?(.*)$/;
const ALERT_TAG_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i;
const DISPLAY_MATH_START_RE = /^\$\$\s*(.*)$/;
const PART_HEADING_RE = /^##\s+第(\d+)部:\s+(.+?)\s*$/;
const SUBGROUP_HEADING_RE = /^###\s+(.+?)\s*$/;
const INDEX_ITEM_RE = /^-\s+\[([^\]]+)\]\(\.\/([^)#]+\.md)\)(?:\s+[—-]\s+(.+))?$/;
const VERSION_IN_INDEX_RE = /\*\*Tsuzuri\s+(\d+\.\d+\.\d+(?:\+stable\.[1-9]\d*)?)\*\*/;
const EXT_VER_RE = /"extensionVersion":\s*"([^"]+)"/;
const STD_MOD_RE = /"stdlibModules":\s*(\d+)/;

const CODE_SPAN_RE = /(`+)([\s\S]*?)\1/g;
const INLINE_MATH_RE = /(?<!\\)\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d)/g;
const AUTOLINK_RE = /<(https?:\/\/[^>\s]+)>/g;
const MD_LINK_RE = /\[([^\]]+)\]\(([^\s)]+)\)/g;
const BOLD_RE = /\*\*([^*]+?)\*\*/g;
const STRIKE_RE = /~~([^~]+?)~~/g;
const ITALIC_RE = /(^|[^*\\])\*([^*\n]+?)\*(?!\*)/g;
const BR_TAG_RE = /&lt;br\s*\/?&gt;/gi;

const SYMBOL_BACKTICK_RE = /`([A-Za-z_][A-Za-z0-9_.]*|--[a-z0-9-]+|TSUZURI_[A-Z0-9_]+|[EW]\d{4}|@[a-z_]+)`/g;
const MERMAID_SUBGRAPH_RE = /^subgraph\s+(?:([A-Za-z0-9_.-]+)\s*(?:\["([^"]+)"\])?|"([^"]+)"|(.+))$/;
const MERMAID_CLASS_HDR_RE = /^class\s+([A-Za-z0-9_]+)(?:\["([^"]+)"\])?\s*\{?\s*$/;
const MERMAID_STATE_AS_RE = /^state\s+"([^"]+)"\s+as\s+([A-Za-z0-9_]+)$/;
const MERMAID_PARTICIPANT_RE = /^participant\s+([A-Za-z0-9_]+)(?:\s+as\s+(.+))?$/;
const MERMAID_SEQ_MSG_RE = /^([A-Za-z0-9_]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_]+)\s*:\s*(.+)$/;
const MERMAID_REL_RE = /^([A-Za-z0-9_]+)\s*(\.\.\|>|--\|>|\.\.>|-->|--)\s*([A-Za-z0-9_]+)(?:\s*:\s*(.+))?$/;
const MERMAID_NODE_ONLY_RE = /^([A-Za-z0-9_]+)\s*(\["[\s\S]*?"\]|\{"[\s\S]*?"\}|\("[\s\S]*?"\)|\[[^\]]+\]|\{[^}]+\}|\([^)]+\))$/;
const MERMAID_ARROW_SPLIT_RE = /\s*(-->\s*\|[^|]*\|\s*|-\.->\s*\|[^|]*\|\s*|--\s+[^-][^\n]*?\s+-->\s*|-->\s*|-\.->\s*)/;

const LATEX_SYMBOLS = [
    ['\\varepsilon', 'ε'],
    ['\\alpha', 'α'],
    ['\\theta', 'θ'],
    ['\\kappa', 'κ'],
    ['\\Sigma', 'Σ'],
    ['\\mu', 'μ'],
    ['\\pi', 'π'],
    ['\\infty', '∞'],
    ['\\cdot', '·'],
    ['\\times', '×'],
    ['\\otimes', '⊗'],
    ['\\pm', '±'],
    ['\\le', '≤'],
    ['\\ge', '≥'],
    ['\\sim', '∼'],
    ['\\in', '∈'],
    ['\\cap', '∩'],
    ['\\cup', '∪'],
    ['\\setminus', '∖'],
    ['\\subsetneq', '⊊'],
    ['\\dots', '…'],
    ['\\top', '⊤'],
    ['\\triangle', '△'],
    ['\\lVert', '‖'],
    ['\\rVert', '‖'],
    ['\\lvert', '|'],
    ['\\rvert', '|'],
    ['\\lceil', '⌈'],
    ['\\rceil', '⌉'],
    ['\\lfloor', '⌊'],
    ['\\rfloor', '⌋'],
    ['\\sum', '∑'],
    ['\\prod', '∏'],
    ['\\bmod', ' mod '],
    ['\\ln', 'ln'],
    ['\\log', 'log'],
    ['\\exp', 'exp'],
    ['\\sin', 'sin'],
    ['\\cos', 'cos'],
    ['\\sinh', 'sinh'],
    ['\\cosh', 'cosh'],
    ['\\min', 'min'],
    ['\\max', 'max'],
    ['\\det', 'det'],
    ['\\gcd', 'gcd'],
    ['\\left', ''],
    ['\\right', ''],
    ['{,}', ','],
    ['\\ ', ' '],
];

const LATEX_TEXT_CMD_RE = /\\(?:text|operatorname|mathsf|mathbb|mathcal)\{([^{}]*)\}/g;
const LATEX_OVERLINE_RE = /\\overline\{([^{}]*)\}/g;
const LATEX_FRAC_RE = /\\frac\{([^{}]*)\}\{([^{}]*)\}/g;
const LATEX_SQRT_N_RE = /\\sqrt\[([^\]]*)\]\{([^{}]*)\}/g;
const LATEX_SQRT_RE = /\\sqrt\{([^{}]*)\}/g;
const LATEX_SUP_BRACE_RE = /\^\{([^{}]*)\}/g;
const LATEX_SUB_BRACE_RE = /_\{([^{}]*)\}/g;
const LATEX_SUP_CHAR_RE = /\^([A-Za-z0-9⊤+-])/g;
const LATEX_SUB_CHAR_RE = /_([A-Za-z0-9])/g;

function readUtf8(filePath) {
    return readFileSync(filePath, 'utf8');
}

export function escapeHtml(text) {
    return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}

export function headingSlug(rawHeading, duplicates) {
    const clean = rawHeading
        .replace(/`([^`]*)`/g, '$1')
        .toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
        .replaceAll(' ', '-');
    const count = duplicates.get(clean) ?? 0;
    duplicates.set(clean, count + 1);
    return count ? `${clean}-${count}` : clean;
}

export function highlightTsuzuri(source) {
    let html = '';
    let cursor = 0;
    for (const match of source.matchAll(TZ_TOKEN_RE)) {
        const index = match.index;
        if (index > cursor) html += escapeHtml(source.slice(cursor, index));
        const token = match[0];
        let cls = '';
        if (token.startsWith('//')) cls = 'tok-cm';
        else if (
            token.startsWith('"') ||
            token.startsWith('$"') ||
            token.startsWith('u8"') ||
            token.startsWith('u8$"') ||
            token.startsWith('b"') ||
            token.startsWith("b'") ||
            (token.startsWith("'") && token.endsWith("'") && token.length >= 3)
        ) {
            cls = 'tok-str';
        } else if (token.startsWith('@')) {
            cls = 'tok-attr';
        } else if (token.startsWith("'")) {
            cls = 'tok-ty';
        } else if (/^\d/.test(token)) {
            cls = 'tok-num';
        } else if (TZ_KEYWORDS.has(token)) {
            cls = 'tok-kw';
        } else if (TZ_TYPES.has(token)) {
            cls = 'tok-ty';
        } else if (/^[A-Z]/.test(token)) {
            cls = 'tok-mod';
        } else if (/^(?:\|>|>>|<<|::|->|<-|\.\.=|\.\.<|<\.\.<|<\.\.|\?[A-Za-z_]*|\^\d+)$/.test(token)) {
            cls = 'tok-op';
        }
        html += cls ? `<span class="${cls}">${escapeHtml(token)}</span>` : escapeHtml(token);
        cursor = index + token.length;
    }
    if (cursor < source.length) html += escapeHtml(source.slice(cursor));
    return html;
}

function highlightOtherLang(source, lang) {
    const escaped = escapeHtml(source);
    if (lang === 'sh' || lang === 'bash') {
        return escaped.replace(SH_COMMENT_RE, '$1<span class="tok-cm">$2</span>');
    }
    if (lang === 'toml') {
        return escaped
            .replace(SH_COMMENT_RE, '$1<span class="tok-cm">$2</span>')
            .replace(TOML_SECTION_RE, '<span class="tok-mod">$1</span>')
            .replace(TOML_KEY_RE, '$1<span class="tok-kw">$2</span>$3');
    }
    if (lang === 'json') {
        return escaped
            .replace(QUOTED_STR_RE, '<span class="tok-str">$1</span>')
            .replace(JSON_KEY_RE, '<span class="tok-kw">$1</span>$2');
    }
    return escaped;
}

export function renderLatexMath(tex) {
    let work = tex.trim();
    for (let pass = 0; pass < 3; pass += 1) {
        work = work
            .replace(LATEX_TEXT_CMD_RE, '$1')
            .replace(LATEX_OVERLINE_RE, '$1\u0304')
            .replace(LATEX_FRAC_RE, '($1) / ($2)')
            .replace(LATEX_SQRT_N_RE, '√[$1]($2)')
            .replace(LATEX_SQRT_RE, '√($1)');
    }
    for (const [cmd, rep] of LATEX_SYMBOLS) {
        work = work.replaceAll(cmd, rep);
    }
    let safe = escapeHtml(work);
    safe = safe
        .replace(LATEX_SUP_BRACE_RE, '<sup>$1</sup>')
        .replace(LATEX_SUB_BRACE_RE, '<sub>$1</sub>')
        .replace(LATEX_SUP_CHAR_RE, '<sup>$1</sup>')
        .replace(LATEX_SUB_CHAR_RE, '<sub>$1</sub>')
        .replaceAll('{', '')
        .replaceAll('}', '');
    return safe;
}

function cleanMermaidLabel(raw) {
    const unescaped = raw
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&amp;/g, '&')
        .replace(/\\n/g, '\n')
        .replace(/<br\s*\/?>/gi, '\n');
    return unescaped
        .split('\n')
        .map((part) => escapeHtml(part.trim()))
        .filter(Boolean)
        .join('<br>');
}

function parseMermaidNodeToken(token, nodes) {
    const trimmed = token.trim();
    if (!trimmed) return null;
    const match = MERMAID_NODE_ONLY_RE.exec(trimmed);
    if (!match) {
        const id = trimmed.replace(/[^A-Za-z0-9_.-]/g, '');
        if (!id) return null;
        if (!nodes.has(id)) nodes.set(id, { id, label: escapeHtml(trimmed), shape: 'box' });
        return id;
    }
    const id = match[1];
    const spec = match[2];
    let shape = 'box';
    let inner = spec.slice(1, -1);
    if (spec.startsWith('{')) shape = 'decision';
    else if (spec.startsWith('(')) shape = 'round';
    if (inner.startsWith('"') && inner.endsWith('"')) inner = inner.slice(1, -1);
    nodes.set(id, { id, label: cleanMermaidLabel(inner), shape });
    return id;
}

function renderMermaidDiagram(source) {
    const lines = source
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('%%'));
    if (lines.length === 0) return '';
    const header = lines[0];

    if (header.startsWith('sequenceDiagram')) {
        const actors = new Map();
        const steps = [];
        for (const line of lines.slice(1)) {
            const part = MERMAID_PARTICIPANT_RE.exec(line);
            if (part) {
                actors.set(part[1], escapeHtml((part[2] || part[1]).trim()));
                continue;
            }
            const msg = MERMAID_SEQ_MSG_RE.exec(line);
            if (msg) {
                if (!actors.has(msg[1])) actors.set(msg[1], escapeHtml(msg[1]));
                if (!actors.has(msg[3])) actors.set(msg[3], escapeHtml(msg[3]));
                steps.push({
                    from: actors.get(msg[1]),
                    to: actors.get(msg[3]),
                    dashed: msg[2].startsWith('--'),
                    text: cleanMermaidLabel(msg[4]),
                });
            }
        }
        const actorPills = [...actors.values()]
            .map((name) => `<span class="mmd-actor">${name}</span>`)
            .join('');
        const rows = steps
            .map((step) => [
                '<div class="mmd-seq-row">',
                `<span class="mmd-seq-endpoint">${step.from}</span>`,
                `<span class="mmd-seq-arrow${step.dashed ? ' is-dashed' : ''}">→</span>`,
                `<span class="mmd-seq-endpoint">${step.to}</span>`,
                `<span class="mmd-seq-msg">${step.text}</span>`,
                '</div>',
            ].join(''))
            .join('');
        return `<figure class="mmd-figure" role="img" aria-label="Sequence diagram"><div class="mmd-actors">${actorPills}</div><div class="mmd-seq">${rows}</div></figure>`;
    }

    if (header.startsWith('classDiagram')) {
        const classes = new Map();
        const relations = [];
        let current = null;
        for (const line of lines.slice(1)) {
            if (line.startsWith('direction ')) continue;
            if (line === '}') {
                current = null;
                continue;
            }
            const cls = MERMAID_CLASS_HDR_RE.exec(line);
            if (cls) {
                const id = cls[1];
                const title = escapeHtml(cls[2] || cls[1]);
                current = { id, title, members: [] };
                classes.set(id, current);
                continue;
            }
            if (current) {
                current.members.push(escapeHtml(line));
                continue;
            }
            const rel = MERMAID_REL_RE.exec(line);
            if (rel) {
                const left = classes.get(rel[1])?.title || escapeHtml(rel[1]);
                const right = classes.get(rel[3])?.title || escapeHtml(rel[3]);
                relations.push({
                    left,
                    right,
                    label: rel[4] ? escapeHtml(rel[4].trim()) : '',
                });
            }
        }
        const cards = [...classes.values()]
            .map((item) => {
                const body = item.members.length
                    ? `<ul class="mmd-class-members">${item.members.map((m) => `<li><code>${m}</code></li>`).join('')}</ul>`
                    : '';
                return `<div class="mmd-node mmd-class-card"><div class="mmd-class-title">${item.title}</div>${body}</div>`;
            })
            .join('');
        const edges = relations
            .map((rel) => `<div class="mmd-edge-row"><span class="mmd-ref">${rel.left}</span><span class="mmd-edge-arrow">→</span><span class="mmd-ref">${rel.right}</span>${rel.label ? `<span class="mmd-edge-tag">${rel.label}</span>` : ''}</div>`)
            .join('');
        return `<figure class="mmd-figure" role="img" aria-label="Type diagram"><div class="mmd-grid">${cards}</div>${edges ? `<div class="mmd-edges">${edges}</div>` : ''}</figure>`;
    }

    if (header.startsWith('stateDiagram')) {
        const states = new Map();
        const transitions = [];
        for (const line of lines.slice(1)) {
            if (line.startsWith('direction ')) continue;
            const st = MERMAID_STATE_AS_RE.exec(line);
            if (st) {
                states.set(st[2], escapeHtml(st[1]));
                continue;
            }
            const rel = MERMAID_REL_RE.exec(line);
            if (rel) {
                if (!states.has(rel[1])) states.set(rel[1], escapeHtml(rel[1]));
                if (!states.has(rel[3])) states.set(rel[3], escapeHtml(rel[3]));
                transitions.push({
                    from: states.get(rel[1]),
                    to: states.get(rel[3]),
                    label: rel[4] ? escapeHtml(rel[4].trim()) : '',
                });
            }
        }
        const rows = transitions
            .map((tr) => `<div class="mmd-edge-row"><span class="mmd-node is-round">${tr.from}</span><span class="mmd-edge-arrow">→</span>${tr.label ? `<span class="mmd-edge-tag">${tr.label}</span><span class="mmd-edge-arrow">→</span>` : ''}<span class="mmd-node is-round">${tr.to}</span></div>`)
            .join('');
        return `<figure class="mmd-figure" role="img" aria-label="State diagram"><div class="mmd-edges">${rows}</div></figure>`;
    }

    // Flowchart TD / LR
    const horizontal = /\bLR\b/.test(header);
    const nodes = new Map();
    const edges = [];
    const groups = [];
    let activeGroup = null;

    for (const line of lines.slice(1)) {
        if (line.startsWith('classDef ') || line.startsWith('class ') || line.startsWith('linkStyle ') || line.startsWith('direction ')) {
            continue;
        }
        if (line === 'end') {
            activeGroup = null;
            continue;
        }
        const sub = MERMAID_SUBGRAPH_RE.exec(line);
        if (sub) {
            const title = cleanMermaidLabel(sub[2] || sub[3] || sub[4] || sub[1] || '');
            activeGroup = { title, nodeIds: new Set() };
            groups.push(activeGroup);
            continue;
        }
        const parts = line.split(MERMAID_ARROW_SPLIT_RE);
        if (parts.length === 1) {
            const id = parseMermaidNodeToken(parts[0], nodes);
            if (id && activeGroup) activeGroup.nodeIds.add(id);
            continue;
        }
        let prevId = parseMermaidNodeToken(parts[0], nodes);
        if (prevId && activeGroup) activeGroup.nodeIds.add(prevId);
        for (let i = 1; i + 1 < parts.length; i += 2) {
            const rawArrow = parts[i].trim();
            const nextId = parseMermaidNodeToken(parts[i + 1], nodes);
            if (nextId && activeGroup) activeGroup.nodeIds.add(nextId);
            let edgeLabel = '';
            const pipeStart = rawArrow.indexOf('|');
            if (pipeStart >= 0) {
                const pipeEnd = rawArrow.lastIndexOf('|');
                if (pipeEnd > pipeStart) {
                    let inner = rawArrow.slice(pipeStart + 1, pipeEnd).trim();
                    if (inner.startsWith('"') && inner.endsWith('"')) inner = inner.slice(1, -1);
                    edgeLabel = cleanMermaidLabel(inner);
                }
            } else if (rawArrow.startsWith('-- ')) {
                edgeLabel = cleanMermaidLabel(rawArrow.slice(3, rawArrow.lastIndexOf('-->')).trim());
            }
            if (prevId && nextId) {
                edges.push({
                    from: prevId,
                    to: nextId,
                    dashed: rawArrow.includes('-.->'),
                    label: edgeLabel,
                });
            }
            prevId = nextId;
        }
    }

    const renderNodeChip = (id) => {
        const node = nodes.get(id) || { id, label: escapeHtml(id), shape: 'box' };
        const shapeCls = node.shape === 'decision' ? ' is-decision' : node.shape === 'round' ? ' is-round' : '';
        return `<span class="mmd-node${shapeCls}">${node.label}</span>`;
    };

    if (horizontal && edges.length <= 6 && groups.length === 0) {
        // Check if edges form a single linear chain A -> B -> C
        let isChain = edges.length >= 1;
        for (let i = 1; i < edges.length; i += 1) {
            if (edges[i].from !== edges[i - 1].to) {
                isChain = false;
                break;
            }
        }
        if (isChain) {
            const pieces = [renderNodeChip(edges[0].from)];
            for (const edge of edges) {
                pieces.push(`<span class="mmd-chain-step">${edge.label ? `<small class="mmd-edge-tag">${edge.label}</small>` : ''}<span class="mmd-edge-arrow${edge.dashed ? ' is-dashed' : ''}">→</span></span>`);
                pieces.push(renderNodeChip(edge.to));
            }
            return `<figure class="mmd-figure is-chain" role="img" aria-label="Flowchart"><div class="mmd-chain">${pieces.join('')}</div></figure>`;
        }
    }

    // Group outgoing edges by source node in insertion order for clear visual branching
    const byFrom = new Map();
    for (const edge of edges) {
        if (!byFrom.has(edge.from)) byFrom.set(edge.from, []);
        byFrom.get(edge.from).push(edge);
    }

    const groupBadges = groups.length
        ? `<div class="mmd-subgraphs">${groups
            .map((g) => `<div class="mmd-subgraph"><div class="mmd-subgraph-title">${g.title}</div><div class="mmd-subgraph-nodes">${[...g.nodeIds].map(renderNodeChip).join('')}</div></div>`)
            .join('')}</div>`
        : '';

    const flowRows = [...byFrom.entries()]
        .map(([fromId, list]) => {
            if (list.length === 1) {
                const edge = list[0];
                return [
                    '<div class="mmd-flow-row">',
                    renderNodeChip(fromId),
                    `<span class="mmd-flow-conn">${edge.label ? `<span class="mmd-edge-tag">${edge.label}</span>` : ''}<span class="mmd-edge-arrow${edge.dashed ? ' is-dashed' : ''}">→</span></span>`,
                    renderNodeChip(edge.to),
                    '</div>',
                ].join('');
            }
            const targets = list
                .map((edge) => `<div class="mmd-branch-item">${edge.label ? `<span class="mmd-edge-tag">${edge.label}</span>` : ''}<span class="mmd-edge-arrow${edge.dashed ? ' is-dashed' : ''}">→</span>${renderNodeChip(edge.to)}</div>`)
                .join('');
            return `<div class="mmd-flow-row is-branch"><div class="mmd-branch-src">${renderNodeChip(fromId)}</div><div class="mmd-branch-list">${targets}</div></div>`;
        })
        .join('');

    return `<figure class="mmd-figure" role="img" aria-label="Flowchart">${groupBadges}<div class="mmd-flow">${flowRows}</div></figure>`;
}

function rewriteDocHref(rawHref, currentSlug) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(rawHref)) {
        return { href: rawHref, external: true };
    }
    if (rawHref.startsWith('#')) {
        const frag = decodeURIComponent(rawHref.slice(1));
        return { href: `#ref/${currentSlug}/${frag}`, external: false };
    }
    const [relPath, rawFrag] = rawHref.split('#');
    const currentDir = currentSlug === 'index' ? '' : posix.dirname(currentSlug);
    const joined = posix.normalize(currentDir ? posix.join(currentDir, decodeURIComponent(relPath)) : decodeURIComponent(relPath));
    if (joined.startsWith('..')) {
        const repoRel = posix.normalize(posix.join('docs', currentDir, decodeURIComponent(relPath)));
        const fragSuffix = rawFrag ? `#${rawFrag}` : '';
        return {
            href: `https://github.com/tatsuya-midorikawa/tsuzuri-docs/blob/main/${repoRel}${fragSuffix}`,
            external: true,
        };
    }
    const targetSlug = joined.endsWith('.md') ? joined.slice(0, -3) : joined;
    const frag = rawFrag ? decodeURIComponent(rawFrag) : '';
    return {
        href: frag ? `#ref/${targetSlug}/${frag}` : `#ref/${targetSlug}`,
        external: false,
    };
}

function renderInline(text, currentSlug) {
    const tokens = [];
    const stash = (html) => {
        const key = `\u0000T${tokens.length}\u0000`;
        tokens.push(html);
        return key;
    };

    // 1. Protect inline code spans first
    let work = text.replace(CODE_SPAN_RE, (_, _ticks, inner) => {
        const trimmed = inner.startsWith(' ') && inner.endsWith(' ') && inner.length > 2 ? inner.slice(1, -1) : inner;
        return stash(`<code>${escapeHtml(trimmed)}</code>`);
    });

    // 2. Protect inline LaTeX math ($...$) while respecting \$
    work = work.replace(INLINE_MATH_RE, (_, expr) => stash(`<span class="math-inline">${renderLatexMath(expr)}</span>`));
    work = work.replaceAll('\\$', '$');

    // 3. Protect bare <https://...> autolinks
    work = work.replace(AUTOLINK_RE, (_, url) => {
        const safeUrl = escapeHtml(url);
        return stash(`<a href="${safeUrl}" target="_blank" rel="noopener">${safeUrl}</a>`);
    });

    // 4. Escape remaining raw HTML characters, then restore <br> tags
    work = escapeHtml(work).replace(BR_TAG_RE, '<br>');

    // 5. Markdown links [label](href)
    work = work.replace(MD_LINK_RE, (_, labelHtml, rawHref) => {
        const unescapedHref = rawHref.replaceAll('&amp;', '&');
        const resolved = rewriteDocHref(unescapedHref, currentSlug);
        const attrs = resolved.external ? ' target="_blank" rel="noopener"' : '';
        return stash(`<a href="${escapeHtml(resolved.href)}"${attrs}>${labelHtml}</a>`);
    });

    // 6. Bold, strikethrough, italic
    work = work
        .replace(BOLD_RE, '<strong>$1</strong>')
        .replace(STRIKE_RE, '<del>$1</del>')
        .replace(ITALIC_RE, '$1<em>$2</em>');

    // 7. Restore stashed HTML tokens (may be nested inside link labels)
    for (let pass = 0; pass < 2; pass += 1) {
        work = work.replace(/\u0000T(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? '');
    }
    return work;
}

function splitTableCells(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    const cells = [];
    let current = '';
    let inTicks = false;
    for (let i = 0; i < trimmed.length; i += 1) {
        const ch = trimmed[i];
        if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
            current += '|';
            i += 1;
            continue;
        }
        if (ch === '`') {
            inTicks = !inTicks;
            current += ch;
            continue;
        }
        if (ch === '|' && !inTicks) {
            cells.push(current.trim());
            current = '';
            continue;
        }
        current += ch;
    }
    cells.push(current.trim());
    return cells;
}

function isTableDivider(line) {
    if (!line || !line.includes('|')) return false;
    const cells = splitTableCells(line);
    return cells.length > 0 && cells.every((cell) => TABLE_SEP_CELL_RE.test(cell));
}

function parseCodeFenceHeader(info) {
    const parts = info.trim().split(/\s+/).filter(Boolean);
    const lang = parts[0] || 'text';
    const meta = {};
    for (const opt of parts.slice(1)) {
        const eq = opt.indexOf('=');
        if (eq > 0) meta[opt.slice(0, eq)] = opt.slice(eq + 1);
    }
    return { lang, meta };
}

function renderCodeBlock(code, info) {
    const { lang, meta } = parseCodeFenceHeader(info);
    if (lang === 'mermaid') {
        return renderMermaidDiagram(code);
    }
    const cleanCode = code.endsWith('\n') ? code.slice(0, -1) : code;
    const highlighted = lang === 'tsuzuri' ? highlightTsuzuri(cleanCode) : highlightOtherLang(cleanCode, lang);
    const titleLabel = meta.file ? escapeHtml(meta.file) : lang === 'tsuzuri' ? 'Tsuzuri' : escapeHtml(lang || 'text');
    const runOut = meta.run !== undefined ? decodeURIComponent(meta.run) : null;
    const foot = runOut !== null
        ? `<div class="code-foot"><span class="code-foot-label">tsuzuri run (-O0 / -O3)</span><code class="code-foot-out">${escapeHtml(runOut)}</code></div>`
        : '';
    return [
        `<div class="code-card${lang === 'tsuzuri' ? ' is-tz' : ''}">`,
        `<div class="code-head"><span class="code-lang">${titleLabel}</span><button type="button" class="copy-code-btn" data-copy-code>Copy</button></div>`,
        `<pre class="code-body"><code>${highlighted}</code></pre>`,
        foot,
        '</div>',
    ].join('');
}

export function renderMarkdownPage(markdown, currentSlug) {
    const lines = markdown.split('\n');
    const html = [];
    const toc = [];
    const duplicates = new Map();
    let h1Title = '';
    let i = 0;

    while (i < lines.length) {
        const line = lines[i];
        const trimmed = line.trim();

        if (!trimmed || GENERATED_COMMENT_RE.test(trimmed)) {
            i += 1;
            continue;
        }

        // Fenced code block
        const fence = FENCE_OPEN_RE.exec(line);
        if (fence) {
            const indentLen = fence[1].length;
            const info = fence[2];
            i += 1;
            const buf = [];
            while (i < lines.length && !/^[ \t]{0,6}```\s*$/.test(lines[i])) {
                const rawLine = lines[i];
                buf.push(indentLen > 0 && rawLine.startsWith(' '.repeat(indentLen)) ? rawLine.slice(indentLen) : rawLine);
                i += 1;
            }
            if (i < lines.length) i += 1;
            html.push(renderCodeBlock(buf.join('\n'), info));
            continue;
        }

        // Display math $$ ... $$
        const mathStart = DISPLAY_MATH_START_RE.exec(trimmed);
        if (mathStart) {
            const rest = mathStart[1];
            if (rest.endsWith('$$') && rest.length >= 2) {
                const expr = rest.slice(0, -2);
                html.push(`<div class="math-block">${renderLatexMath(expr)}</div>`);
                i += 1;
                continue;
            }
            i += 1;
            const buf = rest ? [rest] : [];
            while (i < lines.length && !lines[i].trim().endsWith('$$')) {
                buf.push(lines[i]);
                i += 1;
            }
            if (i < lines.length) {
                const closing = lines[i].trim().slice(0, -2).trim();
                if (closing) buf.push(closing);
                i += 1;
            }
            html.push(`<div class="math-block">${renderLatexMath(buf.join(' '))}</div>`);
            continue;
        }

        // Heading
        const heading = HEADING_LINE_RE.exec(line);
        if (heading) {
            const level = heading[1].length;
            const rawText = heading[2];
            // Compute exact anchor slug matching scripts/check-docs.mjs
            const checkBase = rawText.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replaceAll(' ', '-');
            const count = duplicates.get(checkBase) ?? 0;
            duplicates.set(checkBase, count + 1);
            const id = count ? `${checkBase}-${count}` : checkBase;
            const rendered = renderInline(rawText, currentSlug);
            const plainText = rawText.replace(/`([^`]*)`/g, '$1').replace(/\*\*([^*]+)\*\*/g, '$1');
            if (level === 1 && !h1Title) {
                h1Title = plainText;
                html.push(`<h1 id="${escapeHtml(id)}">${rendered}</h1>`);
            } else {
                if (level === 2 || level === 3) {
                    toc.push({ id, text: plainText, level });
                }
                const permaHref = `#ref/${currentSlug}/${id}`;
                html.push(`<h${level} id="${escapeHtml(id)}"><a class="perma" href="${escapeHtml(permaHref)}" aria-label="Section link">#</a>${rendered}</h${level}>`);
            }
            i += 1;
            continue;
        }

        // Horizontal rule
        if (HR_LINE_RE.test(trimmed)) {
            html.push('<hr>');
            i += 1;
            continue;
        }

        // Table
        if (line.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
            const headers = splitTableCells(line);
            const aligns = splitTableCells(lines[i + 1]).map((cell) => {
                if (cell.startsWith(':') && cell.endsWith(':')) return 'center';
                if (cell.endsWith(':')) return 'right';
                return 'left';
            });
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim().includes('|') && !FENCE_OPEN_RE.test(lines[i])) {
                if (GENERATED_COMMENT_RE.test(lines[i].trim())) {
                    i += 1;
                    continue;
                }
                rows.push(splitTableCells(lines[i]));
                i += 1;
            }
            const thead = `<thead><tr>${headers
                .map((cell, idx) => `<th${aligns[idx] !== 'left' ? ` style="text-align:${aligns[idx]}"` : ''}>${renderInline(cell, currentSlug)}</th>`)
                .join('')}</tr></thead>`;
            const tbody = `<tbody>${rows
                .map((row) => `<tr>${headers
                    .map((_, idx) => `<td${aligns[idx] !== 'left' ? ` style="text-align:${aligns[idx]}"` : ''}>${renderInline(row[idx] ?? '', currentSlug)}</td>`)
                    .join('')}</tr>`)
                .join('')}</tbody>`;
            html.push(`<div class="table-scroll"><table>${thead}${tbody}</table></div>`);
            continue;
        }

        // Blockquote / GitHub Alert
        if (BLOCKQUOTE_RE.test(trimmed)) {
            const qLines = [];
            while (i < lines.length && BLOCKQUOTE_RE.test(lines[i].trim())) {
                const m = BLOCKQUOTE_RE.exec(lines[i].trim());
                qLines.push(m ? m[1] : '');
                i += 1;
            }
            const alertMatch = ALERT_TAG_RE.exec(qLines[0] || '');
            if (alertMatch) {
                const kind = alertMatch[1].toLowerCase();
                const restFirst = alertMatch[2].trim();
                const bodyLines = [...(restFirst ? [restFirst] : []), ...qLines.slice(1)].filter(Boolean);
                html.push(`<aside class="callout is-${kind}"><div class="callout-title">${alertMatch[1].toUpperCase()}</div><p>${renderInline(bodyLines.join(' '), currentSlug)}</p></aside>`);
            } else {
                const paragraphs = qLines.join('\n').split(/\n{2,}/).map((p) => `<p>${renderInline(p.replaceAll('\n', ' '), currentSlug)}</p>`).join('');
                html.push(`<blockquote>${paragraphs}</blockquote>`);
            }
            continue;
        }

        // Lists (unordered & ordered, supporting nested sublists and indented code fences)
        const ulMatch = UL_ITEM_RE.exec(line);
        const olMatch = !ulMatch ? OL_ITEM_RE.exec(line) : null;
        if (ulMatch || olMatch) {
            const renderList = (baseIndent, ordered) => {
                const tag = ordered ? 'ol' : 'ul';
                const items = [];
                while (i < lines.length) {
                    if (!lines[i].trim()) {
                        // Look ahead to see if list continues
                        if (i + 1 < lines.length) {
                            const nextLine = lines[i + 1];
                            const nextUl = UL_ITEM_RE.exec(nextLine);
                            const nextOl = OL_ITEM_RE.exec(nextLine);
                            const nextIndent = nextLine.match(/^[ \t]*/)[0].length;
                            if ((ordered && nextOl && nextOl[1].length === baseIndent) || (!ordered && nextUl && nextUl[1].length === baseIndent) || nextIndent > baseIndent) {
                                i += 1;
                                continue;
                            }
                        }
                        break;
                    }
                    const curUl = UL_ITEM_RE.exec(lines[i]);
                    const curOl = !curUl ? OL_ITEM_RE.exec(lines[i]) : null;
                    const match = ordered ? curOl : curUl;
                    if (!match || match[1].length !== baseIndent) break;

                    const textParts = [match[2].trim()];
                    const childBlocks = [];
                    i += 1;

                    while (i < lines.length) {
                        const subLine = lines[i];
                        if (!subLine.trim()) {
                            i += 1;
                            if (i < lines.length && lines[i].match(/^[ \t]*/)[0].length > baseIndent) {
                                continue;
                            }
                            break;
                        }
                        const subFence = FENCE_OPEN_RE.exec(subLine);
                        if (subFence && subFence[1].length > baseIndent) {
                            const fIndent = subFence[1].length;
                            const fInfo = subFence[2];
                            i += 1;
                            const fBuf = [];
                            while (i < lines.length && !/^[ \t]{0,8}```\s*$/.test(lines[i])) {
                                const rl = lines[i];
                                fBuf.push(rl.startsWith(' '.repeat(fIndent)) ? rl.slice(fIndent) : rl);
                                i += 1;
                            }
                            if (i < lines.length) i += 1;
                            childBlocks.push(renderCodeBlock(fBuf.join('\n'), fInfo));
                            continue;
                        }
                        const subUl = UL_ITEM_RE.exec(subLine);
                        const subOl = !subUl ? OL_ITEM_RE.exec(subLine) : null;
                        if (subUl && subUl[1].length > baseIndent) {
                            childBlocks.push(renderList(subUl[1].length, false));
                            continue;
                        }
                        if (subOl && subOl[1].length > baseIndent) {
                            childBlocks.push(renderList(subOl[1].length, true));
                            continue;
                        }
                        const leadSpaces = subLine.match(/^[ \t]*/)[0].length;
                        if (leadSpaces > baseIndent && !curUl && !curOl) {
                            textParts.push(subLine.trim());
                            i += 1;
                            continue;
                        }
                        if (leadSpaces > baseIndent && !subUl && !subOl) {
                            textParts.push(subLine.trim());
                            i += 1;
                            continue;
                        }
                        break;
                    }
                    items.push(`<li>${renderInline(textParts.join(' '), currentSlug)}${childBlocks.join('')}</li>`);
                }
                return `<${tag}>${items.join('')}</${tag}>`;
            };
            html.push(renderList((ulMatch || olMatch)[1].length, Boolean(olMatch)));
            continue;
        }

        // Paragraph
        const para = [trimmed];
        i += 1;
        while (i < lines.length) {
            const next = lines[i];
            const nextTrim = next.trim();
            if (
                !nextTrim ||
                GENERATED_COMMENT_RE.test(nextTrim) ||
                FENCE_OPEN_RE.test(next) ||
                HEADING_LINE_RE.test(next) ||
                HR_LINE_RE.test(nextTrim) ||
                BLOCKQUOTE_RE.test(nextTrim) ||
                DISPLAY_MATH_START_RE.test(nextTrim) ||
                UL_ITEM_RE.test(next) ||
                OL_ITEM_RE.test(next) ||
                (next.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
            ) {
                break;
            }
            para.push(nextTrim);
            i += 1;
        }
        html.push(`<p>${renderInline(para.join(' '), currentSlug)}</p>`);
    }

    return {
        title: h1Title,
        headings: toc,
        html: html.join('\n'),
    };
}

function classifyReferencePage(slug, partNum, subgroupTitle) {
    if (slug === 'index') {
        return { groupKey: 'ref-index', chunk: 'part-0' };
    }
    if (partNum === 8) {
        for (const rule of STDLIB_GROUP_KEYS) {
            if (slug.startsWith(rule.prefix)) {
                return { groupKey: rule.key, chunk: rule.chunk };
            }
        }
        return { groupKey: 'stdlib-core', chunk: 'part-8-core' };
    }
    if (partNum === 9) {
        for (const rule of COMPILER_GROUP_BY_HEADER) {
            if (subgroupTitle.includes(rule.match)) {
                return { groupKey: rule.key, chunk: 'part-9' };
            }
        }
        return { groupKey: 'compiler-cli', chunk: 'part-9' };
    }
    return { groupKey: `part-${partNum}`, chunk: `part-${partNum}` };
}

function extractSymbols(markdown) {
    const found = new Set();
    for (const match of markdown.matchAll(SYMBOL_BACKTICK_RE)) {
        const token = match[1];
        if (token.length >= 2 && token.length <= 42) {
            found.add(token);
        }
        if (found.size >= 80) break;
    }
    return [...found].join(' ');
}

function parseDocsIndex(indexSource) {
    const versionMatch = VERSION_IN_INDEX_RE.exec(indexSource);
    if (!versionMatch) {
        throw new Error('Could not extract Tsuzuri version from docs/index.md');
    }
    const compilerVersion = versionMatch[1];
    const parts = [];
    const entries = [];
    let currentPart = null;
    let currentGroup = null;

    for (const line of indexSource.split('\n')) {
        const partMatch = PART_HEADING_RE.exec(line);
        if (partMatch) {
            const num = Number(partMatch[1]);
            currentPart = {
                num,
                id: `part-${num}`,
                hue: PART_HUES[num] ?? 218,
                titleJa: partMatch[2].trim(),
                groups: [],
            };
            parts.push(currentPart);
            currentGroup = null;
            continue;
        }
        if (!currentPart) continue;

        const subMatch = SUBGROUP_HEADING_RE.exec(line);
        if (subMatch) {
            currentGroup = {
                titleJa: subMatch[1].trim(),
                groupKey: '',
                slugs: [],
            };
            currentPart.groups.push(currentGroup);
            continue;
        }

        const itemMatch = INDEX_ITEM_RE.exec(line.trim());
        if (itemMatch) {
            const navTitle = itemMatch[1].trim();
            const relFile = itemMatch[2].trim();
            const summary = (itemMatch[3] || '').trim();
            const slug = relFile.replace(/\.md$/, '');
            if (!currentGroup) {
                currentGroup = {
                    titleJa: '',
                    groupKey: `part-${currentPart.num}`,
                    slugs: [],
                };
                currentPart.groups.push(currentGroup);
            }
            const { groupKey, chunk } = classifyReferencePage(slug, currentPart.num, currentGroup.titleJa);
            if (!currentGroup.groupKey) currentGroup.groupKey = groupKey;
            currentGroup.slugs.push(slug);
            entries.push({
                slug,
                relFile: `docs/${relFile}`,
                part: currentPart.num,
                groupKey,
                chunk,
                navTitle,
                summary,
            });
        }
    }

    return { compilerVersion, parts, entries };
}

function detectSiblingOrExistingSpec(baseRoot, tsuzuriRepo) {
    const siblingSpec = join(tsuzuriRepo, '_pages/spec-data.js');
    if (existsSync(siblingSpec)) {
        const text = readUtf8(siblingSpec);
        const ext = EXT_VER_RE.exec(text)?.[1];
        const mods = STD_MOD_RE.exec(text)?.[1];
        if (ext && mods) {
            return { extensionVersion: ext, stdlibModules: Number(mods) };
        }
    }
    const localSpec = join(baseRoot, '_pages/spec-data.js');
    if (existsSync(localSpec)) {
        const text = readUtf8(localSpec);
        const ext = EXT_VER_RE.exec(text)?.[1];
        const mods = STD_MOD_RE.exec(text)?.[1];
        if (ext && mods) {
            return { extensionVersion: ext, stdlibModules: Number(mods) };
        }
    }
    return { extensionVersion: '2027.101.4', stdlibModules: 107 };
}

export function buildExpectedPagesFiles({ baseRoot = root, compiler, tsuzuriRepo = defaultTsuzuriRepo() } = {}) {
    const indexPath = join(baseRoot, 'docs/index.md');
    const indexSource = readUtf8(indexPath);
    const { compilerVersion, parts, entries } = parseDocsIndex(indexSource);

    if (compiler && existsSync(compiler)) {
        const res = spawnSync(compiler, ['--version'], { encoding: 'utf8' });
        if (res.status === 0) {
            const actual = res.stdout.trim().replace(/^tsuzuri\s+/, '');
            if (actual && actual !== compilerVersion) {
                throw new Error(`docs/index.md version (${compilerVersion}) differs from compiler (${actual})`);
            }
        }
    }

    const allEntries = [
        {
            slug: 'index',
            relFile: 'docs/index.md',
            part: 0,
            groupKey: 'ref-index',
            chunk: 'part-0',
            navTitle: '総合目次',
            summary: '全 9 部・全 152 ページの言語リファレンス総合目次と学習順序・目的別ナビゲーション',
        },
        ...entries,
    ];

    const rawSources = new Map(
        allEntries.map((entry) => [entry.slug, readUtf8(join(baseRoot, entry.relFile))]),
    );

    const pagesMeta = [];
    const chunks = new Map();

    for (const entry of allEntries) {
        const source = rawSources.get(entry.slug);
        const rendered = renderMarkdownPage(source, entry.slug);
        const symbols = extractSymbols(source);
        pagesMeta.push({
            slug: entry.slug,
            part: entry.part,
            groupKey: entry.groupKey,
            chunk: entry.chunk,
            title: rendered.title || entry.navTitle,
            navTitle: entry.navTitle,
            summary: entry.summary,
            headings: rendered.headings,
            symbols,
        });
        if (!chunks.has(entry.chunk)) chunks.set(entry.chunk, {});
        chunks.get(entry.chunk)[entry.slug] = {
            title: rendered.title || entry.navTitle,
            html: rendered.html,
        };
    }

    const syncedMeta = detectSiblingOrExistingSpec(baseRoot, tsuzuriRepo);
    const specData = {
        compilerVersion,
        tag: `v${compilerVersion}`,
        extensionVersion: syncedMeta.extensionVersion,
        hostsCount: 5,
        nativeTriplesCount: 9,
        wasmTargets: ['wasm32', 'wasm64'],
        stdlibModules: syncedMeta.stdlibModules,
        referencePagesCount: pagesMeta.length,
        referencePartsCount: parts.length,
        cliSubcommandsCount: 27,
        docsRepoUrl: 'https://github.com/tatsuya-midorikawa/tsuzuri-docs',
        langRepoUrl: 'https://github.com/tatsuya-midorikawa/tsuzuri-lang',
        langPagesUrl: 'https://tatsuya-midorikawa.github.io/tsuzuri-lang/',
        vscodeMarketplaceUrl: 'https://marketplace.visualstudio.com/items?itemName=tmidorikawa.tsuzuri',
    };

    const files = new Map();
    files.set(
        '_pages/spec-data.js',
        `// Generated by scripts/build-pages.mjs from docs/index.md. Do not edit manually.\nglobalThis.TSUZURI_DOCS_SPEC = ${JSON.stringify(specData, null, 2)};\n`,
    );

    const formattedIndex = [
        '// Generated by scripts/build-pages.mjs from docs/**/*.md. Do not edit manually.',
        'globalThis.TSUZURI_REF_INDEX = {',
        `  "parts": ${JSON.stringify(parts)},`,
        '  "pages": [',
        pagesMeta.map((page) => `    ${JSON.stringify(page)}`).join(',\n'),
        '  ]',
        '};',
        '',
    ].join('\n');

    files.set('_pages/ref-index.js', formattedIndex);

    for (const [chunkName, payload] of [...chunks.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        files.set(
            `_pages/ref-chunks/${chunkName}.js`,
            `// Generated by scripts/build-pages.mjs (${chunkName}). Do not edit manually.\nObject.assign((globalThis.TSUZURI_REF_PAGES = globalThis.TSUZURI_REF_PAGES || {}), ${JSON.stringify(payload)});\n`,
        );
    }

    return { specData, parts, pagesMeta, files };
}

function main() {
    let checkOnly = false;
    let tsuzuriRepo = defaultTsuzuriRepo();
    let bin;

    for (let i = 2; i < process.argv.length; i += 1) {
        const arg = process.argv[i];
        if (arg === '--check') checkOnly = true;
        else if (arg === '--bin' && i + 1 < process.argv.length) bin = resolve(process.argv[++i]);
        else if (arg === '--tsuzuri-repo' && i + 1 < process.argv.length) tsuzuriRepo = resolve(process.argv[++i]);
        else throw new Error(`Unknown argument: ${arg}`);
    }

    const compiler = bin ?? defaultCompiler(tsuzuriRepo);
    const { specData, pagesMeta, files } = buildExpectedPagesFiles({ baseRoot: root, compiler, tsuzuriRepo });

    if (checkOnly) {
        const drift = [];
        for (const [relFile, expected] of files) {
            const abs = join(root, relFile);
            if (!existsSync(abs)) {
                drift.push(`missing ${relFile}`);
                continue;
            }
            const actual = readUtf8(abs);
            if (actual !== expected) {
                drift.push(`stale ${relFile}`);
            }
        }
        const chunksDir = join(root, '_pages/ref-chunks');
        if (existsSync(chunksDir)) {
            for (const entry of readdirSync(chunksDir)) {
                const relChunk = `_pages/ref-chunks/${entry}`;
                if (!files.has(relChunk)) drift.push(`unexpected extra chunk ${relChunk}`);
            }
        }
        if (drift.length > 0) {
            console.error(`Pages bundle drift detected:\n  ${drift.join('\n  ')}\nRun 'node scripts/build-pages.mjs' to update.`);
            process.exitCode = 1;
            return;
        }
        console.log(`Pages bundle check passed: ${pagesMeta.length} reference pages, ${files.size} generated files (${specData.compilerVersion}).`);
        return;
    }

    mkdirSync(join(root, '_pages/ref-chunks'), { recursive: true });
    const chunksDir = join(root, '_pages/ref-chunks');
    for (const entry of readdirSync(chunksDir)) {
        const relChunk = `_pages/ref-chunks/${entry}`;
        if (!files.has(relChunk)) {
            rmSync(join(root, relChunk), { force: true });
        }
    }
    for (const [relFile, content] of files) {
        const abs = join(root, relFile);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, content, 'utf8');
    }
    console.log(`Built GitHub Pages reference bundles: ${pagesMeta.length} pages across ${files.size - 2} chunks (${relative(root, join(root, '_pages'))}).`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}

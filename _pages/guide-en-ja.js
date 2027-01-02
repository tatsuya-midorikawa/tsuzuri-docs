// English (default) and Japanese copy + 18-chapter Visual Handbook & Quick Reference for Tsuzuri Docs.
(globalThis.TSUZURI_GUIDE_LANGS = globalThis.TSUZURI_GUIDE_LANGS || {});

globalThis.TSUZURI_GUIDE_LANGS.en = {
  ui: {
    metaTitle: 'Tsuzuri (綴り) Documentation — Visual Handbook & Language Reference',
    metaDesc: 'Visual handbook, quick-reference cheat sheets, and complete 152-page specification for the Tsuzuri functional programming language.',
    skipLink: 'Skip to main content',
    langSelectAria: 'Select display language',
    themeToggleAria: 'Toggle color theme',
    mobileNavAria: 'Select chapter or reference page',
    mobileSearchAria: 'Toggle search box',
    searchPlaceholder: 'Search guide, stdlib, CLI, E1012...',
    shortcutsBtn: 'Shortcuts',
    keysTitle: 'Keyboard Shortcuts',
    keyNext: 'Next page',
    keyPrev: 'Previous page',
    keyHNext: 'Next section heading',
    keyHPrev: 'Previous section heading',
    keyHome: 'Table of contents',
    keySearch: 'Focus search box',
    keyHelp: 'Open or close this list',
    keyImeNote: 'Single-letter shortcuts pause while typing in an input field or using IME composition.',
    keysClose: 'Close',
    guideTab: 'Guide (18)',
    refTab: 'Reference ({{refCount}})',
    toc: 'Contents',
    recommended: 'Recommended',
    copy: 'Copy',
    copied: 'Copied',
    runVerified: 'tsuzuri run (-O0 / -O3)',
    testVerified: 'Verified with tsuzuri test',
    checkVerified: 'Verified with tsuzuri check',
    deepRefTitle: 'Full Specification Pages',
    viewSourceMd: 'Source Markdown on GitHub',
    prevPage: 'Previous',
    nextPage: 'Next',
    guideBadge: 'Guide',
    refBadge: 'Spec',
    searchStatus: '{{count}} matches',
    searchEmpty: 'No matching chapters, modules, or diagnostics found.',
    refLangNotice: 'The 152-page formal specification is currently maintained in Japanese. Navigation, instant search, and the 18-chapter Visual Guide are available in English.',
    refPairedGuide: 'Read companion Guide chapter',
    footLangSite: 'Tsuzuri Home',
    footReleases: 'Releases',
    footVscode: 'VS Code',
  },

  refLabels: {
    part0: 'Master Index',
    part1: 'Part 1 · Overview & Design',
    part2: 'Part 2 · Lexical & Strings',
    part3: 'Part 3 · Expressions & Functions',
    part4: 'Part 4 · Type System',
    part5: 'Part 5 · Ownership & Memory',
    part6: 'Part 6 · Modules & Packages',
    part7: 'Part 7 · Concurrency & Lazy',
    part8: 'Part 8 · Standard Library',
    part9: 'Part 9 · Compiler & Toolchain',
    groups: {
      'ref-index': 'Reference Overview',
      'stdlib-conventions': 'Conventions',
      'stdlib-core': 'Core & Errors',
      'stdlib-collections': 'Collections',
      'stdlib-text': 'Text & Regex',
      'stdlib-numeric': 'Numerics, Tensors & SIMD',
      'stdlib-memory': 'Smart Pointers & FFI',
      'stdlib-sync': 'Channels, Sync & Parallel',
      'stdlib-sys': 'I/O, OS & Networking',
      'stdlib-encoding': 'JSON, CBOR & Bytes',
      'stdlib-testing': 'Testing & Benchmarks',
      'compiler-cli': 'CLI, Options & Targets',
      'compiler-diag': 'Diagnostics, Debug & Policy',
      'compiler-interop': 'C ABI, Objective-C & WASM',
      'compiler-kg': 'Knowledge Graph & MCP',
    },
  },

  home: {
    title: 'Tsuzuri Handbook & Reference',
    topNote: 'Compiler v{{compilerVersion}} · Apache-2.0',
    topLangLink: 'Official Introduction Site',
    topRepoLink: 'GitHub (tsuzuri-docs)',
    headline: 'A visual handbook, quick-reference cheat sheets, and complete specification for writing rock-solid, fast Tsuzuri code — solo or alongside AI.',
    intro: 'Tsuzuri pairs curried functional pipelines with compile-time single ownership (zero GC pauses) and a built-in Knowledge Graph. Start with the 18 visual chapters below to grasp the mental model fast, or jump straight into any of the {{refCount}} specification pages.',
    pills: [
      '18 Visual Chapters · 5 Languages',
      '{{refCount}} Spec Pages · {{stdlibModules}} Stdlib Modules',
      '0 GC · Inferred Call-Site Borrows',
      'Built-in Knowledge Graph & MCP',
    ],
    verifiedTitle: 'Compiler-verified examples:',
    verifiedBody: 'Every runnable Tsuzuri snippet in this handbook and across all {{refCount}} specification pages is mechanically type-checked with tsuzuri check, executed at -O0 and -O3 for identical output, and tested in CI.',
    tracks: [
      {
        title: 'New to Tsuzuri',
        steps: [
          { label: 'First Project in 3 Minutes', href: '#quickstart' },
          { label: 'Records, Unions & match', href: '#shapes' },
          { label: 'Curried Functions & |> Pipelines', href: '#pipelines' },
          { label: 'Ownership & Borrowing Without &', href: '#ownership' },
        ],
      },
      {
        title: 'Co-Authoring with AI',
        steps: [
          { label: 'Knowledge Graph & MCP Server', href: '#kg' },
          { label: 'Inline Unit & Property Tests', href: '#testing' },
          { label: 'Refinement Types & @newtype', href: '#refinement' },
        ],
      },
      {
        title: 'Coming from Rust, F#, or Go',
        steps: [
          { label: 'Side-by-Side Mental Model Guide', href: '#from-others' },
          { label: 'Maybe, Result & Flat let! Blocks', href: '#errors' },
          { label: 'tzroutine, Channels & select', href: '#concurrency' },
        ],
      },
      {
        title: 'Quick Lookup & Stuck on an Error',
        steps: [
          { label: 'Operators, Modifiers & @ Attributes', href: '#cheat-syntax' },
          { label: 'CLI Commands & Common Error Codes', href: '#cheat-cli' },
          { label: '107-Module Standard Library Map', href: '#cheat-stdlib' },
        ],
      },
    ],
    refSectionTitle: 'Complete Language & Standard Library Specification ({{refCount}} Pages)',
    refSectionDesc: 'Every module, diagnostic code, CLI flag, and memory-layout contract synchronized mechanically with the Tsuzuri v{{compilerVersion}} compiler.',
  },

  parts: {
    start: { title: 'Get Running', desc: 'Build, run, and test your first file' },
    model: { title: 'Values, Types & Pipelines', desc: 'Model domain logic with expressions' },
    memory: { title: 'Ownership & Static Guarantees', desc: 'Memory safety and invariants at 0 GC cost' },
    batteries: { title: 'Stdlib, Concurrency & Targets', desc: 'Collections, exact math, routines, and WASM' },
    ai: { title: 'Human × AI & Verification', desc: 'Knowledge Graph, MCP, and shrinking tests' },
    cheats: { title: 'Comparisons & Cheat Sheets', desc: 'Fast lookups when reading or debugging' },
  },

  chapters: {
    quickstart: {
      title: 'First Project in 3 Minutes',
      summary: 'Create a project, compute an expense ledger through a pipeline, and run an inline unit test.',
      lead: 'Before memorizing grammar tables, write one small ledger script from scratch, run it, and verify it with a 4-line inline test.',
      sections: [
        {
          id: 'install-run',
          title: '1. Create and run a project',
          blocks: [
            { type: 'p', html: 'Install the <strong>Tsuzuri</strong> VS Code extension (<code>tmidorikawa.tsuzuri</code>) or unpack the standalone CLI archive for your OS. No external SDK is required to check, format, or test code, and <code>tsuzuri new</code> scaffolds <code>Main.tz</code>, <code>Tsuzuri.toml</code>, <code>AGENTS.md</code>, and <code>llms.txt</code> together.' },
            { type: 'code', id: 'quickstart_cli' },
            {
              type: 'table',
              headers: ['Command', 'When you use it'],
              rows: [
                ['<code>tsuzuri check</code>', 'Fast type, exhaustiveness, effect, and ownership check — also refreshes the Knowledge Graph.'],
                ['<code>tsuzuri run Main.tz</code>', 'Compiles and runs immediately.'],
                ['<code>tsuzuri test</code>', 'Executes every inline <code>test "..."</code> block across the project.'],
                ['<code>tsuzuri fmt</code>', 'Formats source files canonically according to the AST.'],
              ],
            },
          ],
        },
        {
          id: 'ledger-example',
          title: '2. Sum an expense ledger with an inline test',
          blocks: [
            { type: 'p', html: 'Replace <code>Main.tz</code> with the snippet below. It defines an <code>Entry</code> record, folds over a borrowed slice with <code>|&gt;</code>, and verifies the rule right next to the function:' },
            { type: 'code', id: 'quickstart_ledger' },
            {
              type: 'callout',
              tone: 'tip',
              title: 'Three details to notice right away',
              html: '<p>1. <code>ref [Entry]</code> borrows the array without copying strings — and callers simply write <code>paid_total ledger</code> without <code>&amp;</code> clutter.<br>2. <code>pure def</code> guarantees at compile time that the function performs zero I/O or hidden global mutation.<br>3. <code>test "..."</code> lives in the same <code>.tz</code> file and is stripped automatically from production binaries.</p>',
            },
          ],
        },
      ],
    },

    tour: {
      title: 'Minimal Implicit Rules',
      summary: 'No null, no silent numeric conversions, explicit effect boundaries, and 1 file = 1 module.',
      lead: 'Tsuzuri keeps implicit magic near zero so both human reviewers and AI coding agents read the exact same behavior from every signature.',
      sections: [
        {
          id: 'no-coercion',
          title: 'Explicit numeric casts with as',
          blocks: [
            { type: 'p', html: 'Tsuzuri never silently widens or truncates numbers behind your back. Unannotated integer literals default to <code>i32</code> when unconstrained, and mixing widths such as <code>i32</code> and <code>i64</code> uses an explicit <code>as</code> cast:' },
            { type: 'code', id: 'tour_explicit' },
          ],
        },
        {
          id: 'effects-boundary',
          title: 'pure def vs io def',
          blocks: [
            { type: 'p', html: 'Functions are immutable-by-default expressions. Marking a function <code>pure def</code> forbids I/O, clocks, randomness, and FFI inside it; marking a function <code>io def</code> declares direct host I/O so non-I/O code cannot call it by accident (error <code>E1029</code>):' },
            { type: 'code', id: 'tour_effects' },
          ],
        },
        {
          id: 'three-extensions',
          title: 'Three file extensions, one clear role each',
          blocks: [
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '.tz', title: 'Values, Types & Tests', body: 'Records, unions, functions, type-class instances, entry points, and inline unit tests. 1 file = 1 module.', tone: 'accent' },
                { tag: '.tt', title: 'Type Classes', body: 'Static interface contracts (class declarations) resolved at compile time without vtable overhead.' },
                { tag: '.tc', title: 'Computation Builders', body: 'Custom let! / return workflow builders that desugar directly to specialized expressions.' },
              ],
            },
          ],
        },
      ],
    },

    shapes: {
      title: 'Records, Unions & match',
      summary: 'Visualizing "all fields together" vs "one active variant", exhaustive branching, and anonymous unions.',
      lead: 'Instead of sentinel numbers (-1) or null pointers, Tsuzuri models domain states directly with records and tagged unions — stopping compilation whenever a branch is forgotten.',
      sections: [
        {
          id: 'record-vs-union',
          title: 'record holds everything together; union picks one case',
          blocks: [
            { type: 'diagram', id: 'record_vs_union', caption: 'A record bundles every named field (product type); a union holds exactly one variant at a time (sum type).' },
            { type: 'p', html: 'Use <code>{ origin with x = 14 }</code> to create an updated record without mutating the original, and decompose <code>union</code> values with <code>match ... with</code>. Omitting any variant stops compilation with <code>E1021</code> and prints the missing pattern:' },
            { type: 'code', id: 'shapes_area' },
          ],
        },
        {
          id: 'anonymous-unions',
          title: 'Ad-hoc branching with anonymous unions (A | B)',
          blocks: [
            { type: 'p', html: 'When an API or JSON payload accepts either an integer ID or a string tag without needing a dedicated nominal enum, write <code>(i64 | string)</code> directly and branch with the type-test pattern <code>:? T as name</code>:' },
            { type: 'code', id: 'shapes_anon_union' },
          ],
        },
      ],
    },

    pipelines: {
      title: 'Curried Functions & |> Pipelines',
      summary: 'One unified subject-last argument rule across all 107 modules, plus slices and ^0 end indexing.',
      lead: 'Every Tsuzuri function is curried, and every collection/text module puts the data subject last — so pipelines chain left-to-right without guessing parameter order.',
      sections: [
        {
          id: 'subject-last',
          title: 'One argument order across the entire standard library',
          blocks: [
            { type: 'diagram', id: 'pipeline_flow', caption: 'Configuration comes first and the primary collection comes last, so partial application fits |> and >> directly.' },
            { type: 'p', html: 'Whether you use <code>Array</code>, <code>Vec</code>, <code>Map</code>, <code>String</code>, or <code>Iter</code>, transformations take predicates/keys first and the container last:' },
            { type: 'code', id: 'pipelines_subject_last' },
          ],
        },
        {
          id: 'slices-caret',
          title: 'Zero-copy slices and end-relative ^k indexing',
          blocks: [
            { type: 'p', html: 'Negative literal indices like <code>xs[-1]</code> trigger warning <code>W1014</code> and trap at runtime. Instead, Tsuzuri uses <code>^0</code> for the last element, <code>^1</code> for second-to-last, <code>a ..&lt; b</code> for half-open slices, and <code>a ..= b</code> for inclusive slices:' },
            { type: 'code', id: 'pipelines_slices' },
          ],
        },
      ],
    },

    errors: {
      title: 'Maybe, Result & let! Blocks',
      summary: 'Flatten nested error checks into straight-line code without hidden exceptions.',
      lead: 'Tsuzuri has no unchecked stack-unwinding exceptions. Recoverable absence uses Maybe, domain failures use Result, and computation blocks keep multi-step logic flat.',
      sections: [
        {
          id: 'nested-vs-flat',
          title: 'From nested match pyramids to straight-line let!',
          blocks: [
            {
              type: 'split',
              left: {
                tag: 'Manual nested match',
                title: 'Error wiring repeats at every step',
                desc: 'Each fallible call indents the core calculation one level deeper.',
                codeId: 'errors_nested',
              },
              right: {
                tag: 'Result { let! ... }',
                title: 'Early short-circuit, explicit return type',
                desc: 'let! unwraps Ok values and returns Error immediately on failure.',
                codeId: 'errors_flat',
                tone: 'accent',
              },
            },
          ],
        },
        {
          id: 'when-to-use-what',
          title: 'Choosing Maybe, Result, @checked, or trap',
          blocks: [
            {
              type: 'table',
              headers: ['Situation', 'Mechanism', 'Behavior'],
              rows: [
                ['Key or item might not exist', '<code>Maybe&lt;\'a&gt;</code> (<code>Map.get</code>, <code>try_make</code>)', 'Compose with <code>Maybe { let! ... }</code> or <code>Maybe.or default</code>.'],
                ['I/O, parse, or validation can fail with a reason', '<code>Result&lt;\'ok, \'err&gt;</code>', 'Compose with <code>Result { let! ... }</code>; type forces handling.'],
                ['Checked integer overflow recovery inside a function', '<code>@checked</code> + <code>try ... with</code>', 'Catches local arithmetic overflow and converts it to a value.'],
                ['Logic bug (out-of-bounds index, division by zero)', 'Deterministic trap', 'Stops immediately; eliminate statically via refinement types.'],
              ],
            },
          ],
        },
      ],
    },

    typeclasses: {
      title: 'Generics & Type Classes (.tt)',
      summary: 'Compile-time monomorphized interfaces, automatic deriving, and explicit dyn when needed.',
      lead: 'Type parameters are written with a leading apostrophe (\'a). Shared behavior across types lives in .tt class files and compiles down to direct, zero-overhead calls.',
      sections: [
        {
          id: 'tt-and-instance',
          title: 'Declaring a .tt class and implementing an instance',
          blocks: [
            { type: 'p', html: 'Class declarations live in <code>.tt</code> files while concrete <code>instance</code> definitions live in <code>.tz</code> files. Overlapping or ambiguous instances are rejected at compile time (<code>E1016</code>) regardless of import order:' },
            { type: 'code', id: 'tc_decl' },
            { type: 'code', id: 'tc_use' },
          ],
        },
        {
          id: 'deriving-and-dyn',
          title: '8 built-in deriving classes & explicit dyn',
          blocks: [
            { type: 'p', html: 'Attach <code>deriving (Eq, Ord, Hash, Display, Default, Arbitrary, Encode, Decode)</code> to records, unions, and <code>@newtype</code> wrappers to synthesize boilerplate-free implementations. Only when you truly need heterogeneous values inside one collection, opt into vtable dispatch explicitly with <code>dyn ClassName</code> and <code>Dyn.of</code>.' },
          ],
        },
      ],
    },

    ownership: {
      title: 'Ownership, Borrowing & ref',
      summary: 'How single ownership frees memory without GC — and how to fix E1012 in seconds.',
      lead: 'Every heap value in Tsuzuri has one owner and is freed deterministically when that owner leaves scope. Most functions simply read data, so shared borrowing is the default.',
      sections: [
        {
          id: 'three-modes',
          title: 'Three ways to pass a value',
          blocks: [
            { type: 'diagram', id: 'ownership_modes', caption: '1. Default shared borrow (caller keeps value) · 2. own T transfers ownership · 3. mut T / ref mut T updates exclusively.' },
            { type: 'code', id: 'own_passing' },
          ],
        },
        {
          id: 'fixing-e1012',
          title: 'When you hit E1012 (use of moved value)',
          blocks: [
            { type: 'p', html: 'Assigning a non-<code>Copy</code> value (like <code>string</code> or <code>Vec&lt;\'a&gt;</code>) to a new variable or passing it to an <code>own</code> parameter moves ownership. Using the old binding triggers <code>E1012</code>:' },
            { type: 'code', id: 'own_move_diag' },
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: 'Fix 1 (Most common)', title: 'Borrow instead of moving', body: 'Accept T / ref T in the helper function so the caller keeps ownership.', tone: 'ok' },
                { tag: 'Fix 2', title: 'Move on the final use', body: 'Perform read-only inspections first, then pass the value to own T last.' },
                { tag: 'Fix 3', title: 'Explicit clone or Rc / Arc', body: 'Call strdup / Vec.clone for an independent copy, or Rc.new / Arc.new for shared immutable ownership.' },
              ],
            },
          ],
        },
      ],
    },

    refinement: {
      title: 'Refinement Types, @newtype & Contracts',
      summary: 'Prove non-zero divisors, array bounds, and domain invariants at compile time with zero runtime cost.',
      lead: 'Attach logical conditions directly to types like { v: i64 | v > 0 }. Tsuzuri\'s built-in interval/difference solver checks them during compilation and erases the wrapper before codegen.',
      sections: [
        {
          id: 'refinement-and-newtype',
          title: 'Eliminating traps with { v: T | P } and @newtype',
          blocks: [
            { type: 'p', html: 'A transparent refinement type <code>{ v: i64 | v &gt; 0 }</code> proves to <code>@no_trap</code> that division cannot divide by zero. Adding <code>@newtype</code> creates a distinct nominal type (such as <code>Port</code>) with zero-overhead <code>make</code> / <code>get</code> and runtime boundary validation via <code>try_make</code>:' },
            { type: 'code', id: 'refine_safe_div' },
            {
              type: 'callout',
              tone: 'important',
              title: 'Static contracts vs dynamic contracts',
              html: '<p>Use <code>@refines</code> and <code>@returns</code> (verified statically by the compiler and <code>tsuzuri prove</code> with 0 runtime instructions) for invariants provable from callers, and <code>@requires</code> / <code>@ensures</code> for runtime checks controllable via <code>--contracts</code>.</p>',
            },
          ],
        },
      ],
    },

    collections: {
      title: 'Collections, Text & JSON',
      summary: 'Picking Array, Vec, List, Iter, Map, or HashMap — plus 1-line typed JSON serialization.',
      lead: 'Tsuzuri ships 12 collection modules, dual UTF-16 / UTF-8 text types, and RFC 8259 JSON serialization out of the box without third-party dependencies.',
      sections: [
        {
          id: 'choosing-containers',
          title: 'Quick container chooser & everyday Vec / Map',
          blocks: [
            {
              type: 'table',
              headers: ['Type', 'Strengths', 'Typical choice'],
              rows: [
                ['<code>[\'a]</code> (<code>Array</code>) / <code>[\'a; N]</code>', 'Contiguous memory, O(1) index, zero-copy slices, stack promotion for small fixed sizes', 'Default sequence, numeric kernels, slices'],
                ['<code>Vec&lt;\'a&gt;</code> / <code>SmallVec&lt;\'a, N&gt;</code>', 'Amortized O(1) append via <code>Vec.push</code> or functional <code>Vec.add</code>', 'Growable builders and buffers'],
                ['<code>Map&lt;\'k, \'v&gt;</code> / <code>Set&lt;\'a&gt;</code>', 'Immutable sorted chunk tree (<code>Ord</code> keys)', 'Deterministic ordered maps & functional updates'],
                ['<code>HashMap&lt;\'k, \'v&gt;</code> / <code>HashSet&lt;\'a&gt;</code>', 'Insertion-ordered open-addressing table (<code>Hash + Eq</code>)', 'High-throughput key lookups'],
                ['<code>Iter</code> / <code>Seq&lt;\'a&gt;</code>', 'Zero-allocation monomorphized stack iterators / lazy generators', ' allocation-free chained transformations'],
              ],
            },
            { type: 'code', id: 'coll_vec_map' },
          ],
        },
        {
          id: 'typed-json',
          title: 'Zero-boilerplate JSON with deriving (Encode, Decode)',
          blocks: [
            { type: 'p', html: 'Add <code>deriving (Encode, Decode)</code> to your domain records and unions to serialize and validate UTF-8 JSON with exact byte-offset error reporting:' },
            { type: 'code', id: 'coll_json' },
          ],
        },
      ],
    },

    numerics: {
      title: 'Exact Money, Matrices & Parallel Data',
      summary: 'Decimal fixed-point, exact rationals, multidimensional tensors, and deterministic multi-core Parallel.',
      lead: 'Avoid binary floating-point rounding surprises in financial math with fix64<S>, d64, and r64 — and scale numeric workloads across CPU cores deterministically.',
      sections: [
        {
          id: 'exact-and-parallel',
          title: 'Fixed-point money, rational fractions, and Parallel',
          blocks: [
            { type: 'p', html: '<code>fix64&lt;2&gt;</code> stores base-10 scaled integers exactly, <code>Rational</code> keeps reduced numerator/denominator fractions, and <code>Parallel</code> splits array workloads across cores with hardware-independent chunk boundaries:' },
            { type: 'code', id: 'num_exact_money' },
            { type: 'p', html: 'For scientific computing and ML pipelines, the standard library also includes <code>Matrix</code>, zero-copy <code>MatrixView</code>, N-dimensional <code>Tensor</code>, portable <code>Linalg</code> (SVD, QR, Cholesky, <code>einsum</code>), <code>Fft</code>, <code>Polynomial</code>, <code>RandomTensor</code>, and <code>TensorCodec</code> (<code>.npy</code> / <code>.npz</code> / Safetensors).' },
          ],
        },
      ],
    },

    concurrency: {
      title: 'tzroutine, Channels & select',
      summary: 'Lightweight M:N routines, compile-time Send/Sync race prevention, and fair multi-channel waiting.',
      lead: 'Spawn thousands of lightweight tzroutines without async/await function coloring — while the type checker blocks data races before execution.',
      sections: [
        {
          id: 'routines-and-select',
          title: 'Structured boundary waiting & fair select',
          blocks: [
            { type: 'p', html: 'Unlike detached threads that vanish when <code>main</code> exits, every <code>main</code>, <code>export def</code>, and <code>test</code> boundary automatically waits for its spawned <code>tzroutine</code> children. Captured variables must satisfy <code>Send</code> (rejecting non-thread-safe <code>Rc</code> or raw borrows with <code>E1013</code>), and <code>select</code> multiplexes channel sends and receives cleanly:' },
            { type: 'code', id: 'conc_select' },
          ],
        },
      ],
    },

    packages: {
      title: 'Packages, Native FFI & WebAssembly',
      summary: 'Capability-sandboxed Tsuzuri.toml packages, zero-wrapper C ABI / Objective-C, and wasm32 builds.',
      lead: 'Compile one codebase into standalone executables across 5 desktop/server hosts, C-callable shared libraries, signed macOS .app bundles, or WebAssembly.',
      sections: [
        {
          id: 'capabilities-and-targets',
          title: 'Capability permissions & multi-target outputs',
          blocks: [
            { type: 'p', html: '<code>Tsuzuri.toml</code> declares explicit host capabilities (<code>stdio</code>, <code>fs</code>, <code>net</code>, <code>process</code>, <code>env</code>, <code>time</code>, <code>random</code>, <code>ffi</code>, <code>gpu</code>) so dependency upgrades cannot silently gain new OS privileges:' },
            { type: 'code', id: 'pkg_toml' },
            { type: 'p', html: 'Mark C-compatible structs with <code>@c_layout</code> and entry functions with <code>export def</code> to expose them across C ABI and WebAssembly, then generate headers or JS bindings directly from the compiler:' },
            { type: 'code', id: 'pkg_export_wasm' },
            { type: 'code', id: 'pkg_build_cmds' },
          ],
        },
      ],
    },

    kg: {
      title: 'Knowledge Graph & MCP Server',
      summary: 'Give AI coding agents exact compiler facts in ~90 tokens instead of burning thousands on grep.',
      lead: 'Every tsuzuri check or tsuzuri test automatically updates target/tz/kg — letting humans and AI query verified types, ownership modes, callers, and affected tests in one call.',
      sections: [
        {
          id: 'token-savings',
          title: 'Why compiler facts beat text search for AI',
          blocks: [
            { type: 'diagram', id: 'kg_tokens', caption: 'Measured across 37 coding tasks: tsuzuri kg cuts token consumption by up to 28.4x compared with ±40-line grep windows.' },
            { type: 'p', html: 'Instead of reading whole files to guess whether an argument is copied, borrowed, or moved, <code>tsuzuri kg show</code> returns exact compiler-verified facts:' },
            { type: 'code', id: 'kg_show_out' },
          ],
        },
        {
          id: 'impact-and-mcp',
          title: 'Git-diff impact testing & 12-tool MCP setup',
          blocks: [
            { type: 'p', html: 'Trace transitive callers from your working tree diff, run only impacted tests, or connect <code>tsuzuri mcp</code> directly to Claude Code, Cursor, or VS Code:' },
            { type: 'code', id: 'kg_impact_cmds' },
            { type: 'code', id: 'kg_mcp_json' },
          ],
        },
      ],
    },

    testing: {
      title: 'Unit Tests, Property Shrinking & Bench',
      summary: 'Inline test blocks, deterministic counterexample shrinking with Gen, Alloc checks, and Bench.',
      lead: 'Keep fast unit tests and randomized property tests right next to the functions they protect — with zero external test runner configuration.',
      sections: [
        {
          id: 'unit-and-gen',
          title: 'Combining example assertions and Gen.for_all',
          blocks: [
            { type: 'p', html: '<code>Gen.for_all</code> runs 100 deterministic PCG cases by default. When a property returns <code>false</code>, Tsuzuri automatically shrinks the choice stream to report a minimal counterexample along with the exact seed:' },
            { type: 'code', id: 'test_unit_prop' },
            {
              type: 'callout',
              tone: 'tip',
              title: 'Measure allocations and speed with the same binary',
              html: '<p>Use the <code>Alloc</code> module with the counting allocator to assert zero unexpected heap allocations in hot paths, and run <code>tsuzuri bench</code> with <code>Bench</code> blocks for auto-calibrated microbenchmarks.</p>',
            },
          ],
        },
      ],
    },

    'from-others': {
      title: 'Coming from Rust, F#, or Go',
      summary: 'Translate your existing instincts to Tsuzuri\'s inferred borrows, curried pipelines, and tzroutines.',
      lead: 'Tsuzuri blends Rust\'s GC-free ownership, ML/F#\'s curried algebraic expressions, and Go\'s ergonomic M:N concurrency — while removing each ecosystem\'s sharpest daily friction.',
      sections: [
        {
          id: 'comparison-matrix',
          title: 'Concept translation at a glance',
          blocks: [
            {
              type: 'table',
              headers: ['Topic', 'Rust / F# / Go habit', 'In Tsuzuri'],
              rows: [
                ['Read-only arguments', 'Rust requires <code>&amp;x</code> at definition and call site', 'Unannotated <code>def</code> args borrow automatically; pass <code>nums</code> directly.'],
                ['Ownership transfer', 'Rust moves by default unless <code>&amp;</code> is written', 'Write <code>own T</code> in the signature when a function consumes a value.'],
                ['Pipeline order', 'Rust chains <code>.iter().map()...</code>; std functions vary', 'All 107 modules put the subject last for uniform <code>|&gt;</code> and <code>&gt;&gt;</code>.'],
                ['Error propagation', 'Rust <code>?</code>; F# <code>let!</code>; Go <code>if err != nil</code>', 'Explicit <code>Result&lt;\'ok, \'err&gt;</code> flattened via <code>Result { let! x = ... }</code>.'],
                ['Concurrency', 'Rust <code>async</code> runtimes; Go detached <code>go f()</code>', '<code>tzroutine { ... }</code> with structured boundary waiting + <code>Send</code> checks + <code>select</code>.'],
                ['Numeric conversions', 'C/Go vary; F# <code>int64 x</code>; Rust <code>x as i64</code>', 'Zero implicit widening; always explicit <code>x as i64</code>.'],
              ],
            },
            { type: 'code', id: 'compare_tz_pipeline' },
          ],
        },
      ],
    },

    'cheat-syntax': {
      title: 'Cheat Sheet: Operators, Modifiers & @',
      summary: 'Fast lookup for pipe, slice, end-index, function modifiers, parameter modes, and @ attributes.',
      lead: 'Bookmark this page when reading unfamiliar symbols or annotations in Tsuzuri source files.',
      sections: [
        {
          id: 'operators-table',
          title: 'Key operators & indexing forms',
          blocks: [
            {
              type: 'table',
              headers: ['Syntax', 'Meaning', 'Example'],
              rows: [
                ['<code>x |&gt; f</code>', 'Pass <code>x</code> as the next argument to <code>f</code>', '<code>items |&gt; Array.map double</code>'],
                ['<code>f &gt;&gt; g</code> / <code>f &lt;&lt; g</code>', 'Forward / backward function composition', '<code>String.trim &gt;&gt; String.upper</code>'],
                ['<code>xs[^0]</code>, <code>xs[^1]</code>', 'End-relative index (<code>^0</code> = last element)', '<code>let last = prices[^0]</code>'],
                ['<code>ref xs[a ..&lt; b]</code>', 'Zero-copy half-open shared slice <code>[a, b)</code>', '<code>ref items[1 ..&lt; ^0]</code>'],
                ['<code>ref xs[a ..= b]</code>', 'Zero-copy inclusive shared slice <code>[a, b]</code>', '<code>ref items[0 ..= 3]</code>'],
                ['<code>x as T</code>', 'Explicit numeric / bit conversion', '<code>(count as i64) * 100</code>'],
                ['<code>:? T as v</code>', 'Anonymous union / dyn type-test pattern', '<code>| :? string as s -&gt; s</code>'],
              ],
            },
          ],
        },
        {
          id: 'modifiers-and-attrs',
          title: 'Declaration modifiers & frequent @ attributes',
          blocks: [
            {
              type: 'table',
              headers: ['Modifier / Attribute', 'Where', 'Effect'],
              rows: [
                ['<code>pure def</code>', 'Function / class method', 'Compile-time guarantee of zero I/O, FFI, clocks, randomness, or shared mutation.'],
                ['<code>io def</code>', 'Function', 'Marks direct host I/O execution; non-<code>io</code> callers must use <code>IO { ... }</code> (<code>E1029</code>).'],
                ['<code>const def</code>', 'Function', 'Evaluated at compile time inside <code>const</code> and fixed-array lengths <code>[T; N]</code>.'],
                ['<code>own T</code> / <code>mut T</code> / <code>ref T</code>', 'Parameters & refs', 'Move ownership / exclusive mutable borrow / shared read-only borrow.'],
                ['<code>@newtype</code>', '<code>type Name = ...</code>', 'Zero-cost nominal wrapper generating <code>make</code>, <code>try_make</code>, <code>get</code>, <code>get_ref</code>.'],
                ['<code>@refines P</code> / <code>@returns \\r -&gt; Q</code>', 'Function', 'Static compile-time precondition & postcondition (0 runtime instructions).'],
                ['<code>@requires P</code> / <code>@ensures \\r -&gt; Q</code>', 'Function', 'Runtime design-by-contract assertions controlled by <code>--contracts</code>.'],
                ['<code>@no_alloc</code> / <code>@no_trap</code>', 'Function', 'Statically verifies zero heap allocations or zero runtime trap sites.'],
                ['<code>@c_layout</code> / <code>@opaque</code>', '<code>record</code> / <code>union</code>', 'C ABI field layout compatibility / hides internal fields across package boundary.'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-cli': {
      title: 'Cheat Sheet: CLI & Error Codes',
      summary: 'Which tsuzuri subcommand to run and how to resolve the most common E1xxx / W1xxx diagnostics.',
      lead: 'Use tsuzuri explain E1012 in your terminal at any time to inspect full diagnostic documentation offline.',
      sections: [
        {
          id: 'cli-commands',
          title: 'Essential tsuzuri CLI subcommands',
          blocks: [
            {
              type: 'table',
              headers: ['Command', 'Purpose'],
              rows: [
                ['<code>tsuzuri new &lt;dir&gt;</code>', 'Scaffold a project with <code>Main.tz</code>, <code>Tsuzuri.toml</code>, <code>AGENTS.md</code>, and <code>llms.txt</code>.'],
                ['<code>tsuzuri check [path]</code>', 'Type, ownership, effect, and contract check without codegen; updates <code>target/tz/kg</code>.'],
                ['<code>tsuzuri run [path]</code> / <code>build</code>', 'Execute immediately or emit a native executable, shared library, <code>.app</code>, or <code>.wasm</code>.'],
                ['<code>tsuzuri test [--affected]</code>', 'Run inline unit/property tests (optionally narrowed via Knowledge Graph diff).'],
                ['<code>tsuzuri fmt [--check]</code>', 'Format source code canonically.'],
                ['<code>tsuzuri kg &lt;query&gt;</code> / <code>mcp</code>', 'Query symbol facts, callers, impact, Mermaid diagrams, or start the 12-tool MCP server.'],
                ['<code>tsuzuri prove</code>', 'Report static verification status of refinement types and <code>@no_trap</code> contracts.'],
                ['<code>tsuzuri explain &lt;code&gt;</code> / <code>guide</code>', 'Show offline error catalog explanations or built-in language guides.'],
              ],
            },
          ],
        },
        {
          id: 'common-diagnostics',
          title: 'Common diagnostics & quick fixes',
          blocks: [
            {
              type: 'table',
              headers: ['Code', 'What triggered it', 'Typical fix'],
              rows: [
                ['<code>E1003</code>', 'Type mismatch or unproven refinement constraint', 'Add an explicit <code>as</code> cast, align branch return types, or narrow with <code>if</code> / <code>try_make</code>.'],
                ['<code>E1005</code>', 'Missing type-class instance (e.g. non-<code>Copy</code> capture in lambda)', 'Add <code>deriving (...)</code>, borrow elements with <code>Array.fold</code>, or use <code>Owned.function</code>.'],
                ['<code>E1012</code>', 'Use of moved or partially moved value', 'Borrow the argument (remove <code>own</code> or pass <code>ref x</code>), or move it on its final use.'],
                ['<code>E1013</code>', 'Borrow conflict, escaping reference, or non-<code>Send</code> capture in <code>tzroutine</code>', 'Shorten the borrow scope, or share state across routines with <code>Arc</code> / <code>Channel</code>.'],
                ['<code>E1021</code>', 'Non-exhaustive <code>match</code> expression', 'Handle every union variant reported in the diagnostic message.'],
                ['<code>E1029</code>', 'Effect violation inside <code>pure def</code> or calling <code>io def</code> from non-<code>io</code>', 'Mark the caller <code>io def</code>, wrap deferred actions in <code>IO { ... }</code>, or move I/O out of <code>pure def</code>.'],
                ['<code>W1006</code> / <code>W1016</code>', 'Implicit deep copy / quadratic loop pattern (<code>--warn perf</code>)', 'Borrow with <code>ref</code> or accumulate into <code>Vec</code> instead of repeated array concatenation.'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-stdlib': {
      title: 'Cheat Sheet: Standard Library Map',
      summary: 'Browse every Tsuzuri standard library module by category and jump straight to its full API spec.',
      lead: 'All standard modules follow the subject-last pipeline rule (except two-operand math functions like Int.min). Click any module chip below to open its complete specification page.',
      sections: [
        {
          id: 'all-modules',
          title: 'Categorized Standard Library Directory',
          blocks: [
            { type: 'stdlibMap' },
          ],
        },
      ],
    },
  },
};

globalThis.TSUZURI_GUIDE_LANGS.ja = {
  ui: {
    metaTitle: 'Tsuzuri（綴り）ドキュメント — ビジュアルハンドブック＆公式言語リファレンス',
    metaDesc: '関数型プログラミング言語 Tsuzuri のビジュアルガイド、早見表、および全 152 ページの公式言語・標準ライブラリリファレンスです。',
    skipLink: '本文へスキップ',
    langSelectAria: '表示言語を選択',
    themeToggleAria: 'カラーテーマを切り替え',
    mobileNavAria: '章またはリファレンスページを選択',
    mobileSearchAria: '検索欄を開閉',
    searchPlaceholder: 'ガイド・標準モジュール・CLI・E1012 を検索...',
    shortcutsBtn: 'キー操作',
    keysTitle: 'キーボード操作一覧',
    keyNext: '次のページ',
    keyPrev: '前のページ',
    keyHNext: '次の見出し',
    keyHPrev: '前の見出し',
    keyHome: '目次へ戻る',
    keySearch: '検索欄へ移動',
    keyHelp: 'この一覧を開く／閉じる',
    keyImeNote: '検索欄への入力中や日本語 IME の変換中は、1 文字ショートカットは動作しません。',
    keysClose: '閉じる',
    guideTab: 'ガイド (18)',
    refTab: 'リファレンス ({{refCount}})',
    toc: '目次',
    recommended: 'おすすめ',
    copy: 'コピー',
    copied: 'コピー済み',
    runVerified: 'tsuzuri run (-O0 / -O3)',
    testVerified: 'tsuzuri test 検証済み',
    checkVerified: 'tsuzuri check 検証済み',
    deepRefTitle: '対応する詳細仕様ページ',
    viewSourceMd: 'GitHub で Markdown を表示',
    prevPage: '前のページ',
    nextPage: '次のページ',
    guideBadge: 'ガイド',
    refBadge: '仕様',
    searchStatus: '{{count}} 件一致',
    searchEmpty: '該当する章・モジュール・診断コードが見つかりません。',
    refLangNotice: '',
    refPairedGuide: '対応するビジュアルガイド章を読む',
    footLangSite: 'Tsuzuri 紹介サイト',
    footReleases: '配布物一覧',
    footVscode: 'VS Code 拡張',
  },

  refLabels: {
    part0: '総合目次',
    part1: '第1部 · 言語の概要と設計思想',
    part2: '第2部 · 字句構造・リテラル・文字列',
    part3: '第3部 · 値・式・関数・制御構造',
    part4: '第4部 · 型システム',
    part5: '第5部 · 所有権とメモリ管理',
    part6: '第6部 · モジュール・パッケージ',
    part7: '第7部 · 並行処理と遅延評価',
    part8: '第8部 · 標準ライブラリリファレンス',
    part9: '第9部 · コンパイラとツールチェーン',
    groups: {
      'ref-index': '総合目次',
      'stdlib-conventions': '共通規約',
      'stdlib-core': 'コア・エラー・デバッグ',
      'stdlib-collections': 'コレクション',
      'stdlib-text': 'テキスト・正規表現',
      'stdlib-numeric': '数値・行列・テンソル・SIMD',
      'stdlib-memory': 'スマートポインタ・FFI 補助',
      'stdlib-sync': 'チャネル・同期・データ並列',
      'stdlib-sys': '入出力・OS・ネットワーク',
      'stdlib-encoding': 'JSON・CBOR・バイト符号化',
      'stdlib-testing': 'テスト・性質検証・ベンチマーク',
      'compiler-cli': 'CLI・ビルド設定・ターゲット',
      'compiler-diag': '診断・デバッグ・互換性ポリシー',
      'compiler-interop': 'C ABI・Objective-C・WASM',
      'compiler-kg': '知識グラフ・MCP サーバー',
    },
  },

  home: {
    title: 'Tsuzuri ハンドブック＆リファレンス',
    topNote: 'Compiler v{{compilerVersion}} · Apache-2.0',
    topLangLink: 'Tsuzuri 公式紹介サイト',
    topRepoLink: 'GitHub (tsuzuri-docs)',
    headline: '堅牢で高速なコードを、人間と AI が迷わず綴り合うためのビジュアルガイド・早見表・公式言語リファレンスです。',
    intro: 'Tsuzuri はカリー化された関数型パイプライン、GC に依存しない単一所有権、およびコンパイラ内蔵の Knowledge Graph を備えています。まずは全 18 章のビジュアルガイドで全体像を掴み、厳密な API や診断仕様は全 {{refCount}} ページのリファレンスから直接参照できます。',
    pills: [
      '全 18 章ビジュアルガイド · 5 言語対応',
      '全 {{refCount}} ページ詳細仕様 · {{stdlibModules}} 標準モジュール',
      'GC なし · 呼び出し側の借用を自動推論',
      'Knowledge Graph & MCP 標準搭載',
    ],
    verifiedTitle: 'すべてのコード例をコンパイラで機械検証:',
    verifiedBody: '本ハンドブックおよび全 {{refCount}} ページのリファレンスに掲載されている実行可能な Tsuzuri コード例は、すべて tsuzuri check による型・所有権検査、-O0 / -O3 での実行結果一致、および tsuzuri test を通過しています。',
    tracks: [
      {
        title: 'はじめて Tsuzuri に触れる',
        steps: [
          { label: '3 分で動かす最初のプロジェクト', href: '#quickstart' },
          { label: 'record・union・match の図解', href: '#shapes' },
          { label: 'カリー化関数と |> パイプライン', href: '#pipelines' },
          { label: '所有権と & 不要の借用ルール', href: '#ownership' },
        ],
      },
      {
        title: 'AI と共同で開発する',
        steps: [
          { label: 'Knowledge Graph と MCP サーバー', href: '#kg' },
          { label: '単体テストと Gen プロパティ検証', href: '#testing' },
          { label: 'リファインメント型と @newtype', href: '#refinement' },
        ],
      },
      {
        title: 'Rust・F#・Go 経験者向け',
        steps: [
          { label: '他言語からの考え方・構文対照表', href: '#from-others' },
          { label: 'Maybe・Result と平坦な let!', href: '#errors' },
          { label: 'tzroutine・チャネル・select', href: '#concurrency' },
        ],
      },
      {
        title: '記号・エラー・API をすぐ調べる',
        steps: [
          { label: '演算子・修飾子・@ 属性の早見表', href: '#cheat-syntax' },
          { label: 'CLI サブコマンドと頻出エラー対処', href: '#cheat-cli' },
          { label: '全 107 標準ライブラリモジュール地図', href: '#cheat-stdlib' },
        ],
      },
    ],
    refSectionTitle: '公式言語仕様・標準ライブラリ詳細リファレンス（全 {{refCount}} ページ）',
    refSectionDesc: 'Tsuzuri v{{compilerVersion}} のコンパイラ実装・公開標準関数・診断カタログと機械的に同期された完全仕様です。',
  },

  parts: {
    start: { title: 'まず動かす', desc: '最初のプロジェクトを作成して実行・テストする' },
    model: { title: '値・型・パイプライン', desc: 'データの形を定義して式で組み立てる' },
    memory: { title: '所有権と静的保証', desc: 'GC なしでメモリ安全性と値の範囲を保証する' },
    batteries: { title: '標準機能・並行処理・連携', desc: 'コレクション・厳密数値・tzroutine・WASM' },
    ai: { title: '人間 × AI とテスト検証', desc: 'Knowledge Graph・MCP・反例の自動縮小' },
    cheats: { title: '言語比較・早見表', desc: '読み書きやエラー解決で迷ったときの索引' },
  },

  chapters: {
    quickstart: {
      title: '3 分で動かす最初のプロジェクト',
      summary: 'プロジェクトを作成し、出納データの集計と 4 行のインライン単体テストを実行します。',
      lead: '構文規則をすべて暗記する前に、小さな出納集計プログラムを動かして「書く・実行する・同じファイルでテストする」流れを体験します。',
      sections: [
        {
          id: 'install-run',
          title: '1. プロジェクトを作成して実行する',
          blocks: [
            { type: 'p', html: 'VS Code 拡張機能（<code>tmidorikawa.tsuzuri</code>）を導入するか、OS 向けの単体 CLI アーカイブを展開するとすぐに使い始められます。<code>tsuzuri new</code> を実行すると、<code>Main.tz</code>・<code>Tsuzuri.toml</code> に加えて AI エージェント向けの <code>AGENTS.md</code> と <code>llms.txt</code> も自動生成されます。' },
            { type: 'code', id: 'quickstart_cli' },
            {
              type: 'table',
              headers: ['コマンド', '主な用途'],
              rows: [
                ['<code>tsuzuri check</code>', 'コード生成を行わずに型・網羅性・副作用・所有権を高速検査します（Knowledge Graph も同時に更新されます）。'],
                ['<code>tsuzuri run Main.tz</code>', 'コンパイルして即座に実行します。'],
                ['<code>tsuzuri test</code>', 'ソース内のすべての <code>test "..."</code> ブロックを検出して実行します。'],
                ['<code>tsuzuri fmt</code>', '構文木に基づいてソースコードを標準スタイルへ整形します。'],
              ],
            },
          ],
        },
        {
          id: 'ledger-example',
          title: '2. 出納集計と単体テストを 1 ファイルに書く',
          blocks: [
            { type: 'p', html: '<code>Main.tz</code> を次のコードに書き換えて <code>tsuzuri run Main.tz</code> と <code>tsuzuri test</code> を実行してみましょう。<code>record</code> で項目を定義し、<code>|&gt;</code> パイプラインで精算済み金額を集計しています。' },
            { type: 'code', id: 'quickstart_ledger' },
            {
              type: 'callout',
              tone: 'tip',
              title: '最初のコードで確認できる 3 つの特徴',
              html: '<p>1. <code>ref [Entry]</code> は配列を複製せずに共有借用します。呼び出し側は <code>&amp;</code> を書かずに <code>paid_total ledger</code> とそのまま渡せます。<br>2. <code>pure def</code> を付けた関数では、入出力や外部状態の書き換えがコンパイル時に禁止されます。<br>3. <code>test "..."</code> を関数のすぐ下に並べて記述でき、本番バイナリのビルド時には自動で除外されます。</p>',
            },
          ],
        },
      ],
    },

    tour: {
      title: '少ない暗黙ルールとファイルの役割',
      summary: 'null の排除、as による明示的キャスト、pure def と io def の分離、3 種類の拡張子を整理します。',
      lead: '暗黙の型変換や隠れた副作用を減らすことで、人間がレビューするときも AI が修正するときも、シグネチャから動作が一意に読み取れる設計になっています。',
      sections: [
        {
          id: 'no-coercion',
          title: '数値の型変換は常に as で明示する',
          blocks: [
            { type: 'p', html: 'Tsuzuri では異なる数値型どうしの暗黙変換は一切行われません。型注釈のない整数リテラルは周囲から型が定まらない場合に <code>i32</code> へ推論され、<code>i32</code> と <code>i64</code> や <code>f64</code> を組み合わせる箇所では <code>as</code> 演算子で明示的に変換します。' },
            { type: 'code', id: 'tour_explicit' },
          ],
        },
        {
          id: 'effects-boundary',
          title: 'pure def と io def で副作用の境界を明示する',
          blocks: [
            { type: 'p', html: '<code>let</code> 束縛は既定で不変です。<code>pure def</code> は入出力・時刻・乱数・外部関数呼び出しを持たない純粋関数を表し、<code>io def</code> は直接入出力を実行する関数を表します。非 <code>io</code> 関数から誤って <code>io def</code> を呼ぶとコンパイルエラー <code>E1029</code> で検出されます。' },
            { type: 'code', id: 'tour_effects' },
          ],
        },
        {
          id: 'three-extensions',
          title: '1 ファイル = 1 モジュールと 3 つの拡張子',
          blocks: [
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '.tz', title: '型・関数・単体テスト', body: 'record / union、関数定義、instance 実装、エントリポイント、インライン test を記述する通常モジュールです。', tone: 'accent' },
                { tag: '.tt', title: '型クラス宣言', body: '複数の型に共通するインターフェース（class）を宣言します。単相化により実行時オーバーヘッド 0 で解決されます。' },
                { tag: '.tc', title: 'コンピュテーションビルダ', body: 'let! や return を使う独自の計算ブロック構文を定義するモジュールです。' },
              ],
            },
          ],
        },
      ],
    },

    shapes: {
      title: 'record・union・match で形を作る',
      summary: '「全部まとめて持つ record」と「どれか 1 つを表す union」、網羅性検査、匿名共用体を図解します。',
      lead: 'null や -1 のような特殊な値に頼らず、データの形そのものを record と判別共用体（union）で表すことで、分岐の書き忘れを実行前にコンパイラが検出します。',
      sections: [
        {
          id: 'record-vs-union',
          title: 'record は「全フィールドの組」、union は「どれか 1 ケース」',
          blocks: [
            { type: 'diagram', id: 'record_vs_union', caption: 'record は名前付きフィールドをすべて保持し、union は宣言されたバリアントのうち常に 1 つだけを保持します。' },
            { type: 'p', html: '<code>{ origin with x = 14 }</code> の更新構文を使うと元の値を書き換えずに新しいレコードを作れます。<code>union</code> を <code>match</code> 式で分解する際、1 つでもケースが漏れていると不足パターンの具体例付きで <code>E1021</code> が報告されます。' },
            { type: 'code', id: 'shapes_area' },
          ],
        },
        {
          id: 'anonymous-unions',
          title: '事前宣言なしで複数の型を束ねる匿名共用体 (A | B)',
          blocks: [
            { type: 'p', html: '専用の <code>union</code> 型を宣言するほどではない箇所（整数 ID または文字列タグを受け取る関数や JSON フィールドなど）では、<code>(i64 | string)</code> と直接記述し、型テストパターン <code>:? 型 as 変数</code> で分岐できます。' },
            { type: 'code', id: 'shapes_anon_union' },
          ],
        },
      ],
    },

    pipelines: {
      title: 'カリー化関数と |> パイプライン',
      summary: '全 107 標準モジュールで統一された「処理対象が末尾引数」の規則と、^0 末尾添字・スライスを解説します。',
      lead: 'すべての関数がカリー化されており、標準ライブラリ全体で「操作対象のコンテナを最後の引数に置く」規約が徹底されているため、引数順で迷わずにパイプラインをつなげられます。',
      sections: [
        {
          id: 'subject-last',
          title: '主語末尾規約による一貫したパイプライン合成',
          blocks: [
            { type: 'diagram', id: 'pipeline_flow', caption: '条件関数や設定値を先に渡し、主語となる配列・マップ・文字列を末尾に置くため、部分適用がそのまま |> と >> に噛み合います。' },
            { type: 'p', html: '<code>Array</code>・<code>Vec</code>・<code>Map</code>・<code>String</code>・<code>Iter</code> のどれを使っても、変換ステップを上から下へ同じ語順で記述できます。' },
            { type: 'code', id: 'pipelines_subject_last' },
          ],
        },
        {
          id: 'slices-caret',
          title: 'コピーなしのスライス参照と末尾相対インデックス ^k',
          blocks: [
            { type: 'p', html: '負のリテラル添字 <code>xs[-1]</code> は警告 <code>W1014</code> となり実行時にトラップします。末尾からの位置は <code>^0</code>（最後の要素）・<code>^1</code>（末尾から 2 番目）で表し、半開区間 <code>ref xs[a ..&lt; b]</code> や閉区間 <code>ref xs[a ..= b]</code> でゼロコピー参照します。' },
            { type: 'code', id: 'pipelines_slices' },
          ],
        },
      ],
    },

    errors: {
      title: 'Maybe・Result と平坦な let!',
      summary: 'ネストした match をコンピュテーション式で直線的なコードに整理し、失敗の扱いを型で明示します。',
      lead: 'Tsuzuri にはコールスタックを巻き戻す未検査例外がありません。失敗し得る処理は戻り値型に Maybe または Result を明記し、let! で平坦に連鎖させます。',
      sections: [
        {
          id: 'nested-vs-flat',
          title: '深い match のネストを Result { let! ... } で平坦にする',
          blocks: [
            {
              type: 'split',
              left: {
                tag: '手動のネスト分岐',
                title: '段階が増えるたびに右へ字下げされる',
                desc: 'Error をそのまま返す定型分岐が本来の計算を覆い隠します。',
                codeId: 'errors_nested',
              },
              right: {
                tag: 'Result { let! ... }',
                title: '失敗時は即座に短絡し、計算の本筋だけが残る',
                desc: '途中で Error が返ると後続をスキップし、成功時のみ次の行へ進みます。',
                codeId: 'errors_flat',
                tone: 'accent',
              },
            },
          ],
        },
        {
          id: 'when-to-use-what',
          title: '失敗の種類ごとの使い分け',
          blocks: [
            {
              type: 'table',
              headers: ['場面', '使う仕組み', '動作'],
              rows: [
                ['要素やキーが存在しない可能性がある', '<code>Maybe&lt;\'a&gt;</code>（<code>Map.get</code>・<code>try_make</code>）', '<code>Maybe { let! ... }</code> または <code>Maybe.or 既定値</code> で扱います。'],
                ['入出力・パース・検証が理由付きで失敗する', '<code>Result&lt;\'ok, \'err&gt;</code>', '<code>Result { let! ... }</code> で合成し、呼び出し側に処理を強制します。'],
                ['関数内の算術オーバーフローを値として捕捉したい', '<code>@checked</code> + <code>try ... with</code>', '対象関数内のオーバーフローを捕捉して <code>Result</code> 等へ変換します。'],
                ['配列の境界外添字・ゼロ除算などのプログラムバグ', '決定論的トラップ', '即座に停止します（リファインメント型でコンパイル時に除去可能です）。'],
              ],
            },
          ],
        },
      ],
    },

    typeclasses: {
      title: 'ジェネリックと型クラス (.tt)',
      summary: '\'a 型パラメータ、.tt ファイルによる型クラス宣言、8 種の自動実装 deriving、dyn の使い分けを解説します。',
      lead: '型変数は \'a のようにアポストロフィを付けて記述します。型クラスはコンパイル時の単相化によって直接呼び出しへ展開され、仮想関数テーブルのコストは発生しません。',
      sections: [
        {
          id: 'tt-and-instance',
          title: '.tt でのクラス宣言と .tz での instance 実装',
          blocks: [
            { type: 'p', html: '型クラスの宣言（<code>class</code>）は <code>.tt</code> ファイル、具体型への実装（<code>instance</code>）は <code>.tz</code> ファイルに分離します。重複・競合するインスタンスは読み込み順によらず <code>E1016</code> で拒否されます。' },
            { type: 'code', id: 'tc_decl' },
            { type: 'code', id: 'tc_use' },
          ],
        },
        {
          id: 'deriving-and-dyn',
          title: 'deriving による自動実装と明示的な dyn',
          blocks: [
            { type: 'p', html: '<code>record</code>・<code>union</code>・<code>@newtype</code> には <code>deriving (Eq, Ord, Hash, Display, Default, Arbitrary, Encode, Decode)</code> を指定して標準実装を自動実装できます。異なる具体型を 1 つの配列に混在させる必要がある場面に限り、<code>dyn クラス名</code> と <code>Dyn.of</code> で動的ディスパッチを明示します。' },
          ],
        },
      ],
    },

    ownership: {
      title: '所有権・借用と E1012 の直し方',
      summary: 'GC なしで自動解放される単一所有権の仕組み、3 通りの引数渡し、ムーブ後使用エラーの解消手順を解説します。',
      lead: 'すべてのヒープ値には常に 1 つの所有変数があり、スコープを抜けた瞬間に解放処理が挿入されます。通常の関数引数は既定で共有借用になるため、普段の呼び出しで & を書き並べる必要はありません。',
      sections: [
        {
          id: 'three-modes',
          title: '関数への値の渡し方は 3 通り',
          blocks: [
            { type: 'diagram', id: 'ownership_modes', caption: '1. 既定の共有借用（呼び出し側に所有権が残る）・2. own T（所有権を移動する）・3. mut T / ref mut T（排他的にインプレース更新する）' },
            { type: 'code', id: 'own_passing' },
          ],
        },
        {
          id: 'fixing-e1012',
          title: 'E1012（ムーブ済みの値の再利用）が出たときの対処法',
          blocks: [
            { type: 'p', html: '<code>string</code> や <code>Vec&lt;\'a&gt;</code> などの非 <code>Copy</code> 値を別変数へ代入したり <code>own</code> 引数へ渡したりすると所有権が移動し、元の変数を後から読むと <code>E1012</code> が報告されます。' },
            { type: 'code', id: 'own_move_diag' },
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '対処 1（最頻出）', title: '移動ではなく借用で渡す', body: '読み取るだけの関数の引数から own を外すか、ref を渡して呼び出し側に所有権を残します。', tone: 'ok' },
                { tag: '対処 2', title: '最後の使用箇所でムーブする', body: '長さ確認やログ出力などの借用操作を先に済ませ、最後に own 引数へ渡します。' },
                { tag: '対処 3', title: '明示複製または Rc / Arc', body: '独立した複製が要るなら strdup / Vec.clone、複数所有者で不変共有するなら Rc / Arc を選びます。' },
              ],
            },
          ],
        },
      ],
    },

    refinement: {
      title: 'リファインメント型・@newtype・コントラクト',
      summary: '非ゼロ除数・配列境界・ポート番号などの制約条件をコンパイル時に証明し、実行時コスト 0 で保証します。',
      lead: '{ v: i64 | v > 0 } のように値が満たす条件式を型に直接記述できます。コンパイラ内蔵ソルバーが検証した後に条件式は消去されるため、生成コードは基底型と同じメモリ表現になります。',
      sections: [
        {
          id: 'refinement-and-newtype',
          title: '{ v: T | P } とゼロコストのノミナル型 @newtype',
          blocks: [
            { type: 'p', html: '透過リファインメント型 <code>{ v: i64 | v &gt; 0 }</code> を使うと、ゼロ除算が起きないことを <code>@no_trap</code> 付きで静的に証明できます。さらに <code>@newtype</code> を付けると基底型と厳密に区別されるノミナル型が定義され、静的証明済みの <code>make</code> と外部入力検証用の <code>try_make</code> が自動生成されます。' },
            { type: 'code', id: 'refine_safe_div' },
            {
              type: 'callout',
              tone: 'important',
              title: '静的コントラクトと動的コントラクトの使い分け',
              html: '<p>呼び出し側からコンパイル時に証明できる事前・事後条件には実行時命令 0 の <code>@refines</code> / <code>@returns</code>（<code>tsuzuri prove</code> で一括確認）を使い、実行時検査として残したい条件には <code>--contracts</code> で制御できる <code>@requires</code> / <code>@ensures</code> を使います。</p>',
            },
          ],
        },
      ],
    },

    collections: {
      title: 'コレクション・文字列・1 行 JSON',
      summary: 'Array・Vec・Map・HashMap・Iter の選び分けと、deriving (Encode, Decode) による型安全な JSON 変換を扱います。',
      lead: '用途別の 12 コレクションモジュール、UTF-16 / UTF-8 文字列、および RFC 8259 準拠の JSON パーサ・シリアライザが外部パッケージなしで標準搭載されています。',
      sections: [
        {
          id: 'choosing-containers',
          title: '標準コレクションの選び分けと基本操作',
          blocks: [
            {
              type: 'table',
              headers: ['型', '特徴', '主な用途'],
              rows: [
                ['<code>[\'a]</code> (<code>Array</code>) / <code>[\'a; N]</code>', '連続メモリ・添字 O(1)・スライス参照・小定数長のスタック配置', '既定の配列走査・数値計算・スライス処理'],
                ['<code>Vec&lt;\'a&gt;</code> / <code>SmallVec&lt;\'a, N&gt;</code>', '<code>Vec.push</code>（インプレース）と <code>Vec.add</code>（非破壊的更新）の両対応', '要素数が動的に増減する作業バッファ'],
                ['<code>Map&lt;\'k, \'v&gt;</code> / <code>Set&lt;\'a&gt;</code>', '昇順チャンク木による不変コンテナ（<code>Ord</code> キー）', '順序付き連想マップ・集合演算'],
                ['<code>HashMap&lt;\'k, \'v&gt;</code> / <code>HashSet&lt;\'a&gt;</code>', '挿入順序を保つ高速ハッシュ表（<code>Hash + Eq</code>）', '大量キーの高速検索'],
                ['<code>Iter</code> / <code>Seq&lt;\'a&gt;</code>', 'ヒープ確保 0 の単相化イテレータ／遅延シーケンス', '中間配列を作らない変換パイプライン'],
              ],
            },
            { type: 'code', id: 'coll_vec_map' },
          ],
        },
        {
          id: 'typed-json',
          title: 'deriving (Encode, Decode) によるボイラープレートなしの JSON 変換',
          blocks: [
            { type: 'p', html: '<code>record</code> や <code>union</code> に <code>deriving (Encode, Decode)</code> を添えるだけで、厳密な型検証とバイト位置付きエラー報告を備えた UTF-8 JSON の相互変換が行えます。' },
            { type: 'code', id: 'coll_json' },
          ],
        },
      ],
    },

    numerics: {
      title: '正確な金額計算・行列/テンソル・データ並列',
      summary: '2 進丸め誤差のない fix64<S> / Rational と、コア数に依存せず決定論的に動く Parallel を紹介します。',
      lead: '会計・金額計算向けの 10 進固定小数点・10 進浮動小数点・既約有理数から、行列・テンソル・FFT・マルチコア並列計算までを標準ライブラリ単体でカバーします。',
      sections: [
        {
          id: 'exact-and-parallel',
          title: '固定小数点 fix64<S>・有理数 Rational・マルチコア Parallel',
          blocks: [
            { type: 'p', html: '<code>fix64&lt;2&gt;</code> は小数第 2 位までの 10 進値を整数表現で厳密に保持し、<code>Rational</code> は分数を約分形式で扱います。<code>Parallel</code> はハードウェアに依存しないチャンク境界で配列計算を並列化します。' },
            { type: 'code', id: 'num_exact_money' },
            { type: 'p', html: '科学技術計算・機械学習向けには、<code>Matrix</code>・ゼロコピーの <code>MatrixView</code>・任意次元 <code>Tensor</code>・<code>Linalg</code>（連立方程式・SVD・固有値・<code>einsum</code>）・<code>Fft</code>・<code>Polynomial</code>・<code>RandomTensor</code>・<code>TensorCodec</code>（<code>.npy</code> / <code>.npz</code> / Safetensors）が揃っています。' },
          ],
        },
      ],
    },

    concurrency: {
      title: 'tzroutine・チャネル・select',
      summary: 'M:N 軽量並行処理、Send/Sync によるコンパイル時のデータ競合防止、select 多重待機を解説します。',
      lead: 'async / await で関数を色分けすることなく直列コードのまま高並行処理を記述でき、スレッド間のデータ競合は Send / Sync 境界によって実行前に防止されます。',
      sections: [
        {
          id: 'routines-and-select',
          title: '構造化境界待機と select によるチャネル多重待機',
          blocks: [
            { type: 'p', html: '<code>main</code>・<code>export def</code>・<code>test</code> の各実行境界は、内部で起動したすべての <code>tzroutine</code> が完了するまで自動的に待機するため、<code>Drop</code> によるリソース解放が取りこぼされません。非スレッド安全な <code>Rc</code> や借用の捕捉は <code>E1013</code> で拒否され、複数チャネルの送受信や閉鎖検出は <code>select</code> 式で型安全に記述できます。' },
            { type: 'code', id: 'conc_select' },
          ],
        },
      ],
    },

    packages: {
      title: 'パッケージ権限・C ABI 連携・WebAssembly',
      summary: 'Tsuzuri.toml の [capabilities] 権限制御、C / Objective-C 連携、macOS .app、wasm32 出力をまとめます。',
      lead: '単一のコードベースから 5 環境向けネイティブ実行ファイル、C 互換共有ライブラリ、署名付き macOS .app バンドル、および WebAssembly を出力できます。',
      sections: [
        {
          id: 'capabilities-and-targets',
          title: 'パッケージ単位の権限宣言とマルチターゲット出力',
          blocks: [
            { type: 'p', html: '<code>Tsuzuri.toml</code> の <code>[capabilities]</code> でパッケージが使用できるホスト権限（<code>stdio</code>・<code>fs</code>・<code>net</code>・<code>process</code>・<code>ffi</code> 等）を明示するため、依存パッケージの更新時に意図しない OS 操作が増えるとコンパイル時に検出されます。' },
            { type: 'code', id: 'pkg_toml' },
            { type: 'p', html: '<code>@c_layout</code> レコードと <code>export def</code> を組み合わせると、C ヘッダ生成（<code>tsuzuri bindgen</code>）や WebAssembly 用 JS / TS バインディング生成（<code>--emit bindings-js</code>）をコンパイラ単体で行えます。' },
            { type: 'code', id: 'pkg_export_wasm' },
            { type: 'code', id: 'pkg_build_cmds' },
          ],
        },
      ],
    },

    kg: {
      title: 'Knowledge Graph と MCP サーバー',
      summary: 'grep の反復による AI トークン消費を抑え、コンパイラが検証した型・所有権・影響テストを 1 クエリで取得します。',
      lead: 'tsuzuri check や tsuzuri test の実行時に target/tz/kg が自動更新され、AI エージェントや開発者がシンボルの正確な型・所有権・呼び出し元・影響範囲を約 90 トークンで照会できます。',
      sections: [
        {
          id: 'token-savings',
          title: 'テキスト検索ではなくコンパイラの検証済み事実を渡す',
          blocks: [
            { type: 'diagram', id: 'kg_tokens', caption: '37 タスクの実測中央値: ±40 行の grep 検索と比較して、呼び出し元調査のトークン消費を 1 / 28.4 に削減します。' },
            { type: 'p', html: 'ファイルを丸ごと読み込んで引数の所有権や副作用を推測する代わりに、<code>tsuzuri kg show</code> 1 回で型・引数渡し規約（<code>copy</code> / <code>ref</code> / <code>own</code>）・副作用・関連テストを取得できます。' },
            { type: 'code', id: 'kg_show_out' },
          ],
        },
        {
          id: 'impact-and-mcp',
          title: 'Git 差分からの影響テスト抽出と MCP サーバー接続',
          blocks: [
            { type: 'p', html: '編集差分が影響するシンボルの追跡（<code>kg impact --git</code>）、影響テストのみの高速実行（<code>test --affected</code>）、および Claude Code・Cursor・VS Code への <code>tsuzuri mcp</code>（全 12 ツール）接続を標準で備えています。' },
            { type: 'code', id: 'kg_impact_cmds' },
            { type: 'code', id: 'kg_mcp_json' },
          ],
        },
      ],
    },

    testing: {
      title: '単体テスト・Gen プロパティ検証・Bench',
      summary: 'インライン test、最小反例を自動探索する Gen、ヒープ確保数を検査する Alloc、自動調整付き Bench を解説します。',
      lead: '外部のテストフレームワークを追加設定することなく、具体例のテストから乱数プロパティテスト・最小反例への自動縮小（シュリンク）・マイクロベンチマークまでを実行できます。',
      sections: [
        {
          id: 'unit-and-gen',
          title: '具体例テストと Gen.for_all による性質検証を組み合わせる',
          blocks: [
            { type: 'p', html: '<code>Gen.for_all</code> は決定論的擬似乱数（PCG）で既定 100 件の入力を生成して条件関数を検査し、<code>false</code> になるケースを見つけると選択列を自動縮小して最小に近い反例とシード値を報告します。' },
            { type: 'code', id: 'test_unit_prop' },
            {
              type: 'callout',
              tone: 'tip',
              title: 'ヒープ確保回数と実行速度も同じツールチェーンで検証',
              html: '<p><code>Alloc</code> モジュールを使うとホットパス内のヒープ確保回数・バイト数が 0 であることをテスト内で検証でき、<code>Bench</code> モジュールと <code>tsuzuri bench</code> で反復回数を自動調整（キャリブレーション）した計測を行えます。</p>',
            },
          ],
        },
      ],
    },

    'from-others': {
      title: 'Rust・F#・Go 経験者のための対照ガイド',
      summary: '& 不要の借用、主語末尾パイプライン、Result + let!、構造化 tzroutine など他言語との違いを一目で比較します。',
      lead: 'Rust の GC 非依存所有権、ML / F# のカリー化と代数的データ型、Go の軽量 M:N 並行処理の利点を組み合わせつつ、日常の記述ノイズを減らしています。',
      sections: [
        {
          id: 'comparison-matrix',
          title: '主要な設計と書き方の対照表',
          blocks: [
            {
              type: 'table',
              headers: ['項目', 'Rust / F# / Go での書き方', 'Tsuzuri での書き方'],
              rows: [
                ['読み取り専用の引数', 'Rust では定義側も呼び出し側も <code>&amp;x</code> を明記', '通常の <code>def</code> 引数は既定で共有借用となり、呼び出し側は変数名をそのまま渡します。'],
                ['所有権の移動', 'Rust では <code>&amp;</code> を付けないと既定でムーブ', '所有権を受け取る引数に <code>own T</code> を明記します。'],
                ['パイプラインの引数順', 'Rust はメソッド連鎖、他言語の関数は引数順が不統一', '全 107 モジュールで処理対象を末尾引数に統一し、<code>|&gt;</code> と <code>&gt;&gt;</code> で合成します。'],
                ['エラー伝播', 'Rust の <code>?</code>、F# の <code>let!</code>、Go の <code>if err != nil</code>', '戻り値型に <code>Result</code> を明示し、<code>Result { let! x = ... }</code> で平坦に記述します。'],
                ['並行処理', 'Rust の <code>async</code> ランタイム、Go の切り離された <code>go f()</code>', '<code>tzroutine { ... }</code> が実行境界で自動待機され、<code>Send</code> 検査と <code>select</code> を備えます。'],
                ['数値型の変換', '暗黙変換または関数変換', '暗黙の拡大変換を行わず、常に <code>x as i64</code> で明示します。'],
              ],
            },
            { type: 'code', id: 'compare_tz_pipeline' },
          ],
        },
      ],
    },

    'cheat-syntax': {
      title: '早見表: 演算子・修飾子・@ 属性',
      summary: 'パイプライン、スライス、末尾添字 ^0、関数修飾子、引数渡しモード、主要な @ 属性を一覧で引けます。',
      lead: 'Tsuzuri のコードを読んでいて見慣れない記号や属性に出会ったときにすぐ確認できる早見表です。',
      sections: [
        {
          id: 'operators-table',
          title: '主要な演算子・スライス・パターン記法',
          blocks: [
            {
              type: 'table',
              headers: ['記法', '意味', '記述例'],
              rows: [
                ['<code>x |&gt; f</code>', '左辺の評価値を右辺の関数へ渡すパイプライン', '<code>items |&gt; Array.map double</code>'],
                ['<code>f &gt;&gt; g</code> / <code>f &lt;&lt; g</code>', '順方向／逆方向の関数合成', '<code>String.trim &gt;&gt; String.upper</code>'],
                ['<code>xs[^0]</code>, <code>xs[^1]</code>', '末尾からの相対インデックス（<code>^0</code> が末尾要素）', '<code>let last = prices[^0]</code>'],
                ['<code>ref xs[a ..&lt; b]</code>', '半開区間 <code>[a, b)</code> のゼロコピー共有スライス', '<code>ref items[1 ..&lt; ^0]</code>'],
                ['<code>ref xs[a ..= b]</code>', '閉区間 <code>[a, b]</code> のゼロコピー共有スライス', '<code>ref items[0 ..= 3]</code>'],
                ['<code>x as T</code>', '明示的な数値変換・ビット変換', '<code>(count as i64) * 100</code>'],
                ['<code>:? T as v</code>', '匿名共用体や <code>dyn</code> の型テストパターン', '<code>| :? string as s -&gt; s</code>'],
              ],
            },
          ],
        },
        {
          id: 'modifiers-and-attrs',
          title: '関数・引数修飾子と頻出 @ 属性',
          blocks: [
            {
              type: 'table',
              headers: ['修飾子 / 属性', '付与対象', '効果'],
              rows: [
                ['<code>pure def</code>', '関数・型クラスメソッド', '入出力・外部呼び出し・時計・乱数・共有状態変更がないことをコンパイル時に保証します。'],
                ['<code>io def</code>', '関数', '直接入出力を行う関数であることを宣言します（非 <code>io</code> からの直接呼び出しは <code>E1029</code>）。'],
                ['<code>const def</code>', '関数', '<code>const</code> 定数や固定長配列長 <code>[T; N]</code> の内部でコンパイル時評価を可能にします。'],
                ['<code>own T</code> / <code>mut T</code> / <code>ref T</code>', '引数・参照', '所有権の移動／排他借用による更新／読み取り専用の共有借用を表します。'],
                ['<code>@newtype</code>', '<code>type Name = ...</code>', '実行時コスト 0 のノミナル型を定義し、<code>make</code>・<code>try_make</code>・<code>get</code>・<code>get_ref</code> を生成します。'],
                ['<code>@refines P</code> / <code>@returns \\r -&gt; Q</code>', '関数', 'コンパイル時に証明・消去される静的コントラクト（実行時命令 0）。'],
                ['<code>@requires P</code> / <code>@ensures \\r -&gt; Q</code>', '関数', '<code>--contracts</code> オプションで制御される実行時コントラクト検査。'],
                ['<code>@no_alloc</code> / <code>@no_trap</code>', '関数', 'ヒープ確保が 0 回であること／トラップ箇所が 0 個であることを静的にエフェクト検証します。'],
                ['<code>@c_layout</code> / <code>@opaque</code>', '<code>record</code> / <code>union</code>', 'C ABI 互換レイアウトを固定／パッケージ外へ内部構造を非公開にします。'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-cli': {
      title: '早見表: CLI サブコマンドと診断コード',
      summary: '普段使う tsuzuri コマンドの選び分けと、頻出エラー・警告コード（E1003〜W1016）の解決方法をまとめます。',
      lead: 'ターミナルで tsuzuri explain E1012 を実行すると、オフライン環境でも全診断コードの詳細解説と修正例を確認できます。',
      sections: [
        {
          id: 'cli-commands',
          title: '主要な tsuzuri サブコマンド',
          blocks: [
            {
              type: 'table',
              headers: ['コマンド', '役割'],
              rows: [
                ['<code>tsuzuri new &lt;dir&gt;</code>', '<code>Main.tz</code>・<code>Tsuzuri.toml</code>・<code>AGENTS.md</code>・<code>llms.txt</code> を備えた新規プロジェクトを作成します。'],
                ['<code>tsuzuri check [path]</code>', '型・所有権・エフェクト・コントラクトを高速検査し、<code>target/tz/kg</code> を更新します。'],
                ['<code>tsuzuri run [path]</code> / <code>build</code>', '即時実行、またはネイティブ実行ファイル・共有ライブラリ・<code>.app</code>・<code>.wasm</code> を出力します。'],
                ['<code>tsuzuri test [--affected]</code>', 'インライン単体テスト・プロパティテストを実行します（<code>--affected</code> で変更影響分のみ実行）。'],
                ['<code>tsuzuri fmt [--check]</code>', '構文木に基づいてソースコードを標準形式へ整形・検査します。'],
                ['<code>tsuzuri kg &lt;query&gt;</code> / <code>mcp</code>', 'シンボル仕様・呼び出し元・影響範囲・図表の取得、または MCP サーバーを起動します。'],
                ['<code>tsuzuri prove</code>', 'リファインメント型や <code>@no_trap</code> の静的証明状況を一覧出力します。'],
                ['<code>tsuzuri explain &lt;code&gt;</code> / <code>guide</code>', '診断コードの詳細説明や内蔵トピックガイドを表示します。'],
              ],
            },
          ],
        },
        {
          id: 'common-diagnostics',
          title: '頻出する診断コードと直し方',
          blocks: [
            {
              type: 'table',
              headers: ['コード', '発生原因', '主な解決方法'],
              rows: [
                ['<code>E1003</code>', '型の不一致、またはリファインメント条件の未証明', '<code>as</code> で明示キャストするか、<code>if</code> 分岐や <code>try_make</code> で値の範囲を絞り込みます。'],
                ['<code>E1005</code>', '型クラス制約の未実装（非 <code>Copy</code> 要素の複製やラムダ捕捉など）', '<code>deriving (...)</code> を追加するか、借用で走査する <code>Array.fold</code> や <code>Owned.function</code> を使います。'],
                ['<code>E1012</code>', 'ムーブ済み（所有権移動後）の変数の再利用', '呼び出し先の引数を借用にする（<code>own</code> を外す）か、最後の使用箇所でムーブします。'],
                ['<code>E1013</code>', '借用の競合・参照の脱出・<code>tzroutine</code> での非 <code>Send</code> 捕捉', '借用スコープを分けるか、並行共有には <code>Arc</code> や <code>Channel</code> を使用します。'],
                ['<code>E1021</code>', '<code>match</code> 式のパターン網羅漏れ', 'エラーメッセージに示された不足バリアントの分岐を追加します。'],
                ['<code>E1029</code>', '<code>pure def</code> 内での副作用、または非 <code>io</code> からの <code>io def</code> 呼び出し', '呼び出し側に <code>io def</code> を付けるか、<code>IO { ... }</code> で遅延アクションとして扱います。'],
                ['<code>W1006</code> / <code>W1016</code>', '暗黙のディープコピー／2 乗オーダーの反復追記（<code>--warn perf</code>）', '<code>ref</code> で借用するか、配列連結の反復を <code>Vec</code> への追加へ置き換えます。'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-stdlib': {
      title: '早見表: 標準ライブラリモジュール地図',
      summary: 'Tsuzuri の全標準ライブラリモジュールを用途カテゴリ別に一覧し、各 API 詳細ページへ直接移動できます。',
      lead: '数値の 2 項演算などを除き、標準ライブラリの全モジュールは「処理対象を最後の引数に置く」統一規則に従っています。モジュール名をクリックすると詳細リファレンスが開きます。',
      sections: [
        {
          id: 'all-modules',
          title: 'カテゴリ別 標準ライブラリモジュール一覧',
          blocks: [
            { type: 'stdlibMap' },
          ],
        },
      ],
    },
  },
};

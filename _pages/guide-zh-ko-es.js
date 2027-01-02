// Simplified Chinese (zh), Korean (ko), and Spanish (es) copy + 18-chapter Visual Handbook & Quick Reference.
(globalThis.TSUZURI_GUIDE_LANGS = globalThis.TSUZURI_GUIDE_LANGS || {});

globalThis.TSUZURI_GUIDE_LANGS.zh = {
  ui: {
    metaTitle: 'Tsuzuri（綴り）文档 — 可视化指南与官方语言参考手册',
    metaDesc: '函数式编程语言 Tsuzuri 的可视化指南、速查表与全部 152 页语言及标准库规范。',
    skipLink: '跳转到正文',
    langSelectAria: '选择显示语言',
    themeToggleAria: '切换配色主题',
    mobileNavAria: '选择章节或参考页面',
    mobileSearchAria: '展开或收起搜索框',
    searchPlaceholder: '搜索指南、标准库、CLI、E1012...',
    shortcutsBtn: '快捷键',
    keysTitle: '键盘快捷键',
    keyNext: '下一页',
    keyPrev: '上一页',
    keyHNext: '下一节标题',
    keyHPrev: '上一节标题',
    keyHome: '返回总目录',
    keySearch: '聚焦搜索框',
    keyHelp: '打开或关闭本窗口',
    keyImeNote: '在输入框内输入或使用中文输入法组合候选词时，单键快捷键会自动暂停。',
    keysClose: '关闭',
    guideTab: '指南 (18)',
    refTab: '完整规范 ({{refCount}})',
    toc: '目录',
    recommended: '推荐',
    copy: '复制',
    copied: '已复制',
    runVerified: 'tsuzuri run (-O0 / -O3)',
    testVerified: '已通过 tsuzuri test 验证',
    checkVerified: '已通过 tsuzuri check 验证',
    deepRefTitle: '对应的完整规范页面',
    viewSourceMd: '在 GitHub 查看 Markdown 源码',
    prevPage: '上一页',
    nextPage: '下一页',
    guideBadge: '指南',
    refBadge: '规范',
    searchStatus: '共 {{count}} 条匹配',
    searchEmpty: '未找到匹配的章节、模块或诊断代码。',
    refLangNotice: '完整 152 页详细规范正文目前以日语维护；左侧目录、实时搜索以及全部 18 章可视化指南均支持简体中文。',
    refPairedGuide: '阅读对应的可视化指南章节',
    footLangSite: 'Tsuzuri 主页',
    footReleases: '发行版下载',
    footVscode: 'VS Code 扩展',
  },

  refLabels: {
    part0: '总目录',
    part1: '第 1 部分 · 语言概览与设计理念',
    part2: '第 2 部分 · 词法、字面量与字符串',
    part3: '第 3 部分 · 值、表达式与函数',
    part4: '第 4 部分 · 类型系统',
    part5: '第 5 部分 · 所有权与内存管理',
    part6: '第 6 部分 · 模块与包管理',
    part7: '第 7 部分 · 并发与惰性求值',
    part8: '第 8 部分 · 标准库参考',
    part9: '第 9 部分 · 编译器与工具链',
    groups: {
      'ref-index': '参考总览',
      'stdlib-conventions': '参数顺序约定',
      'stdlib-core': '核心、错误与调试',
      'stdlib-collections': '集合容器',
      'stdlib-text': '文本与正则表达式',
      'stdlib-numeric': '数值、矩阵、张量与 SIMD',
      'stdlib-memory': '智能指针与 FFI 辅助',
      'stdlib-sync': '通道、同步与数据并行',
      'stdlib-sys': '输入输出、系统与网络',
      'stdlib-encoding': 'JSON、CBOR 与字节编码',
      'stdlib-testing': '测试、属性验证与基准',
      'compiler-cli': 'CLI、编译选项与目标平台',
      'compiler-diag': '诊断代码、调试与兼容性',
      'compiler-interop': 'C ABI、Objective-C 与 WASM',
      'compiler-kg': '知识图谱与 MCP 服务器',
    },
  },

  home: {
    title: 'Tsuzuri 可视化指南与参考手册',
    topNote: 'Compiler v{{compilerVersion}} · Apache-2.0',
    topLangLink: 'Tsuzuri 官方介绍页',
    topRepoLink: 'GitHub (tsuzuri-docs)',
    headline: '面向人类开发者与 AI 协作编写稳健、高性能代码的可视化手册、速查表与完整语言规范。',
    intro: 'Tsuzuri 将柯里化函数式管道、无 GC 编译期单一所有权以及内置知识图谱融为一体。你可以先通过下方 18 章可视化指南快速掌握核心心智模型，或直接查阅全部 {{refCount}} 页完整技术规范。',
    pills: [
      '18 章可视化指南 · 5 种语言',
      '{{refCount}} 页完整规范 · {{stdlibModules}} 个标准模块',
      '0 GC · 调用处自动借用推断',
      '内置 Knowledge Graph 与 MCP',
    ],
    verifiedTitle: '所有示例均经编译器机械验证：',
    verifiedBody: '本手册及全部 {{refCount}} 页规范中的可执行 Tsuzuri 代码块均通过 tsuzuri check 类型与所有权检查、-O0 与 -O3 输出一致性验证以及 tsuzuri test 测试。',
    tracks: [
      {
        title: '初次接触 Tsuzuri',
        steps: [
          { label: '3 分钟运行第一个项目', href: '#quickstart' },
          { label: 'record、union 与 match 图解', href: '#shapes' },
          { label: '柯里化函数与 |> 管道', href: '#pipelines' },
          { label: '无需满屏 & 的所有权与借用', href: '#ownership' },
        ],
      },
      {
        title: '人类 × AI 协同开发',
        steps: [
          { label: '知识图谱与 MCP 服务器', href: '#kg' },
          { label: '内联单元测试与属性缩减测试', href: '#testing' },
          { label: '精化类型与零开销 @newtype', href: '#refinement' },
        ],
      },
      {
        title: '来自 Rust / F# / Go',
        steps: [
          { label: '跨语言概念与语法对照表', href: '#from-others' },
          { label: 'Maybe、Result 与扁平 let!', href: '#errors' },
          { label: 'tzroutine、通道与 select', href: '#concurrency' },
        ],
      },
      {
        title: '快速查表与排查报错',
        steps: [
          { label: '运算符、修饰符与 @ 属性速查', href: '#cheat-syntax' },
          { label: 'CLI 命令与常见错误码修复', href: '#cheat-cli' },
          { label: '107 个标准库模块分类地图', href: '#cheat-stdlib' },
        ],
      },
    ],
    refSectionTitle: '完整语言规范与标准库参考（共 {{refCount}} 页）',
    refSectionDesc: '与 Tsuzuri v{{compilerVersion}} 编译器二进制、标准库公开函数和诊断目录保持机械同步。',
  },

  parts: {
    start: { title: '快速上手', desc: '创建、运行并测试你的第一个项目' },
    model: { title: '值、类型与管道', desc: '用代数数据类型与表达式建模业务' },
    memory: { title: '所有权与静态保证', desc: '零 GC 实现内存安全与编译期约束证明' },
    batteries: { title: '标准库、并发与多平台', desc: '容器、精确金额、tzroutine 与 WASM' },
    ai: { title: '人类 × AI 与测试验证', desc: '知识图谱、MCP 与反例自动缩减' },
    cheats: { title: '语言对照与速查表', desc: '日常阅读代码与排查报错的随手索引' },
  },

  chapters: {
    quickstart: {
      title: '3 分钟运行第一个项目',
      summary: '创建项目，用管道汇总账目数据，并在同一文件内运行 4 行单元测试。',
      lead: '不必先背完语法表，先从零写出一段小型账目汇总程序，亲手体验“编写、运行、同文件测试”的完整流程。',
      sections: [
        {
          id: 'install-run',
          title: '1. 创建并运行项目',
          blocks: [
            { type: 'p', html: '安装 VS Code 扩展（<code>tmidorikawa.tsuzuri</code>）或解压对应系统的独立 CLI 压缩包即可直接开始。运行 <code>tsuzuri new</code> 时会自动生成 <code>Main.tz</code>、<code>Tsuzuri.toml</code>，以及供 AI 编码助手使用的 <code>AGENTS.md</code> 和 <code>llms.txt</code>。' },
            { type: 'code', id: 'quickstart_cli' },
            {
              type: 'table',
              headers: ['命令', '用途'],
              rows: [
                ['<code>tsuzuri check</code>', '快速检查类型、分支穷尽性、副作用与所有权，并同步刷新知识图谱。'],
                ['<code>tsuzuri run Main.tz</code>', '立即编译并执行程序。'],
                ['<code>tsuzuri test</code>', '运行项目内所有内联 <code>test "..."</code> 测试块。'],
                ['<code>tsuzuri fmt</code>', '按语法树将源码格式化为统一规范样式。'],
              ],
            },
          ],
        },
        {
          id: 'ledger-example',
          title: '2. 在单文件内完成账目汇总与单元测试',
          blocks: [
            { type: 'p', html: '将 <code>Main.tz</code> 替换为以下代码并执行 <code>tsuzuri run Main.tz</code> 与 <code>tsuzuri test</code>：' },
            { type: 'code', id: 'quickstart_ledger' },
            {
              type: 'callout',
              tone: 'tip',
              title: '值得留意的三个设计细节',
              html: '<p>1. <code>ref [Entry]</code> 只借用数组而不复制字符串，调用处直接写 <code>paid_total ledger</code>，无需到处加 <code>&amp;</code>。<br>2. <code>pure def</code> 由编译器静态保证绝无 I/O 或隐式全局状态修改。<br>3. <code>test "..."</code> 紧贴函数下方编写，构建正式可执行文件时会自动剥离。</p>',
            },
          ],
        },
      ],
    },

    tour: {
      title: '极简隐式规则与模块分工',
      summary: '无 null、显式 as 数值转换、pure def 与 io def 边界分离，以及三种文件扩展名。',
      lead: 'Tsuzuri 消除了隐式类型转换与隐藏副作用，使人类审查者与 AI 代理都能仅凭函数签名读出唯一确定的行为。',
      sections: [
        {
          id: 'no-coercion',
          title: '所有跨类型数值转换均通过 as 显式写出',
          blocks: [
            { type: 'p', html: 'Tsuzuri 绝不悄悄加宽或截断数值。无后缀整数字面量在无上下文约束时默认推导为 <code>i32</code>；混合计算 <code>i32</code>、<code>i64</code> 与 <code>f64</code> 时始终使用 <code>as</code> 显式转换：' },
            { type: 'code', id: 'tour_explicit' },
          ],
        },
        {
          id: 'effects-boundary',
          title: '用 pure def 与 io def 隔离副作用',
          blocks: [
            { type: 'p', html: '绑定默认不可变。<code>pure def</code> 禁止任何 I/O、时钟、随机数或 FFI 调用；<code>io def</code> 声明直接执行宿主 I/O，普通函数若误调会立即触发编译错误 <code>E1029</code>：' },
            { type: 'code', id: 'tour_effects' },
          ],
        },
        {
          id: 'three-extensions',
          title: '一文件一模块与三种扩展名',
          blocks: [
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '.tz', title: '类型、函数与测试', body: '承载 record、union、函数定义、instance 实现、入口与内联单元测试。', tone: 'accent' },
                { tag: '.tt', title: '类型类声明', body: '定义跨类型静态接口（class），编译期单态化为零虚表开销的直接调用。' },
                { tag: '.tc', title: '计算表达式构建器', body: '自定义 let! 与 return 语法块的展开规则。' },
              ],
            },
          ],
        },
      ],
    },

    shapes: {
      title: 'record、union 与 match',
      summary: '图解“全部字段打包的 record”与“多选一的 union”、编译期穷尽检查以及匿名联合类型。',
      lead: '告别 null 与 -1 魔术值：用 record 和可辨识联合（union）直接表达业务状态，一旦漏写分支，编译立即中止。',
      sections: [
        {
          id: 'record-vs-union',
          title: 'record 保存全部字段，union 仅取其一',
          blocks: [
            { type: 'diagram', id: 'record_vs_union', caption: 'record 同时持有所有命名字段（积类型）；union 在任意时刻只处于其中一种变体（和类型）。' },
            { type: 'p', html: '使用 <code>{ origin with x = 14 }</code> 以非破坏方式生成更新后的记录；用 <code>match</code> 拆解 <code>union</code> 时若遗漏任何变体，编译器会报 <code>E1021</code> 并指出缺失模式：' },
            { type: 'code', id: 'shapes_area' },
          ],
        },
        {
          id: 'anonymous-unions',
          title: '无需预先声明的匿名联合类型 (A | B)',
          blocks: [
            { type: 'p', html: '当函数参数或 JSON 字段既可能是整数 ID 又可能是字符串标签时，可直接写成 <code>(i64 | string)</code>，并用类型测试模式 <code>:? T as name</code> 分支处理：' },
            { type: 'code', id: 'shapes_anon_union' },
          ],
        },
      ],
    },

    pipelines: {
      title: '柯里化函数与 |> 管道',
      summary: '贯穿全部 107 个标准模块的“主语置于末参”规则，以及零拷贝切片与 ^0 末尾索引。',
      lead: '所有函数天然柯里化，所有容器与文本模块统一将“被处理的数据主语”放在最后一个参数，管道串联无需猜测参数位置。',
      sections: [
        {
          id: 'subject-last',
          title: '全标准库统一的参数顺序',
          blocks: [
            { type: 'diagram', id: 'pipeline_flow', caption: '配置与谓词在前、数据容器在最后，部分应用天然契合 |> 与 >> 组合。' },
            { type: 'p', html: '无论操作 <code>Array</code>、<code>Vec</code>、<code>Map</code>、<code>String</code> 还是 <code>Iter</code>，数据流都自上而下顺畅阅读：' },
            { type: 'code', id: 'pipelines_subject_last' },
          ],
        },
        {
          id: 'slices-caret',
          title: '零拷贝切片与相对末尾索引 ^k',
          blocks: [
            { type: 'p', html: '负数字面量下标 <code>xs[-1]</code> 会触发警告 <code>W1014</code> 并在运行时陷阱停止；Tsuzuri 使用 <code>^0</code> 表示末尾元素、<code>^1</code> 表示倒数第二个元素，并用 <code>ref xs[a ..&lt; b]</code>（半开）或 <code>ref xs[a ..= b]</code>（闭区间）创建零拷贝借用切片：' },
            { type: 'code', id: 'pipelines_slices' },
          ],
        },
      ],
    },

    errors: {
      title: 'Maybe、Result 与扁平 let!',
      summary: '告别深层 match 缩进金字塔，用计算表达式写出直观且无隐藏异常的直线逻辑。',
      lead: 'Tsuzuri 没有未受检异常。可能缺失的值用 Maybe，带原因的失败用 Result，并通过 let! 将多步校验展平。',
      sections: [
        {
          id: 'nested-vs-flat',
          title: '将多层嵌套 match 展平为 Result { let! ... }',
          blocks: [
            {
              type: 'split',
              left: {
                tag: '手写嵌套 match',
                title: '每多一步校验就向右缩进一层',
                desc: '重复转发 Error 的样板代码淹没了核心业务逻辑。',
                codeId: 'errors_nested',
              },
              right: {
                tag: 'Result { let! ... }',
                title: '遇错自动短路，只保留核心计算步骤',
                desc: 'let! 自动解包 Ok，遇到 Error 立即作为整个块的结果返回。',
                codeId: 'errors_flat',
                tone: 'accent',
              },
            },
          ],
        },
        {
          id: 'when-to-use-what',
          title: '不同失败场景的机制选择',
          blocks: [
            {
              type: 'table',
              headers: ['场景', '推荐机制', '行为说明'],
              rows: [
                ['查找键或元素可能不存在', '<code>Maybe&lt;\'a&gt;</code>（<code>Map.get</code>、<code>try_make</code>）', '配合 <code>Maybe { let! ... }</code> 或 <code>Maybe.or 默认值</code>。'],
                ['I/O、解析或业务校验可能带原因失败', '<code>Result&lt;\'ok, \'err&gt;</code>', '用 <code>Result { let! ... }</code> 串联，返回类型强制调用方处理。'],
                ['在函数内捕获整数算术溢出', '<code>@checked</code> + <code>try ... with</code>', '仅捕获当前函数内的算术溢出并转换为普通值。'],
                ['数组越界或除以零等程序缺陷', '确定性陷阱（Trap）', '立即终止；可借助精化类型在编译期彻底消除。'],
              ],
            },
          ],
        },
      ],
    },

    typeclasses: {
      title: '泛型与类型类 (.tt)',
      summary: '\'a 类型参数、.tt 类型类声明、8 种内置 deriving 自动实现与显式 dyn 动态派发。',
      lead: '类型变量写作 \'a。类型类通过编译期单态化生成直接函数调用，不产生运行时虚表开销。',
      sections: [
        {
          id: 'tt-and-instance',
          title: '在 .tt 中声明类，在 .tz 中实现 instance',
          blocks: [
            { type: 'p', html: '<code>class</code> 声明位于独立的 <code>.tt</code> 文件，具体类型的 <code>instance</code> 实现位于 <code>.tz</code> 文件。任何重叠或歧义实例都会被编译器以 <code>E1016</code> 拒绝：' },
            { type: 'code', id: 'tc_decl' },
            { type: 'code', id: 'tc_use' },
          ],
        },
        {
          id: 'deriving-and-dyn',
          title: 'deriving 自动实现与按需 dyn 动态派发',
          blocks: [
            { type: 'p', html: '为记录或联合添加 <code>deriving (Eq, Ord, Hash, Display, Default, Arbitrary, Encode, Decode)</code> 即可自动生成标准实现。仅当确实需要在同一集合中混装不同具体类型时，才显式使用 <code>dyn ClassName</code> 与 <code>Dyn.of</code>。' },
          ],
        },
      ],
    },

    ownership: {
      title: '所有权、借用与 E1012 修复指南',
      summary: '图解无 GC 单一所有权、三种传参模式，以及遇到 E1012 移动后复用报错时的三步解法。',
      lead: '每个堆分配值在任意时刻只有唯一所有者，离开作用域即确定性释放。普通函数参数默认采用共享借用，日常调用无需手写满屏 &。',
      sections: [
        {
          id: 'three-modes',
          title: '向函数传递数据的三种方式',
          blocks: [
            { type: 'diagram', id: 'ownership_modes', caption: '1. 默认共享借用（调用方保留所有权） · 2. own T 转移所有权 · 3. mut T / ref mut T 独占原地修改。' },
            { type: 'code', id: 'own_passing' },
          ],
        },
        {
          id: 'fixing-e1012',
          title: '遇到 E1012（使用已移动的值）怎么修',
          blocks: [
            { type: 'p', html: '把 <code>string</code> 或 <code>Vec&lt;\'a&gt;</code> 等非 <code>Copy</code> 值赋给新变量或传给 <code>own</code> 参数后会转移所有权，再次读取原变量会触发 <code>E1012</code>：' },
            { type: 'code', id: 'own_move_diag' },
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '解法 1（最常见）', title: '改为只读借用', body: '去掉被调函数参数上的 own 或传入 ref，让调用方继续持有所有权。', tone: 'ok' },
                { tag: '解法 2', title: '把移动放到最后一次使用', body: '先完成读取长度、打印等只读操作，最后一步再传给 own T。' },
                { tag: '解法 3', title: '显式克隆或 Rc / Arc', body: '需要独立副本时调用 strdup / Vec.clone；多所有者只读共享时使用 Rc 或线程安全的 Arc。' },
              ],
            },
          ],
        },
      ],
    },

    refinement: {
      title: '精化类型、@newtype 与契约',
      summary: '在编译期证明非零除数、数组边界和端口号范围，编译后零运行时开销。',
      lead: '直接把约束条件写进类型（如 { v: i64 | v > 0 }）。内置区间与差分求解器会在编译期完成验证并在单态化前擦除包装。',
      sections: [
        {
          id: 'refinement-and-newtype',
          title: '用 { v: T | P } 与 @newtype 在运行前消除陷阱',
          blocks: [
            { type: 'p', html: '透明精化类型 <code>{ v: i64 | v &gt; 0 }</code> 可向 <code>@no_trap</code> 静态证明除法绝不会除以零；<code>@newtype</code> 则在此基础上创建严格区分的名义类型（如 <code>Port</code>），自动提供零指令开销的 <code>make</code> / <code>get</code> 与边界校验函数 <code>try_make</code>：' },
            { type: 'code', id: 'refine_safe_div' },
            {
              type: 'callout',
              tone: 'important',
              title: '静态契约与动态契约的分工',
              html: '<p>可在编译期证明的前置/后置条件使用零运行时开销的 <code>@refines</code> 与 <code>@returns</code>（用 <code>tsuzuri prove</code> 查看证明报告）；需要保留运行时断言的外部边界使用由 <code>--contracts</code> 控制的 <code>@requires</code> / <code>@ensures</code>。</p>',
            },
          ],
        },
      ],
    },

    collections: {
      title: '集合容器、文本与一行 JSON',
      summary: 'Array、Vec、Map、HashMap、Iter 选型表，以及 deriving (Encode, Decode) 零样板 JSON 转换。',
      lead: '标准库内置 12 个集合模块、UTF-16 / UTF-8 双字符串体系以及严格符合 RFC 8259 的 JSON 编解码器。',
      sections: [
        {
          id: 'choosing-containers',
          title: '容器选型速览与 Vec / Map 示例',
          blocks: [
            {
              type: 'table',
              headers: ['类型', '核心特性', '典型场景'],
              rows: [
                ['<code>[\'a]</code> (<code>Array</code>) / <code>[\'a; N]</code>', '连续内存、O(1) 索引、零拷贝切片、小定长数组自动栈分配', '默认序列、数值计算、切片视图'],
                ['<code>Vec&lt;\'a&gt;</code> / <code>SmallVec&lt;\'a, N&gt;</code>', '同时支持原地 <code>Vec.push</code> 与函数式 <code>Vec.add</code>', '动态增长缓冲区'],
                ['<code>Map&lt;\'k, \'v&gt;</code> / <code>Set&lt;\'a&gt;</code>', '基于升序分块树的不可变映射/集合（<code>Ord</code>）', '有序字典与持久化更新'],
                ['<code>HashMap&lt;\'k, \'v&gt;</code> / <code>HashSet&lt;\'a&gt;</code>', '保持插入顺序的高速开放寻址哈希表（<code>Hash + Eq</code>）', '高频键值查找'],
                ['<code>Iter</code> / <code>Seq&lt;\'a&gt;</code>', '零堆分配栈上单态化迭代器 / 按需惰性序列', '不产生中间数组的链式转换'],
              ],
            },
            { type: 'code', id: 'coll_vec_map' },
          ],
        },
        {
          id: 'typed-json',
          title: '用 deriving (Encode, Decode) 实现类型安全 JSON 互转',
          blocks: [
            { type: 'p', html: '在业务类型后加上 <code>deriving (Encode, Decode)</code> 即可直接与 UTF-8 JSON 互转，语法或字段错误会附带精确字节偏移返回：' },
            { type: 'code', id: 'coll_json' },
          ],
        },
      ],
    },

    numerics: {
      title: '精确金额、矩阵张量与多核并行',
      summary: '无二进制舍入误差的 fix64<S> 与有理数 Rational，以及跨硬件确定性分块的 Parallel。',
      lead: '从金融计费所需的十进制点数与约分有理数，到矩阵、N 维张量、FFT 与多核数据并行，全部开箱即用。',
      sections: [
        {
          id: 'exact-and-parallel',
          title: '十进制定点数 fix64<S>、有理数 Rational 与 Parallel',
          blocks: [
            { type: 'p', html: '<code>fix64&lt;2&gt;</code> 用整数精确表示十进制小数，<code>Rational</code> 以最简分数运算，而 <code>Parallel</code> 使用与 CPU 核心数无关的确定性分块边界并行汇总数据：' },
            { type: 'code', id: 'num_exact_money' },
            { type: 'p', html: '科学计算与机器学习场景还可直接使用 <code>Matrix</code>、<code>MatrixView</code>、<code>Tensor</code>、<code>Linalg</code>（线性方程组、SVD、特征值、<code>einsum</code>）、<code>Fft</code>、<code>Polynomial</code>、<code>RandomTensor</code> 与 <code>TensorCodec</code>（<code>.npy</code> / <code>.npz</code> / Safetensors）。' },
          ],
        },
      ],
    },

    concurrency: {
      title: 'tzroutine、通道与 select',
      summary: '轻量级 M:N 并发协程、Send/Sync 编译期数据竞争拦截与公平多路通道等待。',
      lead: '无需 async/await 传染式函数染色即可编写高并发程序，数据竞争在编译期由 Send / Sync 静态拦截。',
      sections: [
        {
          id: 'routines-and-select',
          title: '结构化边界等待与 select 多路收发',
          blocks: [
            { type: 'p', html: '<code>main</code>、<code>export def</code> 与 <code>test</code> 边界会自动等待其内部启动的所有 <code>tzroutine</code> 完成，确保 <code>Drop</code> 清理不遗漏。非线程安全类型（如 <code>Rc</code> 或借用引用）跨协程捕获会被 <code>E1013</code> 拦截，<code>select</code> 则以 <code>Maybe</code> 优雅表达通道读取与关闭检测：' },
            { type: 'code', id: 'conc_select' },
          ],
        },
      ],
    },

    packages: {
      title: '包权限、原生 FFI 与 WebAssembly',
      summary: 'Tsuzuri.toml 的 [capabilities] 权限沙箱、C ABI / Objective-C 互操作与 wasm32 构建。',
      lead: '同一套源码可编译为 5 大桌面/服务器平台原生单文件程序、C 共享库、签名 macOS .app 应用包或 WebAssembly。',
      sections: [
        {
          id: 'capabilities-and-targets',
          title: '包级权限声明与多目标输出',
          blocks: [
            { type: 'p', html: '<code>Tsuzuri.toml</code> 通过 <code>[capabilities]</code> 显式声明允许访问的宿主能力（如 <code>stdio</code>、<code>fs</code>、<code>net</code>、<code>ffi</code>），防止第三方依赖升级时悄悄获取额外系统权限：' },
            { type: 'code', id: 'pkg_toml' },
            { type: 'p', html: '使用 <code>@c_layout</code> 与 <code>export def</code> 即可直接导出 C ABI 与 WebAssembly 接口，并由编译器一键生成 C 头文件或 JS / TS 绑定：' },
            { type: 'code', id: 'pkg_export_wasm' },
            { type: 'code', id: 'pkg_build_cmds' },
          ],
        },
      ],
    },

    kg: {
      title: '知识图谱与 MCP 服务器',
      summary: '用约 90 个 token 向 AI 提供编译器验证过的精确事实，大幅削减 grep 带来的 token 消耗。',
      lead: '每次执行 tsuzuri check 或 tsuzuri test 都会自动更新 target/tz/kg，让人类与 AI 一次查询即可获得精确类型、所有权、调用方与受影响测试。',
      sections: [
        {
          id: 'token-savings',
          title: '为什么编译器结构化事实优于文本搜索',
          blocks: [
            { type: 'diagram', id: 'kg_tokens', caption: '37 项编码任务实测中位数：相比 ±40 行 grep 窗口，tsuzuri kg 将调用方查询的 token 消耗降至 1 / 28.4。' },
            { type: 'p', html: 'AI 无需读取整份源码去猜测参数是复制、借用还是移动，<code>tsuzuri kg show</code> 一次调用即可返回完整事实：' },
            { type: 'code', id: 'kg_show_out' },
          ],
        },
        {
          id: 'impact-and-mcp',
          title: '基于 Git 变更的影响测试与 12 工具 MCP 服务',
          blocks: [
            { type: 'p', html: '直接从 Git 工作区变更追踪传递影响并只跑相关测试，或将 <code>tsuzuri mcp</code> 接入 Claude Code、Cursor 与 VS Code：' },
            { type: 'code', id: 'kg_impact_cmds' },
            { type: 'code', id: 'kg_mcp_json' },
          ],
        },
      ],
    },

    testing: {
      title: '单元测试、属性自动缩减与基准测试',
      summary: '内联 test 块、Gen 自动搜索最小反例、Alloc 堆分配计数断言与 Bench 自动校准微基准。',
      lead: '无需额外配置第三方测试框架，在同一源码文件中即可结合示例断言与随机属性测试。',
      sections: [
        {
          id: 'unit-and-gen',
          title: '结合具体用例断言与 Gen.for_all 属性验证',
          blocks: [
            { type: 'p', html: '<code>Gen.for_all</code> 默认用确定性 PCG 随机数验证 100 组输入；一旦性质返回 <code>false</code>，运行时会自动缩减随机选择流并报告接近最小的反例与种子：' },
            { type: 'code', id: 'test_unit_prop' },
            {
              type: 'callout',
              tone: 'tip',
              title: '同时验证零堆分配与运行耗时',
              html: '<p>配合 <code>Alloc</code> 模块可在测试中断言关键路径产生 0 次意外堆分配；使用 <code>Bench</code> 模块与 <code>tsuzuri bench</code> 则可运行自动校准迭代次数的微基准测试。</p>',
            },
          ],
        },
      ],
    },

    'from-others': {
      title: '来自 Rust、F# 或 Go 的对照指南',
      summary: '将你熟悉的心智模型快速映射到 Tsuzuri 的自动借用、主语末参管道与结构化 tzroutine。',
      lead: 'Tsuzuri 融合了 Rust 的无 GC 所有权、ML / F# 的柯里化代数表达式与 Go 的轻量 M:N 并发，同时省去了日常编码中的冗余样板。',
      sections: [
        {
          id: 'comparison-matrix',
          title: '核心语法与设计对照表',
          blocks: [
            {
              type: 'table',
              headers: ['主题', 'Rust / F# / Go 习惯', '在 Tsuzuri 中'],
              rows: [
                ['只读传参', 'Rust 定义处与调用处均需写 <code>&amp;x</code>', '普通 <code>def</code> 参数默认共享借用，调用处直接传变量名。'],
                ['所有权转移', 'Rust 不写 <code>&amp;</code> 时默认移动', '需要消费所有权时在签名中显式标注 <code>own T</code>。'],
                ['管道参数顺序', 'Rust 用方法链；部分语言标准函数顺序不一', '全部 107 个模块统一将数据主语放在末参，配合 <code>|&gt;</code> 与 <code>&gt;&gt;</code>。'],
                ['错误传递', 'Rust <code>?</code>；F# <code>let!</code>；Go <code>if err != nil</code>', '返回类型显式声明 <code>Result</code>，用 <code>Result { let! x = ... }</code> 展平。'],
                ['并发模型', 'Rust 异步运行时；Go 分离式 <code>go f()</code>', '<code>tzroutine { ... }</code> 具备边界自动等待、<code>Send</code> 检查与 <code>select</code>。'],
                ['数值转换', '隐式转换或构造函数', '零隐式加宽，始终写作 <code>x as i64</code>。'],
              ],
            },
            { type: 'code', id: 'compare_tz_pipeline' },
          ],
        },
      ],
    },

    'cheat-syntax': {
      title: '速查表：运算符、修饰符与 @ 属性',
      summary: '管道、切片、^0 末尾索引、函数修饰符、传参模式与常用 @ 属性一页速查。',
      lead: '阅读 Tsuzuri 代码时遇到陌生的符号或属性注解，可随时在此核对含义。',
      sections: [
        {
          id: 'operators-table',
          title: '常用运算符与索引切片语法',
          blocks: [
            {
              type: 'table',
              headers: ['语法', '含义', '示例'],
              rows: [
                ['<code>x |&gt; f</code>', '将左值作为参数传入右侧函数', '<code>items |&gt; Array.map double</code>'],
                ['<code>f &gt;&gt; g</code> / <code>f &lt;&lt; g</code>', '正向 / 反向函数组合', '<code>String.trim &gt;&gt; String.upper</code>'],
                ['<code>xs[^0]</code>, <code>xs[^1]</code>', '相对末尾索引（<code>^0</code> 为最后一个元素）', '<code>let last = prices[^0]</code>'],
                ['<code>ref xs[a ..&lt; b]</code>', '半开区间 <code>[a, b)</code> 零拷贝共享切片', '<code>ref items[1 ..&lt; ^0]</code>'],
                ['<code>ref xs[a ..= b]</code>', '闭区间 <code>[a, b]</code> 零拷贝共享切片', '<code>ref items[0 ..= 3]</code>'],
                ['<code>x as T</code>', '显式数值或位宽转换', '<code>(count as i64) * 100</code>'],
                ['<code>:? T as v</code>', '匿名联合或 <code>dyn</code> 的类型匹配模式', '<code>| :? string as s -&gt; s</code>'],
              ],
            },
          ],
        },
        {
          id: 'modifiers-and-attrs',
          title: '声明修饰符与高频 @ 属性',
          blocks: [
            {
              type: 'table',
              headers: ['修饰符 / 属性', '作用位置', '效果说明'],
              rows: [
                ['<code>pure def</code>', '函数 / 类型类方法', '编译期静态保证无 I/O、FFI、时钟、随机数及共享可变状态。'],
                ['<code>io def</code>', '函数', '声明直接执行宿主 I/O；非 <code>io</code> 函数直接调用会报 <code>E1029</code>。'],
                ['<code>const def</code>', '函数', '允许在编译期常量 <code>const</code> 与定长数组 <code>[T; N]</code> 中求值。'],
                ['<code>own T</code> / <code>mut T</code> / <code>ref T</code>', '参数与引用', '转移所有权 / 独占可变借用 / 只读共享借用。'],
                ['<code>@newtype</code>', '<code>type Name = ...</code>', '定义零运行时开销名义类型，生成 <code>make</code>、<code>try_make</code>、<code>get</code>、<code>get_ref</code>。'],
                ['<code>@refines P</code> / <code>@returns \\r -&gt; Q</code>', '函数', '编译期证明并擦除的静态精化契约（0 条运行时指令）。'],
                ['<code>@requires P</code> / <code>@ensures \\r -&gt; Q</code>', '函数', '受 <code>--contracts</code> 控制的运行时契约断言。'],
                ['<code>@no_alloc</code> / <code>@no_trap</code>', '函数', '静态验证函数体内零堆分配或零运行时陷阱点。'],
                ['<code>@c_layout</code> / <code>@opaque</code>', '<code>record</code> / <code>union</code>', '固定 C ABI 字段布局 / 对包外隐藏内部字段与变体。'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-cli': {
      title: '速查表：CLI 命令与常见错误码',
      summary: '常用 tsuzuri 子命令职责一览，以及高频 E1xxx / W1xxx 诊断代码的排查方法。',
      lead: '在终端运行 tsuzuri explain E1012 即可离线查看任意错误码的完整成因与修复示例。',
      sections: [
        {
          id: 'cli-commands',
          title: '核心 tsuzuri CLI 子命令',
          blocks: [
            {
              type: 'table',
              headers: ['命令', '职责'],
              rows: [
                ['<code>tsuzuri new &lt;dir&gt;</code>', '初始化包含 <code>Main.tz</code>、<code>Tsuzuri.toml</code>、<code>AGENTS.md</code> 与 <code>llms.txt</code> 的新项目。'],
                ['<code>tsuzuri check [path]</code>', '不生成机器码，快速完成类型、所有权、副作用与契约检查并更新 <code>target/tz/kg</code>。'],
                ['<code>tsuzuri run [path]</code> / <code>build</code>', '立即运行，或输出原生可执行文件、共享库、<code>.app</code>、<code>.wasm</code>。'],
                ['<code>tsuzuri test [--affected]</code>', '运行单元测试与属性测试（<code>--affected</code> 仅运行受变更影响的测试）。'],
                ['<code>tsuzuri fmt [--check]</code>', '按统一标准格式化或检查源码格式。'],
                ['<code>tsuzuri kg &lt;query&gt;</code> / <code>mcp</code>', '查询符号事实、调用关系、影响面、Mermaid 图表，或启动 MCP 服务器。'],
                ['<code>tsuzuri prove</code>', '输出精化类型与 <code>@no_trap</code> 的静态证明报告。'],
                ['<code>tsuzuri explain &lt;code&gt;</code> / <code>guide</code>', '查看离线诊断代码详解或内置专题指南。'],
              ],
            },
          ],
        },
        {
          id: 'common-diagnostics',
          title: '常见诊断代码与快速修复',
          blocks: [
            {
              type: 'table',
              headers: ['代码', '触发原因', '常见修复方式'],
              rows: [
                ['<code>E1003</code>', '类型不匹配或精化约束未能静态证明', '补充 <code>as</code> 显式转换、统一分支返回类型，或用 <code>if</code> / <code>try_make</code> 收窄范围。'],
                ['<code>E1005</code>', '缺少类型类实例（例如对非 <code>Copy</code> 元素做复制或在闭包中捕获）', '添加 <code>deriving (...)</code>，改用借用遍历的 <code>Array.fold</code>，或使用 <code>Owned.function</code>。'],
                ['<code>E1012</code>', '读取了所有权已移动的变量', '将被调函数参数改为借用（去掉 <code>own</code>），或把移动操作留到最后一次使用。'],
                ['<code>E1013</code>', '借用冲突、引用逃逸或在 <code>tzroutine</code> 中捕获非 <code>Send</code> 值', '缩短借用作用域，或改用 <code>Arc</code> / <code>Channel</code> 在协程间共享状态。'],
                ['<code>E1021</code>', '<code>match</code> 分支未穷尽所有变体', '补齐报错提示中列出的缺失变体分支。'],
                ['<code>E1029</code>', '<code>pure def</code> 内含副作用，或非 <code>io</code> 函数直接调用了 <code>io def</code>', '将调用方标为 <code>io def</code>，或用 <code>IO { ... }</code> 延迟包装 I/O。'],
                ['<code>W1006</code> / <code>W1016</code>', '隐式深拷贝 / 二次方复杂度循环拼接（<code>--warn perf</code>）', '使用 <code>ref</code> 借用，或用 <code>Vec</code> 累积代替循环内的数组拼接。'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-stdlib': {
      title: '速查表：标准库模块分类地图',
      summary: '按功能类别浏览全部 Tsuzuri 标准库模块，一键直达完整 API 规范页。',
      lead: '除双操作数数学函数外，所有标准模块均遵循“处理对象置于末尾参数”的管道规范。点击任意模块即可打开完整规范页面。',
      sections: [
        {
          id: 'all-modules',
          title: '标准库模块分类目录',
          blocks: [
            { type: 'stdlibMap' },
          ],
        },
      ],
    },
  },
};

globalThis.TSUZURI_GUIDE_LANGS.ko = {
  ui: {
    metaTitle: 'Tsuzuri (綴り) 문서 — 비주얼 핸드북 및 공식 언어 레퍼런스',
    metaDesc: '함수형 프로그래밍 언어 Tsuzuri의 비주얼 가이드, 요약표 및 총 152페이지의 공식 언어·표준 라이브러리 사양서입니다.',
    skipLink: '본문으로 건너뛰기',
    langSelectAria: '표시 언어 선택',
    themeToggleAria: '색상 테마 전환',
    mobileNavAria: '장 또는 레퍼런스 페이지 선택',
    mobileSearchAria: '검색창 열기/닫기',
    searchPlaceholder: '가이드, 표준 모듈, CLI, E1012 검색...',
    shortcutsBtn: '단축키',
    keysTitle: '키보드 단축키',
    keyNext: '다음 페이지',
    keyPrev: '이전 페이지',
    keyHNext: '다음 섹션 제목',
    keyHPrev: '이전 섹션 제목',
    keyHome: '목차로 이동',
    keySearch: '검색창 포커스',
    keyHelp: '이 도움말 열기/닫기',
    keyImeNote: '입력창에 타이핑 중이거나 한글 IME 조합 중일 때는 단일 문자 단축키가 동작하지 않습니다.',
    keysClose: '닫기',
    guideTab: '가이드 (18)',
    refTab: '레퍼런스 ({{refCount}})',
    toc: '목차',
    recommended: '추천',
    copy: '복사',
    copied: '복사됨',
    runVerified: 'tsuzuri run (-O0 / -O3)',
    testVerified: 'tsuzuri test 검증 완료',
    checkVerified: 'tsuzuri check 검증 완료',
    deepRefTitle: '관련 상세 사양 페이지',
    viewSourceMd: 'GitHub에서 Markdown 보기',
    prevPage: '이전 페이지',
    nextPage: '다음 페이지',
    guideBadge: '가이드',
    refBadge: '사양',
    searchStatus: '{{count}}개 일치',
    searchEmpty: '일치하는 장, 모듈 또는 진단 코드를 찾지 못했습니다.',
    refLangNotice: '전체 152페이지 상세 사양 본문은 현재 일본어로 제공되며, 탐색 트리·실시간 검색 및 18개 장 비주얼 가이드는 한국어를 지원합니다.',
    refPairedGuide: '연결된 비주얼 가이드 장 읽기',
    footLangSite: 'Tsuzuri 홈',
    footReleases: '릴리스 다운로드',
    footVscode: 'VS Code 확장',
  },

  refLabels: {
    part0: '전체 목차',
    part1: '제1부 · 언어 개요와 설계 원칙',
    part2: '제2부 · 어휘 구조·리터럴·문자열',
    part3: '제3부 · 값·식·함수·제어 구조',
    part4: '제4부 · 타입 시스템',
    part5: '제5부 · 소유권과 메모리 관리',
    part6: '제6부 · 모듈과 패키지 관리',
    part7: '제7부 · 동시성과 지연 평가',
    part8: '제8부 · 표준 라이브러리 레퍼런스',
    part9: '제9부 · 컴파일러와 툴체인',
    groups: {
      'ref-index': '전체 목차',
      'stdlib-conventions': '인자 순서 규약',
      'stdlib-core': '코어·오류·디버그',
      'stdlib-collections': '컬렉션',
      'stdlib-text': '텍스트와 정규식',
      'stdlib-numeric': '수치·행렬·텐서·SIMD',
      'stdlib-memory': '스마트 포인터와 FFI 보조',
      'stdlib-sync': '채널·동기화·데이터 병렬',
      'stdlib-sys': '입출력·OS·네트워크',
      'stdlib-encoding': 'JSON·CBOR·바이트 인코딩',
      'stdlib-testing': '테스트·속성 검증·벤치마크',
      'compiler-cli': 'CLI·빌드 옵션·타깃 플랫폼',
      'compiler-diag': '진단 코드·디버깅·호환성',
      'compiler-interop': 'C ABI·Objective-C·WASM',
      'compiler-kg': 'Knowledge Graph 및 MCP 서버',
    },
  },

  home: {
    title: 'Tsuzuri 핸드북 & 레퍼런스',
    topNote: 'Compiler v{{compilerVersion}} · Apache-2.0',
    topLangLink: 'Tsuzuri 공식 소개 페이지',
    topRepoLink: 'GitHub (tsuzuri-docs)',
    headline: '사람과 AI가 추측 없이 견고하고 빠른 코드를 함께 작성하기 위한 비주얼 핸드북, 요약표 및 공식 사양서입니다.',
    intro: 'Tsuzuri는 커링 기반 함수형 파이프라인, GC 없는 컴파일 타임 단일 소유권, 내장 Knowledge Graph를 결합했습니다. 아래 18개 비주얼 가이드로 핵심 개념을 빠르게 익히거나 총 {{refCount}}개 상세 사양 페이지로 바로 이동해 보세요.',
    pills: [
      '18개 장 비주얼 가이드 · 5개 언어',
      '{{refCount}}개 상세 사양 · {{stdlibModules}}개 표준 모듈',
      '0 GC · 호출부 자동 대여 추론',
      'Knowledge Graph 및 MCP 기본 내장',
    ],
    verifiedTitle: '모든 코드 예제 컴파일러 자동 검증:',
    verifiedBody: '본 핸드북과 {{refCount}}개 사양 페이지의 실행 가능한 모든 Tsuzuri 코드는 tsuzuri check 타입·소유권 검사, -O0 / -O3 실행 결과 일치 및 tsuzuri test를 통과했습니다.',
    tracks: [
      {
        title: 'Tsuzuri 처음 시작하기',
        steps: [
          { label: '3분 만에 첫 프로젝트 실행하기', href: '#quickstart' },
          { label: 'record·union·match 시각 가이드', href: '#shapes' },
          { label: '커링 함수와 |> 파이프라인', href: '#pipelines' },
          { label: '& 없이 깔끔한 소유권과 대여', href: '#ownership' },
        ],
      },
      {
        title: 'AI와 함께 개발하기',
        steps: [
          { label: 'Knowledge Graph와 MCP 서버', href: '#kg' },
          { label: '인라인 단위 테스트와 Gen 속성 검증', href: '#testing' },
          { label: '정제 타입과 제로 비용 @newtype', href: '#refinement' },
        ],
      },
      {
        title: 'Rust·F#·Go 사용자라면',
        steps: [
          { label: '타 언어 개념·문법 대조 가이드', href: '#from-others' },
          { label: 'Maybe·Result와 평탄한 let! 블록', href: '#errors' },
          { label: 'tzroutine·채널·select', href: '#concurrency' },
        ],
      },
      {
        title: '문법·오류·API 빠른 조회',
        steps: [
          { label: '연산자·수식어·@ 속성 요약표', href: '#cheat-syntax' },
          { label: 'CLI 명령과 자주 만나는 오류 코드', href: '#cheat-cli' },
          { label: '107개 표준 라이브러리 모듈 지도', href: '#cheat-stdlib' },
        ],
      },
    ],
    refSectionTitle: '전체 언어 사양 및 표준 라이브러리 레퍼런스 (총 {{refCount}}페이지)',
    refSectionDesc: 'Tsuzuri v{{compilerVersion}} 컴파일러 바이너리, 공개 표준 함수 및 진단 카탈로그와 기계적으로 동기화된 전체 사양입니다.',
  },

  parts: {
    start: { title: '일단 실행해 보기', desc: '첫 프로젝트를 만들고 실행·테스트하기' },
    model: { title: '값, 타입과 파이프라인', desc: '데이터 형태를 정의하고 식으로 조합하기' },
    memory: { title: '소유권과 정적 보장', desc: 'GC 없이 메모리 안전성과 값의 범위 증명하기' },
    batteries: { title: '표준 기능·동시성·타깃', desc: '컬렉션, 정밀 수치, tzroutine과 WASM' },
    ai: { title: '사람 × AI와 테스트 검증', desc: 'Knowledge Graph, MCP와 반례 자동 축소' },
    cheats: { title: '언어 비교 & 요약표', desc: '코드를 읽거나 오류를 해결할 때 바로 찾는 색인' },
  },

  chapters: {
    quickstart: {
      title: '3분 만에 첫 프로젝트 실행하기',
      summary: '프로젝트를 생성하고 지출 내역을 파이프라인으로 집계한 뒤 같은 파일에서 단위 테스트를 실행합니다.',
      lead: '문법표를 전부 외우기 전에 작은 지출 집계 코드를 직접 작성하고 실행·테스트하는 흐름부터 익혀 봅니다.',
      sections: [
        {
          id: 'install-run',
          title: '1. 프로젝트 생성과 실행',
          blocks: [
            { type: 'p', html: 'VS Code 확장(<code>tmidorikawa.tsuzuri</code>)을 설치하거나 운영체제용 단독 CLI 아카이브의 압축을 풀면 바로 사용할 수 있습니다. <code>tsuzuri new</code>는 <code>Main.tz</code>와 <code>Tsuzuri.toml</code>뿐 아니라 AI 에이전트용 <code>AGENTS.md</code>와 <code>llms.txt</code>도 함께 생성합니다.' },
            { type: 'code', id: 'quickstart_cli' },
            {
              type: 'table',
              headers: ['명령어', '역할'],
              rows: [
                ['<code>tsuzuri check</code>', '바이너리 생성 없이 타입·망라성·이펙트·소유권을 빠르게 검사하고 Knowledge Graph를 갱신합니다.'],
                ['<code>tsuzuri run Main.tz</code>', '컴파일 후 즉시 실행합니다.'],
                ['<code>tsuzuri test</code>', '프로젝트 내 모든 <code>test "..."</code> 블록을 실행합니다.'],
                ['<code>tsuzuri fmt</code>', '구문 트리를 기준으로 소스 코드를 표준 스타일로 정렬합니다.'],
              ],
            },
          ],
        },
        {
          id: 'ledger-example',
          title: '2. 한 파일에 집계 로직과 단위 테스트 함께 쓰기',
          blocks: [
            { type: 'p', html: '<code>Main.tz</code>를 아래 코드로 바꾸고 <code>tsuzuri run Main.tz</code>와 <code>tsuzuri test</code>를 실행해 보세요:' },
            { type: 'code', id: 'quickstart_ledger' },
            {
              type: 'callout',
              tone: 'tip',
              title: '첫 코드에서 확인할 세 가지 특징',
              html: '<p>1. <code>ref [Entry]</code>는 문자열을 복사하지 않고 배열을 대여하며, 호출부에서는 <code>&amp;</code> 없이 <code>paid_total ledger</code>라고만 쓰면 됩니다.<br>2. <code>pure def</code>는 입출력이나 외부 상태 변경이 없음을 컴파일 타임에 보장합니다.<br>3. <code>test "..."</code>를 함수 바로 아래에 둘 수 있으며 배포 바이너리 빌드 시 자동으로 제외됩니다.</p>',
            },
          ],
        },
      ],
    },

    tour: {
      title: '최소한의 암묵 규칙과 파일 역할',
      summary: 'null 배제, as 명시적 형변환, pure def와 io def 분리, 3가지 확장자 구조를 정리합니다.',
      lead: '암묵적 형변환과 숨은 부수 효과를 없애 사람과 AI 모두 함수 시그니처만으로 정확한 동작을 읽을 수 있습니다.',
      sections: [
        {
          id: 'no-coercion',
          title: '수치 타입 변환은 언제나 as로 명시',
          blocks: [
            { type: 'p', html: 'Tsuzuri는 서로 다른 수치 타입을 몰래 확장하거나 잘라내지 않습니다. 접미사가 없는 정수 리터럴은 문맥 제약이 없을 때 <code>i32</code>로 추론되며, <code>i32</code>와 <code>i64</code>·<code>f64</code>를 함께 연산할 때는 <code>as</code>로 명시합니다:' },
            { type: 'code', id: 'tour_explicit' },
          ],
        },
        {
          id: 'effects-boundary',
          title: 'pure def와 io def로 부수 효과 경계 분리',
          blocks: [
            { type: 'p', html: '바인딩은 기본적으로 불변입니다. <code>pure def</code>는 입출력·시계·난수·FFI 호출을 금지하고, <code>io def</code>는 직접 호스트 입출력을 수행함을 선언합니다. 일반 함수에서 <code>io def</code>를 직접 호출하면 <code>E1029</code> 오류가 발생합니다:' },
            { type: 'code', id: 'tour_effects' },
          ],
        },
        {
          id: 'three-extensions',
          title: '1파일 = 1모듈과 세 가지 확장자',
          blocks: [
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '.tz', title: '타입·함수·단위 테스트', body: 'record, union, 함수 정의, instance 구현, 진입점 및 인라인 test를 담는 기본 모듈입니다.', tone: 'accent' },
                { tag: '.tt', title: '타입 클래스 선언', body: '여러 타입에 걸친 정적 인터페이스(class)를 선언하며 단상화로 런타임 오버헤드 없이 호출됩니다.' },
                { tag: '.tc', title: '계산 식 빌더', body: 'let! 및 return 블록 구문의 전개 규칙을 정의합니다.' },
              ],
            },
          ],
        },
      ],
    },

    shapes: {
      title: 'record·union·match로 데이터 표현하기',
      summary: '"모든 필드를 묶는 record"와 "하나의 경우를 고르는 union", 망라성 검사 및 익명 공용체를 도해합니다.',
      lead: 'null이나 -1 같은 임의의 값 대신 record와 판별 공용체(union)로 상태를 모델링하면 분기 누락을 실행 전에 잡아냅니다.',
      sections: [
        {
          id: 'record-vs-union',
          title: 'record는 "전부 함께", union은 "그중 하나"',
          blocks: [
            { type: 'diagram', id: 'record_vs_union', caption: 'record는 모든 이름 있는 필드를 함께 보유하고, union은 선언된 케이스 중 정확히 하나만 보유합니다.' },
            { type: 'p', html: '<code>{ origin with x = 14 }</code> 구문으로 원본을 바꾸지 않고 새 레코드를 만들고, <code>match</code>에서 케이스를 하나라도 빠뜨리면 누락된 패턴 예시와 함께 <code>E1021</code>이 보고됩니다:' },
            { type: 'code', id: 'shapes_area' },
          ],
        },
        {
          id: 'anonymous-unions',
          title: '별도 선언 없이 쓰는 익명 공용체 (A | B)',
          blocks: [
            { type: 'p', html: '정수 ID 또는 문자열 태그 중 하나를 받는 인자나 JSON 필드에는 <code>(i64 | string)</code>을 직접 적고 타입 테스트 패턴 <code>:? T as name</code>으로 분기할 수 있습니다:' },
            { type: 'code', id: 'shapes_anon_union' },
          ],
        },
      ],
    },

    pipelines: {
      title: '커링 함수와 |> 파이프라인',
      summary: '107개 전체 표준 모듈에 통일된 "처리 대상 마지막 인자" 규칙과 슬라이스·^0 끝 인덱싱을 설명합니다.',
      lead: '모든 함수가 커링되어 있고 컬렉션·문자열 모듈 전체가 처리 대상을 마지막 인자에 두므로 인자 순서를 고민할 필요가 없습니다.',
      sections: [
        {
          id: 'subject-last',
          title: '표준 라이브러리 전체에서 일관된 파이프라인 순서',
          blocks: [
            { type: 'diagram', id: 'pipeline_flow', caption: '조건 함수와 설정이 먼저 오고 대상 컨테이너가 마지막에 오므로 부분 적용이 |> 및 >>와 자연스럽게 연결됩니다.' },
            { type: 'p', html: '<code>Array</code>, <code>Vec</code>, <code>Map</code>, <code>String</code>, <code>Iter</code> 어디서나 위에서 아래로 읽히는 파이프라인을 작성할 수 있습니다:' },
            { type: 'code', id: 'pipelines_subject_last' },
          ],
        },
        {
          id: 'slices-caret',
          title: '제로 카피 슬라이스와 끝 기준 인덱스 ^k',
          blocks: [
            { type: 'p', html: '음수 리터럴 인덱스 <code>xs[-1]</code>은 경고 <code>W1014</code>와 런타임 트랩을 발생시킵니다. 끝에서부터의 위치는 <code>^0</code>(마지막 요소), <code>^1</code>(뒤에서 두 번째)로 적고 <code>ref xs[a ..&lt; b]</code> 또는 <code>ref xs[a ..= b]</code>로 복사 없이 참조합니다:' },
            { type: 'code', id: 'pipelines_slices' },
          ],
        },
      ],
    },

    errors: {
      title: 'Maybe·Result와 평탄한 let! 블록',
      summary: '중첩된 match 피라미드를 계산 식으로 평탄화하고 실패 가능성을 반환 타입에 명시합니다.',
      lead: 'Tsuzuri에는 숨겨진 스택 언와인딩 예외가 없습니다. 값의 부재는 Maybe, 이유가 있는 실패는 Result로 나타내고 let!으로 직선화합니다.',
      sections: [
        {
          id: 'nested-vs-flat',
          title: '깊은 match 중첩을 Result { let! ... }로 정리하기',
          blocks: [
            {
              type: 'split',
              left: {
                tag: '수동 중첩 match',
                title: '단계마다 들여쓰기가 깊어짐',
                desc: 'Error를 그대로 전달하는 코드가 핵심 계산을 가립니다.',
                codeId: 'errors_nested',
              },
              right: {
                tag: 'Result { let! ... }',
                title: '실패 시 즉시 단락, 핵심 로직만 유지',
                desc: '중간에 Error가 나오면 즉시 반환하고 Ok일 때만 다음 줄로 진행합니다.',
                codeId: 'errors_flat',
                tone: 'accent',
              },
            },
          ],
        },
        {
          id: 'when-to-use-what',
          title: '상황별 실패 처리 방식 선택',
          blocks: [
            {
              type: 'table',
              headers: ['상황', '사용 기능', '동작'],
              rows: [
                ['키나 요소가 없을 수 있음', '<code>Maybe&lt;\'a&gt;</code> (<code>Map.get</code>, <code>try_make</code>)', '<code>Maybe { let! ... }</code> 또는 <code>Maybe.or 기본값</code>으로 처리합니다.'],
                ['입출력·파싱·검증이 이유와 함께 실패 가능', '<code>Result&lt;\'ok, \'err&gt;</code>', '<code>Result { let! ... }</code>로 연결하며 호출부에 처리를 강제합니다.'],
                ['함수 내부 산술 오버플로를 값으로 복구', '<code>@checked</code> + <code>try ... with</code>', '해당 함수 안의 정수 오버플로를 포착해 값으로 변환합니다.'],
                ['범위 밖 인덱스·0으로 나누기 같은 버그', '결정론적 트랩', '즉시 정지하며 정제 타입으로 컴파일 타임에 제거할 수 있습니다.'],
              ],
            },
          ],
        },
      ],
    },

    typeclasses: {
      title: '제네릭과 타입 클래스 (.tt)',
      summary: '\'a 타입 매개변수, .tt 클래스 선언, 8가지 deriving 자동 구현과 명시적 dyn 디스패치를 다룹니다.',
      lead: '타입 변수는 \'a처럼 아포스트로피로 표기합니다. 타입 클래스는 컴파일 타임 단상화로 직접 호출로 변환되어 가상 테이블 비용이 없습니다.',
      sections: [
        {
          id: 'tt-and-instance',
          title: '.tt 클래스 선언과 .tz instance 구현',
          blocks: [
            { type: 'p', html: '<code>class</code> 선언은 <code>.tt</code> 파일에, 구체 타입에 대한 <code>instance</code>는 <code>.tz</code> 파일에 작성합니다. 겹치는 인스턴스는 파일 순서와 무관하게 <code>E1016</code>으로 거부됩니다:' },
            { type: 'code', id: 'tc_decl' },
            { type: 'code', id: 'tc_use' },
          ],
        },
        {
          id: 'deriving-and-dyn',
          title: 'deriving 자동 구현과 필요한 곳에만 쓰는 dyn',
          blocks: [
            { type: 'p', html: '<code>deriving (Eq, Ord, Hash, Display, Default, Arbitrary, Encode, Decode)</code>로 반복 코드를 자동 생성할 수 있으며, 서로 다른 타입을 한 컬렉션에 담아야 할 때만 <code>dyn ClassName</code>과 <code>Dyn.of</code>를 명시합니다.' },
          ],
        },
      ],
    },

    ownership: {
      title: '소유권·대여와 E1012 해결법',
      summary: 'GC 없이 메모리를 해제하는 단일 소유권, 3가지 인자 전달 방식, 이동 후 재사용 오류 해결 순서를 설명합니다.',
      lead: '모든 힙 값은 단일 소유자를 가지며 스코프를 벗어날 때 즉시 해제됩니다. 일반 함수 인자는 기본적으로 공유 대여이므로 호출할 때마다 &를 붙일 필요가 없습니다.',
      sections: [
        {
          id: 'three-modes',
          title: '값을 전달하는 세 가지 방식',
          blocks: [
            { type: 'diagram', id: 'ownership_modes', caption: '1. 기본 공유 대여(호출부가 소유권 유지) · 2. own T 소유권 이동 · 3. mut T / ref mut T 배타적 제자리 수정' },
            { type: 'code', id: 'own_passing' },
          ],
        },
        {
          id: 'fixing-e1012',
          title: 'E1012(이동된 값 재사용) 오류가 났을 때',
          blocks: [
            { type: 'p', html: '<code>string</code>이나 <code>Vec&lt;\'a&gt;</code> 같은 비-<code>Copy</code> 값을 새 변수에 대입하거나 <code>own</code> 인자로 넘기면 소유권이 이동하며, 이전 변수를 다시 읽으면 <code>E1012</code>가 보고됩니다:' },
            { type: 'code', id: 'own_move_diag' },
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '해결 1 (가장 흔함)', title: '이동 대신 대여로 받기', body: '읽기만 하는 함수라면 시그니처에서 own을 빼서 호출부가 소유권을 유지하게 합니다.', tone: 'ok' },
                { tag: '해결 2', title: '가장 마지막 사용에서 이동', body: '길이 확인이나 출력 같은 대여 작업을 먼저 끝내고 마지막에 own 인자로 넘깁니다.' },
                { tag: '해결 3', title: '명시적 복제 또는 Rc / Arc', body: '독립 복사본이 필요하면 strdup / Vec.clone, 다중 소유 불변 공유에는 Rc 또는 Arc를 씁니다.' },
              ],
            },
          ],
        },
      ],
    },

    refinement: {
      title: '정제 타입·@newtype·컨트랙트',
      summary: '0이 아닌 제수, 배열 경계, 포트 번호 범위를 컴파일 타임에 증명하고 런타임 비용 0으로 보장합니다.',
      lead: '{ v: i64 | v > 0 }처럼 조건식을 타입에 직접 적으면 내장 솔버가 컴파일 중에 검증한 뒤 코드 생성 전에 조건 래퍼를 소거합니다.',
      sections: [
        {
          id: 'refinement-and-newtype',
          title: '{ v: T | P }와 제로 비용 명목형 @newtype',
          blocks: [
            { type: 'p', html: '투명 정제 타입 <code>{ v: i64 | v &gt; 0 }</code>은 0으로 나누기가 불가능함을 <code>@no_trap</code>에 증명합니다. <code>@newtype</code>을 붙이면 기저 타입과 구별되는 명목형(예: <code>Port</code>)이 만들어지며 명령어 비용 0인 <code>make</code> / <code>get</code>과 외부 입력 검증용 <code>try_make</code>가 생성됩니다:' },
            { type: 'code', id: 'refine_safe_div' },
            {
              type: 'callout',
              tone: 'important',
              title: '정적 컨트랙트와 동적 컨트랙트 구분',
              html: '<p>컴파일 타임에 증명 가능한 조건에는 런타임 명령어 0개인 <code>@refines</code> / <code>@returns</code>(<code>tsuzuri prove</code>로 확인)를 쓰고, 런타임 검사로 남길 조건에는 <code>--contracts</code>로 제어되는 <code>@requires</code> / <code>@ensures</code>를 사용합니다.</p>',
            },
          ],
        },
      ],
    },

    collections: {
      title: '컬렉션·문자열·한 줄 JSON',
      summary: 'Array·Vec·Map·HashMap·Iter 선택 기준과 deriving (Encode, Decode) 기반 타입 안전 JSON 직렬화.',
      lead: '12개 컬렉션 모듈, UTF-16 / UTF-8 문자열, RFC 8259 표준 JSON 파서·직렬화기가 외부 패키지 없이 내장되어 있습니다.',
      sections: [
        {
          id: 'choosing-containers',
          title: '컨테이너 선택 표와 Vec / Map 기본 사용법',
          blocks: [
            {
              type: 'table',
              headers: ['타입', '특징', '주요 용도'],
              rows: [
                ['<code>[\'a]</code> (<code>Array</code>) / <code>[\'a; N]</code>', '연속 메모리, O(1) 인덱싱, 제로 카피 슬라이스, 소형 정적 배열 스택 승격', '기본 시퀀스·수치 연산·슬라이스'],
                ['<code>Vec&lt;\'a&gt;</code> / <code>SmallVec&lt;\'a, N&gt;</code>', '제자리 <code>Vec.push</code>와 함수형 <code>Vec.add</code> 모두 지원', '크기가 늘어나는 작업 버퍼'],
                ['<code>Map&lt;\'k, \'v&gt;</code> / <code>Set&lt;\'a&gt;</code>', '오름차순 청크 트리 기반 불변 컨테이너 (<code>Ord</code>)', '정렬 맵·집합 연산'],
                ['<code>HashMap&lt;\'k, \'v&gt;</code> / <code>HashSet&lt;\'a&gt;</code>', '삽입 순서를 유지하는 고속 해시 테이블 (<code>Hash + Eq</code>)', '대량 키 고속 조회'],
                ['<code>Iter</code> / <code>Seq&lt;\'a&gt;</code>', '힙 할당 0 단상화 반복자 / 지연 시퀀스', '중간 배열 없는 변환 파이프라인'],
              ],
            },
            { type: 'code', id: 'coll_vec_map' },
          ],
        },
        {
          id: 'typed-json',
          title: 'deriving (Encode, Decode)를 이용한 보일러플레이트 없는 JSON 변환',
          blocks: [
            { type: 'p', html: '레코드나 공용체에 <code>deriving (Encode, Decode)</code>만 추가하면 바이트 오프셋 오류 보고를 갖춘 UTF-8 JSON 상호 변환이 가능합니다:' },
            { type: 'code', id: 'coll_json' },
          ],
        },
      ],
    },

    numerics: {
      title: '정확한 금액 계산·행렬/텐서·데이터 병렬',
      summary: '이진 반올림 오차가 없는 fix64<S> / Rational과 코어 수에 무관하게 결정론적으로 동작하는 Parallel.',
      lead: '금융 계산용 10진 고정소수점과 기약 유리수부터 행렬·텐서·FFT·멀티코어 데이터 병렬까지 표준 라이브러리 하나로 해결합니다.',
      sections: [
        {
          id: 'exact-and-parallel',
          title: '고정소수점 fix64<S>·유리수 Rational·멀티코어 Parallel',
          blocks: [
            { type: 'p', html: '<code>fix64&lt;2&gt;</code>는 10진 소수점을 정수로 정확히 표현하고 <code>Rational</code>은 약분된 분수로 계산하며, <code>Parallel</code>은 하드웨어와 무관한 고정 청크 경계로 배열 연산을 병렬화합니다:' },
            { type: 'code', id: 'num_exact_money' },
            { type: 'p', html: '과학 계산 및 머신러닝 워크로드용으로 <code>Matrix</code>, <code>MatrixView</code>, <code>Tensor</code>, <code>Linalg</code>(선형방정식, SVD, 고유값, <code>einsum</code>), <code>Fft</code>, <code>Polynomial</code>, <code>RandomTensor</code>, <code>TensorCodec</code>(<code>.npy</code> / <code>.npz</code> / Safetensors)도 기본 제공됩니다.' },
          ],
        },
      ],
    },

    concurrency: {
      title: 'tzroutine·채널·select',
      summary: '경량 M:N 루틴, Send/Sync 컴파일 타임 데이터 레이스 차단, select 다중 채널 대기.',
      lead: 'async/await 함수 색칠 없이 직관적인 동기 스타일 코드로 고동시성 작업을 작성하며 데이터 레이스는 컴파일 타임에 차단됩니다.',
      sections: [
        {
          id: 'routines-and-select',
          title: '구조화된 경계 대기와 select 다중 채널 처리',
          blocks: [
            { type: 'p', html: '<code>main</code>, <code>export def</code>, <code>test</code> 경계는 내부에서 시작된 모든 <code>tzroutine</code>이 끝날 때까지 자동으로 대기하므로 <code>Drop</code> 정리가 누락되지 않습니다. 스레드에 안전하지 않은 <code>Rc</code>나 대여 캡처는 <code>E1013</code>으로 거부되며, <code>select</code>는 <code>Maybe</code>로 채널 수신과 닫힘을 안전하게 구분합니다:' },
            { type: 'code', id: 'conc_select' },
          ],
        },
      ],
    },

    packages: {
      title: '패키지 권한·C ABI 연동·WebAssembly',
      summary: 'Tsuzuri.toml의 [capabilities] 권한 제어, C / Objective-C 연동, macOS .app 및 wasm32 빌드.',
      lead: '하나의 코드베이스에서 5개 호스트용 단독 실행 파일, C 공유 라이브러리, 서명된 macOS .app 번들, WebAssembly를 생성합니다.',
      sections: [
        {
          id: 'capabilities-and-targets',
          title: '패키지 단위 권한 선언과 멀티 타깃 빌드',
          blocks: [
            { type: 'p', html: '<code>Tsuzuri.toml</code>의 <code>[capabilities]</code>에 허용할 호스트 권한(<code>stdio</code>, <code>fs</code>, <code>net</code>, <code>ffi</code> 등)을 명시하여 의존성 업데이트 시 허가되지 않은 OS 접근을 컴파일 타임에 차단합니다:' },
            { type: 'code', id: 'pkg_toml' },
            { type: 'p', html: '<code>@c_layout</code>과 <code>export def</code>를 붙이면 C 헤더(<code>tsuzuri bindgen</code>)와 WebAssembly용 JS / TS 바인딩(<code>--emit bindings-js</code>)을 컴파일러가 직접 출력합니다:' },
            { type: 'code', id: 'pkg_export_wasm' },
            { type: 'code', id: 'pkg_build_cmds' },
          ],
        },
      ],
    },

    kg: {
      title: 'Knowledge Graph와 MCP 서버',
      summary: '수천 토큰을 소모하는 grep 대신 약 90토큰으로 컴파일러가 검증한 타입·소유권·영향 테스트를 조회합니다.',
      lead: 'tsuzuri check나 tsuzuri test를 실행할 때마다 target/tz/kg가 자동 갱신되어 사람과 AI가 정확한 심볼 사실과 영향 범위를 한 번에 조회할 수 있습니다.',
      sections: [
        {
          id: 'token-savings',
          title: '텍스트 검색 대신 컴파일러 검증 사실을 전달하는 이유',
          blocks: [
            { type: 'diagram', id: 'kg_tokens', caption: '37개 코딩 작업 실측 중앙값: ±40줄 grep 대비 호출부 추적 토큰 사용량을 1 / 28.4로 절감합니다.' },
            { type: 'p', html: '전체 파일을 읽어 인자 전달 방식을 추측하는 대신 <code>tsuzuri kg show</code> 한 번으로 타입, 소유권(<code>copy</code> / <code>ref</code> / <code>own</code>), 이펙트, 관련 테스트를 확인합니다:' },
            { type: 'code', id: 'kg_show_out' },
          ],
        },
        {
          id: 'impact-and-mcp',
          title: 'Git 변경분 영향 테스트와 12개 도구 MCP 연동',
          blocks: [
            { type: 'p', html: 'Git 작업 트리 변경분에서 영향받는 심볼과 테스트만 골라 실행하거나 Claude Code, Cursor, VS Code에 <code>tsuzuri mcp</code>를 바로 연결할 수 있습니다:' },
            { type: 'code', id: 'kg_impact_cmds' },
            { type: 'code', id: 'kg_mcp_json' },
          ],
        },
      ],
    },

    testing: {
      title: '단위 테스트·Gen 속성 검증·Bench',
      summary: '인라인 test 블록, 최소 반례를 자동 탐색하는 Gen, 힙 할당 수를 검증하는 Alloc과 자동 보정 Bench.',
      lead: '별도의 테스트 프레임워크 설정 없이 예제 기반 단위 테스트와 난수 기반 속성 테스트·자동 축소(Shrink)를 한 파일에서 실행합니다.',
      sections: [
        {
          id: 'unit-and-gen',
          title: '예제 단언과 Gen.for_all 속성 테스트 결합하기',
          blocks: [
            { type: 'p', html: '<code>Gen.for_all</code>은 결정론적 PCG 난수로 기본 100개의 입력을 검사하며, 조건이 <code>false</code>가 되면 선택 열을 자동 축소해 최소에 가까운 반례와 시드를 출력합니다:' },
            { type: 'code', id: 'test_unit_prop' },
            {
              type: 'callout',
              tone: 'tip',
              title: '힙 할당 횟수와 실행 속도도 함께 검증',
              html: '<p><code>Alloc</code> 모듈로 핫 패스의 힙 할당 횟수가 0회임을 테스트 안에서 검증하고, <code>Bench</code> 모듈과 <code>tsuzuri bench</code>로 반복 횟수를 자동 보정한 마이크로벤치마크를 측정할 수 있습니다.</p>',
            },
          ],
        },
      ],
    },

    'from-others': {
      title: 'Rust·F#·Go 사용자를 위한 대조 가이드',
      summary: '& 없는 대여, 주어 마지막 인자 파이프라인, Result + let!, 구조화 tzroutine을 기존 언어 감각과 비교합니다.',
      lead: 'Rust의 무-GC 소유권, ML / F#의 커링 대수식, Go의 경량 M:N 동시성의 장점을 모으고 일상적인 보일러플레이트를 줄였습니다.',
      sections: [
        {
          id: 'comparison-matrix',
          title: '핵심 개념 및 문법 대조표',
          blocks: [
            {
              type: 'table',
              headers: ['항목', 'Rust / F# / Go 방식', 'Tsuzuri 방식'],
              rows: [
                ['읽기 전용 인자', 'Rust는 정의부와 호출부 모두 <code>&amp;x</code> 필요', '일반 <code>def</code> 인자는 기본 공유 대여이며 호출부에 변수명만 넘깁니다.'],
                ['소유권 이동', 'Rust는 <code>&amp;</code>를 안 쓰면 기본 이동', '소유권을 소비하는 인자에만 <code>own T</code>를 명시합니다.'],
                ['파이프라인 인자 순서', 'Rust 메서드 체인, 타 언어는 함수마다 순서 상이', '107개 전 모듈이 대상을 마지막 인자에 두어 <code>|&gt;</code>와 <code>&gt;&gt;</code>로 연결합니다.'],
                ['오류 전파', 'Rust <code>?</code>, F# <code>let!</code>, Go <code>if err != nil</code>', '반환 타입에 <code>Result</code>를 명시하고 <code>Result { let! x = ... }</code>로 평탄화합니다.'],
                ['동시성', 'Rust 비동기 런타임, Go 분리형 <code>go f()</code>', '<code>tzroutine { ... }</code> 경계 자동 대기 + <code>Send</code> 검사 + <code>select</code>.'],
                ['수치 형변환', '암묵 변환 또는 변환 함수', '암묵적 확장 없이 언제나 <code>x as i64</code>로 명시합니다.'],
              ],
            },
            { type: 'code', id: 'compare_tz_pipeline' },
          ],
        },
      ],
    },

    'cheat-syntax': {
      title: '요약표: 연산자·수식어·@ 속성',
      summary: '파이프라인, 슬라이스, ^0 끝 인덱스, 함수 수식어, 인자 전달 모드 및 주요 @ 속성을 한눈에 찾습니다.',
      lead: 'Tsuzuri 코드에서 낯선 기호나 속성 어노테이션을 만났을 때 바로 확인할 수 있는 빠른 참조표입니다.',
      sections: [
        {
          id: 'operators-table',
          title: '주요 연산자 및 인덱싱 문법',
          blocks: [
            {
              type: 'table',
              headers: ['문법', '의미', '예시'],
              rows: [
                ['<code>x |&gt; f</code>', '왼쪽 값을 오른쪽 함수의 인자로 전달', '<code>items |&gt; Array.map double</code>'],
                ['<code>f &gt;&gt; g</code> / <code>f &lt;&lt; g</code>', '순방향 / 역방향 함수 합성', '<code>String.trim &gt;&gt; String.upper</code>'],
                ['<code>xs[^0]</code>, <code>xs[^1]</code>', '끝 기준 상대 인덱스 (<code>^0</code> = 마지막 요소)', '<code>let last = prices[^0]</code>'],
                ['<code>ref xs[a ..&lt; b]</code>', '반열린 구간 <code>[a, b)</code> 제로 카피 공유 슬라이스', '<code>ref items[1 ..&lt; ^0]</code>'],
                ['<code>ref xs[a ..= b]</code>', '닫힌 구간 <code>[a, b]</code> 제로 카피 공유 슬라이스', '<code>ref items[0 ..= 3]</code>'],
                ['<code>x as T</code>', '명시적 수치 / 비트 변환', '<code>(count as i64) * 100</code>'],
                ['<code>:? T as v</code>', '익명 공용체 및 <code>dyn</code> 타입 테스트 패턴', '<code>| :? string as s -&gt; s</code>'],
              ],
            },
          ],
        },
        {
          id: 'modifiers-and-attrs',
          title: '선언 수식어 및 자주 쓰는 @ 속성',
          blocks: [
            {
              type: 'table',
              headers: ['수식어 / 속성', '적용 위치', '효과'],
              rows: [
                ['<code>pure def</code>', '함수 / 클래스 메서드', '입출력·FFI·시계·난수·공유 가변 상태가 없음을 컴파일 타임에 보장합니다.'],
                ['<code>io def</code>', '함수', '직접 호스트 입출력을 수행함을 선언합니다 (비-<code>io</code>에서 직접 호출 시 <code>E1029</code>).'],
                ['<code>const def</code>', '함수', '<code>const</code> 상수 및 정적 배열 길이 <code>[T; N]</code>에서 컴파일 타임 평가를 허용합니다.'],
                ['<code>own T</code> / <code>mut T</code> / <code>ref T</code>', '매개변수·참조', '소유권 이동 / 배타적 가변 대여 / 읽기 전용 공유 대여.'],
                ['<code>@newtype</code>', '<code>type Name = ...</code>', '런타임 비용 0 명목형을 정의하고 <code>make</code>, <code>try_make</code>, <code>get</code>, <code>get_ref</code>를 생성합니다.'],
                ['<code>@refines P</code> / <code>@returns \\r -&gt; Q</code>', '함수', '컴파일 타임에 증명·소거되는 정적 컨트랙트 (런타임 명령어 0개).'],
                ['<code>@requires P</code> / <code>@ensures \\r -&gt; Q</code>', '함수', '<code>--contracts</code>로 제어되는 런타임 컨트랙트 검사.'],
                ['<code>@no_alloc</code> / <code>@no_trap</code>', '함수', '힙 할당 0회 또는 런타임 트랩 지점 0개를 정적으로 검증합니다.'],
                ['<code>@c_layout</code> / <code>@opaque</code>', '<code>record</code> / <code>union</code>', 'C ABI 필드 레이아웃 고정 / 패키지 외부로 내부 구조 은닉.'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-cli': {
      title: '요약표: CLI 명령과 진단 코드',
      summary: '주요 tsuzuri 하위 명령의 쓰임새와 자주 만나는 E1xxx / W1xxx 진단 코드 해결법.',
      lead: '터미널에서 tsuzuri explain E1012를 실행하면 오프라인에서도 모든 진단 코드의 상세 설명과 예제를 볼 수 있습니다.',
      sections: [
        {
          id: 'cli-commands',
          title: '주요 tsuzuri CLI 하위 명령',
          blocks: [
            {
              type: 'table',
              headers: ['명령어', '용도'],
              rows: [
                ['<code>tsuzuri new &lt;dir&gt;</code>', '<code>Main.tz</code>, <code>Tsuzuri.toml</code>, <code>AGENTS.md</code>, <code>llms.txt</code>가 포함된 새 프로젝트 생성.'],
                ['<code>tsuzuri check [path]</code>', '코드 생성 없이 타입·소유권·이펙트·컨트랙트를 검사하고 <code>target/tz/kg</code> 갱신.'],
                ['<code>tsuzuri run [path]</code> / <code>build</code>', '즉시 실행하거나 네이티브 실행 파일, 공유 라이브러리, <code>.app</code>, <code>.wasm</code> 출력.'],
                ['<code>tsuzuri test [--affected]</code>', '단위·속성 테스트 실행 (<code>--affected</code>로 변경 영향 테스트만 선택 실행).'],
                ['<code>tsuzuri fmt [--check]</code>', '표준 구문 스타일로 소스 정렬 및 검사.'],
                ['<code>tsuzuri kg &lt;query&gt;</code> / <code>mcp</code>', '심볼 사실·호출부·영향 분석·다이어그램 조회 또는 MCP 서버 실행.'],
                ['<code>tsuzuri prove</code>', '정제 타입과 <code>@no_trap</code>의 정적 증명 결과 리포트 출력.'],
                ['<code>tsuzuri explain &lt;code&gt;</code> / <code>guide</code>', '오프라인 오류 코드 해설 또는 내장 가이드 출력.'],
              ],
            },
          ],
        },
        {
          id: 'common-diagnostics',
          title: '자주 발생하는 진단 코드와 해결 방법',
          blocks: [
            {
              type: 'table',
              headers: ['코드', '원인', '해결 방법'],
              rows: [
                ['<code>E1003</code>', '타입 불일치 또는 정제 조건 미증명', '<code>as</code> 형변환을 추가하거나 <code>if</code> 분기·<code>try_make</code>로 범위를 좁힙니다.'],
                ['<code>E1005</code>', '타입 클래스 인스턴스 부재 (비-<code>Copy</code> 요소 복사 등)', '<code>deriving (...)</code>을 추가하거나 대여 기반 <code>Array.fold</code>·<code>Owned.function</code>을 씁니다.'],
                ['<code>E1012</code>', '소유권이 이동된 변수를 다시 사용', '호출 대상 인자를 대여로 바꾸거나(<code>own</code> 제거) 마지막 사용 시점에 이동합니다.'],
                ['<code>E1013</code>', '대여 충돌, 참조 탈출 또는 <code>tzroutine</code>의 비-<code>Send</code> 캡처', '대여 범위를 분리하거나 루틴 간 공유에 <code>Arc</code> / <code>Channel</code>을 사용합니다.'],
                ['<code>E1021</code>', '<code>match</code> 식의 케이스 누락', '진단 메시지에 표시된 누락 변형 분기를 추가합니다.'],
                ['<code>E1029</code>', '<code>pure def</code> 내 부수 효과 또는 비-<code>io</code>에서의 <code>io def</code> 호출', '호출 함수를 <code>io def</code>로 선언하거나 <code>IO { ... }</code>로 감쌉니다.'],
                ['<code>W1006</code> / <code>W1016</code>', '암묵적 깊은 복사 / 이차 시간 복잡도 반복 연결 (<code>--warn perf</code>)', '<code>ref</code>로 대여하거나 반복 배열 연결 대신 <code>Vec</code>에 누적합니다.'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-stdlib': {
      title: '요약표: 표준 라이브러리 모듈 지도',
      summary: '모든 Tsuzuri 표준 라이브러리 모듈을 분야별로 둘러보고 전체 API 사양 페이지로 바로 이동합니다.',
      lead: '2항 수학 연산 등을 제외한 모든 표준 모듈은 처리 대상을 마지막 인자에 두는 파이프라인 규칙을 따릅니다. 모듈 칩을 클릭하면 상세 사양이 열립니다.',
      sections: [
        {
          id: 'all-modules',
          title: '분야별 표준 라이브러리 디렉터리',
          blocks: [
            { type: 'stdlibMap' },
          ],
        },
      ],
    },
  },
};

globalThis.TSUZURI_GUIDE_LANGS.es = {
  ui: {
    metaTitle: 'Documentación de Tsuzuri (綴り) — Manual Visual y Referencia del Lenguaje',
    metaDesc: 'Manual visual, hojas de referencia rápida y especificación completa de 152 páginas para el lenguaje funcional Tsuzuri.',
    skipLink: 'Saltar al contenido principal',
    langSelectAria: 'Seleccionar idioma',
    themeToggleAria: 'Cambiar tema de color',
    mobileNavAria: 'Seleccionar capítulo o página de referencia',
    mobileSearchAria: 'Mostrar u ocultar búsqueda',
    searchPlaceholder: 'Buscar en guía, stdlib, CLI, E1012...',
    shortcutsBtn: 'Atajos',
    keysTitle: 'Atajos de teclado',
    keyNext: 'Página siguiente',
    keyPrev: 'Página anterior',
    keyHNext: 'Siguiente encabezado',
    keyHPrev: 'Encabezado anterior',
    keyHome: 'Tabla de contenidos',
    keySearch: 'Enfocar cuadro de búsqueda',
    keyHelp: 'Abrir o cerrar esta guía',
    keyImeNote: 'Los atajos de una sola tecla se pausan mientras escribes en un campo de texto.',
    keysClose: 'Cerrar',
    guideTab: 'Guía (18)',
    refTab: 'Referencia ({{refCount}})',
    toc: 'Índice',
    recommended: 'Recomendado',
    copy: 'Copiar',
    copied: 'Copiado',
    runVerified: 'tsuzuri run (-O0 / -O3)',
    testVerified: 'Verificado con tsuzuri test',
    checkVerified: 'Verificado con tsuzuri check',
    deepRefTitle: 'Páginas de especificación completa',
    viewSourceMd: 'Ver Markdown en GitHub',
    prevPage: 'Anterior',
    nextPage: 'Siguiente',
    guideBadge: 'Guía',
    refBadge: 'Spec',
    searchStatus: '{{count}} coincidencias',
    searchEmpty: 'No se encontraron capítulos, módulos ni códigos de diagnóstico.',
    refLangNotice: 'El texto completo de las 152 páginas de especificación formal se mantiene actualmente en japonés; la navegación, la búsqueda instantánea y los 18 capítulos de la Guía Visual están en español.',
    refPairedGuide: 'Leer el capítulo correspondiente de la Guía',
    footLangSite: 'Inicio de Tsuzuri',
    footReleases: 'Descargas',
    footVscode: 'Extensión VS Code',
  },

  refLabels: {
    part0: 'Índice General',
    part1: 'Parte 1 · Visión General y Diseño',
    part2: 'Parte 2 · Léxico y Cadenas',
    part3: 'Parte 3 · Expresiones y Funciones',
    part4: 'Parte 4 · Sistema de Tipos',
    part5: 'Parte 5 · Propiedad y Memoria',
    part6: 'Parte 6 · Módulos y Paquetes',
    part7: 'Parte 7 · Concurrencia y Lazy',
    part8: 'Parte 8 · Biblioteca Estándar',
    part9: 'Parte 9 · Compilador y Herramientas',
    groups: {
      'ref-index': 'Índice General',
      'stdlib-conventions': 'Convenciones de argumentos',
      'stdlib-core': 'Núcleo, Errores y Depuración',
      'stdlib-collections': 'Colecciones',
      'stdlib-text': 'Texto y Expresiones Regulares',
      'stdlib-numeric': 'Numéricos, Tensores y SIMD',
      'stdlib-memory': 'Punteros Inteligentes y FFI',
      'stdlib-sync': 'Canales, Sincronía y Paralelismo',
      'stdlib-sys': 'E/S, Sistema y Red',
      'stdlib-encoding': 'JSON, CBOR y Bytes',
      'stdlib-testing': 'Pruebas y Benchmarks',
      'compiler-cli': 'CLI, Opciones y Plataformas',
      'compiler-diag': 'Diagnósticos, Depuración y Política',
      'compiler-interop': 'C ABI, Objective-C y WASM',
      'compiler-kg': 'Knowledge Graph y Servidor MCP',
    },
  },

  home: {
    title: 'Manual Visual y Referencia de Tsuzuri',
    topNote: 'Compiler v{{compilerVersion}} · Apache-2.0',
    topLangLink: 'Sitio Oficial de Presentación',
    topRepoLink: 'GitHub (tsuzuri-docs)',
    headline: 'Un manual visual, hojas de consulta rápida y la especificación completa para escribir código Tsuzuri sólido y veloz, tanto a solas como junto a IA.',
    intro: 'Tsuzuri combina tuberías funcionales currificadas con propiedad única en tiempo de compilación (sin pausas de GC) y un Knowledge Graph integrado. Empieza por los 18 capítulos visuales o consulta cualquiera de las {{refCount}} páginas de especificación.',
    pills: [
      '18 Capítulos Visuales · 5 Idiomas',
      '{{refCount}} Páginas de Spec · {{stdlibModules}} Módulos Stdlib',
      '0 GC · Préstamos Inferidos al Llamar',
      'Knowledge Graph y MCP Integrados',
    ],
    verifiedTitle: 'Ejemplos verificados por el compilador:',
    verifiedBody: 'Cada bloque ejecutable de Tsuzuri en este manual y en las {{refCount}} páginas de referencia pasa tsuzuri check, produce exactamente la misma salida en -O0 y -O3, y ejecuta tsuzuri test en CI.',
    tracks: [
      {
        title: 'Primeros pasos en Tsuzuri',
        steps: [
          { label: 'Tu primer proyecto en 3 minutos', href: '#quickstart' },
          { label: 'Records, Unions y match', href: '#shapes' },
          { label: 'Funciones currificadas y tuberías |>', href: '#pipelines' },
          { label: 'Propiedad y préstamos sin ruido de &', href: '#ownership' },
        ],
      },
      {
        title: 'Coautoría con IA',
        steps: [
          { label: 'Knowledge Graph y servidor MCP', href: '#kg' },
          { label: 'Pruebas unitarias y propiedades Gen', href: '#testing' },
          { label: 'Tipos de refinamiento y @newtype', href: '#refinement' },
        ],
      },
      {
        title: 'Si vienes de Rust, F# o Go',
        steps: [
          { label: 'Guía comparativa de conceptos y sintaxis', href: '#from-others' },
          { label: 'Maybe, Result y bloques planos let!', href: '#errors' },
          { label: 'tzroutine, canales y select', href: '#concurrency' },
        ],
      },
      {
        title: 'Consulta rápida y errores',
        steps: [
          { label: 'Operadores, modificadores y atributos @', href: '#cheat-syntax' },
          { label: 'Comandos CLI y códigos de error comunes', href: '#cheat-cli' },
          { label: 'Mapa de los 107 módulos estándar', href: '#cheat-stdlib' },
        ],
      },
    ],
    refSectionTitle: 'Especificación Completa del Lenguaje y Biblioteca Estándar ({{refCount}} Páginas)',
    refSectionDesc: 'Sincronizada mecánicamente con el binario del compilador Tsuzuri v{{compilerVersion}}, las funciones públicas de std y el catálogo de diagnósticos.',
  },

  parts: {
    start: { title: 'Puesta en marcha', desc: 'Crea, ejecuta y prueba tu primer archivo' },
    model: { title: 'Valores, tipos y tuberías', desc: 'Modela el dominio mediante expresiones' },
    memory: { title: 'Propiedad y garantías estáticas', desc: 'Seguridad de memoria e invariantes con 0 GC' },
    batteries: { title: 'Stdlib, concurrencia y destinos', desc: 'Colecciones, finanzas exactas, rutinas y WASM' },
    ai: { title: 'Humano × IA y verificación', desc: 'Knowledge Graph, MCP y reducción de contraejemplos' },
    cheats: { title: 'Comparativas y chuletas', desc: 'Consultas rápidas al leer o depurar código' },
  },

  chapters: {
    quickstart: {
      title: 'Tu primer proyecto en 3 minutos',
      summary: 'Crea un proyecto, resume un libro de gastos con una tubería y ejecuta una prueba unitaria en el mismo archivo.',
      lead: 'Antes de memorizar reglas gramaticales, construye un pequeño resumen contable desde cero, ejecútalo y verifícalo con una prueba integrada de 4 líneas.',
      sections: [
        {
          id: 'install-run',
          title: '1. Crear y ejecutar un proyecto',
          blocks: [
            { type: 'p', html: 'Instala la extensión de VS Code (<code>tmidorikawa.tsuzuri</code>) o descomprime el archivo CLI independiente para tu sistema. <code>tsuzuri new</code> genera <code>Main.tz</code>, <code>Tsuzuri.toml</code>, <code>AGENTS.md</code> y <code>llms.txt</code> de una sola vez.' },
            { type: 'code', id: 'quickstart_cli' },
            {
              type: 'table',
              headers: ['Comando', 'Cuándo usarlo'],
              rows: [
                ['<code>tsuzuri check</code>', 'Verificación rápida de tipos, exhaustividad, efectos y propiedad; actualiza el Knowledge Graph.'],
                ['<code>tsuzuri run Main.tz</code>', 'Compila y ejecuta al instante.'],
                ['<code>tsuzuri test</code>', 'Ejecuta todos los bloques <code>test "..."</code> del proyecto.'],
                ['<code>tsuzuri fmt</code>', 'Formatea el código fuente de forma canónica según el AST.'],
              ],
            },
          ],
        },
        {
          id: 'ledger-example',
          title: '2. Sumar gastos con una prueba unitaria integrada',
          blocks: [
            { type: 'p', html: 'Sustituye <code>Main.tz</code> por el siguiente código y ejecuta <code>tsuzuri run Main.tz</code> y <code>tsuzuri test</code>:' },
            { type: 'code', id: 'quickstart_ledger' },
            {
              type: 'callout',
              tone: 'tip',
              title: 'Tres detalles clave a primera vista',
              html: '<p>1. <code>ref [Entry]</code> toma prestado el arreglo sin copiar cadenas, y quien llama escribe simplemente <code>paid_total ledger</code> sin llenar el código de <code>&amp;</code>.<br>2. <code>pure def</code> garantiza en compilación cero E/S y cero mutación global oculta.<br>3. <code>test "..."</code> vive junto a la función y se elimina automáticamente de los binarios de producción.</p>',
            },
          ],
        },
      ],
    },

    tour: {
      title: 'Reglas implícitas mínimas',
      summary: 'Sin null, sin conversiones numéricas silenciosas, límites explícitos de efectos y 1 archivo = 1 módulo.',
      lead: 'Tsuzuri reduce la magia implícita casi a cero para que tanto personas como agentes de IA lean exactamente el mismo comportamiento en cada firma.',
      sections: [
        {
          id: 'no-coercion',
          title: 'Conversiones numéricas explícitas con as',
          blocks: [
            { type: 'p', html: 'Tsuzuri jamás ensancha ni trunca números en silencio. Los literales enteros sin sufijo se infieren como <code>i32</code> cuando no hay restricción contextual, y combinar <code>i32</code> con <code>i64</code> o <code>f64</code> requiere <code>as</code> explícito:' },
            { type: 'code', id: 'tour_explicit' },
          ],
        },
        {
          id: 'effects-boundary',
          title: 'pure def frente a io def',
          blocks: [
            { type: 'p', html: 'Las variables son inmutables por defecto. <code>pure def</code> prohíbe E/S, relojes, aleatoriedad y FFI; <code>io def</code> declara E/S directa para que ninguna función pura o normal la invoque por accidente (error <code>E1029</code>):' },
            { type: 'code', id: 'tour_effects' },
          ],
        },
        {
          id: 'three-extensions',
          title: 'Tres extensiones de archivo con un rol claro cada una',
          blocks: [
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: '.tz', title: 'Valores, tipos y pruebas', body: 'Records, unions, funciones, instancias de clases de tipos, puntos de entrada y pruebas inline.', tone: 'accent' },
                { tag: '.tt', title: 'Clases de tipos', body: 'Contratos de interfaz estáticos resueltos en compilación sin sobrecoste de vtable.' },
                { tag: '.tc', title: 'Constructores de cómputo', body: 'Definiciones de flujos personalizados con sintaxis let! y return.' },
              ],
            },
          ],
        },
      ],
    },

    shapes: {
      title: 'Records, Unions y match',
      summary: 'Visualización de "todos los campos juntos" frente a "una sola variante activa", exhaustividad y uniones anónimas.',
      lead: 'En lugar de valores centinela (-1) o punteros nulos, Tsuzuri modela los estados del dominio con records y uniones etiquetadas, deteniendo la compilación si olvidas un caso.',
      sections: [
        {
          id: 'record-vs-union',
          title: 'record agrupa todo; union elige exactamente un caso',
          blocks: [
            { type: 'diagram', id: 'record_vs_union', caption: 'Un record reúne todos los campos con nombre; un union contiene únicamente una variante activa a la vez.' },
            { type: 'p', html: 'Usa <code>{ origin with x = 14 }</code> para producir un nuevo record sin mutar el original, y analiza valores <code>union</code> con <code>match</code>. Omitir cualquier variante detiene la compilación con <code>E1021</code>:' },
            { type: 'code', id: 'shapes_area' },
          ],
        },
        {
          id: 'anonymous-unions',
          title: 'Ramificación ágil con uniones anónimas (A | B)',
          blocks: [
            { type: 'p', html: 'Cuando un parámetro o campo JSON acepta un ID entero o una etiqueta textual sin requerir un enum nominal propio, escribe <code>(i64 | string)</code> y separa los casos con <code>:? T as nombre</code>:' },
            { type: 'code', id: 'shapes_anon_union' },
          ],
        },
      ],
    },

    pipelines: {
      title: 'Funciones currificadas y tuberías |>',
      summary: 'Una sola regla de sujeto al final en los 107 módulos, además de rebanadas sin copia e índices ^0 desde el final.',
      lead: 'Todas las funciones están currificadas y cada módulo de colecciones o texto coloca el dato principal al final, permitiendo encadenar |> sin dudar del orden de argumentos.',
      sections: [
        {
          id: 'subject-last',
          title: 'Un único orden de argumentos en toda la biblioteca estándar',
          blocks: [
            { type: 'diagram', id: 'pipeline_flow', caption: 'Predicados y opciones primero, contenedor al final: la aplicación parcial encaja directamente con |> y >>.' },
            { type: 'p', html: 'Tanto en <code>Array</code> como en <code>Vec</code>, <code>Map</code>, <code>String</code> o <code>Iter</code>, las transformaciones se leen de arriba abajo:' },
            { type: 'code', id: 'pipelines_subject_last' },
          ],
        },
        {
          id: 'slices-caret',
          title: 'Rebanadas sin copia e índices relativos al final ^k',
          blocks: [
            { type: 'p', html: 'Un índice literal negativo como <code>xs[-1]</code> emite la advertencia <code>W1014</code> y aborta en ejecución. En su lugar, <code>^0</code> apunta al último elemento, <code>^1</code> al penúltimo, y <code>ref xs[a ..&lt; b]</code> / <code>ref xs[a ..= b]</code> crean vistas prestadas sin copiar memoria:' },
            { type: 'code', id: 'pipelines_slices' },
          ],
        },
      ],
    },

    errors: {
      title: 'Maybe, Result y bloques let!',
      summary: 'Convierte pirámides de match anidados en código lineal sin excepciones ocultas.',
      lead: 'Tsuzuri no tiene excepciones no verificadas. La ausencia opcional usa Maybe, los fallos con causa usan Result y let! mantiene plana la lógica.',
      sections: [
        {
          id: 'nested-vs-flat',
          title: 'De pirámides match a flujo lineal con Result { let! ... }',
          blocks: [
            {
              type: 'split',
              left: {
                tag: 'match anidado manual',
                title: 'Cada paso empuja la lógica hacia la derecha',
                desc: 'Reenviar Error manualmente oculta el cálculo principal.',
                codeId: 'errors_nested',
              },
              right: {
                tag: 'Result { let! ... }',
                title: 'Cortocircuito temprano y tipo explícito',
                desc: 'let! extrae Ok y devuelve Error de inmediato si algún paso falla.',
                codeId: 'errors_flat',
                tone: 'accent',
              },
            },
          ],
        },
        {
          id: 'when-to-use-what',
          title: 'Qué mecanismo elegir en cada caso',
          blocks: [
            {
              type: 'table',
              headers: ['Situación', 'Mecanismo', 'Comportamiento'],
              rows: [
                ['Una clave o elemento puede no existir', '<code>Maybe&lt;\'a&gt;</code> (<code>Map.get</code>, <code>try_make</code>)', 'Combínalo con <code>Maybe { let! ... }</code> o <code>Maybe.or valor</code>.'],
                ['E/S, parseo o validación puede fallar con motivo', '<code>Result&lt;\'ok, \'err&gt;</code>', 'Encadénalo con <code>Result { let! ... }</code>; el tipo obliga a tratarlo.'],
                ['Capturar desbordamiento entero dentro de una función', '<code>@checked</code> + <code>try ... with</code>', 'Convierte el desbordamiento aritmético local en un valor seguro.'],
                ['Error lógico (índice fuera de rango, división por cero)', 'Trampa determinista', 'Detiene al instante; elimínalo en compilación con tipos de refinamiento.'],
              ],
            },
          ],
        },
      ],
    },

    typeclasses: {
      title: 'Genéricos y clases de tipos (.tt)',
      summary: 'Interfaces monomorfizadas en compilación, deriving automático y dyn explícito cuando hace falta.',
      lead: 'Los parámetros de tipo llevan apóstrofo inicial (\'a). El comportamiento compartido se declara en archivos .tt y se compila a llamadas directas sin coste de ejecución.',
      sections: [
        {
          id: 'tt-and-instance',
          title: 'Declarar una clase en .tt e implementar instance en .tz',
          blocks: [
            { type: 'p', html: 'Las declaraciones <code>class</code> viven en archivos <code>.tt</code> y las implementaciones <code>instance</code> en <code>.tz</code>. Las instancias solapadas se rechazan en compilación (<code>E1016</code>):' },
            { type: 'code', id: 'tc_decl' },
            { type: 'code', id: 'tc_use' },
          ],
        },
        {
          id: 'deriving-and-dyn',
          title: '8 clases deriving integradas y dyn explícito',
          blocks: [
            { type: 'p', html: 'Añade <code>deriving (Eq, Ord, Hash, Display, Default, Arbitrary, Encode, Decode)</code> para generar implementaciones sin código repetitivo. Solo cuando necesites mezclar distintos tipos concretos en una misma colección, activa el despacho dinámico con <code>dyn NombreClase</code> y <code>Dyn.of</code>.' },
          ],
        },
      ],
    },

    ownership: {
      title: 'Propiedad, préstamos y solución a E1012',
      summary: 'Cómo la propiedad única libera memoria sin GC y cómo resolver E1012 en segundos.',
      lead: 'Cada valor en el heap tiene un único propietario y se libera de forma determinista al salir del ámbito. Como la mayoría de funciones solo leen, el préstamo compartido es el modo por defecto.',
      sections: [
        {
          id: 'three-modes',
          title: 'Tres formas de pasar un valor',
          blocks: [
            { type: 'diagram', id: 'ownership_modes', caption: '1. Préstamo compartido por defecto · 2. own T transfiere la propiedad · 3. mut T / ref mut T modifica en exclusiva.' },
            { type: 'code', id: 'own_passing' },
          ],
        },
        {
          id: 'fixing-e1012',
          title: 'Cómo corregir E1012 (uso de valor movido)',
          blocks: [
            { type: 'p', html: 'Reasignar un valor no <code>Copy</code> (como <code>string</code> o <code>Vec&lt;\'a&gt;</code>) o pasarlo a un parámetro <code>own</code> transfiere su propiedad. Leer la variable anterior produce <code>E1012</code>:' },
            { type: 'code', id: 'own_move_diag' },
            {
              type: 'cards',
              cols: 3,
              items: [
                { tag: 'Solución 1 (Más común)', title: 'Prestar en vez de mover', body: 'Recibe T / ref T en la función auxiliar para que quien llama conserve la propiedad.', tone: 'ok' },
                { tag: 'Solución 2', title: 'Mover en el último uso', body: 'Haz primero las lecturas y deja la llamada con own T para el final.' },
                { tag: 'Solución 3', title: 'Clon explícito o Rc / Arc', body: 'Usa strdup / Vec.clone para una copia independiente, o Rc / Arc para compartir datos inmutables.' },
              ],
            },
          ],
        },
      ],
    },

    refinement: {
      title: 'Tipos de refinamiento, @newtype y contratos',
      summary: 'Demuestra divisores no nulos, límites de arreglos e invariantes de dominio en compilación con coste cero.',
      lead: 'Escribe condiciones directamente en el tipo como { v: i64 | v > 0 }. El solucionador interno las verifica al compilar y borra el envoltorio antes de generar código.',
      sections: [
        {
          id: 'refinement-and-newtype',
          title: 'Eliminar trampas con { v: T | P } y @newtype',
          blocks: [
            { type: 'p', html: 'Un tipo de refinamiento transparente <code>{ v: i64 | v &gt; 0 }</code> demuestra a <code>@no_trap</code> que jamás habrá división por cero. Con <code>@newtype</code> creas además un tipo nominal distinto (como <code>Port</code>) con <code>make</code> / <code>get</code> sin coste y validación de entrada mediante <code>try_make</code>:' },
            { type: 'code', id: 'refine_safe_div' },
            {
              type: 'callout',
              tone: 'important',
              title: 'Contratos estáticos frente a dinámicos',
              html: '<p>Usa <code>@refines</code> y <code>@returns</code> (verificados en compilación y con <code>tsuzuri prove</code> sin instrucciones en ejecución) cuando el llamador puede demostrar la condición, y <code>@requires</code> / <code>@ensures</code> para comprobaciones dinámicas controladas con <code>--contracts</code>.</p>',
            },
          ],
        },
      ],
    },

    collections: {
      title: 'Colecciones, texto y JSON en una línea',
      summary: 'Guía rápida para elegir Array, Vec, Map, HashMap o Iter, más serialización JSON tipada.',
      lead: 'Tsuzuri incluye 12 módulos de colecciones, texto UTF-16 / UTF-8 y JSON conforme a RFC 8259 sin dependencias externas.',
      sections: [
        {
          id: 'choosing-containers',
          title: 'Elección de contenedores y uso cotidiano de Vec / Map',
          blocks: [
            {
              type: 'table',
              headers: ['Tipo', 'Puntos fuertes', 'Uso habitual'],
              rows: [
                ['<code>[\'a]</code> (<code>Array</code>) / <code>[\'a; N]</code>', 'Memoria contigua, índice O(1), rebanadas sin copia, promoción a pila', 'Secuencia general, cálculo numérico y vistas'],
                ['<code>Vec&lt;\'a&gt;</code> / <code>SmallVec&lt;\'a, N&gt;</code>', 'Adición O(1) amortizada con <code>Vec.push</code> o funcional con <code>Vec.add</code>', 'Buffers dinámicos de trabajo'],
                ['<code>Map&lt;\'k, \'v&gt;</code> / <code>Set&lt;\'a&gt;</code>', 'Árbol inmutable ordenado por bloques (<code>Ord</code>)', 'Mapas ordenados y actualizaciones funcionales'],
                ['<code>HashMap&lt;\'k, \'v&gt;</code> / <code>HashSet&lt;\'a&gt;</code>', 'Tabla hash rápida que conserva el orden de inserción (<code>Hash + Eq</code>)', 'Búsquedas intensivas por clave'],
                ['<code>Iter</code> / <code>Seq&lt;\'a&gt;</code>', 'Iteradores en pila sin asignaciones / secuencias perezosas', 'Cadenas de transformación sin arreglos intermedios'],
              ],
            },
            { type: 'code', id: 'coll_vec_map' },
          ],
        },
        {
          id: 'typed-json',
          title: 'JSON sin código repetitivo mediante deriving (Encode, Decode)',
          blocks: [
            { type: 'p', html: 'Añade <code>deriving (Encode, Decode)</code> a tus records y unions para serializar y validar JSON UTF-8 con posición exacta de byte en caso de error:' },
            { type: 'code', id: 'coll_json' },
          ],
        },
      ],
    },

    numerics: {
      title: 'Dinero exacto, matrices y paralelismo',
      summary: 'Punto fijo decimal fix64<S>, racionales exactos, tensores y procesamiento multinúcleo determinista.',
      lead: 'Evita errores de redondeo binario en importes monetarios con fix64<S> y r64, y reparte cálculos entre núcleos con resultados reproducibles.',
      sections: [
        {
          id: 'exact-and-parallel',
          title: 'Punto fijo fix64<S>, fracciones Rational y Parallel',
          blocks: [
            { type: 'p', html: '<code>fix64&lt;2&gt;</code> almacena decimales en base 10 de forma exacta, <code>Rational</code> opera con fracciones irreducibles y <code>Parallel</code> divide arreglos con fronteras deterministas independientes del hardware:' },
            { type: 'code', id: 'num_exact_money' },
            { type: 'p', html: 'Para cálculo científico e IA, la biblioteca estándar incorpora también <code>Matrix</code>, <code>MatrixView</code>, <code>Tensor</code>, <code>Linalg</code> (SVD, QR, Cholesky, <code>einsum</code>), <code>Fft</code>, <code>Polynomial</code>, <code>RandomTensor</code> y <code>TensorCodec</code> (<code>.npy</code> / <code>.npz</code> / Safetensors).' },
          ],
        },
      ],
    },

    concurrency: {
      title: 'tzroutine, canales y select',
      summary: 'Rutinas ligeras M:N, prevención estática de carreras con Send/Sync y espera justa multicanal.',
      lead: 'Lanza miles de tzroutines sin teñir tus funciones de async/await mientras el compilador impide carreras de datos antes de ejecutar.',
      sections: [
        {
          id: 'routines-and-select',
          title: 'Espera estructurada en fronteras y select multicanal',
          blocks: [
            { type: 'p', html: 'Cada frontera <code>main</code>, <code>export def</code> y <code>test</code> espera automáticamente a todas las <code>tzroutine</code> hijas para no perder limpiezas <code>Drop</code>. Las capturas deben cumplir <code>Send</code> (rechazando <code>Rc</code> o préstamos con <code>E1013</code>), y <code>select</code> coordina envíos, recepciones y cierre de canales:' },
            { type: 'code', id: 'conc_select' },
          ],
        },
      ],
    },

    packages: {
      title: 'Paquetes, FFI nativo y WebAssembly',
      summary: 'Permisos [capabilities] en Tsuzuri.toml, C ABI / Objective-C sin envoltorios y compilación a wasm32.',
      lead: 'Compila un mismo código fuente a binarios nativos en 5 plataformas, bibliotecas compartidas C, paquetes .app firmados en macOS o WebAssembly.',
      sections: [
        {
          id: 'capabilities-and-targets',
          title: 'Permisos por capacidades y salidas multiplataforma',
          blocks: [
            { type: 'p', html: '<code>Tsuzuri.toml</code> declara explícitamente las capacidades permitidas (<code>stdio</code>, <code>fs</code>, <code>net</code>, <code>ffi</code>, etc.) para que ninguna dependencia adquiera privilegios del sistema en silencio:' },
            { type: 'code', id: 'pkg_toml' },
            { type: 'p', html: 'Combina <code>@c_layout</code> y <code>export def</code> para exponer funciones por C ABI o WebAssembly y generar cabeceras C o enlaces JS / TS desde el propio compilador:' },
            { type: 'code', id: 'pkg_export_wasm' },
            { type: 'code', id: 'pkg_build_cmds' },
          ],
        },
      ],
    },

    kg: {
      title: 'Knowledge Graph y servidor MCP',
      summary: 'Entrega a los agentes de IA hechos exactos del compilador en ~90 tokens en lugar de gastar miles con grep.',
      lead: 'Cada tsuzuri check o tsuzuri test actualiza automáticamente target/tz/kg para consultar tipos, propiedad, llamadores y pruebas afectadas en una sola llamada.',
      sections: [
        {
          id: 'token-savings',
          title: 'Por qué los hechos del compilador superan a la búsqueda de texto',
          blocks: [
            { type: 'diagram', id: 'kg_tokens', caption: 'Mediana en 37 tareas reales: tsuzuri kg reduce los tokens hasta 28.4 veces frente a ventanas grep de ±40 líneas.' },
            { type: 'p', html: 'En vez de leer archivos enteros para adivinar si un parámetro se copia, se presta o se mueve, <code>tsuzuri kg show</code> devuelve los hechos verificados:' },
            { type: 'code', id: 'kg_show_out' },
          ],
        },
        {
          id: 'impact-and-mcp',
          title: 'Pruebas de impacto desde Git diff y servidor MCP de 12 herramientas',
          blocks: [
            { type: 'p', html: 'Rastrea el impacto transitivo de tus cambios locales, ejecuta solo las pruebas afectadas o conecta <code>tsuzuri mcp</code> a Claude Code, Cursor o VS Code:' },
            { type: 'code', id: 'kg_impact_cmds' },
            { type: 'code', id: 'kg_mcp_json' },
          ],
        },
      ],
    },

    testing: {
      title: 'Pruebas unitarias, reducción Gen y Bench',
      summary: 'Bloques test integrados, reducción determinista de contraejemplos con Gen, control Alloc y Bench.',
      lead: 'Mantén pruebas unitarias rápidas y pruebas basadas en propiedades justo debajo de las funciones que verifican, sin configurar herramientas externas.',
      sections: [
        {
          id: 'unit-and-gen',
          title: 'Combinar aserciones concretas con Gen.for_all',
          blocks: [
            { type: 'p', html: '<code>Gen.for_all</code> ejecuta 100 casos aleatorios deterministas (PCG) por defecto; si una propiedad falla, reduce automáticamente las elecciones hasta encontrar un contraejemplo mínimo e imprime la semilla exacta:' },
            { type: 'code', id: 'test_unit_prop' },
            {
              type: 'callout',
              tone: 'tip',
              title: 'Verifica asignaciones de memoria y velocidad con el mismo binario',
              html: '<p>Usa <code>Alloc</code> para comprobar cero asignaciones en el heap dentro de rutas críticas, y ejecuta <code>tsuzuri bench</code> con <code>Bench</code> para microbenchmarks autocalibrados.</p>',
            },
          ],
        },
      ],
    },

    'from-others': {
      title: 'Si vienes de Rust, F# o Go',
      summary: 'Traduce tus hábitos actuales a los préstamos inferidos, tuberías currificadas y tzroutines de Tsuzuri.',
      lead: 'Tsuzuri reúne la propiedad sin GC de Rust, las expresiones algebraicas currificadas de ML/F# y la concurrencia M:N de Go eliminando la fricción cotidiana.',
      sections: [
        {
          id: 'comparison-matrix',
          title: 'Equivalencias rápidas de conceptos',
          blocks: [
            {
              type: 'table',
              headers: ['Tema', 'Costumbre en Rust / F# / Go', 'En Tsuzuri'],
              rows: [
                ['Argumentos de solo lectura', 'Rust exige <code>&amp;x</code> al definir y al llamar', 'Los parámetros normales de <code>def</code> se prestan por defecto; pasas <code>nums</code> tal cual.'],
                ['Transferencia de propiedad', 'Rust mueve por defecto si no escribes <code>&amp;</code>', 'Escribe <code>own T</code> en la firma cuando la función consume el valor.'],
                ['Orden en tuberías', 'Rust encadena métodos; en otros varía el orden', 'Los 107 módulos dejan el sujeto al final para usar <code>|&gt;</code> y <code>&gt;&gt;</code> de forma uniforme.'],
                ['Propagación de errores', 'Rust <code>?</code>; F# <code>let!</code>; Go <code>if err != nil</code>', '<code>Result</code> explícito en el retorno, aplanado con <code>Result { let! x = ... }</code>.'],
                ['Concurrencia', 'Runtimes <code>async</code> en Rust; <code>go f()</code> suelto en Go', '<code>tzroutine { ... }</code> con espera en fronteras + <code>Send</code> + <code>select</code>.'],
                ['Conversiones numéricas', 'Implícitas o con funciones', 'Sin conversión implícita; siempre <code>x as i64</code>.'],
              ],
            },
            { type: 'code', id: 'compare_tz_pipeline' },
          ],
        },
      ],
    },

    'cheat-syntax': {
      title: 'Chuleta: Operadores, modificadores y @',
      summary: 'Consulta rápida de tuberías, rebanadas, índice final ^0, modificadores de función y atributos @.',
      lead: 'Guarda esta página para consultar al instante cualquier símbolo o atributo en archivos fuente de Tsuzuri.',
      sections: [
        {
          id: 'operators-table',
          title: 'Operadores principales e indexación',
          blocks: [
            {
              type: 'table',
              headers: ['Sintaxis', 'Significado', 'Ejemplo'],
              rows: [
                ['<code>x |&gt; f</code>', 'Pasa <code>x</code> como argumento a <code>f</code>', '<code>items |&gt; Array.map double</code>'],
                ['<code>f &gt;&gt; g</code> / <code>f &lt;&lt; g</code>', 'Composición funcional directa / inversa', '<code>String.trim &gt;&gt; String.upper</code>'],
                ['<code>xs[^0]</code>, <code>xs[^1]</code>', 'Índice desde el final (<code>^0</code> = último elemento)', '<code>let last = prices[^0]</code>'],
                ['<code>ref xs[a ..&lt; b]</code>', 'Rebanada compartida semiabierta <code>[a, b)</code> sin copia', '<code>ref items[1 ..&lt; ^0]</code>'],
                ['<code>ref xs[a ..= b]</code>', 'Rebanada compartida cerrada <code>[a, b]</code> sin copia', '<code>ref items[0 ..= 3]</code>'],
                ['<code>x as T</code>', 'Conversión explícita numérica o de bits', '<code>(count as i64) * 100</code>'],
                ['<code>:? T as v</code>', 'Patrón de prueba de tipo en unión anónima o <code>dyn</code>', '<code>| :? string as s -&gt; s</code>'],
              ],
            },
          ],
        },
        {
          id: 'modifiers-and-attrs',
          title: 'Modificadores de declaración y atributos @ frecuentes',
          blocks: [
            {
              type: 'table',
              headers: ['Modificador / Atributo', 'Dónde', 'Efecto'],
              rows: [
                ['<code>pure def</code>', 'Función / método', 'Garantía estática de cero E/S, FFI, relojes, azar o estado mutable compartido.'],
                ['<code>io def</code>', 'Función', 'Declara E/S directa; llamarla desde código no <code>io</code> produce <code>E1029</code>.'],
                ['<code>const def</code>', 'Función', 'Evaluable en tiempo de compilación en <code>const</code> y longitudes <code>[T; N]</code>.'],
                ['<code>own T</code> / <code>mut T</code> / <code>ref T</code>', 'Parámetros y refs', 'Mover propiedad / préstamo mutable exclusivo / préstamo compartido de lectura.'],
                ['<code>@newtype</code>', '<code>type Name = ...</code>', 'Envoltorio nominal sin coste con <code>make</code>, <code>try_make</code>, <code>get</code> y <code>get_ref</code>.'],
                ['<code>@refines P</code> / <code>@returns \\r -&gt; Q</code>', 'Función', 'Precondición y poscondición estáticas (0 instrucciones en ejecución).'],
                ['<code>@requires P</code> / <code>@ensures \\r -&gt; Q</code>', 'Función', 'Contratos en tiempo de ejecución controlados con <code>--contracts</code>.'],
                ['<code>@no_alloc</code> / <code>@no_trap</code>', 'Función', 'Verifica estáticamente cero asignaciones de heap o cero puntos de trampa.'],
                ['<code>@c_layout</code> / <code>@opaque</code>', '<code>record</code> / <code>union</code>', 'Disposición compatible con C ABI / oculta campos internos fuera del paquete.'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-cli': {
      title: 'Chuleta: Comandos CLI y códigos de error',
      summary: 'Qué subcomando tsuzuri ejecutar y cómo resolver los diagnósticos E1xxx / W1xxx más habituales.',
      lead: 'Ejecuta tsuzuri explain E1012 en tu terminal en cualquier momento para leer la explicación detallada sin conexión.',
      sections: [
        {
          id: 'cli-commands',
          title: 'Subcomandos esenciales de tsuzuri',
          blocks: [
            {
              type: 'table',
              headers: ['Comando', 'Propósito'],
              rows: [
                ['<code>tsuzuri new &lt;dir&gt;</code>', 'Crea un proyecto con <code>Main.tz</code>, <code>Tsuzuri.toml</code>, <code>AGENTS.md</code> y <code>llms.txt</code>.'],
                ['<code>tsuzuri check [path]</code>', 'Verifica tipos, propiedad, efectos y contratos sin generar código; actualiza <code>target/tz/kg</code>.'],
                ['<code>tsuzuri run [path]</code> / <code>build</code>', 'Ejecuta al instante o genera binario nativo, biblioteca compartida, <code>.app</code> o <code>.wasm</code>.'],
                ['<code>tsuzuri test [--affected]</code>', 'Ejecuta pruebas unitarias y de propiedades (<code>--affected</code> filtra por impacto).'],
                ['<code>tsuzuri fmt [--check]</code>', 'Formatea el código fuente de manera canónica.'],
                ['<code>tsuzuri kg &lt;query&gt;</code> / <code>mcp</code>', 'Consulta hechos de símbolos, llamadores, impacto, diagramas o inicia el servidor MCP.'],
                ['<code>tsuzuri prove</code>', 'Muestra el informe de verificación estática de refinamientos y <code>@no_trap</code>.'],
                ['<code>tsuzuri explain &lt;code&gt;</code> / <code>guide</code>', 'Muestra explicaciones del catálogo de errores o guías integradas.'],
              ],
            },
          ],
        },
        {
          id: 'common-diagnostics',
          title: 'Diagnósticos frecuentes y solución rápida',
          blocks: [
            {
              type: 'table',
              headers: ['Código', 'Causa', 'Solución habitual'],
              rows: [
                ['<code>E1003</code>', 'Incompatibilidad de tipos o refinamiento no demostrado', 'Añade <code>as</code> explícito, unifica ramas o acota el rango con <code>if</code> / <code>try_make</code>.'],
                ['<code>E1005</code>', 'Falta instancia de clase de tipos (p. ej., copia no <code>Copy</code>)', 'Añade <code>deriving (...)</code>, recorre por préstamo con <code>Array.fold</code> o usa <code>Owned.function</code>.'],
                ['<code>E1012</code>', 'Uso de un valor cuya propiedad ya se movió', 'Pasa por préstamo (quita <code>own</code>) o deja el movimiento para el último uso.'],
                ['<code>E1013</code>', 'Conflicto de préstamos, escape de referencia o captura no <code>Send</code> en <code>tzroutine</code>', 'Acorta el ámbito del préstamo o comparte estado con <code>Arc</code> / <code>Channel</code>.'],
                ['<code>E1021</code>', 'Expresión <code>match</code> no exhaustiva', 'Cubre todas las variantes faltantes indicadas por el compilador.'],
                ['<code>E1029</code>', 'Efecto dentro de <code>pure def</code> o llamada directa a <code>io def</code> desde no <code>io</code>', 'Marca al llamador como <code>io def</code> o difiere la acción en <code>IO { ... }</code>.'],
                ['<code>W1006</code> / <code>W1016</code>', 'Copia profunda implícita / concatenación cuadrática (<code>--warn perf</code>)', 'Presta con <code>ref</code> o acumula en <code>Vec</code> en lugar de concatenar arreglos en bucle.'],
              ],
            },
          ],
        },
      ],
    },

    'cheat-stdlib': {
      title: 'Chuleta: Mapa de la biblioteca estándar',
      summary: 'Explora todos los módulos estándar de Tsuzuri por categoría y abre su especificación completa.',
      lead: 'Salvo operaciones matemáticas binarias como Int.min, todos los módulos colocan el dato principal en el último parámetro. Haz clic en cualquier módulo para abrir su referencia completa.',
      sections: [
        {
          id: 'all-modules',
          title: 'Directorio categorizado de la biblioteca estándar',
          blocks: [
            { type: 'stdlibMap' },
          ],
        },
      ],
    },
  },
};

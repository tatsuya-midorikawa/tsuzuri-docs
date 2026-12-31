# Tsuzuri 言語リファレンス 総合目次

本書は、静的型付け・所有権モデル・関数型構文・LLVM バックエンドを備えたプログラミング言語 **Tsuzuri 2026.12.30+stable.2** の公式言語リファレンスです。言語の設計思想から字句・構文規則、型システム、所有権と借用、モジュール管理、軽量並行処理（`tzroutine`）、全標準ライブラリモジュール、およびコンパイラ・ツールチェーン仕様までを全 9 部構成で網羅しています。

## 学習順序ガイド

はじめて Tsuzuri に触れる方は、以下の順序で読み進めることで段階的に全体像を習得できます。

1. **導入と全体像の把握**: [Tsuzuri とは](./overview/introduction.md) で言語の特徴を掴み、[CLI とサブコマンド](./compiler/cli.md) の手順でプロジェクトを作成・実行します。
2. **基本構文と関数型スタイル**: [束縛と値](./expressions/bindings-and-values.md)、[関数定義とカリー化](./expressions/functions.md)、[パターンマッチング](./expressions/pattern-matching.md)、[レコード型](./types/records.md)、[判別共用体（union）](./types/unions.md) を読み、式指向のデータモデリングを学びます。
3. **所有権と借用規約**: [所有権とムーブ](./ownership/ownership-and-move.md) と [借用と参照](./ownership/borrowing.md) で、GC なしでメモリ安全性を保証する規則と共有借用既定引数・スライス構文を理解します。
4. **実用アプリケーション構築**: [パッケージ管理](./modules/packages.md)、[標準ライブラリの設計規約と引数順序](./stdlib/conventions.md)、[IO](./stdlib/sys/io.md)、[tzroutine による軽量並行処理](./concurrency/tzroutine.md) へ進みます。

## 目的別クイックナビゲーション

| やりたいこと・調べたいこと | 参照先ページ |
| --- | --- |
| コンパイラの導入・サブコマンドの使い方を知りたい | [CLI とサブコマンド](./compiler/cli.md)・[コンパイラオプションと環境変数](./compiler/options.md) |
| エラーコード（`E1012` 等）や警告の意味を調べたい | [診断メッセージとエラーコード](./compiler/diagnostics.md) |
| スライス範囲演算子・末尾相対添字 `^k`・安定性ポリシーを知りたい | [安定性と互換性ポリシー](./compiler/stability.md)・[Slice](./stdlib/numeric/slice.md)・[Array](./stdlib/collections/array.md) |
| 配列境界・ドメイン制約・ゼロコストノミナル型（`@newtype`）を静的に保証したい | [リファインメント型と `@newtype`](./types/refinement-types.md)・[コントラクトと属性](./expressions/contracts-and-attributes.md) |
| 所有権エラーや借用の競合・ライフタイムを解決したい | [所有権とムーブ](./ownership/ownership-and-move.md)・[借用と参照](./ownership/borrowing.md)・[ライフタイムとリージョン](./ownership/lifetimes.md) |
| パイプライン `\|>` に合わせた標準ライブラリの引数順を確認したい | [標準ライブラリの設計規約と引数順序](./stdlib/conventions.md) |
| C / C++ / C# / Python や WebAssembly（JS / TS）と連携したい | [ネイティブ連携と C ABI](./compiler/native-interop.md)・[WebAssembly 出力](./compiler/webassembly.md) |
| macOS で AppKit・Foundation などの Objective-C API を呼び出したい | [Objective-C 連携（`extern class` と `ObjC`）](./compiler/objective-c.md)・[MainThread](./stdlib/sync/mainthread.md) |
| macOS アプリケーションバンドル（`.app`）をビルド・署名・配布したい | [macOS アプリケーションバンドル（`--emit app`）](./compiler/macos-app-bundle.md)・[Env](./stdlib/sys/env.md) |
| 並行処理・チャネル通信・データ並列計算を書きたい | [tzroutine による軽量並行処理](./concurrency/tzroutine.md)・[select 式](./concurrency/select.md)・[Parallel](./stdlib/sync/parallel.md) |
| AI エージェント（MCP・知識グラフ・ガイド）と連携したい | [MCP サーバー](./compiler/mcp.md)・[知識グラフ](./compiler/knowledge-graph.md)・[図表の自動生成](./compiler/diagrams.md) |

---

## 第1部: 言語の概要と設計思想

- [Tsuzuri とは](./overview/introduction.md) — 言語の特徴、コア機能、最小プログラムから見る全体像
- [設計思想とパフォーマンス戦略](./overview/design-philosophy.md) — 明示性・決定性・LLVM ネイティブ最適化を両立する設計原則
- [他言語との比較](./overview/comparison.md) — Rust・F#・Go・C++ との設計上の共通点と相違点

## 第2部: 字句構造・リテラル・文字列

- [字句構造・キーワード・文区切り](./syntax/lexical-structure.md) — 文字コード、コメント、予約語、トークン規則、インデントと文の区切り
- [リテラル](./syntax/literals.md) — 整数・2 進/10 進浮動小数点・任意精度整数・真偽値・文字・バイトリテラルの記法
- [文字列リテラルと文字コード表現](./syntax/strings.md) — UTF-16 `string` と UTF-8 `utf8string` の表現モデルとエスケープ規則
- [文字列補間と書式指定](./syntax/string-interpolation.md) — `$"..."` / `u8$"..."` による式埋め込みと整列・基数・精度のフォーマット指定子

## 第3部: 値・式・関数・制御構造

- [束縛と値](./expressions/bindings-and-values.md) — 不変束縛 `let`、可変束縛 `let mut`、コンパイル時定数 `const` と `const def`
- [演算子と式](./expressions/operators.md) — 算術・比較・論理・ビット・パイプライン `|>`・関数合成 `>>` / `<<` と参照オペランド
- [関数定義とカリー化](./expressions/functions.md) — `def` シグネチャ、カリー化と部分適用、純粋関数 `pure def`、直接実行 I/O 関数 `io def`、再帰 `rec` / `and` と末尾呼び出し
- [ラムダ式とクロージャ](./expressions/lambdas.md) — `\x y -> ...` の構文、外側スコープの環境捕捉規則、クロージャの表現と最適化
- [関数型の書き方の性能指針](./expressions/functional-performance.md) — 実行時間が要素数の 2 乗に比例する追記・コピー・添字アクセスと `--warn perf`（`W1016`）、コールバックの渡し方、速度を測るビルド条件
- [コントラクトと属性](./expressions/contracts-and-attributes.md) — 動的コントラクト `@requires`・`@ensures`、静的リファインメントコントラクト `@refines`・`@returns`、エフェクト属性 `@no_alloc` 等、`@newtype`・`@checked`・`@cpu`・`@cfg`・`@trusted`・`@inlinable`・`@opaque`
- [条件分岐（if 式）](./expressions/conditionals.md) — `if ... then ... else ...`、`elif`、`unit` を返す `else` 省略形、型の統一、分岐予測ヒント `Bool.likely` / `Bool.unlikely`
- [反復処理（for・while）](./expressions/loops.md) — コレクション・範囲走査 `for ... in`（`..<` / `..=`）、`for ... to/downto`、`while`、`break` / `continue`
- [パターンマッチングと match 式](./expressions/pattern-matching.md) — 構造分解、OR / AND パターン、型テスト `:?`、`when` ガード、網羅性と到達不能検査
- [アクティブパターン](./expressions/active-patterns.md) — 値を論理的なビューへ分解・変換する完全アクティブパターンと部分アクティブパターン
- [コンピュテーション式](./expressions/computation-expressions.md) — `.tc` ビルダー定義、`let!` / `do!` / `and!` / `match!` / `return` の展開規則とゼロコスト特殊化
- [例外処理とエラーハンドリング](./expressions/error-handling.md) — `Result` / `Maybe` による値ベースのエラー処理と、`@checked` 算術例外を捕捉する `try ... with ... finally`
- [スコープ付きリソース管理とアサーション](./expressions/resources-and-assertions.md) — `Drop` 実装型の自動解放を保証する `use` / `use!` 束縛と実行時検査 `assert`

## 第4部: 型システム

- [型システムの概要・unit・型エイリアス](./types/overview.md) — 静的型の分類、`unit` 型、透過的な型エイリアス `type` の定義規則
- [プリミティブ型](./types/primitive-types.md) — 固定幅符号付き/符号なし整数、IEEE 754 2 進/10 進浮動小数点（`f16`〜`f128`, `d32`〜`d128`）、`bool`、文字型
- [型キャストと数値変換](./types/casts.md) — 暗黙の型変換の排除、`as` 演算子による明示的キャストの丸め・飽和・ビット変換仕様
- [型推論と型付きホール](./types/type-inference.md) — Hindley–Milner ベースの局所型推論、リテラルの既定型決定、未完成箇所を調べる型付きホール `?`
- [タプル型](./types/tuples.md) — `(A * B * ...)` の構築、パターン分解、比較・ハッシュの実装規則
- [レコード型](./types/records.md) — 名前付きフィールド構造体、レコード更新構文、アライメント最適化、フィールド単位の可変更新、`@c_layout`・`@packed`・`@soa`・`@opaque`
- [判別共用体（union）](./types/unions.md) — 代数的データ型、ケースコンストラクタ、再帰型、タグ・ニッチ最適化によるメモリ表現、`@opaque` によるバリアント秘匿
- [匿名共用体](./types/anonymous-unions.md) — 事前宣言不要の `(A | B)` 型、自動注入と拡大、型テストパターン `:? T as x` と JSON 変換
- [リファインメント型と `@newtype`](./types/refinement-types.md) — ゼロコスト透過リファインメント型 `{ v: T | P }`、ノミナル `@newtype`、静的リファインメントコントラクト `@refines`・`@returns`、整数区間ニッチ最適化
- [ジェネリックと高階型](./types/generics.md) — 型パラメータ `'a`、定数長配列パラメータ `const N: i64`、ランク 1 高階型（HKT）、静的単相化
- [型クラス・制約・動的ディスパッチ](./types/type-classes.md) — `.tt` によるクラス宣言、`instance` とオーファン規則、`deriving`、モジュール関数制約 `#fn`、`dyn` 型

## 第5部: 所有権とメモリ管理

- [所有権とムーブ](./ownership/ownership-and-move.md) — 単一所有者原則、`Copy` とムーブの境界、`own T` と引数渡し規約、最後の使用のコピー省略
- [借用と参照](./ownership/borrowing.md) — 共有借用 `ref T` と排他借用 `ref mut T`、可変引数 `mut T`、フィールド・スライスの部分借用とエイリアシング規則
- [ライフタイムとリージョン](./ownership/lifetimes.md) — 参照の生存期間検査、名前付きリージョン `{r}` を持つレコードと関数シグネチャ、ループ内の固定点解析
- [メモリレイアウトとスタック・ヒープ](./ownership/memory-layout.md) — スタック配置と `new` によるヒープ確保、エスケープ時の自動ヒープ昇格、バッファ再利用と `small` アロケータ
- [Drop と自動リソース解放](./ownership/drop.md) — `instance Drop<T>` によるデストラクタ実装、スコープ終了時・再代入時の決定的な解放順序と制約

## 第6部: モジュール・パッケージ・ドキュメント

- [名前空間とモジュール](./modules/namespaces-and-modules.md) — 1 ファイル 1 モジュール原則、拡張子（`.tz` / `.tt` / `.tc`）の役割、`namespace` 階層解決
- [インポートとアクセス制御](./modules/imports-and-visibility.md) — `using` による名前空間の展開、直接依存だけを名指しできるパッケージの境界、`private` 可視性、`@opaque` / `@inlinable` と `export` ホスト公開境界
- [パッケージ管理](./modules/packages.md) — `Tsuzuri.toml` マニフェスト、`path` / `git`（SHA-1・SHA-256）/ `registry` / `.tzlib`・`.tzapi` の URL 依存と `Tsuzuri.lock`、`.tzlib`・事前コンパイル済み `.tzmod`・クローズド配布 `.tzapi`、版の統合と共存、ターゲット別のソース `[sources]`、権限 `[capabilities]`
- [ドキュメントコメント](./modules/doc-comments.md) — `///` 記法、構造化タグ（`@deprecated`・`@complexity`・`@since`・`@see`）、`tsuzuri test --doc` による実行可能なコード例検証

## 第7部: 並行処理と遅延評価

- [tzroutine による軽量並行処理](./concurrency/tzroutine.md) — `tzroutine { ... }` と M:N スケジューラ、`Send` / `Sync` によるデータ競合防止、スコープ待機と JSPI WebAssembly 対応
- [select 式による多重チャネル待機](./concurrency/select.md) — 複数チャネルの送受信・タイムアウト・`when` ガード・`default` 分岐を公平に多重待機する構文
- [遅延評価（Lazy）](./concurrency/lazy.md) — 初回評価時のみ計算を実行して結果をメモ化する遅延値の評価モデル

## 第8部: 標準ライブラリリファレンス

### 共通規約

- [標準ライブラリの設計規約と引数順序](./stdlib/conventions.md) — パイプライン `|>` と関数合成に適した「処理対象（subject）を末尾引数に置く」統一規則と例外分類

### コア・エラー・デバッグ (`std` 基本モジュール)

- [Maybe](./stdlib/core/maybe.md) — 値の有無を型安全に表す `Maybe<'a>`（`Some` / `None`）と変換・計算式ビルダー
- [Result](./stdlib/core/result.md) — 成功と失敗を表す `Result<'ok, 'err>`（`Ok` / `Error`）とエラー伝播ビルダー
- [Exception](./stdlib/core/exception.md) — `@checked` 算術オーバーフロー等の関数内例外型とメッセージ取得
- [Domain](./stdlib/core/domain.md) — 純粋計算中の実行時トラップを隔離して `Result.Error` へ変換する `Domain.run`
- [Monoid と Monoids](./stdlib/core/monoid.md) — 単位元と結合的二項演算を定義する型クラスと並列畳み込み用ラッパー型
- [Debug](./stdlib/core/debug.md) — 値を借用または透過的に標準エラーへ出力する開発時トレース関数

### コレクション (`docs/stdlib/collections/`)

- [Array](./stdlib/collections/array.md) — 連続メモリ上の配列 `[T]`・固定長配列 `[T; N]`・スライス操作と計算量保証
- [Vec](./stdlib/collections/vec.md) — 動的伸長可能な所有連続バッファ `Vec<'a>` の追加・削除・整列・二分探索
- [SmallBytes](./stdlib/collections/small-bytes.md) — 30 バイトまでヒープ確保なしでインライン保持し超過時に自動スピルするバイトコンテナ `SmallBytes`
- [SmallVec](./stdlib/collections/small-vec.md) — `Copy` 要素を定数容量 `N` までインライン保持し超過時に自動スピルするベクタ `SmallVec<'a, N>`
- [PriorityQueue](./stdlib/collections/priority-queue.md) — 4 分木最小ヒープによる優先度キュー `PriorityQueue<'element, 'priority>` と複合操作 API
- [List](./stdlib/collections/list.md) — チャンク連結構造を持つ不変リスト `[|'a|]` の関数型操作
- [Seq](./stdlib/collections/seq.md) — 要素をオンデマンドに生成・変換・消費する遅延シーケンス `Seq<'a>`
- [Iter](./stdlib/collections/iter.md) — 単相化・ヒープ確保ゼロで動作するスタック値イテレータプロトコル `Iterator<Self, Item>` とアダプタ・終端操作群
- [Map](./stdlib/collections/map.md) — 昇順チャンク配列による順序付き不変連想マップ `Map<'k, 'v>`
- [Set](./stdlib/collections/set.md) — 昇順チャンク配列による順序付き不変集合 `Set<'a>` と集合演算
- [HashMap](./stdlib/collections/hashmap.md) — 挿入順序を保持する高速ハッシュマップ `HashMap<'k, 'v>`
- [HashSet](./stdlib/collections/hashset.md) — 挿入順序を保持する高速ハッシュ集合 `HashSet<'a>`

### テキスト・文字・正規表現 (`docs/stdlib/text/`)

- [String](./stdlib/text/string.md) — UTF-16 コード単位列 `string` の検索・分割・置換・スライス・変換 API
- [Utf8String](./stdlib/text/utf8string.md) — 検証済み UTF-8 文字列 `utf8string` の検索・部分抽出・バイト/スカラー操作
- [Char と Utf8Char](./stdlib/text/char.md) — UTF-16 コード単位 `char` と Unicode スカラー値 `utf8char` の分類・変換
- [Text](./stdlib/text/text.md) — `string` と `utf8string` を共通のインターフェースで扱うポリモーフィック文字列操作
- [Format](./stdlib/text/format.md) — 文字列補間およびカスタム書式出力を支えるフォーマッタ基盤
- [Unicode](./stdlib/text/unicode.md) — Unicode 17.0.0 に準拠した正規化（NFC/NFD/NFKC/NFKD）、書記素・単語境界、文字分類・単純ケースフォールディング（`const def` 対応）、大文字・小文字変換
- [Regex と RegexText](./stdlib/text/regex.md) — 線形時間保証（Pike VM）を備えた正規表現コンパイル・検索・キャプチャ・置換
- [ZString](./stdlib/text/zstring.md) — Win32 `*W` API 等とゼロコピー連携する NUL 終端 UTF-16 文字列 `ZString`
- [ZUtf8String](./stdlib/text/zutf8string.md) — POSIX・macOS の C API（`const char *`）へ渡す NUL 終端 UTF-8 文字列 `ZUtf8String`

### 数値・行列・テンソル・SIMD・GPU (`docs/stdlib/numeric/`)

- [Int](./stdlib/numeric/int.md) — 固定幅整数の検査付き算術・飽和算術・折り返し算術・ビットカウント・エンディアン変換
- [Math](./stdlib/numeric/math.md) — IEEE 754 浮動小数点の初等超越関数、丸め、FMA、NaN / 無限大判定と数学定数
- [BigInt](./stdlib/numeric/bigint.md) — 任意精度整数 `bigint` の四則演算・累乗・ビット操作・基数変換
- [Fixed](./stdlib/numeric/fixed.md) — コンパイル時定数スケールを持つ 10 進固定小数点型 `fix64<S>`・`fix128<S>` の演算・丸め・スケール変換
- [Rational](./stdlib/numeric/rational.md) — 既約分数表現の固定幅有理数型 `r64`・`r128` の生成・演算・丸め・連分数近似
- [Complex](./stdlib/numeric/complex.md) — 複素数型 `Complex<'a>` の四則演算・極座標変換・複素初等関数
- [Slice](./stdlib/numeric/slice.md) — 多次元ブラケット添字・範囲・末尾相対位置を表すスライスディスクリプタ
- [Matrix](./stdlib/numeric/matrix.md) — 行優先連続バッファを持つ 2 次元行列 `Matrix<'a>` の生成・変換・決定的行列積
- [MatrixView](./stdlib/numeric/matrix-view.md) — コピーなしで部分行列・行・列・転置を参照または排他更新するビュー
- [Tensor](./stdlib/numeric/tensor.md) — 任意次元配列 `Tensor<'a>` のブロードキャスト演算・リダクション統計・軸操作・ビュー・インプレースカーネル
- [Linalg](./stdlib/numeric/linalg.md) — 移植可能な線形代数・`einsum` 縮約・行列分解・連立方程式求解・特異値分解・最小二乗法・固有値計算
- [RandomTensor](./stdlib/numeric/random-tensor.md) — 16 種の確率分布によるテンソル生成、ディリクレ分布・多変量正規分布、軸シャッフル・重み付き抽出
- [Fft](./stdlib/numeric/fft.md) — 任意長の高速フーリエ変換（複素・実数・N 次元）、事前計算プラン `Fft.Plan<'a>`、マルチコア並列変換
- [Polynomial](./stdlib/numeric/polynomial.md) — 多項式の評価・四則演算・微積分・最小二乗フィッティング・求根、チェビシェフ / ルジャンドル級数
- [Blas / Lapack](./stdlib/numeric/blas-lapack.md) — プログラムがリンクする外部の BLAS・LAPACK を呼ぶ明示バックエンド（`gemm`・`gesv`・`potrf`・`gesdd`・`syevd`。ネイティブ専用）
- [Simd](./stdlib/numeric/simd.md) — 128-bit / 256-bit 固定幅 SIMD ベクトル型のロード・ストア・レーン演算・水平リダクション
- [Gpu](./stdlib/numeric/gpu.md) — WebGPU / Vulkan コンピュートカーネルのデバイス要求とデータ並列ディスパッチ（実験的）

### スマートポインタ・メモリ管理・FFI 補助 (`docs/stdlib/memory/`)

- [Rc と Arc](./stdlib/memory/rc.md) — シングルスレッド用 `Rc<'a>` とスレッド安全 `Arc<'a>`（および `Weak` 参照）による共有所有
- [Arena](./stdlib/memory/arena.md) — 世代付きハンドル `Arena.Handle<'a>` による高速一括確保と循環グラフ表現
- [BumpArena](./stdlib/memory/bump-arena.md) — リージョン寿命 `{r}` に束縛された高速線形バンプアロケータ `BumpArena` と `reset` 再利用
- [Owned](./stdlib/memory/owned.md) — 所有環境のみを捕捉する 1 回呼び出しクロージャ `Owned.Function`
- [FnPtr](./stdlib/memory/fnptr.md) — トップレベル関数を C ABI 関数ポインタ値 `FnPtr<'f>` として保持・受け渡しする型
- [ExternAddr](./stdlib/memory/externaddr.md) — `extern view` へ渡す、0 でないことを確かめたホストのアドレス `ExternAddr`
- [Anchor](./stdlib/memory/anchor.md) — C 静的コールバック内から Tsuzuri 側の状態へ世代検証付きでアクセスするトークン
- [Com](./stdlib/memory/com.md) — Windows COM インターフェースの参照カウント管理・`QueryInterface` キャスト・型付き IID とオブジェクト生成

### 同期・チャネル・データ並列 (`docs/stdlib/sync/`)

- [Channel、SendOnly、ReceiveOnly](./stdlib/sync/channel.md) — `tzroutine` 間で値を送受信する双方向/単方向チャネル（バッファなし・容量付き対応）
- [DataChannel](./stdlib/sync/datachannel.md) — 送信端 `Sender` と受信端 `Receiver` を分離した容量付き MPMC キュー（WASM `threads` 対応）
- [Routine](./stdlib/sync/routine.md) — `tzroutine` の動的起動、協調的 `yield`、借用共有スコープ `Routine.scope`、OS スレッド固定
- [MainThread](./stdlib/sync/mainthread.md) — プロセスのメインスレッド（UI スレッド）への非同期・遅延ディスパッチと現在スレッド判定（macOS）
- [Atomic](./stdlib/sync/atomic.md) — 整数および `bool` に対するロックフリーなアトミック読み書き・CAS・算術更新
- [Mutex](./stdlib/sync/mutex.md) — 共有借用越しに内部値を排他保護するミューテックス `Mutex<'a>`
- [RwMutex](./stdlib/sync/rwmutex.md) — 複数同時読み取りと単一排他書き込みを制御する読み書きロック `RwMutex<'a>`
- [Cond](./stdlib/sync/cond.md) — ロックと組み合わせて条件成立まで `tzroutine` を待機・起床させる条件変数
- [Semaphore](./stdlib/sync/semaphore.md) — 同時実行数やリソース消費量を制限する重み付きセマフォ
- [Once と OnceValue](./stdlib/sync/once.md) — 複数 `tzroutine` から競合しても厳密に 1 回だけ初期化を実行するプリミティブ
- [WaitGroup](./stdlib/sync/waitgroup.md) — 複数の並行タスクの完了を待機する同期カウンタ
- [SyncMap](./stdlib/sync/syncmap.md) — 読み取り中心の並行ワークロードに適したスレッド安全連想マップ
- [Context](./stdlib/sync/context.md) — キャンセル信号とデッドラインを親子ツリーで伝播するコンテキスト
- [ErrGroup](./stdlib/sync/errgroup.md) — 複数の `tzroutine` を束ね、最初のエラー発生時にコンテキストを取り消して待機するグループ
- [Job](./stdlib/sync/job.md) — 新しい `tzroutine` で 1 個の計算を起動し、その単一の結果を 1 回だけ受け取るハンドル
- [Timer と Ticker](./stdlib/sync/timer.md) — 指定時間後の単発通知タイマーと一定周期のティッカーチャネル
- [Parallel](./stdlib/sync/parallel.md) — 配列チャンク分割、`Monoid` リダクション、共有状態・ワーカー局所状態付き初期化（`init_with` / `init_with_worker`）によるマルチコアデータ並列 API

### 入出力・OS・システム・ネットワーク (`docs/stdlib/sys/`)

- [IO](./stdlib/sys/io.md) — 直接実行 `io def` の標準入出力関数と、副作用を値として遅延する `IO<'a>` ビルダー
- [BufIo と ByteStream](./stdlib/sys/buf-io.md) — `File.Handle`・`Net.TcpStream`・インメモリバッファに共通対応するバッファ付きリーダー `BufReader`・ライター `BufWriter` と `ByteRead` / `ByteWrite` 型クラス
- [File](./stdlib/sys/file.md) — ファイルのテキスト/バイナリ読み書き、既存バッファ直読み書き（`read_into` / `write_slice`）、5 ホスト共通標準ストリーム（`stdin` / `stdout` / `stderr`）、ストリームハンドル操作
- [Dir](./stdlib/sys/dir.md) — ディレクトリの作成、一覧走査、再帰削除、存在確認
- [Path](./stdlib/sys/path.md) — ホスト I/O を伴わない純粋なパス結合・正規化・拡張子/親ディレクトリ抽出
- [Env](./stdlib/sys/env.md) — 環境変数の取得、カレントディレクトリの参照、実行ファイルパスの取得
- [Os](./stdlib/sys/os.md) — OS 種別・アーキテクチャ判定および統一システムエラー型 `Os.Error`
- [Process](./stdlib/sys/process.md) — 外部プロセスの起動、引数・環境変数・標準入出力パイプの制御と終了ステータス取得
- [Time](./stdlib/sys/time.md) — 単調増加クロック、UTC システム時刻、時間単位定数、`tzroutine` 対応スリープ
- [Random](./stdlib/sys/random.md) — OS 暗号論的乱数取得と、シード再現性を持つ純粋擬似乱数生成器 `Random.Pcg`・`Random.Pcg64`（シード列 `SeedSequence`、独立ストリーム分岐、15 種の確率分布）
- [Net](./stdlib/sys/net.md) — IPv4 / IPv6 アドレス解析、DNS 名前解決、Context キャンセル連動のノンブロッキング TCP / UDP / Unix ドメインソケット、ベクタ化送信

### データシリアライズ・符号化 (`docs/stdlib/encoding/`)

- [Json](./stdlib/encoding/json.md) — RFC 8259 準拠の JSON パーサ・シリアライザ、`Encode` / `Decode` 型クラス、ストリーミング処理
- [Cbor](./stdlib/encoding/cbor.md) — RFC 8949 準拠のコンパクトなバイナリ表現 CBOR のエンコード・デコード
- [TensorCodec](./stdlib/encoding/tensor-codec.md) — NumPy `.npy` / `.npz`・Safetensors・CSV / TSV の純粋シリアライズ変換、DEFLATE 圧縮、型クラス `TensorElement`
- [TensorIO](./stdlib/encoding/tensor-io.md) — テンソルファイルの読み書きと、コピー不要の読み取り専用メモリマップ `MappedTensor`
- [Bytes](./stdlib/encoding/bytes.md) — バイト列の非整列ワード読み書き・`Vec<ubyte>` 追記・SIMD ベクトル化検索・分割・トリム・ゼロ確保 ASCII 整数パースおよびフォーマット
- [ByteWriter](./stdlib/encoding/byte-writer.md) — `Vec<ubyte>` と固定長スライス `SliceWriter` へのゼロ確保書式出力および SIMD 高速 HTML / JSON / URL エスケープ
- [Checksum](./stdlib/encoding/checksum.md) — ハードウェアアクセラレーション対応の IEEE CRC-32・Castagnoli CRC-32C・Adler-32 チェックサム計算、増分更新、結合演算

### テスト・プロパティ検証・ベンチマーク (`docs/stdlib/testing/`)

- [Test](./stdlib/testing/test.md) — `test` 宣言の実行モデル、失敗報告、整数折り返し検出、LCOV カバレッジ計測
- [Gen](./stdlib/testing/gen.md) — 乱数データ生成と最小反例への自動縮小（シュリンク）を備えるプロパティベーステスト
- [Bench](./stdlib/testing/bench.md) — 反復回数の自動調整（キャリブレーション）と最適化バリア `Bench.consume` を備えたマイクロベンチマーク API
- [Alloc](./stdlib/testing/alloc.md) — counting アロケータと連動して区間内のヒープ確保回数・バイト数を検証する API

## 第9部: コンパイラとツールチェーン

### CLI・ビルド設定・ターゲット環境

- [CLI とサブコマンド](./compiler/cli.md) — 配布物の導入、全 27 サブコマンドの使い方、入力解決、ビルドキャッシュ、終了コード
- [コンパイラオプションと環境変数](./compiler/options.md) — 全フラグ・全環境変数、最適化、PGO、`--backend fast`、`TSUZURI_RANGE_FLAGS`
- [コンパイラディレクティブと条件分岐の代替](./compiler/directives.md) — プリプロセッサ非採用の設計理由と、属性（`@cfg` を含む）・`Tsuzuri.toml`（全 10 セクション）・CLI による代替手法
- [対応プラットフォームとクロスコンパイル](./compiler/platforms.md) — サポート対象 5 環境、全 9 ネイティブトリプル、同梱ツールチェーン / `TSUZURI_SYSROOT` によるクロスビルド手順、`check --target` による開発機と違うターゲットの検査
- [macOS アプリケーションバンドル（`--emit app`）](./compiler/macos-app-bundle.md) — `Name.app` の生成、`[macos]` マニフェスト設定、`Info.plist`、ad-hoc・Developer ID のコード署名と Hardened Runtime、`tsuzuri notarize` による公証、`.dSYM`、アトミック置換

### 診断・デバッグ・互換性ポリシー

- [診断メッセージとエラーコード](./compiler/diagnostics.md) — テキスト / JSON Lines / LSP の診断形式、全エラー・警告コード解説、全 `kind` カタログ
- [デバッグ](./compiler/debugging.md) — DWARF / CodeView PDB 生成、LLDB 型フォーマッター、natvis、個別テストデバッグ、Unified Logging 連携
- [仕様規則体系と適合性テスト](./compiler/conformance.md) — 全 15 領域の仕様規則 ID（`AREA-NNN`）と適合性テストスイートによる継続的検証の仕組み
- [安定性と互換性ポリシー](./compiler/stability.md) — 安定性保証の対象と非保証範囲、ビルド日バージョン管理（`YYYY.MM.DD+stable.N`）、`@deprecated`、`tsuzuri api-diff`

### ホスト相互運用・FFI・WebAssembly

- [ネイティブ連携と C ABI](./compiler/native-interop.md) — `export` / `extern`、`extern type`、`@c_layout` 構造体値渡し、`tsuzuri bindgen`、`--emit shared`、他言語バインディング、ThinLTO
- [Objective-C 連携（`extern class` と `ObjC`）](./compiler/objective-c.md) — macOS における Objective-C クラス宣言、Cocoa メッセージ送信、参照カウント自動化、`Self`、定数 `NSString`
- [WebAssembly 出力](./compiler/webassembly.md) — `wasm32` / `wasm64`、`--emit bindings-js`、`simd128`・`threads`・`tail-call`・`jspi`・`webgpu`・`net`、WASI

### 知識グラフ・AI 連携

- [知識グラフ](./compiler/knowledge-graph.md) — `target/tz/kg/` の自動生成、要約カード、`tsuzuri kg` によるシンボル照会・型検索・影響分析（`impact`）
- [知識グラフのデータ形式](./compiler/knowledge-graph-format.md) — ノード・エッジ・事実・メモリレイアウト JSON Lines（`tz-kg/1` / `tz-facts/1`）の厳密スキーマ仕様
- [図表の自動生成](./compiler/diagrams.md) — `tsuzuri kg diagram` による 7 種の図表（Mermaid / Graphviz DOT / Markdown）と自動ビュー生成
- [MCP サーバー](./compiler/mcp.md) — AI エージェント向けの読み取り専用 Model Context Protocol サーバー（`tsuzuri mcp`）の全 12 ツールと設定方法

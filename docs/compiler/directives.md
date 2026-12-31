# コンパイラディレクティブと条件分岐の代替

Tsuzuri 2026.12.30+stable.2 には、C/C++ の `#if`・`#ifdef`・`#define`・`#pragma` や F# の `#nowarn` に相当するプリプロセッサ・コンパイラディレクティブは存在しません。唯一の例外はスクリプト実行用のファイル先頭 1 行目の shebang（`#!`）であり、それ以外の位置に `#if true` などを記述すると字句・構文解析で直ちに `E0002` エラーとなります。

```text
./Main.tz:1:1: error[E0002]: expected an expression
  1 | #if true
    | ^
```

本章では、Tsuzuri がプリプロセッサを持たない設計上の理由と、定数定義・算術検査・CPU 命令ディスパッチ・マニフェスト設定・ターゲット切り替え・警告制御をどのように表現するかを解説します。

## 要点

- ソースコードのトークン列をコンパイル前に書き換えるマクロや、テキストを切り落とす条件付きコンパイル指令は存在しません。ターゲットごとの切り替えは、ディレクトリ単位の `Tsuzuri.toml` の `[sources]` と、宣言単位の `@cfg(...)` 属性で書きます。どちらも条件の成り立たない分岐まで構文解析するので、エディタ・LSP・フォーマッター・コンパイラは常に同一の構文木を扱います。
- コンパイル時定数・オーバーフロー検査・CPU 命令セット別の多重実装・ターゲットごとの宣言の選択・C 構造体レイアウトなどは、`@` で始まる**属性（アトリビュート）**や宣言キーワードとして構文の一部で記述します。
- パッケージ構成・依存関係・ソースのディレクトリ・リンク設定・権限ポリシー・ターゲット既定値は `Tsuzuri.toml` の全 10 セクション（`[package]`・`[dependencies]`・`[sources]`・`[wasm]`・`[stack]`・`[native]`・`[registry]`・`[capabilities]`・`[windows]`・`[macos]`）で宣言的に管理します。
- 特定の警告コードだけをソース行単位で握り潰す `#nowarn` はありません。未使用束縛は `_` 接頭辞で明示し、CI 等で警告をエラー扱いにする場合は `--deny-warnings` を使用します。

## プリプロセッサを排した理由

条件付きコンパイルやテキスト置換マクロは、インクルード順序やビルド時の定義シンボルによって同じ行の構文や型を変化させます。その結果、現在のホスト環境で有効化されていない分岐の型エラーやリファクタリング漏れが見逃されやすくなり、ビルドキャッシュや知識グラフの決定性も損なわれます。

Tsuzuri ではプラットフォーム差や実行環境の違いをソーステキストの切り貼りではなく、次の仕組みで安全に分離します。

1. **ターゲット選択の外部化**: 出力先アーキテクチャや OS はコマンドラインの `--target` で指定し、そのターゲットで利用できないホスト API（既定の `wasm32` におけるファイル I/O など）に到達した場合はコンパイルエラー `E2000` として明確に検出します。
2. **実行時 CPU ディスパッチの宣言化**: 単一バイナリ内で AVX2 や SVE などの高速経路を使い分けたい場合は、ポータブルな実装を保ったまま `@cpu` 属性を関数に付与します。
3. **リンクと外部境界の分離**: OS 固有のネイティブ連携が必要な場合は、パッケージやモジュール境界および `extern` 宣言で明示します。
4. **ターゲット別のソースと宣言の構文解析**: OS ごとの実装のディレクトリは `Tsuzuri.toml` の [`[sources]`](../modules/packages.md#ターゲット別のソースsources)、ファイルの中の数行の違いは [`@cfg(...)`](../expressions/contracts-and-attributes.md#cfgターゲットごとの宣言の選択) で選びます。条件が成り立たない分岐も常に構文解析されるので、構文エラーと未知の条件はどのホストでも報告されます。`tsuzuri fmt` と `tsuzuri audit` はすべての分岐を対象にし、構文解析のキャッシュはターゲットで分かれません。開発機と違うターゲットの分岐は `tsuzuri check --target <TRIPLE>` で型検査できます。

## ディレクティブを代替するソース上の宣言と属性

属性およびコントラクトの詳細仕様は [コントラクトと属性](../expressions/contracts-and-attributes.md) を参照してください。ここでは他言語のプリプロセッサ指令に相当する代表的な機能を示します。

### コンパイル時定数（`const` と `@literal`）

C の `#define` 定数や F# の `[<Literal>]` に相当するコンパイル時定数は、`const` 宣言（または互換属性 `@literal def`）で記述します。型検査を経た定数として評価され、ゼロ除算や循環参照はコンパイル時に `E1026` で検出されます。ループや再帰を伴うコンパイル時計算には `const def` を使用します。

```tsuzuri run=1024
const BLOCK_SIZE: i64 = 1 <<< 10

const def align_up :: i64 -> i64 -> i64 = \size align ->
    ((size + align - 1) / align) * align

align_up 900 BLOCK_SIZE
```

`@literal def ANSWER :: i64 = 42` の形式も `const ANSWER: i64 = 42` と同等に機能します（定数名は `UPPER_SNAKE_CASE` 推奨）。

### オーバーフロー検査付き算術（`@checked`）

ファイル全体やブロック全体の算術モードをプラグマで暗黙に切り替えるのではなく、オーバーフローを例外として捕捉したい文の直前に `@checked` を付与します。`@checked` を付けた文の評価中に整数の `+`・`-`・`*`・`**`・単項 `-` がオーバーフローすると、モジュロ折り返しの代わりに `OverflowException` が送出され、同一関数内の `try ... with` で安全に捕捉できます。

```tsuzuri run=overflow
def safe_mul :: i64 -> i64 -> Result<i64, Exception> = \a b ->
    try @checked a * b with | err -> err

match safe_mul 9223372036854775807 2 with
| Ok v -> $"{v}"
| Error _ -> "overflow"
```

### CPU 命令セット別の関数ディスパッチ（`@cpu`）

C/C++ で `#ifdef __AVX2__` のように書き分ける CPU 特化コードは、トップレベル `def` の直前に `@cpu [...]` を付与して宣言します。指定可能な命令セット名は `"sse4.2"`・`"avx2"`・`"avx512"`・`"sve"`・`"sve2"` です（未知の名前・重複・空配列は `E0002`）。

```tsuzuri run=55
@cpu ["avx2", "sve"]
def sum_slice :: ref [i64] -> i64 = \xs ->
    let mut acc = 0i64
    for x in xs do
        acc = acc + x
    acc

let data = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
sum_slice (ref data)
```

Linux x64 ターゲットでは `sse4.2`・`avx2`・`avx512`、Linux Arm64 ターゲットでは `sve`・`sve2` の特化バイナリコードがポータブル版と併せて生成され、プロセス起動時の CPU 機能判定によって対応する最新命令セットの実装が自動選択されます。その他のターゲットや WebAssembly ではポータブル版のみが生成されますが、計算結果・丸め・NaN・トラップの意味はどの経路でも完全に一致します。テスト時に特定のバリアントを強制したい場合は実行時環境変数 `TSUZURI_CPU_FORCE` を使用します。

### ターゲットごとの宣言の選択（`@cfg`）

C/C++ で `#ifdef _WIN32` のように OS ごとに書き分ける宣言は、トップレベルの宣言の直前に `@cfg(<条件>)` を付けて並べます。条件は `os`（`"macos"`・`"windows"`・`"linux"`）、`arch`（`"aarch64"`・`"x86_64"`・`"wasm32"`・`"wasm64"`）、`family`（`"unix"`・`"windows"`・`"wasm"`）と、それらを組み合わせる `all(...)`・`any(...)`・`not(...)` で書きます。

```tsuzuri run=ok
@cfg(os = "windows")
def config_dir :: unit -> string = \() -> "AppData"

@cfg(not(os = "windows"))
def config_dir :: unit -> string = \() -> ".config"

if String.len (config_dir ()) > 0 then "ok" else "empty"
```

`#ifdef` と違い、条件が成り立たない宣言も構文解析され、未知のキーや値（`os = "win32"` など）は `E0002` になります。条件が成り立たない宣言は、名前解決と型検査の前に、付いている `@link` などの属性と一緒に除かれます。ディレクトリやファイルの単位の切り替えは `Tsuzuri.toml` の `[sources]` で行い、`@cfg` はファイルの中のトップレベルの宣言だけに付けます（式・`namespace`・フィールドには付けられません）。`--target` を取らない `tsuzuri doc`・`tsuzuri api-diff` は、コンパイラを動かしているマシンのターゲットの宣言だけを見ます。規則の詳細は [コントラクトと属性](../expressions/contracts-and-attributes.md#cfgターゲットごとの宣言の選択) を参照してください。

### その他の主な属性

| 属性 | 付与対象 | 役割 |
| --- | --- | --- |
| `@requires` / `@ensures` | 関数本体の先頭 | 事前条件・事後条件の動的コントラクト記述（`run`・`test` での実行時検査および `prove` での SMT 証明） |
| `@refines` / `@returns` | 関数本体の先頭 | コンパイル時の内蔵ソルバーで証明する静的リファインメントコントラクト（実行時コスト 0、`@no_trap` とトラップ除去に連動） |
| `@newtype` | `type` | 基底型と同一のゼロコスト物理レイアウトを持つノミナルなオペーク型・リファインメント型を定義 |
| `@no_alloc` / `@no_copy` / `@no_trap` / `@terminates` | トップレベル `def` | 関数のエフェクト上限の静的検証（違反時は `E1031`、コード生成自体は変化しない） |
| `@trusted [pure no_alloc ...]` | `extern def` / `extern type` | 人間がコントラクトを確認した外部宣言の記録と効果解析への性質付与 |
| `@c_layout` / `@c_layout(pack = N)` | `record` | C 構造体とバイト単位で一致するフィールド配置・パディングを指定（`N` は `1`・`2`・`4`・`8`・`16`） |
| `@count(pos, kind)` | `extern def` | `pos` 番目のスライス・文字列引数の長さ引数の整数幅（`i32`・`i32u`・`i64`・`i64u`）または省略（`none`）を指定 |
| `@must_consume` / `@consumes` | `record`・`union`・`extern type` / `extern def` | 値の全経路明示消費を強制する型属性と、所有ハンドル消費を宣言する FFI 属性 |
| `@inlinable` | トップレベル公開 `def` | `.tzapi` コンテナへ関数本体を保持することを許可（公開ジェネリック・`const def`・`.tc` ビルダー操作では `.tzapi` 出力時に必須） |
| `@opaque` | 公開の単相 `record`・`union` | フィールド・バリアントをパッケージ外から秘匿し、`.tzapi` では匿名化 ABI レイアウトのみを公開 |
| `@json "name"` | `record` フィールド / `union` ケース | `Encode` / `Decode` `deriving` 指定時の JSON キー名・タグ名をカスタマイズ |
| `@alias name` | `.tc` ビルダーファイル | コンピュテーション式ビルダーの小文字別名を定義 |

## `Tsuzuri.toml` によるプロジェクト設定

ビルド設定のプロジェクト既定値や依存関係は、ルートの `Tsuzuri.toml` に記述します。パーサは先頭の必須セクション `[package]` に続き、任意の `[dependencies]`・`[sources]`・`[wasm]`・`[stack]`・`[native]`・`[registry]`・`[capabilities]`・`[windows]`・`[macos]` をそれぞれ高々 1 回受け付けます。未知のセクション・キーや重複セクションは `E0002` になります（`#` は TOML の行コメントです）。

```toml
[package]
name = "shop"
version = "0.1.0"
namespace = "Acme::Shop"

[dependencies]
pricing = { path = "../pricing" }
geo = { git = "https://example.org/geo.git", rev = "0123456789abcdef0123456789abcdef01234567", capabilities = ["stdio"] }
decimal-kit = { version = "1.2.0" }
units = { path = "vendor/units-1.0.0.tzlib" }

[sources]
excludes = ["docs"]
macos = ["MacOS"]
windows = ["Windows"]
linux = ["Linux"]

[registry]
index = "https://example.org/tsuzuri-index.git"

[wasm]
max-memory = "64MiB"
stack-size = "1MiB"

[stack]
main = "256MiB"
tzroutine = "8MiB"

[native]
link = ["vendor/host.o"]
libraries = ["sqlite3"]
search = ["vendor"]

[capabilities]
allow = ["ffi", "fs", "stdio"]

[windows]
subsystem = "console"

[macos]
min_version = "13.0"
bundle_id = "dev.example.shop"
```

| セクション | 指定可能なキー | 役割 |
| --- | --- | --- |
| `[package]` | `name`（必須）、`version`（必須）、`namespace` | パッケージ名、バージョン、既定名前空間 |
| `[dependencies]` | `<パッケージ名> = { ... }` | ローカル相対パス依存（`path` にパッケージのディレクトリ・`.tzlib`・`.tzapi`、任意の `native = true` または `tzmod`）、コミット固定 Git 依存（`git` + 40 桁 SHA-1 または 64 桁 SHA-256 の `rev`）、レジストリ依存（`version`）、URL と内容ハッシュで固定した `.tzlib` 依存（`tzlib` + `sha256`）および `.tzapi` 依存（`tzapi` + `sha256`、任意で `tzmod` + `tzmod_sha256`）。取得元の前に実パッケージ名 `package`、後ろに名前空間の別名 `namespace` と許可権限 `capabilities = [...]` を併記可能（最大 1,024 個） |
| `[sources]` | `common`、`excludes`、`macos`、`windows`、`linux`、`unix`、`wasm` | ターゲットごとに読むソースのディレクトリと、パッケージに含めないディレクトリ（[ターゲット別のソース（`[sources]`）](../modules/packages.md#ターゲット別のソースsources) 参照） |
| `[registry]` | `index`（必須）、`rev`（任意） | レジストリ依存を解決する Git インデックスリポジトリの URL（[パッケージ管理](../modules/packages.md) 参照） |
| `[wasm]` | `max-memory`、`stack-size` | WebAssembly のメモリ上限とスタックサイズの既定値（CLI フラグ指定時は CLI 側が優先） |
| `[stack]` | `main`、`tzroutine` | ネイティブ実行ファイルのメインスレッドと、静的な上限が求まらない tzroutine のスタック予約サイズの既定値（CLI フラグ指定時は CLI 側が優先。[ネイティブのスタック予約サイズ](./options.md#ネイティブのスタック予約サイズ--stack-size--tzroutine-stack-size) 参照） |
| `[native]` | `link`、`libraries`、`search` | ネイティブ実行ファイル・共有ライブラリにリンクする相対オブジェクトパス、ライブラリ名、探索パス |
| `[capabilities]` | `allow` | ルートパッケージが使用を許可する権限名の配列（9 種の権限語彙から指定。省略時は権限検査を行わない） |
| `[windows]` | `subsystem` | Windows 実行ファイルの既定 PE サブシステム（`"console"` または `"windows"`。非 Windows ビルドでは無視） |
| `[macos]` | `min_version`、`bundle_id`、`name`、`version`、`build`、`icon`、`resources`、`embed`、`info_plist`、`category`、`ui_element`、`sign_identity`、`entitlements`、`hardened_runtime`、`timestamp` | macOS 向けビルドの最小対応 OS バージョン（`"12.0"` 以降）およびアプリケーションバンドル（[`--emit app`](./macos-app-bundle.md)）の `Info.plist`・バンドルリソース・埋め込みフレームワーク・コード署名（Developer ID・Entitlements・Hardened Runtime・タイムスタンプ）の設定（非 macOS ビルドでは無視） |

## 警告の制御方法

Tsuzuri には特定の警告コードを行単位・ファイル単位で無効化する `#nowarn` や `#[allow(...)]` はありません。警告はそれぞれ原因に即したコード修正で解消します。

- **未使用の変数・引数（`W1001`）**: 意図的に使用しない束縛は `_` または `_unused` のようにアンダースコアで始めます（`tsuzuri fix` でも自動付与できます）。
- **オプトイン警告の有効化**: 配列やリストの暗黙コピー（`W1006`）は `--warn implicit-copy`、`@trusted` 未付与の `extern` 使用（`W1010`）は `--warn untrusted-extern`、強制アンラップの使用（`W1011`）は `--warn unwrap`、スタック上のリテラルのヒープ昇格（`W1015`）は `--warn stack-escape`、実行時間が要素数の 2 乗に比例する追記・コピー・添字アクセス（`W1016`）は `--warn perf` を指定したときのみ報告されます。
- **警告のエラー化（`--deny-warnings`）**: CI などで警告を 1 件も許容したくない場合は `--deny-warnings` を渡します。警告が出た時点でコード生成や実行を行わずに終了コード `1` で停止します。なお、コンパイラのバージョンアップや依存先の `@deprecated` 追加によって新たな警告が増える可能性があるため、警告の有無自体は互換性保証の対象外です（[安定性と互換性ポリシー](./stability.md) 参照）。

## 他言語との対応比較

| 目的 | C / C++ | C# / F# | Tsuzuri 2026.12.30+stable.2 |
| --- | --- | --- | --- |
| ターゲット別のビルド切り替え | `#if` / `#ifdef` | `#if` シンボル分岐 | CLI の `--target` 指定、ディレクトリ単位の `Tsuzuri.toml` の `[sources]`、宣言単位の `@cfg(...)` 属性、ターゲット非対応 API の静的エラー検出 |
| コンパイル時定数 | `#define` / `constexpr` | `const` / `[<Literal>]` | `const` 宣言、`const def`、`@literal` |
| 整数オーバーフローの例外化 | コンパイラ拡張組み込み関数 | `checked { ... }` / `Checked.(+)` | 文単位の `@checked` 属性と `Int.checked_*` |
| CPU 命令セット別の高速実装 | `#ifdef __AVX2__` と intrinsics | `System.Runtime.Intrinsics` の実行時分岐 | `@cpu [...]` 属性による自動マルチバージョニング |
| 警告の抑制と厳格化 | `#pragma clang diagnostic` | `#nowarn` / `-warnaserror` | `_` 接頭辞による未使用明示と `--deny-warnings` |

## 関連項目

- [CLI とサブコマンド](./cli.md)
- [コンパイラオプションと環境変数](./options.md)
- [コントラクトと属性](../expressions/contracts-and-attributes.md)
- [診断メッセージとエラーコード](./diagnostics.md)
- [パッケージ管理](../modules/packages.md)
- [安定性と互換性ポリシー](./stability.md)

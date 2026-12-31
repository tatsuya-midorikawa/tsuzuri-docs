# パッケージと Tsuzuri.toml

Tsuzuri における**パッケージ**は、複数のモジュール・外部依存関係・ビルド設定・使用権限（capabilities）を束ねる管理単位です。プロジェクトルートにマニフェストファイル `Tsuzuri.toml` を配置して宣言し、ロックファイル `Tsuzuri.lock` によって完全オフラインかつビット単位で再現可能な依存解決と改ざん検知を実現します。パッケージは、ディレクトリのまま配布することも、1 つのファイル `.tzlib` にまとめて配布することもできます。

## 要点

- すべてのパッケージ、単一ファイル、`tsuzuri script`、`tsuzuri repl` は同一の単一言語仕様で解析される（`Tsuzuri.toml` の `[package]` が受理するキーは `name`・`version`・`namespace` の 3 つのみ）。
- `[dependencies]` は **ローカル相対パス（`path`。パッケージのディレクトリまたは `.tzlib` ファイル）**、**コミット固定の Git リポジトリ（`git` + `rev`）**、**独自ホスト可能なカスタムレジストリ（`version` + `[registry]`）**、**URL と内容のハッシュで固定した `.tzlib`（`tzlib` + `sha256`）** の 4 形態に対応する。
- ネットワークと `git`・`curl` を使うのは `tsuzuri fetch` と `tsuzuri publish` のみであり（`.tzlib` をダウンロードするのは `fetch` だけ）、`check`・`build`・`run`・`test`・`bench`・`doc`・`lsp` はすべて `Tsuzuri.lock` とローカルストアの SHA-256 照合だけでオフライン動作する。
- `tsuzuri build --emit tzlib` は、パッケージ自身の `Tsuzuri.toml` とソースだけを 1 つのファイル `.tzlib` に書き出す。ソースをそのまま収めるので、ディレクトリを依存にした場合と同じ言語機能・同じ LLVM IR で使える。
- 互換の範囲が同じ版の要求（`1.1.0` と `1.3.0`）は 1 つの版にまとまり、互換の範囲が違う版（`1.x` と `2.x`）は別々のパッケージとして同じビルドに共存する。
- マニフェストを持つパッケージのコードが名前で参照できるのは、自身のモジュール、`[dependencies]` に書いた直接依存、標準ライブラリだけである。以前のコンパイラから移行するときは [以前との違い](#以前との違い) の 3 点を確かめる。
- `[sources]` で、OS と WebAssembly ごとのソースのディレクトリと、パッケージに含めないディレクトリを指定できる。宣言の単位の切り替えには [`@cfg` 属性](../expressions/contracts-and-attributes.md#cfgターゲットごとの宣言の選択) を使う。
- `[capabilities]` と依存ごとの `capabilities = [...]` により、`fs`・`net`・`env`・`process`・`ffi` などの権限使用をコンパイル時に静的検査（違反は `E1036`）できる。
- `@trusted` 属性と `tsuzuri audit` / `--warn untrusted-extern`（`W1010`）を組み合わせることで、外部 C 関数（FFI）と依存パッケージのサプライチェーン監査を行える。

## `Tsuzuri.toml` の全セクション仕様

`Tsuzuri.toml` は決定論的に解析できる厳格な TOML サブセットを採用しています（最大 1 MiB、超過は `E1017`、シンボリックリンクは `E1011`）。最初に `[package]` セクションを置き、続けて `[dependencies]`・`[sources]`・`[registry]`・`[capabilities]`・`[wasm]`・`[stack]`・`[native]`・`[windows]`・`[macos]` の各セクションを任意の順序で最大1回ずつ記述できます。未知のセクション・未知のキー・複数行配列は原因の行・列を指す `E0002` となります。

```toml
[package]
name = "billing-service"
version = "0.2.0"
namespace = "Acme::Billing"

[dependencies]
core-types = { path = "../core-types", capabilities = [] }
audit-log = { git = "https://example.org/audit-log.git", rev = "0123456789abcdef0123456789abcdef01234567", capabilities = ["fs", "time"] }
decimal-tax = { version = "1.1.0", capabilities = [] }
units = { tzlib = "https://example.org/releases/units-1.0.0.tzlib", sha256 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", capabilities = [] }

[sources]
excludes = ["docs", "examples"]

[registry]
index = "https://example.org/tsuzuri-index.git"

[capabilities]
allow = ["env", "fs", "net", "stdio", "time"]

[wasm]
max-memory = "64MiB"
stack-size = "2MiB"

[stack]
main = "512MiB"
tzroutine = "16MiB"

[native]
link = ["csrc/bridge.c"]
libraries = ["m"]
search = ["libs"]

[windows]
subsystem = "console"

[macos]
min_version = "13.0"
bundle_id = "org.example.billing"
name = "Billing"
version = "0.2.0"
build = "17"
icon = "assets/Billing.icns"
resources = ["assets/help"]
```

### `[package]` セクション

| キー | 必須 | 仕様と検証規則 |
| --- | --- | --- |
| `name` | 必須 | 英小文字始まりの ASCII kebab-case（例: `"my-app"`、`"http2-core"`）。最大 255 バイト。大文字やアンダースコアは `E1011` |
| `version` | 必須 | 空でない版文字列（例: `"0.1.0"`）。レジストリ公開時は先頭ゼロなしの `MAJOR.MINOR.PATCH` 形式が必須（`E1011`） |
| `namespace` | 任意 | パッケージの既定名前空間（`::` 区切りの ASCII 識別子、最大 16 階層・255 バイト）。省略時は `name` を PascalCase 変換した名前（`"my-app"` → `"MyApp"`）。`std` や予約モジュール名の先頭使用は `E1011` |

`[package]` セクションに上記以外の未知のキーを指定すると `E0002` エラーになります。ルートパッケージとすべての依存パッケージは、同一の単一言語仕様に従って解析・型検査されます。

### ターゲット別ビルド設定セクション（`[wasm]`・`[stack]`・`[native]`・`[windows]`・`[macos]`）

- **`[wasm]`**: ルートパッケージの WebAssembly ビルド・テスト時の既定メモリ設定です。`max-memory`（既定 `"16MiB"`）と `stack-size`（既定 `"1MiB"`）をバイト数または `KiB` / `MiB` / `GiB` 単位の文字列で指定します（`"MB"` 等は `E0002`）。CLI フラグ `--wasm-max-memory` / `--wasm-stack-size` が優先されます。
- **`[stack]`**: ルートパッケージを `build`・`run` でネイティブの実行ファイルにするときの、スタック予約サイズの既定値です。`main`（メインスレッド。既定 `"256MiB"`、`"1MiB"` 以上 `"512MiB"` 以下）と `tzroutine`（静的な上限が求まらない tzroutine。既定 `"8MiB"`、`"1MiB"` 以上 `"1GiB"` 以下）を、64 KiB の倍数のバイト数または `KiB` / `MiB` / `GiB` 単位の文字列で指定します。書式の誤り（`"64MB"` など）と範囲外の値は `E0002`（`invalid_stack_size`）です。CLI フラグ `--stack-size` / `--tzroutine-stack-size` が優先され、依存パッケージの `[stack]` は読み込まれません。予約の方法と既知の制限は [ネイティブのスタック予約サイズ](../compiler/options.md#ネイティブのスタック予約サイズ--stack-size--tzroutine-stack-size) を参照してください。
- **`[native]`**: C ABI 連携用のリンク入力を1行配列で指定します。`link`（C ソースやオブジェクトの相対パス）、`libraries`（`lib` 接頭辞や拡張子を除いたシステムライブラリ名、例: `["m"]`）、`search`（ライブラリ探索ディレクトリの相対パス）を合計 256 個まで記述できます。依存パッケージが `[native]` を持つ場合、親側の依存エントリで明示的に `native = true` を指定しなければ `E2000` で拒否されます。`[native]` のパスは書いたマシンのものなので、`[native]` を持つパッケージは `.tzlib` に書き出せません（`E2000`）。
- **`[windows]`**: Windows 実行ファイル（`--emit exe`）の PE サブシステムとして `subsystem = "console"` または `"windows"` を指定します（非 Windows ターゲットやライブラリ出力では無視されます）。
- **`[macos]`**: ルートパッケージにおける macOS 向けビルド設定です。Mach-O の最小対応 OS バージョンを指定する `min_version`（`"12.0"` 以降、省略時は `"12.0"`）と、アプリケーションバンドル出力（`tsuzuri build --emit app`）用のキー `bundle_id`・`name`・`version`・`build`・`icon`・`resources`・`embed`・`info_plist`・`category`・`ui_element`、およびその署名のキー `sign_identity`・`entitlements`・`hardened_runtime`・`timestamp`（Developer ID 署名・Hardened Runtime・安全なタイムスタンプ。`timestamp = true` は `sign_identity` が `"-"` 以外のときだけ）を記述します。秘密（公証の資格情報）はマニフェストに置かず、`tsuzuri notarize --keychain-profile` にキーチェーンのプロファイル名だけを渡します。値の構文検査は出力種別にかかわらず常時行われ（不正値は `E0002`）、バンドル用キーは `--emit app` でのみ使用されます。`bundle_id` は `--emit app` で必須であり、省略したキーを `[package]` から暗黙補完することはありません。ファイルパスはパッケージルートからの相対パスで指定します（詳細は [macOS アプリケーションバンドル](../compiler/macos-app-bundle.md) を参照）。

ソースのディレクトリをターゲットごとに選ぶ `[sources]` は、[ターゲット別のソース（`[sources]`）](#ターゲット別のソースsources) で説明します。

## 依存関係の 4 形態（`[dependencies]`）

Tsuzuri は用途に応じて 4 種類の依存ソースをサポートしています。依存グラフ全体で循環依存は `E1011` で禁止され、最大パッケージ数 1,024・最大深さ 128・最大ソース数 4,096 まで扱えます（超過は `E1017`）。1 つのパッケージ名はグラフ全体で 1 つの取得元（パス、git の 1 つの URL と rev、`.tzlib` の 1 つの URL と `sha256`、または registry）を指し、異なる取得元の要求は `E1011` です。ただし、ルートのパッケージが `.tzlib` で名指ししたパッケージへの版の要求は、その `.tzlib` に解決されます（[ベンダリングした `.tzlib` による版の統合](#ベンダリングした-tzlib-による版の統合)）。

### 1. ローカル `path` 依存

モノレポ内の共有ライブラリやローカル開発中のパッケージを相対パスで参照します。`path` には、パッケージのディレクトリのほかに、パッケージを 1 つにまとめたファイル `.tzlib` も書けます（[依存としての `.tzlib`](#依存としての-tzlib)）。

```toml
[dependencies]
geometry-core = { path = "../geometry-core" }
c-wrapper = { path = "../c-wrapper", native = true, capabilities = ["ffi"] }
shapes = { path = "vendor/shapes-0.2.0.tzlib", capabilities = [] }
```

絶対パス（`/usr/...` や `C:\...`）は `E0002`、シンボリックリンク経由やキー名と依存先 `[package] name` の不一致は `E1011` です。依存パッケージ内のモジュールは、その依存先の既定名前空間（例: `GeometryCore::Point.make` または `using GeometryCore`）で参照します。

### 2. コミット固定 `git` 依存

任意の HTTPS Git ホスティング、社内ミラー、またはローカル bare リポジトリ（`file:///`）から、40文字の小文字16進コミット SHA（`rev`）を固定して取得します。

```toml
[dependencies]
crypto-hash = { git = "https://example.org/crypto-hash.git", rev = "89abcdef0123456789abcdef0123456789abcdef" }
```

- キー順序は `{ git = "...", rev = "..." }`（の後ろに任意の `, capabilities = [...]`）です。変動し得るブランチ名やタグ名、短縮ハッシュ、`ssh://` や資格情報埋め込み URL（`user@`）は再現性とセキュリティのため `E0002` で拒否されます。
- Git 依存パッケージは自身の内部にローカル `path` 依存や `[native]` セクションを持てません（`E1011` / `E2000`）。

### 3. カスタム `registry` 依存と `tsuzuri publish`

Tsuzuri は単一の中央集権レジストリに依存せず、任意の Git リポジトリをパッケージインデックスとしてホストできる分散設計を採用しています。ルートパッケージの `[registry]` でインデックスリポジトリを指定し、`[dependencies]` に要求バージョン `MAJOR.MINOR.PATCH` を記述します。

```toml
[dependencies]
shapes = { version = "1.1.0" }

[registry]
index = "https://example.org/tsuzuri-index.git"
rev = "fedcba9876543210fedcba9876543210fedcba98"
```

- **最小版選択（Minimal Version Selection: MVS）**: `version = "1.1.0"` は互換範囲（`1.0.0` 以降は同一 `MAJOR`、`0.y.z` は同一 `0.MINOR`）における最小要求版を意味します。`tsuzuri fetch` はグラフ内の全要求を走査し、互換範囲ごとに「要求された最小版のうち最も新しい版」を決定論的に選択します（ロックファイルがなくても同じインデックスからは常に同一バージョンが選ばれます）。互換範囲が違う要求（`1.x` と `2.x`、`0.1.x` と `0.2.x`）は別々のパッケージとして扱われ、範囲ごとに 1 つの版が選ばれます（[版の統合と共存](#版の統合と共存)）。
- **インデックス構造と `tsuzuri publish`**: インデックスリポジトリの `index/<パッケージ名>.json` が各バージョンの `version`・`git`・`rev`・`sha256`・`dependencies` を保持します。`.tzlib` として公開した版は、`git`・`rev` の代わりに `tzlib`（ファイルの URL）を持ちます（1 つの項目に両方がある、またはどちらもない場合は `E2007` `registry_index_invalid`）。パッケージを公開する際は、対象コミットをプッシュしたうえで以下を実行します。

```sh
# 1. 前バージョンとの公開 API 互換性を事前確認（破壊的変更があれば終了コード 1）
tsuzuri api-diff ../shapes-1.0.0 shapes

# 2. パッケージを型検査し、公開コミットの内容ハッシュを照合してインデックス項目 JSON を出力
tsuzuri publish shapes --git https://example.org/shapes.git --rev 0123456789abcdef0123456789abcdef01234567
```

`tsuzuri publish` はローカルファイルと指定コミットのツリー内容が完全一致することを検証したうえで、インデックスへ追記すべき JSON エントリを標準出力へ出力します。項目の `dependencies` には、依存のキーではなく依存先のパッケージ名（[`package`](#依存の項目の-package-と-namespace) を書いた項目ではその値）が入ります。同じパッケージの異なる互換範囲を要求する 2 つ以上の項目は昇順の配列にまとまります（例: `"common": ["1.2.0", "2.0.0"]`。配列形式の項目を含む `index/<name>.json` は古いコンパイラではファイル全体を読み込めません）。同じ互換範囲の版を 2 回要求するパッケージは公開できません（`E1011` `incompatible_dependency_versions`）。

#### `.tzlib` として公開する（`--tzlib-url`）

`tsuzuri publish <directory|pkg.tzlib> --tzlib-url <URL> [--tzlib <built.tzlib>] [--json]` は、`git`・`rev` の代わりに `tzlib` を持つ index の項目を出力します。index への反映は、git の項目と同じく index リポジトリへの commit です。

```sh
tsuzuri build geometry-core --emit tzlib -o dist/geometry-core-1.2.0.tzlib
tsuzuri publish geometry-core --tzlib-url https://example.org/releases/geometry-core-1.2.0.tzlib --tzlib dist/geometry-core-1.2.0.tzlib
```

```json
{
  "version": "1.2.0",
  "tzlib": "https://example.org/releases/geometry-core-1.2.0.tzlib",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "dependencies": {
    "common": "1.1.0"
  }
}
```

- 入力はパッケージのディレクトリか、その `.tzlib` です。どちらも `tsuzuri test` と同じ読み込みで型検査され、公開の条件（`MAJOR.MINOR.PATCH` の版、版の要求だけの依存、`[native]` なし）が確かめられます。
- `sha256` は、そのパッケージから `tsuzuri build --emit tzlib` が書く `.tzlib` の `content_sha256` です。ディレクトリを入力にして `--tzlib <built.tzlib>` を付けると、そのファイルの `content_sha256` がディレクトリの内容と一致することが確かめられます（不一致は `E2007` `published_package_mismatch`）。
- `--tzlib-url` の URL の規則は [`.tzlib` の URL 依存](#4-url-で固定した-tzlib-依存) と同じで、違反は `E2000`（`invalid_publish_tzlib_url`）です。`--git`・`--rev` との併用は `E2000`（`option_conflict`）です。
- `publish` は URL のファイルを取得しません。出力した `sha256` と同じ内容の `.tzlib` を、利用者がその URL に置きます。

### 4. URL で固定した `.tzlib` 依存

Git リポジトリを持たずに、GitHub Releases のアセットや社内のアーティファクト置き場に置いた `.tzlib` を、URL と内容のハッシュで名指しします。

```toml
[dependencies]
geometry-core = { tzlib = "https://example.org/releases/geometry-core-1.2.0.tzlib", sha256 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", capabilities = [] }
```

- キーは `tzlib`・`sha256` の順に 1 行で書き、後ろに `trusted`・`namespace`・`capabilities` を付けられます。
- `tzlib` の URL の規則は git 依存の URL と同じで（`https://` か `file:///` で始まる 2,048 バイト以下の印字可能 ASCII。空白・`@`・`?`・`#`・`\` は不可）、パスの最後の要素が `.tzlib` で終わる名前でなければなりません（大文字・小文字は区別しません。`https://example.tzlib` のようにホストだけの URL は不可）。
- `sha256` は 64 桁の小文字 16 進で、`.tzlib` の `content_sha256`（`Tsuzuri.lock` の `sha256` と同じ計算。`tsuzuri publish --tzlib-url` が出力する値）です。
- 形・URL・`sha256` の誤りは `E0002`（`invalid_tzlib_dependency`）です。
- URL で名指しした `.tzlib` のマニフェストに書ける依存は、registry の版の要求と `.tzlib` の URL 依存です。path 依存と git 依存は `E1011`（`dependency_kind_not_allowed`）、`[native]` は `E2000` で、診断はその `.tzlib` を名指しした項目に出ます。
- 取得するのは `tsuzuri fetch` だけです。ほかのコマンドは `Tsuzuri.lock` とパッケージストアから読みます（[`tsuzuri fetch` と `Tsuzuri.lock` によるオフライン再現性](#tsuzuri-fetch-と-tsuzurilock-によるオフライン再現性)）。

### 依存の項目の `package` と `namespace`

依存の項目には、取得元（`path`・`git`・`version`・`tzlib`）の前に `package = "<パッケージ名>"` を、取得元の後ろに `namespace = "<名前空間>"` を書けます（`capabilities` は常に最後に書きます）。

```toml
[dependencies]
common-v1 = { package = "common", version = "1.2.0", namespace = "Acme::CommonV1" }
common-v2 = { package = "common", version = "2.0.0", namespace = "Acme::CommonV2" }
```

- `package` は依存先のパッケージ名です。省略するとキーがパッケージ名になります。1 つのマニフェストで同じパッケージの 2 つの版を使うときに、キーを分けるために書きます。値が依存先の `name` と違うと `E1011`（`dependency_name_mismatch`）です。
- `namespace` は、このパッケージのコードがその依存を書くときの名前空間です。依存先の既定の名前空間（`Acme::Common`）とその下の名前空間が、指定した名前空間（`Acme::CommonV1`）に置き換わります。依存先のファイルが `namespace` 宣言で既定の名前空間の外に置いたモジュールは置き換わりません。形式は `[package]` の `namespace` と同じで、合わない値は `E1011`（`invalid_package_namespace`）です。
- 1 つのパッケージの直接依存の名前空間は、互いに違い、そのパッケージ自身の名前空間とも違う必要があります。同じになると `E1011`（`duplicate_dependency_namespace`。`direct dependencies 'common-v1' and 'common-v2' both use namespace 'Acme::Common'; add namespace = "..." to one entry`）で、片方に `namespace` を書いて解消します。別々のパッケージが、それぞれ同じ名前空間の依存を持つことは衝突になりません。
- ルートパッケージのモジュールと名前空間が重なる依存は `E1011`（`module_namespace_collision`）です。依存先の名前空間と、ルートのマニフェストが依存に付けた `namespace` の両方を比べます。
- 診断と `tsuzuri doc` に出るモジュール名は、`namespace` で置き換えた名前ではなく、依存先が宣言した名前です。

## `tsuzuri fetch` と `Tsuzuri.lock` によるオフライン再現性

Git 依存、レジストリ依存、または `.tzlib` の URL 依存を追加・更新した際は、`tsuzuri fetch` を実行してパッケージを取得し、`Tsuzuri.lock` を生成します。

```sh
tsuzuri fetch .
```

```mermaid
flowchart LR
    Toml["Tsuzuri.toml"] -->|tsuzuri fetch（ネットワーク・git・curl 使用）| Store["ローカルパッケージストア<br>packages/git/&lt;sha256&gt;/<br>packages/tzlib/&lt;sha256&gt;/"]
    Toml -->|tsuzuri fetch| Lock["Tsuzuri.lock<br>（rev・version・tzlib・sha256 記録）"]
    Lock -->|完全オフライン照合| Build["check / build / run / test / doc / lsp"]
    Store -->|毎回 SHA-256 検証| Build
```

- **安全なツリー展開**: `fetch` は作業ツリーを作らず一時 bare リポジトリに対して `ls-tree` / `cat-file` のみを実行するため、Git フック・フィルタ・サブモジュール・シンボリックリンクは一切実行されません。大文字小文字のみが異なる衝突パスや不正文字を含むパスも `E2007` で拒否されます。`[sources]` の `excludes` などパッケージに含まれないパスは、ストアへ置かれず内容のハッシュにも入りません。
- **`.tzlib` の取得**: パッケージストアに同じ `sha256` の内容がすでにあれば、何も取得しません。なければ、`file:///` の URL はそのパスの通常ファイルを読み（`%XX` はデコードします。シンボリックリンクとディレクトリは不可。Windows では `file:///C:/dist/name.tzlib` のように、デコードした後のパスがドライブで始まる URL だけを受け付けます）、`https://` の URL は curl で一時ファイルへダウンロードします。読んだファイルを [`.tzlib` の読み込み時の検証](#ファイル形式と読み込み時の検証) と同じ手順で検証し、`content_sha256` が項目の `sha256`（registry の版では index の `sha256`）と一致したときだけ `packages/tzlib/<sha256>/` に展開します。検証を通らなかったファイルはストアに残りません。
- **curl の起動**: curl は環境変数 `TSUZURI_CURL` のプログラムです。未設定のときは、Windows では `%SystemRoot%\System32\curl.exe`（なければ `PATH` の `curl`）、ほかのホストでは `PATH` の `curl` を使います。引数は `--globoff --proto =https --fail --silent --show-error --location --max-redirs 5 --connect-timeout 30 --speed-limit 1 --speed-time 60 --max-filesize 67108864 -o - <URL>` です。URL の `[`・`]`・`{`・`}` は curl のパターンとして展開されず、`https` 以外へのリダイレクトには従いません。接続が 30 秒を超えたとき、または 60 秒間 1 B/s 未満で停滞したときは中断して `E2007`（`tzlib_download_failed`）になります（`git` にも `-c http.lowSpeedLimit=1 -c http.lowSpeedTime=60` を渡します）。標準出力から最大 64 MiB と 1 バイトまで一時ファイルへ書き込み、超えた時点で curl を終了して一時ファイルを削除し、`E1017`（`tzlib_too_large`）を返します（curl の版や `Content-Length` の有無に依存しません）。
- **取得の失敗**: 取得できない（ファイルがない、通常ファイルでない、読む権限がない、curl が起動しない、curl が失敗した）ときは `E2007`（`tzlib_download_failed`）、`.tzlib` として読めないときは `E2007`（`tzlib_invalid`・`tzlib_checksum_mismatch`）か `E1017`（`tzlib_too_large`）、内容のハッシュが項目の `sha256` と違うときは `E2007`（`tzlib_checksum_mismatch`。registry の版では `registry_checksum_mismatch`）です。`https://` から取得したパッケージと index は、`file:///` の依存を持てません（`E2007` `file_url_after_https`）。
- **`Tsuzuri.lock` の管理**: 展開された全ソースと `Tsuzuri.toml` から計算された SHA-256 ダイジェストが `Tsuzuri.lock` に正規形で記録されます。形式は、Git 依存だけなら `format: 1`、レジストリ依存を含む場合は `version` 付きの `format: 2`、`.tzlib` の項目が 1 件でもあるか 1 つのパッケージ名に複数の版がある場合は `format: 3` です。`.tzlib` の項目は `git`・`rev` の代わりに `tzlib`（URL）を持ち、registry の版として取得したものは `name` の次に `version` を持ちます。`format: 3` を使わないプロジェクトの lockfile は以前と 1 バイトも変わらず、コンパイラは 3 つの形式をすべて読みます。`Tsuzuri.lock` は必ず Git 等のバージョン管理に含めます。

```json
{
  "format": 3,
  "packages": [
    {
      "name": "geometry-core",
      "tzlib": "https://example.org/releases/geometry-core-1.2.0.tzlib",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

- **完全オフライン検証（`E2007`）**: 通常のビルド・検査・テスト・LSP は一切ネットワークに触れず、git も curl も起動しません。`Tsuzuri.lock` の欠落、未取得パッケージ、ロックファイルやレジストリインデックスとの SHA-256 不一致（公開済み版の書き換えやストア改ざん）はすべて `E2007` で即座に停止します。`format: 1`・`2` の lockfile に `tzlib` のキーがある場合と、`format: 3` の lockfile に互換の範囲が同じ版が 2 つある場合も `E2007`（`invalid_lockfile`）です。パッケージストアがないとき（`TSUZURI_CACHE_DIR=""`）は、git 依存と URL・registry の `.tzlib` を読み込めません。

## 単一ファイルのパッケージ（`.tzlib`）

`.tzlib` は、パッケージ自身の `Tsuzuri.toml` と `.tz`・`.tt`・`.tc` のソースを 1 つにまとめたファイルです。依存パッケージの中身は入らず、依存は `[dependencies]` の項目として残ります。ソースをそのまま持つので、ジェネリクス、型クラス（`.tt`）、ビルダー（`.tc`）、`const def`、所有権の検査、`[capabilities]` は、パッケージのディレクトリを依存にした場合と同じに働き、生成される LLVM IR も同じです。

### 書き出し（`tsuzuri build --emit tzlib`）

```sh
tsuzuri build geometry-core --emit tzlib -o vendor/geometry-core-0.2.0.tzlib
```

- **検査**: 書き出す前に、`tsuzuri test` と同じ読み込み（`Main.tz` は不要で、全モジュールと依存を読む）でパッケージ全体を検査します。型・所有権・権限の誤りが 1 つでもあれば `.tzlib` は書かれません。警告は表示され、`--deny-warnings` を付けると警告でも書かれません。入力がファイルのときは、そのファイルのあるディレクトリのパッケージが対象です。
- **出力先**: `-o` を省くと、パッケージのディレクトリの `<[package] の name>.tzlib` に書かれます。`-o` のパスは `.tzlib` で終わる必要があり（大文字・小文字は区別しません）、ほかの名前は `E2000`（`output_extension_invalid`）です。出力は一時ファイルに書いてから rename で置かれ、ディレクトリ、シンボリックリンク、プロジェクトのソースとマニフェストは置き換えられません（`E2003`）。
- **入るファイル**: `Tsuzuri.toml` と、モジュールの探索が見つけるソースです。`.` で始まる要素のあるパス、知識グラフのディレクトリ、依存パッケージのディレクトリ、`Tsuzuri.lock`、ほかの拡張子のファイルは入りません。`[sources]` を持つパッケージでは、すべてのターゲットのソースが入り、`excludes` のディレクトリ（`common` にディレクトリを並べたときは、どのキーにも書いていないディレクトリも）は入りません。型検査しないほかのターゲットのソースに構文エラーがあると、そのファイルの位置の `E0002` で止まります。
- **改行**: `\r\n` は `\n` に直してから格納されるので、同じパッケージからはどのホストでも 1 バイトも違わない `.tzlib` ができます。`\n` が続かない `\r` を含むファイルは `E2007`（`tzlib_invalid`）です。
- **書き出せないパッケージ**: `Tsuzuri.toml` のないディレクトリやファイルは `E2000`（`project_manifest_missing`）、`[native]` を持つパッケージは `E2000`（`native_link_setting_not_allowed`）です（`extern` の `@link("...")` はソースの一部なので入ります）。ディレクトリを指す path 依存と git 依存は `E1011`（`dependency_kind_not_allowed`）です。ASCII の大文字・小文字だけが違うパスを持つパッケージと、path 依存のパスに `\` か `:` を含むパッケージは `E2007`（`tzlib_invalid`）です（`\` を区切りに、`:` をドライブ名に読むのは Windows だけで、ホストによって指すファイルが変わるためです）。
- **使えないオプション**: `.tzlib` はどのターゲットのビルドも読むソースなので、コード生成のオプションは `E2000` です。`--target`、`-O0`〜`-O3`、`-Os`、`-Oz`、`--cpu`、`--backend`、`--lto`、`-g`、`--debug-output`、`--debug-map`、`--strip`、`--trap-info`、`--trap-mode`、`--overflow-report`、`--allocator`、`--freestanding`、`--subsystem`、`--cet-compat`、`--cf-guard`、`--wasm-feature`、`--wasm-host`、`--wasm-max-memory`、`--wasm-stack-size`、`--wasm-opt`、`--stack-size`、`--tzroutine-stack-size`、`--emit-relocs`、`--profile-generate`、`--profile-use`、`--bolt-use`、リンク入力（`--link`、`-l`、`-L`、`--framework`、`-F`、`--rpath`）が当たります。`--deny-warnings`、`--warn`、`--json`、`--no-cache`、`--no-server`、`--kg`、`--no-kg`、`--kg-dir` は使えます。

### 依存としての `.tzlib`

path 依存のパスが、拡張子 `.tzlib`（大文字・小文字は区別しません）の通常ファイルを指すとき、そのファイルがパッケージとして読み込まれます。新しいキーはありません。

```toml
[dependencies]
geometry-core = { path = "vendor/geometry-core-0.2.0.tzlib", capabilities = [] }
```

- 依存のキーと `.tzlib` の中の `[package]` の `name` の一致、循環、名前空間の重複、`capabilities` の積、`trusted = true`、1 つの名前に 1 つの取得元の規則は、ディレクトリの path 依存と同じです。パスの途中の要素は実在のディレクトリでなければならず、`.tzlib` へのシンボリックリンクは `E1011`（`symlink_not_followed`）です。`.tzlib` で終わる名前のディレクトリは、パッケージのディレクトリとして読まれます。
- `.tzlib` のマニフェストに書ける依存は、registry の版の要求、ほかの `.tzlib` を指す path 依存、`.tzlib` の URL 依存です。`.tzlib` を指す path は、その `.tzlib` のあるディレクトリからの相対パスです（`vendor/a.tzlib` の `b = { path = "b.tzlib" }` は `vendor/b.tzlib`）。ディレクトリを指す path 依存と git 依存は `E1011`（`dependency_kind_not_allowed`）、`[native]` は `E2000`（`native_link_setting_not_allowed`）で、診断はその `.tzlib` を指す依存の項目に出ます。`.tzlib` で終わらない path は、指す先があるかどうかを調べずに `E1011` になります。版の要求は、利用側のプロジェクトの `tsuzuri fetch` と `Tsuzuri.lock` で解決されます。
- 検証を通ったファイルは、ビルドキャッシュの保存先の `packages/tzlib/<content_sha256 の 16 進>/` に展開されます。マニフェストとソースの内容は検証した `.tzlib` から読まれ、展開先はそのソースのパスになります。エディターの定義ジャンプと `-g` のデバッグ情報は、この実ファイルを指します。すでにある展開先は、内容のハッシュが一致すれば再利用され、一致しなければ `.tzlib` の内容で置き換えられます。
- キャッシュの保存先がないとき（`TSUZURI_CACHE_DIR=""`）、保存先に書けないとき、`build`・`run`（`watch build` を含む）に `--no-cache` を付けたとき、および `tsuzuri mcp` を実行するときは展開されず、メモリ上で読み込まれます。ビルドは成功し、生成される IR も同じです。このときソースのパスは `vendor/geometry-core-0.2.0.tzlib/Shapes/Area.tz` のように `.tzlib` のパスの下の名前になり、実ファイルはありません。
- 内容が同じ `.tzlib` は、置き場所やファイル名が違っても 1 つのパッケージです。展開されるかどうかで、プロジェクトが読み込めるかどうかは変わりません。ただし、その `.tzlib` の path 依存が、ファイルごとのディレクトリから違うパッケージ（同じファイルでも、内容が同じファイルでもないもの）を指すときは、1 つのパッケージにできないので `E1011`（`conflicting_dependency_source`）です。メッセージは 2 つのファイルと、その依存のキーを示します。path 依存はどちらのファイルについても依存の走査と同じ規則で解決されるので、シンボリックリンクを通る path は、2 つ目のファイルでも `E1011`（`symlink_not_followed`）です。
- `.tzlib` を依存にしたプロジェクトの出力（`-o`）は、読み込みが読んだ `.tzlib` を置き換えられません（`E2003`）。内容が同じ `.tzlib` を複数の場所で名指ししたときは、そのどのファイルも、それぞれのファイルの path 依存の `.tzlib`（上の比較で読んだものを含む）も置き換えられません。`tsuzuri doc` の出力先のディレクトリが、入力または依存の `.tzlib` を含むときも `E2003`（`doc_output_contains_sources`）です。`tsuzuri kg build`・`tsuzuri kg clean` の知識グラフのディレクトリが依存の `.tzlib` を含むときは `E2009`（`kg_not_ours`）、`--emit app` が置き換える `.app` が依存の `.tzlib` を含むときは `E2003`（`output_overwrites_input`）です。
- path 依存の `.tzlib` は `Tsuzuri.lock` に記録されず、コマンドのたびに読み込まれて検証されます。`tsuzuri watch` は `.tzlib` の内容を SHA-256 で監視して差し替えを検知します。

### 入力としての `.tzlib`

`tsuzuri check <pkg.tzlib>`、`tsuzuri doc <pkg.tzlib> -o <outdir>`、`tsuzuri audit <pkg.tzlib>`、`tsuzuri api-diff <old> <new>`（ディレクトリと混ぜられます）は、`.tzlib` をルートのパッケージとして読みます。

- 入力の `.tzlib` は展開されず、`.tzlib` の隣にも何も書かれません（`check` は知識グラフを書きません）。`.tzlib` が持つ `.tzlib` の path 依存は、[依存としての `.tzlib`](#依存としての-tzlib) の規則で読み込まれ、展開されます。
- 版の要求か URL 依存を持つ `.tzlib` を入力にしたとき、依存を読むコマンド（`check`、`doc`、`audit`、`api-diff --effective`、`publish`）は、その `.tzlib` と同じディレクトリの `Tsuzuri.lock` を使います。`--emit tzlib` の既定の出力先はパッケージのディレクトリなので、そこにはパッケージの `tsuzuri fetch` が書いた lockfile があります。単体の `.tzlib` には `tsuzuri fetch <pkg.tzlib>` で同じディレクトリに `Tsuzuri.lock` を書けます（同じディレクトリに `Tsuzuri.toml` があるとき、またはほかの `.tzlib` がありそのどれかが lockfile を要するときは `E2000` で拒否し、何も書きません）。同じディレクトリに `Tsuzuri.lock` がなければ `E2007`（`lockfile_missing`）です。
- `build`・`run`・`test`・`bench` に `.tzlib` を渡すと `E2000`（`input_extension_invalid`）、`.tzlib` へのシンボリックリンクを渡すと `E1011`（`symlink_not_followed`）です。`.tzlib` を使ってビルドするときは、`[dependencies]` に `{ path = "..." }` で書きます。

### ファイル形式と読み込み時の検証

`.tzlib`（format 1）の整数はすべてリトルエンディアンで、パディングはありません。

| オフセット | バイト数 | 内容 |
| --- | --- | --- |
| 0 | 8 | マジック `TZLIB\0\0\x01` |
| 8 | 4 | `format_version`（`u32`。値は 1） |
| 12 | 32 | `content_sha256`。格納したファイルの内容のハッシュ（`Tsuzuri.lock` の `sha256` と同じ計算）の 32 バイト |
| 44 | 4 | `entry_count`（`u32`。2〜4097。`Tsuzuri.toml` 1 件とソース 1〜4096 件） |
| 48 | 可変 | 目次。ファイルごとに `path_len`（`u32`。1〜1024）、パス（UTF-8 の `/` 区切りの相対パス）、`offset`（`u64`。本文の先頭からのバイト位置）、`length`（`u64`）。パスのバイト順で厳密に昇順 |
| 目次の直後 | 可変 | 本文。目次の順に、間を空けずに並べた UTF-8 のテキスト |
| 末尾の 32 バイト | 32 | `archive_sha256`。それより前の全バイトの SHA-256 |

上限は、ファイル全体が 64 MiB、`Tsuzuri.toml` が 1 MiB、各ソースが 4 MiB（ソースファイルの上限と同じ）、ソースが 4,096 件、パスが 1,024 バイトかつ 16 要素、ディレクトリが 1,023 個です。超えると `E1017`（`tzlib_too_large`）です。

`.tzlib` を読むコマンドは、次の順に確かめてからファイルを使います。

1. 長さ（80 バイト以上、64 MiB 以下）。
2. マジックと `format_version`。
3. `archive_sha256`。
4. 目次。項目数、パスの長さと UTF-8、昇順、`offset` が前のファイルの終わりと同じであること、本文の長さと合うこと（`offset + length` はオーバーフローを検査して足します）。
5. ファイルの規則。`Tsuzuri.toml` がちょうど 1 件あり、マニフェストとして読めて、path 依存のパスが `\` と `:` を含まないこと。ほかのファイルが `.tz`・`.tt`・`.tc` のモジュールのパスであること（各ディレクトリ名と、拡張子を除いたファイル名が識別子で、ファイル名は ASCII の大文字で始まる）。ASCII の大文字・小文字だけが違うパスやディレクトリ名がないこと。本文が UTF-8 で `\r` を含まないこと。`[sources]` が除くディレクトリのファイルを含まないこと。`[sources]` の各項目を前から部分ごとに見て、書き方と大文字・小文字だけが違う部分（`[sources] macos of Tsuzuri.toml lists 'Mac/OS', but the directory is 'mac'`）と、ディレクトリでなくファイルである部分（`[sources] macos of Tsuzuri.toml lists 'Mac.tz', but 'Mac.tz' is a file; [sources] lists directories`）がないこと（パッケージストアがパッケージを検査する規則と同じです）。上の上限を超えないこと。
6. ファイルから計算し直した `content_sha256`。

形式の誤りは `E2007`（`tzlib_invalid`）、ハッシュの不一致は `E2007`（`tzlib_checksum_mismatch`）、上限の超過は `E1017`（`tzlib_too_large`）です。診断は、そのファイルを指す依存の項目（入力として渡したときはそのファイル）を指します。

## 版の統合と共存

### 互換の範囲が同じ版の統合

複数のパッケージが同じパッケージの違う版を要求しても、互換の範囲（1.0.0 以降は同じ `MAJOR`、それより前は同じ `0.MINOR`）の中なら、グラフ全体で 1 つの版にまとまります。`.tzlib` のマニフェストの版の要求も、path 依存・URL 依存・registry の版のどれで読み込まれた `.tzlib` のものでも、プロジェクトのほかの要求と一緒に最小版選択にかけられます。`lib-a` が `common = { version = "1.1.0" }` を、`lib-b` が `common = { version = "1.3.0" }` を要求すると、`common` は 1.3.0 の 1 つだけが取得され、両方がそれを使います。index に 1.4.0 があっても選ばれません。

### ベンダリングした `.tzlib` による版の統合

`[registry]` を使わない構成では、ルートのパッケージがあるパッケージを `.tzlib`（path 依存か URL 依存）で名指ししているとき、そのパッケージ名への版の要求は、グラフのどのパッケージが書いたものでもその `.tzlib` に解決されます。`[registry]` も `Tsuzuri.lock` も要りません。

```toml
[dependencies]
common = { path = "vendor/common-1.3.0.tzlib" }
lib-a = { path = "vendor/lib-a.tzlib" }
lib-b = { path = "vendor/lib-b.tzlib" }
```

- 名指しした `.tzlib` の `[package]` の `version` が、すべての要求を満たす（要求の版以上で、互換の範囲が同じ）必要があります。満たさない要求が 1 つでもあると `E1011`（`incompatible_dependency_versions`）で、メッセージは要求の版・要求したパッケージ・名指しした `.tzlib` の版を示し、診断はルートのマニフェストのその項目を指します。ルートのパッケージ自身が書いた版の要求も、キーの順序によらず、名指しした `.tzlib` に解決されます。
- 互換の範囲が違う版の要求には、範囲ごとに 1 つの `.tzlib` を名指しします。2 つ目からは `package` でパッケージ名を書き、キーを変えます（例: `common-v2 = { package = "common", path = "vendor/common-2.0.0.tzlib", namespace = "Acme::CommonV2" }`）。名指しした `.tzlib` のどれとも互換の範囲が合わない要求は、上と同じ `E1011` です。
- この規則が働くのは、ルートのパッケージの `[dependencies]` の項目だけです。依存パッケージが `.tzlib` で名指ししたパッケージに、別のパッケージが版を要求すると、これまでどおりエラーです（`tsuzuri fetch` は「1 つの名前に 1 つの取得元」の規則の `E1011` `conflicting_dependency_source` を報告します）。
- ディレクトリを指す path 依存と git 依存は、版の要求の代わりになりません（`E1011`）。
- registry と併用すると、`tsuzuri fetch` は名指しされたパッケージ名を index に問い合わせません。

### 互換の範囲が違う版の共存

名前空間が同じでも、パッケージ名か版の互換の範囲が違うパッケージは、別々のパッケージとして同じビルドに読み込まれます。`lib-a` が `common 1.2.0` を、`lib-b` が `common 2.0.0` を要求すると、`lib-a` のコードの `Acme::Common::Token` は 1.2.0 の型、`lib-b` のコードの `Acme::Common::Token` は 2.0.0 の型になります。

- 2 つの型は別の型で、相互に変換されません。片方の値をもう片方の型の位置に渡すと `E1003` で、型名のあとにパッケージ名と版が付きます（`expected Acme::Common::Token (package common 2.0.0), found Acme::Common::Token (package common 1.2.0)`）。
- パッケージ名と版が付くのは、名前空間を別のパッケージと共有しているパッケージの型と型クラス（`no instance for Acme.Common.Shape.Shape<i32> (package common 1.2.0)` など）と、`tsuzuri doc` のそのモジュールのページの題です。無修飾の名前が 2 つの版の宣言に当たって曖昧になったときの案内は、参照したパッケージが書ける名前、つまり `namespace` で置き換えた名前を示します（`qualify it as Acme::CommonV1::Value.Token or Acme::CommonV2::Value.Token`）。
- 型・関数・型クラスのインスタンスはパッケージごとに別のシンボルになり、リンクで衝突しません。名前空間を共有するパッケージがないプロジェクトでは、シンボル名も生成される LLVM IR も以前と同じです。
- 名前空間が同じ、またはマニフェストの名前空間が異なっていてもソースの `namespace` 宣言やディレクトリ配置から作られるモジュールのフルパス（入れ子の名前空間パスを含む）が衝突する 2 つのパッケージは、パッケージ名か互換範囲が違えば依存パッケージ側にインスタンスセグメントを付けて隔離されます（`[sources]` による除外にかかわらず全ターゲットのソースヘッダーで判定するため、ターゲットによってセグメントは変わりません）。パッケージ名と互換範囲も同じ 2 つのパッケージ、およびどちらかの `version` が `MAJOR.MINOR.PATCH` の形でない 2 つのパッケージは、区別できないので `E1011`（`ambiguous_package_root`）です。
- 1 つのパッケージが同じパッケージの 2 つの版を直接使うときは、[`package` と `namespace`](#依存の項目の-package-と-namespace) でキーと名前空間を分けます。
- `tsuzuri api-diff --effective` は、依存パッケージの型を、そのパッケージと版の互換の範囲で区別して比べます。公開関数の引数を `ref C1::Value.Token`（`common` 1.2.0）から `ref C2::Value.Token`（`common` 2.0.0）に変えると breaking です。使わない 2 つ目の版を `[dependencies]` に足すことや、同じ互換の範囲の新しい版（1.2.0 から 1.3.0）への更新は変更になりません。公開した型の依存パッケージを互換の範囲が違う版に変えると、型の名前が同じでもルートの利用者には別の型になるので、breaking として報告されます。報告には宣言がソースの形のまま出ます。

## 直接依存だけを名指しできる名前解決

マニフェストを持つパッケージのコードが名前で参照できるのは、次の 3 つだけです。

1. そのパッケージ自身のモジュール
2. そのパッケージの `Tsuzuri.toml` の `[dependencies]` に書いたパッケージ（直接依存）のモジュール
3. 標準ライブラリ

名前空間のパス、`using`、モジュール名を付けない型名・union のケース名・型クラス名・アクティブパターン名・ビルダーの別名のすべてに、この範囲が適用されます。マニフェストのないプログラム（単一のフォルダー）は、これまでどおりすべてのモジュールを参照できます。

- 値は、名指しできないパッケージの型でも受け渡せます。`lib-a` の関数が `common` の型の値を返すとき、`common` を `[dependencies]` に書いていないアプリケーションも、その値を変数に束縛して `lib-a` の別の関数に渡せます。型注釈に `common` の型名を書くときだけ、`common` を `[dependencies]` に足します。
- 名指しできない名前を書いたときの診断は、`E1002`・`E1004`（`using` では `E1011`）になり、範囲外の名前は候補と修正案から除かれます。範囲外のパッケージで解決できるときは、`help` にそのパッケージ名と `[dependencies]` への追加案内が表示されます。

### 以前との違い

以前のコンパイラで書いたパッケージを移行するときは、次の 3 点を確かめます。マニフェストのないプログラムには、どれも当たりません。

1. **間接依存と、自分に依存しているパッケージは名指しできない**: 依存パッケージがさらに依存しているパッケージ（間接依存）と、自分に依存しているパッケージ（ルートパッケージなど）のモジュールは、名前で参照できなくなりました。間接依存の名前を書くパッケージは、そのパッケージを自分の `[dependencies]` に足します。自分に依存しているパッケージは、`[dependencies]` に足すと依存が循環する（`E1011`）ので、名指しする方法がありません。依存パッケージからそのパッケージのコードを呼ぶには、依存パッケージが型クラスを宣言し、依存しているパッケージがそのインスタンスを書きます。
2. **依存パッケージの `export def` はホストのシンボルにならない**: ホストへ公開される C／WebAssembly のシンボル `tz_<name>` になるのは、ルートパッケージの `export def` だけです。依存パッケージの `export def` は、そのパッケージの公開関数として呼べますが、シンボルは出力されず、ヘッダーとバインディングにも現れません。同じ名前の `export def` を持つ 2 つの依存パッケージ（同じパッケージの 2 つの版を含む）を、同じビルドに入れられます。ホストへ公開する関数は、ルートパッケージに `export def` として書きます。
3. **依存パッケージのインスタンスはパッケージ単位のオーファン規則に従う**: 依存パッケージが宣言する `instance` は、型クラスの種類によらず、そのパッケージが型クラスを宣言しているか、ディスパッチ位置（型引数が 1 つの型クラスではその型）の先頭の型コンストラクタを宣言している必要があります。どちらでもないインスタンス（標準ライブラリの型クラスを、標準ライブラリの型やほかのパッケージの型に対して実装するものなど）は `E1016`（`orphan_instance`）です。`build --emit tzlib`・`publish`（`--git` と `--tzlib-url` の両方）、および `.tzlib` を入力とする `check`・`audit` でもルートパッケージに対して同じ規則を適用します（違反時は `--emit tzlib` もファイルを書き出しません）。一方、ディレクトリ入力の `check`・`test`・`doc`・`build`・`run` とマニフェストのないプログラムは以前と同じ規則です（[型クラスのオーファン規則](../types/type-classes.md#オーファン規則e1016-orphan_instance)）。

## ターゲット別のソース（`[sources]`）

`Tsuzuri.toml` の `[sources]` に、パッケージのソースを置くディレクトリと、そのディレクトリを使うターゲットを書けます。macOS・Windows・Linux の実装をディレクトリで分けたパッケージを、1 つのパッケージ（1 つの `.tzlib`）のまま配布できます。`[sources]` は `[package]` の後に 1 回だけ書けます。

```toml
[sources]
common = ["*"]
excludes = ["docs", "examples"]
macos = ["MacOS", "Unix"]
linux = ["Linux", "Unix"]
windows = ["Windows"]
```

| キー | 意味 |
| --- | --- |
| `common` | どのターゲットでも読むディレクトリ。省略と `["*"]` は同じ意味で、ほかのキーに書いていないすべてのディレクトリを指す。`["Core", "Layout"]` のように並べると、並べたディレクトリだけになる（`[]` も書ける） |
| `excludes` | パッケージに含めないディレクトリ（文書、サンプル、ベンチマーク、ツールなど） |
| `macos`・`windows`・`linux` | その OS をターゲットにするときだけ読むディレクトリ |
| `unix` | macOS と Linux をターゲットにするときだけ読むディレクトリ |
| `wasm` | `wasm32` と `wasm64` をターゲットにするときだけ読むディレクトリ |

- パッケージのルート直下の `.tz`・`.tt`・`.tc` は、どのターゲットでも読まれます。
- ターゲットは `--target` で決まります。`--target` のない実行と `--target native` のターゲットは、コンパイラを動かしているマシンです。`build`・`run`・`test`・`bench`・`check`・`audit`・`doc` は、ルートのパッケージとすべての依存パッケージ（path・git・registry・`.tzlib`）の `[sources]` を、同じターゲットで評価します。同じパッケージの 2 つの版が共存するときは、版ごとに、その版の `Tsuzuri.toml` の `[sources]` が使われます。`api-diff` は `--target` 省略時に全 7 ターゲットプロファイルを比較し（`--target` で 1 つに絞り込み可能）、言語サーバーなど `--target` を持たないコマンドのターゲットはコンパイラを動かしているマシンです。
- ターゲットに合わないディレクトリのソースは、プログラムに入りません。そのモジュールの名前は参照できず、型検査もされません。OS ごとのディレクトリのファイルが同じ `namespace` を宣言すると、同じ名前のモジュールを OS ごとに用意できます。
- `excludes` のディレクトリは読まれません。中にシンボリックリンクや深いディレクトリがあっても診断は出ず、ディレクトリがなくてもエラーになりません。`common` にディレクトリを並べたときは、どのキーにも書いていないディレクトリも読まれません。
- `[sources]` のないパッケージの動作は変わりません。

### 書き方の規則

ディレクトリは、パッケージのルートからの相対パスを `/` で区切って書きます（`backends/windows`）。

- 受け付けるキーは上の 7 つです。ほかのキーは `E0002`（`unknown_manifest_key`。`unknown sources key; expected common, excludes, macos, windows, linux, unix, or wasm`）、同じキーの 2 回目は `E0002`（`duplicate_manifest_key`）です。
- `"*"` を書けるのは `common = ["*"]` だけです。ほかのパスと並べた `"*"`、`common` 以外のキーの `"*"`、`*`・`?`・`[` を含むパス、空文字列、先頭か末尾の `/`、空の部分、`.`・`..`、`.` で始まる部分、`\`・`:`・制御文字を含むパスは `E0002`（`invalid_sources_entry`）です。
- 同じディレクトリを 2 回書けるのは、ターゲットのキー（`macos`・`windows`・`linux`・`unix`・`wasm`）どうしで共有するときだけです（上の例の `Unix`）。同じキーの中の重複、`common` とターゲットのキーの重複、`excludes` とほかのキーの重複、ASCII の大文字・小文字だけが違う 2 つの書き方は `E0002`（`duplicate_sources_entry`）です。
- 書いたディレクトリの一方がもう一方の中にある指定は `E0002`（`nested_sources_directory`）です。`Windows` と `Windows/Arm64`、`macos = ["MacOS"]` と `excludes = ["MacOS/Scratch"]` がこれに当たります。ASCII の大文字・小文字を区別せずに比べます。

### ディレクトリの検査

パッケージを読み込むたびに、ターゲットに関係なく、書いたすべてのディレクトリが検査されます。診断は `E1011` で、そのパッケージの `Tsuzuri.toml` を指します。

- `common` とターゲットのキーのディレクトリは、実在するディレクトリである必要があります。ないとき、ディレクトリでないときは `invalid_source_path`、シンボリックリンク（パスの途中を含む）のときは `symlink_not_followed` です。ソースが 1 つもない空のディレクトリは書けます。
- ディレクトリの名前は、ディスク上の名前と大文字・小文字まで一致させます。`MacOS` に対して `"macOS"` と書くと、大文字・小文字を区別しないファイルシステムでも `source_filename_case_mismatch`（`[sources] macos lists 'macOS', but the directory entry is 'MacOS'; write it exactly as it is, including case`）です。
- `excludes` のディレクトリは、なくてもエラーになりません。あるときは、名前の大文字・小文字の一致（`source_filename_case_mismatch`）と、ディレクトリであること（通常ファイルは `invalid_source_path`）が検査されます。ディレクトリへのシンボリックリンクは、辿らずに読み飛ばされます。
- git・registry で取得した依存と、URL で取得した `.tzlib` の依存は、パッケージストアにソースだけが置かれます。ソースのないディレクトリはストアにないので、これらのパッケージでは、ディレクトリがないことをエラーにしません。

### すべてのターゲットのソースを対象にする処理

次の処理は、ターゲットで絞らず、すべてのターゲットのソースを対象にします。除かれるのは、`excludes` のディレクトリと、`common` にディレクトリを並べたときのどのキーにもないディレクトリです。結果は、実行するマシンにも `--target` にも依存しません。

- **パッケージの内容のハッシュ**（`Tsuzuri.lock` と registry の `sha256`）、`tsuzuri fetch` がパッケージストアへ置くファイル、`tsuzuri publish` の照合。`excludes` のファイルは、commit にあってもストアへ置かれず、ハッシュにも入りません。ソースの改行が LF なら、ローカルのディレクトリ、git の commit、`.tzlib` の 3 つで、同じパッケージのハッシュは一致します。`.tzlib` は CRLF を LF にしてソースを収めるので、CRLF のソースを持つパッケージは、`.tzlib` にすると別のハッシュになります（照合はそれぞれの形の中で行われるので、この違いで照合が失敗することはありません）。`tsuzuri fetch` は、git の commit の木で `[sources]` の各項目を部分ごとに検査し、パッケージのディレクトリと同じ誤りを `E1011` で止めます。大文字・小文字だけが違う名前は `source_filename_case_mismatch`（`[sources] macos of git dependency 'kit' lists 'MacOS', but the directory in its commit is 'macOS'; the package must write it exactly as it is, including case`。違うのがファイルの名前なら `but the entry in its commit is '…'`）、ディレクトリの場所にあるファイルは `invalid_source_path`（`… lists 'MacOS', which is not a directory; [sources] lists directories`）、シンボリックリンクは `symlink_not_followed`（`… which is or passes through a symbolic link; module discovery does not follow symbolic links`。`excludes` のシンボリックリンクは除きます）です。commit にディレクトリがないことはエラーにしません。
- **`tsuzuri build --emit tzlib` と `tsuzuri publish`**（`--git` と `--tzlib-url` のどちらも）。ほかのターゲットのディレクトリのソースも `.tzlib` とパッケージに入ります。それらは型検査されませんが、構文エラーがあると、そのファイルの位置の `E0002` で止まります。`[sources]` が除くディレクトリのファイルを含む `.tzlib`、`[sources]` の書き方と大文字・小文字だけが違うディレクトリを含む `.tzlib`（項目のどの部分でも同じです）、項目の部分がファイルである `.tzlib` は、読み込みで `E2007`（`tzlib_invalid`）です。`--emit tzlib` が書き出すときは、同じ誤りを `the package cannot be a .tzlib: …` で報告して書き出しません。ソースがすべてほかのターゲットのディレクトリにあるパッケージ（`windows = ["Win"]` のソースしかないパッケージなど）も、どのマシンでも `.tzlib` にでき、公開でき、その `.tzlib` を `check`・`audit`・`doc`・`api-diff`・`publish` に渡せます。このマシンのターゲットのモジュールはないので、`doc` はモジュールのない目次だけを書き、`test --doc` の例は 0 件です（標準ライブラリの例を扱うこともありません）。
- **`tsuzuri fmt <directory>`**。`Tsuzuri.toml` に `[sources]` があるディレクトリを渡すと、直下のファイルだけでなく、そのパッケージのすべてのターゲットのソースが整形されます（`--check` も同じです）。`[dependencies]` から path でたどれる直接・間接の依存パッケージのディレクトリ（`.tzlib` を除く）は、そのパッケージの中にあっても整形されません（path の `.` と `..` は宣言したパッケージのディレクトリからの相対パスとして解決し、循環は止めます）。依存でない下位のディレクトリは、`Tsuzuri.toml` を持っていてもこのパッケージの一部として整形されます。`[sources]` のないディレクトリは、これまでどおり直下のファイルだけです。
- **`tsuzuri audit` の `extern` の報告**（[`@trusted` と `tsuzuri audit` による監査](#trusted-と-tsuzuri-audit-による監査)）。
- **出力の保護**。出力が置き換えたり消したりしてはいけないファイルには、ほかのターゲットのソースも入ります。ほかのターゲットのソース（そのハードリンクを含む）を `build -o` で置き換える場合と、`doc -o` の出力先のディレクトリがほかのターゲットのソースを含む場合は `E2003` です。

### `check` と `audit` の `--target`

`tsuzuri check <入力> --target <native|wasm32|wasm64|TRIPLE>` は、指定したターゲットのソースを型検査します。macOS の上で `tsuzuri check app --target x86_64-pc-windows-msvc` を実行すると、Windows のディレクトリのコードを検査できます。リンカも SDK も要りません。

```sh
tsuzuri check app --target x86_64-pc-windows-msvc
tsuzuri check app --target aarch64-unknown-linux-gnu
tsuzuri audit app --target wasm32
```

- `check` が行うのは型検査までです。コード生成の段階で出る診断（そのターゲットにない API の `E2002` など）は、そのターゲットの `build` が出します。
- パッケージのどれかが `[sources]` にターゲットのキーを持つプロジェクトと、ソースのどれかの本文に語の `cfg`（直前と直後が英字・数字・`_` でない `cfg`。`load_cfg` のような識別子の一部は当たりません）があるプロジェクトでは、解析のキャッシュがターゲットごとに分かれ、`--target` を変えた実行が互いの結果を使うことはありません（構文解析のキャッシュは共有します）。
- そのようなプロジェクトでは、ホストと違うターゲットの `check`・`build`・`run`・`test` は既定で知識グラフ（`target/tz/kg`）を書きません（`--kg` か `TSUZURI_KG=1` を付けたときは書きます）。知識グラフは、ホストのターゲットのソースを表したまま残ります。また、`manifest.json` には `"target"`（ホストを含む `TargetProfile::cache_key`）が記録され、`--no-refresh` でターゲットの違うグラフを読むと `E2009`（`kg_stale`、`written for target …, not …`）になり、`test --affected`・`kg impact --from`・`--to` はターゲットの違うグラフどうしの比較を `E2000` で拒否します。
- `tsuzuri audit [PATH] --target <target>` は、指定したターゲットのソースを `check` と同じに検査し、ほかのターゲットのソースの `extern` も報告します（次の節）。

## パッケージ権限（`capabilities`）とサプライチェーン監査

サードパーティ依存パッケージが意図しないファイル操作・外部通信・任意ネイティブコード実行を行うリスクを防ぐため、Tsuzuri はパッケージ単位の**静的権限検査**と **FFI 監査機構**を提供しています。

### 9種類の権限（`capabilities`）

ルートマニフェストに `[capabilities]` セクションまたはいずれかの依存項目に `capabilities = [...]` を記述すると、権限検査が有効化されます（どちらも書かれていない場合は全権限が許可されます）。`capabilities` は path・git・registry・`.tzlib` の URL のすべての依存の項目に書けます。

| 権限名 | 対象となる操作・標準ライブラリ API |
| --- | --- |
| `env` | `Env.args`・`Env.var`・`Env.cwd`、および引数付き `def main :: Array<string> -> i32` |
| `ffi` | すべての `extern` 関数呼び出し（`@trusted` の有無を問わない）、および外部の BLAS・LAPACK を呼ぶ [`Blas` / `Lapack`](../stdlib/numeric/blas-lapack.md) の関数 |
| `fs` | `File` および `Dir` モジュールのファイルシステム操作 |
| `gpu` | `Gpu.request`・`Gpu.init`・`Gpu.map` などのデバイス操作 |
| `net` | `Net` モジュールのソケット接続・バインド・送受信・名前解決（純粋な `Net.parse_address` 等は不要） |
| `process` | `Process.run` による外部プロセス起動 |
| `random` | OS 乱数を使う `Random.bytes`・`Random.next_u64`・`Random.pcg64_from_os`、`HashMap.randomized`、`Array.random_*` 等（明示シードの `Random.pcg` / `Random.pcg64`・確率分布関数・`RandomTensor` は不要） |
| `stdio` | `IO` の標準入出力、`Debug.print` / `Debug.trace`、および値を表示する `Main.tz` トップレベル式 |
| `time` | `Time` モジュールの時刻取得・スリープ、`MainThread.after` のタイマー予約、`Bench` の計測 |

- **権限の積集合ルール**: ルートパッケージは `[capabilities] allow = [...]` に列挙した権限のみを使用できます。依存パッケージは、そこへ至る**すべての親パッケージの「親の有効権限 ∩ 依存指定の `capabilities`」の積集合**のみを使用できます（依存指定で `capabilities` を省略した場合は空配列 `[]`＝権限なしとして扱われます）。`.tzlib` の依存にも、ディレクトリの依存と同じ規則が適用されます。
- **コンパイル時検査（`E1036`）**: 各パッケージ内の関数本体（未呼び出しの関数も含む。`test` / `bench` ブロックは除く）が許可されていない権限を要する API を参照すると、コード生成前に `E1036` で拒否されます。なお、これはコンパイル時の静的検査であり、実行時の OS サンドボックスではありません（特に `ffi` を許可したパッケージは任意の C 関数を呼び出せます）。

### `@trusted` と `tsuzuri audit` による監査

外部 C 関数（`extern`）を宣言する際は、ABI・所有権・メモリ安全性のコントラクトを人間が監査済みであることを示す [`@trusted` 属性](../expressions/contracts-and-attributes.md)（および `pure`・`no_alloc`・`no_trap`・`terminates` の性質指定）を付与できます。

```sh
# 未監査の extern 使用を警告 W1010 として検出
tsuzuri check --warn untrusted-extern .

# パッケージグラフ全体の権限使用状況と @trusted 監査状況を一覧出力
tsuzuri audit .

# Windows をターゲットにしたときのソースで監査する
tsuzuri audit . --target x86_64-pc-windows-msvc
```

`tsuzuri audit` を CI に組み込むことで、依存パッケージが要求している権限の妥当性と、未監査の `extern` バインディングの有無を機械的に検査できます。入力には `.tzlib` も渡せます。

`audit` は、ターゲット（`--target`、省略時はコンパイラを動かしているマシン）のソースを `check` と同じに検査したうえで、`[sources]` がほかのターゲットに割り当てたディレクトリのソースと、`@cfg` がターゲットから除いた宣言からも、`extern` の宣言（関数、`extern view`、データシンボル、`extern class`・`extern category`・`extern protocol`・`extern interface`）を構文から読み取って報告に加えます。

- ほかのターゲットの宣言は、どのコードから使われるかを調べられないので、使われるものとして扱われます。宣言の 1 つ 1 つが権限 `ffi` の使用の地点になり（許可がなければ `E1036`）、`@trusted` のない宣言は、使用がなくても `W1010` です。メッセージは、`[sources]` のほかのターゲットのディレクトリの宣言では `extern function 'f' is in a source for another target and not marked '@trusted'; review its contract and add '@trusted' above its declaration`、`@cfg` が除いた宣言では `extern function 'f' is left out by '@cfg' on this target and not marked '@trusted'; review its contract and add '@trusted' above its declaration` です（`extern class` などでは、`function` の部分がその宣言の種類になります）。
- 報告の `extern` の行には、テキストでは末尾に `other target` が、JSON（`tz-audit/1`）では `"inactive":true` が付き、`used` は 0 です。
- それらの `extern category` が拡張するクラスのクラスオブジェクトは、型検査と同じに名前を解決したクラスの実行時の名前で示されます。ほかのモジュールのクラスを修飾して書いた `extern category Drawing : Foundation.Text` は、`Foundation` の `extern "NSMutableText" class Text` を指すので `OBJC_CLASS_$_NSMutableText` です。
- ほかのターゲットのソースに構文エラーがあると、`audit` はその診断を出して終了コード 1 で終わります。`excludes` のディレクトリは読まれません。

たとえば macOS の上で、`macos = ["MacOS"]`・`windows = ["Windows"]` のパッケージを監査すると、Windows のディレクトリの `extern` は次のように報告されます。

```text
  externs: 2 (0 trusted)
    ns_beep -> "NSBeep"  MacOS/Sound.tz:4:21  untrusted  link framework AppKit
    message_beep -> "MessageBeep"  Windows/Sound.tz:4:26  untrusted  link user32  other target
```

## `tsuzuri new` によるパッケージ雛形の生成

新規パッケージを作成する際は `tsuzuri new` を実行します。

```sh
tsuzuri new my-app
```

これにより、PascalCase の既定名前空間 `MyApp` が設定された `Tsuzuri.toml`、エントリーポイントとサンプルテストを含む `Main.tz`、`.gitignore`、およびエージェント向けガイド（`--no-agent-files` で省略可）が一括生成されます。既定名前空間をカスタマイズしたい場合は `--namespace Acme::App` を指定します。

## 関連項目

- [名前空間とモジュール](namespaces-and-modules.md)
- [インポート（using）と可視性](imports-and-visibility.md)
- [ドキュメントコメントと doctest](doc-comments.md)
- [コントラクトと属性](../expressions/contracts-and-attributes.md)
- [型クラス](../types/type-classes.md)
- [CLI コマンドリファレンス](../compiler/cli.md)
- [コンパイラオプションと環境変数](../compiler/options.md)
- [対応プラットフォームとクロスコンパイル](../compiler/platforms.md)
- [ネイティブ相互運用（C ABI）](../compiler/native-interop.md)
- [安定性と互換性](../compiler/stability.md)

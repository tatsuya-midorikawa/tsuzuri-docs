# CLI とサブコマンド

`tsuzuri` コマンドは、ソースファイル（`.tz`・`.tt`・`.tc`）の型検査、ネイティブ実行ファイルや WebAssembly の生成、テスト・ベンチマークの実行、パッケージ管理、知識グラフの照会、エディタ・AI エージェント連携までを一貫して担う統合ツールチェーンです。暗黙のディレクトリ探索や環境依存の挙動を排し、単一の入力指定から決定的な成果物と診断を得られるように設計されています。

本章では、配布アーカイブとソースからの導入方法、全 27 サブコマンドの仕様と使い方、入力解決規則、キャッシュ機構、および終了コードについて解説します。個々のコマンドラインフラグと環境変数の詳細は [コンパイラオプションと環境変数](./options.md) を参照してください。

## 要点

- 入力は常に単一のファイルまたはディレクトリ 1 つです。ディレクトリを渡すと直下の `Main.tz` がエントリーポイントになり、ファイルを渡すとその親ディレクトリがプロジェクトルートになります。
- 公式配布アーカイブを利用する際、macOS と Linux では `bin/` 全体ではなく `bin/tsuzuri` へのシンボリックリンクのみを `PATH` に配置します。ツールチェーンの解決状況は `tsuzuri toolchain info` で確認できます。
- 日常の開発サイクルは `tsuzuri check`（高速な静的検査）、`tsuzuri run`（ビルドと実行）、`tsuzuri test`（単体・プロパティ・ドキュメントテスト）、`tsuzuri [build]`（成果物の出力）を中心に回ります。
- パッケージ依存のネットワーク取得は `tsuzuri fetch` のみが行います。その他のサブコマンドは `Tsuzuri.lock` とローカルのパッケージストアだけを参照し、オフラインで決定的に動作します（例外は Apple のツールがネットワークを使う 2 つで、`tsuzuri notarize` の `notarytool`・`stapler` と、`[macos] timestamp = true` の `--emit app` の `codesign --timestamp` です。`timestamp = false` と省略では `codesign --timestamp=none` を渡すので、タイムスタンプサーバーには問い合わせません）。
- `tsuzuri fix` は診断が持つ自動修正案を再型検査による検証付きで適用します。
- 終了コードは成功が `0`、コンパイルエラー・実行時トラップ・検査不合格が `1`、コマンドライン引数の指定誤りが `2` です。

## コマンド実行の全体像

`tsuzuri` は先頭の引数からサブコマンドを判定します。先頭が既知のサブコマンドでない場合（たとえば `tsuzuri Main.tz -o app`）は `tsuzuri build` の省略形として解釈されます。サブコマンドと同名のファイルやディレクトリ（`watch`・`serve`・`find`・`toolchain` など）をビルドしたい場合は、`tsuzuri build watch` または `tsuzuri ./watch` のように明示します。

```mermaid
flowchart TD
  cli["tsuzuri のコマンドライン引数"] --> kind{"先頭引数の判定"}
  kind -->|引数なし| usage["使い方を stderr に出力（終了コード 2）"]
  kind -->|--help / --version| info["ヘルプまたは版を stdout に出力（終了コード 0）"]
  kind -->|new / bindgen / toolchain / notarize| meta["ソース検査を伴わない単体処理"]
  kind -->|fetch / publish| pkg["依存パッケージの取得・公開エントリ生成"]
  kind -->|lsp / mcp / serve| daemon["標準入出力サーバーまたは常駐ビルドサーバー"]
  kind -->|repl / script| interactive["対話評価または単一ファイル即時実行"]
  kind -->|fmt| format["構文木に基づくソース整形"]
  kind -->|watch| loop["check / build / test をファイル変更ごとに反復"]
  loop --> project["入力パスの解決"]
  kind -->|check / build / run / test / bench / doc / fix / prove / audit / api-diff / kg / find / explain / guide| project
  project --> server{"check / build で serve が稼働中か"}
  server -->|条件一致で受理| delegated["常駐サーバーが実行し出力と終了コードを返却"]
  server -->|未稼働・拒否| analyze["構文解析・型検査・所有権検査"]
  analyze -->|エラーあり| diag["診断を stderr に出力（終了コード 1）"]
  analyze -->|エラーなし| action["コード生成・実行・テスト・レポート出力"]
```

### サブコマンド一覧

`tsuzuri --help` が提供する全 27 サブコマンドの役割は次のとおりです。

| コマンド | 主な用途 |
| --- | --- |
| `tsuzuri [build]` | ネイティブ実行ファイル、オブジェクト、共有ライブラリ、WebAssembly、GPU シェーダー、各言語バインディング、単一ファイルのパッケージ `.tzlib`、事前コンパイル済みサイドカー `.tzmod`、クローズド配布パッケージ `.tzapi` を生成（`build` は省略可） |
| `tsuzuri check` | コード生成を行わず構文・型・所有権・公開 ABI・モジュール規則を高速に検査（`--target` で別のターゲットのソースも検査。`.tzlib`・`.tzapi` 入力に対応） |
| `tsuzuri run` | `Main.tz` をビルドして即座に実行（トラップ位置報告が既定で有効） |
| `tsuzuri test` | `test` 宣言または `///` 内のドキュメント例（`--doc`）を別プロセスで検証 |
| `tsuzuri bench` | `bench` 宣言を別プロセス・`-O3` で反復回数を自動調整し実行時間や確保数を計測 |
| `tsuzuri fmt` | `.tz`・`.tt`・`.tc` ファイルを意味を変えずに整形（`--check` で差分検査） |
| `tsuzuri fix` | 診断の自動修正案を検証付きで適用 |
| `tsuzuri doc` | `///` ドキュメントコメントから公開 API の Markdown リファレンスを生成 |
| `tsuzuri new` | 空ディレクトリに新規プロジェクトと AI エージェント向け案内を生成 |
| `tsuzuri fetch` | `Tsuzuri.toml` の `git` 依存・`registry` 依存・`.tzlib` / `.tzapi` の URL 依存を取得し `Tsuzuri.lock` を更新 |
| `tsuzuri publish` | パッケージを検証し、レジストリインデックスに追加する JSON エントリ（git の commit または `.tzlib` の URL）を出力 |
| `tsuzuri api-diff` | 2 つのバージョンの公開 API（ディレクトリ・ファイル・`.tzlib`・`.tzapi`）を比較し破壊的変更・非破壊的変更を報告 |
| `tsuzuri audit` | パッケージ（ディレクトリ・`.tzlib`・`.tzapi`）ごとの権限（capabilities）使用状況と `extern` の `@trusted` 状態を監査（ほかのターゲットのソースの `extern` も報告） |
| `tsuzuri notarize` | Developer ID で署名した `--emit app` のバンドルを Apple の公証サービスへ送り、ticket をステープル（macOS） |
| `tsuzuri prove` | `@requires`・`@ensures` コントラクトを SMT ソルバー（`z3` / `cvc5`）で形式検証 |
| `tsuzuri repl` | 宣言・束縛・式を 1 入力ずつ検査・実行する対話型評価環境 |
| `tsuzuri script` | 任意の単一ファイルを引数付きで実行（`#!` shebang 対応） |
| `tsuzuri watch` | 読み込んだソースやマニフェストの変更を監視し `check`・`build`・`test` を再実行 |
| `tsuzuri serve` | 単一プロジェクト向けの常駐ビルドサーバーを起動・状態確認・停止（macOS / Linux / Windows） |
| `tsuzuri kg` | プロジェクトの知識グラフ（`target/tz/kg`）の構築・検証・削除・出力・照会・影響分析・図表生成 |
| `tsuzuri find` | 型シグネチャから標準ライブラリやプロジェクトの関数・定数・コンストラクタを検索 |
| `tsuzuri explain` | 診断の `kind` またはエラーコード（`E1012` など）の原因と修正例を表示 |
| `tsuzuri guide` | AI エージェント向けの言語ガイド・標準ライブラリ索引・`AGENTS.md` / `llms.txt` を出力 |
| `tsuzuri bindgen` | C ヘッダーファイルを解析し ABI 互換の `extern` モジュールを自動生成（`--winmd` は Win32 のメタデータ、`--objc` は macOS SDK の Objective-C のヘッダーから） |
| `tsuzuri lsp` | エディタ連携用の Language Server Protocol サーバーを標準入出力で起動 |
| `tsuzuri mcp` | AI エージェント連携用の読み取り専用 Model Context Protocol サーバーを起動 |
| `tsuzuri toolchain` | `tsuzuri toolchain info` でコンパイラが解決した外部ツールのパスと版を表示 |

## 導入と環境構築

### 配布アーカイブの利用

ローカル環境に LLVM / Clang を個別に導入せずに利用する場合は、プラットフォーム別の公式配布アーカイブを展開します。対象ホストは `darwin-arm64`（macOS Apple Silicon）、`linux-x64`、`linux-arm64`、`win32-x64`、`win32-arm64` の 5 環境です（詳細は [対応プラットフォームとクロスコンパイル](./platforms.md) を参照）。macOS と Linux は `.tar.gz`、Windows は `.zip` 形式で提供されます。

アーカイブを展開すると `tsuzuri-0.1.0-<host>/` ディレクトリが作られます。コンパイラは自身の実行ファイルから 2 階層上に `manifest.json` を検出すると配布物ルートと認識し、環境変数で上書きされていない外部ツールを同梱の `bin/` から優先的に解決します。

```text
tsuzuri-0.1.0-darwin-arm64/
  manifest.json
  bin/       tsuzuri  tsuzuri-clang  clang  wasm-ld  llvm-link  dsymutil
  lib/
  share/     lldb/tsuzuri_lldb.py  natvis/tsuzuri.natvis  runtime/
  zig/
  licenses/
```

macOS と Linux では、`bin/` ディレクトリ全体を `PATH` に追加すると同梱の `clang` や `wasm-ld` がシステム側の同名ツールを隠してしまうため、`tsuzuri` バイナリへのシンボリックリンクのみを `PATH` 内のディレクトリに作成します。

```sh
v=0.1.0
host=darwin-arm64
shasum -a 256 -c "tsuzuri-$v-$host.tar.gz.sha256"
mkdir -p "$HOME/.local/share/tsuzuri" "$HOME/.local/bin"
tar -xzf "tsuzuri-$v-$host.tar.gz" -C "$HOME/.local/share/tsuzuri"
ln -sf "$HOME/.local/share/tsuzuri/tsuzuri-$v-$host/bin/tsuzuri" "$HOME/.local/bin/tsuzuri"
tsuzuri toolchain info
```

Linux では `sha256sum -c` を使い、`host` を `linux-x64` または `linux-arm64` に読み替えます。macOS のブラウザ経由でダウンロードしたアーカイブに隔離属性が付与されている場合は、チェックサム検証後に展開先へ `xattr -dr com.apple.quarantine` を実行します。

Windows では `Get-FileHash -Algorithm SHA256` で `.sha256` と照合したのち、`%LOCALAPPDATA%\Tsuzuri\` へ展開してその `bin` フォルダーをユーザー環境変数 `PATH` に追加します。

### `tsuzuri toolchain` による構成確認

`tsuzuri toolchain info` は、コンパイラのバージョン、配布物ルート（ソースビルドでは `distribution: none`）、および各ツールが環境変数（`env`）・同梱バイナリ（`bundled`）・`PATH`（`path`）のどれで解決されたかを標準出力に表示し、終了コード `0` で終了します。

```text
tsuzuri 2026.12.30+stable.2
distribution: none
TSUZURI_CLANG: path /opt/homebrew/opt/llvm/bin/clang (Homebrew clang version 21.1.8)
TSUZURI_WASM_LD: path /opt/homebrew/opt/lld/bin/wasm-ld (LLD 21.1.8)
TSUZURI_LLVM_LINK: path /opt/homebrew/opt/llvm/bin/llvm-link (LLVM version 21.1.8)
TSUZURI_DSYMUTIL: path /usr/bin/dsymutil (Apple LLVM version 21.0.0)
TSUZURI_WASM_OPT: path wasm-opt (not found)
node: path /opt/homebrew/bin/node (v24.0.0)
```

### ソースからのビルド

Tsuzuri 本体リポジトリからコンパイラをビルドする場合は、対応する 5 環境のホスト上で以下のツールを用意します。

| 要件 | バージョン目安 | 用途 |
| --- | --- | --- |
| Rust | 1.85 以降 | コンパイラ本体のビルド（`Cargo.toml` の `rust-version`） |
| LLVM / Clang | 17 以降 | ネイティブコード生成・リンクおよび WebAssembly オブジェクト生成 |
| LLD (`wasm-ld`) | Clang と同世代 | WebAssembly モジュールのリンク |
| Node.js | 20 以降（`wasm64` テストは 24 以降） | WebAssembly テストの実行・ドキュメント検証 |

- **macOS（Apple Silicon Arm64）**: Rosetta 上の x64 環境ではなくネイティブの arm64 ツールチェーンを使用します。Apple 標準の `clang` には WebAssembly バックエンドが含まれないことがあるため、Homebrew の `llvm` と `lld` を `PATH` の先頭に配置して `cargo build --release` を実行します。
- **Linux（x64 / Arm64）**: ディストリビューションまたは `apt.llvm.org` の `clang` と `lld` を導入し、`cargo build --release` を実行します。
- **Windows（x64 / Arm64）**: LLVM の `clang.exe`、Windows SDK、Visual Studio Build Tools（MSVC C++ ツールセット）を導入し、Developer PowerShell 上で `cargo build --release` を実行します。Git Bash では Git 付属の `link` が MSVC の `link.exe` と競合する場合があるため PowerShell を使用し、リポジトリ取得時は `git clone -c core.autocrlf=false` で改行コードを LF に保ちます。

### VS Code 拡張機能

公式 VS Code 拡張機能（VS Code 1.103 以降、対応 5 環境）にはコンパイラ・LLVM・リンカ（Windows Arm64 以外は CodeLLDB デバッガーも）が同梱されており、追加のセットアップなしに構文ハイライト、`tsuzuri lsp` によるリアルタイム診断・補完・リファクタリング、テスト実行、ソースレベルデバッグを利用できます。信頼済みワークスペースでは同梱の `tsuzuri mcp` サーバーが自動登録されるほか、常駐 MCP セッションを共有する 9 種の読み取り専用 Language Model Tools（`tsuzuri_check`・`tsuzuri_guide`・`tsuzuri_explain`・`tsuzuri_symbol`・`tsuzuri_brief`・`tsuzuri_search`・`tsuzuri_callers`・`tsuzuri_find`・`tsuzuri_fix_plan`）が提供されます。コマンドパレットの **Tsuzuri: New Project** は内部で `tsuzuri new` を呼び出し、**Tsuzuri: Configure AI Agents** は `.vscode/mcp.json` の構成と `AGENTS.md`・`llms.txt` の最新化を行います。ワークスペースの信頼（Workspace Trust）が有効化されていないフォルダーでは、安全のためコンパイラやプログラムは起動されません。拡張の公開時には同梱コンパイラも同じ日付と連番へ更新します。Marketplace の拡張版 `2026.1214.2` に同梱されるコンパイラは、`tsuzuri --version` で `2026.12.14+stable.2` を報告します。

## プロジェクト作成とパッケージ管理

### `tsuzuri new`

空のディレクトリに新規プロジェクトの雛形を生成します。

```sh
tsuzuri new demo --namespace Acme::Demo
```

既定では `Tsuzuri.toml`、`Main.tz`、`.gitignore` に加え、AI エージェントが言語仕様とプロジェクト構造を即座に把握するための `AGENTS.md` と `llms.txt`（英語）を生成します。`--no-agent-files` を指定すると後半の 2 ファイルを省略します。

`--namespace` を省略した場合はディレクトリ名から PascalCase の名前空間を自動設定します。

```toml
[package]
name = "demo"
version = "0.1.0"
namespace = "Acme::Demo"
```

生成される `Main.tz` は標準出力へ挨拶を出力して終了コード `0` を返すエントリーポイントと、サンプルの単体テストを含みます。

```tsuzuri run=Hello%2C%20Tsuzuri%21
namespace Acme::Demo

def main :: unit -> i32 = \() ->
    IO.puts "Hello, Tsuzuri!"
    0

test "adds numbers" = assert (1 + 2 == 3)
```

`.gitignore` はビルド中間物を置く `.tsuzuri/` と知識グラフ等を出力する `target/` を除外します。対象ディレクトリが空でない場合や名前空間の形式が不正な場合は終了コード `1`、コマンドライン引数の形式誤りは終了コード `2` となります。

### `tsuzuri fetch`

`Tsuzuri.toml` の `[dependencies]` に記述されたコミット固定の `git` 依存（`{ git = "https://...", rev = "<40桁（SHA-1）または64桁（SHA-256）のコミットハッシュ>" }`）および `[registry]` インデックスを用いた `registry` 依存（`{ version = "1.2.3" }`）を `git`（2.32 以降）で取得し、最小バージョン選択（MVS）の結果と各パッケージ内容の SHA-256 チェックサムを `Tsuzuri.lock` に記録します。`.tzlib` の URL 依存（`{ tzlib = "https://.../name.tzlib", sha256 = "<64 桁の内容のハッシュ>" }`）、`.tzapi` の URL 依存（`{ tzapi = "https://.../name.tzapi", sha256 = "<64 桁のハッシュ>", tzmod = "https://.../name.tzmod", tzmod_sha256 = "<64 桁のハッシュ>" }`）、および `.tzlib` として公開された registry の版は 1 つのファイルとして取得します。`file:///` の URL はそのファイルを読み、`https://` の URL は curl（環境変数 `TSUZURI_CURL`。未設定なら Windows では System32 の `curl.exe`、ほかのホストでは `PATH` の `curl`）でダウンロードします。

```sh
tsuzuri fetch demo
tsuzuri fetch vendor/geometry-core-1.2.0.tzlib
```

取得されたソースはビルドキャッシュ配下の `packages/git/<sha256>/` に、`.tzlib` は検証して内容のハッシュが一致したときだけ `packages/tzlib/<sha256>/` に、`.tzapi`（および対応する `.tzmod`）は `packages/tzapi/<sha256>/` に格納されます。`.tzlib`・`.tzapi` の項目があるか、1 つのパッケージ名に複数の版があるときは、`Tsuzuri.lock` を `format: 3` で書きます。単体の `.tzlib` を渡すと、同じディレクトリに `Tsuzuri.lock` を書きます（同じディレクトリに `Tsuzuri.toml` があるとき、またはほかの `.tzlib` が lockfile を要するときは `E2000`）。curl ダウンロードは接続 30 秒・低速停滞（1 B/s 未満）60 秒で中断し、`git` にも `http.lowSpeedLimit=1`・`http.lowSpeedTime=60` を渡します。ストリーミング書き込みで上限 + 1 バイト（`.tzlib`・`.tzapi` は 64 MiB + 1 バイト、`.tzmod` は 128 MiB + 1 バイト）を超えた時点で即座に中断して `E1017` を返します。ネットワーク、`git`、curl にアクセスするのは `fetch` と `publish` のみであり（`.tzlib`・`.tzapi`・`.tzmod` をダウンロードするのは `fetch` だけ）、`check`・`build`・`run`・`test` などの他コマンドはすべて `Tsuzuri.lock` とローカルストアの検証だけで完結します。依存関係の記述方法とロックファイルの詳細は [パッケージ管理](../modules/packages.md#tsuzuri-fetch-と-tsuzurilock-によるオフライン再現性) を参照してください。

### `tsuzuri publish`

パッケージをレジストリへ公開するための事前検証を実行し、`index/<name>.json` に追記すべき JSON エントリを標準出力へ書き出します（インデックスリポジトリ自体の書き換えや `git push` は行いません）。公開の形は、git の commit（40 桁 SHA-1 または 64 桁 SHA-256 の小文字 16 進ハッシュ）を指す項目と、`.tzlib` の URL を指す項目の 2 つです。

```sh
tsuzuri publish geometry-core --git https://example.org/geometry-core.git --rev 0123456789abcdef0123456789abcdef01234567
tsuzuri publish geometry-core --tzlib-url https://example.org/releases/geometry-core-1.2.0.tzlib --tzlib dist/geometry-core-1.2.0.tzlib
```

`check` と同等の型検査、公開可能なマニフェスト条件（`MAJOR.MINOR.PATCH` 形式の版番号、レジストリ版指定のみの依存、`[native]` セクションなし）の確認、および指定コミットの内容とローカルディレクトリの一致検証を実行します。`--tzlib-url URL` の形は、入力にパッケージのディレクトリかその `.tzlib` を取り、`git`・`rev` の代わりに `tzlib`（URL）と `.tzlib` の内容のハッシュを持つ項目を出力します。`--tzlib FILE` を付けると、そのファイルの内容のハッシュが入力のディレクトリと一致することを確かめます（不一致は `E2007`）。`publish` は URL のファイルを取得しません。`--git`・`--rev` と `--tzlib-url` の併用は `E2000` です（[`.tzlib` として公開する](../modules/packages.md#tzlib-として公開する--tzlib-url)）。前バージョンとの API 互換性は自動検査しないため、公開前に `tsuzuri api-diff` で確認してください。

## 検査・ビルド・実行

### `tsuzuri check`

LLVM IR の生成やリンクを行わず、構文解析、名前解決、型検査、所有権・借用検査、公開 ABI 検証、権限（capabilities）検査のみを実行します。エントリーポイント（`Main.tz` 内の `main` 等）の有無は問わないため、ライブラリ単体の検証にもそのまま使用できます。エラーがなければ標準出力には何も出さず終了コード `0` を返します（`--deny-warnings` 指定時は警告が 1 件でもあれば終了コード `1`）。

```sh
tsuzuri check demo
tsuzuri check demo --json --deny-warnings
tsuzuri check demo --target x86_64-pc-windows-msvc
```

- **`--target native|wasm32|wasm64|TRIPLE`**: 指定したターゲットのソースを型検査します。`Tsuzuri.toml` の `[sources]` と宣言の `@cfg` が、そのターゲットのディレクトリと宣言を選びます（省略時はコンパイラを動かしているマシン）。macOS の上から Windows や Linux のコードを、リンカも SDK もなしに検査できます。`check` が行うのは型検査までで、そのターゲットにない API の `E2002` のようなコード生成の段階の診断は、そのターゲットの `build` が出します。ターゲットごとに解析のキャッシュが分かれるプロジェクト（`[sources]` にターゲットのキーを持つか、ソースに語の `cfg` がある）では、ホストと違うターゲットの `check`・`build`・`run`・`test` は既定で知識グラフを書きません（`--kg` か `TSUZURI_KG=1` のときは書きます。[`check` と `audit` の `--target`](../modules/packages.md#check-と-audit-の---target)）。
- **`.tzlib`・`.tzapi` の入力**: `tsuzuri check pkg.tzlib` および `tsuzuri check pkg.tzapi` は、単一ファイルのパッケージまたはクローズド配布インターフェースコンテナをルートのパッケージとして検査します。アーカイブを展開せず、知識グラフも書きません（[入力としての `.tzlib`](../modules/packages.md#入力としての-tzlib)・[クローズド配布パッケージ（`.tzapi`）](../modules/packages.md#クローズド配布パッケージtzapi)）。なお、`Tsuzuri.toml` があり `Main.tz` がないライブラリのディレクトリも `check`・`audit`・`fix`・`watch check` がそのまま検査できます。

並列化の提案や、最適化が適用されなかった箇所を調べるには、次節の `--report` を指定します。

### 並列化と最適化のレポート（`--report`）

`tsuzuri check PATH --report KIND` は、検査の通過後に、コンパイラの解析結果を 1 種類選んで標準出力へ出力します。レポートはソースを書き換えません。`--report` を付けない `check` とビルドでは、処理と生成される IR は変わりません。

| `KIND` | 報告する内容 | 要約行 | `--json` のスキーマ |
| --- | --- | --- | --- |
| `parallel` | `Parallel` に置き換えられる `Array` の呼び出しと、既存の `Parallel.*` 呼び出しのコールバックの純粋性 | `parallel report: N suggestions, M sites` | `tz-report-parallel/1` |
| `specialization` | 特殊化されず、クロージャ呼び出しのまま残るコールバック | `specialization report: W workers, R refused calls (limits: 256 per function, 16384 per program)` | `tz-report-specialization/1` |
| `fusion` | ストリーム融合されず、中間のコレクションが残ったプロデューサ（`Array.map` や `new [T](n, f)` のように要素を順に作る式） | `fusion report: N unfused producers` | `tz-report-fusion/1` |
| `budgets` | 最適化パスが固定の上限に達して処理を打ち切った箇所 | `budget report: N limits reached` | `tz-report-budgets/1` |

- **出力と終了コード**: 警告は従来どおり標準エラーへ出力され、その後にレポートが標準出力へ出力されて、終了コード `0` で終了します。検査の失敗や `--deny-warnings` で終了コードが `1` になるときは、レポートは出力されません。テキスト形式は要約行と 1 件 1 行、`--json` 併用時は要約行から始まる JSON Lines で、どちらも行の順序は決定的です。
- **指定できる回数**: `--report` は 1 回だけ指定できます。複数のレポートが必要なときは、レポートごとに `check` を実行します（すべてのレポートをまとめて出力する値はありません）。`check` 以外のサブコマンドでの指定、値の省略、未知の値、2 回目の指定、同じ標準出力へ証明の結果を出力する `--contracts prove` との併用は `E2000`（終了コード `2`）です。
- **コード生成を伴うレポート**: `specialization`・`fusion`・`budgets` は、既定のネイティブ構成（エントリーポイントがあれば実行ファイル、なければライブラリ）でコード生成を 1 回実行して結果を集めます（生成された IR は破棄されます）。そのため、環境変数 [`TSUZURI_SIMPLIFY`](./options.md#型付き-ast-簡約フラグtsuzuri_simplify) に `on`・`off`・`light` 以外の値を設定すると、これらのレポートも `E2000` になります。このコード生成は、`--target` を指定しても既定のネイティブ構成で実行されます。`--target` は検査の対象になる宣言（`[sources]`・`@cfg`）を切り替えるだけで、コード生成の構成には影響しません。

次のプログラムを例に、各レポートの出力を示します。

```tsuzuri run=48
@inline(never)
def opaque :: ref [i64] -> i64 = \xs ->
    xs.length

def read_twice :: ref [i64] -> i64 = \xs ->
    let ys = Array.map (\x -> x * 2) xs
    opaque (ref ys) + opaque (ref ys)

def keep :: own (i64 -> i64) -> [i64 -> i64] = \f ->
    [f]

let kept = keep (\x -> x + 1)
read_twice [1, 2, 3] + kept[0] 41
```

```text
$ tsuzuri check Main.tz --report parallel
parallel report: 1 suggestions, 0 sites
./Main.tz:6:14: suggestion: Array.map can be Parallel.map: the callback is pure
  fix (maybe): replace 'Array.map' with 'Parallel.map'

$ tsuzuri check Main.tz --report specialization
specialization report: 1 workers, 0 refused calls (limits: 256 per function, 16384 per program)
./Main.tz:9:49: excluded: callback parameter of Main.keep keeps closure calls (escape: the callee uses the callback as a value)

$ tsuzuri check Main.tz --report fusion
fusion report: 1 unfused producers
./Main.tz:6:14: unfused: producer in Main.read_twice keeps its collection (E1: the result is read more than once)

$ tsuzuri check Main.tz --report budgets
budget report: 0 limits reached
```

#### `--report parallel`（並列化の提案と純粋性判定）

データ並列化の静的解析レポートには、次の 2 種類の項目が含まれます。

- **`suggestion`（並列化の提案）**: `Array.map`・`Array.mapr`・`Array.fold_monoid`・整数配列の `Array.sum` の直接呼び出しのうち、コールバックが純粋で、要素・結果がスレッド間移動可能（`Send`）であり、かつ静的に要素数 4,096 未満と判明していない箇所に対し、結果を変えずに置き換えられる `Parallel.map`・`Parallel.map_ref`・`Parallel.fold`・`Parallel.sum` を提示します（自動書き換えは行いません）。なお、`Array.fold_monoid` の `combine` が途中計算でトラップしうる場合（有理数の `Monoids.Sum` / `Product` やオーバーフロー検査付きインスタンス等）は、結合順の相違により片方のみトラップしうるため理由に `unless combine traps` を付記して報告します。
- **`site`（既存呼び出しの純粋性判定）**: 既存の `Parallel.*` 呼び出しごとに、コールバックや `Monoid` 演算が純粋と証明できるか（`parallel_safe: true` / `false` とその理由）を報告します。

#### `--report specialization`（クロージャ呼び出しのまま残るコールバック）

高階関数へ渡したコールバックは、渡した関数ごとに特殊化された直接呼び出しへ置き換えられます。このレポートは、置き換えられずにクロージャ呼び出しのまま残る箇所を、次の 2 種類の行で報告します。

- **`refused`**: 特殊化の予算（関数本体ごと 256 件、プログラム全体 16,384 件）を超えたため、クロージャ呼び出しへ戻った呼び出しです。呼び出し元・呼び出し先・上限の種別の組ごとに 1 行へ集約され、行は `PATH:LINE:COLUMN: refused: C calls in CALLER to CALLEE keep closure calls (function|program limit)` です。
- **`excluded`**: 予算以外の理由で、クロージャ呼び出しのまま残るコールバックです。`refused` の行の後に、行 `PATH:LINE:COLUMN: excluded: callback of CALLEE in FUNCTION keeps closure calls (REASON: 説明)` で報告されます。要約行の件数には含まれません。

| `REASON` | 特殊化されない理由 |
| --- | --- |
| `mutated` | 同じ呼び出しの後続の引数が、クロージャを書き換えるか解放する可能性がある |
| `captures` | 捕捉した値を、特殊化した呼び出し先へ貸し出せない（コールバックが捕捉した値を消費する場合と、`own` のない引数へ渡した一時的なクロージャの捕捉した値が破棄時にコードを実行する場合） |
| `escape` | 呼び出し先がコールバックを値として使う（保存する、返す、コールバックを値として使う別の関数へ渡す）。その関数のどの呼び出しも特殊化されない。位置は呼び出し先の引数で、行は `PATH:LINE:COLUMN: excluded: callback parameter of CALLEE keeps closure calls (escape: 説明)` になる |

`mutated` と `captures` の対象は、呼び出し地点で呼び出される関数が特定できているコールバックです。コールバックを受け取る引数に `own` を付けていない高階関数も、`own` を付けた引数と同じ条件で特殊化されます。`excluded` の行は、利用者のソースに位置を持つものだけが、パスと位置の昇順で出力されます。

`--json` では、要約行（`schema`・`workers`・`refused`・`function_limit`・`program_limit`）に続いて、`refused` のエントリ（`kind`・`function`・`callee`・`count`・`limit`・`path`・`span`）と `excluded` のエントリ（`kind`・`function`・`callee`・`reason`・`path`・`span`）が出力されます。

#### `--report fusion`（中間のコレクションが残ったプロデューサ）

プロデューサがストリーム融合されず、中間のコレクションが残った箇所を、行 `PATH:LINE:COLUMN: unfused: producer in FUNCTION keeps its collection (CODE: 説明)` で報告します。融合の試行でコンシューマ（プロデューサの結果を読む式）が見つかり、プロデューサと同じファイルにあるときは、行末に `; consumer at LINE:COLUMN` が付きます。`CODE` は、最初に成立しなかった条件です。

| `CODE` | 成立しなかった条件 |
| --- | --- |
| `E1` | 結果が 2 回以上読まれる |
| `consumer` | 読み手がループ・内包表記・位置による読み取り（`t.length`・`t[k]`・スライスのコピー）のどれでもない |
| `E2` | 要素の型がデストラクタを持つ |
| `E3` | プロデューサまたはコンシューマのエフェクトの順序を保てない |
| `E4` | 解放の時点が観測可能なエフェクトをまたぐ |
| `E5` | 早期終了がある、または本体の複製・要素の再計算が許されない |
| `E6` | コンシューマがプロデューサの読む値を書き換えるか消費する可能性がある |

- **対象**: 利用者のソースに位置を持つプロデューサです。融合されたプロデューサと、標準ライブラリ内部のプロデューサは出力されません。展開できない関数（再帰関数や `@inline(never)` の関数）の呼び出しへ、引数として直接書いたプロデューサも対象外です。
- **行の単位と順序**: 同じプロデューサが複数の関数へ展開された場合は、関数ごとに 1 行になります。行はパス・位置・関数名の昇順です。
- **ビルド構成との関係**: レポートは既定のネイティブ構成の結果です。`--overflow-report` で 2 つ以上の段が折り返しを報告しうるパイプラインや、`--coverage` で実行回数を数える関数のように、計測用のビルド構成が融合を止める理由は出力されません。上限付きの WebAssembly ヒープでだけ判定される条件（容量を自動拡張するビルダーを残す必要がある場合）は、ネイティブ構成では判定されないため、`--target wasm32` を指定しても報告されません。
- **`--json`**: 要約行（`schema`・`unfused`）に続いて、各エントリ（`kind`・`check`・`reason`・`function`・`path`・`span` と、コンシューマがあるときの `consumer`）が出力されます。

#### `--report budgets`（上限に達した最適化パス）

最適化パスが固定の上限に達して処理を打ち切った箇所を、行 `PATH:LINE:COLUMN: limit: PASS NAME reached VALUE (observed V) in FUNCTION` で報告します。`(observed V)` は、パスが実測値を持つときだけ付きます。モジュール全体の上限は位置を持たず、行は `limit: PASS NAME reached VALUE in the module` になります。

| `PASS NAME` | 上限値 | 上限に達したときの動作 |
| --- | --- | --- |
| `last-use visits` | 100,000 | 関数の最後の使用の解析が打ち切られ、解析結果なしでコードが生成される（入れ子が構文の上限より深い本体も同じ行になる） |
| `ranges nodes` | 65,536 | 関数の範囲解析が打ち切られ、範囲の解析結果なしでコードが生成される |
| `ranges-entry module-nodes` | 8,000,000 | 呼び出し地点から引数の範囲を集める表の作成が、モジュール全体で打ち切られる |
| `ranges-entry sites` | 1,024 | 1 つの関数の呼び出し・構築地点がこの数を超えると、その関数の引数の範囲が集められない |
| `cell-reuse ir-lines` | 4,000 | 関数の IR がこの行数を超えた後は、解放するセルが再利用されない。報告されるのは、行数以外の条件を満たし、`match` で分解した値のセルを再利用の候補にできる関数だけである（`observed` は、再利用が適用されなかった時点の最大の行数） |
| `simplify added-nodes` | 関数本体のノード数の 4 倍（最小 1,024） | 型付き AST 簡約パスで、その関数へのインライン展開が止まる |
| `simplify lambdas` | 4,096 | 型付き AST 簡約パスで、モジュールへ新しいラムダ式が追加されない |
| `fusion passes` | 8 | 1 つの関数に対するストリーム融合の反復が、そのラウンドでは打ち切られる |
| `fusion rounds` | 12 | 簡約とストリーム融合の繰り返しが、モジュール全体で打ち切られる |

- **対象**: モジュール全体の上限と、利用者のソースに位置を持つ関数の上限です。ラムダ式の上限は、そのラムダ式を書いた関数の名前で報告されます。
- **行の単位と順序**: 同じ関数と上限の組は 1 行にまとめられ、`simplify added-nodes` のように関数の大きさで値が変わる上限は、最大の値が出力されます。行は、モジュール全体の上限、次にパスと位置の昇順です。
- **`--json`**: 要約行（`schema`・`reached`）に続いて、各エントリ（`kind`・`pass`・`limit`・`value`、実測値があるときの `observed`、関数の上限のときの `function`・`path`・`span`）が出力されます。

### `tsuzuri [build]`

ソースコードをコンパイルして成果物ファイルを出力します。`build` サブコマンド名は省略可能です。`-o`（`--output`）を省略すると、入力パスの拡張子をターゲットに応じた拡張子（ネイティブ実行ファイルは Windows で `.exe`・他は拡張子なし、WebAssembly は `.wasm`、オブジェクトは `.o` / `.obj`、C ヘッダーは `.h` 等）に置き換えたパスへ出力します。

```sh
tsuzuri build demo -o demo/hello
tsuzuri demo/Main.tz -o demo/hello
tsuzuri build demo --target wasm32 -o demo/hello.wasm
```

既定のターゲットは `native`、既定の出力種別（`--emit`）はネイティブで `exe`、WebAssembly（`wasm32` / `wasm64`）で `wasm` です。ネイティブ実行ファイル（`--emit exe`）では、`main` またはトップレベル式、`export def`、および `Drop` 実装から到達可能な関数のみがコード生成・リンクされます。そのため、未使用の公開関数だけが参照する未定義の `extern` シンボルや C ランタイムが実行ファイルのリンクを妨げることはありません。一方、`--emit object`・`llvm`・`header`・`shared`・`wasm` ではすべての公開関数が出力されます。

macOS では `--emit app` を指定することで、実行ファイル本体・`Info.plist`・バンドルリソース・埋め込みフレームワークを一括構築し、コード署名（既定は ad-hoc、`[macos]` の署名キーで Developer ID・Hardened Runtime・タイムスタンプ）まで完了したアプリケーションバンドル `Name.app` を直接出力できます（`tsuzuri build demo --emit app -o out/Demo.app`。ルート `Tsuzuri.toml` に `[macos] bundle_id` が必須。詳細は [macOS アプリケーションバンドル](./macos-app-bundle.md) を参照）。

`--emit tzlib` は、`Tsuzuri.toml` を持つパッケージ（`Main.tz` は不要）を検査したうえで、マニフェストと `.tz`・`.tt`・`.tc` のソース（および format 2 の決定論的な事前解析 AST・到達要約セクション）を 1 つのファイル `.tzlib` に書き出します（`tsuzuri build geometry-core --emit tzlib -o vendor/geometry-core-0.2.0.tzlib`）。`-o` を省くとパッケージのディレクトリの `<name>.tzlib` に書き、`-o` は `.tzlib` で終わる必要があります。改行は LF にそろえて格納するので、どのホストでも同じバイト列になります。`.tzlib` はどのターゲットのビルドも読むソースなので、`--target`・最適化レベル・`--cpu`・`--backend`・`-g` などのコード生成のオプションは `E2000` です。書き出したファイルは、ほかのパッケージの `[dependencies]` に `path = "vendor/geometry-core-0.2.0.tzlib"` と書いて使います（[単一ファイルのパッケージ（`.tzlib`）](../modules/packages.md#単一ファイルのパッケージtzlib)）。

`--emit tzmod` は、パッケージディレクトリまたは `.tzlib`（`Main.tz` は不要）の全単相関数を指定した `--target`・`-O*`・`--cpu`・`--backend`・`--lto` で事前コンパイルし、ターゲット別の CGU サイドカー `.tzmod` を出力します（[事前コンパイル済みモジュールサイドカー（`.tzmod`）](../modules/packages.md#事前コンパイル済みモジュールサイドカーtzmod)）。また、`--emit tzapi` は、`Tsuzuri.toml` を持つパッケージディレクトリ（`Main.tz` は不要）を検査し、非公開実装・テスト・`@opaque` 型の内部表現を除去したクローズド配布インターフェースコンテナ `.tzapi` を出力します（`--target` のみ併用可。[クローズド配布パッケージ（`.tzapi`）](../modules/packages.md#クローズド配布パッケージtzapi)）。

開発中の `-O0` ビルド時間を短縮したい場合は `--backend fast`（`--features fast-backend` 付きでビルドされたコンパイラで利用可能）、実行時の分岐プロファイルに基づいて最適化したい場合は `--profile-generate DIR` と `--profile-use PATH`、バイナリサイズを抑えたい場合は `-Os` / `-Oz` や `--strip`・`--wasm-opt` を使用します（詳細は [コンパイラオプションと環境変数](./options.md) を参照）。

### `tsuzuri run`

`Main.tz` をビルドして一時実行ファイルを即座に起動します。

- `Main.tz` に `def main :: unit -> i32` または `def main :: Array<string> -> i32` を定義した場合、戻り値がプロセスの終了コードとなり、結果値の自動表示は行われません。`main` が `0` 以外を返した場合、`tsuzuri run` は実行失敗 `E2005` を報告して終了コード `1` を返します（コマンドライン引数を渡して実行したい場合は `tsuzuri script` または `tsuzuri build` で生成したバイナリを使用します）。
- `def main` を定義せずトップレベル式を置いた場合、結果の型が数値・`bool`・文字列・文字であれば標準出力に表示され、`unit` であれば何も表示されません。

`run` では既定で最適化 `-O3` とトラップ位置情報 `--trap-info` が有効になります。ゼロ除算や境界外アクセス等でトラップすると、発生箇所のソース位置と呼び出し履歴（macOS / Linux ネイティブ）を `E2005` として標準エラーに表示します。また、クロスコンパイルターゲット `--target TRIPLE` を指定した場合、ホスト機で直接実行できないバイナリは環境変数 `TSUZURI_RUNNER`（`qemu-aarch64` など）が設定されているときに限りそのランナー経由で実行されます。

### 整数オーバーフローの実行時報告（`--overflow-report`）

Tsuzuri の通常の整数演算（`+`・`-`・`*`・`**`・単項 `-`）、固定小数点演算（`+`・`-`・`*`・`/`・単項 `-`）、および `Fixed.floor`・`Fixed.ceil`・`Fixed.round`・`Fixed.round_even`・`Fixed.mul_trunc`・`Fixed.div_trunc` は型のビット幅でモジュロ折り返し（ラップアラウンド）するのが言語仕様です。`build` や `run` に `--overflow-report` を付けた場合（および `tsuzuri test` の既定動作）では、コンパイラの範囲証明でオーバーフローしないと証明できなかったルートパッケージ内の対象演算に計装を挿入し、折り返しが発生した最初の時点で最大 100 箇所まで `warning: integer overflow wrapped at ./Main.tz:1:45 (i32u add)` を報告します。計算結果や終了コードは計装なしの場合と完全に同一です（`@checked` 内や `Int.wrapping_*` 等の明示関数は報告対象外です）。WebAssembly 出力では標準エラー出力の代わりに `tsuzuri_overflow_count`・`tsuzuri_overflow_hit` のエクスポートと `<output>.overflow.json` テーブルを生成します（[WebAssembly 出力](./webassembly.md) を参照）。

`-O1`〜`-O3` のビルドでは、`--overflow-report` を付けても型付き AST の簡約とループ融合が実行され、報告される地点は `-O0` のビルドと同じです（[型付き AST 簡約フラグ](./options.md#型付き-ast-簡約フラグtsuzuri_simplify)）。

## テスト・ベンチマーク・コントラクト証明

### `tsuzuri test`

プロジェクト内の `test "名前" = 式` 宣言を、テストケースごとに独立した子プロセスで並列実行します（最大並列度は論理 CPU 数と 32 の小さい方、1 テストの制限時間は 30 秒、既定の最適化レベルは `-O0`）。通常の `build` や `run` の成果物にテストコードが含まれることはありません。

```sh
tsuzuri test demo
tsuzuri test demo --filter "adds" -O3
tsuzuri test demo --coverage target/lcov.info
tsuzuri test demo --affected HEAD~1
```

- **絞り込みと一覧**: `--list` は実行せずに通し番号・モジュール・テスト名を列挙します。`--filter TEXT` は `モジュール.名前` に部分一致するテストのみを実行し、`--index N` は `--list` の番号を指定して実行します。
- **プロパティテストとシード**: `Gen.for_all` を使うプロパティテストは、既定で固定シード `11400714819323198485` を用いるため毎回同じ入力列を再現します。別の乱数列を試すには `--seed N` を指定します。
- **整数オーバーフロー検査**: `test` では既定で `--overflow-report` 相当の検査が有効になり、テスト中に暗黙の整数折り返しが発生するとそのテストを失敗として報告します。ハッシュ計算などで折り返しが意図通りである場合は `Int.wrapping_add` 等を使うか、`--allow-overflow` を指定して警告表示のみに留めます。
- **再帰の深さ**: `test` と `bench` が作る実行ファイルのメインスレッドには、`build`・`run` の 256 MiB のスタック予約が適用されず、OS の既定のスタックが使われます（[ネイティブのスタック予約サイズ](./options.md#ネイティブのスタック予約サイズ--stack-size--tzroutine-stack-size)）。また、整数オーバーフロー検査が有効な `test` では、`n + f (n - 1)` のように結果へ `+`・`*` を適用する自己呼び出しがループへ変換されず、深さに比例してスタックを使います（[結果に演算を 1 つ適用する自己呼び出しのループ化](../expressions/functions.md#結果に演算を-1-つ適用する自己呼び出しのループ化)）。
- **カバレッジと影響テスト抽出**: `--coverage PATH`（ネイティブ専用）は合格したテストが通過した行・関数カバレッジを LCOV 形式で書き出します。`--affected BASE` は知識グラフの差分解析を用いて、`BASE`（Git リビジョン・ディレクトリ・知識グラフ）からの変更が到達しうるテストのみを選別して実行します。
- **個別テストのデバッグビルド**: `tsuzuri test demo --index N -g -o PATH` を実行すると、テスト `N` 単体のデバッグ情報付きランナーバイナリを `PATH` に生成して停止します。生成されたバイナリに引数 `0` を渡して LLDB 等で起動できます（[デバッグ](./debugging.md) を参照）。
- **ドキュメントテスト（`--doc`）**: `tsuzuri test --doc demo`（または標準ライブラリ全体を検査する `tsuzuri test --doc std`）は、`///` ドキュメントコメント内の ```` ```tsuzuri ```` コードブロックを 1 件ずつ検証します。`run=...`（出力照合）、`test`（内部テスト実行）、`fails=E1003`（期待エラーコード照合）、属性なし（型検査通過）、`ignore`（スキップ）に対応し、フェンス記法の不備は実行前に `E2011`、例の失敗は `E2006` として報告します。`@cfg` でターゲットから除かれる宣言の例は集めません。ソースがすべてほかのターゲットのディレクトリにあるパッケージでは、`--list` を含めて例は 0 件です（詳細は [ドキュメントコメント](../modules/doc-comments.md) を参照）。

### `tsuzuri bench`

`bench "名前" = 本体` 宣言を 1 件ずつ独立したネイティブプロセスで計測します（既定は `-O3`）。1 サンプルあたり 10 ms 以上になるまで反復回数を倍々に自動調整（キャリブレーション）し、ウォームアップ 1 サンプルを捨てたうえで、`--samples N`（既定 11、最大 1,000）サンプルでの 1 反復あたりの中央値・最小値・最大値を出力します。速度に対する合否閾値は設けません。

```sh
tsuzuri bench benches/ --samples 21
tsuzuri bench benches/ --allocs --json
```

`--allocs` を指定すると、時間計測の後に別の counting アロケータランナーで同じベンチマークを走らせ、1 反復あたりのアロケーション回数（`alloc_calls`）と要求バイト数（`alloc_bytes`）を併せて報告します（詳細は [Bench](../stdlib/testing/bench.md) を参照）。

### `tsuzuri prove`

関数の `@requires`（事前条件）および `@ensures`（事後条件）コントラクトを外部の SMT ソルバー（環境変数 `TSUZURI_SMT`、未設定時は `PATH` 上の `z3` または `cvc5`）に渡し、すべての入力に対してコントラクトが成り立つかを形式的に証明します。

```sh
tsuzuri prove . --function Main.clamp --prove-timeout 30
```

関数（単相化されたジェネリック関数 `Module.name::<T, ...>` およびコントラクト付きアクティブパターンを含む）ごとに `proved`・`counterexample`・`unsupported`・`unknown`・`error` のいずれかを標準出力へ出し、反例が見つかった場合や証明不能な場合（インスタンス化されていないルートパッケージ内、または `--function` 指定のジェネリック宣言を含む）は `E1034` を標準エラーへ出力します。対象関数がすべて `proved` であれば終了コード `0`、それ以外は `1` です。`@cfg` でターゲットから除かれる宣言は、証明の対象になりません（詳細は [コントラクトと属性](../expressions/contracts-and-attributes.md) を参照）。

## 整形・自動修正・ドキュメント生成

### `tsuzuri fmt`

ソースファイルを構文木に基づいて正規のスタイルへその場で整形します。プログラムの意味は一切変化しません。`--check` を付けるとファイルを書き換えずに未整形ファイルを列挙して終了コード `1` を返すため、CI でのフォーマット検査に適しています。

```sh
tsuzuri fmt demo
tsuzuri fmt --check demo
```

単一の言語仕様に基づいて字句・構文解析と整形を一貫して行います。推奨されるネスト深さ・行幅・記法・命名規約については [コーディングスタイル](../syntax/lexical-structure.md#コーディングスタイル) を参照してください。

ディレクトリを渡した場合の対象は、その直下の `.tz`・`.tt`・`.tc` です。`Tsuzuri.toml` に `[sources]` があるディレクトリを渡した場合だけは、そのパッケージのすべてのターゲットのソース（`excludes` のディレクトリと、`[dependencies]` から path でたどれる直接・間接の依存パッケージのディレクトリを除く。`.tzlib` を除き、path の `.` と `..` は宣言したパッケージのディレクトリからの相対パスとして解決し、循環は止める）が対象になります。`@cfg(...)` を付けた宣言は、条件が成り立つかどうかにかかわらず整形されます。

### `tsuzuri fix`

`tsuzuri fix` は、診断に付与された自動修正案を検証付きで適用します。

```sh
tsuzuri fix app/ --dry-run
tsuzuri fix app/
tsuzuri fix app/ --applicability likely --json
```

プロジェクト全体を解析し、指定した確度（既定は意味を変えない機械的修正 `certain` のみ。`--applicability likely` で推奨修正も含め、`--applicability maybe` は `--dry-run` 併用時のみプレビュー可能）の修正案を最大 5 ラウンドまで反復適用します。直接実行 `io def` 呼び出しに対する旧来の `do!` や非ビルダー文脈での `let!`（`E1040` `migrated_direct_io_call`）も `certain` 修正案により 1 ラウンドで自動移行されます。各ラウンド後にメモリ上で再検査し、エラーが増加する場合や無エラーのプロジェクトで警告が増加する場合は、どのファイルも書き換えずに `E2008`（`fix_verification_failed`）で安全に停止します。適用しても同じ診断が解消しない修正案は適用せず、`reason` が `no_effect` の `skipped` として報告します。`E1042` の修正案は基底がプレース・`Tensor.View`／`MatrixView`・静的データとして借用可能な定数のときに `certain`、借用を持つユーザー定義レコード／共用体の一時値では `likely` として提示され、それ以外の一時値には提示されません。書き換え対象はルートパッケージ自身のソースファイルのみで、依存パッケージや `Tsuzuri.toml` は変更しません。

### `tsuzuri doc`

公開宣言の `///` ドキュメントコメントからモジュール別の Markdown リファレンスと目次 `index.md` を出力ディレクトリに生成します（`-o` / `--output` が必須）。

```sh
tsuzuri doc demo -o target/doc
tsuzuri doc demo -o target/doc-win --target x86_64-pc-windows-msvc
tsuzuri doc vendor/geometry-core-0.2.0.tzlib -o target/geometry-doc
```

コード例中の `# ` で始まる行はドキュメント表示から隠され、`run=` 付きコードブロックにはデコード済みの期待出力が `Output:` として添えられます。公開関数のシグネチャでは `pure def`・`io def` および関数型 `pure (A -> B)`・`io (A -> B)` がそのまま出力されます。入力には単一ファイルのパッケージ `.tzlib` も渡せます。出力先のディレクトリが入力または依存の `.tzlib` や、`[sources]` のほかのターゲットのソースを含むときは `E2003` です。`--target native|wasm32|wasm64|TRIPLE` を指定するとそのターゲットのソースと宣言（`[sources]` と `@cfg` が選ぶもの）を出力します（省略時はコンパイラを動かしているマシン）。ソースがすべてほかのターゲットのディレクトリにあるパッケージでは、モジュールのない目次だけを書きます。

## 監査と公開 API 差分検査

### `tsuzuri audit`

プロジェクトを型検査したうえで、パッケージごとに「コードが標準ライブラリや `extern` を通じて実際に使用する権限（`env`・`ffi`・`fs`・`gpu`・`net`・`process`・`random`・`stdio`・`time` の 9 種）」「`Tsuzuri.toml` の `[capabilities]` が許可する権限」「各 `extern` 関数に `@trusted` が付与されているか」を集計して報告します。

```sh
tsuzuri audit app/
tsuzuri audit app/ --json --deny-warnings
tsuzuri audit app/ --target x86_64-pc-windows-msvc
```

標準出力には決定的な監査レポート（`--json` 指定時はスキーマ `tz-audit/1` の JSON Lines）を出力し、標準エラーには権限違反 `E1036` と未検証外部関数 `W1010` を出力します。特殊化されずに解析対象外となったユーザー定義のジェネリック関数・メソッドが 1 つ以上あるパッケージでは、テキスト出力に `not analysed: N generic function(s) without an instance`、JSON 出力の `package` 行末尾に `"not_analysed":N` が付加されます（検査結果や終了コードには影響しません）。権限違反がある場合、型エラーがある場合、または `--deny-warnings` 指定時に `W1010` がある場合は終了コード `1` となります。なお、権限検査はコンパイル時の静的解析であり、実行時の OS サンドボックスではありません（`ffi` を許可されたパッケージは任意の C 関数を呼び出せます）。

`--target native|wasm32|wasm64|TRIPLE`（省略時はコンパイラを動かしているマシン）は、型検査するソースを `check` と同じに選びます。`[sources]` がほかのターゲットに割り当てたディレクトリのソースと、`@cfg` がターゲットから除いた宣言の `extern` は、構文から読み取って使われるものとして報告されます。それらの宣言は権限 `ffi` の使用の地点になり、`@trusted` がなければ使用がなくても `W1010` です。報告の行には、テキストでは `other target`、JSON では `"inactive":true` が付きます。ほかのターゲットのソースの構文エラーは終了コード `1` です（[`@trusted` と `tsuzuri audit` による監査](../modules/packages.md#trusted-と-tsuzuri-audit-による監査)）。入力には単一ファイルのパッケージ `.tzlib` も渡せます。

### `tsuzuri notarize`

macOS で、`tsuzuri build --emit app` が Developer ID で署名したバンドルを Apple の公証サービスへ送り、ticket をステープルします。バンドルは作り直しません。

```sh
xcrun notarytool store-credentials tsuzuri-release --apple-id you@example.com --team-id ABCDE12345   # 1 回だけ
tsuzuri notarize out/Probe.app --keychain-profile tsuzuri-release
```

署名（`codesign --verify --deep --strict` と、`codesign -dv --verbose=4` の Developer ID Application の Authority・`runtime` フラグ・安全なタイムスタンプ）を先に検査し、欠けていれば何も送らずに `E2000`（`notarize_signature_unsuitable`）で終了コード `1` です。そのあと `ditto` の zip を `notarytool submit --wait --output-format json`（`TSUZURI_NOTARYTOOL`、なければ `xcrun notarytool`）で送り、`Accepted` なら `xcrun stapler staple`・`validate` を実行して `notarized 'Probe.app' (submission <id>); the ticket is stapled` を出力します。受理されなければ `notarytool log` の問題点を添えて `E2002`（`notarization_rejected`）です。引数の誤りは `E2000`（終了コード `2`）、macOS 以外のホストでは `E2000`（`option_unsupported_platform`）です。Apple ID・パスワード・API キーは受け取らず、キーチェーンのプロファイル名だけを渡します（詳細は [macOS アプリケーションバンドル](./macos-app-bundle.md#公証tsuzuri-notarize)）。

### `tsuzuri api-diff`

パッケージやプロジェクトの旧版と新版の 2 つの入力を比較し、公開 API の変更を `breaking`（破壊的変更）と `non-breaking`（互換変更）に分類して 1 行ずつ報告します。破壊的変更が 1 件でもあれば終了コード `1` になります。入力はディレクトリ、そのルートの中のファイル、単一ファイルのパッケージ `.tzlib` のどれでもよく、混ぜて渡せます。`--target` を省略したとき、どちらかの版が `[sources]` のターゲットのキーか語の `cfg` を持つなら、サポートする全 7 ターゲットプロファイル（`macos-aarch64`・`linux-aarch64`・`linux-x86_64`・`windows-aarch64`・`windows-x86_64`・`wasm32`・`wasm64`）を比較します（全プロファイル共通の変更はそのまま、一部だけの変更は `[windows]` のようなラベル付き、JSON では `"targets"` に `cache_key` 配列を付与）。`--target native|wasm32|wasm64|TRIPLE` を指定するとそのターゲットだけを比較します。

```sh
tsuzuri api-diff ../geometry-1.2.0 .
tsuzuri api-diff ../geometry-1.2.0 . --target x86_64-pc-windows-msvc
tsuzuri api-diff ../geometry-1.2.0 . --effective --json
tsuzuri api-diff vendor/geometry-1.2.0.tzlib vendor/geometry-1.3.0.tzlib
```

- **構文比較モード（既定）**: 型検査やロック済み依存の読み込みを行わず、公開宣言の構文上のシグネチャ（型変数名やリージョン名、匿名共用体の要素順を正規化した形）を比較します。公開関数のエフェクト水準（`pure def <: 通常 def <: io def`）および高階関数におけるコールバック引数（反変）・戻り値関数型（共変）の変更も互換・非互換として判定します。
- **実効コントラクト比較モード（`--effective`）**: 両バージョンをロック済み依存込みで完全に型検査し、型エイリアス展開後の型、実効引数渡し規約（値渡し・共有借用・排他借用）、`pure` / `io` の呼び出し段階やジェネリック特殊化義務、推論・伝播された型クラス制約、リージョン対応に加えて、公開関数本体から算出される実効所有権コントラクト 4 項目（閉じた参照返却 `closed_return`、戻り値クロージャによる引数借用保持 `retained_params`、引数間借用格納と `drop_environments` を含む `store_facts`、宣言制約にない暗黙 `Copy` 型パラメータ `inferred_copy_params`）まで厳密に比較します。呼び出し側の制約が増える変更は `breaking`（終了コード `1`）、制約が緩む変更は `non-breaking`（終了コード `0`）として報告され、仮引数名や型変数名の改名だけでは差分になりません。依存パッケージの型は、パッケージ名と版の互換の範囲で区別して比べます（公開した型の依存パッケージを互換の範囲が違う版に変えると breaking、同じ範囲の新しい版への更新は変更なし。[互換の範囲が違う版の共存](../modules/packages.md#互換の範囲が違う版の共存)）。解析エラーが発生した場合は構文比較へフォールバックせず終了コード `1` で停止します。

変更分類の詳細と互換性保証の範囲は [安定性と互換性ポリシー](./stability.md) を参照してください。

## 対話実行・スクリプト・常駐ツール

### `tsuzuri repl`

宣言、トップレベルの `let` 束縛、式を標準入力から順次受け取り、その場で型と評価結果を確認できる対話環境です。JIT は用いず、入力のたびにそれまで受理された宣言・束縛の末尾に新しい入力を連結した `Main.tz` を構成し、`run` と同じパイプライン（既定 `-O0`、1 評価あたりの制限時間 `--timeout` は既定 10 秒）でコンパイル・実行します。

```sh
tsuzuri repl
tsuzuri repl -O2 --timeout 30
```

- **入力と表示**: 宣言（`def`・`record`・`union` 等）は型検査のみ行いセッションに追加します。`let` 束縛は実行して `名前: 型` を表示し、式は 1 回だけ評価して `it: 型 = 値` を表示します（トップレベルは I/O 許可境界のため `io def` 関数を直接呼び出せます。遅延 `IO<T>` アクションは `do!` 等で実行したときのみ標準出力をそのまま流します）。1 行で完結しない入力は空行で確定します。
- **セッション管理コマンド**: `:type <式>`（実行せず型のみ表示）、`:load <パス>`（`.tz` ファイルの読み込み。同じ正準パスのファイルを再読み込みすると、名前のない文も含め前回の `:load` で取り込んだ項目をすべて置き換えます。GC83）、`:list`（現在のセッション内容の表示）、`:reset`（セッションの初期化）、`:quit`（終了）を使用できます。同名の宣言や `let` を再入力すると元の位置で置換してセッション全体を再検査し、エラーやトラップが発生した入力はセッションに残りません。

### `tsuzuri script`

任意のファイル名を持つ単一のソースファイルを、他のモジュールや依存を持たない単独プロジェクトの `Main.tz` としてコンパイル・実行します。ファイル名より後ろに並べた引数はすべてそのまま `def main :: Array<string> -> i32` へ渡されます。

```sh
tsuzuri script greet.tz Alice Bob
```

Tsuzuri の字句解析器はファイル先頭行の `#!` をコメントとして読み飛ばすため、次のように shebang を付与して実行可能スクリプトとして直接起動できます。

```tsuzuri
#!/usr/bin/env -S tsuzuri script
def main :: Array<string> -> i32 = \args ->
    IO.puts ("hi " + String.join " " args)
    0
```

ビルドキャッシュにはスクリプトのパスと内容が含まれるため、変更がなければ 2 回目以降は Clang を呼ばずにキャッシュ済みのバイナリを即座に実行します。

### `tsuzuri watch`

`check`・`build`・`test` のいずれかを初回実行したのち、そのコマンドが読み込んだソースファイル（`.tz`・`.tt`・`.tc`。`[sources]` がほかのターゲットに割り当てたディレクトリのソースを含む）、`Tsuzuri.toml`、`Tsuzuri.lock`、および `path` 依存パッケージ（`.tzlib`・`.tzapi`・`.tzmod` ファイルを内容ハッシュで監視する分を含む）の変更を監視して自動的に再実行します。`watch check <directory>` および `watch build <directory> --emit tzlib|tzmod|tzapi` は、`Main.tz` のないライブラリディレクトリでも動作します。

```sh
tsuzuri watch check demo
tsuzuri watch build demo -O0 -o demo/hello
tsuzuri watch test demo --filter parse
```

100 ms 間隔の `stat` ポーリング（新規・削除ファイルは 1 秒間隔のディレクトリ走査）で変更を検知し、ファイル内容が同一の保存や `touch` では再実行しません。ファイルを切り詰めてから書き込む 2 段階の保存では、その間のポーリングが空のファイルを読み取って 1 回実行することがありますが、続けて書き込み後の内容で再実行されます。Unix では、実行中に書き換えられたソース（`stat` が実行前の記録と異なるもの）をその実行が読み取った内容と比較し、異なれば記録と同じ内容に戻っていても再実行し、同じであれば（テストが同じ内容を書き直す場合など）再実行しません。そのため最後の実行はソースの現在の内容を読みます。Unix 以外の環境のソースとマニフェストでは実行が読み取った内容を特定できないため、実行中に `stat` が変わったファイルが記録と同じ内容に戻っていれば、念のため 1 回だけ再実行します（その再実行の後に同じファイルに同じ書き直しがあっても再実行しません）。Unix 以外の環境の `stat` は長さと変更時刻だけなので、それらまで元に戻す書き換えは検出できません。Unix 環境では未変更ファイルの本文とキャッシュダイジェストをメモリ上に保持するため、大規模プロジェクトでの読み込み時間を短縮できます。各回の終了時には標準エラーへ `watch: run N finished with exit code C`（`--json` では `{"type":"watch","run":N,"exit":C}`）を出力し、稼働中にコンパイラバイナリ自体が更新された場合は古い結果を出し続けないよう自動停止します。

### `tsuzuri serve`

macOS・Linux・Windows で、1 つのプロジェクト専用の常駐ビルドサーバーをフォアグラウンドで起動します。

```sh
tsuzuri serve demo &
tsuzuri check demo
tsuzuri build demo -O0 -o demo/hello
tsuzuri build demo -O0 -o demo/hello --no-server
tsuzuri serve --status demo
tsuzuri serve --stop demo
```

同じコンパイラバイナリ・作業ディレクトリ・関連環境変数（`PATH`、`TSUZURI_*`、SDK・ロケール変数等）で起動された `tsuzuri check` と `tsuzuri build` は、サーバーに実行を委譲します。macOS と Linux では Unix ドメインソケット（既定は macOS で `$HOME/Library/Caches/tsuzuri/server`、Linux で `$XDG_RUNTIME_DIR/tsuzuri` 配下の権限 `0700` ディレクトリ）を使います。Windows ではループバック TCP（`127.0.0.1` の空きポート）を使い、ポートと 256 ビットの認証トークンを、現在のユーザーと SYSTEM・Administrators だけに許可した ACL のディレクトリ（既定は `%LOCALAPPDATA%\tsuzuri\server`）のファイルに記録して、要求ごとにトークンを照合します（それ以外のユーザーやグループにも許可したディレクトリは拒否します）。どちらの場所も `TSUZURI_SERVER_DIR` で変えられます。サーバーは読み込んだソースとダイジェストをメモリに保持して起動・ロード負荷を省き、単独実行時とバイト単位で同一の出力・成果物・終了コードを返します。サーバーが起動していない場合や環境不一致で拒否された場合は、クライアントが警告を出さず透過的に自プロセスで実行します（`--no-server` で最初から自プロセス実行を強制できます）。`--idle-timeout SECONDS`（1〜86,400、既定 1,800 秒）の間リクエストがなければ自動終了します。

## 検索・診断解説・知識グラフ・外部連携コマンド

### `tsuzuri find`

型シグネチャを手がかりに、標準ライブラリ全体（および `--project DIR` 指定時は対象プロジェクト内）の関数・定数・`extern`・レコードフィールド読み出し・共用体ケースコンストラクタを検索します。

```sh
tsuzuri find 'ref [i64] -> i64'
tsuzuri find --result bool --takes string --limit 10
tsuzuri find --project . --module Cart 'ref [Line] -> i64'
```

照合結果は一致度の高い順に `exact`（完全一致）、`borrow`（外側の `ref` / `ref mut` を除いて一致）、`partial`（引数の部分列が一致し残り引数数を `(+n)` で表示）の 3 段階で並びます。型変数 `'a`、ワイルドカード `_`、関数型のエフェクト水準（`pure (A -> B)`・`io (A -> B)` を含む `pure <: 通常 <: io` の変性照合）、匿名共用体 `(i64 | string)`、`dyn Trait`、高階型コンストラクタ（`F<'a>`）、および定数式による固定長配列長（`[T; N + 1]` 等）も全体型・`--takes`・`--result` クエリに使用できます。

### `tsuzuri explain`

すべての診断が持つ原因識別子 `kind`（`use_after_move` など）または診断コード（`E1012` など、大文字指定）を受け取り、コンパイラ内蔵の解説（英語）を標準出力に表示します。ネットワークや外部ファイルは参照しません。

```sh
tsuzuri explain use_after_move
tsuzuri explain E1012 --json
tsuzuri explain --catalog
tsuzuri explain --catalog --json
```

`kind` 指定時は発生理由（`## Why`）・誤りのコード例（`## Bad`）・修正後のコード例（`## Good`）を表示し、コード指定時はそのコードに属する `kind` 一覧と対処方針を表示します。`--catalog` は全 `kind` の一覧を出力します（詳細は [診断メッセージとエラーコード](./diagnostics.md) を参照）。

### `tsuzuri guide`

AI エージェントやツール向けに、コンパイラ本体と完全に同期した簡潔な英語リファレンスを標準出力へ出力します。

```sh
tsuzuri guide
tsuzuri guide --level 1
tsuzuri guide --topic ownership
tsuzuri guide --list
tsuzuri guide std
tsuzuri guide std Array
tsuzuri guide --agents .
tsuzuri guide --llms-txt .
```

`--level 0`（既定、約 6,000 文字以内）は構文・数値・所有権・頻出の落とし穴・開発ワークフローを凝縮したカードを出力し、`--level 1` は全 4 章（`language`・`ownership`・`pitfalls`・`workflow`、`pure def`・`io def`・遅延 `IO { ... }` の使い分けを含む）を出力します。`guide std [MODULE]` は標準ライブラリの公開関数シグネチャ一覧を出力し、`--agents` と `--llms-txt` は既存プロジェクトの `Tsuzuri.toml` から `AGENTS.md`・`llms.txt` 相当のテキストを標準出力へ生成します（ファイルは書き換えません）。

### `tsuzuri kg`

プロジェクト解析時に `target/tz/kg/` へ生成される知識グラフ（宣言ノード・呼び出しや型使用の辺・効果や所有権イベントの事実・メモリレイアウト・英語要約カード）を操作・照会します。

```sh
tsuzuri kg build
tsuzuri kg verify --json
tsuzuri kg show Cart.total
tsuzuri kg callers line_total --depth 2
tsuzuri kg path main line_total
tsuzuri kg impact --git HEAD
tsuzuri kg diagram module
```

`build`・`verify`・`clean`・`export` による管理、`brief`・`show`・`callers`・`callees`・`uses`・`tests-for`・`search`・`find`・`path` による高速照会、`impact` による変更影響と到達テストの特定、`diagram` による 7 種の図表生成（Mermaid / Graphviz DOT / Markdown）を備えています。詳細は [知識グラフ](./knowledge-graph.md)、[知識グラフのデータ形式](./knowledge-graph-format.md)、および [図表の自動生成](./diagrams.md) を参照してください。

### `tsuzuri bindgen`

C 言語のヘッダーファイルを Clang（`TSUZURI_CLANG`）で解析し、ホスト ABI と厳密に一致する関数・定数・整数 `#define`・構造体・オペークポインタ・typedef を Tsuzuri の `extern` モジュールとして生成します（64-bit Linux および macOS Apple Silicon 対応）。

```sh
tsuzuri bindgen vendor/sample.h -o Sample.tz --include-dir vendor --buffer sample_sum:values:count
```

ポインタと長さの組をスライス `ref [T]` に束ねる `--buffer`、所有ハンドルの消費を表す `--consume`、非 Null を保証する `--nonnull` を指定できます。ABI 一致を静的に保証できない宣言は推測変換せず、`// skipped` コメントと警告 `W2002` で明示します。詳細は [ネイティブ連携と C ABI](./native-interop.md) を参照してください。

macOS では `tsuzuri bindgen --objc --framework NAME... --api LIST -o DIR [-F DIR]... [--min-version X.Y]` が、手元の SDK の framework のヘッダーから、一覧の API とその依存クロージャを framework ごとのモジュールの `extern class`・`extern category`・`extern protocol`・C の関数・データシンボル・定数・`@c_layout` の record として生成します（SDK もその宣言も Tsuzuri には同梱しません）。詳細は [Objective-C のヘッダーからの自動生成](./native-interop.md#objective-c-のヘッダーからの自動生成) を参照してください。

### `tsuzuri lsp` と `tsuzuri mcp`

- **`tsuzuri lsp`**: 標準入出力上で動作する公式 Language Server です。パスやビルドオプションは取りません。未保存バッファの増分反映、複数ルートワークスペースの診断管理、型・ドキュメント・診断解説のホバー表示（`io def`・`io fn`・`io (A -> B)` を含む）、定義ジャンプ、参照検索、安全なリネーム、補完（文脈修飾子 `io` を含み、予約語としては扱わないため識別子やリネームを妨げない）・シグネチャヘルプ、検証済みクイックフィックスおよび一括自動修正（`source.fixAll.tsuzuri`）を提供します。
- **`tsuzuri mcp`**: AI エージェント向けの読み取り専用 Model Context Protocol サーバーを標準入出力上で起動します（`tsuzuri mcp [--root DIR] [--kg-dir DIR]`）。ファイルの書き換えや子プロセス実行を一切行わず、型検査・ガイド取得・知識グラフ照会・修正計画・図表生成の 12 ツールを提供します。詳細は [MCP サーバー](./mcp.md) を参照してください。

## 入力の解決規則

コンパイラに渡す入力パスは常に 1 つです。ディレクトリを渡した場合はそのディレクトリ自体がプロジェクトルートとなり、ファイルを渡した場合はその親ディレクトリがプロジェクトルートになります。コンパイラはルート配下のすべての `.tz`・`.tt`・`.tc` ファイルを相対パスの辞書順で再帰的に読み込みます（シンボリックリンクのソースは `E1011` で拒否されます）。`Tsuzuri.toml` に `[sources]` があるパッケージでは、ターゲットに合うディレクトリのソースだけがプログラムに入ります（[ターゲット別のソース（`[sources]`）](../modules/packages.md#ターゲット別のソースsources)）。

`check`・`doc`・`audit`・`api-diff`・`publish --tzlib-url` および `build --emit tzmod` は、単一ファイルのパッケージ `.tzlib` を入力に取り、それをルートのパッケージとして読みます。`check`・`doc`・`audit`・`api-diff` はクローズド配布パッケージ `.tzapi` も入力に取れます。それ以外の `build` および `run`・`test`・`bench` に `.tzlib` または `.tzapi` を直接渡すと `E2000`（`input_extension_invalid`）です。

| 拡張子 | 役割 |
| --- | --- |
| `.tz` | レコード、共用体、関数、定数、型クラスインスタンスの定義（`Main.tz` のみトップレベル実行式を記述可能） |
| `.tt` | 型クラス（`class`）シグネチャ宣言専用ファイル |
| `.tc` | コンピュテーション式ビルダー 1 つの定義ファイル（`@alias` を含む） |

各ソースファイルは大文字 ASCII で始まるファイル名を持ち、1 ファイルがそのまま 1 モジュールに対応します（同一ディレクトリ内で拡張子だけが異なる同名ファイルは共存できません）。ファイル先頭に `namespace Sample::Shapes` があればその名前空間に属し、省略時は `Tsuzuri.toml` の `namespace`（またはパッケージ名・ルートディレクトリ名）にサブディレクトリ階層を `::` で連結した名前空間になります。

同一プロジェクト内の複数モジュールは特別な設定なしに相互参照できます。

```tsuzuri project=shop file=Price.tz
export def unit_price :: i64 -> i64 = \qty -> qty * 120
```

```tsuzuri project=shop file=Main.tz run=360
Price.unit_price 3
```

マニフェスト `Tsuzuri.toml` を持つパッケージ、マニフェストを持たないディレクトリや単一ファイル、`script`、`repl`、および標準ライブラリはすべて同一の単一言語仕様で解析されます。

## ビルドキャッシュ機構

Tsuzuri は再ビルドと静的検査を高速化するため、`TSUZURI_CACHE_DIR`（未設定時は macOS で `~/Library/Caches/tsuzuri/build-cache`、Linux で `$XDG_CACHE_HOME/tsuzuri/build-cache` または `~/.cache/tsuzuri/build-cache`、Windows で `%LOCALAPPDATA%\Tsuzuri\Cache\build-cache`）配下に複数の決定的なキャッシュを保持します。

| サブディレクトリ | 対象コマンド | 内容と上限 |
| --- | --- | --- |
| ルート直下（whole-build） | `build` / `run` / `script` / `repl` | ソース・コンパイラ・オプション・ツール版・関連環境変数・`@link` 対象ライブラリ（`LIBRARY_PATH` / `LIB` / `TSUZURI_SYSROOT` およびリンカー既定探索先の内容とシンボリックリンク先を含む）・PGO プロファイルの SHA-256 をキーとする最終成果物キャッシュ（上限 2 GiB、未使用 30 日、1 エントリ最大 256 MiB、書き込みのあと最大 10 分に 1 回確かめる） |
| `runtime/` | `build` / `run` / `script` | 数値・数学ランタイムおよび C ランタイム（tzroutine・OS・WASI・WASM スレッド等）のコンパイル済みオブジェクト（上限 2 GiB、未使用 30 日、書き込みのあと最大 10 分に 1 回確かめる。配布アーカイブの `share/runtime/` に一致する事前ビルド済みオブジェクトがあればそれを優先使用し、事前ビルド対象外の構成の単独実行ファイル／WASM モジュールでは到達した `numeric` 族の閉集合単位でコンパイル・キャッシュする） |
| `bundle/` | 同梱ツールチェーン使用時 | 配布アーカイブ全体のフィンガープリント（`manifest.json` や `bin/`・`lib/`・`zig/` のメタデータ）に紐づくツールチェーン識別ハッシュのキャッシュ |
| `units/` | `-O0` で `TSUZURI_CODEGEN_UNITS=auto\|split` 指定時、`--lto thin`、未指定の `-O2`/`-O3` 自動 ThinLTO（システムの Clang）、および macOS の `build -g --debug-map`・`test --index N -g -o PATH --debug-map`・`run -g -O0` | モジュール単位に分割した LLVM IR のオブジェクトキャッシュと `-flto=thin` の bitcode unit キャッシュ（変更されたモジュールのみ Clang を再実行。上限 2 GiB、未使用 30 日、書き込みのあと最大 10 分に 1 回確かめる）。`--debug-map` の実行ファイルとテストのランナー（と macOS の `run -g -O0` の実行ファイル）は、ここのオブジェクトを debug map で参照しデバッグ情報の格納先として使用 |
| `thinlto/` | `--lto thin` および自動 ThinLTO | リンカの ThinLTO キャッシュ（lld は上限 1 GiB）と、同梱ツールチェーンの Distributed ThinLTO における `dt-*.o`（上限 1 GiB、未使用 30 日、書き込みのあと最大 10 分に 1 回確かめる）。PGO ビルドは `pgo-use-<SHA-256>`・`pgo-gen-<hash>` サブディレクトリへ分離 |
| `tools/` | `build` / `run` / `script` / `repl` / `test` | ツールとコンパイラの識別子およびターゲット属性のメモ（上限 256 項目・16 MiB） |
| `inputs/` | `build` / `run` / `script` / `repl` | 入力ビルドキーから成果物と警告を引くメモ（上限 512 項目・32 MiB） |
| `frontend/` | `check` / `build` / `run` / `script` / `test` / `bench` / `doc` | ソースバイト列・コンパイラ識別子をキーとする構文解析結果キャッシュと、`check`・`build`・`run`・`test` が使う依存パッケージの要約および知識グラフの依存パッケージの行（上限 1 GiB、未使用 30 日）。`[sources]` にターゲットのキーを持つパッケージがあるプロジェクトと、ソースに語の `cfg`（`load_cfg` のような識別子の一部は当たらない）があるプロジェクトでは、要約・プロジェクトのマニフェスト・知識グラフの行をターゲットごとに分けて保持する（構文解析結果は共有） |
| `packages/` | `fetch` と、`path` 依存の `.tzlib` を読むコマンドが書き込み、全コマンドが参照 | 取得済み `git` / `registry` 依存パッケージのストア（`packages/git/<sha256>/`）、検証した `.tzlib` の展開先（`packages/tzlib/<sha256>/`）、および URL 取得した `.tzapi` / `.tzmod` の保存先（`packages/tzapi/<sha256>/`）。容量・期限による自動削除の対象外 |
| `kg-std/` | `find` / `kg`（標準ライブラリ照会時） | 標準ライブラリの知識グラフキャッシュ（最新 3 世代を保持） |

容量・期限による自動削除（GC）はキャッシュへの書き込み後、最大 10 分に 1 回の間隔で実行されるソフトリミットです。1 回の実行で削除するエントリ数には上限（whole-build・`runtime/` は最大 256 件、`units/` は最大 1,024 件）を設けており、数千件を超える大規模キャッシュでは先頭 2 桁のハッシュ区画を窓単位で巡回しながら複数回に分けて上限以下へ収束させます。手動でディスク領域を即時回収したい場合は、`tsuzuri` のプロセスが実行されていないタイミングでルート直下の 64 桁 16 進ディレクトリや `runtime/`・`units/`・`thinlto/` を削除できます（キャッシュマーカー `.tsuzuri-cache` および依存パッケージストア `packages/` は削除しないでください）。

依存パッケージ（`Tsuzuri.toml` の `[dependencies]`）を持つプロジェクトの `tsuzuri check`・`build`・`run`・`test` は、プログラム全体の解析が成功すると依存パッケージの要約を `frontend/` に記録し（`test` は `check`・`build`・`run` と別に記録します）、以後の実行ではルートパッケージのソースから名前で参照できない依存パッケージの関数の検査を省略します。診断・警告・その順序・終了コード・知識グラフのファイル・生成される IR・実行結果は要約の有無で変わりません。

省略が働くのは、`check`、`build`（ネイティブ実行ファイル `--emit exe` とスタンドアロン WASM `--emit wasm` の出力）、`run`、`test`（`--doc`・`--coverage` を除く）です。次の実行は常にプログラム全体を解析します。

- `build` のそのほかの出力（`--emit object`・`llvm`・`header`・`shared`・`bitcode`・`app`・`tzlib`・`tzmod`・`tzapi`、バインディング、GPU カーネル）、`--trap-mode return`、`test --doc`、`test --coverage`、`bench`、`doc`、`audit`
- `--contracts prove`・`--contracts test`、`--warn` の各種、`check --report`（`parallel`・`specialization`・`fusion`・`budgets` のすべて）、権限検査が有効なプロジェクト（ルートマニフェストの `[capabilities]` セクション、またはいずれかの依存項目の `capabilities = [...]` があるプロジェクト）
- `--no-cache` を渡した実行と、`TSUZURI_CACHE_DIR=""` でキャッシュを無効にした実行（要約を読み書きしません）
- 名前空間を共有する依存パッケージ（同じパッケージの互換の範囲が違う 2 つの版など）を持つプロジェクト（[互換の範囲が違う版の共存](../modules/packages.md#互換の範囲が違う版の共存)）

省略が働く実行でも、次のいずれかに該当するときは従来どおりプログラム全体を解析します。

- ルートパッケージの宣言（関数のシグネチャ・型・instance など）が前回の成功時から変わった、または依存パッケージのソースが変わった（変更後の最初の実行が全体を解析し、要約を記録し直します。関数本体だけの編集は宣言の変更に当たりません）
- エラーのうち、ルートパッケージのソースの外にあるもの、未解決の名前（`E1002` の値・関数・モジュールのメンバー）、型付きホール（`E1030`）がある（未解決の名前と型付きホールは、候補をプログラム全体の関数から探すためです。ほかのエラーがすべてルートパッケージのソースにあるときは、省略した解析のエラーをそのまま報告します）
- 依存パッケージの本文がルートパッケージの宣言名と同じ単語を書いていても、パッケージ範囲の規則（E30）のもとでは縮小解析のまま残す関数の追加や全体解析への切り替えは行いません（ルートパッケージの `instance` がルート自身のクラスか型に属すると保証できない場合だけ全体を解析します）
- `build`・`run`・`test` で、プログラム全体のコード生成に関わる性質（`tzroutine`・`Parallel`・`Channel`・`Anchor`・`Domain.run`・`@cpu`・ホスト ABI の使用など）が、記録した全体の解析と違う（省略した関数だけがその性質を持つ場合や、ルートパッケージの本体の編集で性質が変わった場合です）

知識グラフを書く実行（マニフェストを持つプロジェクトの既定）でも省略が働きます。知識グラフのうち依存パッケージのソースの行は、直前の全体の解析が `frontend/` に記録したものから作ります（test と bench の行は、番号がプログラム全体の順序で決まるので、毎回の解析から作ります）。依存パッケージが総称関数・総称型・総称 instance を宣言していても、依存パッケージの側だけから届く具体化を記録し、省略した解析の具体化と併せて作ります。依存パッケージの記録はコントラクトモード（`--contracts`）ごとに独立したファイルへ保持されるため、`build`（`off`）と `check`・`run`（`check`）を交互に実行しても各モードの初回以降は省略が働きます。知識グラフの事実を集める走査（呼び出し・効果・箇所）は全体で 1 つの上限を持つため、記録と省略した解析の訪問数の合計がこの上限に届く場合も全体を解析し直します。

`watch check` と `serve` は、プロセスが保持している解析（省略した解析を含みます）で答えられる編集（関数本体だけの編集）にはそれを使い、答えられない編集のときにこの省略を使います。言語サーバー（`tsuzuri lsp`）は、全体の解析が成功したときに作った要約をプロセス内に保持し（`frontend/` には記録しません）、依存パッケージのファイルをエディターで開いていないときは同じ省略を使います。補完・参照検索・名前の変更・診断などの応答は全体を解析したときと同じです。依存パッケージのファイルを開いているときは全体を解析します。

`--no-cache` フラグ（`build`・`run`・`script`・`repl` で指定可能）を渡すとキャッシュの読み書きと事前ビルド済みランタイムオブジェクトの利用をすべて停止します（一致する `.tzmod` サイドカーが指定または自動検出されている場合は、キャッシュが空の環境や `--no-cache` 実行時でも `.tzmod` 内の事前コンパイル済み CGU を直接再利用します）。`check` や `test` などで構文解析キャッシュも含めて無効化したい場合は、環境変数 `TSUZURI_CACHE_DIR=""`（空文字列）を指定します。どちらの場合も、`path` 依存の `.tzlib` は `packages/tzlib/` に展開せずメモリ上で読み込みます。キャッシュの有無によって診断の順序・警告・生成コードの意味が変わることはありません。

## 終了コード

すべてのサブコマンドは以下の終了コード規約に従います。

| 終了コード | 条件 |
| --- | --- |
| `0` | 正常完了（`--deny-warnings` 未指定時の警告のみの場合、`find` の 0 件一致、`kg impact` で差分がある場合を含む） |
| `1` | コンパイルエラー、ファイル I/O・外部リンカエラー、プログラムのトラップまたは非ゼロ終了（`E2005`）、テスト失敗（`E2006`）、`fmt --check` の未整形検出、`--deny-warnings` による警告拒否、`api-diff` の破壊的変更検出、`audit` の権限違反、`prove` の未証明、`fix` の検証中止（`E2008`）、`kg` / `mcp` / `serve` の実行時エラー |
| `2` | コマンドライン引数の不足・未知フラグ・併用不可オプション、引数なし起動、`explain` の不明な対象、`find` の不正な型クエリまたは未知モジュール指定、不正な環境変数値（`TSUZURI_THREADS=0` など） |

なお、`tsuzuri new --namespace 1bad` のようにサブコマンドの構文自体は正しく引数内容がドメイン規則に反する場合は `1`、必須引数の欠落や未知フラグのように呼び出し形式自体が誤っている場合は `2` が返ります。

## 関連項目

- [コンパイラオプションと環境変数](./options.md)
- [コンパイラディレクティブと条件分岐の代替](./directives.md)
- [対応プラットフォームとクロスコンパイル](./platforms.md)
- [診断メッセージとエラーコード](./diagnostics.md)
- [デバッグ](./debugging.md)
- [ネイティブ連携と C ABI](./native-interop.md)
- [WebAssembly 出力](./webassembly.md)
- [知識グラフ](./knowledge-graph.md)
- [MCP サーバー](./mcp.md)
- [安定性と互換性ポリシー](./stability.md)
- [パッケージ管理](../modules/packages.md)

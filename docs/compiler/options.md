# コンパイラオプションと環境変数

`tsuzuri` のコマンドラインフラグは、サブコマンドごとに受け付ける組み合わせが厳密に定義されています。未知のフラグ、重複指定、または出力形式やターゲットと矛盾する組み合わせを指定した場合は、コード生成や実行に進む前に診断コード `E2000` で停止します。

本章では、`tsuzuri --help` が定義する全フラグと全環境変数を網羅し、最適化・サイズ削減・プロファイル誘導最適化（PGO）・高速デバッグバックエンド・WebAssembly 機能・アロケータ選択・内部コード生成フラグの動作を体系的に解説します。各サブコマンドの基本的な使い方は [CLI とサブコマンド](./cli.md) を参照してください。

## 要点

- 最適化レベルの既定値は `build`・`run`・`script`・`bench` で `-O3`、`test`・`repl`（および `--backend fast` 指定時）で `-O0` です。どの最適化レベルでも精度や意味を変える fast-math は一切有効化されません。
- `--emit` の既定値はネイティブターゲットで `exe`、WebAssembly ターゲット（`wasm32` / `wasm64`）で `wasm` です。
- 複数回の指定が許可されるフラグは `--link`・`-l`・`-L`・`--framework`・`-F`・`--rpath`・`--index`・`--function`・`--takes`・`--include-dir`・`--buffer`・`--consume`・`--nonnull` および異なる機能名を渡す `--wasm-feature` のみで、その他のフラグの重複指定は `E2000`（終了コード `2`）となります。
- 外部ツール（`clang`・`wasm-ld`・`llvm-link`・`dsymutil`・`wasm-opt`・`codesign`）は「対応する `TSUZURI_*` 環境変数 → 配布物の同梱 `bin/` → `PATH`」の優先順で解決されます（`llvm-bolt` は `TSUZURI_LLVM_BOLT` → Clang の隣 → Clang ツールチェーン → `PATH`、`llvm-profdata` は `TSUZURI_LLVM_PROFDATA` → Clang の隣 → Clang ツールチェーン、`notarytool` は `TSUZURI_NOTARYTOOL` → `xcrun notarytool`、`tsuzuri fetch` が `.tzlib` のダウンロードに使う `curl` は `TSUZURI_CURL` → Windows では `%SystemRoot%\System32\curl.exe` → `PATH` の順）。環境変数が空文字列に設定されている場合も「設定済み」とみなされ、後続の探索へは進みません。

## 共通フラグとビルドオプション一覧

### 全般・出力・ターゲット選択

| フラグ | 既定値 | 対象コマンドと動作 |
| --- | --- | --- |
| `-h`, `--help` | — | コマンド一覧・オプション・環境変数・対応ターゲットトリプルを標準出力に表示して終了（終了コード `0`） |
| `--version` | — | コンパイラのバージョン（`tsuzuri 2026.12.30+stable.2`）を標準出力に表示して終了 |
| `--` | — | これ以降の引数をすべてオプションではなくファイル・ディレクトリパスとして解釈 |
| `-o PATH`, `--output PATH` | 入力の拡張子を置換したパス | 成果物の出力ファイルパス（`doc` では必須の出力ディレクトリ、`bindgen` では必須の `.tz` ファイル（`--winmd`・`--objc` では必須の出力ディレクトリ）、`test` では `-g` 併用時のランナー出力先）。親ディレクトリは自動作成される |
| `--target native\|wasm32\|wasm64\|TRIPLE` | `native` | コード生成ターゲット。`build`・`test`（全ターゲット）、`run`（ネイティブのみ）、`bench`（ホスト同一ターゲットのみ）で有効。`check`・`audit` は全ターゲットを受け付け、コードを生成せずにそのターゲットのソース（`Tsuzuri.toml` の `[sources]` と宣言の `@cfg` が選ぶもの）を検査する。`TRIPLE` には対応 5 環境の 9 種のネイティブトリプルを指定可能（[対応プラットフォームとクロスコンパイル](./platforms.md) 参照） |
| `--emit KIND` | ネイティブは `exe`、WASM は `wasm` | `build` 専用。`exe`・`object`・`llvm`・`header`・`wasm`・`wgsl`・`wgsl-relaxed`・`spirv`・`spirv-relaxed`・`shared`・`bitcode`・`bindings-js`・`bindings-cs`・`bindings-py`・`bindings-cpp`・`bindings-swift`・`app`・`tzlib`・`tzmod`・`tzapi` の 20 種から選択 |
| `--subsystem console\|windows` | `[windows]` の設定、未設定時は `console` | Windows ネイティブ実行ファイル（`build --emit exe` および `run`）の PE サブシステム。`windows` はコンソールウィンドウを生成しない。非 Windows ターゲットや `exe` 以外での指定は `E2000` |

### 最適化・コード生成バックエンド・サイズ削減・PGO

| フラグ | 既定値 | 対象コマンドと動作 |
| --- | --- | --- |
| `-O0`, `-O1`, `-O2`, `-O3` | `build` / `run` / `script` / `bench` は `-O3`、`test` / `repl` は `-O0` | LLVM 最適化レベル。数値の丸め・NaN・符号付きゼロ・折り返し・トラップの意味を完全に保持 |
| `-Os`, `-Oz` | 未指定時は `-O3` | `build`・`run` 専用。コードサイズを優先する LLVM 最適化（型付き AST 簡約はループ融合が成立した関数だけに適用し、IR 関数定義へ `optsize`／`minsize` 属性を付与。`-Oz` はより強くサイズを縮小） |
| `--cpu generic\|native` | `generic` | `build`・`run`・`repl`・`script` のネイティブコード生成における CPU 命令セット選択。`native` はビルド機の ISA（AVX2 / AVX512-FP16 / SVE 等）を使用する（クロスコンパイル時は使用不可） |
| `--backend llvm\|fast` | `-O0` の適格な `build`・`run` は自動 `fast`（`test` やその他は `llvm`） | `build`・`run`・`test` のコード生成器。`fast` は `-O0` の LLVM IR を Clang を介さずコンパイラ内蔵バックエンド（ネイティブ全 5 ホストは Cranelift、`wasm32` は直接命令出力）で機械語へ変換（既定ビルドで有効。未指定の `-O0` `build`・`run` では対応構成で自動選択され、非対応構成や `.tzapi` 依存リンク時は透過的に `llvm` へフォールバック。`test` は既定で `llvm` であり、`--backend fast` を明示すれば使用可。`build --emit tzmod` でも `-O0` 時に指定可。`--profile-*`・`--emit-relocs`・`--bolt-use` 等は `llvm` 専用） |
| `--debug-map` | オフ | `build` の macOS の `-g` 付き `--emit exe` と、`test --index N -g -o PATH` のランナー専用。ビルドを codegen unit に分割し、DWARF をビルドキャッシュの unit のオブジェクト（`units/`）に残して、`dsymutil` の実行と `<output>.dwarf` の生成を省略（全 unit のオブジェクトをキャッシュに保持できないビルドは `.dwarf` を生成。[デバッグ](./debugging.md#macos-の-debug-map-ビルド--debug-map)） |
| `--strip` | オフ | `build` のネイティブ `--emit exe` 専用。リンク時にローカルシンボルを除去（`-g` とは併用不可、Windows リンクでは無変更） |
| `--wasm-opt` | オフ | `build --target wasm32 --emit wasm` 専用。リンク後の `.wasm` に Binaryen の `wasm-opt -Oz` を適用（`-g`・`threads`・`wasm64` とは併用不可） |
| `--profile-generate DIR` | オフ | `build`（macOS / Linux / Windows MSVC のネイティブ `exe` / `object`、`wasm32` の `wasm`）および `run`（ネイティブ）で PGO 計装バイナリを生成し、正常終了時に `DIR` 配下へ `.profraw` を出力（`--lto full`・`--lto thin` の双方に対応） |
| `--profile-use PATH` | オフ | `.profdata` ファイルまたは `.profraw` を格納したディレクトリ `PATH` を用いてプロファイル誘導最適化を適用（`--lto full`・`--lto thin`・`--bolt-use` と併用可） |
| `--emit-relocs` | オフ | `build`・`run` の Linux ELF ネイティブ実行ファイル（`--emit exe`、`*-unknown-linux-gnu`・`*-unknown-linux-musl`）専用。リンカに `-Wl,--emit-relocs` を付与し、`perf2bolt` / `llvm-bolt` によるリンク後最適化に必要な再配置情報を保持する。非 Linux・WASM・非 `exe`・`--backend fast`・他コマンドでは `E2000` |
| `--bolt-use PATH` | オフ | `build`・`run` の Linux ELF ネイティブ実行ファイル（`--emit exe`）専用。`-Wl,--emit-relocs` 付きでリンクした後、`TSUZURI_LLVM_BOLT` または `llvm-bolt` に BOLT プロファイル `PATH`（`.fdata`）を渡してバイナリをアトミックに最適化する（`--profile-use`・`--lto thin`・`-g` と併用可）。非 Linux・WASM・非 `exe`・`--backend fast` は `E2000`、`llvm-bolt` 不在・失敗は `E2002` |
| `--lto full\|thin` | `-O2`/`-O3` の大規模 IR（$\ge 192\text{ KiB}$）は自動 `thin`、ほかは `full`（同梱ツールチェーンの Clang では常に `full`） | `build`・`run` のリリース最適化ビルド（`-O1`〜`-O3`・`-Os`・`-Oz`）のリンク時最適化モード。`full` は到達するコード全体を 1 つの LLVM IR モジュールとして最適化する。`thin` は native 実行ファイルと `wasm32` モジュールを最大 64 個の決定的なバケット（モジュール自身の IR が $64\text{ KiB}$ 以上の支配的モジュールは専用ユニットへ決定論的に昇格）に分けて並列にコンパイルし、並列 ThinLTO とそのキャッシュで大規模プロジェクトの初回ビルドと増分再ビルドを速くする（未指定の `-O2`/`-O3` ビルドでは未使用ランタイム除去後の IR が $192\text{ KiB}$ 以上かつシステムの LLVM Clang（同梱ツールチェーンの Clang を除く）と ThinLTO 対応リンカの利用時に自動で `thin` を選択。`-g` 時は単一モジュール DWARF 保持のため `full` を維持。`--profile-generate`・`--profile-use`・`--bolt-use` とも併用可）。`-O0`・`--backend fast`・対象外の `--emit`・`--trap-mode return`・`--wasm-feature threads` との併用は `E2000` |
| `--cet-compat on\|off` | 対応する Windows x64 MSVC リンカでは `on`（ほかは付けない） | Windows x64 MSVC の実行ファイル・共有ライブラリ（`build`・`run`・`test`・`bench`）のハードウェア CET シャドウスタック互換フラグ（`/CETCOMPAT`）。適用できないターゲット・出力形式で `on` を明示すると `E2000`（`windows_hardening_unavailable`）。独自のスタック切り替えを行う C のオブジェクトを `--link` するときは `off` |
| `--cf-guard off\|tables\|checks` | Windows MSVC の実行ファイル・共有ライブラリ・オブジェクト・LLVM IR では `tables`（ほかは付けない） | Windows MSVC ターゲット（`build`・`run`・`test`・`bench`）の Control Flow Guard。`tables` はアドレスを取られた関数の表とリンク時の `/guard:cf` を付け、`checks` は生成コードの関数値・COM vtable の間接呼び出しの前にも検査を入れる。適用できないターゲット・出力形式で `tables`／`checks` を明示すると `E2000`（`windows_hardening_unavailable`） |

### 診断・警告・デバッグ・コントラクト検証

| フラグ | 既定値 | 対象コマンドと動作 |
| --- | --- | --- |
| `--json` | オフ | 診断メッセージを標準エラーへ 1 行 1 オブジェクトの JSON Lines で出力（`test`・`bench`・`api-diff`・`audit`・`prove`・`find`・`explain`・`guide`・`fix`・`kg`・`watch` では各コマンドの構造化出力も有効化） |
| `--deny-warnings` | オフ | `check`・`build`・`run`・`test`・`bench`・`doc`・`script`・`audit` で警告が 1 件でもあれば終了コード `1` で停止 |
| `--warn implicit-copy` | オフ | 配列・リスト・非 Copy `dyn` 値の暗黙ディープコピー箇所に警告 `W1006` を報告 |
| `--warn perf` | オフ | `check`・`build`・`run`・`test` で、実行時間が要素数の 2 乗に比例する追記・配列のコピー・リストの添字アクセスに警告 `W1016` を報告（生成コードは変わらない。[関数型の書き方の性能指針](../expressions/functional-performance.md)） |
| `--warn stack-escape` | オフ | `new` なしで `let`・`let mut` 束縛した 64 KiB 以下の非空配列・リストリテラルがスコープ外へ脱出しヒープ昇格する箇所に警告 `W1015`（`new ` 挿入の `likely` 修正案付き）を報告 |
| `--warn untrusted-extern` | オフ | ルートパッケージで宣言・使用されている `@trusted` 未付与の `extern` 関数に警告 `W1010` を報告 |
| `--warn unwrap` | オフ | ルートパッケージ内の `Maybe.get`・`Result.get`・`Result.err` の使用箇所に警告 `W1011` を報告 |
| `--report parallel\|specialization\|fusion\|budgets` | オフ | `check` 専用。検査の通過後に、指定した 1 種類のレポートを標準出力へ出力する。`parallel` は `Parallel` への置換提案とコールバック純粋性判定、`specialization` はクロージャ呼び出しのまま残るコールバック、`fusion` はストリーム融合されずに中間のコレクションが残ったプロデューサ、`budgets` は最適化パスが固定の上限に達した箇所（指定は 1 回だけで、`--contracts prove` とは併用不可。[並列化と最適化のレポート](./cli.md#並列化と最適化のレポート--report)） |
| `--contracts off\|check\|test\|prove` | `build` は `off`、`run` / `test` / `script` は `check` | 動的コントラクト `@requires`・`@ensures` の扱い。`off` は検査省略、`check` は実行時トラップ、`test` はプロパティテスト自動生成（`test` 専用）、`prove` は SMT 証明後に `check` として継続（`check` では `prove` のみ指定可）。静的リファインメントコントラクト `@refines`・`@returns` はすべてのモードでコンパイル時のみ検証され実行時コードを生成しない |
| `--prove-timeout SECONDS` | `10` | `prove` および `--contracts prove` における 1 検証あたりのソルバー制限時間（1〜3,600 秒） |
| `--function NAME` | 全関数 | `prove` および `--contracts prove` で証明対象を `Module.name` に限定（複数回指定可。ジェネリック関数名を指定すると全単相化インスタンスが対象になり、未インスタンス化の宣言は依存パッケージ内でも `unsupported` / `E1034` として報告される） |
| `-g`, `--debug-info` | オフ | `build`・`run`・`test`（単一 `--index` と `-o` 併用時）でソースレベル DWARF デバッグ情報を生成（Windows MSVC リンカ使用時は CodeView と `.pdb` / natvis も出力） |
| `--debug-output` | オフ | `build`・`run` で WebAssembly モジュールの `Debug.print` / `Debug.trace` 用ホスト import を有効化（ネイティブは常時出力） |
| `--trap-info` | `run` はオン、`build` はオフ | トラップ発生箇所のソース位置保持と `<output>.trap.json` の出力を有効化 |
| `--trap-mode return` | オフ | ネイティブの `object`・`llvm`・`header`・`shared`・`bitcode` および `bindings-cs`・`bindings-py`・`bindings-cpp`・`bindings-swift` で、プロセス終了の代わりにトラップ状態を返す `tsuzuri_try_<name>` を追加 |
| `--overflow-report` | `test` はオン、`build` / `run` はオフ | 範囲証明で非飽和と示せない整数演算の折り返しを実行時に検出・報告 |
| `--allow-overflow` | オフ | `test` 専用（`-g` 除く）。整数折り返しを検出してもテストを失敗にせず警告のみ報告 |

### リンク・アロケータ・キャッシュ・スタック・WebAssembly

| フラグ | 既定値 | 対象コマンドと動作 |
| --- | --- | --- |
| `--link PATH` | なし | ホスト側のオブジェクトファイルまたは静的ライブラリをリンク（繰り返し可、`[native]` と合算で最大 256 個） |
| `-l NAME` | なし | システムライブラリを名前指定でリンク（例: `-l sqlite3`。繰り返し可） |
| `-L DIR` | なし | `-l` のライブラリ探索ディレクトリを追加（繰り返し可） |
| `--framework NAME` | なし | macOS の framework を名前指定でリンク（例: `--framework AppKit`。繰り返し可。macOS 以外のターゲットでは `E2000`） |
| `-F DIR` | なし | macOS の framework の探索ディレクトリを追加（繰り返し可） |
| `--rpath PATH` | なし | macOS の実行時探索パス（`LC_RPATH`）を追加（例: `--rpath @executable_path/../Frameworks`。繰り返し可） |
| `--allocator system\|host\|counting\|small` | `system` | ヒープアロケータの選択。`host` はホスト提供関数、`counting` は確保統計計測（`run`・`test` でも指定可）、`small` はネイティブ 64-bit 向けスレッドローカルサイズクラスアロケータ |
| `--freestanding` | オフ | C 標準ライブラリ非依存のネイティブ `object`・`llvm`・`header` 出力（`--allocator host` 必須） |
| `--no-cache` | キャッシュ有効 | `build`・`run`・`script`・`repl` でキャッシュの読み書きと事前ビルド済みランタイムの利用を無効化（`path` 依存の `.tzlib` はパッケージストアに展開せずメモリ上で読む） |
| `--no-server` | サーバー利用 | `check`・`build` で稼働中の `tsuzuri serve` に委譲せず自プロセスで直接実行 |
| `--wasm-feature NAME` | オフ | `build` 専用。`simd128`・`threads`・`jspi`・`webgpu`・`net`・`tail-call` を個別に有効化（異なる機能名で複数指定可） |
| `--wasm-host wasi` | オフ | `build --target wasm32`（`wasm` / `object`）で標準入出力と OS API を WASI preview1 import へ接続 |
| `--wasm-max-memory SIZE` | `16MiB` | WebAssembly の線形メモリ上限（64 KiB 単位。`wasm32` は最大 `4GiB - 64KiB`、`wasm64` は最大 `16GiB`） |
| `--wasm-stack-size SIZE` | `1MiB` | WebAssembly リンク出力・テスト時のメインスタックサイズ（16 バイト倍数かつ `64KiB` 以上） |
| `--stack-size SIZE` | `256MiB` | `build`・`run` のネイティブ実行ファイル（`--emit exe`・`app`）専用。メインスレッドが予約するスタックのアドレス空間（`1MiB` 以上 `512MiB` 以下の 64 KiB の倍数。[ネイティブのスタック予約サイズ](#ネイティブのスタック予約サイズ--stack-size--tzroutine-stack-size)） |
| `--tzroutine-stack-size SIZE` | `8MiB` | `build`・`run` のネイティブ実行ファイル専用。静的な上限が求まらない tzroutine（再帰や間接呼び出しを含むもの）のスタックサイズ（`1MiB` 以上 `1GiB` 以下の 64 KiB の倍数。上限が求まる tzroutine の 48 KiB・128 KiB のスタックは変わらない） |

### サブコマンド固有フラグ一覧

テスト・ベンチマーク・パッケージ・知識グラフ・バインディング生成などのサブコマンド専用フラグは次のとおりです。

| サブコマンド | フラグ | 意味 |
| --- | --- | --- |
| `test` / `bench` | `--list` | テストやベンチマークを実行せず番号・モジュール・名前を一覧表示 |
| `test` / `bench` | `--filter TEXT` | `モジュール.名前` に `TEXT` を含む項目のみを実行 |
| `test` / `bench` | `--index N` | `--list` の番号 `N` のみを実行（複数指定可。`test -g -o PATH` では単一指定） |
| `test` | `--coverage PATH` | 成功したネイティブテストの行・関数カバレッジを LCOV 形式で `PATH` に出力（ブロック内の早期終了文以降や標準 `Maybe`/`Result` 継続も別リージョンとして計数） |
| `test` | `--seed N` | プロパティテスト（`Gen.for_all`）の 64-bit 乱数シードを指定 |
| `test` | `--affected BASE` | `BASE` からの変更が影響するテストのみを知識グラフで選別して実行 |
| `test` | `--doc` | ソース内の `test` 宣言ではなく `///` 内のドキュメントコード例を検証 |
| `bench` | `--samples N` | 計測サンプル数を指定（1〜1,000、既定 `11`） |
| `bench` | `--allocs` | 時間計測後に counting ランナーで 1 反復あたりの確保回数とバイト数を計測 |
| `fmt` | `--check` | ファイルを書き換えず未整形ファイルの有無を検査（差分があれば終了コード `1`） |
| `new` | `--namespace NAME` | 生成する `Tsuzuri.toml` と `Main.tz` の名前空間を指定 |
| `new` | `--no-agent-files` | `AGENTS.md` と `llms.txt` の生成を省略 |
| `repl` | `--timeout SECONDS` | 1 評価あたりの実行時間上限（0 は無制限、既定 `10`、最大 `3600`） |
| `serve` | `--idle-timeout SECONDS` | 無通信時にサーバーを自動停止する秒数（1〜86,400、既定 `1800`） |
| `serve` | `--status` / `--stop` | 指定ディレクトリの常駐ビルドサーバーの状態 JSON 取得、または停止要求 |
| `publish` | `--git URL`, `--rev COMMIT` | 公開対象の Git リポジトリ URL と 40 桁（SHA-1）または 64 桁（SHA-256）のコミットハッシュを指定 |
| `publish` | `--tzlib-url URL` | `git`・`rev` の代わりに、`.tzlib` を置く URL（`https://` か `file:///`、最後の要素が `.tzlib` で終わる名前）を持つ index の項目を出力（URL の誤りは `E2000` `invalid_publish_tzlib_url`、`--git`・`--rev` との併用は `E2000`）。入力はパッケージのディレクトリかその `.tzlib` で、URL のファイルは取得しない（[`.tzlib` として公開する](../modules/packages.md#tzlib-として公開する--tzlib-url)） |
| `publish` | `--tzlib FILE` | `--tzlib-url` と併用し、`FILE` の `.tzlib` の内容のハッシュが入力のディレクトリと一致することを確認（不一致は `E2007` `published_package_mismatch`） |
| `notarize` | `--keychain-profile NAME` | 必須（1 回だけ）。`xcrun notarytool store-credentials` で作ったキーチェーンのプロファイル名。`notarytool` に名前だけを渡し、秘密は受け取らない（[公証](./macos-app-bundle.md#公証tsuzuri-notarize)） |
| `doc` | `--target TARGET` | 指定したターゲット（`native`・`wasm32`・`wasm64`・トリプル）のソースと宣言のみを出力（省略時はホスト） |
| `api-diff` | `--target TARGET` | 指定したターゲットだけを比較（省略時はターゲット依存プロジェクトで全 7 プロファイルを比較） |
| `api-diff` | `--effective` | 依存解決・型検査し、エイリアス展開後・引数規約補完後・`pure` / `io` 呼び出し段階・実効所有権コントラクト 4 項目を含む実効 API を比較 |
| `find` / `kg find` | `--project DIR` | 標準ライブラリに加えて `DIR` のプロジェクト宣言も検索（`find` 専用） |
| `find` / `kg find` | `--module NAME`, `--limit N` | 対象モジュール名の絞り込みと表示上限（1〜100、既定 `20`） |
| `find` / `kg find` | `--result TYPE`, `--takes TYPE` | 戻り値型（1 回）および引数に含まれる型（複数回可）による検索（`pure (...)` / `io (...)` の `pure <: 通常 <: io` 変性照合に対応） |
| `explain` | `--catalog` | 登録されている全診断 `kind` の一覧を出力 |
| `guide` | `--level 0\|1`, `--topic NAME`, `--list` | AI ガイドの詳細度、単一トピック抽出、トピック一覧表示 |
| `guide` | `--agents [DIR]`, `--llms-txt [DIR]` | `DIR` のマニフェストから `AGENTS.md` / `llms.txt` 相当の本文を標準出力へ生成 |
| `fix` | `--applicability certain\|likely\|maybe` | 自動適用する修正案の確度閾値（既定 `certain`、`maybe` は `--dry-run` 必須） |
| `fix` | `--dry-run` | ファイルを書き換えず統一差分（unified diff）または計画のみを出力 |
| `bindgen` | `--include-dir DIR` | Clang のヘッダー探索パスを追加（繰り返し可） |
| `bindgen` | `--winmd FILE` | C ヘッダーの代わりに Win32 のメタデータ（`.winmd`）から生成する（`--api` と `-o DIR` が必須） |
| `bindgen` | `--objc` | C ヘッダーの代わりに macOS SDK の framework のヘッダーから Objective-C の宣言を生成する（macOS のホストだけ。`--framework`・`--api`・`-o DIR` が必須、`-F DIR` で framework の探索ディレクトリを追加）。[Objective-C のヘッダーからの自動生成](./native-interop.md#objective-c-のヘッダーからの自動生成) |
| `bindgen` | `--api LIST` | `--winmd`・`--objc` で生成する API の一覧のファイル（1 行に 1 項目） |
| `bindgen` | `--min-version X.Y` | `--objc` の弱い import（`@weak`）の判定と Clang のターゲットに使う macOS の最低の版（12.0 以上。既定は `MACOSX_DEPLOYMENT_TARGET`、無ければ `12.0`） |
| `bindgen` | `--buffer F:P:L` | C 関数 `F` のポインタ引数 `P` と直後の長さ引数 `L` を `ref [T]` に統合（繰り返し可） |
| `bindgen` | `--consume F:P` | C 関数 `F` のオペークハンドル引数 `P` を借用ではなく所有権ムーブに変更し、生成する `extern def` へ `@consumes(...)` を自動付与（繰り返し可） |
| `bindgen` | `--nonnull F:T` | C 関数 `F` の引数または `return` を `Maybe` ではなく非 Null 型として生成（繰り返し可） |
| `mcp` | `--root DIR`, `--kg-dir DIR` | MCP サーバーのプロジェクトルートと知識グラフ読み込み先ディレクトリを指定 |
| `check` / `build` / `run` / `test` | `--kg`, `--no-kg`, `--kg-dir DIR` | 単一ファイルでの知識グラフ強制出力（ターゲットごとにキャッシュが分かれるプロジェクトの、ホストと違うターゲットの `check` でも書く）、出力抑止、出力先ディレクトリの変更 |
| `kg` サブコマンド | `--force`, `--std`, `--nodes`, `--edges`, `--facts`, `--no-refresh`, `--path PATH`, `--budget N`, `--depth N`, `--rel R`, `--git REV`, `--from PATH`, `--to PATH`, `--format mermaid\|dot`, `--max-nodes N` | 知識グラフの再構築・標準ライブラリ対象指定・エクスポート種別・自動更新抑止・照会予算・探索深さ・辺種別・影響比較元と先・図表形式と最大ノード数（詳細は [知識グラフ](./knowledge-graph.md)・[図表の自動生成](./diagrams.md) 参照） |

## 出力種別（`--emit`）と最適化の詳細

### `--emit` の 20 種別と制約

- **`exe` / `wasm`**: ネイティブ実行ファイル（`--target native` または `TRIPLE`）および WebAssembly モジュール（`wasm32` / `wasm64`）。逆の組み合わせは `E2000` で拒否されます。
- **`object` / `llvm` / `header`**: C/C++ ホスト等とリンクするオブジェクトファイル（`.o` / `.obj`）、LLVM IR テキスト（`.ll`）、および `export def` の C プロトタイプ宣言ヘッダー（`.h`）です。`--emit llvm` の IR は、先頭にビルド対象の `target datalayout` を持ち、`target triple` を持ちません。この IR を Clang に渡すときは、ビルドと同じターゲットを Clang の `--target` で指定します。
- **`shared` / `bindings-cs` / `bindings-py` / `bindings-cpp` / `bindings-swift`**: ネイティブ共有ライブラリ（macOS は `.dylib`、Linux は `.so`、Windows は `.dll` とインポートライブラリ `<stem>.lib`）と、それを呼び出す C#（`.cs`）・Python `ctypes` + DLPack ゼロコピーテンソル（`.py`）・C++20（`.hpp`）・Swift（`.swift`、Swift 6.1+ コンパイラで言語モード 5・6 対応。`--emit header` の `.h` を `-import-objc-header` または Clang module map で併用）の型付きバインディングを生成します（[ネイティブ連携と C ABI](./native-interop.md) 参照）。
- **`bindings-js`**: `--target wasm32` 専用の JavaScript モジュール（`<name>.mjs`）および TypeScript 型宣言（`<name>.d.mts`）を生成します（[WebAssembly 出力](./webassembly.md) 参照）。
- **`bitcode`**: ホスト側の C/C++ コードと同一バージョンの Clang で `-flto=thin` リンクし、小さな公開関数を呼び出し元へインライン化するための ThinLTO ビットコード（`.bc`）を出力します（Windows と `wasm64` を除くネイティブおよび `wasm32` に対応）。
- **`wgsl` / `wgsl-relaxed` / `spirv` / `spirv-relaxed`**: 単一の `export` カーネル関数から WebGPU 用 WGSL シェーダーまたは Vulkan 用 SPIR-V バイナリを生成します（実験的機能。`-O`・`--target`・`--cpu`・`-g` 等とは併用不可）。
- **`app`**: macOS アプリケーションバンドル `Name.app` を生成します。macOS ホストかつ Apple ターゲット専用（他環境では `E2000`）であり、ルートの `Tsuzuri.toml` に `[macos] bundle_id` が必須です。内部の実行バイナリは同一オプションの `exe` と同一であり、内側から順に署名（既定は ad-hoc、`[macos]` の `sign_identity`・`entitlements`・`hardened_runtime`・`timestamp` で Developer ID など）を行い、`-g` 併用時は隣に `Name.app.dSYM` を出力します（[macOS アプリケーションバンドル](./macos-app-bundle.md) 参照）。
- **`tzlib`**: `Tsuzuri.toml` を持つパッケージ（`Main.tz` は不要）を `test` と同じ読み込みで検査し、マニフェストと `.tz`・`.tt`・`.tc` のソース（および format 2 の決定論的な事前解析 AST・到達要約セクション）を収めた単一ファイルのパッケージ `<name>.tzlib` を出力します（依存パッケージの中身は入りません）。`-o` は拡張子 `.tzlib` が必須（ほかは `E2000` `output_extension_invalid`）で、省略時はパッケージのディレクトリに書きます。改行を LF にそろえて格納するので、どのホストでも同じバイト列になります。どのターゲットのビルドも読むソースなので、`--target`・`-O0`〜`-O3`・`-Os`・`-Oz`・`--cpu`・`--backend`・`--lto`・`-g`・`--debug-output`・`--debug-map`・`--strip`・`--trap-info`・`--trap-mode`・`--overflow-report`・`--allocator`・`--freestanding`・`--subsystem`・`--cet-compat`・`--cf-guard`・`--wasm-*`・`--stack-size`・`--tzroutine-stack-size`・`--emit-relocs`・`--profile-*`・`--bolt-use`・リンク入力とは併用できません（`E2000`）。`--deny-warnings`・`--warn`・`--json`・`--no-cache`・`--no-server`・`--kg`・`--no-kg`・`--kg-dir` は使えます。`[native]` を持つパッケージ、ディレクトリを指す path 依存と git 依存を持つパッケージは書き出せません（[単一ファイルのパッケージ（`.tzlib`）](../modules/packages.md#単一ファイルのパッケージtzlib) 参照）。
- **`tzmod`**: パッケージディレクトリまたは `.tzlib`（`Main.tz` は不要）の全単相関数を指定した `--target`・`-O0`〜`-O3`・`-Os`・`-Oz`・`--cpu`・`--backend llvm|fast`・`--lto full|thin` で事前コンパイルし、ターゲット別の CGU サイドカー `<name>.tzmod` を出力します。`-o` 指定時は `.tzmod` 拡張子が必須（`E2000`）で、省略時はパッケージディレクトリ（または `.tzlib` と同ディレクトリ）に `<name>.tzmod` を出力します。実行ファイル専用の `-g`・`--debug-info`・`--debug-map`・`--strip`・`--profile-*`・`--bolt-use`・`--subsystem`・`--trap-*`・`--freestanding`・`--allocator`・`--stack-size`・`--tzroutine-stack-size`・リンク入力群とは併用できません（`E2000`）。`[native]`・ディレクトリ `path` 依存・`git` 依存を持つパッケージは書き出せません（[事前コンパイル済みモジュールサイドカー（`.tzmod`）](../modules/packages.md#事前コンパイル済みモジュールサイドカーtzmod) 参照）。
- **`tzapi`**: `Tsuzuri.toml` を持つパッケージディレクトリ（`Main.tz` は不要）を検査し、`private` 宣言・`test`・`bench`・非 `@inlinable` 単相公開関数本体・`@opaque` 型のフィールド／バリアントを除去したクローズド配布インターフェースコンテナ `<name>.tzapi` を出力します（公開ジェネリック関数・公開 `const def`・`.tc` ビルダー操作に `@inlinable` が欠落している場合は `E1011`）。`-o` 指定時は `.tzapi` 拡張子が必須（`E2000`）で、`--target`（および診断・キャッシュ・知識グラフ系オプション）のみ併用できます。最適化レベルやコード生成オプションとの併用は `E2000` です（[クローズド配布パッケージ（`.tzapi`）](../modules/packages.md#クローズド配布パッケージtzapi) 参照）。

### 最適化レベルとサイズ削減

どの最適化レベル（`-O0`〜`-O3`、`-Os`、`-Oz`）を選んでも、整数の折り返し・丸め・NaN・符号付きゼロ・トラップ発生条件は厳密に一致します。

```tsuzuri run=42
def affine :: i64 -> i64 -> i64 -> i64 = \a x b ->
    a * x + b

affine 4 9 6
```

成果物サイズを小さくしたい場合は次のオプションを組み合わせます。

1. **`-Os` / `-Oz`（`build`・`run`）**: Clang バックエンドにサイズ優先最適化を指示し、ネイティブのクロージャ呼び出しアダプターに付与される強制インライン属性（`alwaysinline`）を解除して LLVM のサイズ判断に委ねます。
2. **`--strip`（ネイティブ `--emit exe` の `build`）**: リンカに `-Wl,-x` を渡してローカルシンボルを除去します。グローバルシンボルや `--trap-info` の位置表、macOS のコード署名は維持されます（`-g` とは併用不可）。
3. **`--wasm-opt`（`--target wasm32 --emit wasm` の `build`）**: リンク済み `.wasm` に対して Binaryen の `wasm-opt -Oz` を実行します。Binaryen は同梱されないため、明示指定時に見つからない場合や失敗した場合は無言でスキップせず `E2002` で停止します。

### プロファイル誘導最適化（PGO）と Linux BOLT リンク後最適化

`--profile-generate DIR` と `--profile-use PATH` を使うと、実ワークロードの分岐頻度に基づいた最適化を行えます（macOS・Linux・Windows MSVC ホストのネイティブ `exe`・`object` および `wasm32` の `wasm`、`--lto full`・`--lto thin` の双方が対象。同梱ランチャー `tsuzuri-clang` ではなくシステム LLVM の `clang` を `TSUZURI_CLANG` に指定する必要があり、Windows MSVC では `clang_rt.profile` と `llvm-profdata` が必須です。Windows MinGW やクロスビルド `--target` は `E2000`、不足ツールは `E2002` となります）。

```sh
tsuzuri build app -o app.gen --profile-generate target/prof
./app.gen
tsuzuri build app -o app --profile-use target/prof
```

- `target/prof` ディレクトリを `--profile-use` に渡すと、Clang と同一ツールチェーンの `llvm-profdata`（または `TSUZURI_LLVM_PROFDATA`）で `.profraw` 群を決定的にマージしてから最適化し、マージ結果の SHA-256 もビルドキャッシュキー（`--lto thin` 併用時は `units/` および `thinlto/` キャッシュキーを含む）に反映します。
- 訓練時と使用時は同じコンパイラ・同じソース・同じ Clang・同じビルドオプション（`--lto full` / `--lto thin` を含む）を揃えます。関数構造が変化してプロファイルと一致しない関数がある場合は警告 `W2001` で通知し、当該関数のみプロファイルなしで最適化します。
- `wasm32` モジュールではファイル出力ランタイムを持たないため、`--profile-generate DIR` が `<output>.profile.mjs` を隣に生成します。Node.js ホストでワークロード実行後に `writeProfile(instance)` を呼ぶと `.profraw` が書き出されます。
- カウンター更新は非アトミック（`-fprofile-update=single` 相当）であるため、マルチスレッド実行時はカウントが少なく記録される場合があります（`--wasm-feature threads` とは併用不可）。ワークロードによってはコード配置の変化で逆に遅くなる場合もあるため、導入時は必ず実測で前後を比較してください。

さらに Linux ELF ネイティブ実行ファイル（`x86_64-unknown-linux-gnu`・`aarch64-unknown-linux-gnu`・`x86_64-unknown-linux-musl`・`aarch64-unknown-linux-musl` の `build --emit exe` および `run`）では、LLVM BOLT による**リンク後最適化（Post-Link Optimization）**として `--emit-relocs` と `--bolt-use PATH` を利用できます。

```sh
tsuzuri build app -o app.relocs --profile-use target/prof --emit-relocs
perf record -e cycles:u -j any,u -o perf.data -- ./app.relocs
perf2bolt -p perf.data -o app.fdata ./app.relocs
tsuzuri build app -o app --profile-use target/prof --bolt-use app.fdata
```

- **`--emit-relocs`**: Clang のリンク呼び出しに `-Wl,--emit-relocs` を渡し、外部の `perf2bolt` や `llvm-bolt` がバイナリを再配置できる ELF リロケーション情報を残します。
- **`--bolt-use PATH`**: `-Wl,--emit-relocs` 付きでリンクした直後に、`TSUZURI_LLVM_BOLT`（未設定時は Clang の隣 → 同一ツールチェーン → `PATH` の `llvm-bolt`）を起動し、`-data=<staged.fdata> -reorder-blocks=ext-tsp -reorder-functions=cdsort -split-functions -split-all-cold -icf=1`（`-g` 併用時は `-update-debug-sections` も追加）で基本ブロック配置・関数順序・ホット／コールド分割・同一コード畳み込みを適用して出力バイナリをアトミックに置換します。
- **キャッシュと検証規則**: `--profile-use` および `--lto thin` と併用でき、`--emit-relocs` の有無・`.fdata` の SHA-256・`llvm-bolt` のツール識別情報がビルドキャッシュキーに含まれます。非 Linux ターゲット・WebAssembly・`exe` 以外の `--emit`・`--backend fast`・`build`/`run` 以外のコマンド・空または通常ファイルでないプロファイルは `E2000`（プロファイル読み取り失敗は `E2001`）、`llvm-bolt` が見つからない場合や失敗した場合は既存の出力を壊さず `E2002` で停止します。言語の意味論・数値精度・トラップ動作は一切変化しません。

### 高速デバッグバックエンド（`--backend fast`）

`--backend fast` は、開発中の編集・ビルド・テストサイクルの待ち時間を短縮するため、`-O0` の LLVM IR を外部の Clang に渡さずコンパイラ内部で直接オブジェクトへ変換するバックエンドです（コンパイラ自体を `cargo build --release --features fast-backend` でビルドした全 5 ホスト（macOS Arm64 / Linux x64・Arm64 / Windows x64・Arm64）で利用可能。`--backend` 未指定の適格な `-O0` ビルドでは自動選択されます）。

- **対応範囲**: 最適化レベルは `-O0` のみ。ターゲットはホスト機の `native`（`--emit exe|object`、`run`、`test`）および `wasm32`（`build` の `--emit wasm|object`）です。Windows では `-g` と、`--trap-mode return` を付けた `--emit object` は `E2000` であり、Windows Arm64 でアンワインド表を要する `Domain.run` 使用プログラムに `--backend fast` を明示すると `E2002`（未指定時は自動的に `llvm` へフォールバック）となります。
- **セマンティクスとデバッグ情報**: フロントエンドおよび LLVM IR 生成段階は既定の `llvm` バックエンドと完全に共通であるため、数値演算・所有権・Drop 順序・トラップ報告は一致します。ネイティブ（Windows を除く）で `-g` を併用すると関数名とソース行番号の DWARF が出力され、ブレークポイント設定やバックトレース表示が可能です（ローカル変数や型の DWARF が必要な場合は `--backend llvm` を使用します）。
- **末尾呼び出し**: ネイティブの内部リンケージ関数間における保証された相互末尾呼び出し（`musttail`）は Cranelift の `return_call` へ翻訳され、`-O0` でもスタックを消費しません。

### アロケータ選択と `--freestanding`

`--allocator` は生成コードのヒープ管理方式を切り替えます。

- **`system`（既定）**: ネイティブでは C 標準ライブラリの `malloc` / `free` / `realloc`、WebAssembly では組み込み線形メモリアロケータを使用します。
- **`host`**: ホスト側が定義する `tsuzuri_host_alloc`・`tsuzuri_host_free`・`tsuzuri_host_realloc`（WebAssembly では `tsuzuri_heap` モジュールの import）を呼び出します。`--emit exe`・`shared`・`--trap-mode return`・`--wasm-feature threads` とは併用できません。
- **`counting`**: 確保回数・解放回数・現在バイト数・ピークバイト数を記録し、標準モジュール `Alloc` や C ABI の `tsuzuri_alloc_stats` から参照できるようにします（`test` では `Alloc` を使うテストで自動有効化されます）。
- **`small`**: ネイティブ 64-bit ターゲット（`build` 専用）では、512 バイト以下の小規模確保を 16 バイトステップ・32 区分のスレッドローカルサイズクラスから高速に割り当て、それを超えるブロックのみ `malloc` に委譲します。`-O1`〜`-O3` の非クロージャ確保経路では、スレッドローカルキャッシュのフリーリスト先頭を直接参照する高速パス（`@tz.alloc.fast`）をインライン展開し、キャッシュ枯渇時・512 バイト超過時のみ `cold noinline` の低速パスへ分岐します。これにより、コンパイル時定数サイズのサイズクラス計算は定数オフセット参照へ畳み込まれ、同一関数内の連続確保では TLS アドレス解決（`@llvm.threadlocal.address`）が 1 回へ共通部分式除去（CSE）されます。一方、クロージャ環境・ホスト ABI 経路・`-O0`・`-Os`・`-Oz` では未使用確保除去とコードサイズ抑制のため非インラインの `@tz.alloc` を維持し、`tzroutine` のスレッド移動が起きうるプログラムでは自動で非インライン化されます（詳細は [メモリレイアウトとアロケータ](../ownership/memory-layout.md) を参照）。

`--freestanding` は C 標準ライブラリを必要としない組み込み・カーネル・ホスト統合向けのネイティブ `object`・`llvm`・`header` 出力モードです。`--allocator host` の併用が必須であり、標準入出力・OS API・`Net`・tzroutine・`Parallel`・`Debug` に到達するコードは `E2000` で拒否されます。生成コードが参照する外部関数は、freestanding な C 環境が提供する `memcpy`・`memmove`・`memset`・`memcmp`（Linux では LLVM が結果を 0 との等否だけに使う `memcmp` を同義の `bcmp` に、Apple ターゲットではゼロ埋めを `bzero` / x86-64 の `__bzero` に置き換えることがあります。また Windows でトラップを持つコードは `RaiseFailFastException` を参照します）だけです。

### ネイティブのスタック予約サイズ（`--stack-size`・`--tzroutine-stack-size`）

ネイティブの実行ファイル（`build --emit exe`・`build --emit app`・`run`）では、メインスレッドのスタックとして既定で 256 MiB のアドレス空間が予約されます。物理メモリが割り当てられるのは、予約したアドレス空間のうちプログラムが使ったページだけです。そのため、再帰の浅いプログラムのメモリ使用量は、予約サイズを変えても増えません（macOS arm64 で、定数だけが違う 8 個の小さいプログラムを予約 8 MiB と 256 MiB でビルドして計測すると、最大 RSS の分布は同じでした）。1 回の呼び出しが 128 バイトを使う非末尾再帰は、深さ 1,000,000 で約 122 MiB を使うので、既定の予約に収まります。

予約サイズは、次のオプションか、プロジェクトルートの `Tsuzuri.toml` の [`[stack]` セクション](../modules/packages.md#ターゲット別ビルド設定セクションwasmstacknativewindowsmacos)で変更します。両方を指定したときは、コマンドラインの指定が優先されます。

| オプション | `[stack]` のキー | 対象 | 既定値 | 指定できる範囲 |
| --- | --- | --- | --- | --- |
| `--stack-size SIZE` | `main` | メインスレッドのスタック | 256 MiB | 1 MiB 以上 512 MiB 以下 |
| `--tzroutine-stack-size SIZE` | `tzroutine` | 静的な上限が求まらない tzroutine（再帰や間接呼び出しを含むもの。[tzroutine](../concurrency/tzroutine.md#スケジューラとスタック管理) の `Class 2`）のスタック | 8 MiB | 1 MiB 以上 1 GiB 以下 |

```sh
tsuzuri build app -o app --stack-size 512MiB --tzroutine-stack-size 16MiB
```

`SIZE` はバイト数、または `KiB`・`MiB`・`GiB` を付けた整数（`--wasm-stack-size` と同じ書き方）で、64 KiB の倍数を指定します。2 つのオプションは、`build` と `run` で作るネイティブの実行ファイルにだけ指定できます。ほかのサブコマンド、WebAssembly ターゲット、`--emit object` などの実行ファイル以外の出力、範囲外の値、同じオプションの重複は `E2000` です。

静的な上限が求まる tzroutine のスタック（48 KiB と 128 KiB）は、`--tzroutine-stack-size` を指定しても変わりません。実行時の環境変数 `TSUZURI_TZROUTINE_STACK_KIB` は、すべての tzroutine のスタックを指定した大きさにします。終了した tzroutine のスタックは空きリストへ戻り、POSIX では全体の空きリストへ移るときに、上端の 16 KiB を除く使用済みページが OS へ返されます。

メインスレッドの予約は、OS ごとに次の方法で行われます。

| OS | 方法 | 補足 |
| --- | --- | --- |
| macOS | 実行ファイルにサイズが記録される。Apple のリンカには `-stack_size` が渡される。同梱ツールチェーンのリンカはこのオプションを実装していないため、リンクのあとに同梱の `tsuzuri-clang` によって同じサイズが実行ファイルへ書き込まれる | `ulimit -s` の値に関係なく、記録したサイズになる。上限の 512 MiB は、Apple のリンカが arm64 の実行ファイルに受け付ける最大値 |
| Windows | リンカに `/STACK`（MinGW 系のリンカでは `--stack`）が渡され、実行ファイルにサイズが記録される | サイズを指定せずに作られたスレッドも同じサイズを予約する。コミットされるのは使ったページだけ |
| Linux | スタック枯渇を自分で報告するプログラム（直接の呼び出しで再帰するプログラム、大きいローカルの値を持つプログラム、tzroutine を使うプログラム）の起動時に、スタックのソフトリミット（`RLIMIT_STACK`）が `SIZE` まで引き上げられる | 実行ファイルにスタックの大きさを記録する場所がないため、ランタイムが起動時に変更する（性質は次の「既知の制限」を参照） |

スタック予約には、次の既知の制限があります。

- **止まらない再帰の報告が遅くなる**: 止まらない再帰は、予約を使い切ってから `trap: stack overflow` になります。既定では、約 256 MiB の物理メモリを使ったあとです。使えるメモリの上限が予約サイズより小さい環境（メモリを制限したコンテナなど）では、報告の前に OS がプロセスを終了させることがあるので、`--stack-size` を上限より小さくしてください。
- **使ったページはプロセスの終了まで残る**: メインスレッドが一度使ったスタックのページは、再帰から戻ったあともプロセスが終わるまで割り当てられたままです。
- **`tsuzuri test` と `tsuzuri bench` には適用されない**: この 2 つのコマンドが作る実行ファイルのメインスレッドには予約が適用されず、OS の既定のスタックが使われます（tzroutine のスタックの既定値は同じ 8 MiB です）。
- **Linux ではソフトリミットが変更される**: 引き上げには次の性質があります。
  - ソフトリミットが `SIZE` 以上のとき（`ulimit -s unlimited` を含む）は変更されません。Linux の `--stack-size` は下限の指定で、環境のソフトリミットより小さいスタックにはなりません。ハードリミットが `SIZE` より小さいときは、ハードリミットまで引き上げられます。
  - 引き上げたソフトリミットは、そのプログラムが起動する子プロセスに引き継がれます。
  - カーネルは、メモリ領域の配置をプロセスの起動時（引き上げの前）のソフトリミットで決めます。そのため、スタックの下方に別のマッピングが近いと、`SIZE` に達する前にスタックの拡張が拒否されることがあります。起動時のソフトリミットの大きさまでは必ず拡張できます。拒否された場合も `trap: stack overflow` として報告されます。大きいスタックが必ず必要なプログラムは、起動する側で `ulimit -s` を上げてから実行してください。
  - スタック枯渇の報告機構を持たないプログラム（直接の呼び出しで再帰せず、大きいローカルの値も tzroutine も持たないプログラム）では、ソフトリミットは変更されません。
- **再帰する tzroutine を大量に起動するとページテーブルが増える**: 再帰する tzroutine のスタックを大きくしても最大 RSS は変わりませんが、スタックどうしのアドレスが離れるので、ページテーブルの分の物理メモリが増えます（macOS arm64 で同時に生きる 2,000 個の再帰する tzroutine を計測すると、1 MiB を 8 MiB にしたときの増加は 1 個あたり約 3.5 KiB でした）。再帰する tzroutine を大量に起動し、深い再帰が不要なプログラムは、`--tzroutine-stack-size 1MiB` で以前の大きさに戻せます。Linux の `vm.overcommit_memory=2`（厳密なコミット計上）では、tzroutine のスタックの全体がコミット量に計上されるので、再帰する tzroutine を大量に起動するプログラムは `--tzroutine-stack-size` を小さくしてください。

## 環境変数リファレンス

### `tsuzuri --help` が定義する 23 の環境変数

コンパイラが直接参照するツールチェーン・並列度・知識グラフ・パッケージ取得・内部コード生成の環境変数は次の 23 個です。

| 環境変数 | 既定値 | 役割と解決規則 |
| --- | --- | --- |
| `TSUZURI_THREADS` | 利用可能コア数（最大 `8`） | コンパイラ自身の構文解析・型検査・所有権検査の並列スレッド数上限、およびコード生成ユニット・未キャッシュのランタイムオブジェクト（`numeric`・C ランタイム・`report` 等）の Clang 同時起動上限（`1`〜`32` の整数）。`1` でシングルスレッド・直列実行。範囲外や非整数は `E2000`（終了コード `2`）。出力・生成物・診断順序はスレッド数に依存しない |
| `TSUZURI_CLANG` | `clang`（配布物は `tsuzuri-clang`） | ネイティブコンパイル・リンク、WASM オブジェクト生成、`bindgen` のヘッダー解析に使用する Clang（LLVM 17 以降）。`bindgen --objc` は、未設定なら `xcrun --find clang`（SDK と組の Command Line Tools か Xcode の Clang）を使う |
| `TSUZURI_WASM_LD` | `wasm-ld` | WebAssembly モジュールのリンクに使用する LLD |
| `TSUZURI_LLVM_LINK` | `llvm-link` | macOS の C ランタイム込みデバッグオブジェクトおよび `--emit bitcode` の IR 結合に使用する `llvm-link`（`bitcode` では Clang と同一ディレクトリも探索） |
| `TSUZURI_DSYMUTIL` | `dsymutil` | macOS の `-g` ビルドで `<output>.dwarf` を生成するデバッグシンボルリンカ（`--debug-map` が `.dwarf` を省略するビルドでは実行されない。macOS の `run -g -O0` ではトラップのバックトレースを解決するときだけ実行される） |
| `TSUZURI_WASM_OPT` | `wasm-opt` | `--wasm-opt` 指定時に起動する Binaryen の実行ファイルパス（この変数を設定しただけでは実行されない） |
| `TSUZURI_RC` | 同梱ツールチェーンの `zig rc`、Clang の隣か `PATH` の `llvm-rc`、`PATH` の `rc.exe` の順 | Windows ターゲットの `[windows]` の `.rc` リソースをコンパイルするリソースコンパイラ |
| `TSUZURI_CODESIGN` | `codesign` | `--emit app` のバンドルの署名と、`tsuzuri notarize` の署名の検査に使う `codesign`（変数 → 配布物の `bin/` → `PATH`。ビルドキャッシュのキーには入らない） |
| `TSUZURI_NOTARYTOOL` | `xcrun notarytool` | `tsuzuri notarize` が起動する `notarytool`（`PATH` に `notarytool` はない。空文字列も設定済み）。`stapler` は常に `xcrun stapler` |
| `TSUZURI_LLVM_PROFDATA` | Clang の隣または同一ツールチェーン内（`PATH` 非探索） | `--profile-use` にディレクトリを渡した際に `.profraw` をマージする `llvm-profdata` |
| `TSUZURI_LLVM_BOLT` | Clang の隣、同一ツールチェーン内、`PATH` の順 | `--bolt-use` 指定時に Linux ELF 実行ファイルを最適化する `llvm-bolt` のパス（この変数を設定しただけでは実行されない） |
| `TSUZURI_LINKER` | 未設定 / `default` | ネイティブ実行ファイル・共有ライブラリの最終リンカ選択。`lld` を指定すると Clang に `-fuse-ld=lld` を渡す（Windows ターゲットおよび Mach-O の `-Os` / `-Oz` とは併用不可） |
| `TSUZURI_SYSROOT` | 未設定 | `--target TRIPLE` でクロスビルドする際の C ヘッダー・ライブラリ sysroot ディレクトリ（Clang に `--sysroot`、Apple ターゲットでは `-isysroot` として渡される。`--target native`・WASM・MSVC・同梱ツールチェーンでは使用しない） |
| `TSUZURI_RUNNER` | 未設定 | ホスト機で直接実行できない `--target TRIPLE` のバイナリを `run`・`test` で起動するエミュレータコマンド（例: `qemu-aarch64 -L /usr/aarch64-linux-gnu`。空白区切りで分割） |
| `TSUZURI_SERVER_DIR` | OS 既定のユーザー専用ディレクトリ | `tsuzuri serve` の接続先を置く絶対パス（macOS・Linux は Unix ドメインソケットと権限 `0700` のディレクトリ、Windows はループバック TCP のポートと認証トークンを記録したファイルと、現在のユーザーと SYSTEM・Administrators だけに許可した ACL のディレクトリ）。空文字列を設定するとビルドサーバー利用を無効化 |
| `TSUZURI_KG` | 未設定（`check` と `-O0` のプロジェクト実行で有効） | `0` で知識グラフの自動出力を抑止、`1` で最適化ビルドや単一ファイル入力時、ホストと違うターゲットの `check` でも強制出力（`--kg` / `--no-kg` フラグが優先。それ以外の値は `E2000`） |
| `TSUZURI_KG_DIR` | `<ルート>/target/tz/kg` | 知識グラフの出力・照会先ディレクトリ（`--kg-dir` が優先。`tsuzuri mcp` は参照しない） |
| `TSUZURI_SMT` | `z3`、なければ `cvc5` | `tsuzuri prove` および `--contracts prove` が起動する SMT ソルバーのコマンドまたはパス |
| `TSUZURI_CURL` | Windows は `%SystemRoot%\System32\curl.exe`（なければ `PATH` の `curl`）、ほかは `PATH` の `curl` | `tsuzuri fetch` が `https://` の `.tzlib`（URL 依存と `.tzlib` として公開された registry の版）をダウンロードするプログラム。引数は `--globoff --proto =https --fail --silent --show-error --location --max-redirs 5 --connect-timeout 30 --speed-limit 1 --speed-time 60 --max-filesize 67108864 -o - <URL>`。標準出力から 64 MiB + 1 バイトまで一時ファイルへ書き込み、超過時は即中断して `E1017`（`git` にも `http.lowSpeedLimit=1`・`http.lowSpeedTime=60` を渡す）。ほかのコマンドは curl を起動しない（[パッケージ管理](../modules/packages.md#tsuzuri-fetch-と-tsuzurilock-によるオフライン再現性)） |
| `TSUZURI_RANGE_FLAGS` | `proven` | 整数の範囲証明に基づくコード生成フラグ（`proven`・`off`・`audit`）。ビルドキャッシュキーに含まれる（下記参照） |
| `TSUZURI_DROP_PLAN` | `static` | ムーブ済みの値の解放とゼロ書き込みを出力するかを選ぶコード生成フラグ（`static`・`off`・`audit`）。ビルドキャッシュキーに含まれる（下記参照） |
| `TSUZURI_TAG_FACTS` | `proven` | 列挙型タグの範囲証明に基づくコード生成フラグ（`proven`・`off`・`audit`）。不正値はエラー |
| `TSUZURI_SIMPLIFY` | `on` | コード生成前の型付き AST 簡約パス（`on`・`off`・`light`）。`-O1`〜`-O3`（`--trap-info`・`-g`・`--overflow-report`・`--coverage` のビルドを含む）と、`-Os`・`-Oz`（ループ融合が成立した関数だけ）で動作し、`light` では `-g` なしの `-O0` でも動作する。ビルドキャッシュキーに含まれる（下記参照） |

### キャッシュ・計測・デバッグ・実行時向けの補助環境変数

上記のほか、キャッシュ制御・コンパイル計測・生成バイナリの実行時挙動を制御する以下の環境変数が用意されています。

| 環境変数 | 参照主体 | 役割 |
| --- | --- | --- |
| `TSUZURI_CACHE_DIR` | コンパイラ | ビルド・フロントエンドキャッシュのルートディレクトリ。空文字列を設定すると全キャッシュを無効化 |
| `TSUZURI_CODEGEN_UNITS` | コンパイラ | `-O0` ビルドの IR 分割モード。`single`（既定・分割なし）、`auto`（IR が 16 MB 以上の対象ビルドのみ分割）、`split`（対象ビルドを常時モジュール単位に分割して `units/` にキャッシュ）。不正値は `E2000` |
| `TSUZURI_NMEDIT` / `TSUZURI_OBJCOPY` | コンパイラ | `TSUZURI_CODEGEN_UNITS` 分割時の `--emit object` で hidden シンボルを局所化するツール（macOS は `nmedit`、Linux は `llvm-objcopy` / `objcopy`） |
| `TSUZURI_TIME_PASSES` | コンパイラ | `1` のときのみ、終了時に標準エラー末尾へ各フェーズの経過時間（ミリ秒）を 1 行の JSON（`{"time_passes":1,"phases":[...],"total_ms":...}`）で出力 |
| `TSUZURI_LLVM_SYMBOLIZER` | `tsuzuri run` | トラップ時のコールスタックアドレスを Tsuzuri 関数名と行番号へ解決する `llvm-symbolizer` のパス |
| `TSUZURI_TRAP_REPORT` | 生成バイナリ（`--trap-info`） | 空でないファイルパスが設定されていると、トラップ発生時に `tz-trap/1 ...` 形式のスタックトレース行を追記 |
| `TSUZURI_MAXPROCS` | 生成バイナリ（ネイティブ） | tzroutine スケジューラおよび `Parallel.*` が使用する論理プロセッサ数 `P` を指定 |
| `TSUZURI_TZROUTINE_STACK_KIB` | 生成バイナリ（ネイティブ） | tzroutine の予約スタックサイズ（`64`〜`1048576` KiB）を一律指定し、3 階層サイズクラス選択をオーバーライド |
| `TSUZURI_CPU_FORCE` | 生成バイナリ（`@cpu` 使用時） | 実行時 CPU ディスパッチの選択版をテスト用に固定（`baseline`・`sse4.2`・`avx2`・`avx512`・`sve`・`sve2`） |
| `TSUZURI_WEBGPU_LIBRARY` / `TSUZURI_VULKAN_LIBRARY` | 生成バイナリ（`Gpu` 使用時） | 実行時に動的ロードする `wgpu-native` または Vulkan ローダーライブラリの絶対パス（空文字列で該当バックエンドを無効化）。未設定なら、macOS では `.app` の `Contents/Frameworks`、次に Homebrew の場所を探す |
| `TSUZURI_GPU_DEBUG` / `TSUZURI_GPU_AUTO_MIN_WORK` | 生成バイナリ（`Gpu` 使用時） | GPU デバイス選択・ディスパッチの標準エラーログ出力、および `Gpu.Auto` が Vulkan を選ぶ最小仕事量閾値の上書き |

### 整数範囲証明フラグ（`TSUZURI_RANGE_FLAGS`）

Tsuzuri の通常の整数演算（`+`・`-`・`*`）は常に型のビット幅でモジュロ折り返しを行いますが、コンパイラの区間解析および[静的リファインメント（`{ v: T | P }`・`@newtype`・`@refines`・`@returns`）](../types/refinement-types.md#no_trapトラップ除去と-tsuzuri_range_flags)が「オーバーフローしない」「範囲内である」「非ゼロかつ非 `MIN / -1` である」と静的に証明できた箇所では、既定で LLVM IR の `nsw` / `nuw` フラグ付与および境界・除算・`@checked` トラップ分岐の除去が行われます。

| 設定値 | 生成される LLVM IR | 用途 |
| --- | --- | --- |
| `proven`（既定・空文字列も同一） | 区間解析・静的リファインメントで証明された `+`・`-`・`*`・`for` ループ増分への `nsw` / `nuw` 付与、および証明済みの境界・除算・`@checked` トラップ分岐の除去を有効化 | 通常のビルド（LLVM のループ最適化やアドレス計算最適化を有効化） |
| `off` | `nsw` / `nuw` フラグを付与せず、静的リファインメント由来のトラップ分岐除去も行わない | フラグなしの基準 IR 比較用 |
| `audit` | `nsw` / `nuw` は付与せず、`proven` が証明対象とした演算・前提条件・省略分岐が万一違反した際に即座にトラップする検証命令を挿入 | コンパイラの範囲証明器とリファインメントソルバーの健全性監査テスト用 |

計算結果・診断・終了コードはどの値でも変化しません。上記以外の文字列を指定するとコード生成コマンドで `E2000` になります。

### ムーブ済みの値の解放フラグ（`TSUZURI_DROP_PLAN`）

コンパイラは、関数ごとにすべての実行経路を調べ、どの経路を通っても「ムーブ済み」と決まるローカル変数と、レコード・タプルのフィールドを見つけます。既定では、そのような値の解放（`free` の呼び出し）と、ムーブ元へのゼロ書き込みを出力しません。ムーブ済みの値への `free(NULL)` の呼び出しが減ります。

| 設定値 | 生成される LLVM IR | 用途 |
| --- | --- | --- |
| `static`（既定・空文字列も同一） | どの経路でもムーブ済みと決まる値の解放とゼロ書き込みを出力しない | 通常のビルド |
| `off` | すべての値に解放とゼロ書き込みを出力する（このフラグを導入する前と同じバイト列） | 比較用の基準 IR |
| `audit` | `off` と同じく両方を出力したうえで、`static` が省く解放が必要だったとき、または `static` が残す解放が 2 回目だったときにトラップする検査を加える | 解放計画の健全性を調べるテスト用 |

値を解放する回数・順序・時点、計算結果、診断、終了コードは、どの値でも変わりません。上記以外の文字列を指定すると、IR を出力するコマンドで `E2000` になります（`check` と `lsp` はこの変数を読みません）。設定値はビルドキャッシュのキーに含まれます。

### 型付き AST 簡約フラグ（`TSUZURI_SIMPLIFY`）

`TSUZURI_SIMPLIFY` は、コード生成前の汎用的な型付き AST 簡約パス（既知関数値の伝播、ラムダ式／高階呼び出しのインライン展開、捕捉埋め込み、不要束縛の除去、既知コンストラクタ `match` の除去、`match` の押し込み）を制御します。

| 設定値 | 挙動 | 用途 |
| --- | --- | --- |
| `on`（既定・空文字列も同一） | `-O1`〜`-O3` ビルド（ヘッダー・カーネル出力を除く）で簡約を実行。`-Os`・`-Oz` では、ループ融合が成立した関数だけに適用 | 通常の最適化ビルド |
| `light` | `on` の動作に加えて、`-g` なしの `-O0` のビルドと `-O0` の `tsuzuri test`（`-g` のランナーを除く）でも簡約とループ融合を実行 | `-O0` で関数型の書き方の実行時間を短縮する場合。コンパイラの処理が増えるので、ビルド時間は長くなることがある |
| `off` | 型付き AST 簡約を省略 | 簡約なしの基準 IR・性能比較用 |

`on` と `off` の `-O0` では簡約を実行しません。`-Os`・`-Oz` では、ループ融合が成立しなかった関数のコードは簡約前のまま出力されるので、簡約によってコードサイズが増えることはありません。`@inline(never)` が付与された関数は展開されません。上記以外の文字列を指定すると IR 生成コマンド（および `check --report specialization`・`--report fusion`・`--report budgets`）で `E2000` になります。値はビルドキャッシュキーに含まれます。

`--trap-info`（`tsuzuri run` の既定）・`-g`・`--overflow-report`・`--coverage` を指定した `-O1`〜`-O3` ビルドでも、簡約とループ融合が実行されます。計測やデバッグのためのこれらのオプションとの関係は次のとおりです。

- **変わらない内容**: 評価順序・トラップの種類と順序・解放の回数と順序・診断・終了コードは不変です。`--trap-info` が報告するトラップの種別と位置、`--overflow-report` が報告する地点と報告の順序、`--coverage` の実行回数は、簡約を実行しないビルドと同じです。
- **`--trap-info`**: 展開された関数の中のトラップは、展開前と同じ位置で報告されます（標準ライブラリの関数の中のトラップは、展開前と同じく呼び出し元の位置です）。
- **`-g`**: 展開された式は、元の関数の行と、展開前の呼び出しを表すインラインフレームを持ちます。実引数で置き換えられた仮引数は、そのフレームに表示されません。`-g -O0` のビルドと `tsuzuri test -g` のランナーでは、簡約とループ融合は実行されません。
- **`--overflow-report`**: パイプラインの 2 つ以上の段がそれぞれ折り返しを報告しうるときは、その段は融合されず、地点が初めて折り返す順序が保たれます。融合で追加されるループカウンタの演算は、報告の対象外です。
- **`--coverage`**: カバレッジが実行回数を数える関数（ルートパッケージの関数とラムダ式）は書き換えられず、ほかの関数へ展開されません。

[ループ内の追記を容量付きバッファへ置き換える処理](../ownership/memory-layout.md#ループ内の追記と容量を倍に増やすバッファ)は、`-O1`〜`-O3` のビルドで、`off` を指定しないときに実行されます。`-Os`・`-Oz` と、`light` を指定した `-O0` では実行されません。`--trap-info`・`-g`・`--overflow-report` のビルドと、`--coverage` のビルドでカバレッジが実行回数を数えない関数も対象です。

## 関連項目

- [CLI とサブコマンド](./cli.md)
- [コンパイラディレクティブと条件分岐の代替](./directives.md)
- [対応プラットフォームとクロスコンパイル](./platforms.md)
- [診断メッセージとエラーコード](./diagnostics.md)
- [デバッグ](./debugging.md)
- [ネイティブ連携と C ABI](./native-interop.md)
- [WebAssembly 出力](./webassembly.md)

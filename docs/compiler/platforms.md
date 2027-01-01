# 対応プラットフォームとクロスコンパイル

Tsuzuri コンパイラ本体、公式 CLI 配布アーカイブ、VS Code 拡張機能、およびネイティブコード生成のサポート対象環境は、以下の **5 環境**に厳格に定義されています。これに加えて、環境に依存しない WebAssembly（`wasm32` / `wasm64`）出力をすべての対応ホストから生成できます（WebAssembly の詳細は [WebAssembly 出力](./webassembly.md) を参照）。

| OS | アーキテクチャ | 配布アーカイブ・VSIX 識別子 | 実機検証 CI ランナー |
| --- | --- | --- | --- |
| Windows | x64（x86-64） | `win32-x64` | `windows-2022` |
| Windows | Arm64（AArch64） | `win32-arm64` | `windows-11-arm` |
| Linux | x64（x86-64） | `linux-x64` | `ubuntu-24.04` |
| Linux | Arm64（AArch64） | `linux-arm64` | `ubuntu-24.04-arm` |
| macOS | Arm64（Apple Silicon のみ） | `darwin-arm64` | `macos-15` |

macOS は **Apple Silicon（Arm64）のネイティブ環境のみ**を対象としており、Intel Mac（`x86_64-apple-darwin`）および Rosetta 2 上の x64 実行環境は非対応です。また、32-bit ネイティブ環境、RISC-V、FreeBSD、Android、iOS、ベアメタルターゲットもサポート対象外であり、`--target` に指定すると `E2000` で拒否されます（対応 5 環境以外のホストでコンパイラ自体をソースビルドしようとした場合も Rust のコンパイルエラーで停止します）。

## 要点

- `--target native` はビルドを実行しているホスト環境向けのコードを生成します。他の OS や CPU アーキテクチャ向けにクロスコンパイルする場合は、全 9 種のネイティブターゲットトリプルから指定します。
- 言語の意味論（整数の折り返し、浮動小数点の丸め・NaN・符号付きゼロ、評価順序、トラップ条件、所有権規則）はどのターゲットでも同一です。
- 公式配布アーカイブに同梱されるツールチェーン（`tsuzuri-clang`）を使うと、追加の SDK 導入なしに MSVC 以外の 7 種のネイティブターゲット向け実行ファイルを単体でクロスリンクできます。
- ビルド機で直接実行できないターゲットの `tsuzuri run` および `tsuzuri test` は、環境変数 `TSUZURI_RUNNER` にエミュレータ等（`qemu-aarch64` など）を明示したときのみ実行されます。
- OS ごとに分けたソースは `Tsuzuri.toml` の `[sources]`（ディレクトリ単位）と `@cfg(...)` 属性（宣言単位）で選ばれ、`tsuzuri check --target` と `tsuzuri audit --target` は開発機と違うターゲットのソースをリンカなしで検査します。

## ターゲットの指定とトリプル一覧

`--target native|wasm32|wasm64|TRIPLE` は `build`・`test`（全ターゲット）、`run`（ネイティブターゲットのみ）、`bench`（ビルド機と同一アーキテクチャ・OS のネイティブターゲットのみ）で指定できます。コードを生成しない `check`・`audit` も全ターゲットを受け付けます（[開発機と違うターゲットの検査](#開発機と違うターゲットの検査)）。なお、`wasm32-unknown-unknown` と `wasm64-unknown-unknown` はそれぞれ `wasm32` と `wasm64` の別名として受理されます。

```sh
# 同梱ツールチェーンを用いて Arm64 Linux 向けの静的リンク実行ファイルをクロスビルド
tsuzuri build app --target aarch64-unknown-linux-musl -o app-linux-arm64

# Arm64 Windows（MSVC ABI）向けのオブジェクトファイルを生成
tsuzuri build lib --target aarch64-pc-windows-msvc --emit object -o lib.obj
```

Linux では C ライブラリの種類（`gnu` = glibc 動的リンク、`musl` = musl 静的リンク）、Windows ではツールチェーン ABI（`msvc` と `gnu` = MinGW）を区別するため、ネイティブの `TRIPLE` は次の 9 種類が定義されています（大文字・小文字を区別し、`arm64-apple-darwin` のような省略別名は受理しません）。

| `--target` 指定名 | Clang に渡すターゲット | Tier | CI における検証範囲 |
| --- | --- | --- | --- |
| `aarch64-apple-darwin` | `arm64-apple-macosx12.0.0` | Tier 1 | 実機実行（`macos-15`）、クロスリンク検証（Linux ホスト） |
| `aarch64-unknown-linux-gnu` | `aarch64-unknown-linux-gnu` | Tier 1 | 実機実行（`ubuntu-24.04-arm`）、クロスリンク検証（他ホスト） |
| `x86_64-unknown-linux-gnu` | `x86_64-unknown-linux-gnu` | Tier 1 | 実機実行（`ubuntu-24.04`）、クロスリンク検証（他ホスト） |
| `aarch64-pc-windows-msvc` | `aarch64-pc-windows-msvc` | Tier 1 | 実機実行（`windows-11-arm`）、オブジェクト生成検証（macOS / Linux） |
| `x86_64-pc-windows-msvc` | `x86_64-pc-windows-msvc` | Tier 1 | 実機実行（`windows-2022`）、オブジェクト生成検証（macOS / Linux） |
| `aarch64-unknown-linux-musl` | `aarch64-unknown-linux-musl` | Tier 2 | クロスリンク検証、Linux Arm64 実機および Linux x64 上の `qemu-user` 実行 |
| `x86_64-unknown-linux-musl` | `x86_64-unknown-linux-musl` | Tier 2 | クロスリンク検証、Linux x64 実機および Linux Arm64 上の `qemu-user` 実行 |
| `aarch64-pc-windows-gnu` | `aarch64-w64-windows-gnu` | Tier 2 | クロスリンク検証（macOS / Linux）および Windows 同梱 MinGW 実行 |
| `x86_64-pc-windows-gnu` | `x86_64-w64-windows-gnu` | Tier 2 | クロスリンク検証（macOS / Linux）および Windows 同梱 MinGW 実行 |

- **Tier 1**: 対応する実機 CI ランナー上で、`-O0` と `-O3` の双方について `build`・`run`・`test` の全スイートを実行検証しているターゲットです。
- **Tier 2**: クロスビルド・バイナリヘッダー検証および表記載の経路での実行検証を行っているターゲットです。

32-bit ターゲット（`i686-pc-windows-msvc` など）を指定した場合は、ネイティブコード生成が 64-bit ポインタを前提としている旨の理由とともに有効なターゲット一覧を添えて `E2000`（終了コード `2`）を報告します。

## OS ごとの成果物とランタイム仕様の違い

| OS | 対象トリプル | 実行ファイル | オブジェクト | 共有ライブラリ | OS API / `Net` |
| --- | --- | --- | --- | --- | --- |
| macOS Arm64 | `aarch64-apple-darwin` | 拡張子なし | `.o` | `.dylib` | 対応（POSIX） |
| Linux x64 / Arm64 | `*-unknown-linux-gnu` / `*-musl` | 拡張子なし | `.o` | `.so` | 対応（POSIX） |
| Windows x64 / Arm64 | `*-pc-windows-msvc` / `*-gnu` | `.exe` | `.obj` | `.dll`（と `<stem>.lib`） | 対応（Win32 / Winsock2） |

- **tzroutine ランタイム**: 全 9 種のネイティブターゲットで M:N スケジューラが動作します（Windows では Win32 Fiber を用いてコンテキストスイッチを行います）。
- **メインスレッドのスタック予約**: ネイティブの実行ファイルでは、メインスレッドのスタックとして既定で 256 MiB のアドレス空間が予約されます。予約の方法は OS ごとに異なり（macOS と Windows ではリンカによって実行ファイルへサイズが記録され、Linux ではランタイムによって起動時に `RLIMIT_STACK` のソフトリミットが引き上げられます）、Linux では環境のソフトリミットより小さいスタックになりません。変更方法と OS ごとの制限は、[ネイティブのスタック予約サイズ](./options.md#ネイティブのスタック予約サイズ--stack-size--tzroutine-stack-size) を参照してください。
- **OS API とエラーコード**: `File`・`Dir`・`Env`・`Time`・`Random`・`Process`・`Net` はすべてのネイティブターゲットで利用できます。`Os.Error.code` は macOS / Linux では POSIX の `errno`、Windows では Win32 エラーコード（または Winsock エラーコード）を保持します。
- **macOS 専用の UI スレッド機能**: [`MainThread`](../stdlib/sync/mainthread.md)（`post`・`after`・`is_current`）およびメインスレッド専用ハンドル（`extern type main` / `extern class main`）の境界スレッド検査は macOS（`aarch64-apple-darwin`）専用です。他のネイティブターゲットでは `E2002`（`platform_unsupported_api`）、WebAssembly では `E2000`（`wasm_main_thread_unsupported`）となります。
- **デバッグ情報（`-g`）**: Mach-O 実行ファイルの `.dwarf` バンドル生成には `dsymutil`（macOS ホスト）、MSVC 実行ファイルの `.pdb` 生成には MSVC `link.exe`（Windows ホスト）が必要なため、別 OS ホストからのクロスビルドでこれらを要する `-g` を指定すると `E2000` になります（オブジェクトや LLVM IR への DWARF 出力はどのホストからでも可能です）。なお、Windows Arm64 版の VS Code 拡張機能では編集・診断・ビルド・実行・テストがすべて動作しますが、同梱 CodeLLDB が未提供のため IDE 上のソースデバッグのみ対象外です。
- **macOS アプリケーションバンドル（`--emit app`）**: macOS ホストでは `--emit app` により、実行ファイル・`Info.plist`・バンドルリソース・埋め込みフレームワークを `Name.app` として構築し、署名（既定は ad-hoc、`[macos]` の署名キーで Developer ID・Hardened Runtime）まで一括実行できます。配布前の公証は `tsuzuri notarize` です（[macOS アプリケーションバンドル](./macos-app-bundle.md)）。署名に `codesign` を要するため他 OS ホストでは `E2000` になります（`embed` した `@rpath` 動的ライブラリを解決させるには `--rpath @executable_path/../Frameworks` を併用します）。

## クロスコンパイルとリンク手順

ネイティブ実行ファイルをリンクするには、対象ターゲット用の C ヘッダー、C 標準ライブラリ、およびリンカが必要です。公式配布アーカイブの同梱ツールチェーンを使う方法と、システムの Clang に `TSUZURI_SYSROOT` を渡す方法の 2 通りがあります。

### 1. 公式配布物の同梱ツールチェーンを使う場合

配布アーカイブ内の `tsuzuri-clang` ランチャーは Zig（Windows Arm64 配布物では LLVM-MinGW）を内包しており、MSVC ターゲット（`*-pc-windows-msvc`）を除く **7 種のネイティブターゲット**を追加設定なしでクロスリンクできます。

- Linux ホストでの `--target native` は移植性の高い musl 静的リンク実行ファイルを生成します。glibc 動的リンクが必要な場合は `--target x86_64-unknown-linux-gnu` または `aarch64-unknown-linux-gnu` を明示します。
- Windows 以外のホストで同梱ツールチェーンに対して `*-pc-windows-msvc` のリンクを要求すると、`*-pc-windows-gnu` の利用を案内する `E2002` エラーになります。
- 同梱ツールチェーンは独自の C ライブラリを備えているため、`TSUZURI_SYSROOT` を同時に設定すると `E2002` で拒否されます。

### 2. システムの Clang と `TSUZURI_SYSROOT` を使う場合

外部の LLVM Clang（`TSUZURI_CLANG`）を用いて別ターゲット向けにビルドする場合は、対象ターゲットのヘッダーとライブラリを含む sysroot ディレクトリを `TSUZURI_SYSROOT` に設定します。

```sh
export TSUZURI_CLANG=/usr/lib/llvm-21/bin/clang
export TSUZURI_SYSROOT=/opt/sysroots/aarch64-linux-gnu
tsuzuri build app --target aarch64-unknown-linux-gnu -o app-linux-arm64
```

- Linux および MinGW ターゲットでは Clang に `--sysroot=DIR`、macOS ターゲットでは `-isysroot DIR` が渡されます。また、ホストと異なるターゲットのリンクには自動的に `-fuse-ld=lld` が付与されるため LLD が必要です。
- MSVC ターゲット（`*-pc-windows-msvc`）は Developer PowerShell の環境変数 `INCLUDE` と `LIB` から Windows SDK と CRT を参照するため、`TSUZURI_SYSROOT` を指定すると `E2000` になります。
- ビルドキャッシュは `--target` 名と `TSUZURI_SYSROOT` の値を区別して管理するため、ターゲットを切り替えても誤ったキャッシュ成果物が返ることはありません。

## 他ターゲット向けバイナリの実行（`TSUZURI_RUNNER`）

ビルド機と OS または CPU アーキテクチャが異なるターゲットを `tsuzuri run` や `tsuzuri test` に指定した場合、コンパイラは暗黙のエミュレータ探索やダウンロードを行いません。環境変数 `TSUZURI_RUNNER` に実行コマンドを設定したときのみ、そのコマンドの末尾に生成バイナリのパスを添えて起動します。

```sh
TSUZURI_RUNNER="qemu-aarch64 -L /usr/aarch64-linux-gnu" \
  tsuzuri test app --target aarch64-unknown-linux-gnu
```

- `TSUZURI_RUNNER` の値は空白文字で単純分割されます（シェル展開や引用符解釈は行わないため、空白を含むパスが必要な場合はラッパースクリプトを使用します）。
- `TSUZURI_RUNNER` が未設定のまま異種ターゲットで `run`・`test` を呼ぶと `E2000`、指定したランナーが起動できない場合は `E2001` となります。
- `tsuzuri bench`、`tsuzuri test --coverage`、`tsuzuri test -g` は実機での計測・計装・デバッグを前提とするため、`TSUZURI_RUNNER` があっても異種ターゲットでは `E2000` で拒否されます。

## 開発機と違うターゲットの検査

OS ごとに実装を分けたコードは、`Tsuzuri.toml` の [`[sources]`](../modules/packages.md#ターゲット別のソースsources)（ディレクトリ単位）と [`@cfg(...)`](../expressions/contracts-and-attributes.md#cfgターゲットごとの宣言の選択)（宣言単位）でターゲットごとに選ばれます。`tsuzuri check` と `tsuzuri audit` は `--target` を受け付け、開発機と違う OS やアーキテクチャのソースを、リンカも SDK も使わずに検査します。

```sh
# macOS の開発機から、Windows と Linux 向けのディレクトリと宣言を型検査する
tsuzuri check app --target x86_64-pc-windows-msvc
tsuzuri check app --target aarch64-unknown-linux-gnu

# Windows をターゲットにしたときの権限と extern を監査する
tsuzuri audit app --target x86_64-pc-windows-msvc
```

- `check` が行うのは型検査までです。コード生成の段階で出る診断（そのターゲットにない API の `E2002`、Apple 以外のターゲットに到達した Objective-C の `E1008` `abi_apple_only` など）は、そのターゲットの `build` が出します。
- `build`・`run`・`test`・`bench`・`doc` の `--target` も、同じ規則でソースのディレクトリと宣言を選びます。`api-diff` は `--target` 省略時に、ターゲット依存プロジェクトでは全 7 プロファイルを比較し（`--target` で 1 つに絞り込み可能）、`--target` のない実行と `--target native`、および言語サーバーはコンパイラを動かしているマシンをターゲットにします。
- `[sources]` にターゲットのキーを持つパッケージがあるプロジェクトと、ソースに語の `cfg` があるプロジェクトでは、解析のキャッシュがターゲットごとに分かれます。そのようなプロジェクトでは、ホストと違うターゲットの `check`・`build`・`run`・`test` は既定で知識グラフを書きません（`--kg` か `TSUZURI_KG=1` を付けたときは書きます）。知識グラフの `manifest.json` には `"target"` が記録され、ターゲットの違うグラフどうしの `test --affected`・`kg impact` 比較は `E2000` で拒否され、ほかのターゲットで書いたグラフは `tsuzuri kg` が作り直します（`--no-refresh` 時は `E2009`）。
- `tsuzuri audit` は、ほかのターゲットのディレクトリと `@cfg` が除いた宣言の `extern` も報告します（[`@trusted` と `tsuzuri audit` による監査](../modules/packages.md#trusted-と-tsuzuri-audit-による監査)）。

## macOS の実行ファイルのセキュリティ機能

macOS（Arm64）のネイティブ実行ファイル（`build --emit exe`・`run`・`--emit app` 内のバイナリ）のセキュリティ機能は、開発構成（システムの Apple Clang・Apple `ld`）と同梱ツールチェーン構成（VSIX 配布物: Clang + Zig C ランタイム + 同梱 LLD `-fixup_chains`）の双方で成り立ちます。由来は 3 つに分かれます。PIE・実行可能スタックなし・W+X セグメントなしはリンカ（Apple `ld` および同梱 LLD）の既定で成り立ちます。再配置が必要な定数の読み取り専用保護はコード生成が Mach-O 向けに `__DATA_CONST,__const` セクションを明示付与し、動的リンカの fixup 後に `SG_READ_ONLY` で書き込み禁止になります。JIT・実行可能メモリがないことと C ランタイムのスタック保護は、ランタイムの C ソースとそれをコンパイルする Clang によります。Hardened Runtime は既定では有効にならず、`[macos] hardened_runtime = true`（または `codesign --options runtime`）で署名したときだけ有効です（表の行は、そう署名しても同じに動くことを示します）。開発構成は `tests/macos_hardening.mjs`（macOS 27.2.1、Apple clang 21、Apple `ld`、Apple M1 Max、CI は `macos-15`）、同梱構成は `scripts/toolchain/smoke.mjs` および `tests/size.mjs --bundle` で固定しています。

| 性質 | 確かめ方 | 結果 |
| --- | --- | --- |
| PIE（位置独立実行ファイル） | `otool -hv` のフラグ | `PIE` あり |
| 実行可能スタック | 同上 | `MH_ALLOW_STACK_EXECUTION` なし |
| 書き込みと実行を同時に許すセグメント（W+X） | `otool -l` の各 `LC_SEGMENT_64` | なし（`__TEXT` は `r-x`、`__DATA_CONST` は fixup 後 `SG_READ_ONLY`、`__DATA` は `rw-`、`__LINKEDIT` は `r--`） |
| 再配置が必要な定数の読み取り専用保護 | `otool -l`・`nm -m` | クロージャ記述子（`_tz.desc.*`）・ポインタ保持 `@tz.static.*`・`dyn` vtable・`@tz.gpu.kernels`・C ランタイムの定数ポインタ表を `__DATA_CONST,__const`（`SG_READ_ONLY`）へ配置し、`__DATA,__const` には残さない。インポート解決も Apple `ld`・同梱 LLD ともに `LC_DYLD_CHAINED_FIXUPS`（`__DATA_CONST,__got`）を用い、書き込み可能な `__DATA,__la_symbol_ptr` を持たない |
| JIT・実行可能メモリ | `nm -u`、ランタイムの C のソース | `pthread_jit_write_protect_np`・`MAP_JIT`・`PROT_EXEC` なし（tzroutine のスタックは `PROT_READ \| PROT_WRITE` と `PROT_NONE` のセンチネル） |
| Hardened Runtime | ad-hoc の `codesign --options runtime` で署名して実行 | 署名なしと同じ出力・終了コード。`allow-jit` などの Entitlement は不要 |
| ライブラリ検証 | ad-hoc 署名の dylib をリンクした実行ファイル | macOS 27.2 では Hardened Runtime の ad-hoc 署名で起動時に dyld が拒否（`SIGABRT`）、macOS 15（CI）では拒否されずに動作。どちらも `com.apple.security.cs.disable-library-validation` 付きなら動作 |
| C ランタイムのスタック保護 | `nm -u` | 開発構成では Apple clang 既定の `ssp`（`___stack_chk_guard` を参照）。同梱ツールチェーン構成の事前ビルド C ランタイムでは `-O0` オブジェクトのみが `___stack_chk_guard` を参照する |
| 生成コードのスタック保護 | `--emit llvm` | なし（`ssp`・`sspstrong`・`sspreq` を付けない） |

- **生成コードに `ssp` を付けない理由**: 生成コードのスタック上の配列への書き込みは境界検査で守られ、言語の意味では範囲外へ書けません。`ssp` を付けても保護される関数は 1 プログラムにつき 1〜4 個（IO の書き込みの 256 バイトの UTF-8 作業領域など）で、実行時間の差は測定のばらつきの範囲でした。一方で、付けると `--freestanding` のオブジェクトが C ライブラリの `__stack_chk_guard` を要するようになり、全ネイティブターゲットの生成コードが変わります。測定は Tsuzuri の `_docs/benchmarks.md`（M16）にあります。
- **Hardened Runtime とライブラリ検証**: ad-hoc 署名には Team ID がないため、Hardened Runtime のプロセスは、ad-hoc 署名の dylib（`--link`・`[native]`・`embed` のどれでも）と、Homebrew の GPU ランタイム（`libvulkan` など。`Gpu.request` が失敗します）を読み込めません。手元で試すときは `disable-library-validation` の Entitlement を足すか、ホストと同じ Team ID の Developer ID で両方を署名します（Developer ID での確認は未実施）。`--emit app` は、ad-hoc・`hardened_runtime = true`・`embed` の組み合わせを、Entitlements に `com.apple.security.cs.disable-library-validation` の `<true/>` がないときに `E2000`（`macos_signing_conflict`）で止めます（この Entitlement があれば、そのままビルドします）。
- **配布**: Gatekeeper の下で配るアプリは、Developer ID の署名・Hardened Runtime・安全なタイムスタンプ・公証が要ります。`[macos]` の `sign_identity`・`hardened_runtime`・`timestamp` で署名し、`tsuzuri notarize` で公証します（[macOS アプリケーションバンドル](./macos-app-bundle.md#公証tsuzuri-notarize)）。本物の Developer ID での署名・公証は未確認です。Linux の ELF のハードニング（RELRO・CET）と Windows のハードニングは、この節の対象外です。

## ターゲットごとに切り替わるコード生成仕様

言語仕様上の意味は不変ですが、ターゲットに応じて以下の低レベル表現が切り替わります。

- **シンボル可視性と ABI**: Windows ターゲットでは `export def` に `dllexport` が付与され、C 構造体や呼び出し規約も対象 OS（System V AMD64 / AAPCS64 / Windows x64 / Windows Arm64）に従います。
- **C 構造体の値渡し・値返し（`@c_layout`）**: `extern def` に `ref` なしで指定した `@c_layout` レコードは、全 9 種のネイティブターゲットで各プラットフォームの標準 C ABI に従って受け渡されます（Windows x64 はサイズに応じた整数レジスタまたは一時複製ポインタ、AArch64 は HFA・整数レジスタ・間接結果レジスタ `x8`、System V AMD64 は 8 バイト単位のレジスタ分類）。WebAssembly（`wasm32` / `wasm64`）では `E1008`（`abi_native_only`）になります。
- **`@cpu` マルチバージョニング**: x64 では `sse4.2`・`avx2`・`avx512`（`avx2`・`avx512` は CPUID で FMA3 も検査）、Linux Arm64 では `sve`・`sve2` の各バリアントを生成し、それ以外のターゲットでは基準のポータブル実装のみを生成します。
- **`Math.fma`（融合積和演算）**: Arm64 ネイティブ、および x64 ネイティブの `@cpu ["avx2" | "avx512"]` クローンまたは FMA3 対応機での `--cpu native` ビルド（`f32` / `f64`）ではハードウェア FMA 命令に下げ、x64 の baseline／SSE4.2 クローンおよび WebAssembly では単一丸めを厳密に満たすソフトウェアルーチンを呼び出します（得られるビット列は全環境で同一です）。
- **`--cpu native` の制約**: ビルド機自身の CPU 命令セットを検出して特化するオプションであるため、クロスコンパイル時（ホストと異なる `--target TRIPLE` 指定時）に併用すると `E2000` になります。クロスコンパイル時は既定の `--cpu generic` を使用します。

## 現時点のプラットフォーム別制限事項

- **Objective-C 連携の対象ターゲット**: `extern class`・`ObjC`・メッセージ送信（[Objective-C 連携](./objective-c.md)）の宣言と `tsuzuri check` は全ホストで機能しますが、`build` 時に到達した場合は Apple 以外のネイティブターゲットで `E1008`（`abi_apple_only`）、WebAssembly で `E1008`（`abi_native_only`）になります。macOS 専用のコードを `@cfg(os = "macos")` の宣言か `[sources]` の `macos` のディレクトリに置くと、ほかのターゲットのプログラムには入りません。
- **`--emit app` と `tsuzuri notarize` の対象環境**: macOS ホストかつ Apple ターゲット専用であり、それ以外の環境では `E2000`（`option_unsupported_platform`）になります。Intel Mac を含む Universal 2 バンドルの出力には対応していません。
- **Windows ターゲットの未対応機能**: `--emit bitcode`（ThinLTO ビットコード出力）とプロファイル誘導最適化（`--profile-generate` / `--profile-use`）は現在 macOS / Linux のみ対応しており、Windows では `E2000` となります。高速デバッグバックエンド（`--backend fast`）は Windows x64・Arm64 の双方で使えますが、`-g` と、`--trap-mode return` を付けた `--emit object` は `E2000` であり、Windows Arm64 で `Domain.run` を使うプログラムに `--backend fast` を明示すると `E2002`（未指定時は `llvm` へ自動フォールバック）となります。`--trap-mode return`、常駐ビルドサーバー（`tsuzuri serve`）、純粋計算トラップ隔離領域 `Domain.run` は Windows でも使えます（COFF の `--emit object` の制限は次の項目）。
- **ランタイム埋め込みオブジェクトの制限**: Windows COFF の `--emit object` で tzroutine・OS API・標準入出力・`Net` などの C ランタイムを含むオブジェクトを生成しようとした場合、および同梱ツールチェーンで C ランタイムを含む Mach-O の `--emit object` を生成しようとした場合は `E2002` となります（実行ファイル `--emit exe` の直接リンク、C ランタイム不要の純粋計算オブジェクト、および Windows COFF で `trap.c` だけを埋め込む `--trap-mode return` のオブジェクトは問題なく生成できます。`Domain.run` を使うプログラムの Windows COFF の `--emit object` は `E2002` で、代わりに実行ファイル・`--emit shared` の DLL・`--trap-mode return` 付きの `--emit llvm` を使います）。
- **Windows のトラップ出力先**: Windows の `--trap-info` 報告は CRT のファイルディスクリプタ 2 ではなく Win32 の `STD_ERROR_HANDLE` へ直接書き込まれ、ハンドルが無効な場合はデバッガー向けの `OutputDebugStringW` へ送出されます。
- **macOS のトラップ・ランタイム報告出力先**: macOS の実行ファイル（`--emit exe`・`tsuzuri run` および `--emit app` 内のバイナリ）は、標準エラー出力が閉じているか `/dev/null` に接続されている場合（Finder・Dock・`open`・`launchd` から起動された場合）に限り、トラップ報告（位置出力は `--trap-info` 指定時のみ）・`tzroutine` ランタイムエラー・スタックオーバーフローを Unified Logging（subsystem `dev.tsuzuri.runtime`）へ記録します。ターミナル・パイプ・ファイル接続時は標準エラーへ出力され、`--emit object` や `--emit shared` では転送を行いません（[Finder から起動したアプリの報告](./debugging.md#finder-から起動したアプリの報告)）。

## 関連項目

- [CLI とサブコマンド](./cli.md)
- [コンパイラオプションと環境変数](./options.md)
- [診断メッセージとエラーコード](./diagnostics.md)
- [デバッグ](./debugging.md)
- [ネイティブ連携と C ABI](./native-interop.md)
- [WebAssembly 出力](./webassembly.md)

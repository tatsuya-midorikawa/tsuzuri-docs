# macOS アプリケーションバンドル（`--emit app`）

macOS（Apple Silicon）環境では、`tsuzuri build --emit app` によって Finder・Dock・LaunchServices がネイティブに認識するアプリケーションバンドル `Name.app` を単一コマンドで生成できます。実行ファイル本体・`Info.plist`・`PkgInfo`・バンドルリソース・埋め込みフレームワークを一貫して組み立て、内側から順にコード署名（既定は ad-hoc、`[macos]` の署名キーで Developer ID・Hardened Runtime・Entitlements）を行い、`-g` 指定時には LLDB が自動認識する `Name.app.dSYM` バンドルを出力します。配布の前には `tsuzuri notarize` で Apple の公証を受け、ticket をステープルできます。シェルスクリプト等で手動構築する際に発生しやすい問題（署名順序の破綻、バンドル内への不要な `.dwarf` 混入、リソースの拡張属性による `codesign` エラー、失敗時の不完全な出力残存）をコンパイラ側で標準出力種別として解決します。

## 要点

- `tsuzuri build <入力> --emit app -o Name.app` でビルドします。出力ディレクトリ名から `.app` を除いた `Name` がバンドル内実行ファイル（`Contents/MacOS/Name`）の名前になります。
- ルートパッケージの `Tsuzuri.toml` 内 `[macos]` セクションに `bundle_id`（逆 DNS 識別子）の指定が必須です。`name`・`version`・`build`・`icon`・`resources`・`embed`・`info_plist`・`category`・`ui_element` は任意項目であり、省略された項目は `Info.plist` に出力されません。署名キー `sign_identity`・`entitlements`・`hardened_runtime`・`timestamp` も任意です。
- バンドル内の実行バイナリ自体は同一オプションの `--emit exe` と完全に同一であり、リンク設定や実行ファイル部分のビルドキャッシュキーも共通です。
- 署名キーを書かなければ ad-hoc 署名（`codesign --force --sign -`、Identifier は `bundle_id`）で、`codesign --verify --deep --strict` を通過します。`sign_identity`・`hardened_runtime`・`timestamp`・`entitlements` を書くと、その identity と選択で内側から署名します（[コード署名](#コード署名と-dsym-デバッグシンボル)）。
- `tsuzuri notarize Name.app --keychain-profile <名前>` は、署名を検査してから `notarytool` で公証し、ticket をステープルします。秘密は受け取りません（[公証](#公証tsuzuri-notarize)）。
- 出力先に既存の `Name.app` がある場合は、`CFBundleIdentifier` と `CFBundleExecutable` が一致する同一アプリの前回出力であるときのみアトミックに置換します。ビルドや署名が途中で失敗した場合、既存のバンドルはそのまま保全されます。
- macOS ホストかつ Apple ターゲット（`aarch64-apple-darwin`）専用の機能であり、他環境では `E2000` となります。

## 基本的なビルド手順と起動時の挙動

```text
Probe/
  Tsuzuri.toml
  Main.tz
  assets/Probe.icns
```

```toml
[package]
name = "probe"
version = "0.1.0"

[macos]
bundle_id = "dev.example.probe"
name = "Probe"
version = "0.1.0"
build = "1"
icon = "assets/Probe.icns"
ui_element = true
```

```tsuzuri
def main :: unit -> i32 = \() ->
    let! directory = Env.cwd ()
    let! executable = Env.exe ()
    do! IO.puts (match directory with
        | Result.Ok text -> "cwd=" + text
        | Result.Error error -> Os.message error)
    do! IO.puts (match executable with
        | Result.Ok text -> "exe=" + text
        | Result.Error error -> Os.message error)
    0
```

```sh
tsuzuri build Probe --emit app -o out/Probe.app
codesign --verify --deep --strict out/Probe.app        # コード署名の整合性検証
open --stdout out.txt out/Probe.app                    # LaunchServices 経由で起動
```

Finder・Dock・`open` コマンド（LaunchServices）経由で起動されたアプリケーションのカレントディレクトリは `/` になります。上記の例では `out.txt` に `cwd=/` と `exe=<絶対パス>/out/Probe.app/Contents/MacOS/Probe` の 2 行が出力されます。したがって、バンドル内に同梱したリソースファイルを参照する際はカレントディレクトリに依存せず、[`Env.exe`](../stdlib/sys/env.md) が返すパスを基点に `../Resources/...` を解決してください。

`-o` を省略した場合は入力パスの拡張子を `.app` に置換した名前（例: `Main.tz` なら `Main.app`）が使用されます。出力先パスが `.app` で終わらない場合、`.app` を除いたベース名が空の場合、または拡張子を除いた名前に XML 1.0 で使えない文字（`\t`・`\n`・`\r` 以外の制御文字、U+FFFE、U+FFFF）が含まれる場合は `E2000`（`output_extension_invalid`）になります。

## バンドル構造と生成される `Info.plist`

```text
Name.app/
  Contents/
    Info.plist                    XML 形式のプロパティリスト
    PkgInfo                       固定 8 バイト（"APPL????"）
    MacOS/Name                    ネイティブ実行ファイル
    Resources/…                   icon / resources 指定時のみ作成
    Frameworks/…                  embed 指定時のみ作成
    _CodeSignature/CodeResources  codesign により生成
Name.app.dSYM/                    -g（--debug-info）指定時のみ隣に出力
Name.app.trap.json                --trap-info 指定時のみ隣に出力
```

コンパイラが `Info.plist` に出力する標準キーは以下の 12 個です。

| `Info.plist` キー | 設定値・由来 | 出力条件 |
| --- | --- | --- |
| `CFBundleExecutable` | 実行ファイル名（`Name`） | 常時出力 |
| `CFBundleIdentifier` | `[macos] bundle_id` | 常時出力 |
| `CFBundleInfoDictionaryVersion` | `"6.0"` | 常時出力 |
| `CFBundlePackageType` | `"APPL"` | 常時出力 |
| `LSMinimumSystemVersion` | リンク済み実行ファイルの `LC_BUILD_VERSION` に記録された最小対応 OS バージョン（既定 `"12.0"`） | 常時出力 |
| `NSHighResolutionCapable` | `true` | 常時出力 |
| `CFBundleName` | `[macos] name` | `name` 指定時のみ |
| `CFBundleShortVersionString` | `[macos] version` | `version` 指定時のみ |
| `CFBundleVersion` | `[macos] build` | `build` 指定時のみ |
| `CFBundleIconFile` | `[macos] icon` のファイル名 | `icon` 指定時のみ |
| `LSApplicationCategoryType` | `[macos] category` | `category` 指定時のみ |
| `LSUIElement` | `[macos] ui_element` | `ui_element` 指定時のみ |

- **最小対応 OS バージョンの一貫性**: `LSMinimumSystemVersion` は生成された Mach-O 実行ファイルの `LC_BUILD_VERSION` ロードコマンドから直接読み取られます。`[macos] min_version` や環境変数 `MACOSX_DEPLOYMENT_TARGET` の指定はリンカ経由でここに反映されるため、バイナリと `Info.plist` の間でバージョン指定が食い違うことはありません。
- **決定論的 XML 出力**: 生成される `Info.plist` は `plutil -convert xml1` とバイト単位で互換な XML 形式（キーの UTF-16 コード単位順ソート、タブインデント）であり、同一入力からはビルド環境によらず常に同一のバイト列が得られます。
- **カスタムキーのマージ（`info_plist`）**: `NSHumanReadableCopyright`・`NSAppTransportSecurity`・`NSPrincipalClass` などの追加キーは、`info_plist` で指定した XML プロパティリストの最上位 `dict` からそのままマージされます。設定源の曖昧さを防ぐため、上表の 12 個の予約キーが `info_plist` 内に含まれている場合は（`[macos]` 側で省略していても）`E2000`（`macos_bundle_conflict`）で拒否されます。
- **`info_plist` の受理仕様**: XML 形式の property list サブセット（`dict`・`array`・`string`・`integer`・`real`・`true`・`false`・`date`・`data`、XML 宣言、コメント、Apple 標準 DOCTYPE）を受け付けます。バイナリ plist（事前に `plutil -convert xml1` で変換可能）、CDATA、その他の処理命令・DOCTYPE、重複キー、深さ 128 段超の入れ子、1 MiB 超のファイル、最上位が `dict` でない入力は `E2001`（`macos_bundle_input_invalid`）になります。なお、`integer`・`real`・`date` は構文検証のうえ記述されたテキスト表現のまま出力されます。

## `Tsuzuri.toml` の `[macos]` セクション仕様

| キー | 値の形式・制約 | バンドル内での扱い |
| --- | --- | --- |
| `min_version` | `"12.0"` 以降の OS バージョン文字列 | Mach-O コンパイル・リンク時のデプロイメントターゲット（`--emit exe` 等でも有効） |
| `bundle_id` | 英数字・`-`・`.` からなる逆 DNS 名（空セグメント不可、例: `"dev.example.app"`） | `CFBundleIdentifier` およびコード署名の Identifier（`--emit app` では必須） |
| `name` | `/`・制御文字・XML 1.0 で使えない文字（U+FFFE・U+FFFF）を含まない非空文字列 | `CFBundleName` |
| `version` | `.` 区切りの 1〜3 個の非負整数（各 `0`〜`2147483647`） | `CFBundleShortVersionString` |
| `build` | `version` と同一形式 | `CFBundleVersion` |
| `icon` | `.icns` ファイルへの相対パス（マジックバイトと長さを検証） | `Contents/Resources/<ファイル名>` へコピーし、`CFBundleIconFile` に設定 |
| `resources` | ファイルまたはディレクトリへの相対パスの 1 行配列 | `Contents/Resources/<末尾名>` へコピー（ディレクトリは再帰的にコピー） |
| `embed` | Mach-O バイナリまたは `.framework` ディレクトリへの相対パスの 1 行配列 | `Contents/Frameworks/<末尾名>` へコピーし、バンドル本体より先に署名 |
| `info_plist` | XML 形式 `.plist` ファイルへの相対パス | 最上位 `dict` のエントリを `Info.plist` にマージ |
| `category` | `"public.app-category."` + 英小文字・`-` の文字列 | `LSApplicationCategoryType` |
| `ui_element` | `true` または `false` | `LSUIElement`（Dock やアプリスイッチャーに表示しないエージェントアプリ等） |
| `sign_identity` | 制御文字を含まない非空文字列。`"-"` は ad-hoc | `codesign --sign` の identity（証明書名か SHA-1 の 16 進）。省略時は ad-hoc |
| `entitlements` | XML 形式 `.plist` ファイルへの相対パス（最上位は `dict`） | `codesign --entitlements` でバンドル本体（実行ファイル）にだけ付与 |
| `hardened_runtime` | `true` または `false`（省略時 `false`） | `codesign --options runtime` を内側のコードを含むすべての署名に付与 |
| `timestamp` | `true` または `false`（省略時 `false`）。`true` は `sign_identity` が `"-"` 以外のときだけ | `true` は `codesign --timestamp`（Apple のタイムスタンプサーバーから安全なタイムスタンプを取得。ネットワークが必要）、`false`・省略は `codesign --timestamp=none`（タイムスタンプを付けず、サーバーに問い合わせない）。どちらも `sign_identity` が `"-"` 以外の署名だけで、ad-hoc 署名には付けない |

- **ルートパッケージ限定と事前検証**: バンドル関連キーはルートパッケージの `Tsuzuri.toml` のみから読み取られます（依存パッケージの `[macos]` は無視されます）。値の構文検査は出力種別を問わずマニフェスト読み込み時に常時行われ、不正値は `E0002`（`invalid_macos_setting`）、未知キーは `E0002`（`unknown_manifest_key`）、重複キーは `E0002`（`duplicate_manifest_key`）となります。一方、バンドル用キーの値が実際に使用されるのは `--emit app` のみであり、`--emit exe`・`run`・`test`・`bench` や他 OS 向けビルドの挙動には影響しません。
- **署名キーの暗黙補完なし**: `hardened_runtime` と `timestamp` は明示したときだけ有効で、Developer ID の identity を指定しても自動では有効になりません。`timestamp = true` を ad-hoc（`sign_identity` が `"-"` または省略）と組み合わせると、キーの順序によらず `E0002`（`invalid_macos_setting`、`timestamp needs a sign_identity other than "-"; ad-hoc signatures carry no timestamp`）です。ad-hoc 署名に `codesign --timestamp` を渡しても、`codesign` はエラーを出さずにタイムスタンプのない署名を作るためです。
- **`[package]` からの暗黙補完なし**: バンドル識別子や表示名は署名・通知・環境設定の永続キーとなるため、省略されたキーを `[package]` の `name` や `version` から暗黙に流用することはありません。
- **パスと配置先名の衝突検査**: すべてのファイルパスはルートパッケージディレクトリからの相対パスで指定します。`icon` と `resources` のコピー先ファイル名同士、または `embed` のコピー先名同士が（ASCII 大文字・小文字を区別せず）衝突する場合は `E0002` になります。PNG 画像から `.icns` を作成する場合は macOS 標準の `iconutil -c icns <名前>.iconset` を使用します。

## リソースファイルと埋め込みフレームワーク（`resources` / `embed`）

- **拡張属性の除去による署名保護**: ファイルのコピー時にはデータ本体と実行ビットの有無（`0o755` または `0o644`）のみを転写し、`com.apple.FinderInfo` や `com.apple.quarantine` などの拡張属性（xattr）・ACL・タイムスタンプは引き継ぎません。Finder が付与した拡張属性が混入して `codesign` が失敗する問題を防ぐためです。
- **シンボリックリンクの扱い**: マニフェストに直接指定したパス自体がシンボリックリンクの場合はリンク先の実体をコピーします。ディレクトリ内部に含まれるシンボリックリンクについては、コピー対象ディレクトリの外部へ脱出しない相対リンクのみをリンクのまま複製し、絶対リンクや外部参照リンクは `E2001`（`macos_bundle_input_invalid`）で拒否します。
- **`embed` のバイナリ検証と `@rpath`**: `Contents/Frameworks` に非コードファイルを配置すると macOS の署名検証が失敗するため、`embed` には Mach-O ファイル（`.dylib` 等）または `.framework` ディレクトリのみを指定できます（それ以外は `E2001` となり、`resources` への配置が案内されます）。なお、`--emit app` 自体はリンカ引数を変更しないため、埋め込んだ `@rpath/libfoo.dylib` を実行時に解決させるにはリンク時に `--rpath` を指定します。

  ```sh
  tsuzuri build App --emit app --link vendor/libfoo.dylib --rpath @executable_path/../Frameworks -o out/App.app
  ```

- **ビルド前の早期入力検査**: ファイルの読み取り失敗（`E2001` `io_failure`）や不正な `.icns`・非コード `embed` などの入力違反（`E2001` `macos_bundle_input_invalid`）は、実行ファイルのコンパイルを始める前に検出・報告されます。

## コード署名と `.dSYM` デバッグシンボル

- **内側からの段階的署名**: `codesign`（環境変数 `TSUZURI_CODESIGN`、配布物の `bin/`、`PATH` の順に探します。通常は Xcode Command Line Tools の `/usr/bin/codesign`）を用い、`embed` の各要素を先に署名してから最後に `.app` バンドル全体を署名します（非推奨の `--deep` は使用しません）。`codesign` が起動できない場合は `E2002`（`external_tool_not_runnable`）、署名コマンドが非ゼロ終了した場合は `E2002`（`external_tool_failed`。identity がキーチェーンにない、タイムスタンプサーバーに届かない、など）となります。
- **署名の引数**: 署名キーを 1 つも書かなければ、各要素とバンドルを `codesign --force --sign - <パス>`（ad-hoc）で署名します。キーを書くと `codesign --force --sign <identity> [--options runtime] [--timestamp | --timestamp=none] <パス>` で署名し（timestamp の引数は ad-hoc 以外だけ。`--timestamp` を省いたときの `codesign` の扱いはシステムと identity で異なり、Developer ID の署名は既定でタイムスタンプを取得しうるため、`timestamp = false` と省略では `--timestamp=none` を明示します）、`--entitlements <ファイル>` はバンドルの署名にだけ付けます。Entitlements はプロセス（本体の実行ファイル）の性質で、dylib や framework に付けても効きません。identity の文字列はシェルを経ずに 1 つの引数として渡すので、空白・括弧・引用符を含めても誤りません。署名の値はビルドキャッシュのキーにもリンク行にも入りません。`codesign` に渡すパスはオプションとして読まれない形（一時ディレクトリの絶対パス、`-` で始まる相対パスには `./` を前置）です。
- **埋め込んだ framework の中のコード**: `embed` の `.framework` の中の入れ子の `.framework` と、framework 自身の実行ファイル以外の Mach-O ファイル（`Versions/A/Libraries/*.dylib`・ヘルパーの実行ファイルなど）は、外側の framework より先に、深いものから同じ引数で署名します（シンボリックリンクはたどりません）。`codesign` は中に未署名のコードを持つ framework の署名を拒むためです。`Versions/Current` が指す版のほかに版（`Versions/A` など）を持つ framework は、ビルド前に `E2001`（`macos_bundle_input_invalid`）になります。`codesign` は現在の版だけを署名し、複数の版を持つ framework を埋め込んだアプリは、ほかの版をどう署名しても検証に通らない（`embedded framework contains modified or invalid version`）ためです。埋め込む前に現在の版だけを残してください。中にコードを持つアプリケーション・XPC サービス・App Extension・`.bundle`・`.plugin` は、それぞれの種類のバンドルとして署名する必要があり `--emit app` は扱わないので、ビルド前に `E2001`（`macos_bundle_input_invalid`）になります（コードを含まないリソース用の `.bundle` は受け付けます）。

  ```toml
  [macos]
  bundle_id = "dev.example.probe"
  sign_identity = "Developer ID Application: Example Corp (ABCDE12345)"
  entitlements = "app.entitlements"
  hardened_runtime = true
  timestamp = true
  ```

- **Entitlements ファイル**: `info_plist` と同じリーダ（パーサ）で XML の property list として読み、読めなければ `E2001`（`io_failure`）、property list でないか最上位が `dict` でなければ `E2001`（`macos_bundle_input_invalid`）です。どちらも実行ファイルのコンパイルを始める前に報告します。
- **ad-hoc と Hardened Runtime と埋め込みコード**: ad-hoc 署名には Team ID がないため、Hardened Runtime のプロセスは、どう ad-hoc 署名した dylib・framework も読み込めません（dyld が `different Team IDs` で拒み、起動時に `SIGABRT` で終わります。macOS 27.2 で確認。CI の macOS 15 では拒否されずに読み込まれたので、版によって違います。検査は拒む版に合わせています）。そこで、ad-hoc 署名に `hardened_runtime = true` を付け、`embed` が空でなく、Entitlements に `com.apple.security.cs.disable-library-validation` の `<true/>` がなければ、ビルドの時点で `E2000`（`macos_signing_conflict`）として停止します。手元で Hardened Runtime を試すときは、この Entitlement を足すか Developer ID で署名します（Developer ID で署名すると内側のコードも同じ Team ID になります。本物の Developer ID では未確認）。`embed` でなく `--link`・`[native]` でバンドル外の dylib をリンクしたアプリや、GPU ランタイム（Homebrew の `libvulkan` など）の `dlopen` にも同じ規則が当たりますが、ビルド時には区別できないため検査しません（GPU を使うアプリは Hardened Runtime の ad-hoc 署名で `Gpu.request` が失敗し、Entitlement を足すと動くことを確かめています）。
- **`.dSYM` バンドルの生成**: `-g`（`--debug-info`）を併用すると、`--emit exe` 時の単一 `.dwarf` ファイルの代わりに、標準の `Name.app.dSYM/Contents/Resources/DWARF/Name` とその `Info.plist`（識別子 `com.apple.xcode.dsym.<bundle_id>`）をバンドルの隣に生成します。ビルド UUID が実行ファイルと一致するため、追加コマンドなしでそのまま LLDB からソース行デバッグを行えます。

  ```sh
  tsuzuri build Probe --emit app -g -o out/Probe.app
  lldb out/Probe.app
  ```

  `-g` を付けないビルドでは `Name.app.dSYM` を生成せず、既存の `.dSYM` にも変更を加えません（UUID が異なる古い `.dSYM` を LLDB が誤読することはありません）。

## 公証（`tsuzuri notarize`）

Gatekeeper はインターネットから取得したアプリに Developer ID の署名と公証を求め、公証には Hardened Runtime・安全なタイムスタンプ・Developer ID 署名が必要です。`tsuzuri notarize` は、`--emit app` で作ったバンドルを Apple の公証サービスへ送り、ticket をステープルします（バンドルは作り直しません）。

```sh
# 1 回だけ: 資格情報をキーチェーンに入れる（パスワードは対話で入力）
xcrun notarytool store-credentials tsuzuri-release --apple-id you@example.com --team-id ABCDE12345
# 署名キーを書いた Tsuzuri.toml でバンドルを作り、公証する
tsuzuri build Probe --emit app -o out/Probe.app
tsuzuri notarize out/Probe.app --keychain-profile tsuzuri-release
spctl -a -vv -t exec out/Probe.app        # source=Notarized Developer ID
```

1. ホストが macOS でなければ `E2000`（`option_unsupported_platform`）です。
2. 引数は `.app` で終わるディレクトリ 1 つと必須の `--keychain-profile <名前>`（1 回だけ）です。ほかのオプション・2 つ目のパス・パスなし・`.app` ディレクトリでないものは `E2000`（`usage_error`）、値のない `--keychain-profile`（次の引数が `-` で始まる場合を含む）は `E2000`（`option_missing_value`）、2 回目の指定は `E2000`（`duplicate_option`）で、終了コードは 2 です。
3. **事前検査**: `codesign --verify --deep --strict` が通り、`codesign -dv --verbose=4` の表示に `Authority=Developer ID Application:` の行、`flags=` の括弧内の `runtime`、`Timestamp=` の行の 3 つがそろわなければ、zip も送信も行わずに `E2000`（`notarize_signature_unsuitable`）で終わります（終了コード 1）。メッセージは欠けたものだけを挙げます（例: `'Probe.app' is not ready for notarization: it needs a Developer ID Application signature and a secure timestamp; set [macos] sign_identity and timestamp = true, then build it again with --emit app`）。
4. **送信**: バンドルの横の一時ディレクトリに `ditto -c -k --keepParent` で zip を作り、`notarytool submit <zip> --keychain-profile <名前> --wait --output-format json` を実行します。`notarytool` は環境変数 `TSUZURI_NOTARYTOOL`、なければ `xcrun notarytool` です（`PATH` に `notarytool` はありません）。標準出力の JSON の `status` で判定し、`Accepted` 以外（`Invalid` など）は `notarytool log` の `issues` の先頭 20 件を添えて `E2002`（`notarization_rejected`）です。標準出力が JSON でないとき（資格情報の誤りなど）は、終了コードと標準エラーの文を添えて `E2002`（`external_tool_failed`）です。
5. **ステープル**: `xcrun stapler staple`、続いて `xcrun stapler validate` を実行し、失敗は `E2002`（`external_tool_failed`）です。
6. 成功すると標準出力に `notarized 'Probe.app' (submission <id>); the ticket is stapled` を出力し、終了コード 0 です。一時ディレクトリは成否によらず削除します。

- **秘密を渡さない**: Apple ID・アプリ用パスワード・API キーは、引数・マニフェスト・環境変数のどれでも受け取りません。履歴・ログ・プロセス一覧に残さないためで、`store-credentials` で作ったキーチェーンのプロファイル名だけを `notarytool` に渡します。
- **ネットワーク**: `timestamp = true` の署名と公証はネットワークを使います。`timestamp = false`（または省略）では `--timestamp=none` を渡すので、Developer ID の署名でもタイムスタンプサーバーに問い合わせず、オフラインで署名できます。配布前には `timestamp = true` で作り直します（公証には安全なタイムスタンプが必要です）。ネットワークも Developer ID も使わずに手元で試すだけなら、ad-hoc 署名（`sign_identity` を省略）で十分です。
- **パス**: `tsuzuri notarize` はバンドルのパスを絶対パスにしてから `codesign`・`ditto`・`notarytool`・`stapler` に渡すので、`-` で始まる名前のバンドル（`tsuzuri notarize --keychain-profile p -- -Probe.app`）もオプションとして読まれません。
- **確認の範囲**: 本物の Developer ID による署名・公証・ステープルはまだ確かめていません。テストはモックの `notarytool`・`stapler` で成功と失敗の両方の経路を確かめます。ad-hoc のバンドルは `spctl -a` で常に拒まれます。

## アトミックな出力置換とビルドキャッシュ

- **一時ステージングによる安全な置換**: バンドルは出力先と同じ親ディレクトリ内の一時ディレクトリで構築・署名されたのち、最後にリネームで配置されます。コンパイル・リンク・署名のいずれの段階で失敗しても、既存の正常なバンドルが壊れたり不完全な `.app` が残ったりすることはありません。
- **上書き対象の所有確認**: 出力先に既存の `Name.app` が存在する場合、それがシンボリックリンクではない実ディレクトリであり、かつ内部の `Contents/Info.plist` の `CFBundleIdentifier` と `CFBundleExecutable` が今回のビルド設定と一致するときに限り置換を行います（`.dSYM` についても `CFBundlePackageType == "dSYM"` と識別子の一致を確認します）。一致しない場合は誤指定による他アプリの消失を防ぐため `E2003`（`app_output_not_owned`）で停止します。また、`--trap-info` の `Name.app.trap.json` が `[macos]` の入力（`entitlements`・`info_plist`・`icon`、`resources`・`embed` の要素とその中）に当たる場合、および出力パスがプロジェクト自身のソース・マニフェスト・リソース入力（`entitlements` のファイルを含む）を内包する場合は `E2003`（`output_overwrites_input` / `output_overwrites_link_input`）になります。
- **ビルドキャッシュの範囲**: キャッシュ対象となるのは内部の Mach-O 実行ファイルのみであり、同一ソース・同一オプションの `--emit exe` とキャッシュエントリを共有します。リソースのコピー、`Info.plist` の生成、および `codesign` の実行はキャッシュヒット時も毎回高速に行われます。

## 関連する診断コード

| 発生条件 | コード | `kind` |
| --- | --- | --- |
| `[macos]` 設定値の形式不正、コピー先ファイル名の衝突 | `E0002` | `invalid_macos_setting` |
| 非 macOS ホスト、または Apple 以外のターゲットでの `--emit app` 指定 | `E2000` | `option_unsupported_platform` |
| 出力パスが `.app` で終わらない、またはベース名が空 | `E2000` | `output_extension_invalid` |
| ルート `Tsuzuri.toml` に `[macos] bundle_id` が未設定 | `E2000` | `macos_bundle_id_missing` |
| `info_plist` 内のキーがコンパイラ管理の 12 キーと重複 | `E2000` | `macos_bundle_conflict` |
| ad-hoc 署名・`hardened_runtime = true`・`embed` があり、Entitlements に `disable-library-validation` がない | `E2000` | `macos_signing_conflict` |
| `tsuzuri notarize` のバンドルの署名が Developer ID・Hardened Runtime・安全なタイムスタンプを欠く、または検証できない | `E2000` | `notarize_signature_unsuitable` |
| `tsuzuri notarize` の引数の誤り | `E2000` | `usage_error` / `option_missing_value` / `duplicate_option` |
| アイコン・リソース・埋め込み対象の読み取り失敗 | `E2001` | `io_failure` |
| 不正な `.icns`、非コードファイルの `embed`、不正な `info_plist`・`entitlements`、外部参照シンボリックリンク、埋め込んだ framework の中のコードを持つアプリケーション・XPC サービス等、複数の版を持つ framework | `E2001` | `macos_bundle_input_invalid` |
| `codesign`・`ditto`・`notarytool`・`stapler` の起動失敗またはエラー | `E2002` | `external_tool_not_runnable` / `external_tool_failed` |
| 公証の結果が `Accepted` でない | `E2002` | `notarization_rejected` |
| 出力先の既存 `.app` / `.dSYM` が同一アプリのものではない | `E2003` | `app_output_not_owned` |
| 出力先ディレクトリがソース・入力ファイル・リンク入力を含んでいる | `E2003` | `output_overwrites_input` / `output_overwrites_link_input` |

なお、内部の実行ファイルに関わるオプション制約（`--strip`・`--trap-mode`・`--subsystem` 等）は `--emit exe` と同一の規則で検証されます。

## 運用上の注意点と制限事項

- **外部配布向けの署名と公証**: ad-hoc 署名はローカル開発機での起動や開発用配布に適しています。第三者へ配布するときは、`[macos]` に Developer ID の `sign_identity`・`hardened_runtime = true`・`timestamp = true` を書いてバンドルを作り、`tsuzuri notarize` で公証します。`--emit exe`・`--emit shared` の単体の成果物は署名しないので、必要なら `codesign` を手で実行します。`.pkg`・`.dmg` の作成と公証、App Sandbox と Mac App Store への提出は対象外です。
- **生成コードのハードニング**: 実行ファイルのセキュリティ機能（PIE、W+X セグメントなし、実行可能スタックなし、JIT なし、Hardened Runtime 下での動作）は [対応プラットフォーム](./platforms.md#macos-の実行ファイルのセキュリティ機能) に記録しています。
- **`.framework` や出力先の配置場所**: Tsuzuri のパッケージソース探索はプロジェクトルート配下を走査し、ディレクトリへのシンボリックリンクを検出すると `E1011` で拒否します。内部に `Versions/Current` 等のシンボリックリンクを含む `.framework` はプロジェクトディレクトリの外側に配置して `embed = ["../vendor/Foo.framework"]` のように参照し、それを埋め込む `.app` の出力先（`-o`）もプロジェクトツリーの外側（または除外対象外の別出力ディレクトリ）に指定してください。
- **Finder 起動時のログ出力先**: Finder・Dock・`open` から起動されたアプリの標準出力・標準エラーは `/dev/null` に接続されるため、`IO.puts` の出力は表示されません。一方、`--trap-info` のトラップ位置報告、スタックオーバーフロー、および `tzroutine` ランタイムの致命的エラー報告は自動的に macOS の Unified Logging（subsystem `dev.tsuzuri.runtime`）へ記録され、Console.app や `/usr/bin/log show` で確認できます（[Finder 等から起動したアプリのランタイム報告](./debugging.md#finder-から起動したアプリの報告)）。
- **UI スレッドとの連携**: AppKit などの UI 操作はメインスレッドで行う必要があります。`tzroutine` からメインスレッドへ処理をディスパッチする際は [`MainThread`](../stdlib/sync/mainthread.md) を使用します。
- **App Translocation への配慮**: ダウンロード後に検疫属性（`com.apple.quarantine`）が付いたバンドルを Finder から起動すると、macOS の Gatekeeper によって一時的な読み取り専用パスへ再配置（App Translocation）された状態で実行されます。`Env.exe` はその再配置先のパスを返すため、バンドル内の `Resources` は問題なく参照できますが、`.app` の親ディレクトリにある外部ファイルへの相対パス参照には依存しないでください。
- **スコープ外の機能**: Intel Mac を含む Universal 2 バイナリ生成、App Sandbox / Mac App Store 提出用パッケージング、`.png` からの自動アイコン変換、`.xib` / `.storyboard` / Asset Catalog（`.xcassets`）のコンパイル、および `--emit shared` 出力の `.framework` 化には対応していません。また `tsuzuri run`・`test`・`bench` に `--emit` は指定できませんが、生成済みバンドル内のバイナリ `out/Probe.app/Contents/MacOS/Probe` をターミナルから直接実行することは可能です。

## 関連項目

- [パッケージ管理](../modules/packages.md)
- [コンパイラオプションと環境変数](./options.md)
- [対応プラットフォームとクロスコンパイル](./platforms.md)
- [デバッグ](./debugging.md)
- [MainThread](../stdlib/sync/mainthread.md)
- [Objective-C 連携（`extern class` と `ObjC`）](./objective-c.md)
- [Env](../stdlib/sys/env.md)
- [診断メッセージとエラーコード](./diagnostics.md)

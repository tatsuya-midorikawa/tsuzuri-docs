# Env

`Env` は、プロセス起動時のコマンドライン引数・環境変数・カレントディレクトリに加え、ホスト OS のバージョンおよび実行ファイル自身のパスを読み取る標準モジュールです。全 5 関数はいずれも直接実行の `io def` 関数として `Result<'a, Os.Error>` を返します（未実行のアクションとして保持したい場合は `IO { ... }` ブロックで包みます）。マルチスレッド実行時の安全性を保つため、環境変数やカレントディレクトリを変更する関数は提供されていません。

すべての関数にパッケージ権限 `env` が必要です。権限の宣言と検査の詳細は [パッケージ管理](../../modules/packages.md) を参照してください。

## 要点

- `Env.args ()` はプログラム名（`argv[0]`）を除いた引数配列を返します。不正な UTF-8 が含まれる場合は置換せず `InvalidEncoding` エラーを返します。
- `Env.var name` は未設定の環境変数に対してエラーではなく `Ok None` を返し、空文字列に設定されている場合は `Ok (Some "")` を返します。
- 空文字列・`=` を含む名前・NUL を含む名前を `Env.var` に渡すと、OS 問い合わせ前に `InvalidInput` となります。
- `Env.cwd ()` は OS が報告する現在の作業ディレクトリを返します。
- `Env.os ()` はホスト OS のバージョン文字列を返します。
- `Env.exe ()` は実行中プロセス自身の実行ファイル絶対パスを返します。Finder 等から起動した macOS アプリケーションでは作業ディレクトリが `/` になるため、バンドル内リソースの解決にはこのパスを基点とします。

## コマンドライン引数・環境変数・作業ディレクトリの取得

`tsuzuri run` は子プロセスへ追加のコマンドライン引数を渡さないため、`tsuzuri run` で実行した際の `Env.args ()` は空配列 `[]` になります。引数を渡して確認する場合は `tsuzuri build` で生成した実行ファイルに直接引数を指定します。

```tsuzuri run=0%0Anone%0Ainvalid%20input%0Ainvalid%20input%0Atrue
def main :: unit -> i32 = \() ->
    let arguments = Env.args ()
    IO.puts (match arguments with
        | Result.Ok items -> $"{items.length}"
        | Result.Error error -> Os.message error)
    let unset = Env.var "TSUZURI_REF_UNSET_EXAMPLE_VAR"
    IO.puts (match unset with
        | Result.Ok (Maybe.Some _) -> "some"
        | Result.Ok Maybe.None -> "none"
        | Result.Error error -> Os.message error)
    let invalid_eq = Env.var "KEY=VALUE"
    IO.puts (match invalid_eq with
        | Result.Ok _ -> "unexpected"
        | Result.Error error -> Os.message error)
    let invalid_empty = Env.var ""
    IO.puts (match invalid_empty with
        | Result.Ok _ -> "unexpected"
        | Result.Error error -> Os.message error)
    let cwd = Env.cwd ()
    IO.puts (match cwd with
        | Result.Ok dir -> $"{dir.length > 0}"
        | Result.Error error -> Os.message error)
    0
```

## `Env.args` と `main` 引数の違い

エントリーポイントを `def main :: [string] -> i32` として定義した場合も、プログラム名を除いたコマンドライン引数配列を受け取れます。`Env.args ()` とは次の 2 点が異なります。

| 観点 | `def main :: [string] -> i32` | `Env.args ()` |
| --- | --- | --- |
| 不正な UTF-8 引数 | Unicode 置換文字 `U+FFFD` に自動置換して渡す | 配列の一部だけを返さず `Error InvalidEncoding` を返す |
| 取得タイミング | `main` 開始時にランタイムが構築して渡す | `Env.args ()` を呼び出した時点で取得（ライブラリ出力や `tsuzuri test` では空配列） |

POSIX 環境では親プロセスが分割した `argv` 配列をそのまま受け取ります。Windows 環境では OS から渡される 1 本のコマンドライン文字列（`GetCommandLineW`）をランタイム側で空白と二重引用符により分割します。

## 環境変数とカレントディレクトリの規則

- **`Env.var name`**:
  - 変数名 `name` は共有借用 `string` で受け取られ、通常長の名前はランタイムのスタック小バッファ（POSIX / WASI は 512 バイト、Windows は直接 UTF-16 `wchar_t[260]`）で変換されるため、名前変換に伴う一時ヒープ確保は発生しません。
  - `name` に孤立サロゲートが含まれる場合は `InvalidEncoding`（`code == 0`）、空文字列・`=`・NUL（`\u0000`）が含まれる場合は `InvalidInput`（`code == 0`）を返します。
  - 取得した値が妥当な UTF-8 でない場合も `InvalidEncoding` となります。
  - 環境変数名の大文字・小文字の扱いはホスト OS の規則に従います（POSIX は区別あり、Windows は区別なし）。
  - 子プロセスを起動する [`Process.run`](./process.md) は、現在のプロセスの環境変数とカレントディレクトリをそのまま継承します。
- **`Env.cwd ()`**:
  - 相対パスで [`File`](./file.md) や [`Dir`](./dir.md) を呼び出した際の起点となる作業ディレクトリ文字列を返します。Windows では `C:\work` のように `\` 区切りで返されます。

## OS バージョンと実行ファイルパスの取得

- **`Env.os ()`**: ホスト OS が報告するバージョン文字列を取得します。macOS では製品バージョン（`sysctlbyname("kern.osproductversion")`、例: `"15.1"`）、Linux ではカーネルリリース文字列（`uname` の `release`）、Windows では `RtlGetVersion` に基づく `"major.minor.build"` 形式が返されます。
- **`Env.exe ()`**: 呼び出した時点で OS に問い合わせ、現在実行中のバイナリの絶対パスを取得します。
  - **macOS / Linux**: macOS は `_NSGetExecutablePath` の結果を `realpath` で正規化したパス、Linux は `/proc/self/exe` のリンク先パスを返します。相対パスやシンボリックリンク経由で起動された場合も実体ファイルのパスに解決されます（Linux で実行中にバイナリファイルが削除された場合は末尾に `" (deleted)"` が付いたパスがそのまま返ります）。
  - **Windows**: `GetModuleFileNameW` が返すパスを正規化せずに返します（8.3 短縮名や大文字・小文字の表記はプロセス起動時の指定に従います）。
  - **文字コード検証**: OS から返されたバイト列が妥当な UTF-8（Windows では妥当な UTF-16）でない場合は、文字置換を行わず `InvalidEncoding`（`code == 0`）を返します。システムコール失敗時は `Os.Error.code` に POSIX `errno` または Win32 エラーコードが格納されます。
  - **`run` / `test` と `.app` バンドルでの挙動**: `tsuzuri run` や `tsuzuri test` ではコンパイラが一時生成した実行バイナリのパスが返ります。macOS アプリケーションバンドル（[`--emit app`](../../compiler/macos-app-bundle.md)）内では `.../Name.app/Contents/MacOS/Name` が返るため、同梱リソースは [`Path`](./path.md) を用いて `../Resources/...` へたどって参照します。なお、検疫属性（`com.apple.quarantine`）付きのバンドルを Finder から開いた際は Gatekeeper により読み取り専用の一時領域へ再配置（App Translocation）されたパスが返るため、バンドル外の周辺ファイルへの相対パス参照には依存しないでください。

```tsuzuri run=true%0Atrue
def main :: unit -> i32 = \() ->
    let version = Env.os ()
    IO.puts (match version with
        | Result.Ok text -> $"{text.length > 0}"
        | Result.Error error -> Os.message error)
    let executable = Env.exe ()
    IO.puts (match executable with
        | Result.Ok path -> $"{path.length > 0}"
        | Result.Error error -> Os.message error)
    0
```

## 対応環境

- **ネイティブ（Linux・macOS・Windows）**: 5 環境すべてで動作します。Windows では Win32 API で実装され、`Os.Error.code` は Win32 エラーコードとなります。
- **WebAssembly / WASI**: 既定の `wasm32` ターゲットでは `Env` の関数に到達するビルドが `E2000` で拒否されます。`--wasm-host wasi` 指定時は WASI preview1 の `args_get` / `environ_get` にコンパイルされ、`Env.cwd ()` は最初の preopen ディレクトリ名を返します（[WebAssembly](../../compiler/webassembly.md)）。WASI preview1 には OS バージョンや実行ファイルパスを取得するインターフェースが存在しないため、`Env.os ()` と `Env.exe ()` は `Os.Error { kind: Other, code: 52 }`（`ENOSYS`）を返します。

## 引数の順序

`Env` の公開関数はすべて単一引数（`unit` または変数名 `name`）を取るため、複数引数の順序選択はありません（[標準ライブラリの規約](../conventions.md)）。

## 公開 API（すべて `io def`）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Env.args` | `own unit -> Result<[string], Os.Error>` | プログラム名を除いたコマンドライン引数配列を取得 |
| `Env.var` | `string -> Result<Maybe<string>, Os.Error>` | 環境変数の値を取得（未設定時は `Ok None`） |
| `Env.cwd` | `own unit -> Result<string, Os.Error>` | カレントディレクトリのパス文字列を取得 |
| `Env.os` | `own unit -> Result<string, Os.Error>` | ホスト OS のバージョン文字列を取得 |
| `Env.exe` | `own unit -> Result<string, Os.Error>` | 実行中プロセス自身の実行ファイル絶対パスを取得 |

## 関連項目

- [IO](./io.md)
- [Os](./os.md)
- [File](./file.md)
- [Dir](./dir.md)
- [Path](./path.md)
- [Process](./process.md)
- [標準ライブラリの規約](../conventions.md)
- [WebAssembly](../../compiler/webassembly.md)

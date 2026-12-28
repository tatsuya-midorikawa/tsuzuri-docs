# File

`File` は、ファイルの読み書き・削除・メタデータ取得、およびクロスプラットフォームな標準ストリームアクセスを提供する標準モジュールです。一括操作および `open`・`read`・`write`・`flush`・`close`・`with_open` は遅延アクション `IO<Result<'a, Os.Error>>` を返し、実行されるまでシステムコールを発行しません。一方、呼び出し元バッファへ直接読み書きする `File.read_into`・`File.write_slice` はヒープ確保ゼロの同期呼び出しとして `Result` を直接返し、`File.stdin`・`File.stdout`・`File.stderr` は標準ストリームの `File.Handle` を返します。OS I/O の失敗はトラップや例外ではなく [`Os.Error`](./os.md) の値として返されます（ただしランタイムのメモリ確保に失敗した場合は言語仕様に従い安全にトラップします）。

ファイルシステム操作（一括読み書き・メタデータ・`open`・`read`・`write`・`flush`・`close`・`with_open`）にはパッケージ権限 `fs` が必要です。標準ストリーム取得（`File.stdin`・`File.stdout`・`File.stderr`）にはパッケージ権限 `stdio` が必要です。`File.read_into` と `File.write_slice` はオペークな `File.Handle` に対してのみ作用するため独自の権限を要求せず、ハンドルの取得元権限（`File.open` 由来なら `fs`、標準ストリーム由来なら `stdio`）に従います。これにより `fs` 権限を持たない CLI フィルタでも `stdio` 権限のみでバイナリ標準入出力を行えます。権限の宣言と検査の詳細は [パッケージ管理](../../modules/packages.md) を参照してください。

## 要点

- ファイル全体を一括で読み書きする関数（`reads`・`write_all` など）、`File.Handle` で部分的に読み書きする関数（`open`・`read`・`write`・`read_into`・`write_slice` など）、および標準ストリームハンドル取得関数（`stdin`・`stdout`・`stderr`）で構成されます。
- `File.read_into` と `File.write_slice` は呼び出し元のスライスへ OS バッファを直接読み書きする同期 API であり、ヒープ確保・中間コピーが 0 回で `@no_alloc` 関数内でも使用できます。
- `File.stdin`・`File.stdout`・`File.stderr` は全 5 ホストおよび `--wasm-host wasi` でバイナリ無変換の標準ストリームハンドルを提供し、`File.close` による誤クローズから保護されます。
- オープンしたハンドルの確実なクローズには `File.with_open` を使用します（`File.Handle` は `Drop` を実装しないため、`use` 束縛では自動クローズされません）。
- `writes` と `write_all` は既存ファイルを切り詰めてから書き込むため、原子的な置換ではありません。
- 事前チェック用の `exists` 関数は提供されません（TOCTOU 競合を避けるため、目的の操作を実行して `Result` で分岐します）。
- 既定の `wasm32` では到達時に `E2000` となり、`--wasm-host wasi` 指定時は WASI preview1 の preopen ディレクトリおよび標準ディスクリプタ 0〜2 経由で動作します。

## ファイル全体の一括読み書きと削除

相対パスは実行時点のカレントディレクトリを起点として OS が解決します。パスの `string` は `own string` として渡されるため、同じパス文字列を複数回使う場合は文字列補間 `$"..."` などで新しい所有文字列を渡します。

```tsuzuri run=hello%0Ahello%0Aworld%0Aremoved%0Anot-found
def show_text :: own Result<string, Os.Error> -> string
fn show_text result =
    match result with
    | Result.Ok text -> text
    | Result.Error error ->
        match error.kind with
        | Os.NotFound -> "not-found"
        | _ -> Os.message error

def main :: unit -> i32 = \() ->
    let path = "_tsuzuri_ref_file_note.txt"
    let! _ = File.rm $"{path}"
    let! _ = File.writes $"{path}" "hello\n"
    let! first = File.reads $"{path}"
    do! IO.print (show_text first)
    let! _ = File.append $"{path}" "world"
    let! both = File.reads $"{path}"
    do! IO.puts (show_text both)
    let! removed = File.rm $"{path}"
    do! IO.puts (if Result.is_ok (ref removed) then "removed" else "failed")
    let! missing = File.reads $"{path}"
    do! IO.puts (show_text missing)
    0
```

- `File.writes` / `File.write_all` はファイルが存在しなければ新規作成し、存在すれば長さ 0 に切り詰めてから書き込みます。書き込み途中で障害が発生した場合、部分的に書き込まれたファイルが残ります。
- `File.append` はファイルが存在しなければ作成し、存在すれば末尾へ UTF-8 バイト列を追記します。
- ネイティブランタイムは、ファイル全体の読み書き（`File.read_all`・`File.reads`・`File.write_all`・`File.writes`・`File.append`）とハンドルへの書き込みを、1 回の `read`・`write`（Windows は `ReadFile`・`WriteFile`）あたり最大 1 GiB（$2^{30}$ バイト）に分けて繰り返します（macOS の `read(2)`・`write(2)` は `INT_MAX` を超えるリクエストを拒否するため）。そのため 1 GiB を超える書き込みは複数回のシステムコールになり、同じファイルへ並行して追記する別の書き込みや、同じハンドルへ別の tzroutine が並行して行う書き込みが間に入ることがあります。また `File.read_all` は通常ファイルを一時バッファへ複製せず、ファイルサイズちょうどの単一バッファへ直接読み込みます（読み込み中にサイズが変化した場合は動的に伸縮します）。さらに `File.reads` は、読み込んだバイト列がすべて ASCII でコンパクト文字列のヒープ格納長（16 バイト以上）である場合、その読み込みバッファを複写せずに Latin-1 `string` のバッファとしてそのまま引き継ぎ、ピークメモリ使用量を抑えます（`Os.decode` は従来どおり複写します）。
- `File.rm` は通常ファイルまたはシンボリックリンク自身を削除します（リンク先のターゲットは削除しません）。ディレクトリの削除には [`Dir.rm`](./dir.md) を使用します。

## エンコーディング・BOM・メタデータ

`read_all` と `write_all` は任意のバイト列をそのまま扱います。一方、`reads` はファイル全体を厳密な UTF-8 として検証し、不正なバイト列が 1 バイトでも含まれていれば部分文字列を返さず `InvalidEncoding` エラーを返します。先頭に UTF-8 BOM（`EF BB BF`、`U+FEFF`）がある場合は除去せず先頭文字として保持します。

`File.stat` はシンボリックリンクを辿った先の情報を返し、`File.lstat` はリンク自身の情報を返します。

```text
union EntryKind = Regular | Directory | Symlink | Other
record Metadata { kind: EntryKind, size: i64, modified_ns: i64 }
```

- `EntryKind` の `Symlink` は `lstat` からのみ返されます（リンク切れのシンボリックリンクに対し、`stat` は `NotFound`、`lstat` は `Symlink` を返します）。`Other` はデバイス・ソケット・名前付きパイプなどを表します。
- `size` はファイルのバイト数です（ディレクトリに対する値は OS 依存であり、配下ファイルの合計サイズではありません）。
- `modified_ns` は `1970-01-01T00:00:00Z` からの経過ナノ秒です。`i64` の範囲を超えるタイムスタンプは上下限に飽和丸めされます。

```tsuzuri run=true%202%0Ainvalid%20encoding%0A1%0Afile%201%0Aremoved
def main :: unit -> i32 = \() ->
    let path = "_tsuzuri_ref_file_bin.bin"
    let! _ = File.rm $"{path}"
    let! _ = File.write_all $"{path}" [239ubyte, 187ubyte, 191ubyte, 65ubyte]
    let! text = File.reads $"{path}"
    do! IO.puts (match text with
        | Result.Ok value -> $"{value[0] == 65279i16u} {value.length}"
        | Result.Error error -> Os.message error)
    let! _ = File.write_all $"{path}" [255ubyte]
    let! bad = File.reads $"{path}"
    do! IO.puts (match bad with
        | Result.Ok _ -> "unexpected"
        | Result.Error error -> Os.message error)
    let! raw = File.read_all $"{path}"
    do! IO.puts (match raw with
        | Result.Ok data -> $"{data.length}"
        | Result.Error error -> Os.message error)
    let! meta = File.stat $"{path}"
    do! IO.puts (match meta with
        | Result.Ok info ->
            match info.kind with
            | File.Regular -> $"file {info.size}"
            | File.Directory -> "dir"
            | File.Symlink -> "link"
            | File.Other -> "other"
        | Result.Error error -> Os.message error)
    let! removed = File.rm $"{path}"
    do! IO.puts (if Result.is_ok (ref removed) then "removed" else "failed")
    0
```

## ハンドル操作と自動クローズ

巨大なファイルをチャンク単位で処理する場合や、上書きを禁止して新規作成したい場合は、`File.Mode` を指定して `File.open` または `File.with_open` を使用します。

| モード | 動作 |
| --- | --- |
| `File.Read` | 既存ファイルを読み取り専用で開く（存在しなければ `NotFound`） |
| `File.Write` | ファイルを新規作成、または既存ファイルを切り詰めて書き込み用に開く |
| `File.Append` | ファイルを新規作成、または既存ファイルの末尾追記用に開く |
| `File.CreateNew` | ファイルが存在しない場合のみ新規作成して書き込み用に開く（存在すれば `AlreadyExists`） |

### `File.with_open` と `use` の違い

`File.Handle` は世代番号付きのオペークな `Copy` 値です。標準ライブラリの型は `Drop` 型クラスを実装せず（また `Drop` 実装型は `IO` の `let!` 継続をまたいで保持できないため）、**`use h = ...` 構文で `File.Handle` を束縛することはできません**（`E1005`）。ハンドルを放置したままスコープを抜けても自動では閉じられず、プロセス終了時まで OS ディスクリプタが保持されます。

スコープ終了時の確実なクローズには **`File.with_open`** を使用してください。`with_open` はファイルを開いてコールバックの `IO` アクションを実行し、コールバックの結果にかかわらず返却前に必ず `File.close` を実行します（クローズ自体が失敗した場合はその `Os.Error` が外側の `Error` として返されます）。

> **注意**: `with_open` のコールバック内部で手動の `File.close` を呼ばないでください。外側の自動クローズが二重クローズ（`InvalidInput`）となり、コールバックの戻り値が失われます。

```mermaid
sequenceDiagram
    participant Caller
    participant WithOpen as File.with_open
    participant Body as コールバック
    Caller->>WithOpen: path, mode, body
    WithOpen->>Body: handle
    Body-->>WithOpen: value
    WithOpen->>WithOpen: File.close handle
    WithOpen-->>Caller: Result<value, Os.Error>
```

```tsuzuri run=wrote%0Ahi%0Aalready-exists%0Aremoved
def main :: unit -> i32 = \() ->
    let path = "_tsuzuri_ref_file_stream.txt"
    let! _ = File.rm $"{path}"
    let! outcome = File.with_open $"{path}" File.Write (\handle ->
        File.write handle [104ubyte, 105ubyte])
    do! IO.puts (match outcome with
        | Result.Ok (Result.Ok _) -> "wrote"
        | Result.Ok (Result.Error error) -> Os.message error
        | Result.Error error -> Os.message error)
    let! content = File.reads $"{path}"
    do! IO.puts (Result.or "?" content)
    let! exclusive = File.open $"{path}" File.CreateNew
    match exclusive with
    | Result.Ok handle ->
        let! _ = File.close handle
        do! IO.puts "unexpected"
    | Result.Error error ->
        do! IO.puts (match error.kind with
            | Os.AlreadyExists -> "already-exists"
            | _ -> Os.message error)
    let! removed = File.rm $"{path}"
    do! IO.puts (if Result.is_ok (ref removed) then "removed" else "failed")
    0
```

### `read`・`write`・`flush`・`close` のコントラクト

- `File.read handle count` は最大 `count` バイトを読み取ります。空配列 `[]` は EOF を表し、`count` 未満の非空配列は単発のシステムコールで得られた部分読み取り（EOF とは限らない）を表します。`count < 0` または `count > 2^30`（1 GiB 超）、および `Read` モード以外のハンドルは `InvalidInput` です。
- `File.write handle data` は `data` の全バイトを書き切るまでシステムコールを繰り返します。ランタイム内にユーザー空間バッファを持たないため、`write` が `Ok ()` を返した時点でデータは OS カーネルへ渡っています。`Read` モードのハンドルへの書き込みは `InvalidInput` です。
- `File.flush handle` はハンドルが有効なオープン状態であることを確認します（ランタイム側のバッファリングはありません）。
- `File.close handle` はハンドルを閉じます。OS がクローズ失敗を返した場合でもハンドルは無効化され、閉じたハンドルに対する再度の `read`・`write`・`read_into`・`write_slice`・`flush`・`close` は他の新しいファイルと誤認されることなく確実に `InvalidInput` となります。標準ストリームハンドル（`File.stdin`・`File.stdout`・`File.stderr`）に対して呼んだ場合はディスクリプタを閉じず `InvalidInput` を返します。
  - **使用途中のクローズ**: 別の `tzroutine` が読み書きを実行中のハンドルを `File.close` した場合、`File.close` はハンドルを即座に無効化し、実行中の読み書きは開始時点のファイルに対して完了します。無効化の後に開始した操作は `InvalidInput` です。OS のディスクリプタ（Windows ではファイルハンドル）は実行中の最後の操作が終了するまで閉じられず、それまで番号が再利用されないため、並行して開かれた別のファイルへ読み書きが到達することはありません。
    - **通常ファイル**（POSIX はオープン時の `fstat` が `S_ISREG`、Windows は `GetFileType` が `FILE_TYPE_DISK` と判定したもの）: `File.close` は、実行中の読み書きの終了を待ってからディスクリプタを閉じ、OS のクローズの結果を返します。`File.close` が戻った時点でディスクリプタは閉じているので、直後に同じファイルを排他的に開く操作などが、閉じ残りのディスクリプタで失敗することはありません。待機中の tzroutine は論理プロセッサ P を手放すので、`TSUZURI_MAXPROCS=1` でも実行中の読み書きは進行します。ただし、OS が通常ファイルに分類する特殊ファイル（Linux の `/proc/kmsg` や tracefs の `trace_pipe` など）や応答しないネットワーク共有・FUSE 上のファイルで実行中の読み書きが終了しない場合、別スレッドまたは別 tzroutine からの `File.close` もその読み書きが終了するまで待機し続け、戻りません。
    - **送信中の `Net.send_file`**: そのファイルを送信中の [`Net.send_file`](./net.md) は、呼び出しの間、ファイルへの独自の参照（Windows は再オープンした別のハンドル、POSIX は複製したディスクリプタ）を保持し、`File.close` はその送信の終了を待ちません。送信が終わるまで、Windows の排他オープンは共有違反で失敗します。
    - **通常ファイル以外**（パイプ、FIFO、端末、デバイス）: 読み取りが終了しない場合があるため、`File.close` は待たずに `Ok ()` を返し、ディスクリプタは実行中の最後の操作が終了した時点で閉じられます。この場合に限り、OS のクローズのエラーは報告先が存在しないため破棄されます。
    - `File.close` は実行中の読み取り（パイプなどのブロックする読み取りを含む）を中断しません。

### バッファ再利用読み書き（`read_into`・`write_slice`）

`File.read` は呼び出しごとに新規配列を確保し、`File.write` は所有配列 `own [ubyte]` を消費します。大量のチャンク処理でヒープ確保と中間コピーを排除するには、呼び出し元のスライスへ直接読み書きする同期 API の `File.read_into` と `File.write_slice` を使用します。

- **同期呼び出しである理由**: `IO<'a>` は再利用可能な `Copy` クロージャ `unit -> 'a` を内包するため、`Capture` 規則（`E1005`）により排他スライス `ref mut [ubyte..]` を捕捉できず、クロージャ構築に伴うヒープ確保も生じます。同期直接呼び出しとすることで排他借用の寿命を呼び出し区間内に完結させ、**ヒープ確保 0 回・中間 `memcpy` 0 回**および `@no_alloc` 適合を同時に満たします（`pure def` からの呼び出しは副作用検査により `E1029` で拒否されます）。
- **`File.read_into handle buffer`**（`own Handle -> ref mut [ubyte..] -> Result<i64, Os.Error>`）: OS の `read`（POSIX）／Win32 `ReadFile`（Windows）／WASI `fd_read` で `buffer` の領域へ直接書き込み、読み取ったバイト数 `0 ..= buffer.length` を `Ok n` で返します。`buffer.length == 0` または $2^{30}$（1 GiB）超過、および読み取り不可ハンドルは `InvalidInput`（`code = 0`）を返すため、`Ok 0` は常に EOF を一意に表します。POSIX・WASI では `EINTR` を自動再試行し、Windows ではパイプ終端の `ERROR_BROKEN_PIPE` を EOF（`Ok 0`）として扱います。
- **`File.write_slice handle slice`**（`own Handle -> ref [ubyte] -> Result<unit, Os.Error>`）: 借用スライス `slice` の全バイトをコピー・ヒープ確保なしで書き切ります（部分書き込み時はループで継続し、POSIX・WASI では `EINTR` を自動再試行します）。`slice.length == 0` は有効な書き込み可能ハンドルで `Ok ()` を返します（書き込み不可ハンドルは `InvalidInput`）。
- **POSIX パイプ書込み時の `SIGPIPE` 抑止**: POSIX（macOS・Linux）でリーダ側が閉じたパイプやソケットへ書き込む際、ランタイムはプロセス全体の `SIGPIPE` 設定を変更せずに `EPIPE`（`Os.Other`、`code` に `EPIPE`）を返します。`File.open` で開いた通常のファイル（FIFO・ソケット以外）ではシグナル操作を省略し、開いた FIFO・ソケットでは Linux は書き込みスレッドの `pthread_sigmask`、macOS は記述子単位の `F_SETNOSIGPIPE` を使用します。標準出力・標準エラー出力では、Linux とシングルスレッドの macOS は `pthread_sigmask`、マルチスレッドの macOS では書き込み区間のみ `F_SETNOSIGPIPE` を一時設定・復元します（相手切断済みソケットが `EINVAL` を返した場合は `write` せずに `EPIPE` を返却し、空書き込みは無操作で `Ok ()` を返します）。`File.write`・`File.write_all`・`File.writes`・`File.append` も同一の書き込みループを共有します。
- **`tzroutine` との協調**: `read_into`・`write_slice` はブロッキング I/O フックで囲まれており、パイプや標準入力を待機する `tzroutine` は待機中にワーカー P を手放します。

```tsuzuri run=total%3D6%20eof%3Dtrue%20empty_err%3Dtrue%20text%3Dabcdef%0Aremoved
def is_invalid :: own Os.Error -> bool
fn is_invalid error =
    match error.kind with
    | Os.InvalidInput -> true
    | _ -> false

def main :: unit -> i32 = \() ->
    let path = "_tsuzuri_ref_file_buf.bin"
    let! _ = File.rm $"{path}"
    let payload = [97ubyte, 98ubyte, 99ubyte, 100ubyte, 101ubyte, 102ubyte]
    let! _ = File.with_open $"{path}" File.Write (\handle ->
        IO.pure (File.write_slice handle (ref payload)))
    let! read_result = File.with_open $"{path}" File.Read (\handle ->
        IO.map (\() -> {
            let mut buf = Array.create 4 0ubyte;
            let mut acc = Array.create 6 0ubyte;
            let mut total = 0;
            let mut eof = false;
            while !eof do
                match File.read_into handle (ref mut buf) with
                | Result.Ok 0 -> eof = true
                | Result.Ok n ->
                    Array.blit 0 total n (ref buf) (ref mut acc)
                    total = total + n
                | Result.Error _ -> eof = true;
            let empty_err = match File.read_into handle (ref mut buf[0 ..< 0]) with
                | Result.Error e -> is_invalid e
                | Result.Ok _ -> false;
            let text = Result.or "?" (Os.decode acc);
            $"total={total} eof={eof} empty_err={empty_err} text={text}"
        }) (IO.pure ()))
    do! IO.puts (Result.or "failed" read_result)
    let! removed = File.rm $"{path}"
    do! IO.puts (if Result.is_ok (ref removed) then "removed" else "failed")
    0
```

### 標準ストリームハンドル（`stdin`・`stdout`・`stderr`）

`File.stdin ()`・`File.stdout ()`・`File.stderr ()`（いずれも `own unit -> Handle`）は、プロセスの標準入力・標準出力・標準エラー出力をクロスプラットフォームなバイナリストリームハンドルとして返します。`"/dev/stdin"` のような POSIX 固有パスに依存せず、全 5 ホスト（`darwin-arm64`・`linux-x64`・`linux-arm64`・`win32-x64`・`win32-arm64`）および `--wasm-host wasi` で統一的に動作します。

- **方向と予約ハンドル**: 内部的に負の予約識別子（`-1`・`-2`・`-3`）を用い、通常の `File.open` が発行するハンドルと衝突しません。`stdin` は読み取り専用、`stdout`・`stderr` は書き込み専用であり、逆方向の操作は `InvalidInput` になります。
- **バイナリ無変換とホスト別のディスクリプタ検証**:
  - **Windows ネイティブ**: CRT のテキストモード変換（`\r\n` 変換や `0x1A` Ctrl-Z での EOF 打ち切り）を避けるため、Win32 `GetStdHandle` と `ReadFile`・`WriteFile` を直接呼び出します。0 バイト書き込みおよび `flush` 時には `GetFileType` で標準ハンドルの有効性を検証します。
  - **POSIX（macOS・Linux）**: 標準ディスクリプタ `0`・`1`・`2` を直接使用し、0 バイト書き込みおよび `flush` 時には `fcntl(F_GETFD)` でディスクリプタの有効性を検証します。
  - **WASI（`--wasm-host wasi`）**: 標準ディスクリプタ `0`・`1`・`2` を使用し、0 バイトの `write_slice`・`write` および `flush` 時には WASI の `fd_fdstat_get` でディスクリプタの有効性を検証します。
  - Windows GUI サブシステム等で標準ハンドルが不在（`NULL` / `INVALID_HANDLE_VALUE`）の場合や、POSIX・WASI で標準ディスクリプタ 0〜2 が閉じている場合は、読み書き・フラッシュ時に `Os.Error` を返します。
- **`File.close` に対する保護**: 標準ストリームハンドルはプロセス共有資源であるため、`File.close` へ渡された場合は OS のディスクリプタ・ハンドルを閉じずに `InvalidInput`（`code = 0`）を返します。直後も標準ストリームおよび `IO.puts` 等はそのまま利用できます。
- **最小権限（`stdio`）**: `File.stdin`・`File.stdout`・`File.stderr` は `stdio` 権限に分類され、`File.read_into`・`File.write_slice` はハンドル取得元の権限に従うため、`fs` 権限なしでバイナリ標準入出力フィルタを構成できます（`File.read`・`File.write`・`File.flush`・`File.close` は `fs` 権限を要します）。

```tsuzuri run=hello%20stdout%0Aclose_guard%3Dtrue%20stdin_write_err%3Dtrue
def is_invalid :: own Os.Error -> bool
fn is_invalid error =
    match error.kind with
    | Os.InvalidInput -> true
    | _ -> false

def main :: unit -> i32 = \() ->
    let msg = [104ubyte, 101ubyte, 108ubyte, 108ubyte, 111ubyte, 32ubyte, 115ubyte, 116ubyte, 100ubyte, 111ubyte, 117ubyte, 116ubyte, 10ubyte]
    let _ = File.write_slice (File.stdout ()) (ref msg)
    let! closed = File.close (File.stdout ())
    let close_guard = match closed with
        | Result.Error e -> is_invalid e
        | Result.Ok _ -> false
    let stdin_write_err = match File.write_slice (File.stdin ()) (ref [65ubyte]) with
        | Result.Error e -> is_invalid e
        | Result.Ok _ -> false
    do! IO.puts $"close_guard={close_guard} stdin_write_err={stdin_write_err}"
    0
```

## エラー分類と対応環境

| 失敗原因 | `Os.ErrorKind` |
| --- | --- |
| ファイルまたは途中の親ディレクトリが存在しない | `NotFound` |
| アクセス権限不足、読み取り専用ファイルへの書き込み・削除、Windows の共有違反 | `PermissionDenied` |
| `CreateNew` 指定時に対象パスが既に存在する | `AlreadyExists` |
| ディレクトリをファイルとして開いた、パスに NUL を含む、閉じたハンドル、範囲外の `count` | `InvalidInput` |
| パスや書き込み文字列の孤立サロゲート、`reads` での不正な UTF-8 | `InvalidEncoding` |
| ディスク容量不足や I/O 障害など上記以外の失敗 | `Other` |

- **Windows ネイティブ**: Win32 API（UTF-16）で動作し、`/` と `\` の両方を区切りとして受け付けます。UTF-16 で 248 コード単位以上のパスは自動的に絶対パス化と `\\?\` プレフィックス付与が行われるため、`MAX_PATH` を超える深い階層も扱えます。`Os.Error.code` には Win32 エラーコードが入ります。
- **WebAssembly / WASI**: 既定の `wasm32` ターゲット（ホストインポートなし）では `File` の関数に到達するビルドが `E2000` で拒否されます（`tsuzuri check` では報告されません）。`--wasm-host wasi` を指定すると WASI preview1 の preopen ディレクトリを基準に動作します（[WebAssembly](../../compiler/webassembly.md)）。なお WASI の `File.stat` / `File.lstat` が返す `modified_ns` は WASI の符号なし 64 ビット時刻を符号付き 64 ビット整数として解釈するため、1970 年より前の時刻は負値として表され、2262 年以降の時刻とは区別できません。

## 引数の順序

`File` モジュールは OS リソースを扱うモジュールとして引数順規則のリソースハンドル免除対象です（[標準ライブラリの規約](../conventions.md)）。一括操作では対象パス `path` が第1引数（`File.writes path text`）、ハンドル操作では `File.Handle` が第1引数（`File.read handle count`、`File.write handle data`、`File.read_into handle buffer`、`File.write_slice handle slice`）に置かれます。

## 公開 API

### 型定義

```text
union Mode = Read | Write | Append | CreateNew
record Handle // 不透明（opaque）、Copy
union EntryKind = Regular | Directory | Symlink | Other
record Metadata { kind: EntryKind, size: i64, modified_ns: i64 }
```

### 一括ファイル操作・メタデータ（8 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `File.read_all` | `own string -> IO<Result<[ubyte], Os.Error>>` | ファイル全体をバイト配列として読み取る（通常ファイルは一時バッファを介さず単一バッファへ直接読み込み） |
| `File.reads` | `own string -> IO<Result<string, Os.Error>>` | ファイル全体を UTF-8 文字列として読み取る（BOM は保持。全 ASCII のヒープ長ファイルは読み込みバッファを無複写で引き継ぐ） |
| `File.write_all` | `own string -> own [ubyte] -> IO<Result<unit, Os.Error>>` | ファイルを作成または切り詰めてバイト配列を書き込む |
| `File.writes` | `own string -> own string -> IO<Result<unit, Os.Error>>` | ファイルを作成または切り詰めて UTF-8 文字列を書き込む |
| `File.append` | `own string -> own string -> IO<Result<unit, Os.Error>>` | ファイル末尾へ UTF-8 文字列を追記（未存在時は新規作成） |
| `File.rm` | `own string -> IO<Result<unit, Os.Error>>` | ファイルまたはシンボリックリンクを削除 |
| `File.stat` | `own string -> IO<Result<File.Metadata, Os.Error>>` | シンボリックリンクを辿ってメタデータを取得 |
| `File.lstat` | `own string -> IO<Result<File.Metadata, Os.Error>>` | シンボリックリンクを辿らずにパス自身のメタデータを取得 |

### ハンドル操作（8 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `File.open` | `own string -> own File.Mode -> IO<Result<File.Handle, Os.Error>>` | 指定モードでファイルを開きハンドルを返す |
| `File.read` | `own File.Handle -> own i64 -> IO<Result<[ubyte], Os.Error>>` | 最大 `count` バイト読み取る（空配列は EOF） |
| `File.write` | `own File.Handle -> own [ubyte] -> IO<Result<unit, Os.Error>>` | バイト配列の全要素を書き込む |
| `File.read_into` | `own File.Handle -> ref mut [ubyte..] -> Result<i64, Os.Error>` | 呼び出し元の排他スライスへ直接読み込む（確保・コピー 0 回、`0` は EOF） |
| `File.write_slice` | `own File.Handle -> ref [ubyte] -> Result<unit, Os.Error>` | 共有スライスの全バイトを直接書き込む（確保・コピー 0 回、`EINTR` 再試行・POSIX `SIGPIPE` 抑止） |
| `File.flush` | `own File.Handle -> IO<Result<unit, Os.Error>>` | ハンドルの有効性を検査する |
| `File.close` | `own File.Handle -> IO<Result<unit, Os.Error>>` | ハンドルを閉じて無効化する（標準ストリームは `InvalidInput`） |
| `File.with_open` | `Capture<'a> => own string -> own File.Mode -> own (File.Handle -> IO<'a>) -> IO<Result<'a, Os.Error>>` | ファイルを開いてコールバックを実行し、復帰前に必ず閉じる |

### 標準ストリーム（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `File.stdin` | `own unit -> File.Handle` | プロセスの標準入力（読み取り専用・バイナリ無変換、`stdio` 権限） |
| `File.stdout` | `own unit -> File.Handle` | プロセスの標準出力（書き込み専用・バイナリ無変換、`stdio` 権限） |
| `File.stderr` | `own unit -> File.Handle` | プロセスの標準エラー出力（書き込み専用・バイナリ無変換、`stdio` 権限） |

## 関連項目

- [IO](./io.md)
- [Dir](./dir.md)
- [Path](./path.md)
- [Os](./os.md)
- [Net](./net.md)
- [標準ライブラリの規約](../conventions.md)
- [リソース管理とアサーション](../../expressions/resources-and-assertions.md)
- [所有権とムーブ](../../ownership/ownership-and-move.md)
- [Drop とリソース解放](../../ownership/drop.md)
- [WebAssembly](../../compiler/webassembly.md)

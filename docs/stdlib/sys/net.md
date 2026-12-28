# Net

`Net` は、TCP ストリーム・TCP リスナー・UDP ソケット・Unix ドメインストリームソケット（`AF_UNIX`）による通信、厳密な IPv4 / IPv6 アドレス解析・整形、および名前解決を提供する opt-in 標準モジュールです。ソースコード中に `Net` 識別子が現れたときのみ読み込まれ、モジュール内の型やケースは常に `Net.Address`・`Net.ListenOptions`・`Net.Write`・`Net.TimedOut` のように修飾して参照します。

ソケット操作および名前解決（`Net.resolve`）にはパッケージ権限 `net` が必要です。純粋なアドレス解析・整形（`parse_address`・`address_text` など）、`default_listen_options`、およびハンドルに保持されたアドレスの取得には権限は不要です。

> **TLS 非対応とセキュリティ上の注意**: 現在の標準ライブラリ `Net` は**平文の TCP / UDP / Unix ドメインソケットのみを扱い、TLS（暗号化・サーバー証明書検証）には対応していません**（TLS は標準ライブラリではなく外部パッケージとして提供する設計方針です）。受信データおよび UDP の送信元アドレスは認証されないため、平文のソケット上で機密情報を送信しないでください。

## 要点

- ソケット入出力は遅延アクション `IO<Result<'a, Os.Error>>` を返す基本関数に加え、借用スライスや [`Context`](../sync/context.md) をヒープ確保ゼロかつ借用安全に扱うための即時関数（`read_into*`・`write_slice*`・`write_vectored*`・ファイル送信の `send_file*` および `*_ctx` 関数群、戻り値型 `Result<'a, Os.Error>`）を提供します。いずれも [`tzroutine`](../../concurrency/tzroutine.md) 内ではランタイムの netpoller により OS スレッドをブロックせず当該 tzroutine のみを待機させます（旧 `*_async` 関数群は廃止され `E1040` となります）。
- `Net.TcpStream`・`Net.TcpListener`・`Net.UdpSocket`・`Net.UnixStream`・`Net.UnixListener` は世代管理されたオペークな `Copy` ハンドルです。自動クローズされないため、`Net.with_connection` などのスコープ関数か明示的な `close*` を使用します。
- 待機期限はミリ秒指定の `Maybe<i64>`（`None` は無期限、`Some ms` は `1..=2_147_483_647` ミリ秒）または `ref Context`（`*_ctx` 関数群：キャンセル時はソケットを閉じずに `Os.Interrupted`、期限切れ時は `Net.TimedOut` で即時起床）で制御できます。
- 新規配列を確保する `read*` と `recv_from*` はメモリ枯渇を防ぐため最大受信バイト数（`1..=16_777_216`、上限 16 MiB）を指定し、呼び出し元のバッファを再利用する `read_into*` は `ref mut [ubyte..]` へ直接受信します。
- `Net.resolve` は曖昧な数値表記（`127.1`・8 進・16 進・全角数字など）を OS リゾルバへ渡さず、`parse_ip` と同一の厳密な規則で検証します。

## IP アドレスの解析と整形

`parse_address` は `"127.0.0.1:8080"` や `"[::1]:443"` のようなポート付きソケットアドレスを解析し、`parse_ip port text` はポートを含まない IP アドレス文字列とポート番号（`0..=65535`）から `Net.Address` を構築します。純粋関数のため、既定の `wasm32` を含む全ターゲットでインポートなしに動作します。

```tsuzuri run=127.0.0.1:8080%0A[2001:db8::1]:443%0A[::ffff:c000:201]:53%0Anone%0Anone%0Anone%0Atrue%2053
def show_addr :: ref string -> string
fn show_addr input =
    match Net.parse_address input with
    | Maybe.Some addr -> Net.address_text addr
    | Maybe.None -> "none"

def main :: unit -> i32 = \() ->
    do! IO.puts (show_addr "127.0.0.1:8080")
    do! IO.puts (show_addr "[2001:DB8:0:0:0:0:0:1]:443")
    let mapped = Maybe.get (Net.parse_ip 53 "::ffff:192.0.2.1")
    do! IO.puts (Net.address_text mapped)
    do! IO.puts (show_addr "127.1:80")
    do! IO.puts (show_addr "010.0.0.1:80")
    do! IO.puts (show_addr "[fe80::1%en0]:80")
    do! IO.puts $"{Net.is_ipv6 mapped} {Net.port mapped}"
    0
```

- **厳密な構文規則**: `inet_aton` が許容する短縮形（`127.1`）、16 進表記（`0x7f.0.0.1`）、先頭ゼロ（`010.0.0.1`）、空白文字、および IPv6 ゾーン識別子（`%en0`）はすべて `None` として拒否します。これにより、アクセス制御リストの文字列検査と実際の接続先解釈が食い違う脆弱性を防ぎます。
- **RFC 5952 正規化出力**: `ip_text` と `address_text`（および `Display<Net.Address>`）は IPv6 アドレスを小文字 16 進・先頭ゼロ省略・最長の連続ゼログループ `::` 圧縮で出力します。`Address` は `Copy`・`Eq`・`Hash`・`Display` を実装します。

## TCP 通信（リスナーとストリーム）

`Net.bind` で待ち受けソケット（ポート `0` を指定すると OS が空きポートを割り当て、`Net.local_addr` で確定ポートを取得可能）を作成し、`Net.connect` と `Net.accept` で双方向の `Net.TcpStream` を確立します。`with_listener`・`with_connection`・`with_accepted` を使うと、本体の成否にかかわらずスコープ脱出前に確実にハンドルが閉じられます。

```tsuzuri run=ping%20->%20pong
def decode_ascii :: own [ubyte] -> string
fn decode_ascii bytes =
    match Utf8String.from_bytes bytes with
    | Maybe.Some text -> String.from_utf8 text
    | Maybe.None -> "?"

def exchange :: own Net.TcpStream -> own Net.TcpStream -> IO<string>
fn exchange client server = IO {
    let! s1 = Net.write client (Utf8String.to_bytes u8"ping") (Maybe.Some 1000)
    let! r1 = Net.read server 16 (Maybe.Some 1000)
    let! s2 = Net.write server (Utf8String.to_bytes u8"pong") (Maybe.Some 1000)
    let! r2 = Net.read client 16 (Maybe.Some 1000)
    return match (s1, r1, s2, r2) with
        | (Result.Ok _, Result.Ok req, Result.Ok _, Result.Ok res) ->
            $"{decode_ascii req} -> {decode_ascii res}"
        | _ -> "failed"
}

def main :: unit -> i32 = \() ->
    let loopback = Maybe.get (Net.parse_ip 0 "127.0.0.1")
    let! result = Net.with_listener loopback (\listener ->
        Net.with_connection (Net.local_addr listener) (Maybe.Some 1000) (\client ->
            Net.with_accepted listener (Maybe.Some 1000) (\server -> exchange client server)))
    do! IO.puts (match result with
        | Result.Ok (Result.Ok (Result.Ok line)) -> line
        | _ -> "failed")
    0
```

- **`Net.read stream count timeout`**: `count` は `1..=16_777_216`（16 MiB）の範囲で指定します（範囲外は `InvalidInput`）。到着済みのデータ（最大 `count` バイト）を 1 回の受信で返すため、`count` 未満のバイト数は正常な部分読み取りです。**長さ 0 の空配列 `[]` は相手側が送信を終了したこと（EOF）**を表します。
- **`Net.write stream data timeout`**: `data` の全バイトを送信し終えるか、タイムアウト・エラーが発生するまで送信を繰り返します。相手が切断済みのソケットへ書き込んでも `SIGPIPE` でプロセスが異常終了することはなく、`ConnectionReset` 相当の `Error` が返ります。
- **ゼロ確保のスライス送受信とスキャッタ・ギャザー送信（`read_into`・`write_slice`・`write_vectored`）**:
  - `Net.read_into stream buffer timeout` は呼び出し元の可変スライス `ref mut [ubyte..]` へヒープ確保・中間コピーなしで直接受信し、読み取ったバイト数を `Result<i64, Os.Error>` で返します（`0` は EOF、またはオープン状態のストリームに空スライスを渡した場合）。
  - `Net.write_slice stream data timeout` は共有スライス `ref [ubyte]` を消費せずに全バイト送信し、`Net.write_vectored stream chunks timeout` は複数スライス `ref [ref [ubyte]]` を事前連結コピーなしにスキャッタ・ギャザー送信（POSIX は `sendmsg` + `MSG_NOSIGNAL`、Windows は `WSASend`、空チャンク自動スキップ、`IOV_MAX` 超過時のバッチ分割、部分送信時のオフセット再開）します。
  - これらは借用スライスが未実行の `IO` サンクへ脱出することを防ぎ、Tsuzuri ヒープ確保を 0 回にするため直接 `Result` を返す即時関数となっており、`@no_alloc` 関数内からも呼び出せます。
- **カーネル内ゼロコピーのファイル送信（`send_file`・`send_file_unix`）**:
  - `Net.send_file stream file offset count timeout` は、開いている [`File.Handle`](file.md) の `offset` バイト目から最大 `count` バイトを `TcpStream` へ送信し、送信したバイト数を `Result<i64, Os.Error>` で返します（`Net.send_file_unix` は `UnixStream` へ同じ処理します）。データはカーネル内でページキャッシュからソケットへ転送され（Linux・macOS は `sendfile`、Windows は 64 KiB を超える送信で `TransmitFile`）、プログラムのメモリを経由せず、Tsuzuri ヒープ確保も 0 回です（`@no_alloc` 関数内から呼び出せる即時関数）。
  - 戻り値が `count` 未満になるのは、ファイルが先に終端へ達した場合のみです（`offset` がファイル長以上なら、ファイルシステムの最大長を超える値でも `Ok 0`）。送信中にファイルが切り詰められた場合は、その時点の終端までに送信したバイト数を返します。`count` が `0` のときは引数とハンドルのみを検査して `Ok 0` を返します。`offset < 0`・`count < 0`・範囲外のタイムアウト、クローズ済みのストリーム、クローズ済みまたは `File.Read` で開いていないファイルは `InvalidInput` です。
  - 読み取り位置は常に `offset` で指定し、`File.Handle` の現在位置（`File.read`・`File.read_into` が進める位置）を参照も変更もしません。そのため、複数の tzroutine が 1 つの `File.Handle` の別々の範囲を同時に送信できます。`send_file` はハンドルの検査と同時に、そのファイルへの呼び出し専用の参照を取得し、終了時に解放します。送信の途中で `File.close` され別のファイルが開かれても、開始時のファイルを最後まで送信し、別のファイルの内容は混入しません（クローズ後に開始した `send_file` は `InvalidInput`）。この参照のため、呼び出しごとに POSIX では記述子の複製と解放（Windows ではファイルの再オープンとクローズ）が発生し、記述子の上限に達している場合は `Error`（POSIX は `EMFILE`）です。
  - カーネルが直接送信できないファイル（`sendfile` 非対応のファイルシステムやデバイス、Windows の `UnixStream`）と、Windows での 64 KiB 以下の送信は、ランタイムがスタック上の 16 KiB バッファによる位置指定読み取りと送信の反復へ自動的に切り替え、結果は同一です。位置指定で読み取れないハンドル（パイプ・端末である `File.stdin ()` など）は `Error` です（種類は `Other`、`code` は OS に依存）。
  - タイムアウトは呼び出し全体の期限です。送信バッファ満杯時の待機、並行する `Net.close`、`SIGPIPE` を発生させないこと、相手切断時の `ConnectionReset` は `Net.write` と同一で、途中で失敗した場合の送信済みバイト数は取得できません。タイムアウトが打ち切るのはソケットの待機で、ファイルの参照の取得と読み取りは打ち切りません（`File` の操作にタイムアウトがないのと同じです）。期限は `Net.write` と同じく最初の送信の試行の後から計測します。
  - Windows 固有の制限: 64 KiB を超える送信に使う `TransmitFile` は、Windows Server で同じホストの相手へ送ると、相手が読むまで完了しません（64 KiB 以下の送信は `Net.write` と同じく、送信バッファに入れば戻ります）。`TransmitFile` は完了まで OS スレッドを待機させる呼び出しとして扱われ（その間も他の tzroutine の実行は継続）、クライアント版 Windows では同時に進行する `TransmitFile` が OS により 2 個に制限されます（結果は同一）。タイムアウトで取り消された `TransmitFile` は接続を中断させるため、`TimedOut` になった `send_file` の後のストリームは閉じることしかできません（以後の送信は `ConnectionReset` 相当の `Error`）。POSIX ではストリームは開いたままですが、送信済みバイト数が取得できないため、どのホストでもタイムアウト後は接続を閉じてください。`File.open` の後に削除・置換されたファイル、および他のプログラムが読み取り共有なしで開いているファイルは、`count` が `0` の場合も含めて `Error` になります（エラー種別は `File.open` と同じ対応で、共有違反は `PermissionDenied`）。ファイル長の確認直後に切り詰められた場合も `Error` になることがあります。
  - 必要なパッケージ権限は `net` のみです（ファイルを開く側の `File.open` が `fs` を要求します）。WebAssembly では `--wasm-feature net` を含む全構成で `E2000` です。
- **ソケットオプション（`set_nodelay`・`nodelay`・`set_keepalive`）**:
  - `Net.set_nodelay stream enabled` と `Net.nodelay stream` は `TCP_NODELAY`（Nagle アルゴリズムの無効化による小パケット低遅延化）を設定・取得します。
  - `Net.set_keepalive stream idle` は TCP Keep-Alive プローブを制御します。`Maybe.None` で `SO_KEEPALIVE` を無効化し、`Maybe.Some idle_ms`（`1..=2_147_483_647` ミリ秒、範囲外は `InvalidInput`）で有効化とアイドル開始時間（Linux `TCP_KEEPIDLE`・macOS `TCP_KEEPALIVE` は秒単位へ切り上げ、Windows は `SIO_KEEPALIVE_VALS` でミリ秒設定）を構成します。
- **`Net.shutdown stream how`**: ソケットを閉じずに片方向または双方向（`Net.Read`・`Net.Write`・`Net.Both`）の通信を終了します。`Net.Write` は相手へ FIN（ストリーム終端）を通知しつつ受信を継続するときに使います。
- **バインド設定と `ListenOptions`（`bind`・`bind_with`・`with_listener_with`）**: `Net.bind` は POSIX で `SO_REUSEADDR`、Windows でポート乗っ取りを防ぐ `SO_EXCLUSIVEADDRUSE` を設定し、IPv6 では `IPV6_V6ONLY` を有効化します。accept キューの `backlog`（`>= 1`、`<= 0` は `InvalidInput`）や `SO_REUSEPORT` を指定する場合は、`Net.ListenOptions { backlog, reuse_port }`（既定値 `Net.default_listen_options()` は `{ backlog: 1024, reuse_port: false }`）を `Net.bind_with` または `Net.with_listener_with` に渡します。`backlog` は OS が自身の上限へ切り詰めます（macOS は `kern.ipc.somaxconn` で既定値 128、Linux は `net.core.somaxconn`）。上限を超える数の接続が同時に到着した場合の扱いは OS に依存し、macOS では `connect` と最初の `write` が成功した接続が切断されることがあります（クライアントの次の読み取りが `ConnectionReset` になり、切断された接続の一部はサーバーの `accept` にも届きます）。接続の成立は `connect` の成功ではなく、相手からの応答で確認してください。`reuse_port: true` は Linux と macOS で `SO_REUSEPORT` を有効化し（同一ポートへの多重バインドを許可しますが、リスナー間のカーネル負荷分散は Linux 固有の挙動であり、macOS では単一のリスナーへ接続が偏る場合があります）、Windows および WebAssembly では危険な `SO_REUSEADDR` へフォールバックせず確定的に `InvalidInput` を返します。`"0.0.0.0"` や `"::"` は外部ネットワーク全体へ公開されるため、ローカル用途には `"127.0.0.1"` または `"::1"` を使用してください。

```tsuzuri
let addr = Maybe.get (Net.parse_address "127.0.0.1:0")
let opts = { Net.default_listen_options() with backlog = 2048 }
let! served = Net.with_listener_with opts addr (\listener ->
    Net.with_connection (Net.local_addr listener) (Maybe.Some 1000) (\client -> IO {
        let! _ = Net.set_nodelay client true
        let! _ = Net.set_keepalive client (Maybe.Some 30000)
        let head = "PING"B
        let crlf = "\r\n"B
        let chunks = [ref head, ref crlf]
        let _ = Net.write_vectored client (ref chunks) (Maybe.Some 1000)
        let! accepted = Net.accept listener (Maybe.Some 1000)
        let server = Result.get accepted
        let mut buf = Array.init 64 (\_ -> 0ubyte)
        let n = Result.or 0 (Net.read_into server (ref mut buf[0..]) (Maybe.Some 1000))
        let _ = Net.write_slice server (ref buf[0 ..< n]) (Maybe.Some 1000)
        let! _ = Net.close server
        return n
    }))
do! IO.puts $"{Result.is_ok (ref served)}"
```

`Net.send_file` で、開いているファイルの一部の範囲を接続へ送信する例です。

```tsuzuri
let addr = Maybe.get (Net.parse_address "127.0.0.1:0")
let! opened = File.open "index.html" File.Read
let file = Result.get opened
let! served = Net.with_listener addr (\listener ->
    Net.with_connection (Net.local_addr listener) (Maybe.Some 1000) (\client -> IO {
        let! accepted = Net.accept listener (Maybe.Some 1000)
        let server = Result.get accepted
        // HTTP の `Range: bytes=100-499` に相当する 400 バイトを、ユーザー空間へコピーせずに送信する
        let sent = Net.send_file server file 100 400 (Maybe.Some 1000)
        let! _ = Net.close server
        return Result.or 0 sent
    }))
let! _ = File.close file
do! IO.puts $"{Result.is_ok (ref served)}"
```

## Context 連動キャンセル・デッドライン（`*_ctx`）

[`Context`](../sync/context.md) を受け取る `connect_ctx`・`accept_ctx`・`read_ctx`・`read_into_ctx`・`write_ctx`・`write_slice_ctx`・`write_vectored_ctx`・`recv_from_ctx`（および Unix ドメインソケットの `*_unix_ctx`）は、`Drop` を実装する `Context` を未実行の `IO` サンクへ捕捉させないよう `ref Context` を直接借用して即座に実行し、`Result<'a, Os.Error>` を返します。

別の tzroutine から `Context.cancel` が呼ばれた場合は**ソケットやリスナー自体を閉じることなく**待機中の呼び出しのみを `Os.Interrupted`（`code == 0`）で即時起床させ、`Context` のデッドラインに到達した場合は `Net.TimedOut`（`ETIMEDOUT`）を返します。あらかじめキャンセル済みまたは期限切れの `Context` を渡した場合は、システムコールを発行せず即座にエラーで復帰します。

```tsuzuri
let target = Maybe.get (Net.parse_address "127.0.0.1:8080")
let outcome = {
    let root = Context.background ();
    let ctx = Context.with_timeout root (5 * Time.second());
    match Net.connect_ctx target (ref ctx) with
    | Result.Error err -> Result.Error err
    | Result.Ok stream ->
        let payload = "HELLO"B;
        let _ = Net.write_slice_ctx stream (ref payload) (ref ctx);
        let mut buf = Array.init 256 (\_ -> 0ubyte);
        let read_res = Net.read_into_ctx stream (ref mut buf[0..]) (ref ctx);
        Result.Ok (stream, read_res)
}
match outcome with
| Result.Ok (stream, _) -> do! IO.map (\_ -> ()) (Net.close stream)
| Result.Error err -> do! IO.puts (Os.message err)
```

## Unix ドメインストリームソケット（`AF_UNIX`）

同一ホスト上のプロセス間通信（IPC）向けに、ファイルシステムパスで識別されるストリーム型の Unix ドメインソケット（`Net.UnixStream` および `Net.UnixListener`）が Linux・macOS・Windows 10（1803 以降の Winsock `AF_UNIX`）の全 5 ネイティブホストで提供されています。

- **パス検証とエラー分類**: 空パス、NUL バイトを含むパス（Linux 固有の抽象名前空間ソケットの先頭 NUL を含む）、および OS の `sun_path` 有効終端長（macOS は `103` UTF-8 バイト、Linux・Windows は `107` UTF-8 バイト）を超えるパスはシステムコール前に `InvalidInput`（`code == 0`）となります。存在しないパスへの接続は全ホスト共通で `NotFound`、既存ファイルまたはソケットがあるパスへの `bind_unix` / `bind_unix_with` は `AlreadyExists`（`Net.AddressInUse`）となります。
- **ソケットファイルの削除**: ネイティブ環境では `close_unix_listener`（および `with_unix_listener`）はディスクリプタのみを閉じ、ディスク上のソケットファイルは削除しません（再バインド前や終了時には必要に応じて [`File.rm`](./file.md) で削除します）。一方、`wasm32`（Node.js、`--wasm-feature net`）では Node.js の仕様上、`close_unix_listener` および `with_unix_listener` がそのパスのファイル（他プロセスが同パスへ作成したファイルを含む）を削除します。

```tsuzuri
let! outcome = Net.with_unix_listener "service.sock" (\listener ->
    Net.with_unix_connection "service.sock" (Maybe.Some 1000) (\client ->
        Net.with_unix_accepted listener (Maybe.Some 1000) (\server -> IO {
            let msg = "ipc-ok"B
            let _ = Net.write_slice_unix client (ref msg) (Maybe.Some 1000)
            let! _ = Net.shutdown_unix client Net.Write
            let mut buf = Array.init 32 (\_ -> 0ubyte)
            let n = Result.or 0 (Net.read_into_unix server (ref mut buf[0..]) (Maybe.Some 1000))
            return n
        })))
do! IO.puts $"{Result.is_ok (ref outcome)}"
```

## UDP 通信

`Net.bind_udp`（または自動クローズ付きの `Net.with_udp`）で `Net.UdpSocket` を作成し、`send_to` と `recv_from` でデータグラムを送受信します。

```tsuzuri run=hello%20true
def main :: unit -> i32 = \() ->
    let loopback = Maybe.get (Net.parse_ip 0 "127.0.0.1")
    let! outcome = Net.with_udp loopback (\receiver ->
        Net.with_udp loopback (\sender -> IO {
            let! _ = Net.send_to sender (Utf8String.to_bytes u8"hello") (Net.udp_local_addr receiver)
            let! got = Net.recv_from receiver 64 (Maybe.Some 1000)
            return match got with
                | Result.Ok (bytes, from) ->
                    let text = Result.or "?" (Os.decode bytes)
                    $"{text} {from == Net.udp_local_addr sender}"
                | Result.Error error -> Os.message error
        }))
    do! IO.puts (match outcome with
        | Result.Ok (Result.Ok line) -> line
        | _ -> "failed")
    0
```

`recv_from socket count timeout`（`count` は `1..=16_777_216`）は、`count` を超えるデータグラムが到着した場合にデータを切り詰めて返さず、そのデータグラムを破棄して `InvalidInput`（`EMSGSIZE`）エラーを返します。Windows 特有の ICMP ポート到達不能による `WSAECONNRESET` もランタイム側で抑止されるため、UDP サーバーの受信ループが他クライアントの切断で中断されることはありません。

## タイムアウト・ハンドル管理・エラー分類

- **タイムアウト**: `Maybe.None` は無期限待機、`Maybe.Some ms` は `1..=2_147_483_647` ミリ秒のモノトニッククロックのデッドラインです。`Some 0` や負数などを渡すとシステムコール発行前に `InvalidInput`（`code == 0`）となります。期限切れ時は `Net.error_kind` が `Net.TimedOut` となり、ソケット自体は引き続き有効に使用できます。
- **ハンドルの寿命**: ハンドルは `Drop` を実装しないため、`close` / `close_listener` / `close_udp` または `with_*` で明示的に閉じます。閉じたハンドルは無効化され、OS 側で同じファイルディスクリプタ番号が別ソケットに再利用された後でも、古いハンドルの操作は確実に `InvalidInput` となります。別のスレッドや tzroutine が呼び出しの途中でハンドルを閉じた場合も同様です。進行中の送受信と `accept` は、呼び出し時のソケットに対して完了するか `InvalidInput`（`EBADF`）で終了し、その後に開かれた別のソケットへ送信することも、そこから受信することもありません（OS のディスクリプタは、進行中のシステムコールの完了後に閉じられます。`close` はその完了を待ちます）。待機中の呼び出しは、別のスレッドや tzroutine の `close` により起床して `InvalidInput`（`EBADF`）を返します。期限の無い待機（`None`）も `close` で終了します。tzroutine 内でランタイムの netpoller により待機している呼び出しも、netpoller が引き受けない待機（tzroutine でないスレッドからの `Context` を取らない呼び出し、同じソケットの同じ方向で 2 つ目以降に待機する呼び出し、OS を待つ区間の中からの呼び出しなど。OS の `poll`、Windows では `WSAPoll` で待機します）も同じです。
- **`close` の完了と直後の再バインド**: `close` は、別の呼び出しがそのソケットへのシステムコールを実行している間はその完了を、OS の `poll`（Windows では `WSAPoll`）で待機していた呼び出しを起床させた場合はその呼び出しが `poll` から抜けるのを待ってから、OS のディスクリプタを閉じ、その結果を返します。`close` が戻った時点でディスクリプタは閉じており、進行中のシステムコールも `poll` の待機も、そのソケットを OS の中で保持していません（Linux は、`poll` の最中のソケットを、ディスクリプタを閉じた後も `poll` が終わるまで保持し、アドレスも解放しません）。そのため、この 2 つが原因で、直後の同じアドレスへの `bind`・`listen` が `Net.AddressInUse` になることはありません。`close` が待つのは、待機を含まないシステムコール 1 回の間か、起床した呼び出しが `poll` から抜けるまでの間です。tzroutine は待つ間、論理プロセッサ P を手放すので、`TSUZURI_MAXPROCS=1` でもデッドロックしません。
- **既知の制限（netpoller の待機と直後の再バインド）**: netpoller が待機させていた呼び出しには、上の保証はありません。Linux の io_uring の netpoller は、待機の取り消しが成立しない場合に、kernel がソケットを保持し続ける可能性があります（未確認の事項で、調査中です）。
- **`Net.error_kind`**: `Os.ErrorKind` に含まれないネットワーク固有の失敗原因を `Os.Error.code` から分類します。

| 事象 | `Os.Error.kind` | `Net.error_kind` |
| --- | --- | --- |
| タイムアウト期限切れ | `Other` | `Net.TimedOut` |
| 接続拒否（`ECONNREFUSED` 等） | `Other` | `Net.ConnectionRefused` |
| 接続リセット・切断・パイプ破損（`ECONNRESET`・`EPIPE` 等） | `Other` | `Net.ConnectionReset` |
| アドレス・ポート使用中（`EADDRINUSE` 等） | `AlreadyExists` | `Net.AddressInUse` |
| 利用不能なローカルアドレス（`EADDRNOTAVAIL` 等） | `InvalidInput` | `Net.AddressNotAvailable` |
| ネットワーク・ホスト到達不能 | `Other` | `Net.Unreachable` |
| 閉じたハンドル・範囲外引数・ホスト未発見 | `InvalidInput` / `NotFound` | `Net.Unclassified` |

```tsuzuri run=TimedOut%0AInvalidInput%0AInvalidInput
def show_os_kind :: own Result<'a, Os.Error> -> string
fn show_os_kind res =
    match res with
    | Result.Ok _ -> "unexpected"
    | Result.Error err ->
        match err.kind with
        | Os.InvalidInput -> "InvalidInput"
        | _ -> "other"

def main :: unit -> i32 = \() ->
    let loopback = Maybe.get (Net.parse_ip 0 "127.0.0.1")
    let! bound = Net.bind loopback
    match bound with
    | Result.Error _ -> do! IO.puts "bind-failed"
    | Result.Ok listener ->
        let! quiet = Net.accept listener (Maybe.Some 30)
        let! _ = Net.close_listener listener
        let! closed_again = Net.close_listener listener
        let! zero_timeout = Net.accept listener (Maybe.Some 0)
        do! IO.puts (match quiet with
            | Result.Error err -> $"{Net.error_kind err}"
            | Result.Ok _ -> "unexpected")
        do! IO.puts (show_os_kind closed_again)
        do! IO.puts (show_os_kind zero_timeout)
    0
```

## 名前解決（`Net.resolve`）

`Net.resolve host port` はホスト名から最大 64 件の重複なし `Net.Address` 配列を取得します。SSRF 検査バイパスを防ぐため、以下のいずれかに該当する `host` は OS リゾルバや IDNA 変換に渡さず、`Net.parse_ip port host` のみで判定します（解釈できなければ `InvalidInput`）。

- `:` または `%` を含む（IPv6 表記およびゾーン付き表記）
- 空白文字または ASCII 制御文字（`0x00`〜`0x20`、`0x7F`）を含む
- 非 ASCII バイトを含む（全角数字 `１２７．０．０．１` など。国際化ドメイン名は Punycode の `xn--...` 形式で渡す必要があります）
- 末尾ラベル（末尾の単一 `.` を除く）が数字のみ、または `0x` / `0X` で始まる（`127.1`、`0x7f000001`、`010.0.0.1` など）

空文字列・NUL を含む文字列・253 バイト超のホスト名・範囲外のポート番号は `InvalidInput`、存在しないドメイン名は `NotFound` となります。

```tsuzuri run=127.0.0.1:8080%0A[::1]:80%0Ainvalid%20input%0Ainvalid%20input
def show_resolved :: own Result<[Net.Address], Os.Error> -> string
fn show_resolved res =
    match res with
    | Result.Ok addrs -> Net.address_text addrs[0]
    | Result.Error err -> Os.message err

def main :: unit -> i32 = \() ->
    let! v4 = Net.resolve "127.0.0.1" 8080
    let! v6 = Net.resolve "::1" 80
    let! shorthand = Net.resolve "127.1" 80
    let! fullwidth = Net.resolve "１２７．０．０．１" 80
    do! IO.puts (show_resolved v4)
    do! IO.puts (show_resolved v6)
    do! IO.puts (show_resolved shorthand)
    do! IO.puts (show_resolved fullwidth)
    0
```

## `tzroutine` との非ブロッキング統合

`tzroutine { ... }` 内で `connect`・`accept`・`read`・`write`・`recv_from`・`send_to` を呼び出すと、ランタイムの netpoller（macOS は `kqueue`、Linux は `io_uring`（`io_uring` 非対応環境または `TSUZURI_NETPOLL=epoll` 指定時は `epoll`）、Windows は `IOCP`（`\Device\Afd\Tsuzuri` の `IOCTL_AFD_POLL`。Windows の `tsuzuri test`・`bench` ランナーでは `WSAPoll` にフォールバックし、その間 P は解放されます））がソケットの準備完了まで当該 tzroutine のみをサスペンドし、ワーカースレッド上で他の tzroutine を実行し続けます。

```tsuzuri run=echoes:%203
def main :: unit -> i32 = \() ->
    let! bound = Net.bind (Maybe.get (Net.parse_address "127.0.0.1:0"))
    let listener = Result.get bound
    let server_addr = Net.local_addr listener
    tzroutine {
        for _ in 0 ..< 3 do
            let! accepted = Net.accept listener Maybe.None
            let stream = Result.get accepted
            tzroutine {
                let! received = Net.read stream 64 Maybe.None
                let! _ = Net.write stream (Result.get received) Maybe.None
                let! _ = Net.close stream
            }
        let! _ = Net.close_listener listener
    }
    let done: Channel<bool> = Channel.make 0
    for i in 0 ..< 3 do
        let out = Channel.share done
        tzroutine {
            let! connected = Net.connect server_addr Maybe.None
            let stream = Result.get connected
            let payload = Array.init 2 (\k -> (i + k) as ubyte)
            let! _ = Net.write stream payload Maybe.None
            let! echoed = Net.read stream 64 Maybe.None
            let! _ = Net.close stream
            Channel.send out (match echoed with
                | Result.Ok bytes -> bytes.length == 2 && bytes[0] == (i as ubyte)
                | Result.Error _ -> false)
        }
    let mut ok_count = 0
    for _ in 0 ..< 3 do
        match Channel.recv done with
        | Maybe.Some true -> ok_count = ok_count + 1
        | _ -> ()
    do! IO.puts $"echoes: {ok_count}"
    0
```

## 対応環境

| ターゲット環境 | 対応状況 |
| --- | --- |
| Linux x64 / Arm64、macOS Arm64、Windows x64 / Arm64 | TCP・UDP・Unix ドメインソケット（`AF_UNIX`）・`Context` キャンセルを含む全関数に対応（Windows の `ListenOptions.reuse_port = true` のみポート乗っ取り防止のため `InvalidInput`） |
| 既定の `wasm32` / `wasm64` | 純粋なアドレス関数および `default_listen_options` のみ利用可。ソケット関数・`resolve` への到達は `E2000` |
| `wasm32` + `--wasm-host wasi` | ソケット関数・`resolve` への到達は `E2000`（WASI preview1 非対応のため） |
| `wasm32` + `--wasm-feature jspi --wasm-feature net` | Node.js（`node:net`・`node:dgram`・`node:dns`）グルー経由で対応（`send_file`・`send_file_unix` はこの構成でも `E2000`。Unix ドメインソケットは POSIX ホストの Node.js で対応し、Windows ホストの Node.js および `reuse_port = true` は `InvalidInput`。ブラウザ環境ではロード時エラー） |

## 引数の順序

`Net` モジュールはソケットハンドルを扱うリソースモジュールとして引数順規則の免除対象であり（[標準ライブラリの規約](../conventions.md)）、`TcpStream`・`TcpListener`・`UdpSocket`・`UnixStream`・`UnixListener` の各ハンドルを第1引数に置きます（`Net.read stream count timeout`、`Net.read_into_ctx stream buffer ctx`、`Net.send_file stream file offset count timeout`、`Net.send_to socket data target`）。一方、ハンドルをまだ持たない構築・解析関数は設定やパラメータを先に置き、対象となるアドレスやパス・文字列を後ろに配置します（`Net.parse_ip port text`、`Net.bind_with options address`、`Net.bind_unix_with backlog path`）。

## 公開 API

### 型定義

```text
record Address // オペーク（opaque）、Copy、Eq、Hash、Display
record TcpStream // オペーク（opaque）、Copy
record TcpListener // オペーク（opaque）、Copy
record UdpSocket // オペーク（opaque）、Copy
record UnixStream // オペーク（opaque）、Copy
record UnixListener // オペーク（opaque）、Copy
record ListenOptions { backlog: i64, reuse_port: bool } // Copy、Eq
union Shutdown = Read | Write | Both // Copy、Eq
union ErrorKind = TimedOut | ConnectionRefused | ConnectionReset | AddressInUse | AddressNotAvailable | Unreachable | Unclassified // Copy、Eq、Display
```

### アドレス解析・整形・エラー分類・名前解決（8 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Net.parse_address` | `ref string -> Maybe<Net.Address>` | `"127.0.0.1:80"` または `"[::1]:80"` を厳密に解析 |
| `Net.parse_ip` | `own i64 -> ref string -> Maybe<Net.Address>` | ポート番号（`0..=65535`）とポートなし IP 文字列から `Address` を構築 |
| `Net.ip_text` | `own Net.Address -> string` | ポートを除いた IP アドレス文字列（RFC 5952 準拠）を取得 |
| `Net.address_text` | `own Net.Address -> string` | `parse_address` と互換な `"ip:port"` / `"[ipv6]:port"` 文字列を取得 |
| `Net.port` | `own Net.Address -> i64` | ポート番号（`0..=65535`）を取得 |
| `Net.is_ipv6` | `own Net.Address -> bool` | IPv6 アドレスであれば `true` |
| `Net.error_kind` | `own Os.Error -> Net.ErrorKind` | `Os.Error` のエラーコードからネットワークエラー種別を分類 |
| `Net.resolve` | `own string -> own i64 -> IO<Result<[Net.Address], Os.Error>>` | ホスト名とポートから最大 64 件のアドレス配列を解決 |

### TCP ストリーム・リスナー・オプション操作（24 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Net.default_listen_options` | `Net.ListenOptions` | 既定のリスナー設定 `{ backlog: 1024, reuse_port: false }` を返す（`pure`、呼び出しは `Net.default_listen_options()`） |
| `Net.connect` | `own Net.Address -> own Maybe<i64> -> IO<Result<Net.TcpStream, Os.Error>>` | 指定アドレスへ TCP 接続を開く |
| `Net.read` | `own Net.TcpStream -> own i64 -> own Maybe<i64> -> IO<Result<[ubyte], Os.Error>>` | 最大 `count`（`1..=16_777_216`）バイト受信（空配列は EOF） |
| `Net.read_into` | `own Net.TcpStream -> ref mut [ubyte..] -> own Maybe<i64> -> Result<i64, Os.Error>` | 可変スライス `buffer` へヒープ確保なしで直接受信し、読み取ったバイト数を返す（`0` は EOF または空スライス） |
| `Net.write` | `own Net.TcpStream -> own [ubyte] -> own Maybe<i64> -> IO<Result<unit, Os.Error>>` | 全バイトを送信し切るまで書き込む |
| `Net.write_slice` | `own Net.TcpStream -> ref [ubyte] -> own Maybe<i64> -> Result<unit, Os.Error>` | 共有スライス `data` を消費・ヒープ確保せずに全バイト送信する |
| `Net.write_vectored` | `own Net.TcpStream -> ref [ref [ubyte]] -> own Maybe<i64> -> Result<unit, Os.Error>` | 複数スライス `chunks` を事前連結なしにスキャッタ・ギャザー送信する |
| `Net.send_file` | `own Net.TcpStream -> own File.Handle -> own i64 -> own i64 -> own Maybe<i64> -> Result<i64, Os.Error>` | 開いているファイルの `offset` から最大 `count` バイトをカーネル内ゼロコピーで送信し、送信バイト数を返す（`File.Handle` の現在位置は不変） |
| `Net.set_nodelay` | `own Net.TcpStream -> own bool -> IO<Result<unit, Os.Error>>` | `TCP_NODELAY` オプションを有効化（`true`）または無効化（`false`）する |
| `Net.nodelay` | `own Net.TcpStream -> IO<Result<bool, Os.Error>>` | `TCP_NODELAY` が有効かどうかを取得する |
| `Net.set_keepalive` | `own Net.TcpStream -> own Maybe<i64> -> IO<Result<unit, Os.Error>>` | TCP Keep-Alive を設定する（`None` で無効化、`Some idle_ms` で有効化とアイドル間隔指定） |
| `Net.shutdown` | `own Net.TcpStream -> own Net.Shutdown -> IO<Result<unit, Os.Error>>` | ストリームの読み取り・書き込み・双方向を終了 |
| `Net.close` | `own Net.TcpStream -> IO<Result<unit, Os.Error>>` | TCP ストリームを閉じて無効化 |
| `Net.stream_local_addr` | `own Net.TcpStream -> Net.Address` | ストリームのローカル側アドレスを取得 |
| `Net.peer_addr` | `own Net.TcpStream -> Net.Address` | ストリームの接続先ピアアドレスを取得 |
| `Net.bind` | `own Net.Address -> IO<Result<Net.TcpListener, Os.Error>>` | 指定アドレスで TCP リスナーを開始（ポート `0` は自動割当） |
| `Net.bind_with` | `own Net.ListenOptions -> own Net.Address -> IO<Result<Net.TcpListener, Os.Error>>` | `ListenOptions`（`backlog >= 1`、`reuse_port`）を指定して TCP リスナーを開始 |
| `Net.accept` | `own Net.TcpListener -> own Maybe<i64> -> IO<Result<Net.TcpStream, Os.Error>>` | 着信 TCP 接続を 1 件受け付ける |
| `Net.local_addr` | `own Net.TcpListener -> Net.Address` | リスナーがバインドしているローカルアドレスを取得 |
| `Net.close_listener` | `own Net.TcpListener -> IO<Result<unit, Os.Error>>` | TCP リスナーを閉じて無効化 |
| `Net.with_connection` | `Capture<'a> => own Net.Address -> own Maybe<i64> -> own (Net.TcpStream -> IO<'a>) -> IO<Result<'a, Os.Error>>` | TCP 接続を開いてコールバックを実行し、復帰前に必ず閉じる |
| `Net.with_listener` | `Capture<'a> => own Net.Address -> own (Net.TcpListener -> IO<'a>) -> IO<Result<'a, Os.Error>>` | TCP リスナーを開いてコールバックを実行し、復帰前に必ず閉じる |
| `Net.with_listener_with` | `Capture<'a> => own Net.ListenOptions -> own Net.Address -> own (Net.TcpListener -> IO<'a>) -> IO<Result<'a, Os.Error>>` | `ListenOptions` 付きで TCP リスナーを開いてコールバックを実行し、復帰前に必ず閉じる |
| `Net.with_accepted` | `Capture<'a> => own Net.TcpListener -> own Maybe<i64> -> own (Net.TcpStream -> IO<'a>) -> IO<Result<'a, Os.Error>>` | 接続を 1 件受け付けてコールバックを実行し、ストリームを必ず閉じる |

### UDP ソケット操作（6 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Net.bind_udp` | `own Net.Address -> IO<Result<Net.UdpSocket, Os.Error>>` | 指定アドレスに UDP ソケットをバインド（ポート `0` は自動割当） |
| `Net.send_to` | `own Net.UdpSocket -> own [ubyte] -> own Net.Address -> IO<Result<unit, Os.Error>>` | 1 データグラムを指定アドレスへ送信 |
| `Net.recv_from` | `own Net.UdpSocket -> own i64 -> own Maybe<i64> -> IO<Result<([ubyte] * Net.Address), Os.Error>>` | 最大 `count` バイトの 1 データグラムと送信元アドレスを受信（超過時は破棄して `InvalidInput`） |
| `Net.udp_local_addr` | `own Net.UdpSocket -> Net.Address` | UDP ソケットのローカルアドレスを取得 |
| `Net.close_udp` | `own Net.UdpSocket -> IO<Result<unit, Os.Error>>` | UDP ソケットを閉じて無効化 |
| `Net.with_udp` | `Capture<'a> => own Net.Address -> own (Net.UdpSocket -> IO<'a>) -> IO<Result<'a, Os.Error>>` | UDP ソケットを開いてコールバックを実行し、復帰前に必ず閉じる |

### Context 連動 TCP / UDP 操作（8 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Net.connect_ctx` | `own Net.Address -> ref Context -> Result<Net.TcpStream, Os.Error>` | `Context` のキャンセル（`Os.Interrupted`）・デッドライン（`TimedOut`）を監視して TCP 接続を開く |
| `Net.accept_ctx` | `own Net.TcpListener -> ref Context -> Result<Net.TcpStream, Os.Error>` | `Context` を監視して着信 TCP 接続を受け付ける（キャンセル時もリスナーは閉じない） |
| `Net.read_ctx` | `own Net.TcpStream -> own i64 -> ref Context -> Result<[ubyte], Os.Error>` | `Context` を監視して最大 `count`（`1..=16_777_216`）バイト受信する |
| `Net.read_into_ctx` | `own Net.TcpStream -> ref mut [ubyte..] -> ref Context -> Result<i64, Os.Error>` | `Context` を監視して可変スライス `buffer` へヒープ確保なしで直接受信する |
| `Net.write_ctx` | `own Net.TcpStream -> own [ubyte] -> ref Context -> Result<unit, Os.Error>` | `Context` を監視して `data` の全バイトを送信する |
| `Net.write_slice_ctx` | `own Net.TcpStream -> ref [ubyte] -> ref Context -> Result<unit, Os.Error>` | `Context` を監視して共有スライス `data` をヒープ確保なしで全バイト送信する |
| `Net.write_vectored_ctx` | `own Net.TcpStream -> ref [ref [ubyte]] -> ref Context -> Result<unit, Os.Error>` | `Context` を監視して複数スライス `chunks` をスキャッタ・ギャザー送信する |
| `Net.recv_from_ctx` | `own Net.UdpSocket -> own i64 -> ref Context -> Result<([ubyte] * Net.Address), Os.Error>` | `Context` を監視して最大 `count` バイトの 1 データグラムと送信元アドレスを受信する |

### Unix ドメインストリームソケット操作（22 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Net.connect_unix` | `own string -> own Maybe<i64> -> IO<Result<Net.UnixStream, Os.Error>>` | 指定パスの Unix ドメインストリームソケットへ接続する |
| `Net.connect_unix_ctx` | `ref string -> ref Context -> Result<Net.UnixStream, Os.Error>` | `Context` を監視して指定パスの Unix ドメインソケットへ接続する |
| `Net.bind_unix` | `own string -> IO<Result<Net.UnixListener, Os.Error>>` | 指定パスで Unix ドメインソケットリスナーを開始する（既存パスは `AlreadyExists`） |
| `Net.bind_unix_with` | `own i64 -> own string -> IO<Result<Net.UnixListener, Os.Error>>` | `backlog`（`>= 1`）を明示して指定パスで Unix ドメインソケットリスナーを開始する |
| `Net.accept_unix` | `own Net.UnixListener -> own Maybe<i64> -> IO<Result<Net.UnixStream, Os.Error>>` | Unix ドメインリスナーから着信接続を 1 件受け付ける |
| `Net.accept_unix_ctx` | `own Net.UnixListener -> ref Context -> Result<Net.UnixStream, Os.Error>` | `Context` を監視して Unix ドメインリスナーから着信接続を受け付ける |
| `Net.close_unix_listener` | `own Net.UnixListener -> IO<Result<unit, Os.Error>>` | `UnixListener` を閉じて無効化する（ディスク上のソケットファイルは削除しない） |
| `Net.read_unix` | `own Net.UnixStream -> own i64 -> own Maybe<i64> -> IO<Result<[ubyte], Os.Error>>` | 最大 `count`（`1..=16_777_216`）バイト受信する（空配列は EOF） |
| `Net.read_unix_ctx` | `own Net.UnixStream -> own i64 -> ref Context -> Result<[ubyte], Os.Error>` | `Context` を監視して最大 `count`（`1..=16_777_216`）バイト受信する |
| `Net.read_into_unix` | `own Net.UnixStream -> ref mut [ubyte..] -> own Maybe<i64> -> Result<i64, Os.Error>` | 可変スライス `buffer` へヒープ確保なしで直接受信する |
| `Net.read_into_unix_ctx` | `own Net.UnixStream -> ref mut [ubyte..] -> ref Context -> Result<i64, Os.Error>` | `Context` を監視して可変スライス `buffer` へヒープ確保なしで直接受信する |
| `Net.write_unix` | `own Net.UnixStream -> own [ubyte] -> own Maybe<i64> -> IO<Result<unit, Os.Error>>` | `data` の全バイトを送信する |
| `Net.write_unix_ctx` | `own Net.UnixStream -> own [ubyte] -> ref Context -> Result<unit, Os.Error>` | `Context` を監視して `data` の全バイトを送信する |
| `Net.write_slice_unix` | `own Net.UnixStream -> ref [ubyte] -> own Maybe<i64> -> Result<unit, Os.Error>` | 共有スライス `data` を消費・ヒープ確保せずに全バイト送信する |
| `Net.write_slice_unix_ctx` | `own Net.UnixStream -> ref [ubyte] -> ref Context -> Result<unit, Os.Error>` | `Context` を監視して共有スライス `data` を全バイト送信する |
| `Net.write_vectored_unix` | `own Net.UnixStream -> ref [ref [ubyte]] -> own Maybe<i64> -> Result<unit, Os.Error>` | 複数スライス `chunks` をスキャッタ・ギャザー送信する |
| `Net.write_vectored_unix_ctx` | `own Net.UnixStream -> ref [ref [ubyte]] -> ref Context -> Result<unit, Os.Error>` | `Context` を監視して複数スライス `chunks` をスキャッタ・ギャザー送信する |
| `Net.send_file_unix` | `own Net.UnixStream -> own File.Handle -> own i64 -> own i64 -> own Maybe<i64> -> Result<i64, Os.Error>` | 開いているファイルの `offset` から最大 `count` バイトを `UnixStream` へ送信し、送信バイト数を返す |
| `Net.shutdown_unix` | `own Net.UnixStream -> own Net.Shutdown -> IO<Result<unit, Os.Error>>` | `UnixStream` の読み取り・書き込み・双方向を終了する |
| `Net.close_unix` | `own Net.UnixStream -> IO<Result<unit, Os.Error>>` | `UnixStream` を閉じて無効化する |
| `Net.with_unix_connection` | `Capture<'a> => own string -> own Maybe<i64> -> own (Net.UnixStream -> IO<'a>) -> IO<Result<'a, Os.Error>>` | Unix ドメインソケットへ接続してコールバックを実行し、復帰前に必ず閉じる |
| `Net.with_unix_accepted` | `Capture<'a> => own Net.UnixListener -> own Maybe<i64> -> own (Net.UnixStream -> IO<'a>) -> IO<Result<'a, Os.Error>>` | 接続を 1 件受け付けてコールバックを実行し、`UnixStream` を必ず閉じる |
| `Net.with_unix_listener` | `Capture<'a> => own string -> own (Net.UnixListener -> IO<'a>) -> IO<Result<'a, Os.Error>>` | Unix ドメインリスナーを開いてコールバックを実行し、復帰前に必ず閉じる |

## 関連項目

- [Os](./os.md)
- [IO](./io.md)
- [File](./file.md)
- [Process](./process.md)
- [Context](../sync/context.md)
- [ErrGroup](../sync/errgroup.md)
- [標準ライブラリの規約](../conventions.md)
- [tzroutine](../../concurrency/tzroutine.md)
- [プラットフォームとクロスコンパイル](../../compiler/platforms.md)
- [WebAssembly](../../compiler/webassembly.md)

# BufIo

`BufIo` は、固定容量の再利用 `[ubyte]` バッファ上でゼロコピー先読み・上限付きデリミタ走査・定長読み取りを行う `BufIo.BufReader<'r>` と、小サイズ書き込みのコアレッシング（集約）および大チャンクの直接バイパス送信を行う `BufIo.BufWriter<'w>` を提供するオプトイン標準モジュールです。

下位ストリームはオプトイン型クラスモジュール `ByteStream`（`std/ByteStream.tt`）の `ByteStream.ByteRead<'r>` と `ByteStream.ByteWrite<'w>` によって単相化（モノモーフィゼーション）されるため、仮想呼び出しやヒープクロージャのオーバーヘッドなしに [`File.Handle`](./file.md)・[`Net.TcpStream`](./net.md)・呼び出し単位のタイムアウト付き `BufIo.TcpTimeout`・単体テスト用インメモリ `BufIo.Cursor`・[`Vec<ubyte>`](../collections/vec.md)・およびユーザー定義ストリーム型を同一のプロトコルコードで扱えます。`BufIo` と `ByteStream` は名前を参照したプログラムにのみ読み込まれる予約標準モジュール（`std/BufIo.tz`・`std/ByteStream.tt`）であり、同名のユーザーモジュールは `E1011` となります（`ByteStream`・`ByteRead`・`ByteWrite` を参照すると標準インスタンスを持つ `BufIo` も自動的に読み込まれます）。

## 要点

- エラー・補助ストリーム向けの **8 関数**（`os_error`、`tcp_with_timeout`・`tcp_stream`・`tcp_timeout`、`cursor`・`chunked_cursor`・`pos`・`rem`）、`BufReader<'r>` 向けの **15 関数**、`BufWriter<'w>` 向けの **12 関数**の計 **35 公開関数**、ならびに型クラス `ByteStream.ByteRead<'r>`・`ByteStream.ByteWrite<'w>` を提供します。
- `BufIo.reader` と `BufIo.writer` の既定バッファ容量はいずれも **8,192 バイト（8 KiB）** であり、`reader_cap` / `writer_cap` で任意の固定容量（`capacity >= 1`、`capacity < 1` はトラップ）を指定できます。`BufReader`・`BufWriter`・`Cursor`・`TcpTimeout` はすべてオペークなレコード型です（モジュール外からの直接構築・フィールド参照・分解は `E1022`）。
- `read_until` と `read_line` は SIMD の [`Bytes.find`](../encoding/bytes.md) で内部バッファを高速走査し、必須の上限引数 `max_bytes` によってデリミタを送らない悪意あるピアからのメモリ枯渇を `BufIo.LimitExceeded` で防ぎます。`read_line` はチャンク境界を跨いで分割到着する `\r\n` も正確に除去します。
- `BufReader` と `BufWriter` は **`Drop` を実装しない**ため、[`IO`](./io.md) ブロック内の `let!` 継続を跨いで保持でき、スコープ終了時の暗黙フラッシュによって書き込み失敗やタイムアウトが握り潰されることもありません。書き込み完了時は必ず `BufIo.flush` または `BufIo.into_winner` を明示的に呼び出してください。
- インメモリ型（`Cursor`・`Vec<ubyte>`）または `File.Handle` のみを使用するプログラムではソケットランタイムシンボル `@tsuzuri_net_*` に一切到達しないため、既定の `wasm32` / `wasm64` や `--wasm-host wasi` でも余分なインポートや `net` 権限は発生しません。
- 全 35 公開関数および `ByteStream` のメソッドは[引数の順序](../conventions.md)に従い、操作対象のストリーム・ラッパー・エラー値を**最後の引数**に配置します。

## 基本的な使い方

`BufWriter` で複数の小さなフレームを 1 本のバッファへ集約して書き出し、`BufReader`（および細切れ受信を再現する `BufIo.chunked_cursor`）で行ヘッダと定長ペイロードをチャンク境界を意識せずに読み取れます。

```tsuzuri run=header=MSG%205%20body=hello%20eof=false
let sink: Vec<ubyte> = Vec.empty()
let mut w = BufIo.writer_cap 16 sink
let _ = BufIo.write_bytes "MSG 5\r\n"B (ref mut w)
let _ = BufIo.write_bytes "hello"B (ref mut w)
let wire = Vec.to_array (Result.get (BufIo.into_winner w))

// 2 バイトずつ細切れに到着するストリームをインメモリで再現
let mut r = BufIo.reader_cap 4 (BufIo.chunked_cursor 2 wire)
let mut line_buf: Vec<ubyte> = Vec.empty()
let _ = BufIo.read_line 64 (ref mut line_buf) (ref mut r)
let header = Maybe.get (Utf8String.from_slice (Vec.as_slice (ref line_buf)))

let mut body_buf = [0ubyte, 0ubyte, 0ubyte, 0ubyte, 0ubyte]
let _ = BufIo.read_exact (ref mut body_buf[0 ..< 5]) (ref mut r)
let body = Maybe.get (Utf8String.from_bytes body_buf)

Vec.clear_mut (ref mut line_buf)
let more = BufIo.read_line 64 (ref mut line_buf) (ref mut r) |> Result.or true
$"header={header} body={body} eof={more}"
```

## 引数の順序

[`File`](./file.md) や [`Net`](./net.md) が OS ハンドルを第 1 引数に置くリソースハンドル免除モジュールであるのに対し、`BufIo`（および `ByteStream`）は[引数の順序](../conventions.md)の対象末尾原則に従い、`BufReader`・`BufWriter`・`Cursor`・`TcpTimeout`・`Error` を**最後の引数**に置きます。

- **ラッパー構築**: 容量やタイムアウト・チャンク上限などの設定パラメータが先に並び、ラップ対象の下位ストリームやバイト配列が最後です（`BufIo.reader_cap capacity inner`、`BufIo.writer_cap capacity inner`、`BufIo.tcp_with_timeout timeout stream`、`BufIo.chunked_cursor max_chunk data`）。
- **`BufReader` 操作**: 消費バイト数・デリミタ・上限バイト数・書き込み先バッファ（`target` / `output`）が前に並び、読み取り状態を進める `ref mut BufReader<'r>` が最後です（`BufIo.consume count (ref mut r)`、`BufIo.read_exact target (ref mut r)`、`BufIo.read_until delimiter max_bytes (ref mut out) (ref mut r)`、`BufIo.read_line max_bytes (ref mut out) (ref mut r)`）。
- **`BufWriter` 操作**: 書き込むバイト値や入力スライス `data` が先に並び、`ref mut BufWriter<'w>` が最後です（`BufIo.write_byte byte (ref mut w)`、`BufIo.write_some data (ref mut w)`、`BufIo.write_bytes data (ref mut w)`、`BufIo.flush (ref mut w)`）。
- **`ByteStream` 型クラスメソッド**: `ByteStream.ByteRead.read_into buffer source`、`ByteStream.ByteWrite.write_some data sink`、`ByteStream.ByteWrite.flush_stream sink` のいずれも対象ストリームを最後に取ります。

```tsuzuri run=PING%0D%0APONG
let out: Vec<ubyte> = Vec.empty()
let mut w = BufIo.writer_cap 16 out
let ping = "PING\r\n"B
let pong = "PONG"B
let _ = ref mut w |> BufIo.write_bytes (ref ping)
let _ = ref mut w |> BufIo.write_bytes (ref pong)
let bytes = Vec.to_array (Result.get (BufIo.into_winner w))
Maybe.get (Utf8String.from_bytes bytes)
```

## `ByteStream` 型クラスと標準ストリームインスタンス

`std/ByteStream.tt` は同期バイトストリームを抽象化する 2 つの型クラスを定義します。ユーザーコードで型クラス制約やメソッド呼び出しを記述する際は、`ByteStream.ByteRead<'r>`・`ByteStream.ByteWrite<'w>` のようにモジュール名を修飾します。

```text
class ByteRead<'r> {
    def read_into :: ref mut [ubyte..] -> ref mut 'r -> Result<i64, Os.Error>
}

class ByteWrite<'w> {
    def write_some :: ref [ubyte] -> ref mut 'w -> Result<i64, Os.Error>
    def flush_stream :: ref mut 'w -> Result<unit, Os.Error> = \_stream -> Result.Ok ()
}
```

- `ByteRead.read_into`: `buffer[0 ..< n]` へ最大 `buffer.length` バイトを読み込み `Ok n`（`0 <= n <= buffer.length`）を返します。`Ok 0` はストリーム終端（EOF）または `buffer.length == 0` を表し、`1 <= n < buffer.length` は正常な部分読み取り（ショートリード）です。
- `ByteWrite.write_some`: `data` の先頭から最大 `data.length` バイトを書き込み `Ok n`（`0 <= n <= data.length`）を返します。非空の `data` に対して `Ok 0` を返した場合、`BufWriter` はこれ以上書き込めない異常として `BufIo.WriteZero` を返します。`flush_stream` は下位シンク固有のバッファをフラッシュします（既定実装は `Result.Ok ()`）。

| 型 | `ByteRead` | `ByteWrite` | 動作と必要な権限・エフェクト境界・ターゲット到達性 |
| --- | --- | --- | --- |
| [`File.Handle`](./file.md) | 対応（`io fn`） | 対応（`io fn`） | `File.read_into` / `File.write_slice` へ委譲（ハンドルの取得元に応じて `fs` または `stdio` 権限、`--wasm-host wasi` 対応） |
| [`Net.TcpStream`](./net.md) | 対応（`io fn`） | 対応（`io fn`） | タイムアウト `Maybe.None`（無期限）で `Net.read_into` / `Net.write_slice` へ委譲（`net` 権限） |
| `BufIo.TcpTimeout` | 対応（`io fn`） | 対応（`io fn`） | 構成したミリ秒タイムアウト `Maybe<i64>` 付きで `Net.read_into` / `Net.write_slice` へ委譲（`net` 権限） |
| `BufIo.Cursor` | 対応（通常 `fn`） | — | 所有 `[ubyte]` 上のインメモリ読み取り（`chunked_cursor` で 1 回あたりの最大読み取り長を制限可能、権限不要・全ターゲット対応） |
| [`Vec<ubyte>`](../collections/vec.md) | — | 対応（通常 `fn`） | `Vec.extend_slice` によるインメモリ追記（権限不要・全ターゲット対応） |
| ユーザー定義型 | 実装可 | 実装可 | `instance ByteStream.ByteRead<MySource>` / `instance ByteStream.ByteWrite<MySink>` で単相化統合 |

`File.Handle`・`Net.TcpStream`・`BufIo.TcpTimeout` のインスタンスは `io fn`、インメモリの `BufIo.Cursor`・`Vec<ubyte>` のインスタンスは通常の `fn` として実装されています。そのため、`BufIo` のジェネリック関数は `Cursor` や `Vec<ubyte>` に対して通常の `def` から呼び出せる一方、`File.Handle` や `Net.TcpStream` に対しては具体的な呼び出し地点で `io` 境界（`io def`・`main`・`tzroutine`・`IO { ... }` 等）が静的に強制されます。

`BufIo` は内部で `Net` の型を参照しますが、コンパイラの到達可能性解析により **`Cursor`・`Vec<ubyte>`・`File.Handle`・ユーザー定義型のみを使うプログラムでは `@tsuzuri_net_*` シンボルが一切出力されません**。そのため、ソケット非対応の既定 `wasm32` / `wasm64` や `--wasm-host wasi` でもそのままコンパイル・実行でき、不要な `net` 権限も要求されません。

```tsuzuri run=copied=11%20pos=11%20rem=0
def copy_stream :: (ByteStream.ByteRead<'r>, ByteStream.ByteWrite<'w>) => ref mut BufIo.BufReader<'r> -> ref mut BufIo.BufWriter<'w> -> Result<i64, BufIo.Error>
fn copy_stream src dst =
    let mut total = 0
    let mut running = true
    let mut err: Maybe<BufIo.Error> = Maybe.None
    while running && Maybe.is_none (ref err) do
        match BufIo.fill src with
        | Result.Error e -> err = Maybe.Some e
        | Result.Ok 0 -> running = false
        | Result.Ok avail ->
            let write_res = {
                let view = BufIo.buffered (ref (deref src));
                BufIo.write_bytes view dst
            }
            match write_res with
            | Result.Error e -> err = Maybe.Some e
            | Result.Ok () ->
                BufIo.consume avail src
                total += avail
    match err with
    | Maybe.Some e -> Result.Error e
    | Maybe.None ->
        match BufIo.flush dst with
        | Result.Ok () -> Result.Ok total
        | Result.Error e -> Result.Error e

let mut r = BufIo.reader_cap 4 (BufIo.chunked_cursor 3 "hello world"B)
let sink: Vec<ubyte> = Vec.empty()
let mut w = BufIo.writer_cap 5 sink
let copied = copy_stream (ref mut r) (ref mut w) |> Result.or (-1)
let cur_ref = BufIo.rinner (ref r)
$"copied={copied} pos={BufIo.pos cur_ref} rem={(BufIo.rem cur_ref).length}"
```

## `BufReader`：先読み（`fill` と `fill_more`）と上限付きデリミタ走査

### `fill` と `fill_more` の使い分け

プロトコルパーサでバッファ内の未消費スライス `BufIo.buffered (ref r)` をゼロコピーで検査し、確定したバイト数だけ `BufIo.consume count (ref mut r)` で進める際、次の 2 つの充填関数を使い分けます。

- **`BufIo.fill (ref mut r)`**: 未消費バイトが 1 バイト以上残っていれば**下位ストリームを一切読まずに**現在の未消費バイト数 `Ok avail` を即座に返します。未消費バイトが空（`0`）のときのみ下位ストリームから 1 回読み込みます（EOF では `Ok 0`）。
- **`BufIo.fill_more (ref mut r)`**: 現在の未消費バイトだけではフレーム長やトークン境界に足りないときに呼び出します。未消費スライスを `Array.copy_within` で内部バッファ先頭（オフセット `0`）へインプレース圧縮したうえで、残りの空き容量へ下位ストリームから 1 回追記読み込みを行い、**新たに追加されたバイト数** `Ok added` を返します（EOF では `Ok 0`）。
  - すでに未消費データで固定バッファが完全に満杯（空き容量 `0`）の場合は `Result.Error BufIo.LimitExceeded` を返します。
  - 下位ストリームがタイムアウト等の `IoError` を返した場合や `LimitExceeded` となった場合でも、**すでにバッファ内にあった未消費バイト列は 1 バイトも失われず先頭に保持されます**。

### 定長読み取りと大バッファ直接バイパス（`read_into`・`read_byte`・`read_exact`）

- **`BufIo.read_into target (ref mut r)`**: 内部バッファに未消費データがあればまずそこからコピーし、内部バッファが空かつ `target.length >= BufIo.rcap (ref r)` のときは内部バッファを経由せず `target` へ直接 `ByteRead.read_into` を発行します。
- **`BufIo.read_exact target (ref mut r)`**: ショートリードを跨いで `target.length` バイトちょうどが埋まるまで読み込みを繰り返し、途中で EOF に達した場合は `Result.Error BufIo.UnexpectedEof` を返します（内部バッファが空で残り必要長がバッファ容量以上のときは直接読み込みへバイパスします）。

### `max_bytes` 上限付き `read_until` / `read_line` とチャンク跨ぎ `\r\n` 除去

- **`BufIo.read_until delimiter max_bytes (ref mut output) (ref mut r)`**: SIMD の `Bytes.find` で内部バッファを走査し、`delimiter` を含む最大 `max_bytes` バイトを `output` へ追記して追記バイト数を返します（直ちの EOF は `Ok 0`、`max_bytes < 0` は `Os.InvalidInput` の `IoError`）。`max_bytes` バイト読み進めても `delimiter` が現れなかった場合や下位ストリームがエラーを返した場合も、それまでに読んだバイトは `output` に追記された状態で `Result.Error BufIo.LimitExceeded` / `Result.Error (BufIo.IoError _)` を返し、**後続のバイト列は欠落や重複なく `r` 内にそのまま残ります**。
- **`BufIo.read_line max_bytes (ref mut output) (ref mut r)`**: 改行文字を含めて最大 `max_bytes` バイトを走査し、末尾の `\n` または `\r\n`（`\r` と `\n` が別々のチャンク・読み込み境界に分かれて到着した場合を含む）を `output` から除去します。空行や改行で終わらない最終行を含め 1 行読み取れたときは `Ok true`、直ちの EOF では `Ok false` を返します。`read_line` が `IoError` や `LimitExceeded` を返した後に、間にほかの読み取りを挟まず同じ `output` で呼び直すと、行の続きを読む動作（境界を跨ぐ `\r\n` 除去と改行なし最終行の `Ok true` を含む）が維持されます。`output` の末尾へ追記する仕様のため、ループで行ごとに再利用する場合は行が `Ok true` で返った後だけに `Vec.clear_mut` を呼び出します。
- **`rinner`・`rinner_mut`・`into_rinner`**: `rinner_mut` から下位ストリームを直接読み取ると `BufIo.buffered` 内の先読みデータを通過してしまう点、および `into_rinner` でアンラップすると未消費バッファ内データが破棄される点に注意してください。

```tsuzuri run=fill=3,3,4%20limit_err=true%20taken=4%20rest=ef%20crlf=ok
let mut r = BufIo.reader_cap 6 (BufIo.chunked_cursor 3 "abcdef"B)
let f1 = BufIo.fill (ref mut r) |> Result.or (-1)
BufIo.consume 1 (ref mut r)
// 未消費 2 バイト("bc")を先頭へ圧縮し、空き 4 バイトへ次チャンク 3 バイト("def")を追記する
let added = BufIo.fill_more (ref mut r) |> Result.or (-1)
BufIo.consume 1 (ref mut r)
let after_consume = (BufIo.buffered (ref r)).length

// "abcdef\n" に対し上限 4 バイトで '\n' を探すと LimitExceeded となり、後続 "ef\n" が残る
let mut lim_src = BufIo.reader_cap 4 (BufIo.chunked_cursor 2 "abcdef\n"B)
let mut out: Vec<ubyte> = Vec.empty()
let lim_res = BufIo.read_until 10ubyte 4 (ref mut out) (ref mut lim_src)
let is_limit = match lim_res with | Result.Error BufIo.LimitExceeded -> true | _ -> false
let taken = Vec.len (ref out)
Vec.clear_mut (ref mut out)
let _ = BufIo.read_line 16 (ref mut out) (ref mut lim_src)
let rest = Maybe.get (Utf8String.from_slice (Vec.as_slice (ref out)))

// '\r' と '\n' が 1 バイトずつ別チャンクで到着しても両方除去される
let mut crlf_r = BufIo.reader_cap 2 (BufIo.chunked_cursor 1 "ok\r\n"B)
Vec.clear_mut (ref mut out)
let _ = BufIo.read_line 16 (ref mut out) (ref mut crlf_r)
let crlf = Maybe.get (Utf8String.from_slice (Vec.as_slice (ref out)))

$"fill={f1},{added},{after_consume} limit_err={is_limit} taken={taken} rest={rest} crlf={crlf}"
```

## `BufWriter`：書き込みコアレッシング・部分書き込み・明示的フラッシュコントラクト

### コアレッシングと大チャンクの直接バイパス

- **`BufIo.write_byte` / `BufIo.write_bytes`**: 内部バッファの空き容量（`wcap - filled`）に収まる書き込みは、システムコール **0 回**のメモリコピー（`Array.blit`）のみで内部バッファへ集約されます。空き容量を超える `data` が渡された場合は、まず既存の未送信バッファを下位シンクへフラッシュしたうえで、`data.length < wcap` なら空になった内部バッファへ格納し、**`data.length >= wcap` なら内部バッファへのコピーを完全にバイパスして下位シンクへ直接送信**します。
- **`BufIo.write_some`**: 単一ステップのバッファ付き書き込みです。内部バッファに収まった場合は `Ok data.length` を返し、フラッシュ後に `data.length >= wcap` で直接バイパスした場合は下位 `ByteWrite.write_some` 1 回分の書き込みバイト数をそのまま返します。

### 明示的フラッシュコントラクト（`Drop` 非実装）と回収関数

`BufWriter` はスコープ終了時に暗黙のフラッシュを行いません（`Drop` を実装しません）。これにより `IO { ... }` ブロック内の `let!` を跨いで `BufWriter` を保持でき、暗黙のデストラクタ内で発生した書き込みエラーやタイムアウトが静かに無視されるバグを防ぎます。

- ストリームを使い終える前には、必ず **`BufIo.flush (ref mut w)`** または **`BufIo.into_winner w`** を呼び出して結果の `Result` を検査してください。
- `BufIo.into_winner w` はフラッシュ成功時に下位シンク `Ok inner` を返し、失敗時には下位シンクと未送信バイトを保持したままの `Error (err, writer)` を返すため、エラー検査や再試行・ログ記録が可能です。フラッシュせずに分解したい場合は `(inner, pending_bytes)` を返す `BufIo.into_wparts w` を使用します。
- `BufIo.winner_mut (ref mut w)` で下位シンクへ直接書き込むと、`BufIo.wlen (ref w)` に残っている未フラッシュデータよりも**先に**下位シンクへ送出されるため、直接操作の前には `BufIo.flush` を呼んで順序を揃えてください。

### 部分書き込み（Partial Write）と `write_slice` タイムアウトの注意点

フラッシュ中に下位の `ByteWrite.write_some` が `Ok count`（`0 < count < 残長`）を返したのち、続く呼び出しで `Error` または `Ok 0`（`BufIo.WriteZero`）を返した場合、`BufWriter` は送信完了した先頭 `count` バイトを除き、未送信の末尾バイト列を `Array.copy_within` で内部バッファ先頭へ詰めて保持します。

> **`File.Handle`・`Net.TcpStream`・`BufIo.TcpTimeout` における注意**: これら 3 型の標準 `ByteWrite` インスタンスは、全量送信プリミティブである [`File.write_slice`](./file.md) および [`Net.write_slice`](./net.md)（戻り値 `Result<unit, Os.Error>`）へ委譲します。1 回の `write_slice` 呼び出しの途中で OS エラーやソケット書き込みタイムアウト（`Net.TimedOut`）が発生した場合、カーネルへすでに渡されたプレフィックスのバイト数は `BufWriter` に報告されないため、そのまま `BufIo.flush` を再実行すると送信済みプレフィックスが重複送出される可能性があります。これらのハンドル上で書き込みエラーやタイムアウトが発生した場合は、フレーミング不整合を防ぐためストリームを閉じて再接続してください。

### `Alloc` による定常状態ゼロアロケーション検証

固定容量の `BufReader`・`BufWriter` と事前確保した作業用 `Vec<ubyte>` を組み合わせると、定常状態のフレーミング送受信はヒープアロケーション **0 回**で動作します。

```tsuzuri project=bufio_zero_alloc file=ZeroAllocTest.tz
test "BufReader と BufWriter の定常状態読み書きはヒープ確保 0 回で動作する" =
    let wire_in = "CMD 1\r\nCMD 2\r\n"B
    let mut r = BufIo.reader_cap 16 (BufIo.chunked_cursor 3 wire_in)
    let sink: Vec<ubyte> = Vec.with_cap 32
    let mut w = BufIo.writer_cap 8 sink
    let mut scratch: Vec<ubyte> = Vec.with_cap 16
    let start = Alloc.snapshot ()

    while BufIo.read_line 16 (ref mut scratch) (ref mut r) |> Result.or false do
        let _ = BufIo.write_bytes (Vec.as_slice (ref scratch)) (ref mut w)
        let _ = BufIo.write_byte 10ubyte (ref mut w)
        Vec.clear_mut (ref mut scratch)
    let flush_res = BufIo.flush (ref mut w)
    let used = Alloc.since start

    Test.is_true (
        used.allocs == 0 && used.reallocs == 0 && used.frees == 0 && used.bytes == 0
        && Result.is_ok (ref flush_res)
        && Vec.len (BufIo.winner (ref w)) == 12
    )
```

## エラー型 `BufIo.Error`

`BufIo.Error` は `Display` と `Err` を実装し、`BufIo.os_error` で下位の [`Os.Error`](./os.md) を取り出せます。

| バリアント | `Display` メッセージ | 発生条件 |
| --- | --- | --- |
| `BufIo.IoError os_err` | `Os.message os_err` | 下位の `ByteRead` / `ByteWrite` が `Os.Error` を返したとき、または負の `max_bytes`・範囲外のバイト数が返されたとき |
| `BufIo.UnexpectedEof` | `"unexpected end of stream"` | `BufIo.read_exact` でスライスを満たす前にストリーム終端（EOF）へ到達したとき |
| `BufIo.LimitExceeded` | `"buffered read limit exceeded"` | `read_until` / `read_line` が `max_bytes` 以内にデリミタを見つけられなかったとき、または未消費データで満杯のバッファに対して `fill_more` を呼んだとき |
| `BufIo.WriteZero` | `"failed to write whole buffer"` | 非空スライスに対して下位の `ByteWrite.write_some` が `Ok 0` を返したとき |

```tsuzuri run=true%20unexpected%20end%20of%20stream
let mut r = BufIo.reader (BufIo.cursor [1ubyte, 2ubyte])
let mut dst = [0ubyte, 0ubyte, 0ubyte, 0ubyte]
let eof_err = match BufIo.read_exact (ref mut dst[0 ..< 4]) (ref mut r) with
    | Result.Ok () -> "ok"
    | Result.Error err -> $"{Maybe.is_none (ref (BufIo.os_error (ref err)))} {err}"
eof_err
```

## 公開 API 一覧（全 35 関数 + `ByteStream` 型クラス）

### 型と型クラス

| 名前 | 定義 / 種別 | 説明 |
| --- | --- | --- |
| `ByteStream.ByteRead<'r>` | `class ByteRead<'r>` | `read_into :: ref mut [ubyte..] -> ref mut 'r -> Result<i64, Os.Error>` を持つ同期読み取り型クラス |
| `ByteStream.ByteWrite<'w>` | `class ByteWrite<'w>` | `write_some` および既定実装付き `flush_stream` を持つ同期書き込み型クラス |
| `BufIo.Error` | `union Error = IoError of Os.Error \| UnexpectedEof \| LimitExceeded \| WriteZero` | `BufIo` 操作の失敗理由（`Display`・`Err` 実装） |
| `BufIo.BufReader<'r>` | オペークレコード | 固定容量 `[ubyte]` バッファを持つストリームリーダー（`Drop` 非実装） |
| `BufIo.BufWriter<'w>` | オペークレコード | 固定容量 `[ubyte]` バッファを持つストリームライター（`Drop` 非実装） |
| `BufIo.Cursor` | オペークレコード | 所有 `[ubyte]` 上のインメモリ `ByteRead` ストリーム |
| `BufIo.TcpTimeout` | オペークレコード | 呼び出しごとのミリ秒タイムアウト `Maybe<i64>` を保持する `Net.TcpStream` ラッパー |

### エラー・`TcpTimeout`・`Cursor`（8 関数）

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `BufIo.os_error` | `ref BufIo.Error -> Maybe<Os.Error>` | `IoError` のとき内部の `Os.Error` を返し、それ以外のバリアントでは `Maybe.None` を返す |
| `BufIo.tcp_with_timeout` | `own Maybe<i64> -> own Net.TcpStream -> BufIo.TcpTimeout` | `Net.TcpStream` に呼び出し単位のミリ秒タイムアウト（`None` または `Some ms`）を付与してラップする |
| `BufIo.tcp_stream` | `own BufIo.TcpTimeout -> Net.TcpStream` | ラッパーが保持する `Net.TcpStream` ハンドルを取得する |
| `BufIo.tcp_timeout` | `own BufIo.TcpTimeout -> Maybe<i64>` | ラッパーに設定されたミリ秒タイムアウトを取得する |
| `BufIo.cursor` | `own [ubyte] -> BufIo.Cursor` | 所有バイト配列全体を対象とするインメモリ `Cursor` を作成する |
| `BufIo.chunked_cursor` | `own i64 -> own [ubyte] -> BufIo.Cursor` | 1 回の `read_into` で最大 `max_chunk` バイトずつ返す単体テスト用 `Cursor` を作成する（`max_chunk < 1` はトラップ） |
| `BufIo.pos` | `ref BufIo.Cursor -> i64` | `Cursor` の現在の読み取りオフセット（`0 ..= length`）を返す |
| `BufIo.rem` | `ref BufIo.Cursor -> ref [ubyte]` | `Cursor` の未読末尾スライスをゼロコピーで借用する |

### `BufReader` 操作（15 関数）

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `BufIo.reader` | `own 'r -> BufIo.BufReader<'r>` | 既定の 8,192 バイト（8 KiB）バッファで `inner` をラップする |
| `BufIo.reader_cap` | `own i64 -> own 'r -> BufIo.BufReader<'r>` | 指定した固定容量 `capacity` バイト（`capacity < 1` はトラップ）のバッファで `inner` をラップする |
| `BufIo.rcap` | `ref BufIo.BufReader<'r> -> i64` | 内部バッファの固定容量（バイト数）を返す |
| `BufIo.buffered` | `ref BufIo.BufReader<'r> -> ref [ubyte]` | 現在バッファ内にある未消費バイト列 `[pos ..< filled]` をゼロコピーで借用する |
| `BufIo.consume` | `own i64 -> ref mut BufIo.BufReader<'r> -> unit` | 未消費先頭から `count` バイトを消費済みにする（`count < 0` または未消費長超過はトラップ） |
| `BufIo.fill` | `ByteStream.ByteRead<'r> => ref mut BufIo.BufReader<'r> -> Result<i64, BufIo.Error>` | 未消費バイトがあればその長さを即座に返し、空のときのみ 1 回読み込む（EOF は `Ok 0`） |
| `BufIo.fill_more` | `ByteStream.ByteRead<'r> => ref mut BufIo.BufReader<'r> -> Result<i64, BufIo.Error>` | 未消費バイトを先頭へ圧縮して空き領域へ 1 回追記読み込みし、追加バイト数を返す（満杯時は `LimitExceeded`） |
| `BufIo.read_into` | `ByteStream.ByteRead<'r> => ref mut [ubyte..] -> ref mut BufIo.BufReader<'r> -> Result<i64, BufIo.Error>` | 最大 `target.length` バイトを読み取る（バッファが空で大サイズの場合は直接バイパス） |
| `BufIo.read_byte` | `ByteStream.ByteRead<'r> => ref mut BufIo.BufReader<'r> -> Result<Maybe<ubyte>, BufIo.Error>` | 1 バイトを読み取り、EOF では `Ok Maybe.None` を返す |
| `BufIo.read_exact` | `ByteStream.ByteRead<'r> => ref mut [ubyte..] -> ref mut BufIo.BufReader<'r> -> Result<unit, BufIo.Error>` | `target.length` バイトちょうどを満たすまで読み込み、早期 EOF では `UnexpectedEof` を返す |
| `BufIo.read_until` | `ByteStream.ByteRead<'r> => own ubyte -> own i64 -> ref mut Vec<ubyte> -> ref mut BufIo.BufReader<'r> -> Result<i64, BufIo.Error>` | SIMD 走査で `delimiter`（含む）または EOF まで最大 `max_bytes` バイトを `output` へ追記する（超過は `LimitExceeded`） |
| `BufIo.read_line` | `ByteStream.ByteRead<'r> => own i64 -> ref mut Vec<ubyte> -> ref mut BufIo.BufReader<'r> -> Result<bool, BufIo.Error>` | 最大 `max_bytes` バイト以内で 1 行を `output` へ追記し末尾の `\n` / `\r\n` を除去する（EOF は `Ok false`） |
| `BufIo.rinner` | `ref BufIo.BufReader<'r> -> ref 'r` | 下位ストリームへの共有参照を返す |
| `BufIo.rinner_mut` | `ref mut BufIo.BufReader<'r> -> ref mut 'r` | 下位ストリームへの排他参照を返す（直接読み取りは未消費バッファをバイパスする） |
| `BufIo.into_rinner` | `own BufIo.BufReader<'r> -> 'r` | `BufReader` を消費して下位ストリームを取り出す（未消費バッファ内データは破棄される） |

### `BufWriter` 操作（12 関数）

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `BufIo.writer` | `own 'w -> BufIo.BufWriter<'w>` | 既定の 8,192 バイト（8 KiB）バッファで `inner` をラップする |
| `BufIo.writer_cap` | `own i64 -> own 'w -> BufIo.BufWriter<'w>` | 指定した固定容量 `capacity` バイト（`capacity < 1` はトラップ）のバッファで `inner` をラップする |
| `BufIo.wcap` | `ref BufIo.BufWriter<'w> -> i64` | 内部バッファの固定容量（バイト数）を返す |
| `BufIo.wlen` | `ref BufIo.BufWriter<'w> -> ref [ubyte]` | 現在内部バッファに溜まっている未フラッシュのバイトスライスをゼロコピーで借用する |
| `BufIo.flush` | `ByteStream.ByteWrite<'w> => ref mut BufIo.BufWriter<'w> -> Result<unit, BufIo.Error>` | 未送信バッファをすべて下位シンクへ書き出し、`ByteWrite.flush_stream` を呼び出す |
| `BufIo.write_byte` | `ByteStream.ByteWrite<'w> => own ubyte -> ref mut BufIo.BufWriter<'w> -> Result<unit, BufIo.Error>` | 1 バイトをバッファへ追記する（満杯時は先にフラッシュする） |
| `BufIo.write_some` | `ByteStream.ByteWrite<'w> => ref [ubyte] -> ref mut BufIo.BufWriter<'w> -> Result<i64, BufIo.Error>` | 1 ステップのバッファ付き書き込みを行い、受け付けられたバイト数を返す |
| `BufIo.write_bytes` | `ByteStream.ByteWrite<'w> => ref [ubyte] -> ref mut BufIo.BufWriter<'w> -> Result<unit, BufIo.Error>` | `data` 全量を書き込む（空きに収まればメモリコピーのみ、容量以上の大チャンクはフラッシュ後に直接送信） |
| `BufIo.winner` | `ref BufIo.BufWriter<'w> -> ref 'w` | 下位シンクへの共有参照を返す |
| `BufIo.winner_mut` | `ref mut BufIo.BufWriter<'w> -> ref mut 'w` | 下位シンクへの排他参照を返す（直接書き込みは未フラッシュデータより先に送出される） |
| `BufIo.into_winner` | `ByteStream.ByteWrite<'w> => own BufIo.BufWriter<'w> -> Result<'w, (BufIo.Error * BufIo.BufWriter<'w>)>` | フラッシュして下位シンクを取り出す（失敗時は未送信データを保持した `BufWriter` ごと返却） |
| `BufIo.into_wparts` | `own BufIo.BufWriter<'w> -> ('w * [ubyte])` | フラッシュせずに分解し、`(下位シンク, 未送信バイト配列)` の組を返す |

## 関連項目

- [File](./file.md)
- [Net](./net.md)
- [Os](./os.md)
- [IO](./io.md)
- [Bytes](../encoding/bytes.md)
- [ByteWriter](../encoding/byte-writer.md)
- [Vec](../collections/vec.md)
- [Alloc](../testing/alloc.md)
- [引数の順序](../conventions.md)

# IO

`IO` モジュールは、直接実行の `io def` 関数として提供される標準入出力 API（`IO.gets`・`IO.print`・`IO.puts`・`IO.eprint`・`IO.eputs` および `try_*` 版）と、外部世界への副作用を未実行の値として扱うファーストクラスの遅延アクション型 `IO<'a>` を提供します。

標準入出力関数は `io def`・`def main`・トップレベル式・`tzroutine { ... }`・`IO { ... }`・`test`・`bench` の各 I/O 境界からサンク確保なしで直接呼び出せます（通常の非 `io` `def` や `pure def` からの直接呼び出しは `E1029` `io_call_requires_io_def` となります）。一方、未実行のアクションを値として構築・合成したい場合は `IO { ... }` コンピュテーション式や `IO.pure`・`IO.map`・`IO.bind` を使用します。

標準入出力を読み書きする関数にはパッケージ権限 `stdio` が必要です。`IO.pure`・`IO.map`・`IO.bind` など、アクションを組み立てるだけの純粋な操作には権限は不要です。権限の宣言と検査の詳細は [パッケージ管理](../../modules/packages.md) を参照してください。

## 要点

- 標準入出力関数は `print` / `puts`（標準出力）、`eprint` / `eputs`（標準エラー出力）、`gets`（標準入力）の直接実行 `io def` 関数として提供されます。
- 出力関数は `Display<'a> => 'a -> unit`（`try_*` 版は `Result<unit, IO.Error>`）として値を共有借用で受け取るため、`Capture<'a>` は不要であり、非 `Copy` の文字列や配列、`Drop` 実装型もムーブ消費せずにそのまま出力できます。
- `try_` 接頭辞付きの関数は失敗を `Result<'a, IO.Error>` として返し、`try_` のない関数は失敗時にトラップします。
- `IO<'a>` は内部に `io (unit -> 'a)` を持つオペークな遅延アクションであり、`IO { ... }` ブロックで構築した時点では副作用を起こさず、`let!` / `do!` やトップレベルで実行された回数だけ処理が走ります。
- `def main :: unit -> i32`（または `[string] -> i32`）の戻り値およびトップレベルの `IO<i32>` 結果値がプロセスの終了コードになります。

## 遅延アクション `IO<'a>` の評価モデル

`IO<'a>` の内部表現は `io (unit -> 'a)` のクロージャですが、レコードのフィールドはオペーク（内部表現非公開）であり、`action.work` のように直接参照すると `E1022` になります。ユーザーから直接呼び出せる `IO.run` も公開されていません。遅延 `IO<'a>` アクションを実行する手段は、`def main` や `io def` のようなビルダーを持たない関数本体での `let!` / `do!`、`IO { ... }` 内での合成、およびトップレベルの `IO` 結果式に限定されています。

```mermaid
flowchart TD
    build["IO { ... } で遅延アクションを構築"] --> held["IO<'a> 値として保持"]
    held --> drop["実行せずに破棄"]
    held --> exec["let! / do! で実行"]
    drop --> noop["副作用は発生しない"]
    exec --> effect["実行回数だけ入出力が発生"]
```

`IO { ... }` ブロックの内部では `IO.puts` や `File.reads` などの `io def` を直接呼び出せますが、ブロック自体は未実行の `IO<'a>` 値を返すため、構築しただけでは副作用が発生しません。同じ `IO` 値を 2 回 `do!` で実行すれば、副作用も 2 回発生します。

```tsuzuri run=now%0Atick%0Atick
def main :: unit -> i32 = \() ->
    let _unused = IO { IO.puts "not yet" }
    IO.puts "now"
    let tick = IO { IO.puts "tick" }
    do! tick
    do! tick
    0
```

`IO { ... }` は内側の `io def` 呼び出しを遅延サンクへ閉じ込めるため、通常の非 `io` 関数や `pure def` の内部からでも、副作用を実行せずに `IO<'a>` 値を構築して返すことができます（構築時に外側で評価される式には通常の純粋性・`io` 境界検査が適用されます）。

## コンピュテーション式と `main`

`def main :: unit -> i32` や `io def` の本体では、`IO.puts` のような直接実行 `io def` 関数を `do!` や `let!` なしでそのまま呼び出せます。さらに、`IO<'a>` 型の遅延アクションを返す関数や値に対して `let!`・`do!` を書くと、その場で順次実行されます（`Maybe` や `Result` など `IO` 以外のビルダー型を返す関数でも、値位置ではない制御文の中に書いた `do! io_action` はその場で直接実行されます）。一方、`IO { ... }` ブロックを使うと、複数のステップを合成した新しい `IO<'a>` 値を実行せずに構築できます。

```tsuzuri run=1%0A2%0Ahello%20Tsuzuri%0A7%0A42
def greet :: own string -> IO<i64>
fn greet name = IO {
    IO.puts $"hello {name}"
    return name.length
}

def main :: unit -> i32 = \() ->
    do! IO {
        for n in [1, 2] do
            IO.puts n
    }
    let title = "Tsuzuri"
    let! length = greet title
    IO.puts length
    let! sum = IO {
        let! left = IO.pure 20
        and! right = IO.pure 22
        return left + right
    }
    IO.puts sum
    0
```

- `IO { ... }` 内の `for` ループは `IO.For` に展開されます。要素型に `Copy<'a>` と `Capture<'a>` が要求されるため、`[i64]` のような `Copy` 配列を反復できます。
- `and!` は `IO.MergeSources` に展開され、左辺のアクションを実行してから右辺のアクションを実行します（並列実行ではありません）。
- ビルダー名を省略したコンピュテーション本体で `IO` と `Maybe`（または `Result`）を組み合わせて `let!` すると、`IO.Using` を介して `IO<Maybe<...>>` や `IO<Result<...>>` が合成されます。途中で `None` や `Error` になった場合は後続ステップをスキップし、エラー型を暗黙に変換しません。

```tsuzuri
IO {
    match IO.gets () with
    | Maybe.Some text -> IO.puts text
    | Maybe.None -> ()
}
```

上記のトップレベル式は `IO<unit>` 型を持ちます。標準入力から 1 行読み取り、`Some` のときのみ標準出力へ書き出し、EOF（`None`）なら何も出力せずに終了します。

## 直接呼び出しと末尾ループ

本体が `IO { ... }` ブロックだけの関数 `f` を `let!`・`do!`・`return!`・`match!` で直接呼ぶ箇所（`let! x = f a b` など）は、`IO` の値を作らずに、ブロックの本体を直接呼び出します。呼び出しごとの環境の確保と複製、関数値を介した呼び出しは起きません。ブロックの最後の文（`if` や `match!` の各分岐の最後の文を含みます）が自分自身を呼ぶ `return! f ...` のときは、参照や関数値の引数に受け取った値をそのまま渡していれば、反復ごとにスタックを使わないループになります。反復の回数によらず、スタックの使用量は一定です。

```tsuzuri run=500000500000
def rec sum_to :: i64 -> i64 -> IO<i64> = \n acc -> IO {
    if n == 0 then return acc else return! sum_to (n - 1) (acc + n)
}

def main :: unit -> i32 = \() ->
    let! total = sum_to 1000000 0
    IO.puts total
    0
```

次のどれかに当てはまる箇所は、`IO` の値を作ってから実行します。

- `IO` の値を変数やフィールドに入れてから実行する、値を関数に渡す、2 回以上実行する。
- `f` の本体が `IO { ... }` の前に束縛を持つ、`if` で 2 つのブロックから選ぶ、`IO.map` などのほかの関数で値を作る。
- ブロックが使わない引数に、リテラルと、解放の要らない変数の読み出し以外の式を渡す。
- ブロックが捕捉する値に、参照カウントを持つ値（`Arc` など）、`Drop` を実装した値、Objective-C や COM のオブジェクトが含まれる。ブロックの最後の `return!` では、ブロックの中のローカル変数にこれらが含まれるときも同じです。プログラムのどこかでこれらの値を使うときは、関数値と、関数値を持つ値（`IO` の値など）も、これらを含むものとして扱います。

最後の条件は、値の解放の時点を守るためです。`IO` の値を実行する間、捕捉した値は実行が終わるまで残り、捕捉した値を消費する本体には複製が渡ります。直接の呼び出しでは捕捉した値が本体へ移るので、解放の時点が変わります。参照カウントや `Drop` がなければ、この違いはプログラムから観測できません。

`return! f (ref xs[1..]) ...` のような部分スライス、新しい関数値、または内部可変性や関数値を介して借用を保持しうる型（`Mutex<Maybe<unit -> i64>>` など）への共有参照を渡す呼び出しは、ブロックの本体を直接呼び出しますが、深さに比例してスタックを使います。`own` を付けない関数型の仮引数も、関数値への共有参照です。`Atomic<i64>` や `Mutex<string>` は、内部可変性があっても借用を保持しないので、共有参照をそのまま渡す呼び出しはループになります。`IO` の値を作ってから実行する呼び出しも、深さに比例してスタックを使います。これらは現在の実装の性能の特性で、[自己末尾再帰のループ変換と相互末尾呼び出し](../../expressions/functions.md#自己末尾再帰のループ変換と相互末尾呼び出し)の保証された末尾呼び出しには含みません。

## 標準出力・標準エラー出力・標準入力

入出力関数は「出力先（標準出力 / `err`）」「改行の有無（なし / `ln`）」「失敗時の扱い（トラップ / `try_`）」の直交した組み合わせで構成されています。

| 関数（トラップ系） | 関数（`Result` 系） | 対象ストリーム | 改行の扱い |
| --- | --- | --- | --- |
| `IO.print` | `IO.try_print` | 標準出力（fd 1） | 付与しない |
| `IO.puts` | `IO.try_puts` | 標準出力（fd 1） | 末尾に LF（`\n`）を付与 |
| `IO.eprint` | `IO.try_eprint` | 標準エラー出力（fd 2） | 付与しない |
| `IO.eputs` | `IO.try_eputs` | 標準エラー出力（fd 2） | 末尾に LF（`\n`）を付与 |
| `IO.gets` | `IO.try_gets` | 標準入力（fd 0） | 末尾の LF または CRLF を除去 |

### 出力の仕様

- `Display<'a>` を満たす任意の型の値を共有借用で受け取り（`Capture<'a>` 不要）、その場で文字列化して UTF-8 バイト列として出力します。文字列途中の NUL（`\u0000`）も切り捨てずにそのまま書き出します。
- ネイティブ環境では書き込みのたびにストリームをフラッシュします。書き込み途中で OS エラーが発生した場合、すでに送出されたバイトは巻き戻されません。
- `string` に孤立サロゲートが含まれる場合、OS への書き込みを行う前に `Result.Error IO.InvalidEncoding` となります。
- `tsuzuri run` は標準エラー出力をそのまま端末へ転送します（`--json` 指定時のみプロセス終了まで収集して診断に含めます）。

### 入力の仕様

`IO.try_gets ()` は `Result<Maybe<string>, IO.Error>` を直接返します（`io def`、引数には `()` を渡します）。

- 1 行読み取れた場合は `Ok (Some line)` を返します。空行は `Ok (Some "")`、末尾に改行がない最終行も `Ok (Some line)` です。
- 行末の `\n`（LF）および `\r\n`（CRLF）は取り除かれますが、単独の `\r`（CR）は保持されます。
- 入力ストリームの終端（EOF）に達している場合は `Ok None` を返します。
- 入力バイト列が妥当な UTF-8 でない場合は置換文字（`U+FFFD`）に置き換えず、`Error IO.InvalidEncoding` を返します。
- 単独のネイティブ実行ファイルおよび `--wasm-host wasi` では、`IO.gets` / `IO.try_gets` と `File.stdin ()` の `File.read` / `File.read_into` は 1 つの先読みバッファを共有するため、同じ標準入力から行読み込みとバイナリ読み込みを交互に行っても先読み済みのバイトは失われません。一方、ホスト C と同じ `FILE*` を共有する必要がある出力（`--emit object`・`--emit shared`、および外部オブジェクト・ライブラリをリンクするか利用者モジュールの `extern` 関数が最終 IR に残る実行ファイル）では `IO.gets` が C 標準ライブラリの `stdin` バッファを使うため、`IO.gets` と `File.stdin ()` を同一ストリーム上で混在させることはできません（混在が必要な場合は `BufIo.reader (File.stdin ())` を使用してください）。

### `try_*` 系とトラップ系の違い

`IO.Error` は標準入出力専用の失敗を表す共用体です（ファイルやソケットが返す [`Os.Error`](./os.md) とは別の型です）。

```text
union Error = ReadFailed | WriteFailed | InvalidEncoding | Unavailable
```

| ケース | 発生条件 |
| --- | --- |
| `IO.ReadFailed` | 標準入力からの読み取り中に I/O エラーが発生した |
| `IO.WriteFailed` | 標準出力または標準エラー出力への書き込み・フラッシュに失敗した |
| `IO.InvalidEncoding` | 入力行が不正な UTF-8 であるか、出力文字列に孤立サロゲートが含まれる |
| `IO.Unavailable` | 標準ストリーム自体が存在しない（ハンドルなしで起動された Windows GUI プロセスや閉じられたディスクリプタ 0/1/2） |

`try_` が付かない `gets`・`print`・`puts`・`eprint`・`eputs` は、対応する `try_*` の結果を `Result.get` で取り出します。エラー発生時は回復不能なトラップとなります（Windows GUI サブシステム等で標準エラー出力が存在しない場合、トラップ報告は `OutputDebugStringW` へ送られます）。なお `IO.*` の書き込みは `try_*` 系を含めて `SIGPIPE` を抑止しないため、POSIX の既定設定下では切断されたパイプへの書き込みでプロセスが `SIGPIPE` により終了します。不正エンコーディングからの回復には `try_*` 系を、パイプ切断（`EPIPE`）から回復したい場合には [`File.write_slice (File.stdout ())`](file.md) を使用してください。

```tsuzuri run=encoding%0Aok%0Aaccepted%0Astdout
def main :: unit -> i32 = \() ->
    let bad = IO.try_print "\uD800"
    IO.puts (match bad with
        | Result.Error IO.InvalidEncoding -> "encoding"
        | Result.Error IO.WriteFailed -> "write-failed"
        | Result.Error IO.ReadFailed -> "read-failed"
        | Result.Error IO.Unavailable -> "unavailable"
        | Result.Ok _ -> "wrote")
    let ok = IO.try_puts "ok"
    IO.puts (if Result.is_ok (ref ok) then "accepted" else "failed")
    IO.eprint "note: "
    IO.eputs "stderr"
    IO.puts "stdout"
    0
```

### 移行診断（`E1040`）と `tsuzuri fix`

標準入出力・OS API の移行に対して、コンパイラは `E1040` と確実な自動修正案（`tsuzuri fix` 1 ラウンドで書き換え可能）を提供します。

- **旧関数名の移行（kind: `renamed_io_function`）**: 旧来の 18 関数名（E17 の名前および E17 以前の長大な名前）は廃止され、C 標準ライブラリ風の短い名前に統一されました。
- **直接実行 `io def` 呼び出しへの移行（kind: `migrated_direct_io_call`）**: `io def` 化された関数に対して旧来の `do! IO.puts x` や非ビルダー文脈での `let! r = File.reads p` を記述すると、`E1040` が報告され、`tsuzuri fix` により `do!` の除去および `let!` から `let` への書き換えが自動で適用されます。

| 廃止された旧名（E17 / E17 以前） | 現在の関数名 |
| --- | --- |
| `IO.readln`・`IO.read_line` / `IO.try_readln`・`IO.try_read_line` | `IO.gets` / `IO.try_gets` |
| `IO.write` / `IO.try_write` | `IO.print` / `IO.try_print` |
| `IO.writeln`・`IO.write_line` / `IO.try_writeln`・`IO.try_write_line` | `IO.puts` / `IO.try_puts` |
| `IO.write_err`・`IO.write_error` / `IO.try_write_err`・`IO.try_write_error` | `IO.eprint` / `IO.try_eprint` |
| `IO.write_errln`・`IO.write_error_line` / `IO.try_write_errln`・`IO.try_write_error_line` | `IO.eputs` / `IO.try_eputs` |

## 終了コードとトップレベル式の評価

`Main.tz` のエントリーポイントには次の 2 形式があり、両方を同じファイルに混在させると `E2004` になります。

1. **`def main :: unit -> i32` または `def main :: [string] -> i32`**: 返却した `i32` がそのまま終了コードになります。戻り値の自動出力は行われません。コマンドライン引数の詳細は [Env](./env.md) を参照してください。
2. **トップレベル式形式**: `main` を定義せずトップレベルに式を並べた場合、末尾の式が次の規則で扱われます。
   - 末尾の式が `IO<i32>` 型であれば、そのアクションを 1 回実行し、得られた `i32` を終了コードとします（値は自動表示されません）。
   - 末尾の式がそれ以外の `IO<'a>` 型であれば、アクションを 1 回実行して終了コード `0` で終了します。
   - 末尾の式が `IO` 以外であれば、`unit` は何も出さず、`Display` を持つ型やプリミティブ型は表示して終了コード `0` で終了します。
   - 末尾の式より前に裸の `do expr`（`!` なし）があっても、`let!`・`do!` などの束縛が無ければ、末尾の式は上の規則どおりに扱われます（[ビルダー名の省略形](../../expressions/computation-expressions.md#ビルダー名の省略形)）。

デストラクタ（`Drop`）をスキップしてプロセスを強制終了させない設計方針のため、`exit` に相当する関数は標準ライブラリに存在しません。異常終了コードを返したい場合は、`main` から非ゼロの `i32` を返却します。`tsuzuri run` は子プロセスが `0` 以外で終了すると `E2005` を報告します（POSIX では親プロセスから観測できる終了ステータスは下位 8 ビットです）。

## 所有権・並行実行・WebAssembly

- **所有権と借用**: `IO.print`・`IO.puts`・`IO.eprint`・`IO.eputs`（および `try_*` 版）は引数を共有借用（`Display<'a> => 'a -> ...`、`Capture<'a>` 不要）で受け取るため、`string` や配列、`Drop` 実装型のような非 `Copy` 値を渡しても所有権はムーブせず、直後に元の変数をそのまま再利用できます。一方、遅延アクションを構築する `IO { ... }` ブロックへ外側の値を捕捉する際は `Capture` 規則が適用され、排他借用（`ref mut`）や `Drop` 実装型の値は捕捉できません（`E1005`）。
- **`tzroutine` との統合**: 直接実行の `io def` 呼び出しと遅延 `IO` アクションの `let!` / `do!` 実行は、メインスレッドだけでなく `tzroutine { ... }` 本体からも行えます。tzroutine が OS 入出力で待機している間も、スケジューラは他の tzroutine の実行を継続します（[tzroutine](../../concurrency/tzroutine.md)）。
- **WebAssembly 対応**: 既定の `wasm32` / `wasm64` ターゲットでは、プログラムから実際に到達した標準入出力操作のみを `tsuzuri_io.read_line` / `tsuzuri_io.write` としてホストからインポートします（`IO` 未使用のプログラムではインポートは増えません）。`--wasm-host` を指定しないモジュールで書き出し（`tsuzuri_io.write`）のみを使用し、`tsuzuri_io.read_line`・ホスト ABI・OS API・`--wasm-feature net`・`--allocator counting` のいずれも持たない場合は、`memory` のみをエクスポートし `tsuzuri_alloc` / `tsuzuri_free` のエクスポートを外して未使用ヒープをリンク除去します。`--wasm-host wasi` を指定した場合は WASI preview1 の `fd_read` / `fd_write` にコンパイルされます（[WebAssembly](../../compiler/webassembly.md)）。

```tsuzuri run=Tsuzuri%0A7
def main :: unit -> i32 = \() ->
    let name = "Tsuzuri"
    IO.puts name
    IO.puts name.length
    0
```

## 引数の順序

標準ライブラリ全体の設計規約（[標準ライブラリの規約](../conventions.md)）に従い、`IO.bind` と `IO.map` は対象となる `IO` アクションを**最後の引数**に取ります。これにより、パイプライン演算子 `|>` や関数合成 `>>` でアクションの変換を自然に連鎖できます。

```tsuzuri run=42
def main :: unit -> i32 = \() ->
    let pipeline = IO.bind (\n -> IO.pure (n * 2)) >> IO.map (\n -> n + 2)
    let! answer = IO.pure 20 |> pipeline
    IO.puts answer
    0
```

一方、コンピュテーション式 `IO { ... }` のデシュガー先である大文字始まりのビルダー操作（`IO.Bind`・`IO.Combine`・`IO.For` など）はコンパイラプロトコル免除の対象であり、コンピュテーション式の規則に沿った引数順（`Bind action next`）を持ちます。

## 公開 API

### 型定義

```text
record IO<'a> // 不透明（opaque）
union Error = ReadFailed | WriteFailed | InvalidEncoding | Unavailable
```

### アクション構築と合成（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `IO.pure` | `Capture<'a> => own 'a -> IO<'a>` | 副作用を起こさず指定した値を返すアクションを生成 |
| `IO.bind` | `own ('a -> IO<'b>) -> own IO<'a> -> IO<'b>` | アクションの結果を次のアクション生成関数へ渡して連結 |
| `IO.map` | `own ('a -> 'b) -> own IO<'a> -> IO<'b>` | アクションの結果に関数を適用して変換 |

### 標準入出力（10 関数、`io def`）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `IO.gets` | `own unit -> Maybe<string>` | 標準入力から 1 行読み取る（失敗時はトラップ） |
| `IO.try_gets` | `own unit -> Result<Maybe<string>, IO.Error>` | 標準入力から 1 行読み取る（失敗時は `Error`） |
| `IO.print` | `Display<'a> => 'a -> unit` | 標準出力へ改行なしで書き出す（失敗時はトラップ） |
| `IO.puts` | `Display<'a> => 'a -> unit` | 標準出力へ書き出して LF を付与（失敗時はトラップ） |
| `IO.eprint` | `Display<'a> => 'a -> unit` | 標準エラー出力へ改行なしで書き出す（失敗時はトラップ） |
| `IO.eputs` | `Display<'a> => 'a -> unit` | 標準エラー出力へ書き出して LF を付与（失敗時はトラップ） |
| `IO.try_print` | `Display<'a> => 'a -> Result<unit, IO.Error>` | 標準出力へ改行なしで書き出す（失敗時は `Error`） |
| `IO.try_puts` | `Display<'a> => 'a -> Result<unit, IO.Error>` | 標準出力へ書き出して LF を付与（失敗時は `Error`） |
| `IO.try_eprint` | `Display<'a> => 'a -> Result<unit, IO.Error>` | 標準エラー出力へ改行なしで書き出す（失敗時は `Error`） |
| `IO.try_eputs` | `Display<'a> => 'a -> Result<unit, IO.Error>` | 標準エラー出力へ書き出して LF を付与（失敗時は `Error`） |

### コンピュテーションビルダー操作（11 関数）

通常のアプリケーションコードから直接呼び出す必要はありませんが、`IO { ... }` 構文の展開先として公開されています。

| 関数 | シグネチャ | 対応する構文・役割 |
| --- | --- | --- |
| `IO.Return` | `Capture<'a> => own 'a -> IO<'a>` | `return expr` |
| `IO.ReturnFrom` | `own IO<'a> -> IO<'a>` | `return! action` |
| `IO.Bind` | `own IO<'a> -> own ('a -> IO<'b>) -> IO<'b>` | `let! x = action` / `do! action` |
| `IO.BindReturn` | `own IO<'a> -> own ('a -> 'b) -> IO<'b>` | 末尾の `let! ... return ...` 最適化形 |
| `IO.MergeSources` | `own IO<'a> -> own IO<'b> -> IO<('a * 'b)>` | `let! a = ... and! b = ...`（左から右へ順次実行） |
| `IO.Using` | `own (('a -> 'b) -> 'c) -> own ('a -> IO<'b>) -> IO<'c>` | `Maybe` や `Result` など他コンピュテーションとの合成 |
| `IO.Zero` | `IO<unit>` | `else` のない条件分岐や空ブロックの単位元 |
| `IO.Delay` | `own (unit -> IO<'a>) -> IO<'a>` | ブロック本体の評価遅延 |
| `IO.Combine` | `own IO<unit> -> own IO<'a> -> IO<'a>` | 副作用アクションと後続式の直列結合 |
| `IO.For` | `(Copy<'a>, Capture<'a>) => own ['a] -> own ('a -> IO<unit>) -> IO<unit>` | `IO { for x in xs do ... }` |
| `IO.While` | `own (unit -> bool) -> own IO<unit> -> IO<unit>` | `IO { while cond do ... }` |

## 関連項目

- [File](./file.md)
- [Os](./os.md)
- [Env](./env.md)
- [Result](../core/result.md)
- [Maybe](../core/maybe.md)
- [標準ライブラリの規約](../conventions.md)
- [コンピュテーション式](../../expressions/computation-expressions.md)
- [エラーハンドリング](../../expressions/error-handling.md)
- [tzroutine](../../concurrency/tzroutine.md)
- [WebAssembly](../../compiler/webassembly.md)

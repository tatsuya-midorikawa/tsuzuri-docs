# ByteWriter

`ByteWriter` は、伸長可能な `ref mut Vec<ubyte>` および固定容量バッファ上のカーソル `ByteWriter.SliceWriter { r }` に対し、中間の UTF-16 `string` や一時 `utf8string` をヒープ確保せずにバイト列・文字列・整数・浮動小数点数・SIMD エスケープ済みテキスト（HTML・JSON・URL）を直接書き出すインメモリバイト書式ライタです。

HTML テンプレート生成、HTTP レスポンス構築、Server-Sent Events、JSON シリアライズ、構造化ログ出力などで、手動のオフセット変数管理や 1 バイト単位のエスケープループ、文字列補間 `$"..."` による一時 UTF-16 確保を一掃できます。`ByteWriter` は名前を参照したプログラムにのみ読み込まれるオプトインの予約標準モジュール（`std/ByteWriter.tz`）であり、型・関数は `ByteWriter.i64` や `ByteWriter.SliceWriter` のように修飾名で記述します（同名のユーザーモジュールは `E1011`）。

## 要点

- `ref mut Vec<ubyte>` に追記する **18 関数**と、固定容量スライスへ書き込む `ByteWriter.SliceWriter { r }` 向けの **17 関数**の計 **35 公開関数**、およびエラー共用体 `ByteWriter.Error`（`BufferFull | InvalidPercentEscape`、`Eq` 実装済み）を提供します。
- `Vec.with_cap` で十分な容量を事前確保した `Vec<ubyte>` への全書出し操作（UTF-16 `string` の直接 UTF-8 変換、整数・浮動小数点数フォーマット、HTML・JSON・URL エスケープおよび URL デコードを含む）は、実行時のヒープ確保 **0 回** で動作します。
- `ByteWriter.SliceWriter { r }` の全 17 関数は静的にも `@no_alloc`・`@no_copy` を満たし、バッファ残容量不足時はトラップせず `Result.Error ByteWriter.BufferFull` を返してカーソル位置 `pos` を呼び出し前の位置へ復元します。
- HTML5/OWASP・JSON 文字列内容・URL パーセント符号化／復号のスキャンには、ポータブルな 128 ビット SIMD（`i8ux16`・`mask8x16`・`Simd.to_bitmask`・`Int.trailing_zeros`）による 16 バイト一括判定と無害区間の一括コピー（`Vec.extend_slice` / `Array.blit`）を用い、16 バイト未満の末尾はスカラー処理で補います。全 5 ネイティブホストおよび WebAssembly（`-O0`・`-O3`）で完全に同一のバイト列を生成します。
- 全 35 関数が[標準ライブラリの設計規約](../conventions.md)に従い、操作対象（`ref mut Vec<ubyte>` または `ByteWriter.SliceWriter { r }`）を**最後の引数**に取ります。

## 基本的な使い方

`Vec.with_cap` で出力先バッファを事前確保し、リテラル `utf8string`・数値・UTF-16 `string`・HTML/URL エスケープ済みテキストを順に書き出します。完成したバイト列は `Vec.as_slice` でそのまま送信・検査するか、`Utf8String.from_bytes` で `utf8string` へ変換できます。

```tsuzuri run=<a%20href="/item?q=a%2520b%2526c"%20data-id="42">Deluxe%20&lt;Set&gt;%20($19.95)</a>
let mut out: Vec<ubyte> = Vec.with_cap 128
let open_tag = u8"<a href=\"/item?q="
let mid_id = u8"\" data-id=\""
let close_open = u8"\">"
let close_tag = u8"</a>"
let query = u8"a b&c"
let label = "Deluxe <Set>"

ByteWriter.utf8 (ref open_tag) (ref mut out)
ByteWriter.url_enc (Utf8String.as_bytes (ref query)) (ref mut out)
ByteWriter.utf8 (ref mid_id) (ref mut out)
ByteWriter.i64 42 (ref mut out)
ByteWriter.utf8 (ref close_open) (ref mut out)
ByteWriter.html_esc_str (ref label) (ref mut out)
let price_prefix = u8" ($"
ByteWriter.utf8 (ref price_prefix) (ref mut out)
ByteWriter.f64_fixed 2 19.95 (ref mut out)
ByteWriter.u8 41ubyte (ref mut out)
ByteWriter.utf8 (ref close_tag) (ref mut out)

Maybe.get (Utf8String.from_bytes (Vec.to_array out))
```

## 引数の順序

`ByteWriter` モジュールは[引数の順序](../conventions.md)の原則に従い、書き込み先または読み取り対象である **`ref mut Vec<ubyte>`・`ref mut ByteWriter.SliceWriter { r }`・`ref ByteWriter.SliceWriter { r }` を常に最後の引数**に置きます。

- 単一値書出しは `値 -> 出力先` の順です（例: `ByteWriter.i64 value output`、`ByteWriter.buf_utf8 text writer`）。
- 固定小数点書出しは `精度 -> 値 -> 出力先` の順です（`ByteWriter.f64_fixed precision value output`、`ByteWriter.buf_f64_fixed precision value writer`）。
- URL 復号は `plus_as_space -> 入力バイト列 -> 出力先` の順です（`ByteWriter.url_dec_into plus_as_space bytes output`）。

対象が最後にあるため、直接呼び出しでは先行する引数式の中で出力先の長さなどを読み取れます（例: `ByteWriter.i64 (Vec.len (ref out)) (ref mut out)`）。一方、パイプライン `ref mut out |> ByteWriter.i64 ...` は `out` を先に排他借用するため、後続引数で同じ `out` を読むと `E1014` になります。

```tsuzuri run=abc3
let mut out: Vec<ubyte> = Vec.with_cap 16
let head = u8"abc"
ref mut out |> ByteWriter.utf8 (ref head)
ByteWriter.i64 (Vec.len (ref out)) (ref mut out)
Maybe.get (Utf8String.from_bytes (Vec.to_array out))
```

## `Vec<ubyte>` モード（伸長可能バッファ）

`Vec<ubyte>` モードでは、空き容量が十分であれば内部バッファの末尾へ直接書き込み、容量が不足した場合にのみ `Vec` を自動拡張します。

### バイト・文字列と UTF-16 直接トランスコード

- `ByteWriter.u8`: 1 バイトを末尾へ追加します。
- `ByteWriter.u16_le` / `ByteWriter.u32_le` / `ByteWriter.u64_le`: 2・4・8 バイトのリトルエンディアン整数を単一の容量検査・非整列ストア（`Bytes.push_u*_le` 経由）で追記します。
- `ByteWriter.put` / `ByteWriter.utf8`: `Vec.extend_slice` により単一の一括コピーで追記します。`utf8` は `Utf8String.as_bytes` 経由のため再検証や中間コピーを行いません。
- `ByteWriter.str`: UTF-16 `string` を一時 `utf8string` へ変換せず、直接 UTF-8 バイト列へトランスコードして追記します。妥当なサロゲートペアは 4 バイト UTF-8 として出力し、孤立サロゲートは置換文字 U+FFFD（`EF BF BD`）として出力します。

### 整数・浮動小数点数のゼロ確保フォーマット

- `ByteWriter.i64` / `ByteWriter.u64` / `ByteWriter.hex` / `ByteWriter.hex_up`: ランタイムの整数フォーマッタ（`integer.ll`）を用いて `Vec<ubyte>` の空き容量へ直接 ASCII 数字・16 進数字（`0x` 接頭辞なし）を書き込みます。`i64` 最小値（`-9223372036854775808`）や `i64u` 最大値（`18446744073709551615`）も正確に処理します。
- `ByteWriter.f64`: `str` と完全に同一の最短往復表現（`nan`・`inf`・`-inf`・`-0` を含む）を直接書き出します。
- `ByteWriter.f64_fixed precision value output`: 小数点以下 `precision` 桁（`0..=4096`）の固定小数点表記を書き出します。標準 [`Format`](../text/format.md) の `$"{value:.Nf}"` と同一の単一最近接偶数丸めおよび特殊値表現（`nan`・`inf`・`-inf`・`-0`）に従い、`precision` が `0` 未満または `4096` 超の場合はトラップします。

```tsuzuri run=-9223372036854775808|18446744073709551615|deadbeef|DEADBEEF|3.14|-0.00|inf|aé😀
let mut out: Vec<ubyte> = Vec.with_cap 128
let sep = 124ubyte
let u16_text = "aé😀"
ByteWriter.i64 (-9223372036854775808) (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.u64 18446744073709551615i64u (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.hex 3735928559i64u (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.hex_up 3735928559i64u (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.f64 3.14 (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.f64_fixed 2 (-0.0) (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.f64 (1.0 / 0.0) (ref mut out)
ByteWriter.u8 sep (ref mut out)
ByteWriter.str (ref u16_text) (ref mut out)
Maybe.get (Utf8String.from_bytes (Vec.to_array out))
```

## SIMD 128 ビット高速エスケープと URL 変換

エスケープ・エンコード・デコードの各関数は、入力バイト列を 16 バイトの [`Simd`](../numeric/simd.md) ベクトル（`i8ux16`）で走査して特殊文字を含まない区間を一括通過し、無害な連続スパンを 1 回の `Vec.extend_slice`（`SliceWriter` では `Array.blit`）でコピーします。16 バイトに満たない末尾はスカラー処理で判定するため、エスケープ対象文字の配置オフセットやターゲット環境（5 ネイティブホスト・WebAssembly、`-O0`・`-O3`）によらず出力は完全に一致します。

### HTML5 / OWASP エスケープ

`html_esc`・`html_esc_utf8`・`html_esc_str`（および `buf_html_esc`）は、次の 5 文字をエスケープします。

| 入力文字 | エスケープ後 |
| --- | --- |
| `&` | `&amp;` |
| `<` | `&lt;` |
| `>` | `&gt;` |
| `"` | `&quot;` |
| `'` | `&#39;` |

`html_esc_str` は UTF-16 `string` を直接 UTF-8 へ変換しながらエスケープし、サロゲートペアは 4 バイト UTF-8、孤立サロゲートは U+FFFD として出力します。

### JSON 文字列内容エスケープ（RFC 8259）

`json_esc`・`json_esc_utf8`・`json_esc_str`（および `buf_json_esc`）は、**外側の引用符 `"` を付けずに** JSON 文字列の中身だけをエスケープして書き出します。

- `"` → `\"`、`\` → `\\`
- 制御文字 `0x00..=0x1F`: `0x08` → `\b`、`0x0C` → `\f`、`0x0A` → `\n`、`0x0D` → `\r`、`0x09` → `\t`、その他の制御文字は小文字 4 桁の `\u00xx`
- `json_esc_str` は妥当なサロゲートペアを 4 バイト UTF-8 として出力し、孤立サロゲートは [`Json`](./json.md) と一致する小文字の `\uXXXX`（例: `\ud800`）へ変換します。

### URL パーセント符号化・復号（RFC 3986）

- `url_enc`（および `buf_url_enc`）: RFC 3986 の非予約文字（`A`–`Z`・`a`–`z`・`0`–`9`・`-`・`.`・`_`・`~`）を 16 バイト SIMD レンジ判定でそのまま通過させ、それ以外の全バイトを大文字の `%XX` に符号化します。
- `url_dec_into plus_as_space bytes output`: パーセント符号化列を `output` へ直接復号します。`plus_as_space` が `true` のとき（クエリ文字列の form 符号化）は `+` を ASCII 空白（`0x20`）へ復号し、`false` のときは `+` をそのまま保持します。入力全体を事前に検証するため、末尾の欠けた `%` や 16 進数字以外を含む不正な `%` 列を検出した場合は **`output` を 1 バイトも変更せずに** `Result.Error ByteWriter.InvalidPercentEscape` を返します。

```tsuzuri run=html%3D%26lt%3Bb%26gt%3BA%26amp%3B%26%2339%3BB%26%2339%3B%26lt%3B%2Fb%26gt%3B%20json%3Dx%5C%22y%5Cn%5Cu0001%20url%3Da%2520b%252Fc~1%20dec%3Da%20b%2Bc%20err%3Dtrue%20untouched%3Dtrue
let mut html_out: Vec<ubyte> = Vec.with_cap 64
let raw_html = u8"<b>A&'B'</b>"
ByteWriter.html_esc_utf8 (ref raw_html) (ref mut html_out)

let mut json_out: Vec<ubyte> = Vec.with_cap 64
let raw_json: [ubyte] = [120ubyte, 34ubyte, 121ubyte, 10ubyte, 1ubyte]
ByteWriter.json_esc (ref raw_json) (ref mut json_out)

let mut url_out: Vec<ubyte> = Vec.with_cap 64
let raw_url = u8"a b/c~1"
ByteWriter.url_enc (Utf8String.as_bytes (ref raw_url)) (ref mut url_out)

let mut dec_out: Vec<ubyte> = Vec.with_cap 64
let enc_q = u8"a+b%2Bc"
let _ = ByteWriter.url_dec_into true (Utf8String.as_bytes (ref enc_q)) (ref mut dec_out)
let len_before = Vec.len (ref dec_out)
let bad_q = u8"ok%2Gbad"
let err_res = ByteWriter.url_dec_into false (Utf8String.as_bytes (ref bad_q)) (ref mut dec_out)
let is_err = err_res == Result.Error ByteWriter.InvalidPercentEscape
let untouched = Vec.len (ref dec_out) == len_before

let h = Maybe.get (Utf8String.from_bytes (Vec.to_array html_out))
let j = Maybe.get (Utf8String.from_bytes (Vec.to_array json_out))
let u = Maybe.get (Utf8String.from_bytes (Vec.to_array url_out))
let d = Maybe.get (Utf8String.from_bytes (Vec.to_array dec_out))
$"html={h} json={j} url={u} dec={d} err={is_err} untouched={untouched}"
```

## `SliceWriter { r }` モード（固定容量・ゼロ確保カーソル）

ヒープ確保を完全に禁止したい経路や、呼び出し元が用意した固定長バッファ（スタック配列・リングバッファ・再利用送信バッファ等）へ直接書式出力する場合は、`ByteWriter.SliceWriter { r }` を使用します。

```text
record SliceWriter { r } { buf: ref mut { r } [ubyte..], pos: i64 }
```

- `ByteWriter.buf (ref mut buf)` で先頭オフセット `0` のカーソルを作成します。
- `ByteWriter.buf_len` で書き込み済みバイト数、`ByteWriter.buf_rem` で残り空きバイト数を取得でき、`ByteWriter.buf_bytes` で書き込み済み区間 `buf[0 ..< pos]` をコピーなしの共有スライス `ref { r } [ubyte]` として借用できます。
- `SliceWriter` 向けの書き込み 13 関数（`buf_u8`・`buf_put`・`buf_utf8`・`buf_str`・`buf_i64`・`buf_u64`・`buf_hex`・`buf_hex_up`・`buf_f64`・`buf_f64_fixed`・`buf_html_esc`・`buf_json_esc`・`buf_url_enc`）はすべて `Result<unit, ByteWriter.Error>` を返します。残容量が不足した場合はトラップせず `Result.Error ByteWriter.BufferFull` を返し、`writer.pos` を呼び出し前の位置へ復元します（`buf_len` および `buf_bytes` の内容は変わりません）。

```tsuzuri run=text%3Did%3A-42%3Aff%3A1.50%20written%3D14%20rem%3D2%20overflow%3Dtrue%20kept%3D14
let mut backing = new [ubyte](16, \_ -> 0ubyte)
let mut w = ByteWriter.buf (ref mut backing)
let prefix = u8"id:"
let _ = ByteWriter.buf_utf8 (ref prefix) (ref mut w)
let _ = ByteWriter.buf_i64 (-42) (ref mut w)
let _ = ByteWriter.buf_u8 58ubyte (ref mut w)
let _ = ByteWriter.buf_hex 255i64u (ref mut w)
let _ = ByteWriter.buf_u8 58ubyte (ref mut w)
let _ = ByteWriter.buf_f64_fixed 2 1.5 (ref mut w)
let written = ByteWriter.buf_len (ref w)
let rem = ByteWriter.buf_rem (ref w)

// 残り 2 バイトに対して収まらない書出しは BufferFull となり pos を復元する
let long_text = u8"overflow"
let overflow = ByteWriter.buf_utf8 (ref long_text) (ref mut w) == Result.Error ByteWriter.BufferFull
let kept = ByteWriter.buf_len (ref w)
let text = Maybe.get (Utf8String.from_slice (ByteWriter.buf_bytes (ref w)))
$"text={text} written={written} rem={rem} overflow={overflow} kept={kept}"
```

### ゼロ確保の検証（`Alloc` テスト）

事前確保した `Vec<ubyte>` と `SliceWriter` のどちらも、書出し処理中にヒープ確保を 1 回も発生させないことを [`Alloc`](../testing/alloc.md) で決定論的に検証できます。

```tsuzuri project=byte_writer_zero_alloc file=ZeroAllocTest.tz
test "事前確保 Vec と SliceWriter はヒープ確保 0 回で書き出せる" =
    let mut out: Vec<ubyte> = Vec.with_cap 256
    let mut fixed = new [ubyte](128, \_ -> 0ubyte)
    let html = u8"<div class=\"item\">A & 'B'</div>"
    let json = u8"line1\n\"ok\""
    let u16 = "UTF-16 日本語 😀"
    let start = Alloc.snapshot ()

    ByteWriter.html_esc_utf8 (ref html) (ref mut out)
    ByteWriter.json_esc_utf8 (ref json) (ref mut out)
    ByteWriter.str (ref u16) (ref mut out)
    ByteWriter.i64 (-9223372036854775808) (ref mut out)
    ByteWriter.f64_fixed 2 123.45 (ref mut out)

    let mut w = ByteWriter.buf (ref mut fixed)
    let r1 = ByteWriter.buf_html_esc (Utf8String.as_bytes (ref html)) (ref mut w)
    let r2 = ByteWriter.buf_f64 2.5 (ref mut w)
    let used = Alloc.since start

    Test.is_true (
        used.allocs == 0 && used.reallocs == 0 && used.frees == 0 && used.bytes == 0
        && Vec.len (ref out) > 0
        && r1 == Result.Ok ()
        && r2 == Result.Ok ()
    )
```

## API リファレンス（全 38 関数・型）

### 型

| 型 | 定義 | 説明 |
| --- | --- | --- |
| `ByteWriter.Error` | `union Error = BufferFull \| InvalidPercentEscape deriving (Eq)` | `BufferFull`: `SliceWriter` の残容量不足、`InvalidPercentEscape`: `url_dec_into` の不正な `%` 列 |
| `ByteWriter.SliceWriter { r }` | `record SliceWriter { r } { buf: ref mut { r } [ubyte..], pos: i64 }` | 借用した排他バイトスライス上の固定容量カーソル |

### `Vec<ubyte>` モード（21 関数）

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `ByteWriter.u8` | `own ubyte -> ref mut Vec<ubyte> -> unit` | 1 バイトを末尾へ追記する |
| `ByteWriter.u16_le` | `own i16u -> ref mut Vec<ubyte> -> unit` | 2 バイトをリトルエンディアンで末尾へ追記する（`Bytes.push_u16_le` 経由） |
| `ByteWriter.u32_le` | `own i32u -> ref mut Vec<ubyte> -> unit` | 4 バイトをリトルエンディアンで末尾へ追記する（`Bytes.push_u32_le` 経由） |
| `ByteWriter.u64_le` | `own i64u -> ref mut Vec<ubyte> -> unit` | 8 バイトをリトルエンディアンで末尾へ追記する（`Bytes.push_u64_le` 経由） |
| `ByteWriter.put` | `ref [ubyte] -> ref mut Vec<ubyte> -> unit` | バイトスライスを単一の一括コピーで末尾へ追記する |
| `ByteWriter.utf8` | `ref utf8string -> ref mut Vec<ubyte> -> unit` | `utf8string` の UTF-8 バイト列を再検証・複製なしで追記する |
| `ByteWriter.str` | `ref string -> ref mut Vec<ubyte> -> unit` | UTF-16 `string` を一時確保なしで直接 UTF-8 変換して追記する（孤立サロゲートは U+FFFD） |
| `ByteWriter.i64` | `own i64 -> ref mut Vec<ubyte> -> unit` | 符号付き 10 進 ASCII 整数を直接追記する |
| `ByteWriter.u64` | `own i64u -> ref mut Vec<ubyte> -> unit` | 符号なし 10 進 ASCII 整数を直接追記する |
| `ByteWriter.hex` | `own i64u -> ref mut Vec<ubyte> -> unit` | 小文字 16 進 ASCII 整数（`0x` なし）を直接追記する |
| `ByteWriter.hex_up` | `own i64u -> ref mut Vec<ubyte> -> unit` | 大文字 16 進 ASCII 整数（`0x` なし）を直接追記する |
| `ByteWriter.f64` | `own f64 -> ref mut Vec<ubyte> -> unit` | `str` 互換の最短往復 ASCII 浮動小数点数を直接追記する |
| `ByteWriter.f64_fixed` | `own i64 -> own f64 -> ref mut Vec<ubyte> -> unit` | 小数点以下 `precision` 桁（`0..=4096`）の固定小数点 ASCII を直接追記する（範囲外精度はトラップ） |
| `ByteWriter.html_esc` | `ref [ubyte] -> ref mut Vec<ubyte> -> unit` | バイト列を 16B SIMD スキャンで HTML5/OWASP エスケープして追記する |
| `ByteWriter.html_esc_utf8` | `ref utf8string -> ref mut Vec<ubyte> -> unit` | `utf8string` を 16B SIMD スキャンで HTML5/OWASP エスケープして追記する |
| `ByteWriter.html_esc_str` | `ref string -> ref mut Vec<ubyte> -> unit` | UTF-16 `string` を直接 UTF-8 変換しつつ HTML5/OWASP エスケープして追記する |
| `ByteWriter.json_esc` | `ref [ubyte] -> ref mut Vec<ubyte> -> unit` | バイト列を 16B SIMD スキャンで JSON 文字列内容（引用符なし）へエスケープして追記する |
| `ByteWriter.json_esc_utf8` | `ref utf8string -> ref mut Vec<ubyte> -> unit` | `utf8string` を 16B SIMD スキャンで JSON 文字列内容（引用符なし）へエスケープして追記する |
| `ByteWriter.json_esc_str` | `ref string -> ref mut Vec<ubyte> -> unit` | UTF-16 `string` を直接 UTF-8 変換しつつ JSON 文字列内容へエスケープする（孤立サロゲートは `\uXXXX`） |
| `ByteWriter.url_enc` | `ref [ubyte] -> ref mut Vec<ubyte> -> unit` | RFC 3986 パーセント符号化（非予約文字は 16B SIMD 通過、その他は大文字 `%XX`）して追記する |
| `ByteWriter.url_dec_into` | `own bool -> ref [ubyte] -> ref mut Vec<ubyte> -> Result<unit, ByteWriter.Error>` | パーセント符号化列を復号して追記する（`plus_as_space` 指定可、不正時は無変更で `InvalidPercentEscape`） |

### `SliceWriter { r }` モード（17 関数）

| 関数 | 型シグネチャ | 説明 |
| --- | --- | --- |
| `ByteWriter.buf` | `{ r } :: ref mut { r } [ubyte..] -> ByteWriter.SliceWriter { r }` | 排他バイトスライスの先頭 `0` を指す `SliceWriter` を作成する |
| `ByteWriter.buf_len` | `{ r } :: ref ByteWriter.SliceWriter { r } -> i64` | 現在までに書き込んだバイト数を返す |
| `ByteWriter.buf_rem` | `{ r } :: ref ByteWriter.SliceWriter { r } -> i64` | 残りの空きバイト数を返す |
| `ByteWriter.buf_bytes` | `{ r } :: ref { r } ByteWriter.SliceWriter { r } -> ref { r } [ubyte]` | 書き込み済み区間 `buf[0 ..< pos]` をコピーなしで共有借用する |
| `ByteWriter.buf_u8` | `{ r } :: own ubyte -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 1 バイトを書き込む（残容量不足時は無変更で `BufferFull`） |
| `ByteWriter.buf_put` | `{ r } :: ref [ubyte] -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | バイトスライスを一括コピーで書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_utf8` | `{ r } :: ref utf8string -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | `utf8string` を一括コピーで書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_str` | `{ r } :: ref string -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | UTF-16 `string` を直接 UTF-8 変換して書き込む（`BufferFull` 時は `pos` を復元） |
| `ByteWriter.buf_i64` | `{ r } :: own i64 -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 符号付き 10 進 ASCII 整数を書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_u64` | `{ r } :: own i64u -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 符号なし 10 進 ASCII 整数を書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_hex` | `{ r } :: own i64u -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 小文字 16 進 ASCII 整数（`0x` なし）を書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_hex_up` | `{ r } :: own i64u -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 大文字 16 進 ASCII 整数（`0x` なし）を書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_f64` | `{ r } :: own f64 -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 最短往復 ASCII 浮動小数点数を書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_f64_fixed` | `{ r } :: own i64 -> own f64 -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 固定小数点 ASCII（`precision: 0..=4096`、範囲外はトラップ）を書き込む（残容量不足時は `BufferFull`） |
| `ByteWriter.buf_html_esc` | `{ r } :: ref [ubyte] -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 16B SIMD スキャンで HTML5/OWASP エスケープして書き込む（`BufferFull` 時は `pos` を復元） |
| `ByteWriter.buf_json_esc` | `{ r } :: ref [ubyte] -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 16B SIMD スキャンで JSON 文字列内容へエスケープして書き込む（`BufferFull` 時は `pos` を復元） |
| `ByteWriter.buf_url_enc` | `{ r } :: ref [ubyte] -> ref mut ByteWriter.SliceWriter { r } -> Result<unit, ByteWriter.Error>` | 16B SIMD スキャンで RFC 3986 パーセント符号化して書き込む（`BufferFull` 時は `pos` を復元） |

## 効果・属性・制約

- **静的効果と属性**: `SliceWriter` 向けの全 17 関数は静的に `@no_alloc`・`@no_copy` を満たします（`while` ループを含むため `@terminates` の対象外であり、`buf_f64_fixed` や整数書出し関数は内部で範囲検査を含むため `@no_trap` は満たしません）。`Vec<ubyte>` 向けの 21 関数は容量不足時に再確保し得るため静的な `@no_alloc` は満たしませんが、`Vec.with_cap` で十分量を確保していれば実行時のヒープ確保は 0 回です。また、いずれの関数も純粋性禁止効果（I/O・共有セル等）を持たないため、`pure def` 内のローカル `let mut` バッファに対して呼び出せます。
- **非公開プリミティブ（`E1022`）**: 内部の数値書出しプリミティブ `ByteWriter.__format_f64`・`ByteWriter.__format_f64_fixed`・`ByteWriter.__write_vec_*` は `std/ByteWriter.tz` 専用であり、ユーザーコードからの直接呼び出しは `E1022` となります。
- **移植性と権限**: 外部権限（capabilities）は不要で、全 5 ネイティブホストおよび WebAssembly（`-O0`・`-O3`）で決定論的に同一の出力を生成します。

```tsuzuri run=count%3D11%20text%3Dval%3D42%26lt%3B%21
@no_alloc @no_copy
def format_into :: own i64 -> ref [ubyte] -> ref mut [ubyte..] -> i64
fn format_into n suffix buf =
    let mut w = ByteWriter.buf buf
    let label = u8"val="
    let _ = ByteWriter.buf_utf8 (ref label) (ref mut w)
    let _ = ByteWriter.buf_i64 n (ref mut w)
    let _ = ByteWriter.buf_html_esc suffix (ref mut w)
    ByteWriter.buf_len (ref w)

let mut buf = new [ubyte](32, \_ -> 0ubyte)
let raw = u8"<!"
let count = format_into 42 (Utf8String.as_bytes (ref raw)) (ref mut buf)
let text = Maybe.get (Utf8String.from_slice (ref buf[0 ..< count]))
$"count={count} text={text}"
```

## 関連項目

- [Bytes](./bytes.md)
- [Json](./json.md)
- [Vec](../collections/vec.md)
- [Utf8String](../text/utf8string.md)
- [Format](../text/format.md)
- [Simd](../numeric/simd.md)
- [Alloc](../testing/alloc.md)
- [引数の順序](../conventions.md)

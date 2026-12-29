# Bytes

`Bytes` は、バイト列 `[ubyte]` の任意の位置にある 2・4・8 バイトの符号なし整数をリトルエンディアン（`_le`）またはビッグエンディアン（`_be`）のバイト順で読み書きし、同じ整数を `Vec<ubyte>` の末尾へ追記し、LZ77 伸長向けの短距離周期重複コピーを行い、バイト列から 1〜3 種類のバイトや部分列を検索し、さらにバイトスライス上でヒープ確保なしに ASCII 10 進・16 進整数のパース・桁数取得・直接書出しやゼロコピーの分割・プレフィックス／サフィックス判定と除去・ASCII 空白トリム・SIMD 大文字小文字非依存 ASCII 比較する予約モジュールです。ワード読み書き（D18）・追記（C16）・周期重複コピー（D24）・検索（D25）はコンパイラ組み込みとして、ASCII 整数パース・フォーマット（D20）およびゼロコピー部分スライス操作・ASCII 比較（D30）はオプトイン標準モジュール `std/Bytes.tz` として提供されます。

圧縮・暗号・ハッシュ・バイナリ形式・RESP・HTTP・JSON・CSV などのワイヤプロトコル処理では、バイト列と整数の相互変換、LZ77 履歴の周期反復展開、区切りや行末（`\r\n`）の探索、ヘッダ名の大文字小文字非依存比較、空白トリム、ASCII 数値ヘッダの解析・書出しが頻繁に現れます。`Bytes` の関数は、UTF-16 `string` 経由のヒープ確保や、バイトごとのシフトと論理和・ベクトル走査・オーバーフロー安全な桁処理を手で書く代わりに、1 回の呼び出しで高速かつ安全に処理します（検索は C の `memchr`・`memrchr`・`memmem` に相当します）。

## 要点

- 読み取り 6 関数（`load_u16_le` 〜 `load_u64_be`）、書き込み 6 関数（`store_u16_le` 〜 `store_u64_be`）、`Vec<ubyte>` の末尾への追記 6 関数（`push_u16_le` 〜 `push_u64_be`）、LZ77 周期重複コピー 2 関数（`copy_within_repeat`・`extend_repeat_within`）、検索 7 関数（`find`・`find_from`・`find_byte2`・`find_byte3`・`rfind`・`find_sub`・`rfind_sub`）、ゼロ確保 ASCII 整数変換 13 関数（`parse_*` 3 関数・`read_*` 3 関数・`digits_i64`・`digits_u64`・`hex_digits` 3 関数・`put_*` 4 関数）、およびゼロコピー部分スライス操作・SIMD ASCII 比較 12 関数（`split_byte`・`rsplit_byte`・`split_once`・`has_pfx`・`has_sfx`・`strip_prefix`・`strip_suffix`・`trim_start`・`trim_end`・`trim`・`eq_fold`・`has_pfx_fold`）の**計 52 関数**です。ワード読み書きと追記の値は同じ幅の符号なし整数（`i16u`・`i32u`・`i64u`）です。
- ワード位置に整列の要求はなく、奇数の位置も読み書きできます。
- ワード読み書きは、すべての引数を評価した後にワード全体が範囲内か（幅を `W` として `W <= length` かつ `0 <= position <= length - W`）を 1 回だけ検査し、範囲外ならトラップします（`index out of bounds`）。負の位置や `i64` の最大値付近の位置が、加算の折り返しで範囲内に見えることはありません。
- 書き込み（`store_*`・`copy_within_repeat`・`put_*`）は検査の後に行うので、範囲外の書き込みは 1 バイトも書き換えません。
- 読み書きは確保も複製もせず、効果は `trap` だけです。追記（`push_*`）は容量が不足すれば `Vec` を拡張するので効果は `alloc` だけで、トラップする検査を持ちません。
- 周期重複コピー（`copy_within_repeat`・`extend_repeat_within`）は、`Array.copy_within` のスナップショット `memmove` とは異なり、書き込んだ出力自身を後続バイトが参照する前方 LZ77 反復コピーを単一境界検査と 16 バイト SIMD シャッフル倍増展開（境界外の野生読み書きゼロ）で実行します。
- 位置と幅が範囲内とコンパイラが証明できるワード読み書きの呼び出しでは、検査を生成しません（[境界検査の除去](#境界検査の除去)）。
- 生成コードは 1 回の非整列のロード・ストアで、`_be` だけがバイト順の入れ替え（`@llvm.bswap`）を 1 回加えます。追記は、容量が十分なら容量との比較 1 回・非整列のストア 1 回・長さのストア 1 回です。
- 検索は最初（`rfind`・`rfind_sub` は最後）に一致した位置を `Maybe<i64>` で返し、一致がなければ `None` です。16 バイトのベクトル（simd128 のない WebAssembly では 8 バイトのワード）でバイト列を走査し、境界の検査もトラップも確保もしません。`find_sub`・`rfind_sub` は最悪でも線形時間です（Two-Way 法）。
- ASCII 整数パース（`parse_*`・`read_*`）と桁数取得（`digits_i64`・`digits_u64`・`hex_digits`）は確保・複製・トラップを一切行わない `pure def` であり、前後空白・`_`・`0x`/`0b` 接頭辞を拒否しつつ `i64` 最小値（`-9223372036854775808`）やオーバーフロー境界を正確に処理します。ASCII 整数書出し（`put_*`）は必要バイト数を先に算出して 1 回だけ範囲検査し、2 桁ルックアップテーブルで高速に書き出します。
- 分割・プレフィックス／サフィックス・ASCII 空白トリム・大文字小文字非依存 ASCII 比較の 12 関数もすべて確保・複製・トラップを行わない `pure def`（`@no_alloc`・`@no_copy`・`@no_trap`・`@terminates`）であり、部分スライスをゼロコピーで返します。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、バイト列が最後の引数です。位置（`i64`）が先頭で、書き込みでは値が続きます（`Bytes.load_u32_le position bytes`、`Bytes.store_u32_le position value bytes`、`Bytes.put_i64 position value bytes`）。追記は値が先頭で、追記先の `ref mut Vec<ubyte>` が最後です（`Bytes.push_u32_le value out`）。周期重複コピーは `Bytes.copy_within_repeat target_index distance count bytes` および `Bytes.extend_repeat_within distance count out` の順で、書き込み対象のスライスまたは `ref mut Vec<ubyte>` が最後です。検索・分割・プレフィックス／サフィックス・ASCII 比較でも、探すバイト・区切り・プレフィックス／サフィックス・比較相手が先で、対象となるバイトスライス `bytes` が最後です（`Bytes.find value bytes`、`Bytes.find_sub needle bytes`、`Bytes.split_once delimiter bytes`、`Bytes.strip_prefix prefix bytes`、`Bytes.eq_fold other bytes`）。双方が同じ型 `ref [ubyte]` を取る関数ではこの順序で役割を区別します（`String.find needle text` と同じ順です）。`split_once`・`strip_prefix`・`strip_suffix` は名前付き領域 `{ r }` によって返却スライスが最終引数 `bytes` のみから借用することを保証するため、第 1 引数に `": "B` や `"GET "B` のような一時リテラルを渡しても `E1013` になりません。ASCII 整数パースは `Bytes.parse_i64 bytes` が対象バイト列の 1 引数、`Bytes.read_i64 start bytes` が開始位置 `start`・対象バイト列の順、空白トリム（`trim`・`trim_start`・`trim_end`）は対象バイト列の 1 引数です。桁数取得（`digits_i64`・`digits_u64`・`hex_digits`）は整数値のみを取る 1 引数関数です。

バイト列は最後に借用されるので、その前の引数は同じバイト列を読めます（`Bytes.store_u32_le 0 (Bytes.load_u32_be 4 (ref bytes)) (ref mut bytes)`、`Bytes.put_i64 0 (bytes[0] as i64) (ref mut bytes)`、`Bytes.push_u16_le (Vec.len (ref out) as i16u) (ref mut out)`）。パイプライン `ref mut bytes |> Bytes.store_u16_le 0 value` や `ref mut bytes |> Bytes.put_i64 0 value` はバイト列を先に借りるので、後ろの引数で同じバイト列を読むと `E1014` です。検索やパースはバイト列を共有で借用するだけなので、前の引数で同じバイト列を読めます（`Bytes.rfind line[0] (ref line[1..])`）。パイプライン（`ref line |> Bytes.find line[0]`、`ref line |> Bytes.parse_i64`）でも `E1014` になりません。

## 基本例

```tsuzuri run=magic%3D2303741511%20width%3D513%20first%3D137%20fifth%3D1
let mut header = new [ubyte](8, \_ -> 0)
Bytes.store_u32_be 0 0x89504E47i32u (ref mut header)
Bytes.store_u16_le 4 513i16u (ref mut header)
let magic = Bytes.load_u32_be 0 (ref header)
let width = Bytes.load_u16_le 4 header
$"magic={magic} width={width} first={header[0]} fifth={header[4]}"
```

`store_u32_be` は `0x89504E47` を上位バイトから `89 50 4E 47` の順に、`store_u16_le` は `513`（`0x0201`）を下位バイトから `01 02` の順に書きます。読み取りは、同じバイト順で書いた値をそのまま返します。

## バイト順と符号付きの値

同じバイト列でも、バイト順によって値が変わります。値は常に符号なしで、符号付きの値が要るときは同じ幅の型へ `as` で変換します（ビットをそのまま読みます）。

```tsuzuri run=le%3D2591577652%20be%3D878082202%20signed%3D-3874
let bytes: [ubyte] = [0x12, 0x34, 0x56, 0x78, 0x9A, 0xBC, 0xDE, 0xF0]
let le = Bytes.load_u32_le 1 (ref bytes)
let be = Bytes.load_u32_be 1 (ref bytes)
let signed = (Bytes.load_u16_le 6 bytes) as i16
$"le={le} be={be} signed={signed}"
```

位置 1 からの 4 バイト `34 56 78 9A` は、リトルエンディアンでは `0x9A785634`、ビッグエンディアンでは `0x3456789A` です。位置 6 からの `DE F0` はリトルエンディアンの `0xF0DE` で、`i16` として読むと `-3874` です。

## `Vec<ubyte>` への追記

`push_*` は、値の `W` バイトをそのバイト順で `Vec<ubyte>` の末尾へ追加し、長さを `W` だけ増加させます。出力の大きさが分からないシリアライザやコンプレッサは、事前にゼロ埋めした配列を用意せずに、`Vec<ubyte>` の未初期化の余剰容量へ直接書けます。書いたバイトは [Vec](../collections/vec.md) の `Vec.as_slice` で `load_*` に渡して読み戻せます。

```tsuzuri run=length%3D14%20capacity%3D14%20tag%3D1229472850%20size%3D13%20tail%3D11
let mut out: Vec<ubyte> = Vec.with_cap 14
Bytes.push_u32_be 13i32u (ref mut out)
Bytes.push_u32_be 0x49484452i32u (ref mut out)
Bytes.push_u16_le 0x0102i16u (ref mut out)
Bytes.push_u32_le 11i32u (ref mut out)
let bytes = Vec.as_slice (ref out)
let tag = Bytes.load_u32_be 4 bytes
let size = Bytes.load_u32_be 0 bytes
let tail = Bytes.load_u32_le 10 bytes
$"length={Vec.len (ref out)} capacity={Vec.cap (ref out)} tag={tag} size={size} tail={tail}"
```

- 容量が十分な（`length + W <= capacity`）ときは、容量との比較 1 回・非整列のストア 1 回・長さのストア 1 回だけです。`Vec.with_cap` で最終の大きさを確保しておけば、確保は 0 回です。
- 容量が不足するときだけ、`Vec.extend_slice` と同じ規則（現在の容量の 2 倍、空なら 4、それでも不足なら必要な長さ）で容量を拡張してから書きます。長さの合計が `i64` を超えるときはどの容量にも収まらず、確保の大きさの検査でトラップします。
- 長さに整列の要求はなく、奇数の長さからも追記できます。追記の後の長さは、ちょうど `W` だけ増加します。
- 追記先は `ref mut Vec<ubyte>` です。`let mut` の `Vec` はそのまま渡しても排他借用になります。`Vec.as_slice` などのスライスが生きている間の追記は、`Vec` を拡張しうるので `E1014` です。

## LZ77 周期重複コピー（`copy_within_repeat`・`extend_repeat_within`・`repeat_within`）

DEFLATE・LZ4・Zstd・Brotli などの LZ77 系伸長では、「直前 `distance` バイト前の履歴を `count` バイト分、書き込んだ出力自身を後続バイトが参照しながら周期的に繰り返して複写する」操作が頻出します。[`Array.copy_within`](../collections/array.md) はコピー元全体を先に読んだスナップショット（`memmove`）を書き込むため重複時の意味が異なりますが、`Bytes.copy_within_repeat`・`Bytes.extend_repeat_within`・所有渡し版の `Bytes.repeat_within` は前方逐次コピー（`for i in 0 ..< count do dst[target + i] = dst[target - distance + i]`）と完全に同一の結果を一括生成します。

- **`Bytes.copy_within_repeat target_index distance count bytes`**（`i64 -> i64 -> i64 -> ref mut [ubyte..] -> unit`）:
  - 排他スライス `bytes` に対し、`distance >= 1 && count >= 0 && target_index >= distance && target_index + count <= bytes.length` を単一の符号なし境界比較で検査します。違反時は **1 バイトも書き換えずに** `BoundsCheck`（`index out of bounds`）でトラップします。
  - `count == 0` は上記の境界検査を通過した後に無操作（no-op）となります。アロケーションもコピーも発生せず、`@no_alloc`・`@no_copy`・`@terminates` の関数から呼び出せます。
- **`Bytes.extend_repeat_within distance count bytes`**（`i64 -> i64 -> ref mut Vec<ubyte> -> unit`）:
  - `Vec<ubyte>` の現在長を `len` として `distance >= 1 && count >= 0 && distance <= len` を事前検査し、違反時は再確保も書き込みも一切行わずに `BoundsCheck` でトラップします。
  - 容量が不足する場合のみ `Vec.extend_slice` と同一規則で拡張し、未初期化の余剰容量 `[len ..< len + count]` へ直前 `distance` バイトの周期反復列を直接書き込んで長さを更新します（`count == 0` は容量不変の無操作、`@no_copy`・`@terminates` 適合）。
- **16 バイト SIMD シャッフル倍増展開と厳格な境界遵守**: `distance >= count` では `@llvm.memcpy`、`distance == 1`（RLE）では `@llvm.memset`、`distance >= 16` では 16 バイト非整列チャンク複写、`2 <= distance < 16` では初期 `distance` バイトのみから構築した 16 バイト周期シャッフル表（AArch64 NEON `tbl.16b`、x86-64 SSSE3/AVX2 `pshufb`、WebAssembly `simd128` `i8x16.swizzle`、および汎用ターゲットでの倍増展開）へローワリングされます。いずれの経路も `[target_index - distance ..< target_index + count]` の外を 1 バイトたりとも読み書きしません（範囲超過の wild copy なし）。

```tsuzuri run=slice%3Dabcabcab%20vec%3Dxyzxyzxyzx%20owned%3Dxyzxyzxyzx%20le%3D%5B2%2C%201%2C%206%2C%205%2C%204%2C%203%5D
let mut buf: [ubyte] = "abc_____"B
Bytes.copy_within_repeat 3 3 5 (ref mut buf)
Bytes.copy_within_repeat 8 1 0 (ref mut buf)

let mut stream: Vec<ubyte> = Vec.of_array "xyz"B
Bytes.extend_repeat_within 3 7 (ref mut stream)

let owned = Vec.of_array "xyz"B |> Bytes.repeat_within 3 7
let le = Vec.with_cap 6 |> Bytes.append_u16_le 0x0102i16u |> Bytes.append_u32_le 0x03040506i32u

let s1 = Maybe.get (Utf8String.from_slice (ref buf))
let s2 = Maybe.get (Utf8String.from_slice (Vec.as_slice (ref stream)))
let s3 = Maybe.get (Utf8String.from_slice (Vec.as_slice (ref owned)))
$"slice={s1} vec={s2} owned={s3} le={Vec.to_array le}"
```

## 検索

`find` は 1 つのバイトが最初に現れる位置、`find_byte2`・`find_byte3` は 2・3 種類のバイトのどれかが最初に現れる位置、`rfind` は最後に現れる位置を返します。`find_sub` は部分列 `needle` が最初に現れる位置、`rfind_sub` は最後に現れる位置です。位置はバイト列の先頭からのバイト数で、結果は `Maybe<i64>`（一致がなければ `None`）です。`Array.index_of` や [Utf8String](../text/utf8string.md) の `Utf8String.find` と同じ形です。

```tsuzuri run=space%3D3%20ending%3D5%20next%3D11%20last%3D12%20crlf%3D5%20tail%3D11%20none%3D-1
let line: [ubyte] = [71, 69, 84, 32, 47, 13, 10, 72, 111, 115, 116, 13, 10]
let crlf: [ubyte] = [13, 10]
let at = \result -> Maybe.or (-1) result
let space = at (Bytes.find 32 (ref line))
let ending = at (Bytes.find_byte2 13 10 line)
let next = at (Bytes.find_from 6 13 line)
let last = at (Bytes.rfind 10 line)
let first = at (Bytes.find_sub (ref crlf) (ref line))
let tail = at (Bytes.rfind_sub (ref crlf) (ref line))
let none = at (Bytes.find_byte3 0 1 2 line)
$"space={space} ending={ending} next={next} last={last} crlf={first} tail={tail} none={none}"
```

バイト列は `"GET /\r\nHost\r\n"` です。`find_byte2 13 10` は `\r` と `\n` の早い方（位置 5 の `\r`）、`find_from 6 13` は位置 6 以降の最初の `\r` を返します。

- 空の `needle` は、`find_sub` では `Some 0`、`rfind_sub` では `Some length` です。バイト列より長い `needle` は `None` です。
- `find_from start` は位置 `start` 以降だけを検索します。負の `start` は 0 と同じで、`start` が長さ以上なら `None` です（Java の `indexOf(ch, fromIndex)` と同じ規則で、トラップしません）。
- `find_sub`・`rfind_sub` は Two-Way 法（glibc の `memmem` と同じ）で、`needle` の長さを `m`、バイト列の長さを `n` として最悪でも $O(n + m)$ 時間です。`"aaaa…ab"` のような周期的な入力でも二次時間になりません。
- `Vec<ubyte>` は [Vec](../collections/vec.md) の `Vec.as_slice` で、`utf8string` は [Utf8String](../text/utf8string.md) の `Utf8String.as_bytes` で、複製せずに渡せます。

区切りで分けるときは、`find_from` に前の区切りの次の位置を渡します。

```tsuzuri run=lines%3D3%20longest%3D7
let packet: [ubyte] = [71, 69, 84, 10, 72, 111, 115, 116, 58, 32, 97, 10, 111, 107]
let mut start = 0
let mut lines = 0
let mut longest = 0
while start <= packet.length do
    let stop = Bytes.find_from start 10 (ref packet) |> Maybe.or packet.length
    lines = lines + 1
    if stop - start > longest then longest = stop - start
    start = stop + 1
$"lines={lines} longest={longest}"
```

`"GET\nHost: a\nok"` の 3 行のうち、最も長い行は `Host: a` の 7 バイトです。

## ゼロ確保 ASCII 整数パース・フォーマット

標準の `Parse.parse` や `str` は UTF-16 `string` 経由でヒープ確保を伴いますが、`Bytes` の ASCII 整数 API（13 関数）は `ref [ubyte]` / `ref mut [ubyte..]` に対してヒープ確保 **0 回** で直接変換します。

### パースとプレフィックス読み取り

- **全体一致パース**（`Bytes.parse_i64`・`Bytes.parse_u64`・`Bytes.parse_hex`）: スライス全体が厳密に整数を表すとき `Maybe.Some value`、余分なバイトや構文違反・オーバーフローがあれば `Maybe.None` を返します。
- **先頭プレフィックス読み取り**（`Bytes.read_i64`・`Bytes.read_u64`・`Bytes.read_hex`）: オフセット `start` から連続する ASCII 数字を読み取り、最初の非数字バイトの手前で止まって `Maybe.Some (value, next_offset)` を返します。`start` が範囲外（`start < 0` または `start >= bytes.length`）、数字が 1 桁もない、または途中でオーバーフローした場合（後続に非数字がある場合も含む）は `Maybe.None` です。
- **厳格な構文規則**:
  - 前後の空白（スキップしません）、アンダースコア `_`、基数接頭辞（`0x`・`0X`・`0b`・`0B`）はいずれも受理しません。
  - 符号付き 10 進（`parse_i64`・`read_i64`）は `[+-]?[0-9]+` を受理します。先頭ゼロ（20 桁超の先頭ゼロ列を含む）、`-0`・`+0`（いずれも `0`）、および `i64` 最小値 `-9223372036854775808`・最大値 `9223372036854775807` を正確に処理し、`9223372036854775808` や `-9223372036854775809` のオーバーフローと符号のみ（`"-"`・`"+"`）は `None` を返します。
  - 符号なし 10 進（`parse_u64`・`read_u64`）は `\+?[0-9]+` を受理し、`-`（`-0` を含む）は拒否します。上限は `18446744073709551615` です。
  - 符号なし 16 進（`parse_hex`・`read_hex`）は `[0-9a-fA-F]+`（大文字・小文字混在可、符号・`0x` 不可）を受理します。上限は `18446744073709551615`（`FFFFFFFFFFFFFFFF`）です。

```tsuzuri run=min%3D-9223372036854775808%20neg0%3D0%20umax%3D18446744073709551615%20hex%3D3735928559%20ovf%3Dtrue%20stream%3D-42%405%2C1024%4012%2C4095%4018
let s_min = u8"-9223372036854775808"
let s_neg0 = u8"-0"
let s_ovf = u8"9223372036854775808"
let s_umax = u8"18446744073709551615"
let s_hex = u8"deadBEEF"
let line = u8"x=-42;u=1024;h=fFf!"

let v_min = Bytes.parse_i64 (Utf8String.as_bytes (ref s_min)) |> Maybe.or 0
let v_neg0 = Bytes.parse_i64 (Utf8String.as_bytes (ref s_neg0)) |> Maybe.or (-1)
let ovf = Maybe.is_none (ref (Bytes.parse_i64 (Utf8String.as_bytes (ref s_ovf))))
let v_umax = Bytes.parse_u64 (Utf8String.as_bytes (ref s_umax)) |> Maybe.or 0i64u
let v_hex = Bytes.parse_hex (Utf8String.as_bytes (ref s_hex)) |> Maybe.or 0i64u

let raw_line = Utf8String.as_bytes (ref line)
let r1 = match Bytes.read_i64 2 raw_line with
    | Maybe.Some (v, next) -> $"{v}@{next}"
    | Maybe.None -> "none"
let r2 = match Bytes.read_u64 8 raw_line with
    | Maybe.Some (v, next) -> $"{v}@{next}"
    | Maybe.None -> "none"
let r3 = match Bytes.read_hex 15 raw_line with
    | Maybe.Some (v, next) -> $"{v}@{next}"
    | Maybe.None -> "none"
$"min={v_min} neg0={v_neg0} umax={v_umax} hex={v_hex} ovf={ovf} stream={r1},{r2},{r3}"
```

### 桁数取得と排他スライスへの直接書出し

- **必要バイト数の事前計算**: `Bytes.digits_i64`（負符号 `-` を含み `1..=20`）、`Bytes.digits_u64`（`1..=20`）、`Bytes.hex_digits`（`0x` なし、`1..=16`）は、書き出しに必要な正確なバイト数を返します。プロトコルフレーム全体のサイズ事前算出やバッファ確保に利用できます。
- **直接書出し**: `Bytes.put_i64`・`Bytes.put_u64`・`Bytes.put_hex`・`Bytes.put_hex_up` は、位置 `position` から ASCII 表現を直接書き込み、書き込んだ直後の位置 `position + written` を返します。必要バイト数 `written` を先に算出し、`written <= bytes.length` かつ `0 <= position <= bytes.length - written` を 1 回だけ符号なし比較で検査するため、負の位置や残容量不足時は **1 バイトも書き換えずに** `BoundsCheck`（`index out of bounds`）でトラップします。なお、内部プリミティブ `Bytes.__write_*_ascii` は `std/Bytes.tz` 専用であり、ユーザーコードからの直接呼び出しは `E1022` です。

```tsuzuri run=digits%3D20%2C20%2C16%20out%3D-9223372036854775808%3A18446744073709551615%3Adeadbeef%3ADEADBEEF%20end%3D59
let min_i = -9223372036854775808
let max_u = 18446744073709551615i64u
let d_i = Bytes.digits_i64 min_i
let d_u = Bytes.digits_u64 max_u
let d_h = Bytes.hex_digits max_u

let mut buf = new [ubyte](64, \_ -> 0ubyte)
let p1 = Bytes.put_i64 0 min_i (ref mut buf)
Array.write p1 58ubyte (ref mut buf)
let p2 = Bytes.put_u64 (p1 + 1) max_u (ref mut buf)
Array.write p2 58ubyte (ref mut buf)
let p3 = Bytes.put_hex (p2 + 1) 3735928559i64u (ref mut buf)
Array.write p3 58ubyte (ref mut buf)
let p4 = Bytes.put_hex_up (p3 + 1) 3735928559i64u (ref mut buf)

let text = Maybe.get (Utf8String.from_slice (ref buf[0 ..< p4]))
$"digits={d_i},{d_u},{d_h} out={text} end={p4}"
```

## ゼロコピー分割・プレフィックス／サフィックス・空白トリム・SIMD ASCII 比較

HTTP ヘッダ・RESP フレーム・ファイルパス・設定行などのバイト列解析をヒープ確保 0 回で行うため、部分スライス（`ref [ubyte]`）をコピーなしで切り出す関数群と SIMD による ASCII 大文字小文字非依存比較を提供します。

### 1 回分割（`split_byte`・`rsplit_byte`・`split_once`）

- **`Bytes.split_byte` / `Bytes.rsplit_byte`**: 区切りバイト `delimiter` が最初（`rsplit_byte` は最後）に現れる位置で `bytes` を前後のゼロコピー部分スライス `(before, after)` に分割し `Maybe.Some` で返します（区切りバイト自身は含みません。不在時は `Maybe.None`）。
- **`Bytes.split_once`**: 部分バイト列 `delimiter` が最初に現れる位置で前後のゼロコピー部分スライス対を返します（Two-Way 法による $O(n + m)$）。空の `delimiter` は位置 `0` で一致し `Some (ref bytes[0 ..< 0], ref bytes[0 ..])` を返します。シグネチャに名前付き領域 `{ r }` を持つため、返却スライスは第 2 引数 `bytes` のみを借用し、第 1 引数 `delimiter` に一時リテラル（`": "B` など）を渡しても `E1013` になりません。

```tsuzuri run=host=example.com%20port=8080%20dir=a/b%20file=c.tz%20hdr=Content-Type|text/plain
let addr = "example.com:8080"B
let (host, port) = match Bytes.split_byte ':'B (ref addr) with
    | Maybe.Some (h, p) ->
        (Maybe.get (Utf8String.from_slice h), Maybe.get (Utf8String.from_slice p))
    | Maybe.None -> (u8"", u8"")

let path = "a/b/c.tz"B
let (dir, file) = match Bytes.rsplit_byte '/'B (ref path) with
    | Maybe.Some (d, f) ->
        (Maybe.get (Utf8String.from_slice d), Maybe.get (Utf8String.from_slice f))
    | Maybe.None -> (u8"", u8"")

let header = "Content-Type: text/plain"B
let hdr = match Bytes.split_once ": "B (ref header) with
    | Maybe.Some (k, v) ->
        $"{Maybe.get (Utf8String.from_slice k)}|{Maybe.get (Utf8String.from_slice v)}"
    | Maybe.None -> "none"

$"host={host} port={port} dir={dir} file={file} hdr={hdr}"
```

### プレフィックス／サフィックス判定と除去（`has_pfx`・`has_sfx`・`strip_prefix`・`strip_suffix`）

- **`Bytes.has_pfx` / `Bytes.has_sfx`**: `bytes` が `prefix` で始まるか、または `suffix` で終わるかを $O(m)$ で判定します（空の `prefix` / `suffix` は常に `true`）。
- **`Bytes.strip_prefix` / `Bytes.strip_suffix`**: 一致した場合にプレフィックスまたはサフィックスを除いた残余のゼロコピー部分スライスを `Maybe.Some` で返し、不一致時は `Maybe.None` を返します（空の `prefix` / `suffix` では `bytes` 全体を `Some` で返します）。`split_once` と同様に `{ r }` 領域コントラクトにより `bytes` のみを借用します。

```tsuzuri run=true%20true%20path=/api/v1
let req = "GET /api/v1 HTTP/1.1"B
let is_get = Bytes.has_pfx "GET "B (ref req)
let is_h1 = Bytes.has_sfx "HTTP/1.1"B (ref req)
let path_slice =
    Bytes.strip_prefix "GET "B (ref req)
    |> Maybe.bind (\s -> Bytes.strip_suffix " HTTP/1.1"B s)
let route = match path_slice with
    | Maybe.Some s -> Maybe.get (Utf8String.from_slice s)
    | Maybe.None -> u8"none"
$"{is_get} {is_h1} path={route}"
```

### ASCII 空白トリムと SIMD 大文字小文字非依存 ASCII 比較

- **`Bytes.trim_start`・`Bytes.trim_end`・`Bytes.trim`**: 先頭・末尾・両端の ASCII 空白バイト（`0x09..=0x0D` すなわち `\t`・`\n`・`\v`・`\f`・`\r`、および `0x20` 半角スペース）のみを除去したゼロコピー部分スライスを返します。`0xA0`（NBSP）などの非 ASCII バイトや他の制御文字は除去しません。
- **`Bytes.eq_fold`・`Bytes.has_pfx_fold`**: ASCII 英字 `'A'..'Z'`（`0x41..=0x5A`）と `'a'..'z'`（`0x61..=0x7A`）のみを同一視して比較します。記号（`'@'` と ``'`'``、`'['` と `'{'` など）や非 ASCII バイト（`0x80..=0xFF`）は厳密にバイト値で比較します。内部では 16 バイト単位のポータブル SIMD（`i8ux16`）と 16 バイト未満の末尾スカラー比較を用いて高速に判定します。

```tsuzuri run=start=[hi%20]%20end=[%20hi]%20both=[keep-alive]%20eq=true,false%20bearer=true
let padded = " \tkeep-alive\r\n"B
let sample = " hi "B
let s1 = Maybe.get (Utf8String.from_slice (Bytes.trim_start (ref sample)))
let s2 = Maybe.get (Utf8String.from_slice (Bytes.trim_end (ref sample)))
let both = Bytes.trim (ref padded)
let both_str = Maybe.get (Utf8String.from_slice both)

let eq_ok = Bytes.eq_fold "KEEP-ALIVE"B both
let eq_sym = Bytes.eq_fold "@"B "`"B
let auth = "bEaReR tok_123"B
let is_bearer = Bytes.has_pfx_fold "Bearer "B (ref auth)
$"start=[{s1}] end=[{s2}] both=[{both_str}] eq={eq_ok},{eq_sym} bearer={is_bearer}"
```

## 関数一覧（全 56 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Bytes.load_u16_le` | `i64 -> ref [ubyte] -> i16u` | 位置からの 2 バイトをリトルエンディアンで読む |
| `Bytes.load_u16_be` | `i64 -> ref [ubyte] -> i16u` | 位置からの 2 バイトをビッグエンディアンで読む |
| `Bytes.load_u32_le` | `i64 -> ref [ubyte] -> i32u` | 位置からの 4 バイトをリトルエンディアンで読む |
| `Bytes.load_u32_be` | `i64 -> ref [ubyte] -> i32u` | 位置からの 4 バイトをビッグエンディアンで読む |
| `Bytes.load_u64_le` | `i64 -> ref [ubyte] -> i64u` | 位置からの 8 バイトをリトルエンディアンで読む |
| `Bytes.load_u64_be` | `i64 -> ref [ubyte] -> i64u` | 位置からの 8 バイトをビッグエンディアンで読む |
| `Bytes.store_u16_le` | `i64 -> i16u -> ref mut [ubyte..] -> unit` | 値を位置からの 2 バイトへリトルエンディアンで書く |
| `Bytes.store_u16_be` | `i64 -> i16u -> ref mut [ubyte..] -> unit` | 値を位置からの 2 バイトへビッグエンディアンで書く |
| `Bytes.store_u32_le` | `i64 -> i32u -> ref mut [ubyte..] -> unit` | 値を位置からの 4 バイトへリトルエンディアンで書く |
| `Bytes.store_u32_be` | `i64 -> i32u -> ref mut [ubyte..] -> unit` | 値を位置からの 4 バイトへビッグエンディアンで書く |
| `Bytes.store_u64_le` | `i64 -> i64u -> ref mut [ubyte..] -> unit` | 値を位置からの 8 バイトへリトルエンディアンで書く |
| `Bytes.store_u64_be` | `i64 -> i64u -> ref mut [ubyte..] -> unit` | 値を位置からの 8 バイトへビッグエンディアンで書く |
| `Bytes.push_u16_le` | `i16u -> ref mut Vec<ubyte> -> unit` | 値の 2 バイトをリトルエンディアンで末尾へ追記する |
| `Bytes.push_u16_be` | `i16u -> ref mut Vec<ubyte> -> unit` | 値の 2 バイトをビッグエンディアンで末尾へ追記する |
| `Bytes.push_u32_le` | `i32u -> ref mut Vec<ubyte> -> unit` | 値の 4 バイトをリトルエンディアンで末尾へ追記する |
| `Bytes.push_u32_be` | `i32u -> ref mut Vec<ubyte> -> unit` | 値の 4 バイトをビッグエンディアンで末尾へ追記する |
| `Bytes.push_u64_le` | `i64u -> ref mut Vec<ubyte> -> unit` | 値の 8 バイトをリトルエンディアンで末尾へ追記する |
| `Bytes.push_u64_be` | `i64u -> ref mut Vec<ubyte> -> unit` | 値の 8 バイトをビッグエンディアンで末尾へ追記する |
| `Bytes.append_u16_le` | `own i16u -> own Vec<ubyte> -> Vec<ubyte>` | `push_u16_le` の所有渡し版。値の 2 バイトをリトルエンディアンで追記した `Vec` を返す |
| `Bytes.append_u32_le` | `own i32u -> own Vec<ubyte> -> Vec<ubyte>` | `push_u32_le` の所有渡し版。値の 4 バイトをリトルエンディアンで追記した `Vec` を返す |
| `Bytes.append_u64_le` | `own i64u -> own Vec<ubyte> -> Vec<ubyte>` | `push_u64_le` の所有渡し版。値の 8 バイトをリトルエンディアンで追記した `Vec` を返す |
| `Bytes.copy_within_repeat` | `i64 -> i64 -> i64 -> ref mut [ubyte..] -> unit` | `target_index - distance` からの履歴を `count` バイト分、前方 LZ77 周期反復で書き込む |
| `Bytes.extend_repeat_within` | `i64 -> i64 -> ref mut Vec<ubyte> -> unit` | 末尾から `distance` バイト前の履歴を `count` バイト分、周期反復で `Vec` 末尾へ追記する |
| `Bytes.repeat_within` | `own i64 -> own i64 -> own Vec<ubyte> -> Vec<ubyte>` | `extend_repeat_within` の所有渡し版。末尾から `distance` バイト前の履歴を `count` バイト分、周期反復で追記した `Vec` を返す |
| `Bytes.find` | `ubyte -> ref [ubyte] -> Maybe<i64>` | バイトが最初に現れる位置 |
| `Bytes.find_from` | `i64 -> ubyte -> ref [ubyte] -> Maybe<i64>` | 開始位置以降でバイトが最初に現れる位置 |
| `Bytes.find_byte2` | `ubyte -> ubyte -> ref [ubyte] -> Maybe<i64>` | 2 種類のバイトのどれかが最初に現れる位置 |
| `Bytes.find_byte3` | `ubyte -> ubyte -> ubyte -> ref [ubyte] -> Maybe<i64>` | 3 種類のバイトのどれかが最初に現れる位置 |
| `Bytes.rfind` | `ubyte -> ref [ubyte] -> Maybe<i64>` | バイトが最後に現れる位置 |
| `Bytes.find_sub` | `ref [ubyte] -> ref [ubyte] -> Maybe<i64>` | 部分列が最初に現れる位置（空の部分列は 0） |
| `Bytes.rfind_sub` | `ref [ubyte] -> ref [ubyte] -> Maybe<i64>` | 部分列が最後に現れる位置（空の部分列は長さ） |
| `Bytes.parse_i64` | `ref [ubyte] -> Maybe<i64>` | スライス全体の符号付き 10 進 ASCII 整数パース（`[+-]?[0-9]+`） |
| `Bytes.parse_u64` | `ref [ubyte] -> Maybe<i64u>` | スライス全体の符号なし 10 進 ASCII 整数パース（`\+?[0-9]+`） |
| `Bytes.parse_hex` | `ref [ubyte] -> Maybe<i64u>` | スライス全体の符号なし 16 進 ASCII 整数パース（`[0-9a-fA-F]+`、`0x`・符号不可） |
| `Bytes.read_i64` | `own i64 -> ref [ubyte] -> Maybe<(i64 * i64)>` | オフセット `start` から連続する符号付き 10 進 ASCII 整数を読み `(値, 次位置)` を返す |
| `Bytes.read_u64` | `own i64 -> ref [ubyte] -> Maybe<(i64u * i64)>` | オフセット `start` から連続する符号なし 10 進 ASCII 整数を読み `(値, 次位置)` を返す |
| `Bytes.read_hex` | `own i64 -> ref [ubyte] -> Maybe<(i64u * i64)>` | オフセット `start` から連続する符号なし 16 進 ASCII 整数を読み `(値, 次位置)` を返す |
| `Bytes.digits_i64` | `own i64 -> i64` | 符号付き 10 進 ASCII 表現の必要バイト数（負符号 `-` を含み `1..=20`） |
| `Bytes.digits_u64` | `own i64u -> i64` | 符号なし 10 進 ASCII 表現の必要バイト数（`1..=20`） |
| `Bytes.hex_digits` | `own i64u -> i64` | 符号なし 16 進 ASCII 表現の必要バイト数（`0x` なし、`1..=16`） |
| `Bytes.put_i64` | `own i64 -> own i64 -> ref mut [ubyte..] -> i64` | 位置から符号付き 10 進 ASCII を直接書き出し `position + written` を返す |
| `Bytes.put_u64` | `own i64 -> own i64u -> ref mut [ubyte..] -> i64` | 位置から符号なし 10 進 ASCII を直接書き出し `position + written` を返す |
| `Bytes.put_hex` | `own i64 -> own i64u -> ref mut [ubyte..] -> i64` | 位置から小文字 16 進 ASCII（`0x` なし）を直接書き出し `position + written` を返す |
| `Bytes.put_hex_up` | `own i64 -> own i64u -> ref mut [ubyte..] -> i64` | 位置から大文字 16 進 ASCII（`0x` なし）を直接書き出し `position + written` を返す |
| `Bytes.split_byte` | `own ubyte -> ref [ubyte] -> Maybe<(ref [ubyte] * ref [ubyte])>` | 最初に一致した区切りバイトの前後スライス対をゼロコピーで返す（区切り自身は除外） |
| `Bytes.rsplit_byte` | `own ubyte -> ref [ubyte] -> Maybe<(ref [ubyte] * ref [ubyte])>` | 最後に一致した区切りバイトの前後スライス対をゼロコピーで返す（区切り自身は除外） |
| `Bytes.split_once` | `{ r } :: ref [ubyte] -> ref { r } [ubyte] -> Maybe<(ref [ubyte] * ref [ubyte])> { r }` | 最初に一致した部分列の前後スライス対をゼロコピーで返す（`bytes` のみ借用、空区切りは位置 0） |
| `Bytes.has_pfx` | `ref [ubyte] -> ref [ubyte] -> bool` | `bytes` が `prefix` で始まるか判定（空の `prefix` は `true`） |
| `Bytes.has_sfx` | `ref [ubyte] -> ref [ubyte] -> bool` | `bytes` が `suffix` で終わるか判定（空の `suffix` は `true`） |
| `Bytes.strip_prefix` | `{ r } :: ref [ubyte] -> ref { r } [ubyte] -> Maybe<ref [ubyte]> { r }` | 先頭 `prefix` が一致したとき残余スライスをゼロコピーで返す（`bytes` のみ借用） |
| `Bytes.strip_suffix` | `{ r } :: ref [ubyte] -> ref { r } [ubyte] -> Maybe<ref [ubyte]> { r }` | 末尾 `suffix` が一致したとき残余スライスをゼロコピーで返す（`bytes` のみ借用） |
| `Bytes.trim_start` | `ref [ubyte] -> ref [ubyte]` | 先頭の ASCII 空白（`0x09..=0x0D`・`0x20`）を除去したゼロコピー部分スライスを返す |
| `Bytes.trim_end` | `ref [ubyte] -> ref [ubyte]` | 末尾の ASCII 空白（`0x09..=0x0D`・`0x20`）を除去したゼロコピー部分スライスを返す |
| `Bytes.trim` | `ref [ubyte] -> ref [ubyte]` | 両端の ASCII 空白（`0x09..=0x0D`・`0x20`）を除去したゼロコピー部分スライスを返す |
| `Bytes.eq_fold` | `ref [ubyte] -> ref [ubyte] -> bool` | 16B SIMD スキャンにより ASCII 英字の大文字小文字を同一視して等値比較する |
| `Bytes.has_pfx_fold` | `ref [ubyte] -> ref [ubyte] -> bool` | ASCII 英字の大文字小文字を同一視して `bytes` が `prefix` で始まるか判定する |
| `Bytes.cast_slice` | `{ r } :: PlainBytes<'a> => ref { r } [ubyte] -> Maybe<ref { r } ['a]>` | `bytes` を `PlainBytes` 要素の共有スライスとしてゼロコピー再解釈する（サイズ倍数かつアラインメント適合時のみ `Some`、空スライスは常に `Some`） |
| `Bytes.cast_slice_mut` | `{ r } :: PlainBytes<'a> => ref mut { r } [ubyte..] -> Maybe<ref mut { r } ['a..]>` | `bytes` を `PlainBytes` 要素の排他スライスとしてゼロコピー再解釈する（サイズ倍数かつアラインメント適合時のみ `Some`、空スライスは常に `Some`） |
| `Bytes.as_bytes` | `{ r } :: PlainBytes<'a> => ref { r } ['a] -> ref { r } [ubyte]` | `PlainBytes` 要素の共有スライスをリトルエンディアンのバイトスライスとしてゼロコピー借用する |
| `Bytes.as_bytes_mut` | `{ r } :: PlainBytes<'a> => ref mut { r } ['a..] -> ref mut { r } [ubyte..]` | `PlainBytes` 要素の排他スライスをリトルエンディアンの排他バイトスライスとしてゼロコピー借用する |

読み取り・検索・ASCII 整数パースは共有の参照 `ref [ubyte]` を取り、配列全体・スライス（`ref bytes[4..]`）・固定長配列 `[ubyte; N]` を渡せます。書き込み（`store_*`・`put_*`）は排他スライス `ref mut [ubyte..]` を取り、`let mut` の配列と `ref mut [ubyte]` の参照は配列全体の排他スライスになります（[Array](../collections/array.md) の排他スライスと同じ規則です）。位置の型は `i64` だけで、ほかの整数型の位置は `as i64` で変換します。追記は `ref mut Vec<ubyte>` を取ります。検索で探すバイトは `ubyte` です。

## 範囲外の位置

幅 `W` のワードが収まらない位置は、読み取りでも書き込みでもトラップします（`index out of bounds`）。

```tsuzuri
def read_tail :: ref [ubyte] -> i32u
fn read_tail bytes =
    // 長さ 6 の配列では 2 が最後の位置。3 以上、負の位置、長さ 4 未満の配列はトラップする
    Bytes.load_u32_le 2 bytes
```

- 検査は位置を符号なしの値として `length - W` と比べる 1 回の比較（と `W <= length` の比較）で、`position + W` の加算をしないので折り返しません。
- 引数は左から右へすべて評価してから検査します。書き込む値の計算がトラップすれば、位置が範囲外でもその値のトラップが先です。
- 書き込みは検査に通ってから行うので、トラップした書き込みは配列のどのバイトも変えません。

## 効果と属性

読み取りと書き込みは確保も複製もせず、トラップしうることだけが効果です。`@no_alloc`・`@no_copy`・`@terminates` の関数から呼べ、読み取りは `pure def` からも呼べます（`pure def` は排他参照を受け取れないので、書き込みは呼べません）。範囲内と証明できない呼び出しは、`@no_trap` の関数では `E1031` です（[その他の主な属性](../../compiler/directives.md#その他の主な属性)。証明できる呼び出しは呼べます。[境界検査の除去](#境界検査の除去)）。

検索は確保・複製・トラップのどれもしない純粋な関数で、`pure def` と `@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` の関数から呼べます。

```tsuzuri run=true%20false
@no_alloc @no_copy @no_trap @terminates
def has :: ref [ubyte] -> ref [ubyte] -> bool
fn has needle bytes = Maybe.is_some (ref (Bytes.find_sub needle bytes))

let crlf: [ubyte] = [13, 10]
let good: [ubyte] = [79, 75, 13, 10]
let bad: [ubyte] = [79, 75, 10]
$"{has (ref crlf) (ref good)} {has (ref crlf) (ref bad)}"
```

追記（`push_*`）は容量が不足すれば確保するので、効果は `alloc` です。論理のトラップを持たない（確保の失敗は資源の枯渇で、`trap` の効果に数えません）ので、`@no_trap`・`@no_copy`・`@terminates` の関数から呼べます。`@no_alloc` の関数からの呼び出しは `E1031` です。一方、周期重複コピーのうち `copy_within_repeat` は効果 `trap` のみで `@no_alloc`・`@no_copy`・`@terminates` から呼べ、`extend_repeat_within` は効果 `alloc` と `trap` を持ち `@no_copy`・`@terminates` から呼べます。

```tsuzuri run=15432
@no_alloc @no_copy @terminates
def swap_word :: own i64 -> ref mut [ubyte..] -> unit
fn swap_word position bytes =
    let word = Bytes.load_u32_le position bytes
    Bytes.store_u32_be position word bytes

let mut bytes: [ubyte] = [1, 2, 3, 4, 5]
swap_word 1 (ref mut bytes)
(bytes[0] as i64) * 10000 + (bytes[1] as i64) * 1000 + (bytes[2] as i64) * 100 + (bytes[3] as i64) * 10 + (bytes[4] as i64)
```

位置 1 からの `02 03 04 05` をリトルエンディアンの `0x05040302` として読み、ビッグエンディアンで書き戻すので、配列は `[1, 5, 4, 3, 2]` になります。

ASCII 整数変換の 13 関数およびゼロコピー分割・プレフィックス／サフィックス・空白トリム・SIMD ASCII 比較の 12 関数はすべてヒープ確保 0 回であり、`@no_alloc`・`@no_copy`・`@terminates` を満たします。パース系 6 関数（`parse_*`・`read_*`）、桁数系 3 関数（`digits_i64`・`digits_u64`・`hex_digits`）、およびゼロコピー部分スライス・ASCII 比較の 12 関数はさらに `pure def` と `@no_trap` も満たします。書出し系 4 関数（`put_*`）は `BoundsCheck` でトラップし得るため、`@no_trap` の関数からの呼び出しは `E1031` です（また `pure def` は排他参照を受け取れません）。

```tsuzuri run=parsed%3D-42%20digits%3D3%20written%3D3
@no_alloc @no_copy @no_trap @terminates
pure def measure_signed :: ref [ubyte] -> (i64 * i64)
fn measure_signed bytes =
    let v = Maybe.or 0 (Bytes.parse_i64 bytes)
    (v, Bytes.digits_i64 v)

@no_alloc @no_copy @terminates
def format_signed :: own i64 -> ref mut [ubyte..] -> i64
fn format_signed v target = Bytes.put_i64 0 v target

let src = u8"-42"
let (v, d) = measure_signed (Utf8String.as_bytes (ref src))
let mut out = new [ubyte](8, \_ -> 0ubyte)
let written = format_signed v (ref mut out)
$"parsed={v} digits={d} written={written}"
```

## 境界検査の除去

位置と幅が範囲内とコンパイラが証明できる呼び出しでは、検査を生成せず、その場で 1 回のロード・ストアだけを書きます（[配列の添字](../collections/array.md#インデックス添字と末尾相対位置-k)と同じ解析です）。`-O0`／`-O3`、ネイティブと WebAssembly で同じ判定です。

- **長さの下限**: 位置の取りうる値が `0` 以上で、長さの下限（`assert (bytes.length >= 8)` などの条件や、リテラルの長さ）から幅 `W` を引いた値以下に収まるとき。`assert (header.length >= 8)` の後の定数の位置 `0`・`4` などです。
- **スラックウィンドウ（条件ウィンドウ）**: 位置が `pos` か `pos + c`（`c` は `0` 以上のリテラル）で、`if` の `then` ブランチ・`while` の本体・前にある `assert` の条件が `pos >= 0` と `pos <= bytes.length - k`（`c + W <= k`）を示し、`pos` がまだ変わっていないとき。`pos = pos + c` の後はスラックが `c` 減り、ほかの代入とループの始まりで事実は終わります。条件の中で `pos` を代入する条件は何も証明しません。`pos` は可変で借用されない `i64` のローカル変数で、データで決まる量だけ進む `let mut pos` でも構いません。
- 証明した呼び出しは `@no_trap` の関数からも呼べます。証明できない呼び出しは従来どおり検査し、範囲外ならトラップします。

```tsuzuri run=259
def sum_records :: ref [ubyte] -> i64
fn sum_records data =
    let mut pos = 0
    let mut total = 0
    // pos が次に変わるまで、pos から 9 バイトの中の読み取りは検査を生成しません
    while pos >= 0 && pos <= data.length - 9 do
        if data[pos] == 1ubyte then
            total = total + (Bytes.load_u64_le (pos + 1) data) as i64
            pos = pos + 9
        else
            total = total + (Bytes.load_u16_be (pos + 1) data) as i64
            pos = pos + 3
    total

let data: [ubyte] = [1, 1, 0, 0, 0, 0, 0, 0, 0, 2, 0x01, 0x02, 0, 0, 0, 0, 0, 0, 0]
sum_records data
```

各レコードは、1 バイトのタグと、タグが選ぶ 8 バイトか 2 バイトの値です。`while` の条件が `pos` から 9 バイトのスラックを示し、`if` の各ブランチは条件評価時点のスラックから始まるので、タグ・8 バイトの値・2 バイトの値の読み取りはどれも検査を生成しません。位置 0 のレコードは値 1、位置 9 のレコードはビッグエンディアンの `0x0102`（258）で、合計は 259 です。

## ゼロコピー型付きビューと封印クラス `PlainBytes<'a>`

`Bytes.cast_slice`・`Bytes.cast_slice_mut`・`Bytes.as_bytes`・`Bytes.as_bytes_mut` は、バイトスライスと型付きスライスをコピー・確保なしで相互に再解釈します。要素型にはコンパイラ組み込みの封印クラス **`PlainBytes<'a>`**（`Copy<'a>` の部分クラス。手動の `instance PlainBytes<...>` は `E1016`）が要求され、全対応ターゲット（x86-64・Arm64・wasm32・wasm64）でリトルエンディアン・パディング 0 バイト・全ビットパターン有効な型のみが自動で満たします（`i8`〜`i64`、`i8u`〜`i64u`、`f16`・`f32`・`f64`、未使用ビット 0 の `@packed(U)` レコード、非空固定長配列 `[E; N]`、パディング 0 の非 `@must_consume` `@c_layout` / `@c_layout(pack = K)` レコード）。なお、`@c_layout(pack = K)` で型の自然アライメントを下回るオフセットに配置されたフィールドは値の読み書きや `$"..."` 補間はそのまま行えますが、参照（`ref` / `ref mut` やスライス）を直接取得すると `E1013` となるため、ローカル変数へコピーしてから借用してください。4 関数とも `@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` を満たし、`cast_slice` と `as_bytes` は `pure def` からも呼べます。

```tsuzuri run=count%3D2%20v0%3D7
@c_layout
record Header { kind: i16u, flags: i16u }

let mut raw: [ubyte] = [7uy, 0uy, 1uy, 0uy, 2uy, 0uy, 3uy, 0uy]
match Bytes.cast_slice (ref raw) with
| Maybe.Some (headers: ref [Header]) -> $"count={headers.length} v0={headers[0].kind}"
| Maybe.None -> "unaligned"
```

## 生成コードと性能

各関数は、検査の後の 1 回の非整列のロード・ストア（LLVM の `load`・`store` の `i16`・`i32`・`i64`、`align 1`）へローワリングされます。対応するすべてのターゲット（x86-64・AArch64・wasm32・wasm64）はリトルエンディアンなので、`_le` はそのまま、`_be` は `@llvm.bswap` を 1 回挟みます。

| ターゲット（`-O3`） | `_le` | `_be` |
| --- | --- | --- |
| AArch64 | `ldr`・`str` | `ldr` + `rev`、`rev` + `str` |
| x86-64 | `mov` | `mov` + `bswap` |
| WebAssembly | `align=1` の `i32.load`・`i64.load`・`i32.load16_u` など | 同じロード・ストアと、数個のシフトと論理演算（バイト順を入れ替える命令がないため） |

`-O3` では呼び出し元へインライン展開されます。結果は最適化レベル（`-O0`・`-O3`）と、ネイティブ・WebAssembly のどれでも同じです。

追記は、容量との比較の後に同じ 1 回の非整列のストアと長さのストアへローワリングされ、容量を拡張する経路だけが再確保を呼びます。AArch64・x86-64 の `-O3` のループでは、`ref mut` の引数の `Vec` への追記がこの 3 命令（と `_be` の `rev`・`bswap`）になり、データのアドレスと容量はレジスタに残ります。ローカルの `Vec` では長さもレジスタに残り、長さのストアも除去されます。wasm32 では `Vec` のフィールドを反復ごとに再読み込みします。

検索は、native と `--wasm-feature simd128` の WebAssembly では 16 バイトのベクトルの比較（`load <16 x i8>`、`align 1`）で走査し、64 バイト以上が残る間は 4 ブロックの比較の論理和を 1 回の水平の縮約（AArch64 の `umaxv`、x86-64 の `pmovmskb`、WebAssembly の `v128.any_true`）で調べます。一致を含むブロックだけ、ビットマスクと末尾（後方は先頭）のゼロの数で位置を求めます。最後のブロックは直前のブロックと重ねて読み、16 バイトに満たないバイト列は 1 バイトずつ読みます。simd128 を持たない WebAssembly では、8 バイトのワードごとに一致したバイトを SWAR のマスクで求めます。どの経路もバイト列の外を読まないので、ループに境界の検査はありません。AArch64 の `-O3` では、`find` の主ループは 64 バイトあたり `ldp` 2 回・`cmeq` 4 回・`orr` 3 回・`umaxv` 1 回と分岐です。

`find_sub`・`rfind_sub` は、比較する位置について何も分かっていないとき、`needle` の先頭と末尾のバイトが両方一致する次の位置まで同じベクトルの走査で進み、そこから Two-Way 法で照合します。50 回の走査の前進が平均 8 バイト未満の検索（先頭と末尾のバイトがほとんどの位置で一致する入力）では、走査をやめて Two-Way 法だけで進みます。結果は最適化レベルと、ネイティブ・WebAssembly（simd128 の有無）のどれでも同じです。

ASCII 整数の 10 進書出し（`put_i64`・`put_u64`）は、ランタイム（`integer.ll`）の 200 バイト 2 桁ルックアップテーブル（`@tz.integer.pairs`）を使って 2 桁単位で書き出します。事前に必要バイト数を算出して 1 回だけ範囲検査するため、トラップ時にバッファを書き換えることはなく、出力文字列は `str` および書式指定 `{v:x}`・`{v:X}` と全 5 ホストおよび WebAssembly（`-O0`・`-O3`）で完全に一致します。

利用者が検査を外す形（unchecked な関数やフラグ）と、任意のレコードをバイト列として再解釈する形はありません。16 バイト以上のまとまりを読み書きするときは [Simd](../numeric/simd.md) の `Simd.load`・`Simd.store` を使えます。1 つの整数のバイト順だけを入れ替えるときは [Int](../numeric/int.md) の `Int.swap_bytes` を使います。

## 関連項目

- [ByteWriter](./byte-writer.md)
- [Checksum](./checksum.md)
- [Array](../collections/array.md)
- [Vec](../collections/vec.md)
- [Utf8String](../text/utf8string.md)
- [Int](../numeric/int.md)
- [Simd](../numeric/simd.md)
- [Cbor](./cbor.md)
- [標準ライブラリの設計規約](../conventions.md)

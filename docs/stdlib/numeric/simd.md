# Simd

`Simd` は、レーン型とレーン数を型名に明示した 128 ビットおよび 256 ビットの固定幅 SIMD ベクトル値型・マスク型と、それらのロード・ストア・レーン比較・選択・縮約を提供する組み込みモジュールです。オプティマイザ任せの自動ベクトル化とは独立に、データ並列のベクトル演算を言語の型と演算子で直接記述したい場面で使用します。

## 要点

- すべてのベクトル型・マスク型はヒープ確保を伴わない `Copy`・`Send`・`Sync` 値型です（サイズは 128 ビット型が 16 バイト、256 ビット型が 32 バイト、アライメント上限は 16 バイト）。
- `Simd.load` と `Simd.store` は非整列（unaligned）アクセスに対応し、全レーンがスライス境界内に収まることを事前検査します（範囲外の `store` は 1 要素も書き換えずにトラップします）。範囲内とコンパイラが証明できる呼び出しでは、この検査を生成しません（[境界検査の除去](#loadstore-の境界検査の除去)）。
- レーン比較（`Simd.eq`, `Simd.lt` 等）は単一の `bool` ではなく対応幅のマスク型を返し、`Simd.select` による分岐なし選択や `Simd.all` / `Simd.any` による集約と組み合わせます。
- `Simd.to_bitmask` はマスクのレーン `i` を第 `i` ビットに対応させた `i32u` を返します。`Int.trailing_zeros` と組み合わせると、最初に一致したレーンの位置をスカラーの残りループなしで求められます。
- `Simd.sum_lanes` はベクトル幅によらず必ずレーン `0` から昇順（`((v0 + v1) + v2) + ...`）に加算するため、浮動小数点でも丸め順序が変化しません。整数ベクトルの加算はレーンのビット幅で折り返すので、どの順序で加算しても結果は同一です（ネイティブではレーン数 8 以上の整数ベクトルの和が 1 回の水平加算命令になります。[整数ベクトルの水平和](#整数ベクトルの水平和)）。
- 整数ベクトル型（`SimdInt<'a>`）向けにレーン単位の飽和加減算（`saturating_add` / `saturating_sub`）・最小最大（`min` / `max`）と水平最小最大縮約（`reduce_min` / `reduce_max`）を、また並列バイトテーブル引き向けに決定論的なゼロ化規則を持つ 16B / 256 ビット 2×16B シャッフル（`swizzle` / `swizzle_lanes16`）および 128 ビット連結シフト（`alignr`）を備えています。
- 関数属性 `@cpu ["avx2"]` 等と併用することで、単一バイナリ内で実行時の CPU 機能に応じた命令セットのマルチバージョニング（multiversioning）を行えます。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)では、`Simd` はハードウェア数値プリミティブの免除カテゴリに属し、LLVM の組込ベクトル操作と対応する順序（`Simd.load array offset`、`Simd.store mut_slice offset vec`、`Simd.extract vec index`、`Simd.replace vec index scalar`、`Simd.select mask on_true on_false`、`Simd.swizzle table indices`、`Simd.swizzle_lanes16 table indices`、`Simd.alignr prev curr offset`）を取ります。

## ベクトル型とマスク型一覧

512 ビット型、gather / scatter、整数ベクトルの除算・剰余、および公開 C ABI（`extern` / `export`）での直接受け渡しはサポートしていません。

| レーン幅 | 128 ビット数値ベクトル（16 B） | 256 ビット数値ベクトル（32 B） | 対応するマスク型 |
| --- | --- | --- | --- |
| 8 ビット | `i8x16`, `i8ux16` | `i8x32`, `i8ux32` | `mask8x16` / `mask8x32` |
| 16 ビット | `i16x8`, `i16ux8`, `f16x8` | `i16x16`, `i16ux16`, `f16x16` | `mask16x8` / `mask16x16` |
| 32 ビット | `i32x4`, `i32ux4`, `f32x4` | `i32x8`, `i32ux8`, `f32x8` | `mask32x4` / `mask32x8` |
| 64 ビット | `i64x2`, `i64ux2`, `f64x2` | `i64x4`, `i64ux4`, `f64x4` | `mask64x2` / `mask64x4` |

## サポートされる演算子

スカラーとベクトルの暗黙混在演算は行われないため、スカラー定数を足し引き・乗算する際は `Simd.splat` で明示的にブロードキャストします。

| 演算子 | 対象ベクトル型 | 意味・境界仕様 |
| --- | --- | --- |
| `+`, `-`, `*` | 全数値ベクトル型 | レーンごとの加減乗算（整数は 2 の補数折り返し、浮動小数点は暗黙 FMA なし） |
| `/` | 浮動小数点ベクトル（`f32x4` 等） | レーンごとの IEEE 754 除算（整数ベクトルの `/`・`%` は不可） |
| 単項 `-` | 符号付き整数・浮動小数点ベクトル | レーンごとの符号反転 |
| `&&&`, `\|\|\|`, `^^^`, `~~~` | 整数ベクトルおよび全マスク型 | レーン・マスクビットごとのビット論理演算 |
| `<<<`, `>>>` | 整数ベクトル | レーンごとのシフト（シフト量は `レーンビット幅 - 1` でマスク。WASM `simd128` では 8・16 ビットレーンの可変長論理右シフトや回転で上位ビットが混入する LLVM バックエンドの不具合を避けるため、`@llvm.wasm.swizzle` による 2 の冪テーブル引き・倍幅乗算・右シフト・`@llvm.wasm.narrow.unsigned` の命令列へ下降） |

ベクトル型には `Eq` / `Ord` インスタンスは定義されません（`v1 == v2` はコンパイルエラー）。レーン比較には `Simd.eq` 等を使用します。

## 組み込み関数一覧（全 30 関数）

`Simd.splat` や `Simd.load` のように入力引数だけでは 128 ビット版か 256 ビット版かが定まらない関数は、`let v: i32x4 = Simd.load (ref xs) 0` のように呼び出し側で具体型を確定させます。また、整数ベクトル専用のマーカー型クラス **`SimdInt<'a>`**（128 ビットおよび 256 ビットの符号付き `i8x16`〜`i64x4`・符号なし `i8ux16`〜`i64ux4` の全 16 型）および 128 ビット数値ベクトル専用の **`SimdNumeric128<'a>`**（`i8x16`〜`i64ux2`・`f16x8`・`f32x4`・`f64x2` の全 11 型）によって対象型が静的に制約されます。

### 構築・レーン操作・メモリアクセス（10 関数）

| 関数 | シグネチャ（概念型） | 失敗・トラップ条件 | 説明 |
| --- | --- | --- | --- |
| `Simd.splat` | `SimdVector<'v, 'lane> => 'lane -> 'v` | 型未確定でコンパイルエラー | 全レーンを同一スカラー値で埋めたベクトルを生成 |
| `Simd.of_lanes2` | `'lane -> 'lane -> 'v2` | なし | 2 レーンベクトル（`i64x2`, `f64x2`, `mask64x2` 等）を構築 |
| `Simd.of_lanes4` | `'lane × 4 -> 'v4` | なし | 4 レーンベクトル（`i32x4`, `f32x4`, `f64x4` 等）を構築 |
| `Simd.of_lanes8` | `'lane × 8 -> 'v8` | なし | 8 レーンベクトル（`i16x8`, `f16x8`, `i32x8`, `f32x8` 等）を構築 |
| `Simd.of_lanes16` | `'lane × 16 -> 'v16` | なし | 16 レーンベクトル（`i8x16`, `i16x16`, `f16x16` 等）を構築 |
| `Simd.of_lanes32` | `'lane × 32 -> 'v32` | なし | 32 レーンベクトル（`i8x32`, `i8ux32`, `mask8x32`）を構築 |
| `Simd.extract` | `'v -> i64 -> 'lane` | レーン番号の範囲外でトラップ | 指定位置のレーン値をスカラーとして取り出す |
| `Simd.replace` | `'v -> i64 -> 'lane -> 'v` | レーン番号の範囲外でトラップ | 指定位置のレーンを差し替えた新しいベクトルを返す |
| `Simd.load` | `ref ['lane] -> i64 -> 'v` | `offset ..< offset + lanes` が範囲外でトラップ | 配列の指定オフセットから連続レーンを読み込む |
| `Simd.store` | `ref mut ['lane..] -> i64 -> 'v -> unit` | 範囲外なら何も書かずにトラップ | 排他スライス（`ref mut xs[..]` 等）へ連続レーンを書き戻す |

### レーン比較・マスク選択・集約（11 関数）

| 関数 | シグネチャ（概念型） | 説明 |
| --- | --- | --- |
| `Simd.eq` / `Simd.ne` | `'v -> 'v -> 'mask` | レーンごとの等値・非等値マスク（NaN は `eq` が偽、`ne` が真） |
| `Simd.lt` / `Simd.le` / `Simd.gt` / `Simd.ge` | `'v -> 'v -> 'mask` | レーンごとの大小比較マスク（NaN が絡む比較は偽） |
| `Simd.select` | `'mask -> 'v -> 'v -> 'v` | マスクが真のレーンは第 2 引数、偽のレーンは第 3 引数を選択（両引数とも正格評価） |
| `Simd.all` | `'mask -> bool` | 全レーンが真のとき `true` |
| `Simd.any` | `'mask -> bool` | 少なくとも 1 レーンが真のとき `true` |
| `Simd.to_bitmask` | `SimdMask<'mask> => 'mask -> i32u` | レーン `i` が真なら第 `i` ビットが 1。レーン数（2・4・8・16・32）以上の上位ビットは常に 0 |
| `Simd.sum_lanes` | `'v -> 'lane` | レーン `0` から末尾レーンまで左結合で順に加算したスカラー値（整数はレーンのビット幅で折り返す） |

### 整数飽和算術・最小最大・連結シフト・バイトシャッフル（9 関数）

以下の 9 関数はいずれもアロケーション・コピー・トラップ・非停止を一切伴わず、`pure`・`@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` の関数から呼び出せます。

| 関数 | シグネチャ | 制約・コンパイル時検査 | 説明 |
| --- | --- | --- | --- |
| `Simd.saturating_add` | `SimdInt<'a> => 'a -> 'a -> 'a` | 整数ベクトル以外で `E1005` | レーンの符号性に従い最小値・最大値で飽和する加算 |
| `Simd.saturating_sub` | `SimdInt<'a> => 'a -> 'a -> 'a` | 整数ベクトル以外で `E1005` | レーンの符号性に従い最小値・最大値で飽和する減算 |
| `Simd.min` | `SimdInt<'a> => 'a -> 'a -> 'a` | 浮動小数点ベクトルは `E1005` | レーンごとの最小値（NaN・`-0.0` 差異のある浮動小数点は対象外） |
| `Simd.max` | `SimdInt<'a> => 'a -> 'a -> 'a` | 浮動小数点ベクトルは `E1005` | レーンごとの最大値 |
| `Simd.reduce_min` | `SimdInt<'a> => 'a -> Lane<'a>` | 浮動小数点ベクトルは `E1005` | 全レーンの最小値を水平縮約してスカラーレーン型で返す |
| `Simd.reduce_max` | `SimdInt<'a> => 'a -> Lane<'a>` | 浮動小数点ベクトルは `E1005` | 全レーンの最大値を水平縮約してスカラーレーン型で返す |
| `Simd.swizzle` | `i8ux16 -> i8ux16 -> i8ux16` | なし | `Simd.swizzle table indices`：`0..16` は `table[idx]`、`16..=255` は全ターゲット共通で `0i8u` を返す |
| `Simd.swizzle_lanes16` | `i8ux32 -> i8ux32 -> i8ux32` | なし | 上下 16B の独立レーン（`base = (i / 16) * 16`）ごとに並列テーブル参照（`16..=255` は `0i8u`） |
| `Simd.alignr` | `SimdNumeric128<'a> => 'a -> 'a -> i64 -> 'a` | 非定数・範囲外 `offset`、部分適用、関数値化は `E1005` | `Simd.alignr prev curr offset`：連結列 `[prev, curr]` から定数レーン位置 `0 <= offset <= L` 起点の連続 `L` レーンを返す |

```tsuzuri run=sum4%3D14%20picked%3D%5B10%2C%202%2C%2030%2C%204%5D%20stored%3D111
let src = [1i32, 2i32, 3i32, 4i32]
let v: i32x4 = Simd.load (ref src) 0
let shifted = v + Simd.splat 1i32
assert (Simd.all (Simd.gt shifted v))
let sum4 = Simd.sum_lanes shifted

let hi: i32x4 = Simd.of_lanes4 10i32 20i32 30i32 40i32
let mask = Simd.eq (v &&& Simd.splat 1i32) (Simd.splat 1i32)
let blended = Simd.select mask hi v
let mut out4 = [0i32, 0i32, 0i32, 0i32]
Simd.store (ref mut out4[0 ..< 4]) 0 blended

let mut buf = [1i32, 2i32, 3i32, 4i32, 5i32, 6i32, 7i32, 8i32, 9i32]
let v8: i32x8 = Simd.load (ref buf) 1
Simd.store (ref mut buf[1..]) 0 (v8 * Simd.splat 10i32)
let stored = buf[0] + buf[1] + buf[8]
$"sum4={sum4} picked={out4} stored={stored}"
```

`Simd.all`・`Simd.any`・`Simd.to_bitmask` はトラップ・確保・コピーをせず、`@no_alloc`・`@no_copy`・`@no_trap`・`@terminates`・`pure` の関数から呼べます。レーン番号とビット番号の対応は、全ホスト・WebAssembly（`simd128` の有無を問わず）・最適化レベルで同一です。

```tsuzuri run=first%3D9%20count%3D2%20either%3Dtrue%20none%3D32
let line = Array.init 32 (\i -> if i == 9 then 13uy else (if i == 10 then 10uy else 97uy))
let bytes: i8ux32 = Simd.load (ref line) 0
let cr = Simd.eq bytes (Simd.splat 13uy)
let lf = Simd.eq bytes (Simd.splat 10uy)
let bits = Simd.to_bitmask (cr ||| lf)
let first = Int.trailing_zeros bits
let count = Int.count_ones bits
let either = Simd.any (cr ||| lf)
let none = Int.trailing_zeros (Simd.to_bitmask (cr &&& lf))
$"first={first} count={count} either={either} none={none}"
```

`Simd.any (Simd.eq v cr) || Simd.any (Simd.eq v lf)` は `||` の短絡評価のために分岐が残ります。1 回の判定にまとめたいときは、上の例のようにマスクのビット演算（`|||`・`&&&`・`~~~`）で合成してから `Simd.any`・`Simd.to_bitmask` を呼びます。

`Simd.swizzle` と `Simd.swizzle_lanes16` は、UTF-8 検証・JSON 文字分類・Base64 変換などの並列ルックアップテーブル処理で使用します。x86 の素の `pshufb`（最上位ビットのみでゼロ化）とは異なり、`16..=255` のすべての範囲外インデックスが決定論的に `0i8u` へゼロ化されるため、全ネイティブターゲットおよび WebAssembly でビット単位まで同一の結果が得られます。

```tsuzuri run=sat%3D255%2C0%20rmin%3D-7%20rmax%3D40%20swz%3D130%2C0%20lanes%3D10%2C210%2C0%20aln%3D40%2C100
let u_a: i8ux16 = Simd.splat 250uy
let u_b: i8ux16 = Simd.splat 20uy
let sat_hi = Simd.extract (Simd.saturating_add u_a u_b) 0
let sat_lo = Simd.extract (Simd.saturating_sub u_b u_a) 0

let v1: i32x4 = Simd.of_lanes4 (-7i32) 15i32 40i32 3i32
let v2: i32x4 = Simd.of_lanes4 2i32 (-3i32) 25i32 12i32
let rmin = Simd.reduce_min (Simd.min v1 v2)
let rmax = Simd.reduce_max (Simd.max v1 v2)
let shifted = Simd.alignr v1 (Simd.of_lanes4 100i32 200i32 300i32 400i32) 2

let tbl_arr = Array.init 16 (\i -> (100 + i * 10) as ubyte)
let idx_arr = Array.init 16 (\i -> if i == 0 then 3uy else 20uy)
let swz = Simd.swizzle (Simd.load (ref tbl_arr) 0) (Simd.load (ref idx_arr) 0)

let tbl32_arr = Array.init 32 (\i -> if i < 16 then (10 + i) as ubyte else (200 + (i - 16) * 10) as ubyte)
let idx32_arr = Array.init 32 (\i -> if i == 0 then 0uy else (if i == 16 then 1uy else 16uy))
let swz32 = Simd.swizzle_lanes16 (Simd.load (ref tbl32_arr) 0) (Simd.load (ref idx32_arr) 0)

$"sat={sat_hi},{sat_lo} rmin={rmin} rmax={rmax} swz={Simd.extract swz 0},{Simd.extract swz 1} lanes={Simd.extract swz32 0},{Simd.extract swz32 16},{Simd.extract swz32 17} aln={Simd.extract shifted 0},{Simd.extract shifted 2}"
```

## load・store の境界検査の除去

`Simd.load slice offset`・`Simd.store slice offset vector` の全レーンの検査（`0 <= offset` かつ `offset + レーン数 <= slice.length`）は、[配列の添字](../collections/array.md)と同じ解析で範囲内と証明できれば生成されません。`-O0`／`-O3`、ネイティブと WebAssembly で同じ判定です。対象のスライスは、関数の中で全体として再代入も可変借用もされない配列（`ref xs`、`ref mut xs`）か、`ref [T]`・`ref mut [T..]` の引数です。

- **長さの下限**: オフセットの取りうる値が `0` 以上で、長さの下限からレーン数を引いた値以下に収まるとき。`assert (data.length >= 64)` の後の定数のオフセット `0`・`16`・`32`・`48` や、リテラルの長さの配列です。
- **スラックウィンドウ（条件ウィンドウ）**: オフセットが `b` か `b + c`（`c` は `0` 以上のリテラル）で、`if` の `then` ブランチ・`while` の本体・前にある `assert` の条件が `0 <= b` と `b + k <= slice.length`（`c + レーン数 <= k`）を示すとき。条件は `b <= xs.length - k`、`b < xs.length - k`、`xs.length - b >= k`、`b < xs.length` とその左右反転形です。
- `b` は可変で借用されない `i64` のローカル変数です。`0 <= b` は、同じ条件の `b >= 0`、外側の条件、不変のローカル変数の取りうる値、または `let mut b = 0` のように `0` 以上のリテラルで始まり `b = b + c` だけで変わるカウンターであることから得ます（データで決まる量だけ進む `let mut b` も、`b >= 0` を書けば使えます）。条件の中で `b` を代入する条件からは事実を作りません。事実は `b` の次の代入（`b = b + c` はスラックを `c` 減らします）とループの始まりで終わり、`if` の各ブランチと `match` の各アームは条件評価時点のスラックから始まります。`b = b + c` のどれかが `c` 以上のスラックを示す条件の外にあるカウンターは、カウンターであることに頼る証明をしません。
- 整数の `+` は折り返すため、`b + k <= xs.length` の形は、`b` の取りうる値が `b + k` の折り返さないことを示すとき（定数の範囲の `for` のカウンターなど）だけ使われます。引数やカウンターには `b <= xs.length - k` と書きます。`b` が最大値の近くでは `b + k` が負になって条件を満たすため、その形の `Simd.load` は検査を残し、範囲外ならトラップします。

```tsuzuri run=hits%3D3%20tail%3D1
def count_newlines :: ref [ubyte] -> i64 * i64
fn count_newlines data =
    let newline: i8ux16 = Simd.splat 10uy
    let mut count = 0
    let mut hits = 0
    // 4 回の Simd.load はどれも検査なしで読みます
    while count <= data.length - 64 do
        let a: i8ux16 = Simd.load data count
        let b: i8ux16 = Simd.load data (count + 16)
        let c: i8ux16 = Simd.load data (count + 32)
        let d: i8ux16 = Simd.load data (count + 48)
        // 4 つのブロックのビットマスクを別々に数えます（`|||` でまとめると、同じレーンの改行が 1 つに潰れます）
        let ab = Int.count_ones (Simd.to_bitmask (Simd.eq a newline)) + Int.count_ones (Simd.to_bitmask (Simd.eq b newline))
        let cd = Int.count_ones (Simd.to_bitmask (Simd.eq c newline)) + Int.count_ones (Simd.to_bitmask (Simd.eq d newline))
        hits = hits + ab + cd
        count = count + 64
    let mut tail = 0
    while count < data.length do
        if data[count] == 10uy then tail = tail + 1
        count = count + 1
    (hits, tail)

let text = Array.init 70 (\i -> if i == 3 || i == 40 || i == 63 || i == 66 then 10uy else 97uy)
match count_newlines (ref text) with
| (hits, tail) -> $"hits={hits} tail={tail}"
```

証明された呼び出しは [`@no_trap`](../../expressions/contracts-and-attributes.md) の関数からも呼べます。証明できない呼び出しは従来どおり検査され、トラップの種別と位置は変わりません。

## 整数ベクトルの水平和

整数ベクトルの `Simd.sum_lanes` は、レーンのビット幅で折り返す加算（2 の補数の剰余演算）で、トラップしません。この加算は結合的かつ可換なので、どの順序で加算しても、レーン `0` から昇順に加算した結果とビット単位で一致します。すべてのレーンが `255uy` の `i8ux16` の和は `16 * 255` を 256 で割った余りの `240uy`、`i8x16` で `127i8`（最大値）と `-128i8`（最小値）が 8 個ずつなら `-8i8` です。

```tsuzuri run=bytes%3D240%20mixed%3D-8%20wide%3D224
let bytes: i8ux16 = Simd.splat 255uy
let pairs = Array.init 16 (\i -> if i % 2 == 0 then 127i8 else -128i8)
let mixed: i8x16 = Simd.load (ref pairs) 0
let wide: i8ux32 = Simd.splat 255uy
$"bytes={Simd.sum_lanes bytes} mixed={Simd.sum_lanes mixed} wide={Simd.sum_lanes wide}"
```

- **ネイティブ**: レーン数 8 以上の整数ベクトル（`i8x16`・`i8ux16`・`i8x32`・`i8ux32`・`i16x8`・`i16ux8`・`i16x16`・`i16ux16`・`i32x8`・`i32ux8`）の和は、1 回の水平加算（AArch64 の `addv`、x86-64 のシャッフルと加算の数命令。8 ビットのレーンは `psadbw`）になります。最適化なし（`-O0`）のビルドで効果が大きく、`-O3` では従来の連鎖からもコンパイラが多くの場合に同じ命令を生成します。
- **2・4 レーンの整数ベクトル**（`i32x4`・`i32ux4`・`i64x2`・`i64ux2`・`i64x4`・`i64ux4`）: レーン `0` から順に加算する連鎖のままです。ロードしたベクトルをそのまま加算するループでは、この連鎖のほうがコンパイラがループの反復をまたいでベクトル化できるためです。
- **WebAssembly**: すべての整数ベクトルで、レーン `0` から順に加算する連鎖のままです（水平加算に展開すると、V8 で遅くなる型があるためです）。
- 浮動小数点ベクトルは、どのターゲットでもレーン `0` から昇順の 1 回ずつの丸めです。

## ターゲットコード生成と `@cpu` マルチバージョニング

- **ネイティブターゲット**: 算術・比較・選択は LLVM のベクトル型・ベクトル命令へ直接展開されます。`f16x8`・`f16x16` はターゲットの capability に応じてハードウェア `<N x half>` 命令、`fpext`/`fptrunc` 変換、または分岐なし IEEE 754 binary16 整数 SIMD 単一丸め経路へと展開され、二重丸めなしでスカラー `f16` とビット一致します。256 ビット命令を持たないターゲット（AArch64 NEON や SSE4.2 世代の x86-64）では、LLVM バックエンドが自動的に 2 本の 128 ビット演算へ分割して同一の意味論を維持します。
- **`@cpu` による実行時ディスパッチ**: 関数宣言に `@cpu ["avx2"]` などの属性を付与すると、移植可能なベースライン版に加えて指定命令セット向けの特殊化コードが同一バイナリ内に生成され、実行時の CPU 機能検出によって自動選択されます（受理される機能名は x86-64 の `"sse4.2"`, `"avx2"`, `"avx512"` および AArch64 Linux の `"sve"`, `"sve2"`。x86-64 の `"avx2"`・`"avx512"` 版は実行時 CPUID で FMA3 も併せて検査し、`Math.fma` をハードウェア命令へ展開します。なお、引数または戻り値のシグネチャ自体に 256 ビットベクトル型が現れる関数には `@cpu` を付与できず `E1005` となるため、配列スライスを引数に取るカーネル関数へ `@cpu` を付与します）。詳細は[コントラクトと属性](../../expressions/contracts-and-attributes.md)を参照してください。
- **WebAssembly**: 既定の `wasm32` 出力ではスカラー命令列へ展開され、`--wasm-feature simd128` を明示したビルドでのみ WebAssembly `v128` 命令が出力されます（`relaxed-simd` は使用しません）。
- **マスクの縮約とビットマスク**: `Simd.all`・`Simd.any` は LLVM のベクトル縮約（`@llvm.vector.reduce.and`・`@llvm.vector.reduce.or`）1 回へ展開され、AArch64 では水平縮約命令、x86-64 では `pmovmskb` と比較、`simd128` の WebAssembly では `v128.any_true` などになります（`simd128` の `mask8x32` は LLVM バックエンドの 256-bit 比較結合不具合を回避するため、`<32 x i8>` へ符号拡張して 16 レーンずつ `@llvm.wasm.alltrue.v16i8`・`@llvm.wasm.anytrue.v16i8` で縮約し結合します。x86-64 では `mask8x32` の境界を挟む関数や `Simd.any` / `Simd.all` も `@cpu ["avx2" | "avx512"]` 版ごとにクローンされます）。`Simd.to_bitmask` は `bitcast <L x i1> to iL` へ展開され、x86-64 では `pmovmskb`・`movmskps` など、`simd128` の WebAssembly では `i8x16.bitmask` など、AArch64 では定数の重みとの `and` と `addp`／`addv` による数命令、`simd128` のない WebAssembly ではレーンごとのスカラー比較とシフトになります（`simd128` の `mask8x32` は、LLVM の WebAssembly バックエンドが 2 つの半分を逆順に結合する不具合を避けるため、半分ずつ `i8x16.bitmask` で求めて結合します）。
- **整数飽和・最小最大・シャッフル・連結シフトの命令選択**: `saturating_add` / `saturating_sub` は `@llvm.{s,u}{add,sub}.sat`、`min` / `max` は `@llvm.{s,u}{min,max}`、`reduce_min` / `reduce_max` は `@llvm.vector.reduce.{s,u}{min,max}` へ単一展開されます。`Simd.swizzle` は AArch64 で NEON `tbl.16b` 1 命令、WebAssembly `simd128` で `i8x16.swizzle` 1 命令、x86-64 の `@cpu ["sse4.2" | "avx2" | "avx512"]` 版および `--cpu native`（SSSE3 対応機）で飽和加算 `@llvm.uadd.sat(indices, 112)` + `pshufb` の 2 命令へローワリングされます。`Simd.swizzle_lanes16` は x86-64 AVX2/AVX-512 版で `vpaddusb ymm` + `vpshufb ymm` の 2 命令、AArch64 と WebAssembly `simd128` で上下 16B ごとの `tbl.16b` / `i8x16.swizzle` × 2 命令になります。`Simd.alignr` は連続マスクの `shufflevector` 1 命令へ展開され、AArch64 `ext`、x86 `palignr` / `vpalignr`、WebAssembly `i8x16.shuffle` が選択されます。

## 関連項目

- [コントラクトと属性](../../expressions/contracts-and-attributes.md)
- [コンパイラオプション](../../compiler/options.md)
- [WebAssembly](../../compiler/webassembly.md)
- [Math](math.md)
- [Matrix](matrix.md)
- [Parallel](../sync/parallel.md)
- [標準ライブラリの設計規約](../conventions.md)

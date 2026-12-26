# Checksum

`Checksum` は、アーカイブ・画像・ネットワークプロトコル・ストレージフォーマットで広く使われる **IEEE 802.3 CRC-32**（gzip・PNG・ZIP・Ethernet）、**Castagnoli CRC-32C**（iSCSI・RocksDB・Parquet・ext4）、および **RFC 1950 Adler-32**（zlib）を、CPU ハードウェアアクセラレーションと全ターゲット共通の決定論的ポータブル経路で計算するオプトイン標準モジュールです。

圧縮・伸長やフレーミング処理でスカラーのテーブル参照ループを手書きするとチェックサム計算がスループットのボトルネックになりますが、`Checksum` モジュールは各ターゲットのキャリーなし乗算命令・ハードウェア CRC 命令・SIMD ベクトル積和命令を活用しつつ、全環境で 1 ビットの差もない同一の `i32u` 値をヒープ確保 **0 回**・トラップ **0 回**で返します。`Checksum` は名前を参照したプログラムにのみ読み込まれる予約標準モジュール（`std/Checksum.tz`）であり、同名のユーザーモジュールは `E1011` となります。

## 要点

- IEEE 802.3 CRC-32 向けの **3 関数**（`crc32`・`crc32_update`・`crc32_combine`）、Castagnoli CRC-32C 向けの **2 関数**（`crc32c`・`crc32c_update`）、RFC 1950 Adler-32 向けの **2 関数**（`adler32`・`adler32_update`）の計 **7 公開関数**を提供します。
- 全 7 関数が `pure def` であり、静的に `@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` を満たします（外部パッケージ権限は不要です）。
- ワンショット計算と任意のチャンク境界でのストリーミング更新（`*_update`）に対応し、さらに `Checksum.crc32_combine` により元データを再走査せず $O(\log \text{len2})$ で 2 つの CRC-32 値を合成できます。
- バイトスライスを読む全 6 関数は[標準ライブラリの設計規約](../conventions.md)に従い、読み取り対象の `data: ref [ubyte]` を**最後の引数**に取ります。
- x86-64（`pclmulqdq` / `vpclmulqdq`・SSE4.2 `crc32q`・AVX2/SSE4.2 ベクトル積和）、AArch64（ARMv8 `pmull`・`crc32x`/`crc32cx`・NEON ベクトル積和）、WebAssembly（`simd128` ベクトル Adler-32・Slice-by-8 テーブル）およびスカラーフォールバックの全経路・最適化レベル（`-O0` / `-O3`）で、ビット単位で完全に同一の `i32u` 結果を生成します。

## 基本的な使い方

バイト列リテラル `"..."B`（`[ubyte]`）、`Vec.as_slice`、または `Utf8String.as_bytes` をそのまま渡して 32 ビット符号なし整数（`i32u`）のチェックサムを取得します。標準テストベクタ `"123456789"B` に対する値は、IEEE CRC-32 が `0xCBF43926i32u`、Castagnoli CRC-32C が `0xE3069283i32u`、Adler-32 が `0x091E01DEi32u` です（空スライス `""B` に対してはそれぞれ初期値の `0i32u`、`0i32u`、`1i32u` を返します）。

```tsuzuri run=crc32=cbf43926%20crc32c=e3069283%20adler32=091e01de%20empty=0,0,1
let payload = "123456789"B
let empty = ""B
let c32 = Checksum.crc32 (ref payload)
let c32c = Checksum.crc32c (ref payload)
let adler = Checksum.adler32 (ref payload)
let e32 = Checksum.crc32 (ref empty)
let e32c = Checksum.crc32c (ref empty)
let eadler = Checksum.adler32 (ref empty)
$"crc32={c32:0>8x} crc32c={c32c:0>8x} adler32={adler:0>8x} empty={e32},{e32c},{eadler}"
```

## 引数の順序

[引数の順序](../conventions.md)の原則に従い、バイトスライスを読み取る 6 関数はすべて対象の **`data: ref [ubyte]` を最後の引数**に置きます。

- ワンショット計算: `Checksum.crc32 data`、`Checksum.crc32c data`、`Checksum.adler32 data`
- ストリーミング更新: `Checksum.crc32_update crc data`、`Checksum.crc32c_update crc data`、`Checksum.adler32_update adler data`（逆順の呼び出しは型不一致 `E1003` となります）
- チェックサム合成: `Checksum.crc32_combine crc1 crc2 len2` はバイトスライスを受け取らない純粋な数値関数であり、バイト列の連結 `(a ++ b)` および数式のオペランド順に合わせて前半の `crc1`・後半の `crc2`・後半のバイト長 `len2` の順に受け取ります。

対象スライスが最後の引数にあるため、`chunk |> Checksum.crc32_update state` のようにパイプライン演算子 `|>` でチャンクを流し込めます。

```tsuzuri run=cbf43926%20e3069283%20091e01de
let head = "1234"B
let tail = "56789"B
let c32 = ref tail |> Checksum.crc32_update (Checksum.crc32 (ref head))
let c32c = ref tail |> Checksum.crc32c_update (Checksum.crc32c (ref head))
let adler = ref tail |> Checksum.adler32_update (Checksum.adler32 (ref head))
$"{c32:0>8x} {c32c:0>8x} {adler:0>8x}"
```

## ストリーミング更新と並列合成（`crc32_combine`）

### チャンク分割更新（`*_update`）

ストリーム読み込みやリングバッファ処理では、前回の戻り値を次の `*_update` の第 1 引数へ渡して逐次更新します。初期値は `crc32_update`・`crc32c_update` が **`0i32u`**、`adler32_update` が **`1i32u`** です。任意のチャンクサイズ（1 バイト単位や非整列スライスを含む）で分割しても、連結したバイト列を一括計算した結果と常に一致します。

### 再走査なしの CRC-32 合成（`Checksum.crc32_combine`）

並列圧縮やシャード分割出力では、各ブロック `a`・`b` の CRC-32 を独立に計算した後、`Checksum.crc32_combine crc1 crc2 len2`（`len2` は後半ブロック `b` のバイト長）で連結全体 `a ++ b` の CRC-32 を $O(\log \text{len2})$ 時間で求められます。元のバイト列 `a`・`b` を再走査する必要はなく、`len2 <= 0` のときは `crc1` をそのまま返します。内部では $\mathbb{F}_2[x]/(P(x))$ 上のレジスタ多項式べき乗ループのみで計算し、ヒープ確保もルックアップテーブル参照も行いません。

```tsuzuri run=combined=cbf43926%20match=true%20zero_len=true
let part1 = "1234"B
let part2 = "56789"B
let full = "123456789"B

let c1 = Checksum.crc32 (ref part1)
let c2 = Checksum.crc32 (ref part2)
let combined = Checksum.crc32_combine c1 c2 part2.length
let expected = Checksum.crc32 (ref full)
let zero_len = Checksum.crc32_combine c1 0xDEADBEEFi32u 0 == c1
$"combined={combined:0>8x} match={combined == expected} zero_len={zero_len}"
```

## ハードウェアアクセラレーションと可搬フォールバック

ネイティブ実行時はランタイムの CPU 機能ディスパッチ（`src/runtime/cpu.c`）によりホスト CPU が備える高速命令を自動選択し、非対応環境や WebAssembly では決定論的なポータブル実装へフォールバックします。

| ターゲット | CRC-32 / CRC-32C 経路 | Adler-32 経路 |
| --- | --- | --- |
| **x86-64**（`linux-x64`・`win32-x64`） | CPUID 判定による `pclmulqdq` / VEX `vpclmulqdq` 4 レーン 64 バイトフォールディング＋SSE4.2 `crc32q`（非対応時は Slice-by-8） | AVX-512 / AVX2 / SSE4.2 ベクトル積和（`5552` バイト単位の `65521` 剰余＋スカラー端数処理） |
| **AArch64**（`darwin-arm64`・`linux-arm64`・`win32-arm64`） | Apple Silicon 標準および実行時 HWCAP / OS 判定による ARMv8 `pmull` 64 バイトフォールディング＋`crc32x` / `crc32cx`（非対応時は Slice-by-8） | NEON 16 バイトベクトル積和＋スカラー端数処理 |
| **WebAssembly**（`--wasm-feature simd128`） | ポータブル Slice-by-8 テーブル実装 | 16 バイト `v128` SIMD ベクトル積和＋スカラー端数処理 |
| **ポータブル経路**（標準 WASM・`--emit object`・`TSUZURI_CPU_FORCE=baseline`） | ポータブル Slice-by-8 テーブル実装 | `5552` バイトブロック剰余のスカラー実装 |

- **完全な決定論的一致**: すべての経路が厳密な整数・多項式演算のみで構成されており、ハードウェア経路とポータブル経路、5 ネイティブホストと WebAssembly（`wasm32` / `wasm64`）、最適化レベル `-O0` と `-O3`、バッファの先頭アライメント、チャンク分割単位のすべてで **1 ビットの差もなく同一の `i32u` 値**を返します。環境変数 `TSUZURI_CPU_FORCE=baseline` を指定すると同一ホスト上でポータブル経路を強制実行して差分検証を行えます（利用不能または未知のバリアント名を明示した場合は起動時エラーとなります）。
- **効果・属性・`const def` との関係**: 全 7 関数は `pure def` であり、`@no_alloc`・`@no_copy`・`@no_trap`・`@terminates` の関数から直接呼び出せます。なお、借用スライス `ref [ubyte]` やランタイムプリミティブ（`std/Checksum.tz` 専用の `Checksum.__crc32_update`・`Checksum.__crc32c_update`・`Checksum.__adler32_update`、外部からの直接呼び出しは `E1022`）を用いる `pure def` であるため、コンパイル時定数評価（`const` / `const def`）内での呼び出しは対象外です（`E1026`）。

```tsuzuri run=true
@no_alloc @no_copy @no_trap @terminates
pure def frame_digest :: ref [ubyte] -> ref [ubyte] -> (i32u * i32u * i32u)
fn frame_digest header body =
    let crc = Checksum.crc32_combine (Checksum.crc32 header) (Checksum.crc32 body) body.length
    let crc_c = Checksum.crc32c_update (Checksum.crc32c header) body
    let adler = Checksum.adler32_update (Checksum.adler32 header) body
    (crc, crc_c, adler)

let h = "1234"B
let b = "56789"B
frame_digest (ref h) (ref b) == (0xCBF43926i32u, 0xE3069283i32u, 0x091E01DEi32u)
```

### ゼロ確保の検証（`Alloc` テスト）

ワンショット計算・ストリーミング更新・`crc32_combine` のいずれも、実行時にヒープ確保を 1 回も発生させないことを [`Alloc`](../testing/alloc.md) で検証できます。

```tsuzuri project=checksum_zero_alloc file=ZeroAllocTest.tz
test "Checksum の全 7 関数はヒープ確保 0 回で動作する" =
    let a = "1234"B
    let b = "56789"B
    let full = "123456789"B
    let start = Alloc.snapshot ()

    let c1 = Checksum.crc32 (ref a)
    let c2 = Checksum.crc32_update c1 (ref b)
    let c_comb = Checksum.crc32_combine c1 (Checksum.crc32 (ref b)) b.length
    let cc = Checksum.crc32c_update (Checksum.crc32c (ref a)) (ref b)
    let ad = Checksum.adler32_update (Checksum.adler32 (ref a)) (ref b)
    let used = Alloc.since start

    Test.is_true (
        used.allocs == 0 && used.reallocs == 0 && used.frees == 0 && used.bytes == 0
        && c2 == Checksum.crc32 (ref full)
        && c_comb == 0xCBF43926i32u
        && cc == 0xE3069283i32u
        && ad == 0x091E01DEi32u
    )
```

## API リファレンス（全 7 関数）

| 関数 | 型シグネチャ | 計算量 | 説明 |
| --- | --- | --- | --- |
| `Checksum.crc32` | `ref [ubyte] -> i32u` | $O(n)$ | IEEE 802.3 CRC-32（反射多項式 `0xEDB88320`、初期値 `0i32u`、前後反転込み）を計算する |
| `Checksum.crc32_update` | `own i32u -> ref [ubyte] -> i32u` | $O(n)$ | 実行中の IEEE 802.3 CRC-32 値 `crc`（初期値 `0i32u`）を `data` で更新する |
| `Checksum.crc32_combine` | `own i32u -> own i32u -> own i64 -> i32u` | $O(\log n)$ | `crc1 = crc32 a`・`crc2 = crc32 b`・`len2 = b.length` から `crc32 (a ++ b)` を合成する（`len2 <= 0` は `crc1`） |
| `Checksum.crc32c` | `ref [ubyte] -> i32u` | $O(n)$ | Castagnoli CRC-32C（反射多項式 `0x82F63B78`、初期値 `0i32u`、前後反転込み）を計算する |
| `Checksum.crc32c_update` | `own i32u -> ref [ubyte] -> i32u` | $O(n)$ | 実行中の Castagnoli CRC-32C 値 `crc`（初期値 `0i32u`）を `data` で更新する |
| `Checksum.adler32` | `ref [ubyte] -> i32u` | $O(n)$ | RFC 1950 Adler-32（法 `65521`、初期値 `1i32u`）を計算する |
| `Checksum.adler32_update` | `own i32u -> ref [ubyte] -> i32u` | $O(n)$ | 実行中の RFC 1950 Adler-32 値 `adler`（初期値 `1i32u`）を `data` で更新する |

## 関連項目

- [Bytes](./bytes.md)
- [ByteWriter](./byte-writer.md)
- [Simd](../numeric/simd.md)
- [Int](../numeric/int.md)
- [Alloc](../testing/alloc.md)
- [標準ライブラリの設計規約](../conventions.md)

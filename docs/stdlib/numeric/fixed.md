# Fixed

`Fixed` は、コンパイル時定数スケール `S` を型パラメータに持つ正確な 10 進固定小数点型 `fix64<S>` および `fix128<S>` に対する変換・スケール変更・丸め・検査付き/飽和/折り返し算術を提供する標準モジュールです。公開関数はいずれもコンパイラ組み込みとして定義されており、`fix64<S>` / `fix128<S>` と整数スカラー（`i64` / `i128`）の乗除算インスタンスも `std/Fixed.tz` で提供されます。

型リテラルや基本的な数値型の仕様については、[プリミティブ型](../../types/primitive-types.md)および[数値リテラル](../../syntax/literals.md)を参照してください。

## 要点

- `fix64<S>` は 64 ビット符号付き整数、`fix128<S>` は 128 ビット符号付き整数を内部表現とし、実数値 `raw * 10^(-S)` を厳密に保持します。
- 通常の `+`・`-`・`*`・`/` はオーバーフローやゼロ除算時にトラップします。明示的な丸めモード（`mul_trunc`・`div_trunc`・`rescale_round_even`・`rescale_trunc`）や検査付き（`checked_*`）・飽和（`saturating_*`）・折り返し（`wrapping_*`）関数を使い分けられます。
- 金融計算や課金・会計処理など、2 進浮動小数点（`f64`）の丸め誤差を避けたい用途に適しています。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)の数値モジュール規則に従い、2 項算術・比較関数（`checked_add`・`min`・`max` 等）は数式どおりのオペランド順を取り、単項関数（`to_raw`・`abs`・`floor`・`ceil`・`trunc`・`round`・`round_even`・`rescale_*`）は対象の固定小数点値を引数に取ります。

## 基本的な使い方

```tsuzuri run=1250%3A1250%3A2%3Atrue
let price: fix64<2> = Fixed.from_raw 1250i64
let raw = Fixed.to_raw price
let scale = Fixed.scale price
let doubled = price * 2i64
let ok = Fixed.to_raw doubled == 2500i64 && Fixed.to_raw (Fixed.round_even price) == 1200i64
$"{raw}:{Fixed.to_raw price}:{scale}:{ok}"
```

## 公開関数一覧

### 生表現・スケール変換・厳密/切捨て乗除算

| 関数 | 説明 |
| --- | --- |
| `Fixed.from_raw` | 内部の整数表現（`i64` / `i128`）から `fix64<S>` / `fix128<S>` を構築 |
| `Fixed.to_raw` | 固定小数点値から内部の整数表現（`i64` / `i128`）を取得 |
| `Fixed.scale` | 型パラメータ `S`（小数点以下の桁数）を `i64` で取得 |
| `Fixed.mul_exact` | 端数が発生しない場合のみ乗算結果を `Maybe` で返す |
| `Fixed.div_exact` | 端数が発生しない場合のみ除算結果を `Maybe` で返す |
| `Fixed.mul_trunc` | 0 方向への切捨てによる乗算 |
| `Fixed.div_trunc` | 0 方向への切捨てによる除算 |
| `Fixed.rescale_exact` | 精度を失わずに別スケールへ変換（端数やオーバーフロー時は `Maybe.None`） |
| `Fixed.rescale_round_even` | 銀行家丸め（最近接偶数丸め）で別スケールへ変換 |
| `Fixed.rescale_trunc` | 0 方向への切捨てで別スケールへ変換 |

### 検査付き・飽和・折り返し算術

| 関数 | 説明 |
| --- | --- |
| `Fixed.checked_add` / `Fixed.checked_sub` | オーバーフロー時に `Maybe.None` を返す加減算 |
| `Fixed.checked_mul` / `Fixed.checked_div` | オーバーフロー・ゼロ除算時に `Maybe.None` を返す乗除算 |
| `Fixed.checked_neg` | 最小値の符号反転オーバーフロー時に `Maybe.None` を返す単項負号 |
| `Fixed.saturating_add` / `Fixed.saturating_sub` / `Fixed.saturating_mul` | 表現範囲の上下限で飽和する加減乗算 |
| `Fixed.wrapping_add` / `Fixed.wrapping_sub` | 2 の補数で折り返す加減算 |

### 絶対値・クランプ・整数丸め

| 関数 | 説明 |
| --- | --- |
| `Fixed.abs` | 絶対値を返す（最小値ではトラップ） |
| `Fixed.min` / `Fixed.max` / `Fixed.clamp` | 2 値の最小・最大および区間 `[low, high]` へのクランプ |
| `Fixed.floor` / `Fixed.ceil` / `Fixed.trunc` | $-\infty$ 方向・$+\infty$ 方向・0 方向の整数丸め |
| `Fixed.round` / `Fixed.round_even` | 半整数を 0 から離れる方向へ丸める `round` と最近接偶数丸め `round_even` |

## 関連項目

- [Rational](rational.md)
- [Int](int.md)
- [BigInt](bigint.md)
- [プリミティブ型](../../types/primitive-types.md)
- [標準ライブラリの設計規約](../conventions.md)

# Rational

`Rational` は、既約分数として厳密に有理数を表現する固定幅有理数型 `r64`（32 ビット分子・分母）および `r128`（64 ビット分子・分母）の生成・成分取得・丸め・検査付き算術・浮動小数点近似を提供する標準モジュールです。公開関数はいずれもコンパイラ組み込みとして定義されており、`r64` / `r128` と整数スカラー（`i64` / `i128`）の四則演算インスタンスも `std/Rational.tz` で提供されます。

数値型全体の位置づけについては、[プリミティブ型](../../types/primitive-types.md)および[Fixed](fixed.md)を参照してください。

## 要点

- `r64`・`r128` は常に分母が正かつ既約（$\gcd(|\text{num}|, \text{den}) = 1$）の正規形で保持されます。
- ゼロ分母や整数幅オーバーフロー時は `Rational.make`・四則演算がトラップし、`Rational.checked_make`・`Rational.checked_reciprocal`・`Rational.checked_add` / `checked_sub` / `checked_mul` / `checked_div` は `Maybe.None` を返します。
- `Rational.approximate` により、浮動小数点数から分母上限付きの最良有理近似（連分数展開）を得ることができます。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)の数値モジュール規則に従い、`make`・`checked_make` は `(分子, 分母)` の順、2 項算術（`checked_add` 等）は数式どおりのオペランド順、単項変換（`num`・`den`・`to_pair`・`reciprocal`・`abs`・`floor` 等）は対象の有理数を引数に取ります。

## 基本的な使い方

```tsuzuri run=5%2F6%3A1%3A2%3Atrue
let half: r64 = Rational.make 2i64 4i64
let third: r64 = Rational.make 1i64 3i64
let sum = half + third
let (n, d) = Rational.to_pair half
let zero_ok = Maybe.is_none (ref (Rational.checked_make 1i64 0i64))
$"{Rational.num sum}/{Rational.den sum}:{n}:{d}:{zero_ok}"
```

## 公開関数一覧

### 生成・成分取得・逆数・累乗・近似

| 関数 | 説明 |
| --- | --- |
| `Rational.make` | 分子と分母から既約有理数を生成（分母 0 やオーバーフローでトラップ） |
| `Rational.checked_make` | 分子と分母から既約有理数を生成（分母 0 やオーバーフロー時は `Maybe.None`） |
| `Rational.num` / `Rational.den` | 既約表現の分子・正の分母を取得 |
| `Rational.to_pair` | `(分子, 分母)` のタプルを取得 |
| `Rational.reciprocal` | 逆数を返す（0 の逆数やオーバーフローでトラップ） |
| `Rational.checked_reciprocal` | 逆数を返す（0 やオーバーフロー時は `Maybe.None`） |
| `Rational.abs` | 絶対値を返す |
| `Rational.powi` | 整数乗を計算 |
| `Rational.approximate` | 浮動小数点値を指定した分母上限以内の有理数へ最良近似 |

### 検査付き四則演算・整数丸め

| 関数 | 説明 |
| --- | --- |
| `Rational.checked_add` / `Rational.checked_sub` | オーバーフロー時に `Maybe.None` を返す加減算 |
| `Rational.checked_mul` / `Rational.checked_div` | オーバーフロー・ゼロ除算時に `Maybe.None` を返す乗除算 |
| `Rational.floor` / `Rational.ceil` / `Rational.trunc` | $-\infty$ 方向・$+\infty$ 方向・0 方向の整数丸め |
| `Rational.round` / `Rational.round_even` | 半整数を 0 から離れる方向へ丸める `round` と最近接偶数丸め `round_even` |

## 関連項目

- [Fixed](fixed.md)
- [Int](int.md)
- [BigInt](bigint.md)
- [プリミティブ型](../../types/primitive-types.md)
- [標準ライブラリの設計規約](../conventions.md)

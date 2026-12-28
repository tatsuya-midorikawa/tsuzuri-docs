# Random

`Random` は、OS カーネルのエントロピー源から取得する暗号論的乱数（`IO` アクション）と、明示シードから決定論的に乱数列を生成する純粋な擬似乱数生成器を提供する標準モジュールです。純粋な擬似乱数生成器として、32 ビット出力の軽量生成器 `Random.Pcg`（PCG-XSH-RR 64/32）と、64 ビット出力・シード列 `Random.SeedSequence` による独立ストリーム分岐・15 種類のスカラー確率分布サンプリングを備える `Random.Pcg64`（PCG-XSL-RR 128/64）の 2 系統を提供します。暗黙のグローバル乱数状態は一切存在しません。

OS エントロピーを参照する関数（`Random.bytes`・`Random.next_u64`・`Random.pcg64_from_os`）にはパッケージ権限 `random` が必要です。一方、シードを明示して初期化する関数（`Random.pcg`・`Random.pcg64`・`Random.seed_sequence`）および生成器を進める全関数・確率分布関数には権限は不要であり、`pure def` 内や既定の `wasm32` / `wasm64` でもそのまま利用できます。

多次元テンソルの一括乱数生成、多変量分布（ディリクレ分布・多変量正規分布）、およびシャッフル・重み付き抽出については opt-in モジュール [`RandomTensor`](../numeric/random-tensor.md) を参照してください。

## 要点

- 暗号鍵・認証トークン・予測不能な初期シードの取得には OS エントロピー乱数 `Random.bytes` / `Random.next_u64` を使用します。
- 数値シミュレーション・統計モデリング・機械学習の重み初期化には 128 ビット状態の `Random.Pcg64` を使用します（`Random.pcg64 seed` で構築し、`pcg64_*` 系関数で進めます）。
- 生成器（`Pcg` および `Pcg64`）は不変・オペークな `Copy` 値です。各呼び出しは `(生成値 * 次の生成器状態)` のタプルを返すため、ループ等では返却された次の生成器を引き継ぎます（同一の生成器値を再度渡すと同一の出力が得られます）。
- 同一シードと同一呼び出し列からは、ネイティブ 5 環境と WebAssembly、`-O0` と `-O3` のすべてでビット単位で同一の乱数列・標本が得られます。
- 複数の並列タスク（`tzroutine` や `Parallel.*`）へ独立な乱数ストリームを配布する際は、`Random.seed_sequence_spawn` で分岐させた子シード列から各タスクの `Pcg64` を初期化します。
- 不正な分布パラメータ（負の標準偏差、`[0, 1]` 範囲外の確率、`NaN` 等）は乱数消費前に即座にトラップします。
- `Random.bytes` の要求バイト数が負または $2^{30}$（1 GiB）を超える場合は `Os.ErrorKind.InvalidInput` が返ります。

## OS エントロピー乱数

`Random.bytes count` は OS の暗号論的擬似乱数生成器（CSPRNG）から `count` バイトを取得します（`count == 0` は空配列 `Ok []` で成功します）。`Random.next_u64 ()` は 8 バイトを取得してリトルエンディアンの `i64u` に変換します。

```tsuzuri run=0%0A16%0Ainvalid%20input%0Aok
def main :: unit -> i32 = \() ->
    let! empty = Random.bytes 0
    do! IO.puts (match empty with
        | Result.Ok data -> $"{data.length}"
        | Result.Error error -> Os.message error)
    let! key = Random.bytes 16
    do! IO.puts (match key with
        | Result.Ok data -> $"{data.length}"
        | Result.Error error -> Os.message error)
    let! negative = Random.bytes (-1)
    do! IO.puts (match negative with
        | Result.Ok _ -> "unexpected"
        | Result.Error error -> Os.message error)
    let! word = Random.next_u64 ()
    do! IO.puts (if Result.is_ok (ref word) then "ok" else "failed")
    0
```

## 決定論的擬似乱数生成器 `Random.Pcg`

`Random.pcg seed sequence` はリファレンス実装 `pcg-c-basic` の `pcg32_srandom_r` とビット単位で互換な PCG-XSH-RR 64/32 生成器を初期化します。ストリーム番号 `sequence` は内部で `(sequence <<< 1) | 1` として奇数増分に変換されるため、どの `sequence` を渡しても完全周期が保証されます。内部フィールドはオペーク（`E1022`）です。

```mermaid
flowchart LR
    init["Random.pcg seed sequence"] --> g0["Pcg (step 0)"]
    g0 --> next1["Random.pcg_next_u32"]
    next1 --> out1["(value1, g1)"]
    out1 --> next2["Random.pcg_next_u32 g1"]
    next2 --> out2["(value2, g2)"]
```

同じ `Pcg` 値を再度渡すとまったく同じ値が得られます。ループ内で乱数列を進める場合は `let mut rng = ...` に返却された次の `Pcg` を再代入します。`pcg_next_u64` は `pcg_next_u32` を 2 回進め、1 回目を上位 32 ビット、2 回目を下位 32 ビットに結合します。

```tsuzuri run=2707161783%202068313097%0Atrue%0A11627171325034361865
pure def two_u32 :: i64u -> i64u -> (i32u * i32u)
fn two_u32 seed seq =
    let rng0 = Random.pcg seed seq
    let (first, rng1) = Random.pcg_next_u32 rng0
    let (second, _) = Random.pcg_next_u32 rng1
    (first, second)

def main :: unit -> i32 = \() ->
    let (a, b) = two_u32 42i64u 54i64u
    do! IO.puts $"{a} {b}"
    let same = Random.pcg 42i64u 54i64u
    let (x, _) = Random.pcg_next_u32 same
    let (y, _) = Random.pcg_next_u32 same
    do! IO.puts $"{x == y}"
    let (wide, _) = Random.pcg_next_u64 (Random.pcg 42i64u 54i64u)
    do! IO.puts $"{wide}"
    0
```

> **補足**: `Random.Pcg` と `Random.Pcg64` は統計的品質と再現性を目的とした非暗号論的擬似乱数生成器です。セキュリティ用途には必ず `Random.bytes` または `Random.next_u64` を使用してください。

## 64 ビット擬似乱数生成器 `Random.Pcg64`

`Random.pcg64 seed` は、128 ビット状態・64 ビット出力・周期 $2^{128}$ を持つ PCG-XSL-RR 128/64 生成器を単一の `i64u` シードから構築します。基本の一様出力関数は以下の 3 つです。

- **`Random.pcg64_next_u64`**: 64 ビット符号なし整数 `i64u` を返します。
- **`Random.pcg64_next_f64`**: 半開区間 `[0.0, 1.0)` の一様実数 `f64` を返します。64 ビット出力の上位 53 ビットに $2^{-53}$ を乗じるため、常に $2^{-53}$ 刻みの倍精度浮動小数点数となり、`1.0` ちょうどが返ることはありません。
- **`Random.pcg64_next_i64_range low high`**: 半開区間 `[low, high)` の一様整数 `i64` を返します。Lemire の乗算棄却法を採用しており、剰余演算によるモジュロバイアスが発生しません（`low >= high` はトラップ。区間幅は最大 $2^{64} - 1$ まで対応）。

```tsuzuri run=14276969152011380360%208095878257575067585%0A0.7739560485559633%0A5
def main :: unit -> i32 = \() ->
    let rng = Random.pcg64 42i64u
    let (first, rng1) = Random.pcg64_next_u64 rng
    let (second, _) = Random.pcg64_next_u64 rng1
    do! IO.puts $"{first} {second}"
    let (unit, _) = Random.pcg64_next_f64 rng
    do! IO.puts $"{unit}"
    let (die, _) = Random.pcg64_next_i64_range 1 7 rng
    do! IO.puts $"{die}"
    0
```

エントロピーのミキシング手順は NumPy の `SeedSequence`、初期状態の設定は NumPy の `PCG64` と同一のアルゴリズムを採用しています。そのため、同一シードを与えた `pcg64_next_u64` の出力列は `numpy.random.PCG64(seed).random_raw()` と、`pcg64_next_f64` の出力列は `numpy.random.Generator(PCG64(seed)).random()` と厳密に一致します（上例の数値は NumPy 2.5.1 の出力と一致します）。なお、NumPy とビット一致するのは基底乱数列のみであり、後述する[確率分布](#確率分布)のサンプリングアルゴリズムは独自実装のため標本値自体は一致しません。

実行ごとに異なる乱数列が必要な場合は、OS の CSPRNG から 32 バイトのエントロピーを取得して初期化する `Random.pcg64_from_os ()`（要 `random` 権限）を使用します。

```tsuzuri run=true
def main :: unit -> i32 = \() ->
    let! seeded = Random.pcg64_from_os ()
    do! IO.puts (match seeded with
        | Result.Ok rng ->
            let (unit, _) = Random.pcg64_next_f64 rng
            $"{unit >= 0.0 && unit < 1.0}"
        | Result.Error error -> Os.message error)
    0
```

## シード列 `Random.SeedSequence` と独立ストリームの分岐

`Random.seed_sequence [a, b, ...]` は任意長の `i64u` 配列をミキシングしてシード列 `Random.SeedSequence` を構築します（空配列 `[]` は `[0i64u]` と同等に扱われます）。`Random.pcg64_from_seed (ref sequence)` によって生成器へ変換でき、`Random.pcg64 seed` は `Random.pcg64_from_seed (Random.seed_sequence [seed])` の糖衣構文です。

`Random.seed_sequence_spawn count sequence` は、`count` 個の独立な子シード列と、次回以降の分岐カウンタを進めた親シード列の組 `([SeedSequence] * SeedSequence)` を返します。子ストリーム同士、親子間、および孫ストリームは統計的に独立となり、更新後の親から再度 `seed_sequence_spawn` を呼んでも以前の子と衝突することはありません（`count < 0` はトラップ。`SeedSequence` は内部配列を所有するため非 `Copy` 型です）。

```mermaid
flowchart TD
    seq["Random.seed_sequence [2026]"] --> spawn["Random.seed_sequence_spawn 3"]
    spawn --> c0["children[0]"] --> g0["Random.pcg64_from_seed → タスク 0"]
    spawn --> c1["children[1]"] --> g1["Random.pcg64_from_seed → タスク 1"]
    spawn --> c2["children[2]"] --> g2["Random.pcg64_from_seed → タスク 2"]
    spawn --> parent["更新後の親（次回の spawn に引き継ぐ）"]
```

```tsuzuri run=12368030237656201616%0A7059406205449988773%2012379846323123809911%2010161282174720015102%0Atrue
def first_output :: ref Random.SeedSequence -> i64u
fn first_output sequence =
    let (value, _) = Random.pcg64_next_u64 (Random.pcg64_from_seed sequence)
    value

def main :: unit -> i32 = \() ->
    let combined = Random.seed_sequence [1i64u, 2i64u, 3i64u]
    do! IO.puts $"{first_output (ref combined)}"
    let (children, parent) = Random.seed_sequence_spawn 3 (Random.seed_sequence [2026i64u])
    do! IO.puts $"{first_output (ref children[0])} {first_output (ref children[1])} {first_output (ref children[2])}"
    let (later, _) = Random.seed_sequence_spawn 1 parent
    do! IO.puts $"{first_output (ref later[0]) != first_output (ref children[0])}"
    0
```

## 確率分布

各確率分布関数は分布パラメータに続けて末尾引数に `own Random.Pcg64` を取り、`(標本値 * 次の生成器)` を返します。連続分布は `f64`、`pcg64_bernoulli` は `bool`、その他の離散分布は `i64` を返します。

| 関数 | 対象分布 | 採用アルゴリズム |
| --- | --- | --- |
| `pcg64_uniform low high` | 半開区間 `[low, high)` の連続一様分布 | 線形変換 `low + (high - low) * u` |
| `pcg64_standard_normal` | 標準正規分布 $\mathcal{N}(0, 1)$ | Leva の一様比法（ルックアップテーブル不要、対数評価は約 80 回に 1 回） |
| `pcg64_normal loc scale` | 正規分布 $\mathcal{N}(\text{loc}, \text{scale}^2)$ | アフィン変換 `loc + scale * z` |
| `pcg64_exponential scale` | 平均 `scale` の指数分布 | 逆関数法 `-scale * log (1 - u)` |
| `pcg64_gamma shape scale` | 形状 `shape`・尺度 `scale` のガンマ分布（平均 `shape * scale`） | Marsaglia–Tsang 法（`shape < 1` は `shape + 1` の標本に $u^{1/\text{shape}}$ を乗算） |
| `pcg64_beta a b` | `[0, 1]` 上のベータ分布（平均 `a / (a + b)`） | `a <= 1` かつ `b <= 1` では Jöhnk 法、それ以外は独立な 2 つのガンマ変量の比 |
| `pcg64_chisquare df` | 自由度 `df` のカイ二乗分布 | 形状 `df / 2`・尺度 `2` のガンマ分布へ帰着 |
| `pcg64_laplace loc scale` | ラプラス分布（分散 $2 \cdot \text{scale}^2$） | 逆関数法 |
| `pcg64_lognormal mean sigma` | 対数正規分布 | `exp (pcg64_normal mean sigma)` |
| `pcg64_standard_t df` | 自由度 `df` のスチューデントの $t$ 分布 | $\sqrt{\text{df}/2} \cdot z / \sqrt{g}$（$g$ は形状 `df / 2` のガンマ変量） |
| `pcg64_f_dist dfnum dfden` | 自由度 `(dfnum, dfden)` の $F$ 分布 | 自由度で正規化した独立な 2 つのカイ二乗変量の比 |
| `pcg64_bernoulli p` | 成功確率 `p` のベルヌーイ試行 | `u < p` |
| `pcg64_binomial n p` | 試行回数 `n`・成功確率 `p` の二項分布 | `n * min p (1 - p) <= 30` は逆関数法、それ以外は Kachitvichyanukul–Schmeiser の BTPE 法 |
| `pcg64_poisson lam` | 強度（平均）`lam` のポアソン分布 | `lam < 10` は一様乱数の乗積法、それ以外は Hörmann の変換棄却法（PTRS） |
| `pcg64_geometric p` | 初回成功までの試行回数（`1` 以上、平均 `1 / p`） | 逆関数法 `ceil (log (1 - u) / log (1 - p))` |

```tsuzuri run=9.729%203.912%201.506%200.418%0A404%203%208%20false
def round3 :: own f64 -> f64
fn round3 value = Math.round (value * 1000.0) / 1000.0

def main :: unit -> i32 = \() ->
    let rng = Random.pcg64 42i64u
    let (normal, rng1) = Random.pcg64_normal 10.0 2.0 rng
    let (waiting, rng2) = Random.pcg64_exponential 2.0 rng1
    let (shape, rng3) = Random.pcg64_gamma 2.5 1.5 rng2
    let (share, rng4) = Random.pcg64_beta 2.0 5.0 rng3
    do! IO.puts $"{round3 normal} {round3 waiting} {round3 shape} {round3 share}"
    let (successes, rng5) = Random.pcg64_binomial 1000 0.4 rng4
    let (events, rng6) = Random.pcg64_poisson 3.5 rng5
    let (trials, rng7) = Random.pcg64_geometric 0.2 rng6
    let (hit, _) = Random.pcg64_bernoulli 0.3 rng7
    do! IO.puts $"{successes} {events} {trials} {hit}"
    0
```

すべての確率分布関数は `pure def` であるため、モンテカルロ計算や統計シミュレーション全体も純粋関数として記述できます。

```tsuzuri run=10.021%0A4983
pure def mean_of_normals :: own i64 -> own Random.Pcg64 -> f64
fn mean_of_normals count generator =
    let mut state = generator
    let mut total = 0.0
    for _ in 0 ..< count do
        let (sample, next) = Random.pcg64_normal 10.0 2.0 state
        total = total + sample
        state = next
    total / (count as f64)

pure def heads :: own i64 -> own Random.Pcg64 -> i64
fn heads count generator =
    let mut state = generator
    let mut seen = 0
    for _ in 0 ..< count do
        let (hit, next) = Random.pcg64_bernoulli 0.5 state
        if hit then seen = seen + 1
        state = next
    seen

def main :: unit -> i32 = \() ->
    do! IO.puts $"{Math.round (mean_of_normals 10000 (Random.pcg64 7i64u) * 1000.0) / 1000.0}"
    do! IO.puts $"{heads 10000 (Random.pcg64 7i64u)}"
    0
```

### 分布パラメータの検証規則と数値境界

定義域外のパラメータは乱数を消費する前に `assert` 検査でトラップします（`assertion failed`）。不正入力から `NaN` が後続の計算へサイレントに伝播することはありません。

| パラメータ | 有効な値の範囲 |
| --- | --- |
| `loc`・`mean`（位置母数） | 有限の実数値 |
| `scale`・`sigma`（尺度母数） | `0.0` 以上の有限値（`0.0` は退化分布となり、たとえば `pcg64_normal loc 0.0` は確定値 `loc` を返す） |
| `shape`・`a`・`b`・`df`・`dfnum`・`dfden` | 正（`> 0.0`）の有限値 |
| `p`（成功確率） | `[0.0, 1.0]`（`pcg64_geometric` のみ `(0.0, 1.0]`） |
| `n`（試行回数） | `0` 以上の整数 |
| `lam`（ポアソン強度） | `[0.0, 9.223372006484771e18]`（超過時は標本が `i64` に収まらないため拒否） |
| `low`・`high`（区間端点） | `low < high`（`pcg64_uniform` では区間幅 `high - low` も有限であること） |

- `pcg64_uniform` では区間幅 `high - low` が `high` 近傍の `f64` の間隔（`ulp(high)`）に近いほど、浮動小数点加算の丸めによって上端 `high` に一致する値が返りやすくなります（確率は約 `ulp(high) / (2 * (high - low))`）。
- `pcg64_geometric` で `p` が極めて小さい場合（目安として `1e-17` 未満）に結果が `i64` の上限を超えた際は、`i64` の最大値（`9223372036854775807i64`）に飽和します。
- `pcg64_poisson` で `lam` が極めて大きい領域（目安として `1e13` 以上）では、対数尤度項 `k * log lam - lam - log (k!)` の浮動小数点丸め誤差により裾部分の棄却判定精度が低下します（標本自体は平均 `lam` の周囲に分布します）。

### プラットフォーム横断の再現性保証

明示シードの純粋関数群はすべて、IEEE 754 四則演算・比較演算、全環境でビット一致のコントラクトを持つ [`Math`](../numeric/math.md) の初等関数（`log`・`log1p`・`exp`・`pow`・`sqrt`）、および厳密演算の `floor`・`ceil`・`abs`・`min`・`max` のみで構成されています。そのため、同一シード・同一呼び出し順序からは、ネイティブ各環境と `wasm32` / `wasm64`、`-O0` と `-O3` のいずれでもビット単位で完全に同一の標本列が得られます。

## 対応環境

- **`Random.Pcg`・`Random.Pcg64`・`Random.SeedSequence`・全確率分布（純粋関数群）**: OS 呼び出しやホストインポートを一切行わないため、ネイティブ 5 環境と既定の `wasm32` / `wasm64`、`-O0` と `-O3` のすべてで同一の結果を生成します。
- **`Random.bytes` / `Random.next_u64` / `Random.pcg64_from_os`（OS エントロピー）**:
  - ネイティブ環境では各 OS の CSPRNG（Linux `getrandom`、macOS システムエントロピー、Windows `BCryptGenRandom`）から取得します。
  - 既定の `wasm32` ターゲットでは到達時に `E2000` で拒否され、`--wasm-host wasi` 指定時は WASI preview1 の `random_get` にコンパイルされます（[WebAssembly](../../compiler/webassembly.md)）。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、生成器の状態を進める関数はすべて対象の生成器（`Random.Pcg` または `Random.Pcg64`）を**最後の引数**に取ります（例: `Random.pcg64_normal loc scale rng`）。同様に、`Random.pcg64_from_seed` および `Random.seed_sequence_spawn count sequence` も対象の `Random.SeedSequence` を末尾引数に取ります（新規構築コンストラクタである `Random.pcg`・`Random.pcg64`・`Random.seed_sequence` は対象外です）。

この順序により、パイプライン演算子 `|>` で生成器をそのまま渡すことができます。

```tsuzuri run=true
def main :: unit -> i32 = \() ->
    let (sample, _) = Random.pcg64 42i64u |> Random.pcg64_uniform 5.0 6.0
    do! IO.puts $"{sample >= 5.0 && sample < 6.0}"
    0
```

## 公開 API

### 型定義

```text
record Pcg          // 不透明（opaque）、Copy。PCG-XSH-RR 64/32 生成器
record Pcg64        // 不透明（opaque）、Copy。PCG-XSL-RR 128/64 生成器
record SeedSequence // 不透明（opaque）、非 Copy。エントロピーミキシングと子ストリーム分岐状態
```

### 1. OS エントロピー乱数（3 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Random.bytes` | `own i64 -> IO<Result<[ubyte], Os.Error>>` | OS の CSPRNG から `count` バイトを取得（範囲 `0..=2^30` 外は `InvalidInput`） |
| `Random.next_u64` | `own unit -> IO<Result<i64u, Os.Error>>` | OS の 8 バイト暗号論的乱数をリトルエンディアンの `i64u` として取得 |
| `Random.pcg64_from_os` | `own unit -> IO<Result<Random.Pcg64, Os.Error>>` | OS の 32 バイト乱数をシードとして初期化した `Pcg64` を返す |

### 2. 32 ビット生成器 `Random.Pcg`（3 関数、`pure def`）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Random.pcg` | `own i64u -> own i64u -> Random.Pcg` | シード値とストリーム番号から PCG-XSH-RR 64/32 生成器を構築 |
| `Random.pcg_next_u32` | `own Random.Pcg -> (i32u * Random.Pcg)` | 次の 32 ビット符号なし整数と、1 ステップ進んだ `Pcg` を返す |
| `Random.pcg_next_u64` | `own Random.Pcg -> (i64u * Random.Pcg)` | 2 回分の出力を結合した 64 ビット符号なし整数と、2 ステップ進んだ `Pcg` を返す |

### 3. 64 ビット生成器 `Random.Pcg64` と `SeedSequence`（7 関数、`pure def`）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Random.pcg64` | `own i64u -> Random.Pcg64` | 単一の `i64u` シードから PCG-XSL-RR 128/64 生成器を構築 |
| `Random.seed_sequence` | `own [i64u] -> Random.SeedSequence` | 任意長の整数配列をミキシングしてシード列を構築 |
| `Random.seed_sequence_spawn` | `own i64 -> own Random.SeedSequence -> ([Random.SeedSequence] * Random.SeedSequence)` | `count` 個の独立な子シード列と、更新後の親シード列を返す |
| `Random.pcg64_from_seed` | `ref Random.SeedSequence -> Random.Pcg64` | `SeedSequence` から `Pcg64` 生成器を構築 |
| `Random.pcg64_next_u64` | `own Random.Pcg64 -> (i64u * Random.Pcg64)` | 次の 64 ビット符号なし整数を生成 |
| `Random.pcg64_next_f64` | `own Random.Pcg64 -> (f64 * Random.Pcg64)` | `[0.0, 1.0)` の一様倍精度浮動小数点数（$2^{-53}$ の整数倍）を生成 |
| `Random.pcg64_next_i64_range` | `own i64 -> own i64 -> own Random.Pcg64 -> (i64 * Random.Pcg64)` | 半開区間 `[low, high)` の偏りのない一様整数を生成 |

### 4. スカラー確率分布（15 関数、`pure def`）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `Random.pcg64_uniform` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 半開区間 `[low, high)` の連続一様乱数 |
| `Random.pcg64_standard_normal` | `own Random.Pcg64 -> (f64 * Random.Pcg64)` | 平均 `0`・標準偏差 `1` の標準正規乱数 |
| `Random.pcg64_normal` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 平均 `loc`・標準偏差 `scale` の正規乱数 |
| `Random.pcg64_exponential` | `own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 尺度（平均）`scale` の指数乱数 |
| `Random.pcg64_gamma` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 形状 `shape`・尺度 `scale` のガンマ乱数 |
| `Random.pcg64_beta` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | パラメータ `(a, b)` のベータ乱数 |
| `Random.pcg64_chisquare` | `own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 自由度 `df` のカイ二乗乱数 |
| `Random.pcg64_laplace` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 位置 `loc`・尺度 `scale` のラプラス乱数 |
| `Random.pcg64_lognormal` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 対数平均 `mean`・対数標準偏差 `sigma` の対数正規乱数 |
| `Random.pcg64_standard_t` | `own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 自由度 `df` のスチューデントの $t$ 乱数 |
| `Random.pcg64_f_dist` | `own f64 -> own f64 -> own Random.Pcg64 -> (f64 * Random.Pcg64)` | 自由度 `(dfnum, dfden)` の $F$ 乱数 |
| `Random.pcg64_bernoulli` | `own f64 -> own Random.Pcg64 -> (bool * Random.Pcg64)` | 成功確率 `p` のベルヌーイ乱数 |
| `Random.pcg64_binomial` | `own i64 -> own f64 -> own Random.Pcg64 -> (i64 * Random.Pcg64)` | 試行回数 `n`・成功確率 `p` の二項乱数 |
| `Random.pcg64_poisson` | `own f64 -> own Random.Pcg64 -> (i64 * Random.Pcg64)` | 平均 `lam` のポアソン乱数 |
| `Random.pcg64_geometric` | `own f64 -> own Random.Pcg64 -> (i64 * Random.Pcg64)` | 成功確率 `p` の幾何乱数（`1` 以上の試行回数） |

## 関連項目

- [RandomTensor](../numeric/random-tensor.md)
- [Math](../numeric/math.md)
- [IO](./io.md)
- [Os](./os.md)
- [Gen](../testing/gen.md)
- [HashMap](../collections/hashmap.md)
- [標準ライブラリの規約](../conventions.md)
- [WebAssembly](../../compiler/webassembly.md)

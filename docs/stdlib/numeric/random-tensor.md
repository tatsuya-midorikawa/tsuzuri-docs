# RandomTensor

`RandomTensor` は、16 種類のスカラー確率分布に基づく多次元 [`Tensor`](./tensor.md) の一括生成、多変量確率分布（ディリクレ分布・多変量正規分布）、ランダム順列生成・軸に沿ったシャッフル、および重み付きサンプリングを提供する opt-in 標準モジュールです。乱数源には [`Random`](../sys/random.md) モジュールの 64 ビット擬似乱数生成器 `Random.Pcg64` を用い、すべての関数が生成器を値で受け取って生成結果とともに進行後の生成器状態を返します。暗黙のグローバル乱数状態は存在しません。

ソースコード中に `RandomTensor` 識別子が現れたときにのみ、`Tensor` および `Linalg`（`multivariate_normal` のコレスキー分解とエラー型に使用）とともに自動ロードされます。常時ロードされる `Random` 自体は `Tensor` に依存しないため、`RandomTensor` を使わないプログラムの型検査速度やバイナリサイズには影響しません。パッケージ権限は一切不要であり、ネイティブと既定の `wasm32` / `wasm64` の全環境で動作します。

## 要点

- 分布テンソル生成関数は「分布パラメータ → 出力形状 `shape` → 生成器 `Random.Pcg64`」の順に引数を取り、`(Tensor * Random.Pcg64)` のタプルを返します。
- 各要素は [`Random`](../sys/random.md#確率分布) の対応するスカラー分布関数を行優先（C 順）で 1 要素ずつ呼び出した結果と**ビット単位で完全に一致**します。大きなテンソルを 1 回で生成しても、前半・後半の 2 回に分割して生成しても同一の乱数列になります。
- 同一シードからは、ネイティブと WebAssembly、`-O0` と `-O3` のすべてでビット単位で同一のテンソルが生成されます。
- 定義域外の分布パラメータや負の軸長は、要素数が `0` の空形状であっても乱数消費前に即座にトラップします。一方、共分散行列が対称正定値でない等の数値代数上のエラーは `Result.Error`（`Linalg.Error`）として返却されます。
- 可変ビュー `Tensor.Mut` をインプレースで書き換える `shuffle_axis` を除き、全公開関数は `pure def` です。

## 引数の順序

[標準ライブラリの設計規約](../conventions.md)に従い、関数が読み取って状態を進める対象、または書き換え・抽出の対象となるコレクションが常に**最後の引数**となります。

- **分布テンソル生成関数・多変量分布・`permutation`**: 状態を進める `Random.Pcg64` が最後の引数です（例: `RandomTensor.normal loc scale shape rng`）。
- **`shuffle_axis axis rng target`**: インプレースで並べ替える可変ビュー `ref mut Tensor.Mut<'a>` が最後の引数です。
- **`choice_weighted count replace weights rng source`**: 抽出元の読み取りビュー `ref Tensor.View<'a>` が最後の引数です。

```tsuzuri run=[3]
def main :: unit -> i32 = \() ->
    let (samples, _) = Random.pcg64 42i64u |> RandomTensor.standard_normal [3]
    let view = Tensor.view (ref samples)
    do! IO.puts $"{Tensor.shape (ref view)}"
    0
```

## 確率分布テンソルの一括生成

連続分布は `Tensor<f64>`、離散整数分布（`integers`・`binomial`・`poisson`・`geometric`）は `Tensor<i64>`、`bernoulli` は `Tensor<bool>` を返します。形状配列 `shape` に `[]` を渡すと 1 要素のスカラーテンソル（ランク 0）、長さ `0` の軸を含む形状を渡すと生成器を進めずに空テンソルを返します（負の軸長や要素積の `i64` オーバーフローはトラップ）。

```tsuzuri run=[-0.135,%200.394,%200.645,%20-0.664,%201.975,%200.86]%0A[3,%202,%204,%201,%205,%204,%205,%203]%0A[5,%200,%201,%203,%204,%202]
def main :: unit -> i32 = \() ->
    let rng = Random.pcg64 42i64u
    let (samples, rng) = RandomTensor.normal 0.0 1.0 [2, 3] rng
    let rounded = Tensor.map (\x -> Math.round (x * 1000.0) / 1000.0) (Tensor.view samples)
    do! IO.puts $"{Tensor.to_array rounded}"
    let (dice, rng) = RandomTensor.integers 1 7 [2, 4] rng
    do! IO.puts $"{Tensor.to_array dice}"
    let (order, _) = RandomTensor.permutation 6 rng
    do! IO.puts $"{Tensor.to_array order}"
    0
```

サンプリングアルゴリズムとパラメータの有効範囲は、すべて [`Random` の確率分布仕様](../sys/random.md#確率分布)と共通です。次の例は、形状 `[2, 3]` の一括生成と 6 回のスカラー逐次生成が要素値・進行後の生成器状態ともに完全一致することを示しています。

```tsuzuri run=true%20true
def main :: unit -> i32 = \() ->
    let (tensor, after_tensor) = RandomTensor.gamma 2.5 1.5 [2, 3] (Random.pcg64 7i64u)
    let values = Tensor.to_array tensor
    let mut state = Random.pcg64 7i64u
    let mut same = true
    for index in 0 ..< 6 do
        let (sample, next) = Random.pcg64_gamma 2.5 1.5 state
        state = next
        if values[index] != sample then same = false
    let (left, _) = Random.pcg64_next_u64 after_tensor
    let (right, _) = Random.pcg64_next_u64 state
    do! IO.puts $"{same} {left == right}"
    0
```

## 多変量確率分布（ディリクレ分布・多変量正規分布）

- **`RandomTensor.dirichlet alpha shape rng`**: 濃度パラメータ `alpha`（長さ $k \ge 1$ の正の有限値からなる 1 次元ビュー）に従うディリクレ分布標本を生成します。出力形状は `shape` の末尾に軸長 $k$ を連結した形状となり、最終軸に沿った各確率ベクトルは非負かつ総和 $1$（期待値 $\alpha / \sum \alpha_i$）を満たします。独立なガンマ変量の正規化により生成し、全要素が $0.1$ 未満の微小パラメータ領域ではアンダーフローによるゼロ潰れを防ぐためスティックブレイキング（ベータ変量の連鎖）へ自動切り替えします（`alpha` がランク 1 でない場合や非正・非有限要素を含む場合はトラップ）。
- **`RandomTensor.multivariate_normal mean cov shape rng`**: 平均ベクトル `mean`（長さ $n$ の 1 次元ビュー）と対称正定値共分散行列 `cov`（形状 `[n, n]` の 2 次元ビュー）を持つ多変量正規分布 $\mathcal{N}(\mu, \Sigma)$ の標本を生成します。出力形状は `shape` の末尾に $n$ を連結した形状となり、コレスキー分解 $\Sigma = L L^\top$ と独立な標準正規ベクトル $z$ から $\mu + L z$ として計算されます。次元不一致は `Linalg.Error.ShapeMismatch`、`cov` が対称正定値でない場合は `Linalg.Error.NotPositiveDefinite` を返し、エラー時には生成器の状態を消費しません。

```tsuzuri run=[4,%203]%20true%0A[5,%202]%0Ashape%20mismatch:%20[3]%20vs%20[2,%202]%0Amatrix%20is%20not%20symmetric%20positive%20definite
def describe :: own Result<(Tensor<f64> * Random.Pcg64), Linalg.Error> -> string
fn describe result =
    match result with
    | Result.Ok (samples, _) ->
        let view = Tensor.view (ref samples)
        $"{Tensor.shape (ref view)}"
    | Result.Error error -> $"{error}"

def main :: unit -> i32 = \() ->
    let rng = Random.pcg64 42i64u
    let alpha = Tensor.of_array [3] [1.0, 2.0, 3.0]
    let (shares, rng) = RandomTensor.dirichlet (Tensor.view alpha) [4] rng
    let view = Tensor.view (ref shares)
    let first_row = view[[0, 0]] + view[[0, 1]] + view[[0, 2]]
    do! IO.puts $"{Tensor.shape (ref view)} {Math.abs (first_row - 1.0) < 1e-12}"
    let mean = Tensor.of_array [2] [1.0, -1.0]
    let cov = Tensor.of_array [2, 2] [2.0, 0.5, 0.5, 1.0]
    do! IO.puts (describe (RandomTensor.multivariate_normal (Tensor.view mean) (Tensor.view cov) [5] rng))
    let long_mean = Tensor.of_array [3] [0.0, 0.0, 0.0]
    do! IO.puts (describe (RandomTensor.multivariate_normal (Tensor.view long_mean) (Tensor.view cov) [5] rng))
    let indefinite = Tensor.of_array [2, 2] [1.0, 2.0, 2.0, 1.0]
    do! IO.puts (describe (RandomTensor.multivariate_normal (Tensor.view mean) (Tensor.view indefinite) [5] rng))
    0
```

## ランダム順列・軸シャッフル・重み付き抽出

- **`RandomTensor.permutation count rng`**: Fisher–Yates アルゴリズムにより `0 ..< count` の一様ランダム順列を 1 次元 `Tensor<i64>` として返します（`count < 0` はトラップ）。
- **`RandomTensor.shuffle_axis axis rng target`**: 可変ビュー `target`（`Tensor.Mut<'a>`）の指定軸 `axis`（負値は末尾からの相対指定）に沿った部分テンソル群をインプレースでシャッフルし、更新後の生成器を返します。たとえば 2 次元行列で `axis = 0` を指定すると、各行の内部順序を保ったまま行同士が入れ替わります。並び順は同一シードの `permutation` と一致し、シャッフル後の `i` 番目には元の `order[i]` 番目の要素群が入ります（範囲外の `axis` はトラップ。要素数に比例する一時作業バッファを 1 回確保します）。
- **`RandomTensor.choice_weighted count replace weights rng source`**: 入力ビュー `source` の第 0 軸に沿った要素群から、非負重みベクトル `weights`（正規化不要、重み `0.0` の要素は選出確率 `0`）に比例する確率で `count` 個を抽出し、先頭軸長を `count` に置き換えた新テンソルを返します。
  - **復元抽出（`replace = true`）**: 同一要素が重複して選ばれることを許容し、1 回の抽出あたり一様乱数を 1 個消費します。
  - **非復元抽出（`replace = false`）**: 各要素は高々 1 回のみ選出され、残存要素の重み比に従って順次抽出します（正の重みを持つ候補要素ごとに一様乱数を 1 個消費し、乱数消費数は `count` に依存しません）。
  - `weights` がランク 1 でない・長さが `source` の第 0 軸長と不一致・負値や非有限値を含む・重み総和が `0`・`count < 0`・または `replace = false` で `count` が正の重みの要素数を超える場合はトラップします。

```tsuzuri run=[3,%204,%205,%206,%201,%202]%0A[1,%202,%200]%0A[20,%2020,%2020]%0A[10,%2030]
def main :: unit -> i32 = \() ->
    let mut data = [1, 2, 3, 4, 5, 6]
    let mut rows = Tensor.borrow_mut [3, 2] (ref mut data)
    let _next = RandomTensor.shuffle_axis 0 (Random.pcg64 7i64u) (ref mut rows)
    do! IO.puts $"{data}"
    let (order, _) = RandomTensor.permutation 3 (Random.pcg64 7i64u)
    do! IO.puts $"{Tensor.to_array order}"
    let values = Tensor.of_array [3] [10, 20, 30]
    let only_second = Tensor.of_array [3] [0.0, 1.0, 0.0]
    let (repeated, rng) = RandomTensor.choice_weighted 3 true (Tensor.view only_second) (Random.pcg64 7i64u) (Tensor.view values)
    do! IO.puts $"{Tensor.to_array repeated}"
    let outer = Tensor.of_array [3] [2.0, 0.0, 1.0]
    let (distinct, _) = RandomTensor.choice_weighted 2 false (Tensor.view outer) rng (Tensor.view values)
    do! IO.puts $"{Array.sort (Tensor.to_array distinct)}"
    0
```

## エラーとトラップの分類

| 異常条件 | 挙動 |
| --- | --- |
| 定義域外の分布パラメータ、負の軸長、範囲外の `axis`、不正な `alpha` / `weights`、非復元抽出の個数超過 | 実行時トラップ（`assertion failed`。空形状 `shape` であっても検証される） |
| `multivariate_normal` における `mean` と `cov` の形状不整合 | `Result.Error (Linalg.Error.ShapeMismatch (mean_shape, cov_shape))` |
| `multivariate_normal` における `cov` の非対称または非正定値 | `Result.Error Linalg.Error.NotPositiveDefinite` |

## 公開関数一覧（全 21 関数）

### 1. スカラー分布テンソル生成（16 関数、`pure def`）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `RandomTensor.uniform` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 半開区間 `[low, high)` の一様分布テンソル（`Random.pcg64_uniform` 対応） |
| `RandomTensor.standard_normal` | `own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 標準正規分布 $\mathcal{N}(0, 1)$ テンソル（`Random.pcg64_standard_normal` 対応） |
| `RandomTensor.normal` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 平均 `loc`・標準偏差 `scale` の正規分布テンソル（`Random.pcg64_normal` 対応） |
| `RandomTensor.exponential` | `own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 尺度 `scale` の指数分布テンソル（`Random.pcg64_exponential` 対応） |
| `RandomTensor.gamma` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 形状 `k`・尺度 `scale` のガンマ分布テンソル（`Random.pcg64_gamma` 対応） |
| `RandomTensor.beta` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | パラメータ `(a, b)` のベータ分布テンソル（`Random.pcg64_beta` 対応） |
| `RandomTensor.chisquare` | `own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 自由度 `df` のカイ二乗分布テンソル（`Random.pcg64_chisquare` 対応） |
| `RandomTensor.laplace` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 位置 `loc`・尺度 `scale` のラプラス分布テンソル（`Random.pcg64_laplace` 対応） |
| `RandomTensor.lognormal` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 対数正規分布テンソル（`Random.pcg64_lognormal` 対応） |
| `RandomTensor.standard_t` | `own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 自由度 `df` のスチューデントの $t$ 分布テンソル（`Random.pcg64_standard_t` 対応） |
| `RandomTensor.f_dist` | `own f64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 自由度 `(dfnum, dfden)` の $F$ 分布テンソル（`Random.pcg64_f_dist` 対応） |
| `RandomTensor.integers` | `own i64 -> own i64 -> own [i64] -> own Random.Pcg64 -> (Tensor<i64> * Random.Pcg64)` | 半開区間 `[low, high)` の一様整数テンソル（`Random.pcg64_next_i64_range` 対応） |
| `RandomTensor.bernoulli` | `own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<bool> * Random.Pcg64)` | 成功確率 `p` のベルヌーイ試行テンソル（`Random.pcg64_bernoulli` 対応） |
| `RandomTensor.binomial` | `own i64 -> own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<i64> * Random.Pcg64)` | 試行回数 `n`・成功確率 `p` の二項分布テンソル（`Random.pcg64_binomial` 対応） |
| `RandomTensor.poisson` | `own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<i64> * Random.Pcg64)` | 平均 `lam` のポアソン分布テンソル（`Random.pcg64_poisson` 対応） |
| `RandomTensor.geometric` | `own f64 -> own [i64] -> own Random.Pcg64 -> (Tensor<i64> * Random.Pcg64)` | 成功確率 `p` の幾何分布テンソル（`Random.pcg64_geometric` 対応） |

### 2. 多変量分布・順列・シャッフル・重み付き抽出（5 関数）

| 関数 | シグネチャ | 説明 |
| --- | --- | --- |
| `RandomTensor.dirichlet` | `ref Tensor.View<f64> -> own [i64] -> own Random.Pcg64 -> (Tensor<f64> * Random.Pcg64)` | 濃度ベクトル `alpha` に従うディリクレ分布テンソルを生成（`pure def`） |
| `RandomTensor.multivariate_normal` | `ref Tensor.View<f64> -> ref Tensor.View<f64> -> own [i64] -> own Random.Pcg64 -> Result<(Tensor<f64> * Random.Pcg64), Linalg.Error>` | 平均 `mean`・共分散 `cov` の多変量正規分布テンソルを生成（`pure def`） |
| `RandomTensor.permutation` | `own i64 -> own Random.Pcg64 -> (Tensor<i64> * Random.Pcg64)` | `0 ..< count` の一様ランダム順列テンソルを生成（`pure def`） |
| `RandomTensor.shuffle_axis` | `Copy<'a> => own i64 -> own Random.Pcg64 -> ref mut Tensor.Mut<'a> -> Random.Pcg64` | 可変ビューの指定軸に沿った部分テンソル群をインプレースでシャッフル |
| `RandomTensor.choice_weighted` | `Copy<'a> => own i64 -> own bool -> ref Tensor.View<f64> -> own Random.Pcg64 -> ref Tensor.View<'a> -> (Tensor<'a> * Random.Pcg64)` | 第 0 軸から重み比例確率で `count` 個（復元・非復元）を抽出（`pure def`） |

## 関連項目

- [Random](../sys/random.md)
- [Tensor](./tensor.md)
- [Math](./math.md)
- [標準ライブラリの設計規約と引数順序](../conventions.md)

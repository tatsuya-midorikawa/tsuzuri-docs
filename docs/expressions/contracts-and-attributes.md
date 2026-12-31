# コントラクトと属性

Tsuzuri は、関数の事前条件・事後条件をコードとして明記する**動的コントラクト（`@requires`・`@ensures`）**および**静的リファインメントコントラクト（`@refines`・`@returns`）**と、定数化・ゼロコストノミナル型・オーバーフロー検査・インライン展開／コールド経路制御・CPU 命令セット振り分け・ターゲットごとの宣言の選択・静的エフェクト検証・消費義務制御・ビットパック／列指向コンテナ生成・クローズド配布境界制御・FFI メモリ配置などをコンパイラに指示する **28 種類の組み込み属性**を提供します。コントラクトとエフェクト属性は、コンパイル時の内蔵ソルバー検証、実行時チェック、プロパティベーステスト、および外部 SMT ソルバーによる形式証明まで一貫した仕組みで統合されています。

## 要点

- 関数の入口条件を `@requires 条件`、出口条件を `@ensures \r -> 条件`（入口時点のスナップショットは `@old (式)`）として関数本体の先頭に記述できます。`@ensures` は早期リターン（`return`）を含むすべての返却経路で検査されます。
- 実行時オーバーヘッドなしで入口・出口条件をコンパイル時に証明したい場合は、静的リファインメントコントラクト **`@refines 条件`** と **`@returns \r -> 条件`** を使用します（未証明時は `E1003`、`@no_trap` とトラップ除去に直結）。
- 動的コントラクトは `--contracts` オプションの 4 モード（`off`・`check`・`test`・`prove`）で切り替えられ、`tsuzuri prove` による SMT 証明や `tsuzuri test --contracts test` による反例縮小付き自動テストにそのまま利用できます。
- 動的コントラクトは最適化の安全前提（未定義動作の仮定）としては一切使われず、`off` モードの生成コードはコントラクトを書かない場合とバイト単位で一致します。
- 宣言や式に付与できる属性は `@checked`、`@literal`、`@inline`、`@cold`、`@cpu`、`@cfg`、`@no_alloc`、`@no_copy`、`@no_trap`、`@terminates`、`@trusted`、`@link`、`@weak`、`@last_error`、`@returns_retained`、`@returns_not_retained`、`@count`、`@c_layout`、`@packed`、`@bits`、`@soa`、`@newtype`、`@must_consume`、`@consumes`、`@inlinable`、`@opaque`、`@json`、`@alias` の 28 個に厳密に限定されており、未知の属性やユーザー定義属性は `E0002` になります。
- `@cfg(os = "windows")` のようなターゲットの条件をトップレベルの宣言に付けると、その宣言は条件が成り立つターゲットのプログラムにだけ入ります。すべての分岐は常に構文解析され、未知の条件は条件が成り立たない宣言でも `E0002` になります。
- 非推奨 API の告知には属性ではなくドキュメントコメントの `/// @deprecated` タグ（`W1005`）を用います。また型変数制約行 `@'a : Eq` は属性とは別の構文です。

---

## 動的コントラクト（@requires・@ensures・@old）

### コントラクトの構文と配置規則

トップレベル関数の本体先頭（`=` や最内ラムダ `->` の直後の行）に、本体の文と同じインデントで `@requires` と `@ensures` を連続して記述します。

```tsuzuri run=8
def clamp :: i64 -> i64 -> i64 -> i64 = \lo hi x ->
    @requires lo <= hi
    @ensures \r -> lo <= r && r <= hi
    if x < lo then lo elif x > hi then hi else x

clamp 0 8 20
```

- **評価時点**: `@requires` は関数入口で上から順に評価され、偽なら `contract requires failed` でトラップします。`@ensures` は戻り値をラムダ引数（`\r -> ...`、不要なら `\_ -> ...`）に束縛して関数出口の合流ブロックで上から順に評価され、偽なら `contract ensures failed` でトラップします。通常の末尾返却だけでなく、[早期リターン（`return`）](./functions.md#早期リターンreturn)で抜ける経路でも必ず `@ensures` が評価されます。
- **純粋性と不変性（`E1033`）**: コントラクトの条件式は `pure def` と同じ純粋性規則を満たす `bool` 式でなければならず、かつ引数や戻り値を書き換える操作（再代入、`ref mut` 借用、`mut` 引数関数への受け渡しなど）はすべて `E1033`（`contract_writes`）で禁止されます。また、`@requires`・`@ensures`・`@old` の条件式内部に `return` を書くことは `E1023` で拒否されます。これにより `off` と `check` で関数の計算結果が変わらないことが保証されます。
- **`@old (式)` による入口値の参照**: `@ensures` の内部に限り、`@old (xs[0])` のように書くことで、可変スライスや `ref mut` 引数が関数本体で書き換えられる前の「入口時点の値」を参照できます。`@old` は数値や `bool` などのフラット `Copy` 型の式のみを受け取り、入れ子にはできません（違反は `E1033`）。
- **適用対象と制約**: 通常の `def`、`pure def`、`export` / `private`、`def rec`、`@cpu` 関数、ジェネリック関数（`<const ...>` 定数パラメータ付き関数を含む）に記述できます（`{ p with x = 7 }` のようなレコード更新で始まる本体にも記述できます）。一方、`const def`、型クラスの `instance` メソッドや既定実装、カリー化の途中段階で返される内側ラムダ、`{ }` の式ブロックで書いた本体、および参照（`ref T`）を含む戻り値型の `@ensures` には記述できません（`E1033`）。また `@ensures` を持つ再帰関数は出口検査するため自己末尾呼び出しのループ化が行われません（`@requires` のみであれば末尾再帰最適化は維持されます）。

### コントラクトの 4 モードと CLI 連携

| モード | 動作内容 | 実行時コスト | 主な利用場面 |
| --- | --- | --- | --- |
| `off` | 型検査・所有権検査・純粋性検査のみ実施し、検査コードを出力しない | 0（IR 完全一致） | `tsuzuri build`、`tsuzuri bench` の既定 |
| `check` | 入口と出口（早期 `return` を含む）でコントラクト式を評価し、偽の場合に位置情報付きでトラップする | 条件式の評価分 | `tsuzuri run`、`tsuzuri script`、`tsuzuri test` の既定 |
| `test` | `check` に加え、コントラクトを持つ関数ごとにプロパティテストを自動生成・実行する | テスト実行時のみ | `tsuzuri test --contracts test` |
| `prove` | SMT ソルバーで事前証明を実行し、証明成功後に `check` として続行する | コンパイル時の証明時間 | `tsuzuri prove`、`--contracts prove` |

- **プロパティテスト自動生成（`tsuzuri test --contracts test`）**: コントラクトを持つ関数に対して `Arbitrary` インスタンスからランダム入力を生成し、`@requires` を満たす入力について（早期 `return` の返却値を含め）`@ensures` を検証します。違反が見つかると最小化された反例（shrunk counterexample）と再現用 `--seed` 値を報告します。型パラメータを持つジェネリック関数、コンパイル時定数パラメータ `<const ...>` を持つ関数（実行時引数からは定数実引数を自動合成できないため）、および `Arbitrary` を持たない引数型の関数はスキップされ、警告 **`W1009`**（`contract_test_skipped`）で通知されます。
- **SMT ソルバーによる静的証明（`tsuzuri prove`）**:
  ```sh
  tsuzuri prove [source.tz|directory] [--function NAME]... [--prove-timeout SECONDS] [--json]
  ```
  `@requires` の仮定のもとで「関数本体・`@requires`・利用者定義 `Drop.drop` がゼロ除算・オーバーフロー除算・`assert` 失敗などのトラップを起こさないこと（`trap_free`）」および「すべての `@ensures` が成立すること」をビットベクトル論理（SMT-LIB `QF_BV`）へ変換し、外部ソルバー（環境変数 `TSUZURI_SMT`、`z3`、`cvc5` の順で探索）で検証します。コントラクトを持つジェネリック関数の単相化インスタンス（`Module.name::<T, ...>`）およびアクティブパターンも対象に含まれ、インスタンス化されていないルートパッケージ内のジェネリック宣言（または `--function` で明示指定した宣言）はソルバーを呼ばずに `unsupported`（`E1034`）として報告されます。反例が存在する場合は具体的な引数と失敗理由を `E1034` で出力します。整数・`bool`・タプル・通常レコード・ペイロードなし共用体・`if`・`match`・`let`・非再帰関数呼び出し（深さ 8 まで展開）・`Int.min` / `max` / `abs`・`assert` に対応し、ループ・再帰・浮動小数点・配列・文字列・`@packed` レコードを含む関数は `unsupported` として報告されます。1 関数の証明には定義 50,000 個・式 10,000,000 個の上限があり、超過時は `E1017` で停止します。すべての `@requires` を同時に満たす引数が存在しない関数は任意の `@ensures` で `proved` となり、`@requires` の評価自体がトラップしうる引数がある関数は `unsupported` になります。

### 静的リファインメントコントラクト（`@refines`・`@returns`）

トップレベル関数（`const def` を含む）の本体の先頭行には、動的コントラクト `@requires`・`@ensures` と並記して、コンパイル時の内蔵ソルバーで静的に証明される **`@refines <bool式>`**（静的入口条件）および **`@returns \<結果名> -> <bool式>`**（静的出口条件）を記述できます。

動的コントラクトと異なり、未証明時はコンパイルエラー `E1003` となり、どの `--contracts` モードでも実行時チェック命令を生成しません。自己末尾再帰のループ化と `own` 引数のゼロコピームーブを維持したまま、`@no_trap` 検査や配列境界チェック・除算・`@checked` のトラップ除去に直結します。構文・コード例・部分適用ルール（`E1005`）・ツール連携の詳細は[リファインメント型と `@newtype`](../types/refinement-types.md#静的リファインメントコントラクト-refines-と-returns)を参照してください。

---

## 属性リファレンス一覧

Tsuzuri で使用可能な全 28 属性と、同じく `@` で始まる関連記法の一覧です。

### 組み込み属性（全 28 種）

| 属性 | 配置位置 | 役割と効果 | 主な関連診断 |
| --- | --- | --- | --- |
| `@checked` | 式、または対応する文の直前 | 直下の整数 `+`・`-`・`*`・`**`・単項 `-` の桁あふれで `OverflowException` を送出 | `E0002`, `E1026` |
| `@literal` | `[private] def` の前後 | `const` と等価なコンパイル時定数を `def` 構文で宣言 | `E0002`, `E1026` |
| `@inline` / `@inline(always)` / `@inline(never)` | トップレベル `def` の前（`private` / `export` / `const` / `pure` より前） | LLVM のインライン展開ヒント（`inlinehint` / `alwaysinline` / `noinline`）を指定 | `E0002` |
| `@cold` | トップレベル `def` の前（`private` / `export` / `const` / `pure` より前） | 実行頻度の低いコールド経路（`cold`）として分岐予測・コード配置でホット経路から分離 | `E0002` |
| `@cpu [...]` | トップレベル `def` の前（`private` / `export` より前） | x86_64 / AArch64 の拡張命令セット別に関数の複数版を生成し実行時に自動選択 | `E0002`, `E1005` |
| `@cfg(条件)` | トップレベルの宣言（`using`・`const`・`def`・`type`・`record`・`union`・`class`・`instance`・ビルダーの演算・`extern`・`test`・`bench`）の前 | 条件（`os`・`arch`・`family`・`all`・`any`・`not`）が成り立つターゲットのプログラムにだけ宣言を入れる（[@cfg](#cfgターゲットごとの宣言の選択)） | `E0002`, `E1001`, `E1017` |
| `@no_alloc` | トップレベル `def` の前 | ヒープ確保を行わないことを静的に検証（生成コードは不変） | `E1031`, `E1032`, `W1008` |
| `@no_copy` | トップレベル `def` の前 | 要素数に比例する暗黙のディープコピーを行わないことを静的に検証 | `E1031`, `E1032`, `W1008` |
| `@no_trap` | トップレベル `def` の前 | ゼロ除算や未証明の添字アクセスなどの論理トラップがないことを静的に検証 | `E1031`, `E1032`, `W1008` |
| `@terminates` | トップレベル `def` の前 | `while`・再帰・外部待機を含まず構造的に停止することを静的に検証 | `E1031`, `E1032`, `W1008` |
| `@trusted` | `extern` 関数・`extern type`・`extern class`・`extern category` の前 | 外部宣言のコントラクトを人間が確認した印、および効果性質（`pure` 等、`extern` 関数のみ）の付与 | `E1037`, `W1010` |
| `@link("name")` / `@link(framework = "name")` | 明示リンク名を持つ `extern` 関数・C データシンボル・`export` でない `extern class` の前 | 到達したネイティブリンク時に `-l<name>` または macOS の `-framework <name>` を自動付与 | `E0002`, `E1008`, `E2000` |
| `@weak` | 明示リンク名を持つ `extern` 関数・C データシンボル、`extern class` の前（Apple ターゲット） | シンボルを Mach-O の weak import とし、実行環境での存在を実行時に検査 | `E0002`, `E1008`, `E1037` |
| `@last_error` | `extern` 関数の前 | 呼び出し直後のスレッド固有 OS エラーコード（`errno` / `GetLastError`）を取得し `Result` で返却 | `E0002`, `E1008` |
| `@returns_retained` / `@returns_not_retained` | `extern` 関数・`extern class` / `category` メンバーの前 | Objective-C オブジェクト戻り値の所有権規約を `+1`（所有受領）または `+0`（受領直後に retain）として指定 | `E0002`, `E1008` |
| `@count(pos, ty)` | `extern` 関数の前 | バッファ引数に付随して C 側へ渡す長さ引数の整数型（または `none`）を指定 | `E0002`, `E1008` |
| `@c_layout` | `record` 宣言の前 | フィールドを宣言順・C 標準アライメント（または `pack = N`）で配置 | `E0002`, `E1008` |
| `@packed(U)` | `record` 宣言の前 | 符号なし基底整数 `U`（`i8u`..`i128u`）上に LSB 起点でビット幅フィールドを密配置（[レコード](../types/records.md#整数基底ビットパックレコードpacked)） | `E0002`, `E1003`, `E1010` |
| `@bits(W)` | `@packed(U)` レコードのフィールド型注釈の後ろ | フィールドの論理ビット幅 `W` を明示指定 | `E0002`, `E1010` |
| `@soa` | `record` 宣言の前 | オペークな列指向（SoA）コンテナ `<Name>Soa` と操作関数群を自動生成（[レコード](../types/records.md#列指向structure-of-arraysコンテナsoa)） | `E0002`, `E1016`, `E1022` |
| `@newtype` | `type` 宣言の前 | 基底型と同一のゼロコスト物理レイアウトを持つノミナルなオペーク型・リファインメント型を定義し、関連関数 `make`・`try_make`・`get`・`get_ref` を自動生成（[リファインメント型と `@newtype`](../types/refinement-types.md#ノミナルリファインメント型-newtype)） | `E0002`, `E1008`, `E1016`, `E1022`, `E1025` |
| `@must_consume` | `record`・`union`・非 `copy` の `extern type` の前 | すべての到達可能経路で値を明示的に消費させる義務を付与（[所有権とムーブ](../ownership/ownership-and-move.md#明示的な消費の強制must_consume--consumes)） | `E0002`, `E1005`, `E1012`, `E1016` |
| `@consumes` / `@consumes(pos, ...)` | `extern def` の前 | 指定した位置の所有ハンドル引数を C 関数が消費することを宣言 | `E0002`, `E1008` |
| `@inlinable` | トップレベルの公開 `def`（`pure`・`io`・`const`・`.tc` ビルダー操作を含む）の前 | `.tzapi` コンテナへ関数本体を保持することを許可（公開ジェネリック関数・`const def`・`.tc` ビルダー操作では `.tzapi` 出力時に必須） | `E0002`, `E1004`, `E1011` |
| `@opaque` | 公開の単相 `record`・`union` の前 | フィールドおよびバリアントをパッケージ外から秘匿し、`.tzapi` では匿名化 ABI レイアウトのみを公開 | `E0002`, `E1004` |
| `@json "name"` | `record` フィールド・`union` ケースの前 | `deriving (Encode, Decode)` が入出力する JSON キー名・タグ名を変更 | `E0002`, `E1025` |
| `@alias name` | `.tc` ファイルのトップレベル独立行 | コンピュテーション式ビルダーに小文字始まりの別名（`name { ... }`）を追加 | `E0002`, `E1018` |

### 属性ではない `@` 記法と未定義属性の扱い

| 記法 | 分類 | 説明 |
| --- | --- | --- |
| `@requires` / `@ensures` / `@old` | 動的コントラクト行 | トップレベル関数本体の先頭に置く実行時・SMT コントラクト指定（前節参照） |
| `@refines` / `@returns` | 静的リファインメントコントラクト行 | トップレベル関数本体の先頭に置くコンパイル時証明専用の記述（[リファインメント型と `@newtype`](../types/refinement-types.md#静的リファインメントコントラクト-refines-と-returns)） |
| `@'a : Eq` | 型クラス制約行 | `def` シグネチャの次行に深くインデントして書く型パラメータ制約（[型クラスと制約](../types/type-classes.md)） |
| `/// @deprecated 理由` | ドキュメントタグ | 公開 `def`・`record`・`union` のドキュメントコメント内に記述。依存先パッケージからの参照時に非推奨警告 `W1005` を出力（`@deprecated def` のような属性構文は存在せず `E0002`） |
| `@custom` 等 | 未定義の属性 | ユーザー定義属性や任意名のデコレータは存在せず、組み込み属性以外を記述すると `E0002` になる |

---

## 算術・定数・CPU ディスパッチ属性

### @checked（オーバーフロー検査付き算術）

式または対応する文（`let`、`use`、コンピュテーション式の `let!` / `do!` / `return` / `yield`）の直前に置き、その式が直接評価する組み込み整数演算（`+`、`-`、`*`、`**`、単項 `-`）、固定小数点演算（`+`、`-`、`*`、`/`、単項 `-`）、`Fixed.floor`・`Fixed.ceil`・`Fixed.round`・`Fixed.round_even`・`Fixed.mul_trunc`・`Fixed.div_trunc` の全引数直接呼び出し（`|>` パイプを含む）、および有理数演算のオーバーフローを `OverflowException` に変えます。

```tsuzuri run=overflow
def add_i8 :: i8 -> i8 -> string = \a b ->
    let res =
        try
            @checked (a + b)
        with
        | e is OverflowException -> e
    match res with
    | Ok n -> str n
    | Error _ -> "overflow"

add_i8 100i8 50i8
```

`/` と `%` のゼロ除算や `MIN / -1` は `@checked` の対象外であり、常に言語トラップとなります。また `let rec` 束縛自体や `const def` の内部に `@checked` を置くことはできません（`E0002` / `E1026`）。

### @literal（コンパイル時定数関数記法）

`def` 構文に `@literal` を付けると、`const` 宣言と同一のコンパイル時定数になります。`private` は `@literal` の前後のどちらにも置けます（ループ等を伴うコンパイル時関数は `@literal` ではなく `const def` を使います）。

```tsuzuri run=300
@literal
private def MaxItems :: i64 = 150

MaxItems * 2
```

### @cpu（命令セット別マルチバージョニング）

トップレベル `def` の前に `@cpu ["ターゲット名", ...]` を置くと、ポータブルな基準版に加えて各拡張命令セット向けに最適化された機械語版を同一バイナリ内に出力し、実行時の初回呼び出しで実行環境が対応する最適な版を自動選択します。

```tsuzuri run=84
@cpu ["avx2", "sse4.2"]
def scale_sum :: [i64] -> i64 = \xs ->
    Array.sum xs * 2

scale_sum [10, 12, 20]
```

- 指定可能なターゲット文字列リテラルは x86_64 向けの `"sse4.2"`・`"avx2"`・`"avx512"`、および AArch64 向けの `"sve"`・`"sve2"` の 5 種類です（未知の名前・空配列・重複は `E0002`）。x86_64 の `"avx2"`・`"avx512"` 版は実行時 CPUID で FMA3（`CPUID.1:ECX[12]`）も検査して選択され、`+fma` 属性が付くため `f32` / `f64` の `Math.fma` もハードウェア命令（`vfmadd*`）へ展開されます。
- 現在のビルドターゲットに該当しない命令セット名（例: macOS Arm64 ビルド時の `"avx2"`）や WebAssembly ターゲットではエラーにならず無視され、基準版のみが使われます。
- `@cpu` 関数の引数および戻り値（内部フィールドを含む）には ABI 互換性のため 256 ビット SIMD ベクトル型（`i32x8`、`f64x4` など）を含めることはできません（`E1005`）。128 ビットベクトルやスライス参照を使用します。

### @inline・@cold（インライン展開とコールド経路制御）

トップレベル関数の `def` シグネチャの直前（`private`・`export`・`const`・`pure` より前、`@no_alloc` や `@cpu` などの他属性とは任意順序）に、LLVM バックエンドへのコード生成ヒント属性を指定できます。

| 属性 | 対応する LLVM 関数属性 | 動作 |
| --- | --- | --- |
| `@inline` | `inlinehint` | コスト閾値を緩和し、呼び出し元へのインライン展開を促す |
| `@inline(always)` | `alwaysinline` | 非再帰関数の内部本体を強制的にインライン展開する |
| `@inline(never)` | `noinline` | インライン展開を抑止し、関数呼び出し境界を維持する |
| `@cold` | `cold` | 実行頻度の低いコールド経路として分岐予測・コード配置でホット経路から分離する（`@inline(never)` 等と併用可） |

- **意味論・トラップ・公開 ABI の完全保持**: これらの属性を付与・変更・削除しても、関数の型、所有権・借用規則、左から右への評価順序、数値演算の意味論、トラップ位置、および `export def` の公開 ABI ラッパーは一切変化しません（`tsuzuri api-diff` でも互換な変更として扱われます）。ジェネリック関数や `<const ...>` 定数パラメータ付き関数では、単相化されたすべての具体化関数へ属性が引き継がれます。
- **再帰・`@cpu`・ビルドモードとの安全な協調**:
  - 直接再帰・相互再帰サイクルに含まれる関数に `@inline(always)` を付けた場合、無限展開と `musttail` との競合を防ぐため自動的に `inlinehint` へ降格されます。
  - `@cpu` マルチバージョニング関数に `@inline(always)` を併用した場合、ディスパッチスタブとベースライン版では `alwaysinline` を維持しつつ、拡張命令セット版（`"avx2"` 等）を `inlinehint` に降格することで未検証 CPU 上への拡張命令漏出を防止します。
  - `-O0`（および `-Os` / `-Oz`）、未最適化デバッグ出力（`-g`）、および `--backend fast` では強制インライン展開が抑止・透過無視され、デバッグ時のステップ実行やビルド速度を損ないません。
- **構文・配置検査（`E0002`）**: `@inline` 系属性の重複・矛盾指定（`@inline(always)` と `@inline(never)` の同時指定など）、`@cold` の重複、不正な引数（`@inline(foo)`・`@cold(1)` など）、ならびにトップレベル `def` 以外（`extern`、`@literal def`、`fn` 実装行、型クラス・`instance` 内メソッド、`record`、式位置など）への指定はすべて `E0002` で拒否されます。

```tsuzuri run=42
@inline(always)
@no_alloc
pure def hot_step :: i64 -> i64 = \x -> x * 2 + 2

@cold
@inline(never)
pure def cold_fallback :: i64 -> i64 = \_ -> 0

def score :: i64 -> i64 = \x ->
    @ensures \r -> r >= 0
    if Bool.unlikely (x < 0) then
        return cold_fallback x
    hot_step x

score 20 + score (-5)
```

---

## @cfg（ターゲットごとの宣言の選択）

トップレベルの宣言の前に `@cfg(<条件>)` を置くと、その宣言は条件が成り立つターゲットのプログラムにだけ入ります。OS ごとのディレクトリを作るほどではない数行の違い（既定値、`extern` の宣言、テスト）を、1 つのファイルに並べて書けます。ディレクトリとファイルの単位の切り替えは `Tsuzuri.toml` の [`[sources]`](../modules/packages.md#ターゲット別のソースsources) が担い、`@cfg` はファイルの中の宣言だけを切り替えます。C/C++ のようなテキストのプリプロセッサではなく、すべての分岐が常に構文解析されます。

```tsuzuri
@cfg(os = "macos")
@link(framework = "AppKit")
@trusted
extern "NSBeep" def beep :: unit -> unit

@cfg(not(os = "macos"))
def beep :: unit -> unit = \() -> ()
```

macOS をターゲットにすると `extern` の `beep` が残って AppKit がリンクされ、ほかのターゲットでは何もしない `beep` が残ります。次の例は、どのネイティブターゲットでも同じ結果を出力します。

```tsuzuri run=native:1
@cfg(family = "wasm")
def runtime_kind :: unit -> string = \() -> "wasm"

@cfg(not(family = "wasm"))
def runtime_kind :: unit -> string = \() -> "native"

@cfg(os = "windows")
def separator :: unit -> string = \() -> "\\"

@cfg(not(os = "windows"))
def separator :: unit -> string = \() -> "/"

$"{runtime_kind ()}:{String.len (separator ())}"
```

### 条件の書き方

条件は次の 6 つの形で書きます。値は文字列リテラルで書きます。`{...}` を含む補間文字列とバイト列は書けません（`{...}` のない `$"..."` は、普通の文字列リテラルと同じです）。

| 条件 | 成り立つとき |
| --- | --- |
| `os = "macos"`・`"windows"`・`"linux"` | ターゲットの OS がその値のとき。WebAssembly には OS がないので、`os = ...` はどれも成り立たない |
| `arch = "aarch64"`・`"x86_64"`・`"wasm32"`・`"wasm64"` | ターゲットのアーキテクチャがその値のとき |
| `family = "unix"`・`"windows"`・`"wasm"` | `unix` は macOS と Linux、`windows` は Windows、`wasm` は `wasm32` と `wasm64` のとき |
| `all(<条件>, ...)` | すべての条件が成り立つとき。空の `all()` は成り立つ |
| `any(<条件>, ...)` | どれかの条件が成り立つとき。空の `any()` は成り立たない |
| `not(<条件>)` | 条件が成り立たないとき。`not` の中の条件はちょうど 1 つ |

- `all`・`any`・`not` の中の最後の条件の後には `,` を書けます。
- 1 つの宣言に `@cfg` を 2 つ以上付けると、すべての条件が成り立つときだけ宣言が入ります（`all` と同じです）。
- ターゲットは `--target` で決まります。`--target` のない実行と `--target native` はコンパイラを動かしているマシンをターゲットにし（`doc` も同じ）、`api-diff` は `--target` 省略時に全 7 プロファイルを比較し（`--target` で 1 つに絞り込み可能）、言語サーバーはこのマシンをターゲットにします。開発機と違う OS の宣言は `tsuzuri check --target <TRIPLE>` で検査できます（[対応プラットフォームとクロスコンパイル](../compiler/platforms.md#開発機と違うターゲットの検査)）。
- 条件の入れ子の深さ（`os = "..."` が 1、`all`・`any`・`not` はその中の条件の深さに 1 を足した値）の上限は 16、1 つの `all`・`any` の条件の数の上限は 64 です。超えると `E1017`（`cfg_predicate_limit`）です。
- 未知のキー（`target_os = "windows"` など）と書き方の誤り（`not()`、`os = macos` など）は `E0002`（`cfg_attribute_syntax`）、未知の値（`os = "win32"`・`os = "darwin"`、`{...}` を含む補間文字列など）は `E0002`（`unknown_cfg_target_value`）です。条件が成り立たない宣言でも構文解析のときに報告されるので、書き間違いで宣言が気づかれないまま消えることはありません。
- `cfg`・`os`・`arch`・`family`・`all`・`any`・`not` は予約語ではなく、`@cfg(...)` の外では普通の識別子として使えます（`let cfg = 1`）。

### 付けられる宣言と位置

`@cfg` を付けられるのは、`using`、`const`、`const def`、`def`（`pure def`・`export def`・`@cpu` の関数・`@literal def` を含む）、`type`、`record`、`union`、`class`、`instance`、`.tc` のビルダーの演算、すべての `extern` の宣言（`extern def`・`extern view def`・`extern "..." address def`・`extern type`・`extern class`・`extern category`・`extern protocol`・`extern interface`）、`test`、`bench` です。

- `@cfg` は、ほかの属性（`@trusted`・`@link`・`@c_layout`・`@cpu`・`@no_alloc` など）と好きな順序で並べられます。ドキュメントコメントは、ほかの属性と同じく、`@cfg` を含む属性より前に書きます。`using` の前に書ける属性は `@cfg` だけです。
- `@cfg` を付けた `def` は、本体を `=` に続けて書きます（`def f :: T = \x -> ...`）。本体を `fn f x = ...` や `let f = ...` で別に書くシグネチャには付けられません。
- `def rec` の組では、最初の宣言の `@cfg` が組全体に効きます。組の間に `fn` の実装やシグネチャなどほかの宣言を挟んでも、条件は組の `and` に引き継がれます。`and` の宣言には `@cfg` を書かず、本体を `and g :: T = \x -> ...` と書きます。
- 次の位置の `@cfg` は `E0002`（`misplaced_cfg_attribute`）です: `namespace` の宣言、後に宣言がないファイルの末尾、式と文（`let` を含む）、`record` のフィールド、`union` のケース、`class`・`instance`・`extern class`・`extern category`・`extern protocol`・`extern interface` のメンバー、ビルダーの別名（`@alias`）、`fn`・`let`・`and` で別に書いた実装、本体のない `def` のシグネチャ。

### ターゲットごとの処理

すべての宣言は、どのターゲットの実行でも構文解析されます。条件が成り立たない宣言は、名前解決と型検査の前に、その宣言に付いた属性（`@link`・`@weak`・`@trusted`・`@count`・`@last_error`・`@returns_retained`・`@c_layout`・`@cpu`・`@inline`・`@cold`・効果の属性）と一緒にプログラムから除かれます。

- `check`・`build`・`run`・`test`（`--doc` の例を含む）・`bench`・`doc`・`api-diff`（各ターゲットのプロファイル）・`prove`・`kg`・言語サーバーは、ターゲットに残った宣言だけを見ます（`kg diagram transitions` は、知識グラフを作るホストのターゲットの宣言を読みます）。構文の誤りと非正準表記（`E0004`）は、`@cfg` の条件にかかわらずどのターゲットでも報告されます。除いた宣言の名前は参照できず、型検査もコード生成もされません。除いた宣言の名前（同じモジュール、または他モジュールの公開宣言）を参照して `E1002`・`E1004` になるときは、どの条件のもとで宣言されているかを `help` と関連位置（`declared_here`）で示し、修正案（`fixes`）は出しません。除いた `extern` の `@link` のライブラリやフレームワークはリンクされません。`@cfg` を付けた `def` は、生成 IR でもソースの宣言順に並びます。
- 同じ名前の宣言を、条件を変えて並べられます（OS ごとの `def`・`record`・`type`・`extern`・`using`）。名前の重複はターゲットに残った宣言の間でだけ調べ、2 つが同じターゲットに残ると `E1001`（`duplicate_name`）になり、最初の宣言の位置（`first_defined_here`）と、両方に `@cfg` があるときはどちらの条件もこのターゲットで真である注記が付きます。アクティブパターンは `(|Even|Odd|)` のように、書いた名前で示されます。同じ名前のアクティブパターンを条件を変えて並べたとき、診断はターゲットに残った宣言を指します。
- ターゲットに残った宣言は、`@cfg` のない宣言と同じに検査されます（純粋性、所有権、効果の属性、`@trusted` と権限）。
- `tsuzuri fmt` は、条件にかかわらずすべての宣言を整形します（`os = "macos"`、`all(a, b)` の形）。
- `tsuzuri audit` は、ターゲットで除いた `extern` の宣言も、`[sources]` のほかのターゲットのディレクトリの宣言と同じに報告します。宣言は権限 `ffi` の使用の地点になり（許可がなければ `E1036`）、`@trusted` のない宣言は `W1010`（`extern function 'f' is left out by '@cfg' on this target and not marked '@trusted'; review its contract and add '@trusted' above its declaration`）です。報告の `extern` の行には `other target`（JSON は `"inactive":true`）が付きます。除いた `extern category` が拡張するクラスのクラスオブジェクトは、正規順のターゲットプロファイル（`macos-aarch64`・`linux-aarch64`・`linux-x86_64`・`windows-aarch64`・`windows-x86_64`・`wasm32`・`wasm64`）のうち `[sources]` がそのソースを選び、かつカテゴリーと参照先クラスの `@cfg` 条件が成り立つ最初のプロファイルの `using` で解決した実行時の名前で示されます（`extern "NSWindow" class Window` なら `OBJC_CLASS_$_NSWindow`。[`@trusted` と `tsuzuri audit` による監査](../modules/packages.md#trusted-と-tsuzuri-audit-による監査)）。
- `tsuzuri build --emit tzlib` は、`@cfg` を含むソースを書いたとおりに収録します。
- ソースのどれかの本文に語の `cfg`（直前と直後が英字・数字・`_` でない `cfg`）があるプロジェクトでは、`[sources]` のターゲットのキーを持つプロジェクトと同じく、解析のキャッシュがターゲットごとに分かれます（構文解析のキャッシュは共有します）。`load_cfg` のような識別子の一部だけでは分かれません。このようなプロジェクトでは、ホストと違うターゲットの `check`・`build`・`run`・`test` は既定で知識グラフを書かず、知識グラフの `manifest.json` は `"target"` を記録します（[`check` と `audit` の `--target`](../modules/packages.md#check-と-audit-の---target)）。

---

## 静的エフェクト検証（@no_alloc・@no_copy・@no_trap・@terminates）

これら 4 つの属性は、関数本体およびそこから推移的に呼び出されるすべての処理が「特定の効果を起こさないこと」をコンパイラに静的検証させます。生成される機械語は属性の有無で一切変化しません。違反が見つかると、原因となった式と呼び出し経路を添えて `E1031` が報告されます。

```tsuzuri run=1026
@no_alloc
@no_trap
@terminates
def rolling_hash :: [i64] -> i64 = \values ->
    let mut h = 0
    for i in 0 ..< values.length do
        h = h * 31 + values[i]
    h

rolling_hash [1, 2, 3]
```

上記の `values[i]` は `0 ..< values.length` の範囲ループ内にあるため、コンパイラによって境界内であることが静的に証明され、`@no_trap` を通過します。

### 各効果の判定基準

| 属性 | 禁止される操作（検出されると `E1031`） | 許可される主な操作 |
| --- | --- | --- |
| `@no_alloc` | `new`、`Array.init`、環境確保を伴うクロージャ生成・部分適用、文字列連結・補間、再帰共用体構築、64 KiB 超のリテラル、暗黙コピー、`tzroutine` 起動、`@trusted` 未指定の `extern` | 既存バッファへの書き込み、64 KiB 以下でその場読み取りのみのリテラル、スカラー演算 |
| `@no_copy` | 配列 `[T]` やリスト `[\|T\|]` を含む値の要素数比例の暗黙ディープコピー（`W1006` 相当箇所） | `ref` による借用、`Array.copy` / `List.copy` による**明示的**コピー（ただし `alloc` には該当） |
| `@no_trap` | 0 または `-1` でないリテラル以外の整数除算、未証明の添字・スライス、非リテラルステップの `for`、`@checked`、`assert`、`Array.get` 等のトラップしうる関数、`@trusted` 未指定の `extern` | `0 ..< xs.length` や明示的な `if 0 <= i && i < xs.length` 分岐内の配列添字、`if xs.length >= 16 then xs[h & 15]` のように長さの下限に収まるマスク・`ubyte` の添字（[配列](../stdlib/collections/array.md)の境界検査の除去と同じ証明）、0 以上と証明できる `Vec.with_cap`／`Vec.reserve`／`Vec.reserve_mut` の容量と `Parallel.init`／`Parallel.init_with`／`Parallel.init_with_worker` の個数、静的リファインメント（`{ v: T \| P }`・`@newtype`・`@refines`・`@returns`）から内蔵ソルバーが証明した範囲内添字・非ゼロかつ非 `MIN / -1` 除数・非負長さ・非オーバーフロー `@checked` 算術、`while i <= xs.length - 16` の中の `Simd.load xs i` のように範囲内と証明された [Simd](../stdlib/numeric/simd.md) の読み書き、`while pos >= 0 && pos <= xs.length - 8` の中の `Bytes.load_u64_le pos xs`・`ref xs[pos ..< pos + 8]` のように範囲内と証明された [Bytes](../stdlib/encoding/bytes.md) の読み書きとスライス、配列全体の排他スライスへの変換（`ref mut [T..]` を受け取る関数へ `ref mut xs` を渡す）、`Array.try_item`、`Array.prefetch_read`・`Array.prefetch_write`、網羅された `match` |
| `@terminates` | `while` / `while let` ループ、利用者定義 `Iterator` の `for ... in`、直接・相互再帰、型の上で引数の位置を奇数回通って自分自身の関数型へ戻れる関数値の呼び出しおよび関数値を含みうる型の `Arc.new_cyclic`、チャネル・ロック・ネットワーク `accept` 等の外部事象待機、`@trusted` 未指定の `extern` | 整数範囲 `for`、配列・リスト・`Vec`・文字列に対する有界な `for x in`、早期リターン `return`、`IO.puts` |

なお、早期リターン `return` 自体は `alloc`・`copy`・`trap`・`diverge` のいずれの効果も追加せず、確保を行わない `Iterator.next` とループ本体による `for ... in` は `@no_alloc` を通過します。同様に、所有値引数を取る名前付き関数（利用者の `def`・ジェネリック `def`・組み込み関数）を `Array` / `List` の既定読み取りコールバックへ渡す際の引数適合アダプタも捕捉環境を持たない直接呼び出しとして生成されるため、`alloc` 効果を追加せず `@no_alloc` を通過します（関数本体が確保する場合や部分適用は `E1031`）。高階関数に効果属性を付けた場合、引数として受け取ったコールバック関数の効果は**呼び出し箇所**で検査されます。そのため、コールバック引数を呼ぶ効果属性付き関数を未適用の関数値としてレコードに格納したり返却したりすると、呼び出し側を追跡できなくなるため `E1031`（`effect_unknown_callee`）で拒否されます。1 回の解析で 65,536 関数または 16,777,216 式を超えると `E1017`（`effect_summary_limit`）になります。また、一度も実体化されないジェネリック関数や `const def` に付けた場合は `W1008` で通知されます。

### パイプラインの効果

パイプライン `x |> f a` は、対応する呼び出し `f a x` と同じ効果を持つ式として検査されます。

- 名前付き関数へすべての引数が渡るパイプライン（2 引数の `add` に対する `x |> add 1`）は 1 回の直接呼び出しになり、部分適用のクロージャが生成されないため、`@no_alloc` を通過します。関数型の引数 `f` に対する `n |> f` も、`f n` と同じく関数値が複製されないため通過します。
- 結果がまだ引数を受け取るパイプライン（2 引数の `add` に対する `x |> add`、3 引数の `add3` に対する `x |> add3 1`）と、右辺が関数値の部分適用であるパイプライン（引数やローカル束縛の関数値 `g` に対する `x |> g a`）は、クロージャが生成されるため `alloc` 効果を持ちます。`@no_alloc` の関数では `E1031`（`effect_alloc_in_no_alloc`）になります。

```tsuzuri run=25
def add :: i64 -> i64 -> i64 = \a b ->
    a + b

def add3 :: i64 -> i64 -> i64 -> i64 = \a b c ->
    a + b + c

@no_alloc
def bump :: i64 -> i64 = \n ->
    n |> add 1 |> add3 1 2

@no_alloc
def apply_twice :: (i64 -> i64) -> i64 -> i64 = \f n ->
    n |> f |> f

bump 10 + apply_twice (add 5) 1
```

次の `partial` は、パイプラインの結果が 1 引数の関数値になるため、`@no_alloc` を通過しません。

```text
def add :: i64 -> i64 -> i64 = \a b ->
    a + b

@no_alloc
def partial :: i64 -> (i64 -> i64) = \n ->
    n |> add
```

```text
./Main.tz:6:5: error[E1031]: 'Main.partial' is marked '@no_alloc' but this expression needs a closure environment; use a named function, or a lambda that captures nothing
  6 |     n |> add
    |     ^
  note: required by this attribute
    --> ./Main.tz:4:1
  4 | @no_alloc
    | ^
  help: use a named function, or a lambda that captures nothing
```

---

## FFI・レイアウト・JSON・ビルダー別名属性

### @trusted・@count・@c_layout・@link・@weak（ネイティブ連携）

C ABI やホスト環境との相互運用では、以下の属性を組み合わせて安全性とメモリ配置を制御します（詳細は[ネイティブ相互運用](../compiler/native-interop.md)を参照）。

```tsuzuri
@c_layout(pack = 1)
record PacketHeader { tag: i8u, length: i32u }

@trusted pure no_alloc no_trap terminates
@count(1, i32)
extern "crc32_buf" def c_crc32 :: ref [i8u] -> i32u
```

- **`@trusted [性質...]`**: `extern` 関数・`extern type`・`extern class`・`extern category` の直前に置き、ホスト側の実装コントラクトを人間が監査済みであることを記録します（未付与の外部宣言は `--warn untrusted-extern` や `tsuzuri audit` で `W1010` の対象になります）。`extern` 関数では同じ行に `pure`・`no_alloc`・`no_copy`・`no_trap`・`terminates` を列挙することで、対応する `pure def` やエフェクト属性付き関数からの呼び出しが許可されます（配置や性質名の誤りは `E1037`）。
- **`@link("名前")` / `@link(framework = "名前")`**: 明示リンク名を持つ `extern "symbol" def`、C データシンボル（`extern "symbol" view def`）、または `export` でない `extern class`（シンボルはクラスオブジェクトの `OBJC_CLASS_$_<実行時名>`）の直前に高々 1 つ配置します。そのシンボルが最終成果物へ到達したときに限り、ネイティブリンク引数へ `-l<名前>`、または macOS の `-framework <名前>` を自動付与します（CLI の `-l` / `--framework` と重複する指定は自動的に重複排除されます）。構文誤りは `E0002`（`link_attribute_syntax`）、対象外宣言への付与は `E0002`（`misplaced_link_attribute`）、非 macOS ネイティブターゲットでの `framework` 到達は `E2000`（`link_framework_target`）、WebAssembly での到達は `E2000`（`link_attribute_wasm`）となります。到達した `extern class` は Objective-C の使用なので、macOS 以外のターゲットでは先に `E1008`（`abi_apple_only`・`abi_native_only`）になります。
- **`@weak`**: Apple ターゲット（macOS Arm64）では、明示リンク名を持つ `extern "symbol" def`、`Maybe` を返す C データシンボル、または `extern class`（実行時クラス名文字列は省略可能で、省略時は型名が使用される）の直前に置き、対象シンボルを Mach-O の weak import にします。実行環境の OS バージョンにシンボルが存在しない場合、関数呼び出しおよびクラス参照では `the weak symbol '<sym>' is not available on this system` を出力してトラップし、データシンボルの読み取りでは安全に `None` を返します。引数指定は `E0002`（`weak_attribute_syntax`）、対象外宣言への付与は `E0002`（`misplaced_weak_attribute`）、リンク名なしの関数は `E1008`（`weak_needs_symbol`）、`Maybe` 以外のデータシンボルは `E1008`（`weak_data_symbol_result`）、`@trusted no_trap` との併用は `E1037`（`trusted_no_trap_weak`）となり、非 Apple ターゲットや WebAssembly で到達した場合は `E1008`（`abi_apple_only` / `abi_native_only`）になります（[Objective-C 連携](../compiler/objective-c.md)）。
- **`@returns_retained` / `@returns_not_retained`**: Objective-C オブジェクトを返す `extern` 関数、または `extern class` / `extern category` のメソッド宣言の直前に置き、戻り値オブジェクトの参照カウント規約を明示します。`@returns_retained` は呼び出し側が所有権を受け取る `+1` 戻り値（Clang の `NS_RETURNS_RETAINED` 相当）、`@returns_not_retained` は受領直後に `objc_retain` を行う `+0` 戻り値を表します（省略時は `extern` 関数が `+0`、メソッドが Cocoa のメソッドファミリ規則に従います）。重複や同時指定は `E0002`（`returns_retained_conflict`）、対象外宣言への付与は `E0002`（`misplaced_returns_retained_attribute`）、オブジェクト以外の戻り値型への付与は `E1008`（`objc_returns_retained_not_object`）です（[Objective-C 連携](../compiler/objective-c.md)）。
- **`@count(位置, 型)`**: `extern` 関数の 1 始まり引数位置にあるバッファ引数（`ref [T]`、`ref mut [T..]`、`ref string`、`ref utf8string`）に対し、C 関数へ渡す要素数引数の型を `i32`・`i32u`・`i64`（既定）・`i64u`、または省略の `none` から指定します（誤りは `E1008` / `E0002`）。
- **`@c_layout` / `@c_layout(pack = N)`**: `record` 宣言の直前に置き、フィールドを宣言順かつ C 標準アライメント（`pack = N` では `1`・`2`・`4`・`8`・`16` バイト上限）で配置します。`string` や `bool`、型パラメータを含むレコードには指定できません（`E1008`）。

### @json（JSON シリアライズ名のカスタマイズ）

`deriving (Encode, Decode)` を持つレコードのフィールドや共用体のケースの前に `@json "キー名"` を置くと、Tsuzuri 上の識別子を変えずに JSON 入出力時のキー名・タグ名だけを変更できます（`Encode` / `Decode` の `deriving` 指定がない型や名前の重複は `E1025`）。

```tsuzuri run=%7B%22user_id%22%3A7%2C%22name%22%3A%22Ann%22%7D%20%22done%22
record User { @json "user_id" id: i64, name: string } deriving (Encode, Decode)
union JobState = Queued | @json "done" Completed deriving (Encode, Decode)

let u = User { id: 7, name: "Ann" }
let u_json = Result.get (Json.serialize (ref u))
let s_json = Result.get (Json.serialize (ref Completed))

$"{String.from_utf8 (ref u_json)} {String.from_utf8 (ref s_json)}"
```

### @alias（コンピュテーション式ビルダーの小文字別名）

コンピュテーション式ビルダーを定義する `.tc` ファイルのトップレベルに `@alias 小文字名` を記述すると、モジュール名 `Builder { ... }` に加えて `小文字名 { ... }` でも同じビルダーを呼び出せます（`.tz` や `.tt` に置くと `E1018`）。実例と名前解決規則は[コンピュテーション式](./computation-expressions.md)を参照してください。

---

## パッケージ配布とカプセル化属性（`@inlinable`・`@opaque`）

クローズド配布パッケージ（[`.tzapi`](../modules/packages.md#クローズド配布パッケージtzapi)）で、利用側へ本体を公開してよい関数と、パッケージ境界の外へ内部表現を秘匿する型を明示するために `@inlinable` と `@opaque` を使用します。

### `@inlinable`（公開関数本体のパッケージ外保持許可）

トップレベルの公開 `def`（`pure def`・`io def`・`const def`・`.tc` ビルダー操作を含む）の直前に引数なしの `@inlinable` を付与すると、`.tzapi` 出力時にその関数の本体ソースが保持されます。

- **`.tzapi` 出力時の必須対象（`E1011`）**: 公開ジェネリック関数、公開 `const def`、および `.tc` ビルダー操作は呼び出し側での単相化・定数評価・展開に本体が必要なため、`tsuzuri build --emit tzapi` を実行するパッケージでは `@inlinable` の付与が必須です（未付与は `E1011` `tzapi_requires_inlinable`）。
- **配置と併用制約（`E0002`）**: 引数付き指定、トップレベル `def` 以外への付与、重複指定、および `@inline(never)` との併用は `E0002`（`invalid_inlinable_attribute`）になります。
- **非公開参照の禁止（`E1004`）**: `private def` への付与、ならびに `@inlinable` 宣言のシグネチャ・コントラクト・本体から同一パッケージ内の `private` 宣言（本体内の `private type` エイリアスを含む）や自パッケージの `@opaque` 型の構築・フィールド参照・更新・パターン分解を参照した場合は `E1004`（`inlinable_references_private`）で拒否されます。

### `@opaque`（公開型のパッケージ境界秘匿）

型パラメータもリージョンパラメータも持たない公開の `record` または `union` の直前に引数なしの `@opaque` を付与すると、フィールド構成やバリアント構成が宣言元パッケージ内にとどまり、別パッケージから直接参照できなくなります。

- **適用条件（`E0002`）**: `private` 型、ジェネリック型、リージョン付き型、`@c_layout`・`@packed`・`@soa`・`@newtype` との併用、および借用参照（`ref T`・`ref mut T`・借用 `dyn`）を直接または推移的に保持する型には付与できません（`E0002` `invalid_opaque_attribute`）。
- **アクセス境界（`E1004`）**: 宣言元パッケージ内の通常関数では構築・フィールド参照・更新・パターン分解を行えますが、別パッケージからこれらの操作を行うと `E1004`（`opaque_type_internals_private`）になります。
- **API 互換性**: `tsuzuri api-diff` では、既存公開型への `@opaque` 追加や公開関数からの `@inlinable` 削除が `breaking`、逆向きの変更は `non-breaking` と判定されます（[安定性と互換性ポリシー](../compiler/stability.md#変更の判定基準サマリー)）。

```tsuzuri run=50
@opaque
record Meter { raw: i64 }

def make_meter :: i64 -> Meter = \v -> Meter { raw: v }

def meter_value :: ref Meter -> i64 = \m -> m.raw

@inlinable
def add_meters :: ref Meter -> ref Meter -> i64 = \a b ->
    meter_value a + meter_value b

let a = make_meter 18
let b = make_meter 32
add_meters (ref a) (ref b)
```

## 関連項目

- [関数](./functions.md)
- [演算子と式](./operators.md)
- [束縛と値](./bindings-and-values.md)
- [コンピュテーション式](./computation-expressions.md)
- [エラー処理と例外](./error-handling.md)
- [リソース管理とアサーション](./resources-and-assertions.md)
- [型クラスと制約](../types/type-classes.md)
- [リファインメント型と `@newtype`](../types/refinement-types.md)
- [ドキュメントコメント](../modules/doc-comments.md)
- [Json](../stdlib/encoding/json.md)
- [Gen](../stdlib/testing/gen.md)
- [ネイティブ相互運用](../compiler/native-interop.md)
- [診断コード一覧](../compiler/diagnostics.md)

# 関数型の書き方の性能指針

ループ・畳み込み・再帰で値を組み立てる書き方には、コンパイラによって線形時間のコードへ置き換えられる形と、実行時間が要素数の 2 乗に比例したまま残る形があります。本ページでは、2 乗時間になる書き方とその検出方法（`--warn perf` の警告 `W1016`）、コールバックの渡し方による呼び出しコストの違い、速度を測るときのビルド条件をまとめます。

## 要点

- 配列・文字列への追記は値全体のコピーを伴い、リストの添字アクセスはチャンクを先頭からたどります。これらをループや再帰の中で繰り返すと、実行時間が要素数の 2 乗に比例します。
- `tsuzuri check . --warn perf` を実行すると、最適化ビルドでも線形時間にならない箇所が警告 `W1016` として報告され、`help` に線形時間の書き方が表示されます。生成コードは変わりません。
- ラムダ式か関数名を高階関数へ直接渡すと、呼び出し元ごとに特殊化された直接呼び出しになります。実行時の条件で選んだ関数値と、レコードのフィールドに入れた関数値は、間接呼び出しのまま残ります。
- 速度と計算量は、`tsuzuri build -O3` で作った実行ファイルで測ります。

---

## 実行時間が要素数の 2 乗に比例する書き方

次の表の「線形時間になる条件」を満たす形は、コンパイラによって線形時間のコードへ置き換えられます。条件を満たさない形は、実行時間が要素数の 2 乗に比例し、`--warn perf` を指定すると `W1016` として報告されます。

| 書き方 | 線形時間になる条件 | 条件を満たさないときの書き方 | `W1016` の種類 |
| --- | --- | --- | --- |
| ループと `Array.fold` の中の追記（`acc = Array.append (ref acc) (ref [x])`、`out = out + piece`、`out = $"{out}{piece}"`） | `-O1`〜`-O3` のビルドで、ループがその変数へ追記するほかは読み取りだけを行う（条件の全体は [ループ内の追記と容量を倍に増やすバッファ](../ownership/memory-layout.md#ループ内の追記と容量を倍に増やすバッファ)） | 要素を `Vec.push_mut` で集めて `Vec.to_array` で 1 回だけ配列にする。文字列は部品を `Vec<string>` に集めて `String.concat` または `String.join` で 1 回だけ連結する | `quadratic_append` |
| 自己末尾再帰の引数へ追記して渡す呼び出し（`go (Array.append (ref acc) (ref [x])) rest`、`go (acc + piece) rest`） | なし（呼び出しのたびに全体がコピーされる） | 引数を `Vec<T>` または `Vec<string>` にして、再帰の終わりで 1 回だけ変換する | `quadratic_append` |
| 所有配列 `own [T]` の残り（`[v, ..rest]` の `rest`、`ref xs[1..]`）を渡す自己呼び出し | 自己呼び出しが関数の最後の処理であるか、その結果を整数の `+`・`*`・`&`・`\|`・`^`、`List.cons`、コンストラクタの 1 つだけが受け取り、関数がその仮引数を読み取るだけである。結果を受け取る演算がある場合は、関数の本体に `return` がないことも条件になる（[所有配列の一部を渡す自己末尾呼び出し](./functions.md#所有配列の一部を渡す自己末尾呼び出し)） | 仮引数を `ref [T]` にする | `quadratic_array_part_copy` |
| ループのカウンタによるリストの添字アクセス（`xs[i]`、`List.item i xs`、`List.try_item i xs`。`i + 1` や `2 * i` のように、カウンタとともに増減する添字を含む） | リストが 1 つのチャンクである（リテラル、`Array.to_list`、`List.map` のように一度に作ったリスト）。`List.cons` で要素を追加したリストでは、添字より前のチャンクの数だけたどる | `for x in xs` または `List.fold` で走査する。添字が必要なときは `List.to_array` で 1 回だけ配列にする | `quadratic_list_index` |

### `--warn perf` による検出（`W1016`）

`--warn perf` は `check`・`build`・`run`・`test` で指定できます。利用者のモジュールの中で実行時間が要素数の 2 乗に比例する箇所が、ソース位置ごとに 1 件報告されます（同じ位置がジェネリック特殊化で複数に展開されても 1 件です）。このオプションを指定しても、生成コードは変わりません。

次のプログラムは、`W1016` の 3 種類をすべて含みます。

```tsuzuri run=%5B2%2C%204%2C%206%5D%20-3%206
def rec collect :: own [i64] -> ref [|i64|] -> [i64] = \acc xs ->
    match xs with
    | [||] -> acc
    | x :: rest -> collect (Array.append (ref acc) (ref [x * 2])) (ref rest)

def rec count_rest :: own [i64] -> i64 = \xs ->
    match xs with
    | [] -> 0
    | [_, ..rest] -> count_rest rest - 1

def total_by_index :: ref [|i64|] -> i64 = \xs ->
    let mut total = 0
    for i in 0 ..< xs.length do
        total += xs[i]
    total

let xs = [|1, 2, 3|]
let doubled = collect [] (ref xs)
$"{doubled} {count_rest [1, 2, 3]} {total_by_index (ref xs)}"
```

```text
$ tsuzuri check Main.tz --warn perf
./Main.tz:4:28: warning[W1016]: this self call passes the array on with elements appended, which copies the whole array on every call (quadratic); carry a 'Vec' instead
  4 |     | x :: rest -> collect (Array.append (ref acc) (ref [x * 2])) (ref rest)
    |                            ^
  help: take a 'Vec' parameter, extend it with 'Vec.add', and convert once with 'Vec.to_array' where the recursion ends

./Main.tz:9:33: warning[W1016]: this self call copies the rest of the array on every call, which is quadratic; take the array as 'ref [T]' instead
  9 |     | [_, ..rest] -> count_rest rest - 1
    |                                 ^
  help: a 'ref [T]' parameter takes the rest of a pattern or a slice without a copy; an owned parameter does so only where the call is the last thing that the function does

./Main.tz:14:18: warning[W1016]: this index walks the chunks of the list from its head on every round, which is quadratic for a list of many chunks; iterate the list or index an array
  14 |         total += xs[i]
     |                  ^
  help: iterate with 'for x in list' or 'List.fold', or convert once with 'List.to_array' and index the array
```

`--json` を併用すると、各警告の `kind` に種類（`quadratic_append`・`quadratic_array_part_copy`・`quadratic_list_index`）が入ります。`help` に従って書き換えたプログラムは、同じ結果を線形時間で計算し、`W1016` は報告されません。

```tsuzuri run=%5B2%2C%204%2C%206%5D%20-3%206
def rec collect :: own Vec<i64> -> ref [|i64|] -> [i64] = \acc xs ->
    match xs with
    | [||] -> Vec.to_array acc
    | x :: rest -> collect (Vec.add (x * 2) acc) (ref rest)

def rec count_rest :: ref [i64] -> i64 = \xs ->
    match xs with
    | [] -> 0
    | [_, ..rest] -> count_rest rest - 1

def total :: ref [|i64|] -> i64 = \xs ->
    let mut sum = 0
    for x in xs do
        sum += x
    sum

let xs = [|1, 2, 3|]
let doubled = collect (Vec.empty()) (ref xs)
$"{doubled} {count_rest (ref [1, 2, 3])} {total (ref xs)}"
```

### `W1016` として報告されない形と検出されない形

`W1016` として報告されるのは、`tsuzuri build -O3` のネイティブビルドで線形時間にならない箇所だけです。次の形は報告されません。

- 容量を倍に増やすバッファへ置き換えられた追記と、`List.cons` で先頭へ追加して最後に `List.rev` へ渡す形。
- ループの途中で `line = ""` のように作り直す変数への追記（行バッファのように、長さが反復回数に比例しない変数）。
- 自己呼び出しが末尾位置以外にもある関数の引数への追記（木構造をたどる再帰で、パスへ要素を追加して渡す形）。
- 固定個でない要素を除くスライスを渡す自己呼び出し（`ref xs[..<middle]` で半分に分ける分割統治）。
- 1 ずつ進めるカウンタ以外の値によるリストの添字アクセス（二分探索の中央の添字、`for x in xs` の要素）、カウンタとともに増減するとは限らない添字によるアクセス（`xs[i % 2]`、`xs[(i as i8u) as i64]`、`xs[table[i]]`）と、ループの中で作るリスト・変更するリストの添字アクセス。

次の形は 2 乗時間になりますが、検出されません。

- 名前付きの関数を渡した畳み込みの中の追記。
- 先頭への追加（`Array.append (ref [x]) (ref acc)`）。
- コールバックの引数を添字にするリストの読み取り（`Array.init n (\i -> List.item i xs)`）。
- 終端を含む `..` または末尾からの位置 `^k` で残りを指定するスライスを渡す自己呼び出し（`ref xs[..xs.length - 2]`）。

`-O0`・`-Os`・`-Oz` のビルドとヒープに上限のある WebAssembly では、追記の置き換えが行われないので、`W1016` として報告されないループの追記も 2 乗時間になります（`tsuzuri test` の既定は `-O0` です）。

### 置き換えによる命令数の変化

追記と所有配列の残りの受け渡しについて、線形時間への置き換えがない場合とある場合の命令数は次のとおりです（macOS arm64、`-O3`、`/usr/bin/time -l` の `instructions retired`。プログラム全体の値で、単位は 100 万命令）。

| 書き方 | 要素数 | 置き換えなし → あり |
| --- | ---: | ---: |
| `Array.fold` で 1 要素ずつ `Array.append` する（200 回の反復） | 64,000 | 163,481.86 → 108.80 |
| `Array.fold` で補間文字列へ追記する（5 回の反復） | 64,000 | 6,203.14 → 100.49 |
| 所有配列を `[v, ..rest]` で分解する自己末尾再帰 | 100,000 | 7,675.30 → 12.16 |

置き換えがない場合の 2 つの畳み込みは、要素数を 2 倍にすると 1 要素あたりの命令数が 1.80〜1.89 倍になっていました。

---

## コールバックを渡す書き方

利用者が定義した高階関数は、コールバックの仮引数に `own` を付けた場合も、修飾子を付けない引数（読み取り専用の共有借用渡し）にした場合も、関数がその引数を呼び出すだけで保存も返却もしないとき、呼び出し元のラムダ式や関数ごとに特殊化されます。ループの中の呼び出しは直接呼び出しになり、捕捉した配列は複製されません。

```tsuzuri run=30%2014
def sum_by :: (i64 -> i64) -> ref [i64] -> i64 = \f xs ->
    let mut total = 0
    for x in xs do
        total += f x
    total

let scale = 3
let xs = [1, 2, 3, 4]
let direct = sum_by (\x -> x * scale) (ref xs)
let chosen = if scale > 2 then (\x -> x + 1) else (\x -> x - 1)
$"{direct} {sum_by chosen (ref xs)}"
```

`direct` のようにラムダ式を直接渡す呼び出しは、特殊化の対象です。`chosen` のように実行時の条件で選んだ関数値を渡す書き方と、レコードのフィールドに入れた関数値を渡す書き方では、要素ごとの間接呼び出しが残ります。

この特殊化がない場合とある場合の計測値は次のとおりです（`tsuzuri build -O3`。命令数比は、同じ処理を手続き型のループで書いたプログラムを 1 とした値）。

| 書き方 | 命令数比（特殊化なし → あり） | 確保回数（10 回の反復。特殊化なし → あり） |
| --- | ---: | ---: |
| 仮引数で受け取った関数値を `Array.fold` へ渡す | 14.83 → 0.83 | 20,000,010 → 10 |
| 修飾子を付けない引数へ、変数を捕捉するラムダ式を渡す | 1.00 → 1.00 | 10,000,000 → 0 |
| 配列を捕捉する 2 引数のラムダ式を、修飾子を付けない引数へ渡す | 1,417 → 1.00 | 2,000,021 → 1 |

間接呼び出しが残る書き方の命令数比は、同じ計測で、実行時の条件で選んだ関数値が 2.17、レコードのフィールドに入れた関数値が 3.33 です。ループの中で呼び出す関数が決まっているときは、ラムダ式か関数名を高階関数へ直接渡します。特殊化されずにクロージャ呼び出しのまま残るコールバックは、[`check --report specialization`](../compiler/cli.md#--report-specializationクロージャ呼び出しのまま残るコールバック) で確認できます。

---

## 速度を測るビルド条件

速度と計算量は、`tsuzuri build -O3` で作った実行ファイルで測ります。`-O0` のビルドでは型付き AST の簡約と追記の置き換えが行われず、`-Os`・`-Oz` のビルドでは簡約がループ融合の成立した関数だけに適用されて追記の置き換えが行われないので、同じプログラムでも命令数が増えます。

| ビルド条件 | 型付き AST の簡約・ループ融合・追記の置き換え |
| --- | --- |
| `tsuzuri build -O1`〜`-O3` | 実行される |
| `tsuzuri run`（`-O3` に `--trap-info` を付けたビルド）、`-g`・`--overflow-report` を付けた `-O1`〜`-O3` | 実行される（トラップの位置と折り返しの報告地点は変わらない） |
| `--coverage` を付けた `-O1`〜`-O3` | カバレッジが実行回数を数える関数（ルートパッケージの関数とラムダ式）は書き換えられない |
| `-Os`・`-Oz` | ループ融合が成立した関数だけに簡約と融合が適用される。要素の式を複製する融合（0 除算などでトラップしうる変換の後に早期終了する形や、中間配列を 2 か所以上で読む形）と、追記の置き換えは実行されない |
| `-g` なしの `-O0` に `TSUZURI_SIMPLIFY=light` を指定したビルドと `tsuzuri test` | 簡約と融合が実行される。追記の置き換えは実行されない |
| `-O0`（`tsuzuri test` の既定）、`tsuzuri test -g` のランナー | 実行されない |

ヒープに上限のある WebAssembly（`--allocator host` 以外）では、追記の置き換えだけが行われません。

各オプションとの関係の詳細は [型付き AST 簡約フラグ](../compiler/options.md#型付き-ast-簡約フラグtsuzuri_simplify) を参照してください。ストリーム融合されなかった箇所と、最適化パスが上限に達した箇所は、[`check --report fusion`・`--report budgets`](../compiler/cli.md#並列化と最適化のレポート--report) で確認できます。

## 関連項目

- [関数](./functions.md)
- [ラムダ式とクロージャ](./lambdas.md)
- [ループと反復](./loops.md)
- [メモリレイアウトとアロケータ](../ownership/memory-layout.md)
- [CLI とサブコマンド](../compiler/cli.md)
- [コンパイラオプションと環境変数](../compiler/options.md)
- [診断コード](../compiler/diagnostics.md)
- [Vec](../stdlib/collections/vec.md)
- [List](../stdlib/collections/list.md)
- [Array](../stdlib/collections/array.md)

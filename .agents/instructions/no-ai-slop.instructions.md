---
name: no-ai-slop
description: Tsuzuri リファレンスのコード例と検証スクリプト（JavaScript）で AI Slop を混入させないための Custom Instructions
applyTo: "**"
---

# No AI Slop

リファレンスページ（`docs/**/*.md`・`README.md`）内の Tsuzuri コード例および生成・検証スクリプト（`scripts/*.mjs`）を変更するときは、次のルールに従う。

## 実在する Tsuzuri 構文・標準 API を使い、識別子や構文を捏造しない

- コード例を書く前に、コンパイラ本体（`tatsuya-midorikawa/tsuzuri-lang` の `std/`・`_docs/language.md`）のシグネチャと引数順序（主語末尾規約: `docs/stdlib/conventions.md`）を確認する。
  - CRC32・バイト検索・スライス比較・一括コピーを示す例では、手書きの要素ループではなく `Checksum.crc32`・`Bytes.find`・スライスの `Eq` / `Ord`・`Array.blit` を使う。
  - 他言語の型名や構文を混ぜない（Tsuzuri の型パラメータは `<T>` ではなく `<'a>` または `<const N: i64>` と書き、0 引数定義の呼び出しは F# 風の `Vec.empty ()` ではなく空白なしの `Vec.empty()`・`Default.default()` と書く。JavaScript で存在しないプロパティを `delete` しない）。
  - コンパイルエラー（`E1006` 等）を意図的に示す例を除き、`` ```tsuzuri `` コードフェンスはすべて行頭（第 1 列）から開始し、`scripts/check-docs.mjs` の検査を通す。

## 構造化データを場当たり的な文字列切り出しで処理しない

- `tsuzuri explain --catalog --json` などの JSON / JSONL 出力は、部分文字列検索ではなく `JSON.parse` でパースしてフィールドを読む。
- Tsuzuri 本体に新しい関数修飾子や属性（`io def`・`@no_alloc`・`@inline` など）が追加されたときは、`scripts/gen-docs.mjs` の `parseStdPage` など宣言抽出パターンを同じ変更で同期する。
- `<!-- generated:NAME -->` … `<!-- /generated:NAME -->` ブロックを手作業で編集せず、必ず `node scripts/gen-docs.mjs` で決定論的に生成する。

## 重複コードを即座に集約し、不要な再計算・往復変換を排除する

- `scripts/` 間で共通のヘルパ関数（コンパイラ解決・ブロック走査など）は `scripts/gen-docs.mjs` のエクスポート関数を再利用し、別スクリプトへ複製しない。ヘルパを抽出したときは抽出元のインライン実装を同じ編集で削除する。
- 同じ引数のコンパイラ起動（`explain --catalog --json`・`doc std`・`--help`・`--version`）や同じ Markdown ファイルの見出しアンカー抽出をループ内で繰り返さず、1 回の実行につき 1 回だけ実行してキャッシュする。ループ直下で固定パターンの `new RegExp` や同期ディスク読み込みを繰り返さない。
- Tsuzuri コード例に無意味な往復変換や中間コレクション生成を書かない（`Vec.to_array (Vec.of_array items)`、`Maybe.get x |> Maybe.Some`、文字検査のためだけの `String.chars` 配列確保を避ける）。
- API 移行後に別関数をそのまま呼ぶだけの 1 行ラッパ関数、別名（`const alias = original;`）、利用箇所のない再エクスポートを残さない。

## 制御フローを平坦に保ち、警告隠しと根拠のない防御分岐を書かない

- Tsuzuri コード例では Linux kernel coding style 適合スタイル（`def name :: Type = \args ->` の 1 行ヘッダ＋ 4 スペースインデント、制御ネスト 3 段以内、`else` の次行への `if` ネストではなく `elif`）を守る。
- JavaScript スクリプトで未使用の変数や引数を `void name;` で黙らせず、定義と呼び出し側から削除する。
- 空の `catch {}` で I/O エラーや実行失敗を握りつぶさない。エラーを無視してよい `catch` では、想定するエラーコードだけを無視して残りを再送出するか、無視する理由をブロック内のコメントに書く。
- 直前の条件分岐や型で既に保証された条件を再検査する到達不能ガードを書かない。

## 破損コメント・実況コメント・内部チケット番号・CRLF 改行を残さない

- コード例やスクリプトの編集時は直上のドキュメントコメントや行コメントを読み直し、文の途中で切れた編集継ぎ目、別の宣言の上に取り残された連続 `/** ... */` コメント、削除済み動作を説明する古いコメントを残さない。
- 感嘆符付きの実況コメント（`// Zero-edit exact match!` など）、文末に `!` を使うコメント、`// Wait: ...`・`// Actually, ...` のような独り言コメントを書かない（`7!` や `let!`・`assert!` のように `!` が表記の一部である箇所は対象外）。
- 変更履歴ページ（`docs/compiler/stability.md`）を除く利用者向けリファレンスページには、内部開発チケット番号や設計決定番号（`GA83`・`PW26`・`D-59` 等）を新規に書かない。
- すべての Markdown・スクリプト・設定ファイルの改行コードは LF（`\n`）に統一し、末尾に改行を置き、CRLF（`\r\n`）を混入させない。

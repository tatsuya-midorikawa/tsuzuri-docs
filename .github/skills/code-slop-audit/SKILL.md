---
name: code-slop-audit
description: "Audit tsuzuri-docs Markdown reference pages (Tsuzuri code fences, formatting, internal ticket leaks) and Node.js verification/generation scripts for AI Slop patterns — non-idiomatic Tsuzuri syntax, no-op round-trips, indented code fences, parser drift in gen-docs.mjs, empty catch blocks, warning-suppression crutches, cheerleader comments, CRLF line endings, and customization mirror drift. Use when asked to check, audit, review, or clean up AI Slop in tsuzuri-docs or before opening a pull request."
argument-hint: "[--diff [BASE]] [--strict] [--json] [report-only | fix]"
---

# tsuzuri-docs AI Slop 監査・改善スキル

リファレンスページ（`README.md`・`docs/**/*.md`）、自動生成・検証スクリプト（`scripts/*.mjs`）、およびカスタム設定ミラー（`.agents/`・`.github/`・`.claude/`）を対象に、AI が混入させやすい低品質なコード例・スクリプト・設定不整合（AI Slop）を機械スキャンと差分精査の 2 段階で検出し、根拠付きで報告または修正する。

## 実行モードと基本原則

- **モード判定**:
  - `report-only`: 利用者が「監査」「チェック」「確認」「レビュー」のみを求めた場合、または `report-only` を指定した場合は、検出箇所（ファイルパス・行番号・問題点・修正方針）の報告のみで完了し、ファイルを書き換えない。
  - `fix`: 利用者が「改善」「修正」「リファクタリング」まで求めた場合（または `fix` 指定時）は、検出した問題を修正し、`scripts/check-docs.mjs` 等で動作を検証する。
- **コンパイラ仕様との整合維持**: Tsuzuri 本体の言語仕様・標準ライブラリの引数順序（`docs/stdlib/conventions.md`）・自動生成ブロック（`<!-- generated:NAME -->`）の決定論性を崩さない。
- **予防ルールとの連携**: 日常の執筆・スクリプト編集時の禁止事項は [no-ai-slop.instructions.md](../../../.github/instructions/no-ai-slop.instructions.md)（Antigravity は [no-ai-slop.md](../../../.agents/rules/no-ai-slop.md)、Claude Code は [no-ai-slop.md](../../../.claude/rules/no-ai-slop.md)）で定義されている。本スキルはその遵守状況を検証する。

---

## Step 1. 自動スキャナの実行

リポジトリルートから同梱の読み取り専用スキャナ [audit-slop.mjs](./scripts/audit-slop.mjs) を実行する。

```sh
# 現在のブランチが origin/main から変更したファイルとカスタム設定ミラーを検査し、違反があれば終了コード 1 を返す
node .claude/skills/code-slop-audit/scripts/audit-slop.mjs --diff origin/main --strict

# リポジトリ全体を検査して JSON で取得する
node .claude/skills/code-slop-audit/scripts/audit-slop.mjs --json
```

スキャナ自身の単体テストは次のコマンドで検証する。

```sh
node --test .claude/skills/code-slop-audit/scripts/audit-slop.test.mjs
```

---

## Step 2. 決定論的違反と構造ホットスポットの判定

`audit-slop.mjs` は、必ず 0 件に保つ機械的違反（`violations`）と、変更時に目視で整理の要否を判断する監視項目（`watches`）を出力する。

### 機械的違反一覧

| 違反 ID | 検査対象 | 検出内容 | 修正方針 |
| --- | --- | --- | --- |
| `crlf_line_endings` | 全 Markdown・スクリプト・設定ファイル | CRLF（`\r\n`）改行の混入 | LF（`\n`）へ統一する |
| `missing_trailing_newline` | `README.md`・`docs/**/*.md` | ファイル末尾の改行欠落 | 末尾に LF（`\n`）を付与する |
| `indented_tsuzuri_fence` | `README.md`・`docs/**/*.md` | 字下げされた ```` ```tsuzuri ```` コードフェンス | 行頭（第 1 列）から開始して `scripts/check-docs.mjs` の検査対象に含める |
| `customization_mirror_drift` | `.agents/`・`.github/`・`.claude/` | Custom Instructions / Skills ミラー間の不一致・欠落 | 3 系統のミラーをバイト単位で一致させる |
| `tz_noop_roundtrip` | Markdown 内の ```` ```tsuzuri ```` フェンス（エラー例を除く） | `Vec.to_array (Vec.of_array ...)`・`Maybe.get x \|> Maybe.Some` 等の往復変換 | 不要な中間変換を除去する |
| `tz_zero_arg_space_unit` | Markdown 内の ```` ```tsuzuri ```` フェンス（エラー例を除く） | 0 引数定義に対する F# 風の `Vec.empty ()`・`Default.default ()` 呼び出し（`E1006`） | 空白なしの `Vec.empty()`・`Default.default()` に修正する |
| `std_doc_syntax_drift` | `scripts/gen-docs.mjs` | `parseStdPage` での `io def` や `@[a-z_]+` 属性行の取りこぼし | 最新の関数修飾子・属性構文と一致させる |
| `discarded_binding` | `scripts/*.mjs` | 未使用警告を消すためだけの `void name;` | 不要な変数・引数を削除して呼び出し側を更新する |
| `empty_catch` | `scripts/*.mjs` | 文もコメントもない `catch {}`・`catch (error) {}` | 想定するエラーコードだけを無視して残りを再送出するか、無視する理由をブロック内のコメントに書く |
| `stacked_doc_comment` | `scripts/*.mjs` | `/** ... */` の直後に別の `/** ... */` が続く箇所 | 上のコメントを本来の宣言の直前へ移すか、削除する |
| `cheerleader_comment` | `scripts/*.mjs` および ```` ```tsuzuri ```` コードフェンス | `// Zero-edit exact match!` 等の実況コメント、文末が `!` の行コメント、`// Wait:`・`// Actually,` 等の独り言コメント | 削除するか、コード例の意図を簡潔に記述する |

### 構造ホットスポット監視項目

- `intra_file_exact_clone`: `scripts/*.mjs` 内で実コード 28 行以上が完全一致して重複している箇所。ヘルパ抽出後の元コード消し忘れがないか確認する。
- `loop_regexp_or_readfile`: `scripts/*.mjs` のループ直下で `new RegExp(` または `readFileSync(` を呼んでいる箇所。ループ外への巻き上げやキャッシュ化を検討する。
- `doc_internal_citation`: 変更履歴（`docs/compiler/stability.md`）以外の利用者向けリファレンスページ内に内部開発チケット番号・決定番号（`GA83`・`PR71`・`D-59` 等）が含まれている箇所。新規追加分であれば内部番号を削り、仕様そのものを記述する。

---

## Step 3. 機械スキャンでは判定できない意味的 AI Slop の精査

自動スキャナを通過した後、変更差分（`git diff origin/main`）を読み、正規表現だけでは判定できない次の 4 項目を精査する。

1. **Tsuzuri コード例の構文・API の正確性**:
   - 型パラメータを Rust 風の `<T>` で書いていないか（Tsuzuri は `<'a>` または `<const N: i64>`）、標準ライブラリの関数が存在しない名前や誤った引数順序になっていないか確認する。
   - `Checksum.crc32`・`Bytes.find`・`Array.blit` など標準関数がある処理を手書きループで冗長に書いていないか確認する。
2. **文章の重複と用語規則（Natural Japanese）**:
   - [natural-japanese.instructions.md](../../../.github/instructions/natural-japanese.instructions.md) に反する学術論文の直訳語（「契約」「名目的」「忘却」「反駁不可能パターン」等）、口語表現（「足す」「回す」「外れる」等）、抽象語（「適切に」「様々な」等）が混入していないか確認する。
   - 同一ページ内でリード文・要点・表が同じ説明を三重に繰り返していないか、またアンカー衝突を起こす同一見出しが重複していないか確認する。
3. **スクリプトの重複起動と構造化データの扱い**:
   - `scripts/*.mjs` で同じ引数のコンパイラ起動や同じ Markdown の見出し解析を複数回繰り返していないか確認する。
   - JSON / JSONL 出力を文字列の部分一致で判定していないか確認する。
4. **編集継ぎ目の破損**:
   - 部分編集によって前後の文脈が噛み合わなくなった段落、削除済みオプションへの言及、`<!-- generated:... -->` ブロックへの手動編集がないか確認する。

---

## Step 4. 修正後の検証とミラー同期

1. リファレンスページまたは `scripts/` を修正した場合は、`AGENTS.md` に従い `node scripts/check-docs.mjs <変更ページ...>`（必要に応じて `node scripts/gen-docs.mjs --check` と `node scripts/check-cli-docs.mjs`）を実行する。
2. `.claude/`・`.agents/`・`.github/` 配下の Custom Instructions または Skills を更新した場合は、3 系統へ同一内容を反映し、`audit-slop.mjs --strict` で `customization_mirror_drift` が 0 件であることを確認する。

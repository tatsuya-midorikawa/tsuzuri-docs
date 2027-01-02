# Development policy

`tsuzuri-docs` はプログラミング言語 **Tsuzuri** の公式日本語リファレンスです（総合目次: `docs/index.md`）。コンパイラおよび標準ライブラリの実装元である `tatsuya-midorikawa/tsuzuri-lang`（`_docs/language.md`・`src/`・`std/`）と仕様・API・診断コード・CLI オプション・バージョン表記を同期します。

- 日本語の文体と用語は `.github/instructions/natural-japanese.instructions.md` に従います。
- コード例と検証スクリプトは `.github/instructions/no-ai-slop.instructions.md` に従います。
- `<!-- generated:NAME -->` と `<!-- /generated:NAME -->` で囲まれたブロック（`diagnostic-kinds`・`complexity:*`）は `node scripts/gen-docs.mjs` で自動生成されます。手で直接書き換えず、再生成して差分がないことを `node scripts/gen-docs.mjs --check` で確認します。
- 実行・型検査対象の ```` ```tsuzuri ```` コードフェンスは必ず行頭（第 1 列）から開始します（字下げされたフェンスは `scripts/check-docs.mjs` で拒否されます）。実行結果を示す例には `run=<期待出力>` を付けて `-O0` と `-O3` の一致を検証し、テスト例には `test "..."` ブロックを使います。
- `docs/stdlib/**` の標準ライブラリモジュールページでは、`docs/stdlib/conventions.md`（主語末尾規約）に沿って関数シグネチャと「引数の順序」節を維持します。
- 利用者向けページ（変更履歴を扱う `docs/compiler/stability.md` を除く）の本文やコード例には、コンパイラ内部の開発チケット番号や設計決定番号（`GA83`・`PW26`・`D-59` 等）を新規に記載しません。

## Verification

変更範囲に応じた検証を完了してから PR を作成します。環境変数 `TSUZURI_BIN` と `TSUZURI_REPO` を省略すると、`.tsuzuri-src` または `../tsuzuri-lang` 配下のコンパイラと標準ライブラリが自動で参照されます。

| 対象 | 実行コマンド |
| --- | --- |
| ページ本文・コード例・リンクの編集 | `node scripts/check-docs.mjs <変更したページ...>` |
| 標準ライブラリ計算量・診断カタログの同期 | `node scripts/gen-docs.mjs`（検査は `node scripts/gen-docs.mjs --check`） |
| CLI・環境変数・診断コード・バージョン・公開標準関数の同期 | `node scripts/check-cli-docs.mjs` |
| GitHub Pages（`_pages/`）仕様バンドルの再生成と検証 | `node scripts/build-pages.mjs` および `node scripts/check-pages.mjs` |
| AI Slop・カスタム設定ミラーの検査 | `node .claude/skills/code-slop-audit/scripts/audit-slop.mjs --strict` |

## CI と PR 運用

- 変更ごとに作業ブランチを切り、`main` へ直接コミットまたは push しません。
- PR では `.github/workflows/reference.yml` が実行されます。`scripts/` を変更しない PR・push では変更された Markdown ページのみに `scripts/check-docs.mjs` が実行され、`scripts/` の変更時・スケジュール実行時・手動実行時には `gen-docs.mjs --check`・`check-cli-docs.mjs`・全ページの `check-docs.mjs` が実行されます。
- レビュー反復と CI 実行を分離して不要な再実行を防ぎます:
  1. ローカル検証を通過させてから PR を作成し、Copilot レビュー対応中のコミットには `[skip ci]` を付けます（最大 3 往復で収束させます）。仕様不整合・コード例の誤り・リンク切れなど実害のある指摘を修正し、範囲外の書き換え要求や到達不能経路への防御コード要求には根拠を示して回答しスレッドを解決します。
  2. レビュー収束後、`[skip ci]` を外したコミットを 1 回 push して CI を通過させます。
  3. PR のタイトル・本文・最終コミットメッセージには `[skip ci]` を残しません（マージコミットに `[skip ci]` が残ると `main` での `push` ワークフローが起動しなくなります）。
- CI の失敗ログは `gh run list --branch <branch>` と `gh run view <id> --log-failed` で直接確認します。赤いジョブを残したままマージしません。

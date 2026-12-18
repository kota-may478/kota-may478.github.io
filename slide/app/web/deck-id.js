// デッキの ID（decks/ からの相対パス。部分は 1 つか 2 つ）の形。デッキの接続口（backend.ts）と、デッキのページの中の Ipe のパネルが
// 保存に使う図の置き場（figure-store.ts）と、一覧（deck-list.ts）と、発表用 HTML の出力名（export.ts）と、
// 手元版と Web 版で共通の画面の PDF の出力名（src/editor/app.ts。手元版では server.ts の CLIENT_FILES で配る）が使うので、
// ほかのファイルを import しない小さな module に置く。

/** ID の部分 1 つ（decks/ の下のフォルダ名 1 つ）に使える形。先頭は英数字で、英数字と . _ - だけ。 */
export const DECK_PART = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * デッキの ID に使える形: 部分 1 つ（decks/<名前>/）か、部分 2 つ（decks/<ディレクトリ>/<名前>/）。各部分は DECK_PART の形。
 * .. と . と空の部分、先頭や末尾の /、3 段以上は通らない。名前の形（日付の有無など）は見ない。
 */
export const DECK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)?$/;

/**
 * ID の最後の部分（一覧のボタンの字と、発表用 HTML と PDF のファイル名に使う）。/ が無ければそのまま。PDF の名前は手元版と Web 版で
 * 共通の画面 src/editor/app.ts が付けるので、手元版の画面からも使う（だから server.ts の CLIENT_FILES で配る）。
 */
export function deckLeaf(id        )         {
  return id.slice(id.lastIndexOf("/") + 1);
}

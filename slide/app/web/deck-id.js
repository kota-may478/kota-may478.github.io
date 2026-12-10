// デッキの ID（decks/ の下のフォルダ名）の形。デッキの接続口（backend.ts）と、デッキのページの中の Ipe のパネルが保存に使う
// 図の置き場（figure-store.ts）の両方が使うので、ほかのファイルを import しない小さな module に置く。

/** デッキの ID（decks/ の下のフォルダ名）に使える形。 */
export const DECK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

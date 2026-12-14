// ステップの変化で即座に切り替わる要素の種類（文字と数式）。appear / disappear / morph のプリセットは解決したうえで長さを 0 にする
// （deck の指定より優先。src/model/resolve.ts）。エディタの書式パネルはこの種類にプリセットの欄を出さない（src/editor/core.ts）。
// 置き場はここ 1 か所で、ブラウザにもそのまま配る（Node の組み込み module を import しない）。
                                             

/** ステップの変化で即座に切り替わる種類。 */
export const INSTANT_KINDS                                  = new Set(["text", "math"]);

// アニメーションのプリセット名（テーマの animation.presets の名前）を、画面に出す日本語の文言へ引く表。
// 下の帯の「切り替え」と、書式パネルの出現・消失・モーフの選択肢が同じ表を使う。deck.json に書くのはプリセット名のままで、
// 変わるのは選択肢の見える文言（option の textContent）だけ。表に無い名前（テーマが足したプリセット）は名前をそのまま出す。
// slide-left などの向きは、プレイヤー（src/player/interp.ts の EFFECT_DIRECTION）で要素が動く向きに合わせる。

/** プリセット名 → 画面の文言。 */
export const PRESET_LABELS                                   = {
  none: "瞬時",
  fade: "フェード",
  "slide-left": "左へスライド",
  "slide-right": "右へスライド",
  "slide-up": "上へスライド",
  "slide-down": "下へスライド",
  smooth: "なめらか",
};

/** プリセット名の画面の文言。表に無い名前（継承した名前を含む）はそのまま返す。 */
export function presetLabel(name        )         {
  return Object.hasOwn(PRESET_LABELS, name) ? PRESET_LABELS[name] : name;
}

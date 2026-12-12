// Web 版の自動保存の時計。デッキを読めた後に main.ts が 1 回だけ起こし、AUTOSAVE_INTERVAL_MS ごとに tick（エディタの autosave）を呼ぶ。
// 保存するかどうかはエディタ（src/editor/app.ts の autosave と、core の autosaveGate）が決める。ここは時計だけを持つ。
// timer は差し替えられる（単体テストは偽の timer を渡す。場面はページの setInterval を読み込みの前に差し替える）。

/** 自動保存の間隔（5 分）。 */
export const AUTOSAVE_INTERVAL_MS = 5 * 60 * 1000;

/** tick を AUTOSAVE_INTERVAL_MS ごとに呼ぶ時計を 1 つ起こす（timer を 1 回だけ呼ぶ）。 */
export function startAutosave(tick            , timer                                               = setInterval)       {
  timer(tick, AUTOSAVE_INTERVAL_MS);
}

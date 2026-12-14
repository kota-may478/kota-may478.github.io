// Web 版の自動保存の時計。デッキを読めた後に main.ts がデッキごとに 1 回起こし（離れるときに止める）、AUTOSAVE_INTERVAL_MS ごとに tick（エディタの autosave）を呼ぶ。
// 保存するかどうかはエディタ（src/editor/app.ts の autosave と、core の autosaveGate）が決める。ここは時計だけを持つ。
// timer は差し替えられる（単体テストは偽の timer を渡す。場面はページの setInterval を読み込みの前に差し替える）。

/** 自動保存の間隔（5 分）。 */
export const AUTOSAVE_INTERVAL_MS = 5 * 60 * 1000;

/**
 * tick を AUTOSAVE_INTERVAL_MS ごとに呼ぶ時計を 1 つ起こす（timer を 1 回だけ呼ぶ）。返す関数で、その時計を止める（clear に timer の答えを 1 回だけ渡す。
 * 2 回目からは何もしない）。デッキを離れるとき（main.ts）に止める。
 */
export function startAutosave(
  tick            ,
  timer                                               = setInterval,
  clear                        = (id) => clearInterval(id                                  ),
)             {
  let id          = timer(tick, AUTOSAVE_INTERVAL_MS);
  let running = true;
  return () => {
    if (!running) return;
    running = false;
    clear(id);
    id = undefined;
  };
}

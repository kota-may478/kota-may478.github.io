// スライドの 1 pt グリッド（純関数）。ブラウザ（エディタ）と Node（検証・丸める道具・テスト）の両方で動く。
// そのため node: の module も resolve.ts も読まない。型は import type の行で読む。
//
// 決まり: 位置（x, y、点列の各点、originOffset）は 1 pt の倍数、ブロックの幅と高さは 2 pt（偶数 pt）の倍数。
// 刻みはテーマの stage.unitsPerPt から導く（位置 = unitsPerPt、寸法 = 2 × unitsPerPt）。数値をほかの場所に直書きしない。
// 幅と高さが偶数 pt なので、標準 9 点の基準点（中央・右・下）も結果として 1 pt の倍数になる。
// 丸めは Math.round(v ÷ 刻み) × 刻み（中間の値は大きい側へ上がる）。-0 は 0 にする。
// 座標の原点は舞台の中心（右と下が正）で、0 はグリッドの点に乗る。
                                              

/** グリッドの刻み（units）。pos は位置、size はブロックの幅と高さ。 */
                                                      

/** 舞台の境界（中心原点の座標）。x と y は左上の最小値、幅と高さは stage の寸法のまま。 */
export function stageBounds(stage                                   )       {
  return { x: -stage.width / 2, y: -stage.height / 2, w: stage.width, h: stage.height };
}

/** 寸法の刻みが位置の刻みの何倍か（偶数 pt）。 */
const SIZE_PER_POS = 2;

/** unitsPerPt（1 pt の units）からグリッドの刻みを作る。 */
export function gridSteps(unitsPerPt        )            {
  return { pos: unitsPerPt, size: SIZE_PER_POS * unitsPerPt };
}

/** v を刻み step の最寄りの倍数へ丸める（中間は大きい側）。 */
export function snapTo(v        , step        )         {
  const r = Math.round(v / step) * step;
  return r === 0 ? 0 : r;
}

/** v が刻み step の倍数か（小数や非有限は外れ）。 */
export function onStep(v        , step        )          {
  return Number.isFinite(v) && Number.isInteger(v / step);
}

export const roundPos = (v        , g           )         => snapTo(v, g.pos);
/** 寸法を最寄りの寸法の刻みへ丸める。最小は寸法の刻み 1 つ。 */
export const roundSize = (v        , g           )         => Math.max(g.size, snapTo(v, g.size));
export const isPos = (v        , g           )          => onStep(v, g.pos);
export const isSize = (v        , g           )          => onStep(v, g.size);

export const roundPoint = ([x, y]       , g           )        => [roundPos(x, g), roundPos(y, g)];
export const isGridPoint = ([x, y]                   , g           )          => isPos(x, g) && isPos(y, g);

/** 矩形（系列の枠を含む）を、x, y は位置、w, h は寸法の刻みへ丸める。 */
export function roundRect(r      , g           )       {
  return { x: roundPos(r.x, g), y: roundPos(r.y, g), w: roundSize(r.w, g), h: roundSize(r.h, g) };
}

/** 矩形の、グリッドに乗らない項目の名前（x, y, w, h の順）。 */
export function rectProblems(r      , g           )                            {
  const out                            = [];
  if (!isPos(r.x, g)) out.push("x");
  if (!isPos(r.y, g)) out.push("y");
  if (!isSize(r.w, g)) out.push("w");
  if (!isSize(r.h, g)) out.push("h");
  return out;
}

/** 幾何の項目（x, y は位置、w, h は寸法）の値をその刻みへ丸める。 */
export function roundField(field                       , v        , g           )         {
  return field === "x" || field === "y" ? roundPos(v, g) : roundSize(v, g);
}

/** 幾何の項目の値が、その刻みに乗るか。 */
export function isGridField(field                       , v        , g           )          {
  return field === "x" || field === "y" ? isPos(v, g) : isSize(v, g);
}

/** 矢印キーの 1 回の移動量（pt）。Shift なしと Shift あり。 */
export const NUDGE_PT = { small: 1, large: 5 }         ;

/**
 * 図の大きさの上限（pt）。スロットの幅と高さ（units）に figureScale を掛け、偶数 pt へ切り捨てる:
 *   CW = 2 × floor(スロットの幅(pt) × figureScale ÷ 2 + 1e-9)、CH も同じ。
 * 1e-9 は、割り切れる値（例 280 × 0.8 = 224）が二進の小数の誤差で 1 つ下に落ちるのを防ぐ分。
 */
export function figureLimit(slotW        , slotH        , figureScale        , unitsPerPt        )                             {
  const evenPt = gridSteps(unitsPerPt).size / unitsPerPt;
  const limit = (units        ) => evenPt * Math.floor((units / unitsPerPt) * figureScale / evenPt + 1e-9);
  return { cw: limit(slotW), ch: limit(slotH) };
}

/** 図の大きさ（pt）が上限に合うか: 「幅 = CW かつ 高さ ≤ CH」または「高さ = CH かつ 幅 ≤ CW」（許容差なし）。 */
export function fitsFigureLimit(wPt        , hPt        , limit                            )          {
  return (wPt === limit.cw && hPt <= limit.ch) || (hPt === limit.ch && wPt <= limit.cw);
}

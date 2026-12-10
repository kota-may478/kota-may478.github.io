// 計算データの系列を、ステージ座標の点列に展開する純関数。展開の処理はこのファイルの 1 か所だけに置く。
// 検証器とレンダラ（src/model/resolve.ts）も、ブラウザのプレイヤー（runtime.ts）も、ここの expandSeries を呼ぶ。
// HTML には、このファイル・interp.ts・runtime.ts を型除去して、この順に連結したものが入る。
// そのため、このファイルは何も import しない（import type も書かない）。必要な型はここで定義する。
// interp.ts、runtime.ts と最上位の名前を重ねないこと（連結すると同じ module の宣言になる）。

/** 正規形の 1 行（列名 → 値）。CSV の値は文字列のまま入っている。 */
                                                        
                                                                         
/** データ空間の範囲。軸ごとに [min, max]。 */
                                                                          
/** 展開の指定。x, y は列名、frame は写像先の枠（ステージ座標）。 */
                                                                                             
/**
 * 展開の問題。
 *   column: 列が無い行がある。number: 数値でない値がある。domain: 範囲の幅が 0、または min ≥ max。
 * row は最初の行の番号（0 から数える）、count は当たる行の数。
 */
                           
                                                                             
                                                                  
/** points は丸めたステージ座標、xs は各行の x 列の値（データ値）。問題があれば points と xs は空。 */
                                                                                                      

const NUMBER_TEXT = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

/** 数値として読む。有限の number、または前後の空白を除いて 10 進の数の形の文字列。それ以外は undefined。 */
export function readNumber(v         )                     {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v !== "string") return undefined;
  const t = v.trim();
  return NUMBER_TEXT.test(t) ? Number(t) : undefined;
}

/** 小数第 2 位に丸める（units）。−0 は 0 にする。 */
function roundUnit(v        )         {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
}

/** 1 列を数値の列として読む。列の欠けと数値でない値を、それぞれ問題 1 件にまとめる。 */
function readColumn(rows                      , column        , problems                 )           {
  const values           = [];
  const missing           = [];
  const bad           = [];
  rows.forEach((row, i) => {
    const n = Object.hasOwn(row, column) ? readNumber(row[column]) : undefined;
    if (!Object.hasOwn(row, column)) missing.push(i);
    else if (n === undefined) bad.push(i);
    else values.push(n);
  });
  if (missing.length > 0) problems.push({ kind: "column", column, row: missing[0], count: missing.length });
  if (bad.length > 0) problems.push({ kind: "number", column, row: bad[0], count: bad.length });
  return values;
}

/** 軸の範囲。明示があればそれ、無ければ値の最小〜最大。幅が 0 以下なら問題にする。 */
function axisRange(axis           , values                   , given                              , problems                 )                   {
  const [min, max] = given ?? [Math.min(...values), Math.max(...values)];
  if (!(min < max)) problems.push({ kind: "domain", axis, min, max });
  return [min, max];
}

/**
 * 系列の行を点列に展開する。決定的で、例外は投げない。
 * 写像は枠への線形写像: X = frame.x + (x − xmin) / (xmax − xmin) × frame.w、
 * Y = frame.y + frame.h − (y − ymin) / (ymax − ymin) × frame.h（データの大きい方が上）。
 * 範囲の既定は全行の最小〜最大で、spec.domain があればそちらを使う。行が無ければ点も問題も無い。
 */
export function expandSeries(rows                      , spec            )                  {
  if (rows.length === 0) return { points: [], xs: [], problems: [] };
  const problems                  = [];
  const xs = readColumn(rows, spec.x, problems);
  const ys = readColumn(rows, spec.y, problems);
  if (problems.length > 0) return { points: [], xs: [], problems };
  const [x0, x1] = axisRange("x", xs, spec.domain?.x, problems);
  const [y0, y1] = axisRange("y", ys, spec.domain?.y, problems);
  if (problems.length > 0) return { points: [], xs: [], problems };
  const { frame: f } = spec;
  const points = xs.map((x, i)                   => [
    roundUnit(f.x + ((x - x0) / (x1 - x0)) * f.w),
    roundUnit(f.y + f.h - ((ys[i] - y0) / (y1 - y0)) * f.h),
  ]);
  return { points, xs, problems };
}

/** 先頭から x ≤ limit が続く点の数。limit が undefined なら全点。 */
export function shownCount(xs                   , limit                    )         {
  if (limit === undefined) return xs.length;
  const i = xs.findIndex((x) => x > limit);
  return i < 0 ? xs.length : i;
}

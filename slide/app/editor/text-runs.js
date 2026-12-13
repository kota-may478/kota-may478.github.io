// 文字の一部の書式（runs）を、直接編集の中で扱う純関数。DOM にも履歴にも触らない。
// 書式は字ごとの書式の列に開いてから操作し、同じ書式の続く字を 1 つの run にまとめ直す。まとめ直した形が保存される形である:
//   start の昇順、空の範囲と書式の無い run は無し、false の bold・italic は書かない、隣り合う同じ書式は 1 つ、改行をまたぐ run は割らない。
// 文を編集したときの追随（adjustRuns）:
//   挿入（start = end = p）では、入れた字は直前の字（p - 1）の書式を継ぐ。run の終わりちょうどで打てば伸び、
//   始まりちょうど（文頭を含む）で打てば伸びずに後ろへずれる。
//   置き換え（start < end）では、入れた字は消した最初の字の書式を継ぐ。削除では縮み、全部消えた run は無くなる。
                                                        

/** 太字と斜体の切り替えの口。 */
                                        

/** 1 字の書式。 */
                                                                

const NONE             = {};

function sameFormat(a            , b            )          {
  return a.bold === b.bold && a.italic === b.italic && a.color === b.color;
}

/** runs を長さ length の字ごとの書式に開く（範囲の外は捨て、重なりは後の run の書式を足す）。 */
function expand(runs                    , length        )               {
  const chars               = Array.from({ length }, () => NONE);
  for (const r of [...runs].sort((a, b) => a.start - b.start)) {
    for (let i = Math.max(0, r.start); i < Math.min(length, r.end); i++) {
      const f             = { ...chars[i] };
      if (r.bold === true) f.bold = true;
      if (r.italic === true) f.italic = true;
      if (r.color !== undefined) f.color = r.color;
      chars[i] = f;
    }
  }
  return chars;
}

/** 字ごとの書式を runs にまとめる（同じ書式の続く字を 1 つにし、書式の無い字は run にしない）。 */
function compress(chars                       )            {
  const out            = [];
  let i = 0;
  while (i < chars.length) {
    let j = i + 1;
    while (j < chars.length && sameFormat(chars[j], chars[i])) j++;
    const f = chars[i];
    if (f.bold === true || f.italic === true || f.color !== undefined) {
      const run          = { start: i, end: j };
      if (f.bold === true) run.bold = true;
      if (f.italic === true) run.italic = true;
      if (f.color !== undefined) run.color = f.color;
      out.push(run);
    }
    i = j;
  }
  return out;
}

/** runs が届く長さ（字ごとに開くときの長さ）。 */
function reach(runs                    , at        )         {
  return Math.max(at, ...runs.map((r) => r.end));
}

/** 保存する形にそろえる（長さ length の文に寄せる）。 */
export function normalizeRuns(runs                    , length        )            {
  return compress(expand(runs, length));
}

/** 文の start..end を長さ insertLength の文字列に置き換えたときの runs（上の追随の決まり）。 */
export function adjustRuns(runs                    , start        , end        , insertLength        )            {
  const [a, b] = [Math.min(start, end), Math.max(start, end)];
  if (runs.length === 0) return [];
  const chars = expand(runs, reach(runs, b));
  const inherit = a < b ? chars[a] ?? NONE : a > 0 ? chars[a - 1] ?? NONE : NONE;
  chars.splice(a, b - a, ...Array.from({ length: insertLength }, () => inherit));
  return compress(chars);
}

/** 選択 start..end の字の全部が flag の書式を持つ。選択が空なら false。 */
export function allHave(runs                    , start        , end        , flag         )          {
  const [a, b] = [Math.min(start, end), Math.max(start, end)];
  if (a === b) return false;
  const chars = expand(runs, b);
  return chars.slice(a, b).every((c) => c[flag] === true);
}

/** 選択 start..end の字の全部が同じ色ならその色。選択が空か、色の無い字や違う色があれば undefined。 */
export function commonColor(runs                    , start        , end        )                    {
  const [a, b] = [Math.min(start, end), Math.max(start, end)];
  if (a === b) return undefined;
  const colors = new Set(expand(runs, b).slice(a, b).map((c) => c.color));
  return colors.size === 1 ? [...colors][0] : undefined;
}

/**
 * 太字か斜体の切り替え。選択の全部が既にその書式なら外し、そうでなければ選択の全部に付ける。
 * 選択が空なら同じ runs を返す。外すのはその書式だけで、太さ 400 などは書かない。
 */
export function toggleFlag(runs                    , start        , end        , flag         )                     {
  const [a, b] = [Math.min(start, end), Math.max(start, end)];
  if (a === b) return runs;
  const on = !allHave(runs, a, b, flag);
  const chars = expand(runs, reach(runs, b));
  for (let i = a; i < b; i++) {
    const f             = { ...chars[i] };
    if (on) f[flag] = true;
    else delete f[flag];
    chars[i] = f;
  }
  return compress(chars);
}

/** 選択の全部に色 color を付ける（undefined なら色を外す）。選択が空なら同じ runs を返す。 */
export function setRunColor(runs                    , start        , end        , color                   )                     {
  const [a, b] = [Math.min(start, end), Math.max(start, end)];
  if (a === b) return runs;
  const chars = expand(runs, reach(runs, b));
  for (let i = a; i < b; i++) {
    const f             = { ...chars[i] };
    if (color === undefined) delete f.color;
    else f.color = color;
    chars[i] = f;
  }
  return compress(chars);
}

/** 2 つの runs が同じ（並びと値が同じ）。 */
export function sameRuns(a                                , b                                )          {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? []);
}

/**
 * 文が before から after へ替わったときの runs（先頭と末尾の同じ部分を除いた範囲の置き換えとして adjustRuns を通す）。
 * 直接編集の外（インスペクタの文の欄など）で文を替えたときにも、runs が文の範囲からはみ出さないようにする。
 */
export function followText(runs                    , before        , after        )            {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (tail < before.length - head && tail < after.length - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail++;
  return normalizeRuns(adjustRuns(runs, head, before.length - tail, after.length - head - tail), after.length);
}

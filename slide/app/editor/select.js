// デッキのエディタの、複数選択と位置整理の操作（純関数）。ブラウザ（app.ts）と Node（テスト）の両方で動く。
// core.ts・ops.ts と同じく、値として import するのは ./core.ts、./ops.ts、../player/interp.ts、../model/steps.ts、../model/grid.ts だけにする
// （node: の module と src/model/resolve.ts は値として読まない）。ブラウザへは型を落として配るので、型は import type の行で読む。
//
// 操作はどれも (deck, …) → 新しい deck の純関数で、入力を変えない。1 回の呼び出しが 1 つの deck を返す（履歴の 1 件）。
// 選んだ要素のどれか 1 つでもできない操作は、黙って一部だけを変えず、理由つきの { ok: false, reason } で全体を断る（deck は変えない）。
// 要素の位置と大きさの基準は、ops.ts と同じく core.ts の layoutRect（系列の path は series.frame、ほかは表示中の矩形）。
// 動かす量と置く位置は 1 pt グリッド（src/model/grid.ts）に乗せ、書くのは位置だけ（moveElement）。等間隔は選んだ軸の位置だけを書く。
//
// 中身:
//   枠の当たり marqueeHits、選択の足し引き toggleIds、外接矩形 boundsOf
//   複数の移動 moveElements と、外接矩形でのスナップ snapMoveGroup
//   複数の削除・複製・コピー・貼り付け・重ね順（deleteElements / duplicateElements / copyElements / pasteElements / reorderElements）、
//   複数の写しのドラッグ dragCopyElements
//   位置整理 arrangeElements（揃える相手は選択範囲かスライド）と等間隔 distributeElements
//   文字の揃え setTextAlign と、今効いている揃え effectiveTextAlign
import { canEdit, frameRect, gridOf, layoutRect, moveElement, round2, updateElement, withKey } from "./core.js";
import { roundPos, stageBounds } from "../model/grid.js";
                                                                         
import { alignElement, copyElement, dragCopyElement, duplicateElement, pasteElement, reorderElement } from "./ops.js";
                                                                    
                                                                           
                                                                                                              

/** 操作する要素 1 つ。el は基本の層、pel はそのプレイヤー用データ。 */
                                                     
/** 要素を増やす操作の結果。ids は増やした要素の id（選び直しに使う）。 */
                                                                              
/** 揃える相手。selection: 選択全体の外接矩形、slide: 舞台。 */
                                              
/** 等間隔の向き。 */
                                             
/** 文字の揃えの項目。align は左右（text だけ）、valign は上下（text と math）。 */
                                                

const refuse = (reason        )          => ({ ok: false, reason });

// ---- 選択 ----

/**
 * 枠 rect とぶつかる要素の id（要素の並びの順）。表示中のステップ step で見えている要素だけを見る。
 * 当たりは閉区間の交差（一部だけ重なるもの、接するだけのものも入る。幅や高さが 0 の線もつかめる）。
 * ページ番号は要素ではないので入らない。
 */
export function marqueeHits(pslide        , step        , rect       )           {
  return pslide.elements.filter((pe) => {
    if (!(pe.appearAt <= step && step < pe.disappearAt)) return false;
    const r = frameRect(pe, step);
    return r.x <= rect.x + rect.w && rect.x <= r.x + r.w && r.y <= rect.y + rect.h && rect.y <= r.y + r.h;
  }).map((pe) => pe.id);
}

/** 選択の足し引き（Ctrl・Cmd のクリックと枠）。ids のうち current に入っているものは外し、無いものは後ろに足す。 */
export function toggleIds(current                   , ids                   )           {
  const out = current.filter((id) => !ids.includes(id));
  for (const id of ids) if (!current.includes(id) && !out.includes(id)) out.push(id);
  return out;
}

/** 矩形の外接矩形。空なら幅と高さ 0 の原点。 */
export function boundsOf(rects                  )        {
  if (rects.length === 0) return { x: 0, y: 0, w: 0, h: 0 };
  const x1 = Math.min(...rects.map((r) => r.x));
  const y1 = Math.min(...rects.map((r) => r.y));
  const x2 = Math.max(...rects.map((r) => r.x + r.w));
  const y2 = Math.max(...rects.map((r) => r.y + r.h));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** 要素のどれかが、表示中のステップで動かせないなら、その理由（<id>: <理由>）。全部動かせれば undefined。 */
function moveBlocked(items                 , step        )                     {
  for (const { el } of items) {
    const verdict = canEdit(el, step, "move");
    if (!verdict.ok) return `${el.id}: ${verdict.reason}`;
  }
  return undefined;
}

/** 要素ごとの量だけ動かす（量が 0 の要素はそのまま）。全部 0 なら deck そのもの。axis を渡すとその軸だけを書く（moveElement）。 */
function moveEach(deck         , slideIndex        , items                 , step        , deltas                   , theme       , axis          )          {
  return items.reduce((d, { el, pel }, i) => {
    const [dx, dy] = deltas[i];
    return dx === 0 && dy === 0 ? d : moveElement(d, slideIndex, el.id, pel, step, [dx, dy], theme, axis);
  }, deck);
}

/** 要素の矩形（layoutRect）の列。 */
export function itemRects(items                 , step        )          {
  return items.map(({ el, pel }) => layoutRect(el, pel, step));
}

// ---- 移動 ----

/**
 * 選んだ要素の全部を同じ量 delta だけ動かす（位置関係を保つ）。動かせない要素が 1 つでもあれば全体を断る。
 * axis を渡すとその軸だけを書く（Shift ドラッグ。もう片方の軸は値も有無も変えない。moveElement）。
 */
export function moveElements(deck         , slideIndex        , items                 , step        , delta        , theme       , axis          )         {
  const blocked = moveBlocked(items, step);
  if (blocked !== undefined) return refuse(`動かせない: ${blocked}`);
  return { ok: true, deck: moveEach(deck, slideIndex, items, step, items.map(() => delta), theme, axis) };
}

/**
 * 複数の移動の量 delta を、選択全体の外接矩形 bounds（itemRects の外接）が吸着する量に直す（軸ごと）。
 * theme.snap.enabled が true なら、外接矩形の始端・中央・終端を対象と比べ、許容差（theme.snap.tolerance）の中でいちばん近い組に合わせる。
 * 量はいつも 1 pt の倍数に制限する（合格済みの要素どうしの相対位置を保つ。外接の幅が偶数 pt でも中央は奇数 units になりうるので、
 * 寄せた結果も最寄りの 1 pt へ丸める）。ガイドは、丸めた後の合わせた辺の位置に出す。targets には選択中の全要素を除いた対象を渡す（core の snapTargets）。
 */
export function snapMoveGroup(bounds       , delta        , targets             , theme       )                                     {
  const g = gridOf(theme);
  const guides          = [];
  const axis = (start        , size        , d        , name           )         => {
    const moved = start + d;
    if (theme.snap.enabled) {
      let best                                                              ;
      for (const offset of [0, size / 2, size]) {
        for (const t of targets[name]) {
          const shift = t.at - (moved + offset);
          if (Math.abs(shift) <= theme.snap.tolerance && (best === undefined || Math.abs(shift) < Math.abs(best.shift))) best = { t, shift, offset };
        }
      }
      if (best !== undefined) {
        const snapped = roundPos(d + best.shift, g);
        guides.push({ axis: name, at: round2(start + snapped + best.offset), label: best.t.label });
        return snapped;
      }
    }
    return roundPos(d, g);
  };
  return { delta: [axis(bounds.x, bounds.w, delta[0], "x"), axis(bounds.y, bounds.h, delta[1], "y")], guides };
}

// ---- 削除・複製・コピー・貼り付け・重ね順 ----

/** 要素が motion.path（基本の層と states）で参照する path の id。 */
function motionPaths(el            )           {
  return [el.motion?.path, ...(el.states ?? []).map((st) => st.motion?.path)].filter((p)              => p !== undefined);
}

/** 要素をまとめて消す。残る要素の motion.path が消す要素を指していれば全体を断る（消す組の中どうしの参照は断らない）。 */
export function deleteElements(deck         , slideIndex        , ids                   )         {
  const slide = deck.slides[slideIndex];
  const users = slide.elements.filter((e) => !ids.includes(e.id) && motionPaths(e).some((p) => ids.includes(p))).map((e) => e.id);
  if (users.length > 0) return refuse(`${users.join("、")} の motion.path が、消す要素を参照している`);
  const elements = slide.elements.filter((e) => !ids.includes(e.id));
  if (elements.length === slide.elements.length) return { ok: true, deck };
  return { ok: true, deck: { ...deck, slides: deck.slides.map((s, i) => (i === slideIndex ? { ...s, elements } : s)) } };
}

/** 要素をまとめて複製する。各要素に ops.ts の duplicateElement の規則（id、objectTag、ずらし）をかける。ids は写しの id（items の順）。 */
export function duplicateElements(deck         , slideIndex        , items                 , step        , theme       )             {
  let out = deck;
  const ids           = [];
  for (const { el, pel } of items) {
    const op = duplicateElement(out, slideIndex, el.id, pel, step, theme);
    if (!op.ok) return op;
    out = op.deck;
    ids.push(op.id);
  }
  return { ok: true, deck: out, ids };
}

/**
 * 複数の写しのドラッグ（Ctrl・Cmd のドラッグ）。先に全部が表示中のステップで動かせるかを見て（1 つでも動かせなければ全体を断り、deck は変えない）、
 * 各要素に ops.ts の dragCopyElement（複製と同じ id・objectTag・元の直後、ずらさずに delta だけ運ぶ。axis があればその軸だけ）を
 * items の順に 1 つずつかける。ids は写しの id（items の順）。
 */
export function dragCopyElements(deck         , slideIndex        , items                 , step        , delta        , theme       , axis          )             {
  const blocked = moveBlocked(items, step);
  if (blocked !== undefined) return refuse(`動かせない: ${blocked}`);
  let out = deck;
  const ids           = [];
  for (const { el, pel } of items) {
    const op = dragCopyElement(out, slideIndex, el.id, pel, step, delta, theme, axis);
    if (!op.ok) return op;
    out = op.deck;
    ids.push(op.id);
  }
  return { ok: true, deck: out, ids };
}

/** 要素をまとめてコピーする（ops.ts の copyElement。無い要素は飛ばす）。 */
export function copyElements(deck         , slideIndex        , items                 , step        )         {
  return items.map(({ el, pel }) => copyElement(deck, slideIndex, el.id, pel, step)).filter((c)            => c !== undefined);
}

/** コピーした要素をまとめて貼る（ops.ts の pasteElement の規則）。1 つでも断られれば全体を断る。ids は貼った要素の id。 */
export function pasteElements(deck         , slideIndex        , clips                 , theme       )             {
  let out = deck;
  const ids           = [];
  for (const clip of clips) {
    const op = pasteElement(out, slideIndex, clip, theme);
    if (!op.ok) return refuse(`${clip.element.id}: ${op.reason}`);
    out = op.deck;
    ids.push(op.id);
  }
  return { ok: true, deck: out, ids };
}

/** 描く順（z の小さい順、同じ z なら配列の順）の id。 */
function drawOrder(slide          )           {
  return slide.elements.map((e, i) => ({ e, i })).sort((a, b) => (a.e.z ?? 0) - (b.e.z ?? 0) || a.i - b.i).map((x) => x.e.id);
}

/**
 * 要素をまとめて重ね替える（選んだ要素どうしの描く順は保つ）。ops.ts の reorderElement を 1 つずつかける:
 *   front と backward は描く順の前（奥）から、back と forward は後ろ（手前）からかける。
 *   forward / backward で、1 つ上（下）の要素が選択の中にあるものは動かさない（選択の塊が端にあるとき、塊の中で入れ替わらない）。
 * 結果の並びと z が元と同じなら deck そのもの。
 */
export function reorderElements(deck         , slideIndex        , ids                   , where       )          {
  const picked = drawOrder(deck.slides[slideIndex]).filter((id) => ids.includes(id));
  const seq = where === "front" || where === "backward" ? picked : [...picked].reverse();
  let out = deck;
  for (const id of seq) {
    if (where === "forward" || where === "backward") {
      const order = drawOrder(out.slides[slideIndex]);
      const p = order.indexOf(id);
      const neighbor = order[where === "forward" ? p + 1 : p - 1];
      if (neighbor !== undefined && ids.includes(neighbor)) continue;
    }
    out = reorderElement(out, slideIndex, id, where);
  }
  return JSON.stringify(out.slides[slideIndex].elements) === JSON.stringify(deck.slides[slideIndex].elements) ? deck : out;
}

// ---- 位置整理 ----

/**
 * 位置整理。how は揃え方（ops.ts の Align）、to は揃える相手。矩形は layoutRect（系列の path は series.frame）。
 *   selection: 選択全体の外接矩形 B に対して、要素ごとに動かす（left: x = B.x、center: x = B.x + (B.w − w) / 2、right: x = B.x + B.w − w。
 *              top / middle / bottom は y で同じ）。
 *   slide:     要素が複数なら、位置関係を保ったまま B を 1 つの矩形として舞台へ動かす（全要素に同じ量）。
 *              要素が 1 つなら ops.ts の alignElement（今までの舞台への整列と同じ結果）。
 * 中央（center / middle）の左端・上端が 1 pt に乗らないときは、最寄りの 1 pt へ丸める（中間は大きい側）。
 * 動かせない要素が 1 つでもあれば全体を断る。動かす量が全部 0 なら deck そのもの。
 */
export function arrangeElements(deck         , slideIndex        , items                 , step        , theme       , how       , to           )         {
  const blocked = moveBlocked(items, step);
  if (blocked !== undefined) return refuse(blocked);
  if (items.length === 0) return { ok: true, deck };
  if (items.length === 1 && to === "slide") return alignElement(deck, slideIndex, items[0].el.id, items[0].pel, step, theme, how);
  const rects = itemRects(items, step);
  const B = boundsOf(rects);
  const g = gridOf(theme);
  /** 矩形 r の、揃えた後の左上（片方の軸だけ動く）。 */
  const place = (r       , box       )         => ({
    left: [box.x, r.y], center: [roundPos(box.x + (box.w - r.w) / 2, g), r.y], right: [box.x + box.w - r.w, r.y],
    top: [r.x, box.y], middle: [r.x, roundPos(box.y + (box.h - r.h) / 2, g)], bottom: [r.x, box.y + box.h - r.h],
  }                         )[how];
  const deltas           = to === "selection"
    ? rects.map((r) => {
      const [x, y] = place(r, B);
      return [round2(x - r.x), round2(y - r.y)];
    })
    : (() => {
      const [x, y] = place(B, stageBounds(theme.stage));
      const d         = [round2(x - B.x), round2(y - B.y)];
      return rects.map(() => d);
    })();
  return { ok: true, deck: moveEach(deck, slideIndex, items, step, deltas, theme) };
}

/**
 * 等間隔。3 つ以上の要素を、その軸の中心の順（同点は元の順）に並べ、空きをそろえる。矩形は layoutRect。横は左端、縦は上端を固定する:
 *   最初の始端 s を最寄りの 1 pt へそろえて固定する。n = 要素数、m = n − 1、D = 寸法の和、G0 = 元の全体（最初の始端から最後の終端まで）− D。
 *   空き g は 1 pt の倍数で、まず大きい側 g = ceil(G0 ÷ (2m)) × 2（2 は 1 pt の units。最後の要素も動く）。
 *   s + D + m × g が舞台の軸の最大を超えるときだけ、g = floor(G0 ÷ (2m)) × 2 へ切り下げる。負の空き（重なり）も式のまま許す。
 *   切り下げてもはみ出すときと、s が舞台の軸の最小未満のときは、何も変えずに理由つきで断る。
 * 舞台の軸の範囲は stageBounds の最小と最大で決める。
 * 書くのは選んだ軸だけ（横は x、縦は y。点列は全点のその軸、系列の path は series.frame のその軸）。もう片方の軸は、
 * グリッドから外れた古い値も丸めず、スロットから引き継いで省略されていれば書き足さない。量が 0 の要素は何も書かない。
 * 揃える相手（選択範囲 / スライド）には依らない。3 つ未満と、動かせない要素が混ざるときは全体を断る。
 */
export function distributeElements(deck         , slideIndex        , items                 , step        , axis      , theme       )         {
  if (items.length < 3) return refuse("等間隔には 3 つ以上を選ぶ");
  const blocked = moveBlocked(items, step);
  if (blocked !== undefined) return refuse(blocked);
  const g = gridOf(theme);
  const horizontal = axis === "horizontal";
  const b = stageBounds(theme.stage);
  const min = horizontal ? b.x : b.y;
  const max = min + (horizontal ? b.w : b.h);
  const span = (r       )                   => (horizontal ? [r.x, r.w] : [r.y, r.h]);
  const order = itemRects(items, step).map((r, i) => ({ i, r }))
    .sort((a, b) => span(a.r)[0] + span(a.r)[1] / 2 - (span(b.r)[0] + span(b.r)[1] / 2) || a.i - b.i);
  const s = roundPos(span(order[0].r)[0], g);
  if (s < min) return refuse(`始端 ${s} が舞台の外（${min} 未満）にある`);
  const m = order.length - 1;
  const D = order.reduce((sum, o) => sum + span(o.r)[1], 0);
  const [lastStart, lastSize] = span(order[m].r);
  const G0 = lastStart + lastSize - span(order[0].r)[0] - D;
  let gap = Math.ceil(G0 / (g.pos * m)) * g.pos;
  if (s + D + m * gap > max) gap = Math.floor(G0 / (g.pos * m)) * g.pos;
  if (s + D + m * gap > max) return refuse(`舞台（${min}..${max} units）に収まらない: 始端 ${s}、要素の合計 ${D}、空き ${gap}×${m}`);
  const deltas           = items.map(() => [0, 0]);
  let start = s;
  for (const o of order) {
    const d = round2(start - span(o.r)[0]);
    deltas[o.i] = horizontal ? [d, 0] : [0, d];
    start += span(o.r)[1] + gap;
  }
  return { ok: true, deck: moveEach(deck, slideIndex, items, step, deltas, theme, horizontal ? "x" : "y") };
}

// ---- 文字の揃え ----

/** 要素の既定の揃え。align は役割の文字設定、valign はスロットの textValign（無ければ top）。 */
function defaults(el            , slide          , theme       )                                           {
  const slot = el.slot === undefined ? undefined : theme.layouts[slide.layout]?.slots[el.slot];
  const role = el.kind === "text" ? el.role ?? slot?.role ?? "body" : el.kind === "math" ? el.role ?? "body" : "body";
  return { align: theme.textStyles[role].align, valign: slot?.textValign ?? "top" };
}

/** 文字の揃えの項目を持てる種類か（align は text だけ、valign は text と math）。 */
function holds(el            , field                )          {
  return el.kind === "text" || (field === "valign" && el.kind === "math");
}

/** 今効いている揃え（書式パネルの押された印）。持てない項目は undefined。 */
export function effectiveTextAlign(el            , slide          , theme       )                                             {
  const d = defaults(el, slide, theme);
  return {
    align: el.kind === "text" ? el.align ?? d.align : undefined,
    valign: el.kind === "text" || el.kind === "math" ? el.valign ?? d.valign : undefined,
  };
}

/**
 * 選んだ要素の文字の揃えを value にする（持てない種類は触らない）。値がその要素の既定と同じならキーを消し、違えば書く。
 * 変わる要素が無ければ deck そのもの。
 */
export function setTextAlign(deck         , slideIndex        , ids                   , field                , value                        , theme       )          {
  const slide = deck.slides[slideIndex];
  return slide.elements.filter((el) => ids.includes(el.id) && holds(el, field)).reduce((d, el) => {
    const next = value === defaults(el, slide, theme)[field] ? undefined : value;
    if ((el                           )[field] === next) return d;
    return updateElement(d, slideIndex, el.id, (e) => withKey(e, field, next));
  }, deck);
}

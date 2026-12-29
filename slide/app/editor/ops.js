// デッキのエディタの、スライドと要素の操作（純関数）。ブラウザ（app.ts）と Node（テスト）の両方で動く。
// core.ts と同じく、値として import するのは ./core.ts、../player/interp.ts、../model/steps.ts、../model/grid.ts だけにする
// （node: の module と src/model/resolve.ts は値として読まない）。ブラウザへは型を落として配るので、型は import type の行で読む。
//
// 操作はどれも (deck, …) → 新しい deck の純関数で、入力を変えない。変わらないスライドと要素は同じ参照のまま返す。
// できない操作は、画面に出す理由つきの { ok: false, reason } で断る（core.ts の Verdict と同じ形）。
// L1 / L2 に落ちる結果を作らないことを目指すが、ここで見るのは操作が壊しやすい規則だけで、残りは検証に任せる:
//   スライドの操作: objectTag の page を位置に合わせ直す（object-tag-page）、appendix の並び（appendix-order）、id の重複（duplicate-id）
//   要素の操作: id の重複、motion.path の参照（motion-path）、スロット（unknown-slot）、ステップの範囲（step-range）、舞台からのはみ出し（out-of-stage）
//
// 中身:
//   位置直し renumberPages、スライドの追加・複製・削除・移動（addSlide / duplicateSlide / deleteSlide / moveSlide）
//   要素の削除・複製・コピー・貼り付け（deleteElement / duplicateElement / copyElement / pasteElement）、写しのドラッグ dragCopyElement
//   重ね順 reorderElement、1 つの要素の舞台への整列 alignElement（位置整理で 1 つだけを「スライド」に揃えるとき。複数は select.ts）、
//   図・画像・動画のファイル setElementSrc、図形の形 setShapeKind、題名 setDeckTitle、
//   文と書式を 1 回で置く setTextRuns、空の枠に文字を入れる fillSlot、文を空にした枠の文字を消す dropEmptiedSlotText、
//   ipe の図を実寸に戻す setIpeRealSize（実寸が偶数 pt でない図の断り ipeRealSizeProblem）
//   表のセルの文 setTableCell、行と列の追加と削除（addTableRow / deleteTableRow / addTableColumn / deleteTableColumn）、見出しの切り替え toggleTableHeader、
//   列の境目のドラッグ（帯を出せる表か canResizeTableColumns、1 pt の列幅の並び tableColumnWidths、境目を動かす moveTableColumnBoundary、
//   書く setTableColumnWidths、最小幅 TABLE_COLUMN_MIN_PT）
import { assetChoices, canEdit, gridOf, isAssetKind, layoutRect, moveElement, offsetElement, round2, setElementField, updateElement, updateSlide, withKey } from "./core.js";
import { gridSteps, isSize, roundPos, stageBounds } from "../model/grid.js";
import { stepRangeProblem } from "../model/steps.js";
                                         
                                                            
                                                                                                   

/** 断った操作。reason は画面に出す理由。 */
                                                    
/** スライドの操作の結果。slide は操作の後に選ぶスライドの位置。 */
                                                                           
/** 要素を足す操作の結果。id は足した要素の id。 */
                                                                          
                                                           
/**
 * コピーした要素（クリップボード）。element は深いコピー。pel と step は、元の要素のプレイヤー用データと、コピーしたときの表示中のステップ
 * （同じスライドに貼るときのずらしの判定に使う）。slideId はコピー元のスライドの id。
 */
                                                                                         
/** 重ね順の変え方。front: 最前面、back: 最背面、forward: 1 つ手前、backward: 1 つ奥。 */
                                                              
/** 舞台への揃え方。left / center / right は横、top / middle / bottom は縦だけを動かす。 */
                                                                              

/** 複製と同じスライドへの貼り付けで、要素をずらす量（units）。 */
export const DUPLICATE_OFFSET = 16;

const refuse = (reason        )          => ({ ok: false, reason });

// ---- id と objectTag ----

/** デッキのスライドと要素の id の全部。 */
function usedIds(deck         )              {
  return new Set([...deck.slides.map((s) => s.id), ...deck.slides.flatMap((s) => s.elements.map((e) => e.id))]);
}

/** <base><n> のうち used に無い最小の n（start から）。 */
function freshId(used                     , base        , start        )         {
  let n = start;
  while (used.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

const TAG = /^(.*)-p\d+-(\d+)$/;

/**
 * 複製・貼り付けた要素の objectTag。元のタグの prefix（-p<page>-<serial> の前）を保ち、
 * serial はそのスライドで同じ prefix の最大 serial + 1、page はスライドの位置 + 1。元にタグが無ければ undefined。
 */
function nextTag(tag                    , slide          , slideIndex        )                     {
  const prefix = tag === undefined ? undefined : TAG.exec(tag)?.[1];
  if (prefix === undefined) return undefined;
  const serial = slide.elements.reduce((m, e) => {
    const t = TAG.exec(e.objectTag ?? "");
    return t !== null && t[1] === prefix ? Math.max(m, Number(t[2])) : m;
  }, 0) + 1;
  return `${prefix}-p${slideIndex + 1}-${serial}`;
}

/** 要素が motion.path（基本の層と states）で参照する path の id。 */
function motionPaths(el            )           {
  return [el.motion?.path, ...(el.states ?? []).map((st) => st.motion?.path)].filter((p)              => p !== undefined);
}

/**
 * どのスライドの要素の objectTag も、-p<n>- をそのスライドの位置 + 1 に書き直す。何度かけても同じ結果になる。
 * 変わらないスライドと要素は同じ参照のまま返す（何も変わらなければ deck そのもの）。
 */
export function renumberPages(deck         )          {
  let changed = false;
  const slides = deck.slides.map((s, i) => {
    let touched = false;
    const elements = s.elements.map((el) => {
      const t = el.objectTag === undefined ? null : TAG.exec(el.objectTag);
      const tag = t === null ? undefined : `${t[1]}-p${i + 1}-${t[2]}`;
      if (tag === undefined || tag === el.objectTag) return el;
      touched = true;
      return { ...el, objectTag: tag };
    });
    if (!touched) return s;
    changed = true;
    return { ...s, elements };
  });
  return changed ? { ...deck, slides } : deck;
}

function slideOp(deck         , slide        )          {
  return { ok: true, deck: renumberPages(deck), slide };
}

/** 規則 appendix-order: 最初の appendix のスライドより後ろに、appendix でないスライドがあれば、その id。 */
function appendixBreak(slides                     )                     {
  const first = slides.findIndex((s) => s.section === "appendix");
  return first < 0 ? undefined : slides.slice(first).find((s) => s.section !== "appendix")?.id;
}

// ---- スライド ----

/**
 * afterIndex のスライドの直後に、要素の無いスライドを足す。
 *   id: slide-<n>（デッキのスライドと要素の id で未使用の最小の n、1 から）
 *   afterIndex のスライドが appendix なら、新しいスライドも appendix にする（appendix の並びを崩さない）。
 * テーマのレイアウトに無い layout は断る。
 */
export function addSlide(deck         , afterIndex        , layout        , theme       )          {
  if (!Object.hasOwn(theme.layouts, layout)) return refuse(`レイアウト「${layout}」はテーマに無い`);
  const slide           = {
    id: freshId(usedIds(deck), "slide-", 1),
    layout: layout              ,
    ...(deck.slides[afterIndex]?.section === "appendix" ? { section: "appendix"          } : {}),
    elements: [],
  };
  const slides = [...deck.slides.slice(0, afterIndex + 1), slide, ...deck.slides.slice(afterIndex + 1)];
  return slideOp({ ...deck, slides }, afterIndex + 1);
}

/**
 * index のスライドを複製して直後に置く（section も同じ）。
 *   スライドの id: <元の id>-<n>（スライドと要素の id で未使用の最小の n、2 から）
 *   要素の id: <新しいスライドの id>-<kind>-<n>（addElement と同じ規則。同じ複製で先に付けた id とも重ねない）
 *   motion.path（基本の層と states）は、複製した path を指していれば、その新しい id に付け替える。
 *   objectTag は prefix と serial を保ち、page だけを位置に合わせる。
 */
export function duplicateSlide(deck         , index        )          {
  const orig = deck.slides[index];
  const used = usedIds(deck);
  const id = freshId(used, `${orig.id}-`, 2);
  used.add(id);
  const renamed = new Map                ();
  for (const el of orig.elements) {
    const next = freshId(used, `${id}-${el.kind}-`, 1);
    used.add(next);
    renamed.set(el.id, next);
  }
  const rename =                                          (layer   )    =>
    layer.motion === undefined ? layer : { ...layer, motion: { ...layer.motion, path: renamed.get(layer.motion.path) ?? layer.motion.path } };
  const copy = structuredClone(orig);
  const elements = copy.elements.map((el) => {
    const out = rename({ ...el, id: renamed.get(el.id)  });
    return out.states === undefined ? out : { ...out, states: out.states.map(rename) };
  });
  const slides = [...deck.slides.slice(0, index + 1), { ...copy, id, elements }, ...deck.slides.slice(index + 1)];
  return slideOp({ ...deck, slides }, index + 1);
}

/** index のスライドを消す。残りが 1 枚なら断る。消した後は同じ位置（最後のスライドだったら 1 つ前）を選ぶ。 */
export function deleteSlide(deck         , index        )          {
  if (deck.slides.length <= 1) return refuse("最後の 1 枚のスライドは消せない");
  const slides = deck.slides.filter((_, i) => i !== index);
  return slideOp({ ...deck, slides }, Math.min(index, slides.length - 1));
}

/**
 * from のスライドを、移動の後の位置が to になるように動かす。section は変えない。
 * 移動の結果、appendix のスライドの後ろに appendix でないスライドが来るなら断る。from === to なら deck そのものを返す。
 */
export function moveSlide(deck         , from        , to        )          {
  if (from === to) return { ok: true, deck, slide: to };
  const slides = deck.slides.filter((_, i) => i !== from);
  slides.splice(to, 0, deck.slides[from]);
  const broken = appendixBreak(slides);
  if (broken !== undefined) return refuse(`appendix のスライドの後ろに、appendix でないスライド（${broken}）は置けない`);
  return slideOp({ ...deck, slides }, to);
}

// ---- 要素 ----

/** 要素を消す。同じスライドのほかの要素が motion.path（基本の層か states）でこの要素を参照していれば断る。 */
export function deleteElement(deck         , slideIndex        , id        )         {
  const users = deck.slides[slideIndex].elements.filter((e) => e.id !== id && motionPaths(e).includes(id)).map((e) => e.id);
  if (users.length > 0) return refuse(`${users.join("、")} の motion.path がこの要素を参照している`);
  return { ok: true, deck: updateSlide(deck, slideIndex, (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== id) })) };
}

/**
 * 複製と同じスライドへの貼り付けのずらし。表示中のステップで動かせる要素（canEdit の move）だけをずらす。
 * (+16, +16) で、見えるステップのどれかの矩形が舞台からはみ出すなら (−16, −16)、それもはみ出すならずらさない。
 * el はずらす前の要素（置いた後の id は newId）、pel と step は元の要素のプレイヤー用データと表示中のステップ。
 */
function offsetCopy(deck         , slideIndex        , el            , newId        , pel          , step        , theme       )          {
  if (!canEdit(el, step, "move").ok) return deck;
  const b = stageBounds(theme.stage);
  const rects = pel.frames.filter((_, s) => pel.appearAt <= s && s < pel.disappearAt).map((f) => f.rect);
  const fits = (d        ) => rects.every((r) => r.x + d >= b.x && r.y + d >= b.y && r.x + d + r.w <= b.x + b.w && r.y + d + r.h <= b.y + b.h);
  const d = [DUPLICATE_OFFSET, -DUPLICATE_OFFSET].find(fits);
  return d === undefined ? deck : offsetElement(deck, slideIndex, newId, pel, step, [d, d]);
}

/** 貼り付け・複製する要素の、新しい id と objectTag を付けた深いコピー。 */
function renamedCopy(deck         , slideIndex        , el            )             {
  const slide = deck.slides[slideIndex];
  const id = freshId(usedIds(deck), `${slide.id}-${el.kind}-`, 1);
  return withKey({ ...structuredClone(el), id }, "objectTag", nextTag(el.objectTag, slide, slideIndex));
}

/**
 * 要素の写し（renamedCopy）を、配列の元の要素の直後に置く（ずらさない）。複製（duplicateElement）と写しのドラッグ（dragCopyElement）の共通の部分。
 * orig は元の要素、id は写しの id。元が無ければ断る。
 */
function placeCopy(deck         , slideIndex        , id        )                                                                      {
  const orig = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (orig === undefined) return refuse(`要素 ${id} が無い`);
  const copy = renamedCopy(deck, slideIndex, orig);
  const placed = updateSlide(deck, slideIndex, (s) => ({ ...s, elements: s.elements.flatMap((e) => (e.id === id ? [e, copy] : [e])) }));
  return { ok: true, deck: placed, orig, id: copy.id };
}

/**
 * 要素を複製して、配列の元の要素の直後に置く。
 *   id: <スライドの id>-<kind>-<n>（addElement と同じ規則）。objectTag: nextTag の規則（元に無ければ無し）。
 *   ずらし: offsetCopy の規則（motion・keyframes・state の上書き・見えないなどで動かせない要素は、同じ位置に置く）。
 * pel は元の要素のプレイヤー用データ（複製にはまだプレイヤー用データが無い）。
 */
export function duplicateElement(deck         , slideIndex        , id        , pel          , step        , theme       )            {
  const placed = placeCopy(deck, slideIndex, id);
  if (!placed.ok) return placed;
  return { ok: true, deck: offsetCopy(placed.deck, slideIndex, placed.orig, placed.id, pel, step, theme), id: placed.id };
}

/**
 * 写しのドラッグ（Ctrl・Cmd のドラッグ）。複製と同じ規則（id・objectTag・中身・元の直後）で写しを置き、表示中のステップの位置を delta だけ運ぶ
 * （moveElement。置いた位置を最寄りの 1 pt へ丸める）。axis を渡すとその軸だけを書き、もう片方の軸は値も有無も元のまま。
 * 複製のずらし（+16 と、はみ出すなら −16）はかけない。舞台の外へ運ぶことも止めない。運ぶのは基本の層の位置だけで、
 * states・keyframes・motion は平行移動せず、motion.path も付け替えない。delta が 0 なら同じ位置の写し。
 * 表示中のステップで動かせない要素（canEdit の move）は、理由つきで断る（deck は変えない）。
 */
export function dragCopyElement(deck         , slideIndex        , id        , pel          , step        , delta        , theme       , axis          )            {
  const orig = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (orig === undefined) return refuse(`要素 ${id} が無い`);
  const verdict = canEdit(orig, step, "move");
  if (!verdict.ok) return refuse(`動かせない: ${id}: ${verdict.reason}`);
  const placed = placeCopy(deck, slideIndex, id);
  if (!placed.ok) return placed;
  const moved = delta[0] === 0 && delta[1] === 0 ? placed.deck : moveElement(placed.deck, slideIndex, placed.id, pel, step, delta, theme, axis);
  return { ok: true, deck: moved, id: placed.id };
}

/** 要素をコピーする（深いコピー）。無ければ undefined。 */
export function copyElement(deck         , slideIndex        , id        , pel          , step        )                   {
  const slide = deck.slides[slideIndex];
  const el = slide.elements.find((e) => e.id === id);
  return el === undefined ? undefined : { element: structuredClone(el), pel: structuredClone(pel), step, slideId: slide.id };
}

/**
 * コピーした要素を、slideIndex のスライドの要素の最後に貼る。id と objectTag は複製と同じ規則（貼る先のスライドと位置で決める）。
 * コピー元と同じスライドなら複製と同じ規則でずらし、別のスライドならずらさない。次の場合は断る:
 *   motion.path（基本の層か states）の path が、貼る先のスライドに無い
 *   slot が、貼る先のスライドのレイアウトに無い
 *   貼る先のスライドが stepCount を明示していて、appearAt / disappearAt / states[].at がその範囲に収まらない
 */
export function pasteElement(deck         , slideIndex        , clip      , theme       )            {
  const slide = deck.slides[slideIndex];
  const el = clip.element;
  const missing = motionPaths(el).filter((p) => !slide.elements.some((e) => e.id === p));
  if (missing.length > 0) return refuse(`motion.path の「${missing.join("、")}」が、このスライドに無い`);
  if (el.slot !== undefined && !Object.hasOwn(theme.layouts[slide.layout]?.slots ?? {}, el.slot)) {
    return refuse(`スロット「${el.slot}」が、このスライドのレイアウト（${slide.layout}）に無い`);
  }
  const n = slide.stepCount;
  if (n !== undefined) {
    const problem = stepRangeProblem(el.appearAt ?? 0, el.disappearAt ?? n, n);
    if (problem !== undefined) return refuse(`このスライドのステップに収まらない: ${problem}`);
    const late = (el.states ?? []).find((st) => st.at >= n);
    if (late !== undefined) return refuse(`このスライドのステップに収まらない: states の at=${late.at} が 0..${n - 1} の外にある（stepCount=${n}）`);
  }
  const copy = renamedCopy(deck, slideIndex, el);
  const placed = updateSlide(deck, slideIndex, (s) => ({ ...s, elements: [...s.elements, copy] }));
  const out = slide.id === clip.slideId ? offsetCopy(placed, slideIndex, el, copy.id, clip.pel, clip.step, theme) : placed;
  return { ok: true, deck: out, id: copy.id };
}

/**
 * 重ね順を変える。描く順は「z の小さい順、同じ z なら配列の順」（render/html.ts と core.ts の hitTest と同じ）。
 * その順で、front は最前面、back は最背面、forward は 1 つ上、backward は 1 つ下の要素を目標にし、
 * 自分の z を目標の z にして（0 ならキーを消す）、配列の中で目標の直後（上へ）か直前（下へ）に移す。
 * もうその位置にあれば deck そのものを返す。
 */
export function reorderElement(deck         , slideIndex        , id        , where       )          {
  const elements = deck.slides[slideIndex].elements;
  const order = elements.map((e, i) => ({ e, i })).sort((a, b) => (a.e.z ?? 0) - (b.e.z ?? 0) || a.i - b.i).map((x) => x.e);
  const p = order.findIndex((e) => e.id === id);
  if (p < 0) return deck;
  const last = order.length - 1;
  const t = { front: last, back: 0, forward: Math.min(p + 1, last), backward: Math.max(p - 1, 0) }[where];
  if (t === p) return deck;
  const target = order[t];
  const self = withKey(order[p], "z", (target.z ?? 0) === 0 ? undefined : target.z);
  const rest = elements.filter((e) => e.id !== id);
  const at = rest.indexOf(target) + (t > p ? 1 : 0);
  return updateSlide(deck, slideIndex, (s) => ({ ...s, elements: [...rest.slice(0, at), self, ...rest.slice(at)] }));
}

/**
 * 要素を舞台に揃える。要素の矩形（layoutRect。系列の path は series.frame）を、left: x = b.x、center: x = b.x + (W − w) / 2、right: x = b.x + W − w、
 * top: y = b.y、middle: y = b.y + (H − h) / 2、bottom: y = b.y + H − h へ動かす（1 つの軸だけ。b は stageBounds）。中央の左端・上端が 1 pt に乗らないときは最寄りの 1 pt へ
 * 丸める（中間は大きい側）。動かし方は moveElement と同じ。canEdit の move が断る要素は、その理由で断る。動かす量が 0 なら deck そのものを返す。
 */
export function alignElement(deck         , slideIndex        , id        , pel          , step        , theme       , how       )         {
  const el = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (el === undefined) return refuse(`要素 ${id} が無い`);
  const verdict = canEdit(el, step, "move");
  if (!verdict.ok) return verdict;
  const r = layoutRect(el, pel, step);
  const g = gridOf(theme);
  const b = stageBounds(theme.stage);
  const target                        = {
    left: [b.x, r.y], center: [roundPos(b.x + (b.w - r.w) / 2, g), r.y], right: [b.x + b.w - r.w, r.y],
    top: [r.x, b.y], middle: [r.x, roundPos(b.y + (b.h - r.h) / 2, g)], bottom: [r.x, b.y + b.h - r.h],
  };
  const [dx, dy] = [round2(target[how][0] - r.x), round2(target[how][1] - r.y)];
  if (dx === 0 && dy === 0) return { ok: true, deck };
  return { ok: true, deck: moveElement(deck, slideIndex, id, pel, step, [dx, dy], theme) };
}

/** 図（ipe）と画像（image）のファイルを変える。assetChoices の値だけを受け、ほかの種類やほかの値、同じ値なら deck そのものを返す。 */
export function setElementSrc(deck         , slideIndex        , id        , src        , assets                   )          {
  const el = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (el === undefined || !isAssetKind(el.kind) || !("src" in el) || el.src === src || !assetChoices(el.kind, assets).includes(src)) return deck;
  return updateElement(deck, slideIndex, id, (e) => ({ ...e, src })              );
}

/**
 * text 要素の基本の層の文（setElementField と同じ扱い）と書式 runs を 1 回で置く（直接編集の確定。履歴の 1 件）。
 * runs が空なら runs のキーを消す。text でない要素なら deck そのものを返す。
 */
export function setTextRuns(deck         , slideIndex        , id        , text        , runs                    )          {
  const el = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (el?.kind !== "text") return deck;
  const next = setElementField(deck, slideIndex, id, "text", text);
  return updateElement(next, slideIndex, id, (e) => withKey(e, "runs", runs.length === 0 ? undefined : [...runs]));
}

/**
 * 空の枠に文字を入れる（エディタの空の枠の入力の確定。履歴の 1 件）。足す要素は { id, kind: "text", text, （runs が空でなければ runs）, slot } だけで、
 * 位置・大きさ・役割・色・appearAt・objectTag は書かない（枠から継承し、最初のステップから見える）。
 *   id: <スライドの id>-<枠の名前>。デッキ全体のスライドと要素の id で使われていれば -2、-3 と足す（両側が同じ枠を埋めれば同じ id になる）。
 * そのスライドにその枠を slot で指す要素が既にあれば、理由つきで断る（断りは slot の参照だけで決め、幾何の占有は見ない）。空の文字も断る。
 */
export function fillSlot(deck         , slideIndex        , slot        , text        , runs                     = [])            {
  const slide = deck.slides[slideIndex];
  if (text === "") return refuse("空の文字では要素を作らない");
  const holder = slide.elements.find((e) => "slot" in e && e.slot === slot);
  if (holder !== undefined) return refuse(`枠 ${slot} には要素 ${holder.id} が既にある（入れた文字は使わない）`);
  const used = usedIds(deck);
  const base = `${slide.id}-${slot}`;
  const id = used.has(base) ? freshId(used, `${base}-`, 2) : base;
  const el             = { id, kind: "text", text, ...(runs.length === 0 ? {} : { runs: [...runs] }), slot };
  return { ok: true, deck: updateSlide(deck, slideIndex, (s) => ({ ...s, elements: [...s.elements, el] })), id };
}

/**
 * 文を空にした枠の文字を要素ごと消す（直接編集と書式パネルの文の確定の後にかける）。要素 id が、slot を持ち、states・keyframes・motion の
 * どれも無い text で、文が空文字なら、その要素を消した deck を返す（空の枠に戻る）。それ以外（states などを持つ文字、枠なしの文字、
 * 空でない文）は deck そのもの（text: "" のまま残る）。
 */
export function dropEmptiedSlotText(deck         , slideIndex        , id        )          {
  const el = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (el?.kind !== "text" || el.text !== "" || el.slot === undefined || el.states !== undefined || el.keyframes !== undefined || el.motion !== undefined) return deck;
  return updateSlide(deck, slideIndex, (s) => ({ ...s, elements: s.elements.filter((e) => e.id !== id) }));
}

/**
 * ipe の図の実寸（units の w と h）がスライドに置けない（幅か高さが偶数 pt でない）なら、その文言。置けるなら undefined。
 * 実寸は図の点の外形で、点はグリッドにそろえてから測る（src/validate/ipe-extent.ts）ので、ここでは丸めも寄せもしない
 * （丸めた大きさは図の実寸と合わなくなる）。追加と「実寸に戻す」は、この文言で断る。
 */
export function ipeRealSizeProblem(src        , size                          , theme       )                     {
  const g = gridOf(theme);
  if (isSize(size.w, g) && isSize(size.h, g)) return undefined;
  const u = theme.stage.unitsPerPt;
  return `図 ${src} の実寸 ${size.w / u}×${size.h / u} pt は偶数 pt でない（スライドに置けるのは幅も高さも偶数 pt の図だけ）`;
}

/**
 * ipe の図を実寸（units の w と h）に戻す。書くのは基本の層の w と h だけで、表示中のステップ step で w か h を編集できない
 * （state が上書きしている、keyframes が動かしている）なら理由つきで断る。実寸が偶数 pt でなければ ipeRealSizeProblem の文言で断る。
 * 書くのは渡された実寸そのもの。同じ大きさなら deck そのもの。
 */
export function setIpeRealSize(deck         , slideIndex        , id        , step        , size                          , theme       )         {
  const el = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (el?.kind !== "ipe") return { ok: false, reason: "ipe の図でない" };
  const problem = ipeRealSizeProblem(el.src, size, theme);
  if (problem !== undefined) return { ok: false, reason: `実寸に戻せない: ${problem}` };
  for (const f of ["w", "h"]         ) {
    const verdict = canEdit(el, step, f);
    if (!verdict.ok) return { ok: false, reason: `実寸に戻せない: ${verdict.reason}` };
  }
  const { w, h } = size;
  if (el.w === w && el.h === h) return { ok: true, deck };
  return { ok: true, deck: updateElement(deck, slideIndex, id, (e) => ({ ...e, w, h })) };
}

/** 図形（shape）の形を変える。shape でない要素と、同じ形なら deck そのものを返す。 */
export function setShapeKind(deck         , slideIndex        , id        , shape                    )          {
  const el = deck.slides[slideIndex].elements.find((e) => e.id === id);
  if (el?.kind !== "shape" || el.shape === shape) return deck;
  return updateElement(deck, slideIndex, id, (e) => ({ ...e, shape })              );
}

/** デッキの題名を変える。空白だけの値と、同じ値なら deck そのものを返す。 */
export function setDeckTitle(deck         , title        )          {
  if (title.trim() === "" || title === deck.title) return deck;
  return { ...deck, title };
}

// ---- 表 ----

                                                       

/** スライドの表の要素。表でなければ undefined。 */
function tableOf(deck         , slideIndex        , id        )                       {
  const el = deck.slides[slideIndex]?.elements.find((e) => e.id === id);
  return el?.kind === "table" ? el : undefined;
}

/** 表の列数（最も長い行の列数）。 */
export function tableColumnCount(rows                                )         {
  return rows.reduce((m, r) => Math.max(m, r.length), 0);
}

const notTable = (id        )          => ({ ok: false, reason: `${id} は表でない` });

/** 表のセル（row 行 col 列。0 始まり）の文を text にする。表でない、セルが無い、同じ文なら deck そのものを返す。 */
export function setTableCell(deck         , slideIndex        , id        , row        , col        , text        )          {
  const el = tableOf(deck, slideIndex, id);
  if (el === undefined || el.rows[row]?.[col] === undefined || el.rows[row][col] === text) return deck;
  const rows = el.rows.map((r, i) => (i === row ? r.map((c, j) => (j === col ? text : c)) : r));
  return updateElement(deck, slideIndex, id, (e) => ({ ...e, rows })              );
}

/** 行を足す。after の行の直後（undefined なら末尾）に、列数ぶんの空のセルの行を入れる。 */
export function addTableRow(deck         , slideIndex        , id        , after                    )         {
  const el = tableOf(deck, slideIndex, id);
  if (el === undefined) return notTable(id);
  const at = after === undefined ? el.rows.length : Math.min(Math.max(after + 1, 0), el.rows.length);
  const blank = Array.from({ length: tableColumnCount(el.rows) }, () => "");
  const rows = [...el.rows.slice(0, at), blank, ...el.rows.slice(at)];
  return { ok: true, deck: updateElement(deck, slideIndex, id, (e) => ({ ...e, rows })              ) };
}

/** 行 row（undefined なら末尾の行）を消す。最後の 1 行は消せない。 */
export function deleteTableRow(deck         , slideIndex        , id        , row                    )         {
  const el = tableOf(deck, slideIndex, id);
  if (el === undefined) return notTable(id);
  if (el.rows.length <= 1) return { ok: false, reason: "表の最後の 1 行は消せない" };
  const at = row === undefined ? el.rows.length - 1 : row;
  if (at < 0 || at >= el.rows.length) return { ok: false, reason: `表に ${at + 1} 行目が無い` };
  const rows = el.rows.filter((_, i) => i !== at);
  return { ok: true, deck: updateElement(deck, slideIndex, id, (e) => ({ ...e, rows })              ) };
}

/**
 * 列を足す。after の列の直後（undefined なら末尾）に、各行へ空のセルを入れる。colWidths と align は書いてあるときだけ、
 * 同じ位置に対象の列（undefined なら末尾の列）の値の写しを入れる（列数とそろったままにする）。
 */
export function addTableColumn(deck         , slideIndex        , id        , after                    )         {
  const el = tableOf(deck, slideIndex, id);
  if (el === undefined) return notTable(id);
  const columns = tableColumnCount(el.rows);
  const source = after === undefined ? columns - 1 : Math.min(Math.max(after, 0), columns - 1);
  const at = source + 1;
  const insert =    (list              , value   )      => [...list.slice(0, at), value, ...list.slice(at)];
  const rows = el.rows.map((r) => insert(r, ""));
  return {
    ok: true,
    deck: updateElement(deck, slideIndex, id, (e) => {
      let next = { ...e, rows }            ;
      if (el.colWidths !== undefined) next = { ...next, colWidths: insert(el.colWidths, el.colWidths[source] ?? el.colWidths.at(-1) ?? 1) };
      if (el.align !== undefined) next = { ...next, align: insert(el.align, el.align[source] ?? el.align.at(-1) ?? "left") };
      return next;
    }),
  };
}

/** 列 col（undefined なら末尾の列）を消す。colWidths と align は書いてあるときだけ同じ位置を消す。最後の 1 列は消せない。 */
export function deleteTableColumn(deck         , slideIndex        , id        , col                    )         {
  const el = tableOf(deck, slideIndex, id);
  if (el === undefined) return notTable(id);
  const columns = tableColumnCount(el.rows);
  if (columns <= 1) return { ok: false, reason: "表の最後の 1 列は消せない" };
  const at = col === undefined ? columns - 1 : col;
  if (at < 0 || at >= columns) return { ok: false, reason: `表に ${at + 1} 列目が無い` };
  const drop =    (list              )      => list.filter((_, i) => i !== at);
  // 列が 1 つしか無い行（列数のそろわない表）は、その行の最後のセルを残す。
  const rows = el.rows.map((r) => (r.length > 1 ? drop(r) : r));
  return {
    ok: true,
    deck: updateElement(deck, slideIndex, id, (e) => {
      let next = { ...e, rows }            ;
      if (el.colWidths !== undefined) next = { ...next, colWidths: drop(el.colWidths) };
      if (el.align !== undefined) next = { ...next, align: drop(el.align) };
      return next;
    }),
  };
}

/** 見出しを切り替える。入れると header: true を書き、外すとキーを消す（既定は見出しなし）。表でなければ deck そのものを返す。 */
export function toggleTableHeader(deck         , slideIndex        , id        )          {
  const el = tableOf(deck, slideIndex, id);
  if (el === undefined) return deck;
  return updateElement(deck, slideIndex, id, (e) => withKey(e, "header", el.header === true ? undefined : true));
}

// ---- 表の列の境目のドラッグ ----
// 列幅のモデルは比（colWidths）のまま。境目を引くと表全体の幅は変えず、境目の両側の 2 列で取り合う。
// 1 pt は引いた時点の吸着であって、表の中の枠線がいつも 1 pt に乗る決まりではない（colWidths の検証は足さない）。
// 列幅の並びは units の配列で、合計は表示中の幅を 1 pt へ丸めた値。

/**
 * 列の最小幅（pt）。ドラッグの下限であり deck の決まりではない（手で書いた細い列は通り、勝手に広げない）。
 * 根拠: color-my のセルの内側余白が左右 14 units ずつ、罫線が 2 units で合わせて 15 pt。16 pt は中身の幅が 1 pt 残る下限。
 */
export const TABLE_COLUMN_MIN_PT = 16;

/**
 * 列の境目のドラッグの帯を出せる表か。列が 2 つ以上、行の列数がそろう、colWidths が無いか長さが列数と同じ、の 3 つだけを見る
 * （行の列数がそろわない表と colWidths の長さが違う表は、引いた結果と書かれる値の関係が説明できないので出さない）。
 * align の長さは見ない。align の長さだけが違う表も table-shape の違反だが、列幅の描画は比のままなので帯は出て、引いて確定しても違反は残る。
 */
export function canResizeTableColumns(rows                                , colWidths                               )          {
  const columns = tableColumnCount(rows);
  return columns >= 2 && rows.every((r) => r.length === columns) && (colWidths === undefined || colWidths.length === columns);
}

/**
 * 今の比（colWidths。無ければ等分）と表示中の幅 w（units）から、1 pt の列幅の並び（units）を作る。
 * 合計は w を 1 pt へ丸めた値（w 自体は直さない）。全ての境目を最寄りの 1 pt へ丸め、各列が 1 pt 以上になるよう左から詰める。
 */
export function tableColumnWidths(colWidths                               , columns        , w        , unitsPerPt        )           {
  const g = gridSteps(unitsPerPt);
  const ratios = colWidths ?? Array.from({ length: columns }, () => 1);
  const sum = ratios.reduce((a, b) => a + b, 0);
  const total = roundPos(w, g);
  const edges = [0];
  let acc = 0;
  for (let i = 0; i < columns - 1; i++) {
    acc += ratios[i];
    const at = roundPos((total * acc) / sum, g);
    edges.push(Math.min(Math.max(at, edges[i] + g.pos), total - (columns - 1 - i) * g.pos));
  }
  edges.push(total);
  return edges.slice(1).map((e, i) => e - edges[i]);
}

/**
 * 列幅の並び widths（units）の境目 index（0 始まり。index 列と次の列の境目）を、表の左端からの距離 at（units）へ動かす。
 * at は 1 pt へ丸め、両側の列が最小幅（TABLE_COLUMN_MIN_PT）を下回らない範囲に切り詰める。押した時点の境目がその範囲の外にあれば、
 * その位置までを範囲に含める（細い列を悪くはできないが、戻すことはできる）。余地が無ければ動かない。変わるのは境目の両側の 2 列だけ。
 */
export function moveTableColumnBoundary(widths                   , index        , at        , unitsPerPt        )           {
  const g = gridSteps(unitsPerPt);
  const min = TABLE_COLUMN_MIN_PT * unitsPerPt;
  const left = widths.slice(0, index).reduce((a, b) => a + b, 0);
  const now = left + widths[index];
  const right = now + widths[index + 1];
  const lo = Math.min(left + min, now);
  const hi = Math.max(right - min, now);
  const to = Math.min(Math.max(roundPos(at, g), lo), hi);
  return widths.map((v, i) => (i === index ? to - left : i === index + 1 ? right - to : v));
}

/**
 * 表 id の colWidths を、列幅の並び after（units）にした新しい deck を返す。押した時点の並び before と同じなら deck そのもの
 * （省略していた表は省略のまま）。書くのは colWidths だけ。
 */
export function setTableColumnWidths(deck         , slideIndex        , id        , before                   , after                   )          {
  if (tableOf(deck, slideIndex, id) === undefined || (before.length === after.length && before.every((v, i) => v === after[i]))) return deck;
  return updateElement(deck, slideIndex, id, (e) => ({ ...e, colWidths: [...after] })              );
}

// デッキのエディタの中核（純関数）。ブラウザ（client.ts）と Node（テスト）の両方で動く。
// そのため、値として import するのは src/player/interp.ts と、DOM に触れない純関数（./text-runs.ts、../model/grid.ts など）だけにする
// （node: の module と src/model/resolve.ts は値として読まない）。
// ブラウザへは型を落として配るので、型は必ず import type の行で読む。
//
// 操作はどれも (deck, …) → 新しい deck の純関数で、入力を変えず、対象の要素（またはスライド）の基本の層だけを書く。
// states / keyframes / motion は読み取り専用で、どの操作も変えない。
// 位置と大きさの基準（anchor の点、表示中の矩形）は、サーバーが返したプレイヤー用データの要素（PElement の anchor と frames）から取る。
// anchor の計算は interp.ts の anchorPoint / rectFromAnchor だけが受け持つ（ここに係数の表を書かない）。
//
// 中身:
//   編集できる項目の表（種類ごとのインスペクタの欄）と、編集可否の判定 canEdit（理由つき。条件分岐を画面側に散らさない）
//   項目の設定 setElementField / setSlideField、移動 moveElement（複製のずらしは offsetElement）、リサイズ resizeElement / resizeRect / resizeSnap、
//   数値入力の丸め gridFieldValue、揃える・等間隔の矩形 layoutRect
//   スナップ snapPoint / snapTargets（許容差はテーマから取り、最終の値は 1 pt グリッドに乗る）、要素追加 addElement、当たり判定 hitTest
//   グリッド線を入れたときに出すテンプレート枠 templateFrames（テーマのスロット矩形とページ番号の枠。吸着には使わない）
//   空の枠 emptySlots（slot の参照と、解決済みの矩形による幾何の判定で、どちらでも占有されていないスロット）、点から引く emptySlotAt、
//   名前の表示 slotLabel（どれも生きたエディタの入力の入口だけに使い、選択・吸着・検証・出力には加えない）
//   履歴（Undo / Redo）と、保存の入口の判定 saveGate（保存待ちの決着を含む）
//   発表と出力の入口の判定 outputGate と、その断りの文言 figureRefusal、自動保存の判定 autosaveGate
import { anchorPoint } from "../player/interp.js";
                                                                           
                                                                                                                                                            
import { BLANK_LAYOUT, hasPageNumber } from "../render/pageNumber.js";
import { anchoredRect } from "../model/types.js";
import { followText } from "./text-runs.js";
import { INSTANT_KINDS } from "../model/instant-kinds.js";
import { gridSteps, roundField, roundPos, roundRect, roundSize,                } from "../model/grid.js";
                                                

/** 判定の結果。できないときは画面に出す理由を持つ。 */
                                                                   
const OK          = { ok: true };
const no = (reason        )          => ({ ok: false, reason });

// ---- 編集できる項目 ----

/** インスペクタで編集できる、要素の基本の層の項目。 */
                          
                                     
                                                          
                                                                          
                                                                  

/**
 * 欄の入力の種類。
 *   number: 数値（空ならキーを消す）。text / tex: 文章（確定したときに書く）。bool: 真偽（false ならキーを消す）。
 *   token: テーマの色トークン（「既定」でキーを消す）。status: テーマの statusColors の名前（「なし」でキーを消す）。
 *   role: 文字の役割（「既定」でキーを消す）。preset: テーマのプリセット名（「既定」でキーを消す）。
 *   appearAt: 整数（0 ならキーを消す）。disappearAt: 整数（空 =「最後まで」でキーを消す）。
 */
                                                                                                                                  

export const FIELD_SPECS                                                                       = {
  x: { label: "x（anchor の点）", input: "number" },
  y: { label: "y（anchor の点）", input: "number" },
  w: { label: "幅 w", input: "number" },
  h: { label: "高さ h", input: "number" },
  opacity: { label: "不透明度", input: "number" },
  text: { label: "文章", input: "text" },
  tex: { label: "TeX", input: "tex" },
  display: { label: "別行立て（display）", input: "bool" },
  role: { label: "役割（文字の大きさ）", input: "role" },
  loop: { label: "繰り返し再生（loop）", input: "bool" },
  muted: { label: "音を消す（muted）", input: "bool" },
  color: { label: "色", input: "token" },
  fill: { label: "塗り", input: "token" },
  stroke: { label: "線", input: "token" },
  status: { label: "status", input: "status" },
  strokeWidth: { label: "線幅", input: "number" },
  fillOpacity: { label: "塗りの不透明度", input: "number" },
  appearAt: { label: "appearAt（現れるステップ）", input: "appearAt" },
  disappearAt: { label: "disappearAt（空 = 最後まで）", input: "disappearAt" },
  appear: { label: "出現", input: "preset" },
  disappear: { label: "消失", input: "preset" },
  morph: { label: "モーフ", input: "preset" },
};

const PLACED                 = ["x", "y", "w", "h"];
const TIMING                 = ["opacity", "appearAt", "disappearAt", "appear", "disappear", "morph"];

/** 種類ごとのインスペクタの欄（並びは画面の順）。 */
export const KIND_FIELDS                                                         = {
  text: [...PLACED, "text", "role", "color", "status", ...TIMING],
  math: [...PLACED, "tex", "display", "role", "color", ...TIMING],
  ipe: [...PLACED, ...TIMING],
  image: [...PLACED, ...TIMING],
  video: [...PLACED, "loop", "muted", ...TIMING],
  table: [...PLACED, "color", "fill", "stroke", ...TIMING],
  shape: [...PLACED, "fill", "stroke", "strokeWidth", "status", ...TIMING],
  path: ["stroke", "strokeWidth", "status", ...TIMING],
  region: ["color", "fillOpacity", "strokeWidth", "status", ...TIMING],
};

/** 出現・消失・モーフのプリセットの欄。 */
const PRESET_FIELDS                          = ["appear", "disappear", "morph"];

/**
 * 書式パネルに出す欄（KIND_FIELDS の順）。即時の種類（文字と数式。model/instant-kinds.ts）では、選んでも効かない
 * 出現・消失・モーフの 3 欄を除く（deck の値はそのまま残す。canEdit と setElementField は KIND_FIELDS のまま）。
 */
export function inspectorFields(kind             )                          {
  return INSTANT_KINDS.has(kind) ? KIND_FIELDS[kind].filter((f) => !PRESET_FIELDS.includes(f)) : KIND_FIELDS[kind];
}

/** status が色を決める欄（その欄の直接の色と status は互いを打ち消す）。 */
const STATUS_FIELD                                                       = { text: "color", shape: "fill", path: "stroke", region: "color" };

/** 点列で形が決まる種類（位置と大きさの項目を持たない）。 */
export function isPointKind(kind             )                            {
  return kind === "path" || kind === "region";
}

/** 編集の操作。欄の項目に加え、キャンバスでの移動とハンドルによるリサイズ。 */
                                                      

const GEOMETRY = ["x", "y", "w", "h"]         ;
const KEYFRAME_FIELDS = ["x", "y", "w", "h", "opacity"]         ;

/** 1 つの state が上書きする項目（motion は x, y を、keyframes はその項目を、status と status の欄は互いを上書きする）。 */
function stateOverrides(st          , kind             )              {
  const out = new Set        (Object.keys(st).filter((k) => k !== "at" && k !== "keyframes" && k !== "motion"));
  for (const k of st.keyframes ?? []) for (const f of KEYFRAME_FIELDS) if (k[f] !== undefined) out.add(f);
  if (st.motion !== undefined) ["x", "y"].forEach((f) => out.add(f));
  const field = STATUS_FIELD[kind];
  if (field !== undefined && st.status !== undefined) out.add(field);
  if (field !== undefined && st[field                  ] !== undefined) out.add("status");
  return out;
}

/** ステップ step で効いている state（at <= step）のうち、項目 field を上書きしているものの at。無ければ undefined。 */
function overriddenAt(el            , step        , field        )                     {
  return (el.states ?? []).filter((st) => st.at <= step && stateOverrides(st, el.kind).has(field)).at(-1)?.at;
}

function visibleAt(el            , step        )          {
  return (el.appearAt ?? 0) <= step && (el.disappearAt === undefined || step < el.disappearAt);
}

function hasMotion(el            , step        )          {
  return el.motion !== undefined || (el.states ?? []).some((st) => st.at <= step && st.motion !== undefined);
}

function baseKeyframed(el            , field        )          {
  return (el.keyframes ?? []).some((k) => k[field                  ] !== undefined);
}

/**
 * 要素の、表示中のステップ step での編集可否。規則:
 *   その種類に無い項目は不可。
 *   at <= step の state がその項目を持つ（上書きしている）なら、その項目は不可。
 *   基本の keyframes が持つ項目（x, y, w, h, opacity）は不可。
 *   基本か、効いている state に motion がある要素は、移動とハンドルのリサイズが不可（x, y の欄も不可。w, h の欄は可）。
 *   表示中のステップで見えない要素は、移動とリサイズが不可。
 *   anchor が ipe-origin の要素は、ハンドルのリサイズが不可。
 *   appear / disappear / morph が { preset, durationMs } の形なら、その項目は不可（v1 では保持だけする）。
 */
export function canEdit(el            , step        , action        )          {
  const placed = !isPointKind(el.kind);
  const overridden = (fields                   )                      => {
    for (const f of fields) {
      const at = overriddenAt(el, step, f);
      if (at !== undefined) return no(`ステップ ${at} の state が ${f} を上書きしている（state は v1 では編集しない）`);
    }
    return undefined;
  };
  const keyframed = (fields                   )                      =>
    fields.some((f) => baseKeyframed(el, f)) ? no("基本の keyframes が動かしている項目（keyframes は v1 では編集しない）") : undefined;

  if (action === "move" || action === "resize") {
    if (placed && hasMotion(el, step)) return no("motion で位置が決まる要素は、キャンバスで動かせない");
    if (!visibleAt(el, step)) return no("表示中のステップでは見えない要素は、キャンバスで動かせない");
    if (!placed) return OK;
    if (action === "resize" && el.anchor === "ipe-origin") {
      return no(`anchor が ${el.anchor} の要素は、ハンドルで大きさを変えられない（w, h の欄で変える）`);
    }
    const fields = action === "move" ? ["x", "y"] : GEOMETRY;
    const blocked = keyframed(fields) ?? overridden(fields);
    if (blocked !== undefined) return blocked;
    if (action === "move" && (el.x === undefined || el.y === undefined)) {
      const size = overridden(["w", "h"]);
      if (size !== undefined) return no("スロットに置いた要素で、state が大きさを上書きしているので、基本の位置を求められない");
    }
    return OK;
  }

  if (!KIND_FIELDS[el.kind].includes(action)) return no(`${el.kind} には ${action} の項目が無い`);
  if ((action === "appear" || action === "disappear" || action === "morph") && typeof el[action] === "object") {
    return no("{ preset, durationMs } の形の指定は v1 では編集しない（保持する）");
  }
  if ((action === "x" || action === "y") && hasMotion(el, step)) return no("motion で位置が決まる要素");
  return keyframed(KEYFRAME_FIELDS.filter((f) => f === action)) ?? overridden([action]) ?? OK;
}

// ---- 項目の設定 ----

                                                   

/** この値ならキーを書かない（既定値と同じ）。 */
const DROPPED                                                 = { appearAt: 0, display: false, loop: false, muted: false };

export function updateSlide(deck         , slideIndex        , f                           )          {
  return { ...deck, slides: deck.slides.map((s, i) => (i === slideIndex ? f(s) : s)) };
}

export function updateElement(deck         , slideIndex        , id        , f                                )          {
  return updateSlide(deck, slideIndex, (s) => ({ ...s, elements: s.elements.map((el) => (el.id === id ? f(el) : el)) }));
}

/** オブジェクトのキー key を value にする（undefined ならキーを消す）。入力は変えない。 */
export function withKey                  (obj   , key        , value         )    {
  const out = { ...obj }                           ;
  if (value === undefined) delete out[key];
  else out[key] = value;
  return out     ;
}

/**
 * 要素の基本の層の項目を設定する。value が undefined・空文字・既定値（appearAt 0、display・loop・muted の false）ならキーを消す。
 * ただし text の必須の文（text）はキーを消さず、空なら text: "" を書く（空にした枠の文字を要素ごと消すかは ops.ts の dropEmptiedSlotText）。
 * appear / disappear / morph が { preset, durationMs } の形なら変えない。ほかの項目と states / keyframes / motion は変えない。
 */
export function setElementField(deck         , slideIndex        , id        , field              , value       )          {
  return updateElement(deck, slideIndex, id, (el) => {
    if ((field === "appear" || field === "disappear" || field === "morph") && typeof el[field] === "object") return el;
    const required = field === "text" && el.kind === "text";
    const drop = !required && (value === undefined || value === "" || (Object.hasOwn(DROPPED, field) && DROPPED[field] === value));
    const next = withKey(el, field, drop ? undefined : required ? value ?? "" : value);
    // 文を替えたら、基本の層の runs を新しい文に追随させる（空になれば runs のキーを消す）。
    if (field === "text" && el.kind === "text" && el.runs !== undefined && next.kind === "text") {
      const runs = followText(el.runs, el.text, typeof value === "string" ? value : "");
      return withKey(next, "runs", runs.length === 0 ? undefined : runs);
    }
    return next;
  });
}

/** スライドの編集できる項目。 */
                                                                   

/**
 * transition は { preset, durationMs } の形なら不可。stepCount は明示されたスライドでだけ可（明示の無いスライドは自動導出のまま）。
 * pageNumber は白紙のスライドでだけ可（白紙以外は常にページ番号あり）。
 */
export function canEditSlide(slide          , field            )          {
  if (field === "transition" && typeof slide.transition === "object") return no("{ preset, durationMs } の形の指定は v1 では編集しない（保持する）");
  if (field === "stepCount" && slide.stepCount === undefined) return no("stepCount は明示されていない（要素から自動で決まる）");
  if (field === "pageNumber" && slide.layout !== BLANK_LAYOUT) return no("ページ番号を切り替えられるのは白紙のスライドだけ（ほかのレイアウトは常にページ番号あり）");
  return OK;
}

/**
 * スライドの項目を設定する。transition は名前か undefined（「既定」= キーを消す）。pageNumber は明示の true か false。
 * 編集できない項目と、型の合わない値なら deck をそのまま返す。
 */
export function setSlideField(deck         , slideIndex        , field            , value                                       )          {
  const slide = deck.slides[slideIndex];
  if (!canEditSlide(slide, field).ok) return deck;
  if (field === "stepCount" && (typeof value !== "number" || !Number.isInteger(value))) return deck;
  if (field === "pageNumber" && typeof value !== "boolean") return deck;
  return updateSlide(deck, slideIndex, (s) => withKey(s, field, value === "" ? undefined : value));
}

/** デッキ単位の編集できる項目。 */
                               

/**
 * デッキの項目を設定する。lang は ja（既定）を選ぶとキーを消し、en を選ぶと "lang": "en" を書く
 * （ja → en → ja で元の deck と同じ形に戻り、保存の整形もバイト単位で戻る）。ほかの値と、変わらない値では deck をそのまま返す。
 */
export function setDeckField(deck         , field           , value        )          {
  if (value !== "ja" && value !== "en") return deck;
  const next = value === "ja" ? undefined : value;
  if (deck[field] === next) return deck;
  return withKey(deck, field, next);
}

// ---- 位置と大きさ ----
// 操作は、書く項目だけを 1 pt グリッド（src/model/grid.ts。位置は 1 pt、幅と高さは偶数 pt）にそろえる:
//   移動（ドラッグ・矢印・複数移動・揃える）は位置の両軸、等間隔は選んだ軸の位置だけ、リサイズは矩形全体、数値入力はその項目だけ。
//   複製と貼り付けのずらし（offsetElement）は丸めない。触っていない要素と項目は変えない（古いグリッド外の値は検証が名指しする）。

export const round2 = (v        )         => {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
};

/** テーマのグリッドの刻み（位置 1 pt、寸法 2 pt。stage.unitsPerPt から導く）。 */
export const gridOf = (theme       )            => gridSteps(theme.stage.unitsPerPt);

/** 表示中のステップの矩形（プレイヤー用データの静的な状態）。 */
export function frameRect(pel          , step        )        {
  return pel.frames[Math.max(0, Math.min(step, pel.frames.length - 1))].rect;
}

/**
 * 揃える・等間隔・複数の吸着で使う要素の矩形。系列に結びついた path は series.frame（移動が書くのもこの枠）、
 * ほかは表示中の矩形（frameRect）。
 */
export function layoutRect(el            , pel          , step        )        {
  return el.kind === "path" && el.series !== undefined ? { ...el.series.frame } : frameRect(pel, step);
}

/** 位置の軸。移動で書く軸を限るときに渡す。 */
                                

/**
 * 要素の位置を delta だけ動かし、書く値を place で整える。基本の層の位置の項目だけを書く。
 * axis を渡すとその軸だけを書き、もう片方の軸は値も有無も変えない（グリッドから外れた値も丸めない）。省略なら両軸を書く。
 *   位置を持つ種類: 基本の anchor の点（x, y。無ければ表示中の矩形の anchor の点）に delta を足して x, y に書く。
 *     axis を渡したときは、その軸のキーがあればその値、無ければ表示中の矩形の anchor の点のその軸を基点にして、そのキーだけを書く。
 *   path（点列）と region: 全点の平行移動。系列に結びついた path: series.frame の x, y を動かす（axis を渡せばその軸だけ）。
 */
function shiftElement(deck         , slideIndex        , id        , pel          , step        , delta        , place                       , axis          )          {
  const [dx, dy] = delta;
  const onX = axis !== "y";
  const onY = axis !== "x";
  return updateElement(deck, slideIndex, id, (el) => {
    if (el.kind === "path" && el.series !== undefined) {
      const f = el.series.frame;
      return { ...el, series: { ...el.series, frame: { ...f, x: onX ? place(f.x + dx) : f.x, y: onY ? place(f.y + dy) : f.y } } };
    }
    if (el.kind === "path" || el.kind === "region") return { ...el, points: (el.points ?? []).map(([x, y])        => [onX ? place(x + dx) : x, onY ? place(y + dy) : y]) };
    if (axis !== undefined) {
      const i = axis === "x" ? 0 : 1;
      return { ...el, [axis]: place((el[axis] ?? anchorPoint(pel.anchor, frameRect(pel, step))[i]) + delta[i]) };
    }
    const [bx, by] = el.x !== undefined && el.y !== undefined ? [el.x, el.y] : anchorPoint(pel.anchor, frameRect(pel, step));
    return { ...el, x: place(bx + dx), y: place(by + dy) };
  });
}

/**
 * 要素を delta だけ動かす（ドラッグ・矢印・複数移動・揃える・等間隔）。足した後の位置を最寄りの 1 pt へ丸めて書く
 * （中間は大きい側。合格済みの要素は delta だけ動く）。寸法は直さない。
 * axis を渡すと、その軸だけを書く（等間隔。もう片方の軸は丸めず、省略されていれば書き足さない）。
 */
export function moveElement(deck         , slideIndex        , id        , pel          , step        , delta        , theme       , axis          )          {
  const g = gridOf(theme);
  return shiftElement(deck, slideIndex, id, pel, step, delta, (v) => roundPos(v, g), axis);
}

/** 複製と貼り付けのずらし。delta だけ動かし、グリッドへは丸めない（ずらしの量は 1 pt の倍数なので、合格済みの要素はグリッドに乗ったまま）。 */
export function offsetElement(deck         , slideIndex        , id        , pel          , step        , delta        )          {
  return shiftElement(deck, slideIndex, id, pel, step, delta, round2);
}

/** リサイズのハンドル（方角）。 */
                                                                       
export const HANDLES                    = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** ハンドルの、矩形の中での相対位置（0 = 左・上、1 = 右・下）。 */
export function handlePoint(r       , h        )         {
  const fx = h.includes("w") ? 0 : h.includes("e") ? 1 : 0.5;
  const fy = h.includes("n") ? 0 : h.includes("s") ? 1 : 0.5;
  return [r.x + fx * r.w, r.y + fy * r.h];
}

/**
 * ハンドル h を点 p へ動かしたときの矩形。矩形全体を 1 pt グリッドにそろえる:
 *   動かす軸: 反対側（固定側）の辺を最寄りの 1 pt へ、寸法をポインタまでの距離から最寄りの偶数 pt へ（最小は偶数 pt 1 つ）。
 *   動かさない軸: 始端を最寄りの 1 pt へ、寸法を最寄りの偶数 pt へ（寸法 0 の軸は 0 のまま。点列の外接矩形の線）。
 */
export function resizeRect(r       , h        , p        , theme       )        {
  const g = gridOf(theme);
  const axis = (start        , size        , low         , high         , q        )                   => {
    if (low) {
      const end = roundPos(start + size, g);
      const s = roundSize(end - q, g);
      return [end - s, s];
    }
    if (high) {
      const from = roundPos(start, g);
      return [from, roundSize(q - from, g)];
    }
    return [roundPos(start, g), size === 0 ? 0 : roundSize(size, g)];
  };
  const [x, w] = axis(r.x, r.w, h.includes("w"), h.includes("e"), p[0]);
  const [y, hh] = axis(r.y, r.h, h.includes("n"), h.includes("s"), p[1]);
  return { x, y, w, h: hh };
}

/**
 * リサイズの 1 回分: 点 p を吸着させ（snapPoint）、resizeRect で矩形をそろえる。動かす辺は寸法の丸めで吸着の対象から 1 pt までずれうるので、
 * 動かす軸のガイドは最終の辺の位置に出す。
 */
export function resizeSnap(r       , h        , p        , targets             , theme       )                                   {
  const snapped = snapPoint(p, targets, theme);
  const rect = resizeRect(r, h, snapped.point, theme);
  const edge = (axis           )                     => {
    const [low, high] = axis === "x" ? [h.includes("w"), h.includes("e")] : [h.includes("n"), h.includes("s")];
    const [start, size] = axis === "x" ? [rect.x, rect.w] : [rect.y, rect.h];
    return low ? start : high ? start + size : undefined;
  };
  return { rect, guides: snapped.guides.map((guide) => ({ ...guide, at: edge(guide.axis) ?? guide.at })) };
}

/**
 * 要素の矩形を rect にする。基本の層だけを書く。
 *   位置を持つ種類: rect を 1 pt グリッドにそろえ（x, y は 1 pt、w, h は偶数 pt）、その anchor の点を x, y に、大きさを w, h に書く。
 *   path と region: 表示中の外接矩形から rect への写像で点列を拡大縮小し、各点を 1 pt へ丸める。
 *   系列に結びついた path: 同じ写像を series.frame にかけ、x, y を 1 pt、w, h を偶数 pt（最小も同じ）へ丸める。
 * 外接矩形の幅や高さが 0 の軸は、拡大縮小せずに平行移動だけする。
 */
export function resizeElement(deck         , slideIndex        , id        , pel          , step        , rect       , theme       )          {
  const g = gridOf(theme);
  const old = frameRect(pel, step);
  const sx = old.w > 0 ? rect.w / old.w : 1;
  const sy = old.h > 0 ? rect.h / old.h : 1;
  const mapX = (x        ) => rect.x + (x - old.x) * sx;
  const mapY = (y        ) => rect.y + (y - old.y) * sy;
  return updateElement(deck, slideIndex, id, (el) => {
    if (el.kind === "path" && el.series !== undefined) {
      const f = el.series.frame;
      const frame = { x: roundPos(mapX(f.x), g), y: roundPos(mapY(f.y), g), w: roundSize(f.w * sx, g), h: roundSize(f.h * sy, g) };
      return { ...el, series: { ...el.series, frame } };
    }
    if (el.kind === "path" || el.kind === "region") {
      return { ...el, points: (el.points ?? []).map(([x, y])        => [roundPos(mapX(x), g), roundPos(mapY(y), g)]) };
    }
    const r = roundRect(rect, g);
    const [x, y] = anchorPoint(pel.anchor, r);
    return { ...el, x: round2(x), y: round2(y), w: r.w, h: r.h };
  });
}

/** 数値入力の値を項目の刻みへそろえる（x, y は最寄りの 1 pt、w, h は最寄りの偶数 pt で最小も同じ）。ほかの項目と空（undefined）はそのまま。 */
export function gridFieldValue(field              , value                    , theme       )                     {
  if (value === undefined || !(field === "x" || field === "y" || field === "w" || field === "h")) return value;
  return roundField(field, value, gridOf(theme));
}

// ---- スナップ ----

/** スナップの対象（軸ごとの値と、ガイドに出す説明）。 */
                                                       
                                                               
/** ガイドの線。axis が x なら縦線（x = at）、y なら横線（y = at）。 */
                                                                   
                                                         

/**
 * スライドのステップ step の吸着の対象。theme.snap.targets のうち次を集め、値を最寄りの 1 pt へ丸める（ガイドも丸めた位置に出る）:
 *   element-anchors: 自分（selfId。複数選択では id の配列）以外の、見えている要素の anchor の点
 *   slot-bounds: レイアウトのスロットの境界、slide-edges: 舞台の端、center-lines: 舞台の中心線
 * targets の grid は動きを変えない（互換のために残る値。最終の 1 pt への丸めは snapPoint がいつもかける）。
 */
export function snapTargets(theme       , slide          , pslide        , step        , selfId                                        )              {
  const g = gridOf(theme);
  const out              = { x: [], y: [] };
  const self = new Set(selfId === undefined ? [] : typeof selfId === "string" ? [selfId] : selfId);
  const want = new Set(theme.snap.targets);
  const add = (x                    , y                    , label        ) => {
    if (x !== undefined) out.x.push({ at: roundPos(x, g), label });
    if (y !== undefined) out.y.push({ at: roundPos(y, g), label });
  };
  if (want.has("element-anchors")) {
    for (const pe of pslide.elements) {
      if (self.has(pe.id) || !(pe.appearAt <= step && step < pe.disappearAt)) continue;
      const [x, y] = anchorPoint(pe.anchor, frameRect(pe, step));
      add(x, y, `要素 ${pe.id} の anchor`);
    }
  }
  if (want.has("slot-bounds")) {
    for (const [name, s] of Object.entries(theme.layouts[slide.layout]?.slots ?? {})) {
      add(s.x, s.y, `スロット ${name} の左上の辺`);
      add(s.x + s.w, s.y + s.h, `スロット ${name} の右下の辺`);
    }
  }
  const { width, height } = theme.stage;
  if (want.has("slide-edges")) {
    add(0, 0, "舞台の端");
    add(width, height, "舞台の端");
  }
  if (want.has("center-lines")) add(width / 2, height / 2, "舞台の中心線");
  return out;
}

/** テンプレート枠の 1 つ（name はスロット名か page-number、rect はテーマの矩形そのもの。units）。 */
                                                          

/**
 * グリッド線を入れたときに出すテンプレート枠。スライドのレイアウトの全スロットの矩形（テーマに書かれた順。スロットの anchor は top-left なので
 * そのまま）に、ページ番号が出るスライド（hasPageNumber）ではページ番号の枠（Theme.pageNumber を anchoredRect で左上の矩形にしたもの）を足す。
 * 読むのはテーマとスライドのレイアウト（とページ番号の切り替え）だけで、要素の有無・位置寸法の上書き・ステップ・textInset では変わらない。
 * 吸着（snapTargets）には使わない（見せるだけ）。
 */
export function templateFrames(theme       , slide                                         )                  {
  const out                  = Object.entries(theme.layouts[slide.layout]?.slots ?? {}).map(([name, s]) => ({ name, rect: { x: s.x, y: s.y, w: s.w, h: s.h } }));
  if (hasPageNumber(slide, theme)) {
    const p = theme.pageNumber;
    out.push({ name: "page-number", rect: anchoredRect(p.anchor, p.x, p.y, p.w, p.h) });
  }
  return out;
}

/**
 * 空の枠の 1 つ（name はスロット名、rect はテーマの矩形そのもの。role・textInset・textValign はスロットの値で、省略は内側余白 0・上寄せ）。
 * エディタの生きた重ねる層と要素パネルにだけ出す入力の入口で、deck.json にも舞台の HTML にも書かない。
 */
                                                                                                                    

/** 矩形の面積（幅か高さが 0 以下なら 0）。 */
const area = (r       )         => (r.w > 0 && r.h > 0 ? r.w * r.h : 0);

/** 2 つの矩形の交差（正の面積が無ければ undefined。辺だけの接触は交差にしない）。 */
function intersect(a       , b       )                    {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const w = Math.min(a.x + a.w, b.x + b.w) - x;
  const h = Math.min(a.y + a.h, b.y + b.h) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : undefined;
}

/** 矩形の和集合の正確な面積（座標の圧縮。重なりを二重に数えない）。 */
function unionArea(rects                  )         {
  const xs = [...new Set(rects.flatMap((r) => [r.x, r.x + r.w]))].sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const [x0, x1] = [xs[i], xs[i + 1]];
    const spans = rects.filter((r) => r.x <= x0 && x1 <= r.x + r.w).map((r) => [r.y, r.y + r.h]).sort((a, b) => a[0] - b[0]);
    let covered = 0;
    let end = -Infinity;
    for (const [y0, y1] of spans) {
      if (y1 <= end) continue;
      covered += y1 - Math.max(y0, end);
      end = y1;
    }
    total += covered * (x1 - x0);
  }
  return total;
}

/**
 * 要素がステップ step で場所を占める候補なら、その矩形（layoutRect。系列の path は series.frame、ほかは静的な矩形）。候補でなければ undefined。
 * 候補でないもの: 見える範囲（appearAt <= step < disappearAt）の外、不透明度 0 以下、空白だけの文字（text はそのステップの文字、math は tex）、
 * draw（省略は 1）が 0 以下の path、そのステップの色に fill も stroke も無い shape、面積 0 の矩形（水平・垂直の線）。空のセルの表は候補のまま。
 */
function occupyingRect(el            , pel          , step        )                    {
  if (!(pel.appearAt <= step && step < pel.disappearAt)) return undefined;
  const f = pel.frames[Math.max(0, Math.min(step, pel.frames.length - 1))];
  if (!(f.opacity > 0)) return undefined;
  if (el.kind === "text" && (f.text ?? el.text ?? "").trim() === "") return undefined;
  // 型は tex を必須とするが、欄を空にすると setElementField がキーごと消すので、生の deck ではキーが無いことがある（空白だけと同じに除く）。
  if (el.kind === "math" && (el.tex ?? "").trim() === "") return undefined;
  if (el.kind === "path" && (f.draw ?? 1) <= 0) return undefined;
  if (el.kind === "shape" && f.colors.fill === undefined && f.colors.stroke === undefined) return undefined;
  const r = layoutRect(el, pel, step);
  return area(r) > 0 ? r : undefined;
}

/**
 * スロット rect が、候補の矩形 rects（あるステップの全候補）で置かれているか。S は枠の面積、E は要素の面積、I は枠との交差の面積。
 *   2I >= min(E, S) の要素を「この枠に属する要素」とし、属する要素と枠との交差の和集合 U1 が 50·U1 >= S（枠の 2% 以上）か、
 *   候補全部と枠との交差の和集合 U2 が 4·U2 >= S（枠の 25% 以上）なら置かれている（割り算と許容差を使わない整数倍の形）。
 */
function placedIn(rect       , rects                  )          {
  const s = area(rect);
  const own          = [];
  const all          = [];
  for (const r of rects) {
    const cut = intersect(r, rect);
    if (cut === undefined) continue;
    all.push(cut);
    if (2 * area(cut) >= Math.min(area(r), s)) own.push(cut);
  }
  return 50 * unionArea(own) >= s || 4 * unionArea(all) >= s;
}

/**
 * スライドの空の枠（テーマに書かれた順）。pslide はそのスライドの解決済みのプレイヤー用データ（生のスライドから矩形を再現しない）。
 * どちらかの枝で占有された枠は返さない:
 *   参照の枝: どの要素であれその枠を slot で指していれば占有（種類・位置の上書き・ステップ・見えるかどうか・空文字を問わない）。
 *   幾何の枝: スライドのどれか 1 つのステップ（0 <= step < stepCount）で、生の要素と id で対応する候補（occupyingRect）の矩形で
 *            置かれていれば（placedIn）占有。ほかの枠を指す要素も候補にする。判定はスライド全体で 1 つ（表示中のステップによらない）。
 * 白紙（スロットが無い）は 0 個。ページ番号は対象外。
 */
export function emptySlots(theme       , slide          , pslide        )              {
  const slots = Object.entries(theme.layouts[slide.layout]?.slots ?? {});
  const referenced = new Set(slide.elements.map((e) => ("slot" in e ? e.slot : undefined)));
  const raw = new Map(slide.elements.map((e) => [e.id, e]));
  const steps            = [];
  for (let step = 0; step < pslide.stepCount; step++) {
    steps.push(pslide.elements.flatMap((pel) => {
      const el = raw.get(pel.id);
      const r = el === undefined ? undefined : occupyingRect(el, pel, step);
      return r === undefined ? [] : [r];
    }));
  }
  return slots
    .map(([name, s])            => ({
      name, rect: { x: s.x, y: s.y, w: s.w, h: s.h }, role: s.role, textInset: s.textInset ?? { x: 0, y: 0 }, textValign: s.textValign ?? "top",
    }))
    .filter((slot) => !referenced.has(slot.name) && !steps.some((rects) => placedIn(slot.rect, rects)));
}

/** 点 p（舞台座標）を含む空の枠。重なる枠ではテーマに書かれた順の後ろの 1 つ。枠の外なら undefined（余白は付けない）。 */
export function emptySlotAt(slots                      , p        )                        {
  return slots.filter(({ rect: r }) => r.x <= p[0] && p[0] <= r.x + r.w && r.y <= p[1] && p[1] <= r.y + r.h).at(-1);
}

/** 空の枠の名前の表示（既知の枠だけ日本語。段が 1 つだけのレイアウトの col1 は「本文」）。names はそのレイアウトのスロット名の全部。 */
export function slotLabel(names                   , name        )         {
  if (/^col\d+$/.test(name) && names.filter((n) => /^col\d+$/.test(n)).length === 1) return "本文";
  return SLOT_LABELS[name] ?? name;
}

const SLOT_LABELS                                   = {
  title: "タイトル", lead: "リード", main: "メインセンテンス", col1: "1段目", col2: "2段目", col3: "3段目", band1: "上段", band2: "下段",
};

/**
 * 点 p を吸着させる（軸ごと）。theme.snap.enabled が true で、許容差（theme.snap.tolerance）以内に対象があれば、いちばん近いものに
 * 合わせてガイドを返す。無ければ（enabled が false のときも）最寄りの 1 pt へ丸める。最終の値はいつも 1 pt に乗る
 * （対象の値も 1 pt へ丸める）。画面にこれを切る口は無い。
 */
export function snapPoint(p        , targets             , theme       )          {
  const g = gridOf(theme);
  const guides          = [];
  const axis = (v        , name           )         => {
    if (theme.snap.enabled) {
      let best                        ;
      for (const t of targets[name]) {
        const d = Math.abs(t.at - v);
        if (d <= theme.snap.tolerance && (best === undefined || d < Math.abs(best.at - v))) best = t;
      }
      if (best !== undefined) {
        const at = roundPos(best.at, g);
        guides.push({ axis: name, at, label: best.label });
        return at;
      }
    }
    return roundPos(v, g);
  };
  return { point: [axis(p[0], "x"), axis(p[1], "y")], guides };
}

/** 移動の量 delta を、表示中の anchor の点が吸着する量に直す（書くときに moveElement が 1 pt へ丸める）。 */
export function snapMove(pel          , step        , delta        , targets             , theme       )                                     {
  const [x0, y0] = anchorPoint(pel.anchor, frameRect(pel, step));
  const { point, guides } = snapPoint([x0 + delta[0], y0 + delta[1]], targets, theme);
  return { delta: [round2(point[0] - x0), round2(point[1] - y0)], guides };
}

/**
 * Shift ドラッグの軸。押した点からの生の差 raw（吸着の前）の絶対値の大きい方。同じなら横（x）、差が 0 なら軸は無い（undefined）。
 * 動きのたびに選び直す（しきい値で固定せず、履歴も持たない）。
 */
export function dragAxis(raw        )                      {
  const [ax, ay] = [Math.abs(raw[0]), Math.abs(raw[1])];
  if (ax === 0 && ay === 0) return undefined;
  return ax >= ay ? "x" : "y";
}

/**
 * 吸着の結果（snapMove・snapMoveGroup）を軸 axis に限る。固定する軸の量は 0（吸着も 1 pt への丸めもしない）、ガイドは動かす軸のものだけ。
 * 動かす軸の量とガイドは限らないときと同じ。書くときは moveElement の axis で固定する軸のキーに触らない。
 */
export function limitToAxis(snapped                                    , axis         )                                     {
  return { delta: axis === "x" ? [snapped.delta[0], 0] : [0, snapped.delta[1]], guides: snapped.guides.filter((g) => g.axis === axis) };
}

// ---- 要素追加 ----

/** 追加できる種類（既存の種類だけ）。 */
export const ADD_KINDS                         = ["text", "math", "shape", "path", "region", "ipe", "image", "video", "table"];
/** 画面（ツールバーの追加のボタンとメニューの「挿入」）に出す追加の種類。shape・path・region は既存の要素の表示と編集だけを残す。 */
export const TOOLBAR_ADD_KINDS                         = ["text", "math", "ipe", "image", "video", "table"];

/** ファイルを選んで足す種類（図、画像、動画）と、その拡張子（小文字だけ。スキーマと同じ）。 */
const ASSET_KIND_EXTENSIONS                                                            = {
  ipe: [".ipe"], image: [".svg", ".png", ".jpg", ".webp"], video: [".mp4", ".webm"],
};

/** 種類がファイルを選んで足す種類（ipe・image・video）か。 */
export function isAssetKind(kind             )                                    {
  return Object.hasOwn(ASSET_KIND_EXTENSIONS, kind);
}

/** 図・画像・動画の、選べるファイル（デッキの assets/ にある、その種類の拡張子のファイル）。 */
export function assetChoices(kind             , assets                   )           {
  const exts = ASSET_KIND_EXTENSIONS[kind] ?? [];
  return assets.filter((a) => exts.some((x) => a.endsWith(x)));
}

/** 種類を追加できるか。ipe / image / video は assets/ にその種類のファイルが無ければ不可。 */
export function canAdd(kind             , assets                   )          {
  if (isAssetKind(kind) && assetChoices(kind, assets).length === 0) {
    return no(`assets/ に ${ASSET_KIND_EXTENSIONS[kind] .join(" / ")} のファイルがありません`);
  }
  return OK;
}

/** 追加する要素の大きさ（位置を持つ種類）。 */
const ADD_SIZE                                                                                                      = {
  text: [640, 72], math: [400, 100], shape: [320, 200], ipe: [640, 360], image: [640, 360], video: [640, 360], table: [960, 240],
};

/** 追加する表の行数と列数（見出しの行を含む）。セルは空文字。 */
export const ADD_TABLE_SIZE = { rows: 3, columns: 3 }         ;

/**
 * 要素を足す。追加した要素の id を返す。
 *   id: <slide-id>-<kind>-<n>（デッキ全体のスライドと要素の id で未使用の最小の n、1 から）
 *   objectTag: <kind>-p<スライドの 1 始まりの位置>-<そのスライドの同じ prefix の最大 serial + 1>（figure- は付けない）
 *   位置を持つ種類: スロットなしで anchor center、舞台の中心（theme.stage の半分）
 *   appearAt: 表示中のステップ（0 なら書かない）。色・role・size・z・opacity は書かない（テーマの既定に任せる）。
 *   text: "テキスト"、math: "x"、shape: rect、path: 中心を通る水平の 2 点、region: 中心の 320×200 の四角の 4 点、ipe / image / video: src、
 *   table: 3 行 × 3 列の空のセルで、1 行目を見出し（header: true）にする
 *   size を渡せば、ipe / image / video はその大きさ（units）で置く（画面は ipe を図の実寸で置くのに使う）。
 */
export function addElement(
  deck         , slideIndex        , kind             , step        , theme       , src         , size                           ,
)                                {
  const slide = deck.slides[slideIndex];
  const used = new Set([...deck.slides.map((s) => s.id), ...deck.slides.flatMap((s) => s.elements.map((e) => e.id))]);
  let n = 1;
  while (used.has(`${slide.id}-${kind}-${n}`)) n++;
  const id = `${slide.id}-${kind}-${n}`;
  const tag = new RegExp(`^${kind}-p\\d+-(\\d+)$`);
  const serial = slide.elements.reduce((m, e) => Math.max(m, Number(tag.exec(e.objectTag ?? "")?.[1] ?? 0)), 0) + 1;
  const cx = theme.stage.width / 2;
  const cy = theme.stage.height / 2;
  const common = { id, objectTag: `${kind}-p${slideIndex + 1}-${serial}`, ...(step > 0 ? { appearAt: step } : {}) };
  const placed = (w        , h        ) => ({ anchor: "center"         , x: cx, y: cy, w, h });
  let el            ;
  switch (kind) {
    case "text":
      el = { ...common, kind, text: "テキスト", ...placed(...ADD_SIZE.text) };
      break;
    case "math":
      el = { ...common, kind, tex: "x", ...placed(...ADD_SIZE.math) };
      break;
    case "shape":
      el = { ...common, kind, shape: "rect", ...placed(...ADD_SIZE.shape) };
      break;
    case "ipe":
    case "image":
    case "video":
      if (src === undefined) throw new Error(`${kind} の追加には src が要る`);
      el = { ...common, kind, src, ...(size === undefined ? placed(...ADD_SIZE[kind]) : placed(size.w, size.h)) };
      break;
    case "table": {
      const rows = Array.from({ length: ADD_TABLE_SIZE.rows }, () => Array.from({ length: ADD_TABLE_SIZE.columns }, () => ""));
      el = { ...common, kind, rows, header: true, ...placed(...ADD_SIZE.table) };
      break;
    }
    case "path":
      el = { ...common, kind, points: [[cx - 160, cy], [cx + 160, cy]] };
      break;
    case "region":
      el = { ...common, kind, points: [[cx - 160, cy - 100], [cx + 160, cy - 100], [cx + 160, cy + 100], [cx - 160, cy + 100]] };
      break;
  }
  return { deck: updateSlide(deck, slideIndex, (s) => ({ ...s, elements: [...s.elements, el] })), id };
}

// ---- 当たり判定 ----

/**
 * 舞台座標の点 p にある、ステップ step で見えている要素のうち、いちばん手前のもの（z が大きい方、同じなら後ろに書かれた方）。
 * 矩形は slop だけ広げて見る（幅や高さが 0 の線をつかめるように）。無ければ undefined。
 */
export function hitTest(slide          , pslide        , step        , p        , slop        )                     {
  const z = new Map(slide.elements.map((e) => [e.id, e.z ?? 0]));
  let best                                       ;
  for (const pe of pslide.elements) {
    if (!(pe.appearAt <= step && step < pe.disappearAt)) continue;
    const r = frameRect(pe, step);
    if (p[0] < r.x - slop || p[0] > r.x + r.w + slop || p[1] < r.y - slop || p[1] > r.y + r.h + slop) continue;
    const ez = z.get(pe.id) ?? 0;
    if (best === undefined || ez >= best.z) best = { id: pe.id, z: ez };
  }
  return best?.id;
}

// ---- 履歴（Undo / Redo） ----

                                                                                  

export function startHistory   (present   )             {
  return { past: [], present, future: [] };
}

/** 新しい状態を 1 件積む。未来（やり直し）は消える。present と同じなら何もしない。 */
export function record   (h            , next   )             {
  return next === h.present ? h : { past: [...h.past, h.present], present: next, future: [] };
}

export function undo   (h            )             {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future] };
}

export function redo   (h            )             {
  if (h.future.length === 0) return h;
  return { past: [...h.past, h.present], present: h.future[0], future: h.future.slice(1) };
}

// ---- 保存の可否 ----

/** Web 版で、外の版との合流に未解決のコンフリクトがある間の保存の断り。 */
export const UNRESOLVED_REFUSAL = "外の変更とのコンフリクトがある。どちらの版を採るか選ぶまで保存できない";

/**
 * 画面の保存に関わる状態。
 *   validating: 検証（POST /api/render）の応答を待っている。violations: 最新の検証の違反の件数。
 *   saving: 保存の要求が進行中。conflict: 409（deck.json が外で書き換わった）を受けた（ページを読み込み直すまで続く）。
 *   unresolved: Web 版で、外の版との合流に未解決のコンフリクトがある（どちらの版を採るか選ぶまで続く）。
 */
                                                                                                                              

/**
 * 保存の入口（ボタンと Ctrl+S）での判定。
 *   save: すぐ保存する。wait: 検証の応答を待ち、届いたらもう一度この判定にかける（保存待ち）。refuse: 断る。
 * 保存待ちの決着も同じ関数で決める: 検証の合格 → save、違反 → refuse（保存待ちを取り消す）、まだ検証待ち → wait。
 */
                                                                                                          

/** 409 の後 → 断る、保存中 → 断る、検証待ち → 待つ、違反あり → 断る、それ以外 → 保存（無変更でも保存）。 */
export function saveGate(s           )           {
  const refuse = (reason        )           => ({ do: "refuse", reason });
  if (s.conflict) return refuse("deck.json がエディタの外で書き換わった。読み込み直すまで保存できない");
  if (s.unresolved === true) return refuse(UNRESOLVED_REFUSAL);
  if (s.saving) return refuse("保存中");
  if (s.validating) return { do: "wait", reason: "検証の結果を待っている（済んだら保存する）" };
  if (s.violations > 0) return refuse(`違反が ${s.violations} 件ある`);
  return { do: "save" };
}

// ---- 発表と出力の可否 ----

/** 発表（present）と、発表用 HTML の出力（export）と、PDF の出力（pdf。ブラウザの印刷）。 */
                                                      

/**
 * 発表と出力に関わる画面の状態。
 *   validating: 検証の応答を待っている。stale: 舞台が今の deck と合わない理由（合っていれば undefined）。
 *   violations: 最新の検証の違反の件数。figures: 今の deck が置いている図のうち、実物で描けなかったもの。
 */
                                                                                                                                  

/** run: すぐ実行する。wait: 検証の応答を待ち、届いたらもう一度この判定にかける。refuse: 断る。 */
                                                                                                           

const OUTPUT_VERB                                       = { present: "発表する", export: "出力する", pdf: "PDF を出力する" };

/**
 * 図の状態による断りの文言。断らなければ undefined。
 *   pending の図があれば、発表も出力も断る（待たない。図を名指しする）。
 *   failed と untypeset の図は、出力（発表用 HTML と PDF）だけを断る（図ごとに理由を付けて名指しする）。発表は今の絵のまま許す。
 * 画面の判定（outputGate）と、Web 版の出力の二段目の確かめ（src/web/export.ts）が同じ文言を使う。
 */
export function figureRefusal(kind            , figures                        )                     {
  const pending = figures.filter((f) => f.kind === "pending");
  if (pending.length > 0) return `ipeのビルド中: ${pending.map((f) => f.path).join("、")}`;
  if (kind === "present") return undefined;
  const broken = figures.filter((f) => f.kind !== "pending");
  if (broken.length === 0) return undefined;
  const label = (f             ) => `図 ${f.path}（${f.kind === "failed" ? "表示できない" : "文字を組めていない"}${f.reason === undefined ? "" : `: ${f.reason}`}）`;
  return `出力できない: ${broken.map(label).join("、")}`;
}

/**
 * 発表と出力の入口での判定（上から順に見る）。
 *   検証待ち → 待つ（保存の門と同じ。応答が届いたら 1 回だけ判定し直す）
 *   舞台が今の deck と合わない（L1 の違反、描画の例外）→ 断る。違反が 1 件以上 → 断る
 *   図の状態 → figureRefusal のとおり。それ以外 → 実行
 * 409 の競合中と保存中は止めない（どちらも画面の deck を使い、GitHub に触れない）。
 */
export function outputGate(kind            , s             )             {
  const refuse = (reason        )             => ({ do: "refuse", reason });
  if (s.validating) return { do: "wait", reason: `検証の結果を待っている（済んだら${OUTPUT_VERB[kind]}）` };
  if (s.stale !== undefined) return refuse(`舞台を描けない: ${s.stale}`);
  if (s.violations > 0) return refuse(`違反が ${s.violations} 件ある`);
  const figures = figureRefusal(kind, s.figures);
  return figures === undefined ? { do: "run" } : refuse(figures);
}

// ---- 自動保存 ----

/** 自動保存の 1 回の判定。skip の result は画面の目印（data-autosave-result）にそのまま出す。 */
                                                                                                         

/**
 * 自動保存の判定。changed は今の deck が最後に読んだ・保存した deck と違うか、pending は手動の保存待ち中か。
 *   変更なし → unchanged。409 の後 → conflict。saveGate が保存でない（保存中・検証待ち・違反）か、保存待ち中 → blocked。
 *   それ以外 → 保存。どの skip も、文言・断った回数・保存待ちを変えない（呼ぶ側は何もしない）。
 */
export function autosaveGate(s                                                    )               {
  if (!s.changed) return { do: "skip", result: "unchanged" };
  if (s.conflict || s.unresolved === true) return { do: "skip", result: "conflict" };
  if (s.pending || saveGate(s).do !== "save") return { do: "skip", result: "blocked" };
  return { do: "save" };
}

/** プリセットの参照を、選択肢の値（名前）にする。{ preset, durationMs } の形はその preset 名。 */
export function presetName(ref                           )                     {
  return ref === undefined ? undefined : typeof ref === "string" ? ref : ref.preset;
}

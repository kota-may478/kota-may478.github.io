// デッキのエディタの中核（純関数）。ブラウザ（client.ts）と Node（テスト）の両方で動く。
// そのため、値として import するのは src/player/interp.ts と、DOM に触れない純関数（./text-runs.ts など）だけにする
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
//   項目の設定 setElementField / setSlideField、移動 moveElement、リサイズ resizeElement / resizeRect
//   スナップ snapPoint / snapTargets（許容差とグリッド間隔はテーマから取る）、要素追加 addElement、当たり判定 hitTest
//   履歴（Undo / Redo）と、保存の入口の判定 saveGate（保存待ちの決着を含む）
//   発表と出力の入口の判定 outputGate と、その断りの文言 figureRefusal、自動保存の判定 autosaveGate
import { anchorPoint } from "../player/interp.js";
                                                                           
                                                                                                                           
import { BLANK_LAYOUT } from "../render/pageNumber.js";
import { followText } from "./text-runs.js";
import { INSTANT_KINDS } from "../model/instant-kinds.js";
                                                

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
 *   anchor が baseline-start / ipe-origin の要素は、ハンドルのリサイズが不可。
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
    if (action === "resize" && (el.anchor === "baseline-start" || el.anchor === "ipe-origin")) {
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
 * appear / disappear / morph が { preset, durationMs } の形なら変えない。ほかの項目と states / keyframes / motion は変えない。
 */
export function setElementField(deck         , slideIndex        , id        , field              , value       )          {
  return updateElement(deck, slideIndex, id, (el) => {
    if ((field === "appear" || field === "disappear" || field === "morph") && typeof el[field] === "object") return el;
    const drop = value === undefined || value === "" || (Object.hasOwn(DROPPED, field) && DROPPED[field] === value);
    const next = withKey(el, field, drop ? undefined : value);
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

export const round2 = (v        )         => {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? 0 : r;
};

function onGrid(v        , pitch        )         {
  const r = Math.round(v / pitch) * pitch;
  return r === 0 ? 0 : round2(r);
}

/** 表示中のステップの矩形（プレイヤー用データの静的な状態）。 */
export function frameRect(pel          , step        )        {
  return pel.frames[Math.max(0, Math.min(step, pel.frames.length - 1))].rect;
}

/**
 * 要素を delta だけ動かす。基本の層だけを書く。
 *   位置を持つ種類: 基本の anchor の点（x, y。無ければ表示中の矩形の anchor の点）に delta を足して x, y に書く。
 *   path（点列）と region: 全点の平行移動。系列に結びついた path: series.frame の x, y を動かす。
 */
export function moveElement(deck         , slideIndex        , id        , pel          , step        , delta        )          {
  const [dx, dy] = delta;
  const shift = (points         )          => points.map(([x, y]) => [round2(x + dx), round2(y + dy)]);
  return updateElement(deck, slideIndex, id, (el) => {
    if (el.kind === "path" && el.series !== undefined) {
      const f = el.series.frame;
      return { ...el, series: { ...el.series, frame: { ...f, x: round2(f.x + dx), y: round2(f.y + dy) } } };
    }
    if (el.kind === "path" || el.kind === "region") return { ...el, points: shift(el.points ?? []) };
    const [bx, by] = el.x !== undefined && el.y !== undefined ? [el.x, el.y] : anchorPoint(pel.anchor, frameRect(pel, step));
    return { ...el, x: round2(bx + dx), y: round2(by + dy) };
  });
}

/** リサイズのハンドル（方角）。 */
                                                                       
export const HANDLES                    = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

/** ハンドルの、矩形の中での相対位置（0 = 左・上、1 = 右・下）。 */
export function handlePoint(r       , h        )         {
  const fx = h.includes("w") ? 0 : h.includes("e") ? 1 : 0.5;
  const fy = h.includes("n") ? 0 : h.includes("s") ? 1 : 0.5;
  return [r.x + fx * r.w, r.y + fy * r.h];
}

/** ハンドル h を点 p へ動かしたときの矩形。反対側の辺を固定し、幅と高さは min 以上にする。 */
export function resizeRect(r       , h        , p        , min        )        {
  let [x1, y1, x2, y2] = [r.x, r.y, r.x + r.w, r.y + r.h];
  if (h.includes("w")) x1 = Math.min(p[0], x2 - min);
  if (h.includes("e")) x2 = Math.max(p[0], x1 + min);
  if (h.includes("n")) y1 = Math.min(p[1], y2 - min);
  if (h.includes("s")) y2 = Math.max(p[1], y1 + min);
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/**
 * 要素の矩形を rect にする。基本の層だけを書く。
 *   位置を持つ種類: rect の anchor の点を x, y に、大きさを w, h に書く。
 *   path と region: 表示中の外接矩形から rect への写像で点列を拡大縮小し、値をグリッド間隔（theme.grid.pitch）に丸める。
 *   系列に結びついた path: 同じ写像を series.frame にかける。
 * 外接矩形の幅や高さが 0 の軸は、拡大縮小せずに平行移動だけする。
 */
export function resizeElement(deck         , slideIndex        , id        , pel          , step        , rect       , theme       )          {
  const pitch = theme.grid.pitch;
  const old = frameRect(pel, step);
  const sx = old.w > 0 ? rect.w / old.w : 1;
  const sy = old.h > 0 ? rect.h / old.h : 1;
  const mapX = (x        ) => rect.x + (x - old.x) * sx;
  const mapY = (y        ) => rect.y + (y - old.y) * sy;
  return updateElement(deck, slideIndex, id, (el) => {
    if (el.kind === "path" && el.series !== undefined) {
      const f = el.series.frame;
      const frame = {
        x: onGrid(mapX(f.x), pitch), y: onGrid(mapY(f.y), pitch),
        w: Math.max(pitch, onGrid(f.w * sx, pitch)), h: Math.max(pitch, onGrid(f.h * sy, pitch)),
      };
      return { ...el, series: { ...el.series, frame } };
    }
    if (el.kind === "path" || el.kind === "region") {
      return { ...el, points: (el.points ?? []).map(([x, y])        => [onGrid(mapX(x), pitch), onGrid(mapY(y), pitch)]) };
    }
    const [x, y] = anchorPoint(pel.anchor, rect);
    return { ...el, x: round2(x), y: round2(y), w: round2(rect.w), h: round2(rect.h) };
  });
}

// ---- スナップ ----

/** スナップの対象（軸ごとの値と、ガイドに出す説明）。 */
                                                       
                                                               
/** ガイドの線。axis が x なら縦線（x = at）、y なら横線（y = at）。 */
                                                                   
                                                         

/**
 * スライドのステップ step のスナップの対象。theme.snap.targets のうち grid 以外を集める:
 *   element-anchors: 自分（selfId。複数選択では id の配列）以外の、見えている要素の anchor の点
 *   slot-bounds: レイアウトのスロットの境界、slide-edges: 舞台の端、center-lines: 舞台の中心線
 */
export function snapTargets(theme       , slide          , pslide        , step        , selfId                                        )              {
  const out              = { x: [], y: [] };
  const self = new Set(selfId === undefined ? [] : typeof selfId === "string" ? [selfId] : selfId);
  const want = new Set(theme.snap.targets);
  const add = (x                    , y                    , label        ) => {
    if (x !== undefined) out.x.push({ at: x, label });
    if (y !== undefined) out.y.push({ at: y, label });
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

/**
 * 点 p をスナップする（軸ごと）。theme.snap.enabled が false なら整数に丸めるだけ。
 * 許容差（theme.snap.tolerance）以内に grid 以外の対象があれば、いちばん近いものに合わせてガイドを返す。
 * 無ければ、targets に grid があればグリッド間隔（theme.grid.pitch）の倍数へ、無ければ整数に丸める。
 */
export function snapPoint(p        , targets             , theme       )          {
  if (!theme.snap.enabled) return { point: [Math.round(p[0]), Math.round(p[1])], guides: [] };
  const grid = theme.snap.targets.includes("grid");
  const guides          = [];
  const axis = (v        , name           )         => {
    let best                        ;
    for (const t of targets[name]) {
      const d = Math.abs(t.at - v);
      if (d <= theme.snap.tolerance && (best === undefined || d < Math.abs(best.at - v))) best = t;
    }
    if (best !== undefined) {
      guides.push({ axis: name, at: best.at, label: best.label });
      return best.at;
    }
    return grid ? onGrid(v, theme.grid.pitch) : Math.round(v);
  };
  return { point: [axis(p[0], "x"), axis(p[1], "y")], guides };
}

/** 移動の量 delta を、表示中の anchor の点がスナップする量に直す。 */
export function snapMove(pel          , step        , delta        , targets             , theme       )                                     {
  const [x0, y0] = anchorPoint(pel.anchor, frameRect(pel, step));
  const { point, guides } = snapPoint([x0 + delta[0], y0 + delta[1]], targets, theme);
  return { delta: [round2(point[0] - x0), round2(point[1] - y0)], guides };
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

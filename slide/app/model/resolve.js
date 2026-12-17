// 継承の解決（theme → スロット → 要素）と、ステップごとの静的な状態（frames）の解決。
// 入力は L1 を通った RawDeck なので、スロットの実在や x, y, w, h の有無はここでは見ない。
// 壊れた参照や範囲外の値（L2 の規則が報告するもの）でも例外を投げず、決まった既定値に落とす:
//   無いプリセット名は defaults のプリセット、無い status は色の既定値、
//   motion の path が無い・path でないときはその層の位置を変えない、from / to は 0..1 に切り詰める、
//   点が 0 個か 1 個の点列は外接矩形を 0 の大きさにする。
// 系列に結びついた path（series）は、src/player/series.ts の expandSeries で展開した全点を点列にする。
// 系列が引けない・展開に問題があるときは点列を空、データ由来の status を無しに落とす（L2 の data-* の規則が報告する）。
// 表（table）の列の比と揃えは、書かれた長さが列数と合わなければ等分・左揃えに落とす（L2 の table-shape が報告する）。
import { resolve as resolvePath } from "../web/shim/path.js";
import { pointAtFraction, polylineLength } from "../player/interp.js";
import { expandSeries, shownCount } from "../player/series.js";
import { effectiveStepCount } from "./steps.js";
import { INSTANT_KINDS } from "./instant-kinds.js";
             
                                                                                                                                
                                                                                                                    
                                                                                                                                  
                    
import { hasPageNumber } from "../render/pageNumber.js";

/** 標準の 9 点の、矩形の中での相対位置（0 = 左・上、1 = 右・下）。 */
const STANDARD_FACTORS                                = {
  "top-left": [0, 0], "top": [0.5, 0], "top-right": [1, 0],
  "left": [0, 0.5], "center": [0.5, 0.5], "right": [1, 0.5],
  "bottom-left": [0, 1], "bottom": [0.5, 1], "bottom-right": [1, 1],
};

/** status が色を決める欄。種類ごとに 1 つ。 */
export const STATUS_FIELD                                                         = {
  text: "color", shape: "fill", path: "stroke", region: "color",
};

const COLOR_FIELDS = ["color", "fill", "stroke"]         ;

/** テーマの最上位の table を省いたときの表の見た目（units）。 */
export const TABLE_DEFAULTS            = { headerWeight: 500, cellPadding: { x: 14, y: 8 }, ruleWidth: 2 };
/** 表の見出しの地（fill）と罫線（stroke）の既定のトークン。どちらも無彩色。文字（color）の既定は textStyles.table.color。 */
export const TABLE_COLORS = { fill: "my_gl", stroke: "my_gd" }         ;

/** 表の列数（最も長い行の列数。行の列数がそろわないのは L2 の table-shape）。 */
export function tableColumns(rows                                )         {
  return rows.reduce((m, r) => Math.max(m, r.length), 0);
}

/** ステップの変化で即座に切り替わる種類（instant-kinds.ts）。appear / disappear / morph のプリセットは解決したうえで durationMs を 0 にする（deck の指定より優先）。 */
export { INSTANT_KINDS };

/** 点列で形が決まり、位置・大きさを持たない種類。 */
export function isPointKind(kind                    )                            {
  return kind === "path" || kind === "region";
}

/** プロトタイプの名前（toString など）に引っかからない、自前のキーだけの参照。 */
function own   (table                   , key                    )                {
  return key !== undefined && Object.hasOwn(table, key) ? table[key] : undefined;
}

export function isStandardAnchor(a        )                      {
  return Object.hasOwn(STANDARD_FACTORS, a);
}

/** アンカーで表した位置を、左上を原点とする矩形にする。 */
export function anchoredRect(anchor                , x        , y        , w        , h        )       {
  const [fx, fy] = STANDARD_FACTORS[anchor];
  return { x: x - fx * w, y: y - fy * h, w, h };
}

/** 点列の外接矩形。点が 2 つ未満なら大きさ 0（点が無ければ原点）。 */
export function boundingRect(points                  )       {
  if (points.length < 2) return { x: points[0]?.[0] ?? 0, y: points[0]?.[1] ?? 0, w: 0, h: 0 };
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** TransitionRef をテーマのプリセットに解決する。無い名前は defaults のプリセットに落とす。 */
export function resolvePreset(theme       , kind            , ref                           )                 {
  const { presets, defaults } = theme.animation;
  const table                                 = presets[kind];
  const name = ref === undefined ? defaults[kind] : typeof ref === "string" ? ref : ref.preset;
  const preset = own(table, name) ?? table[defaults[kind]];
  return { ...preset, durationMs: typeof ref === "object" ? ref.durationMs : preset.durationMs };
}

/** ステップ s の実効 durationMs: steps の at == s、スライドの durationMs、テーマの stepDurationMs の順。 */
export function stepDuration(slide          , theme       , step        )         {
  return slide.steps?.filter((s) => s.at === step).at(-1)?.durationMs ?? slide.durationMs ?? theme.animation.stepDurationMs;
}

function textRole(raw            , slot                  )           {
  if (raw.kind === "text") return raw.role ?? slot?.role ?? "body";
  if (raw.kind === "math") return raw.role ?? "body";
  return "figure";
}

/** anchor の点の、矩形の左上からの位置の表し方。 */
function anchorOffset(raw            )               {
  const anchor = raw.anchor ?? "top-left";
  if (isStandardAnchor(anchor)) {
    const [fx, fy] = STANDARD_FACTORS[anchor];
    return { fx, fy, cx: 0, cy: 0 };
  }
  // ipe-origin: 既定は左下 [0, h]。
  if (raw.kind === "ipe" && raw.originOffset) return { fx: 0, fy: 0, cx: raw.originOffset[0], cy: raw.originOffset[1] };
  return { fx: 0, fy: 1, cx: 0, cy: 0 };
}

/** 重ねている途中の状態。位置は anchor の点（ax, ay）で持つ。xMax は重ねた表示上限の最大値。motion は位置が motion で決まっている軸。 */
            
                                               
                    
                  
                           
                                                                 
                              
                                                                                     
                           
  

/** 系列の引き当てと展開（ステップに依らない部分）。 */
                                                             

/** deck の data の宣言と読み込んだデータから、結びつけの系列を引き当てて展開する。 */
function lookupSeries(binding               , declared                 , loaded            )               {
  const name = binding.name ?? binding.source;
  const missing = { binding, name, rows: undefined, expansion: { points: [], xs: [], problems: [] } };
  if (declared === undefined || !Object.hasOwn(declared, binding.source)) return { ...missing, found: "no-source" };
  if (!Object.hasOwn(loaded.data, binding.source)) return { ...missing, found: "bad-file" };
  const file = loaded.data[binding.source];
  if (!Object.hasOwn(file, name)) return { ...missing, found: "no-series" };
  return { binding, name, found: "ok", rows: file[name], expansion: expandSeries(file[name], binding) };
}

/** status 列の値。全行が同じ文字列ならその値、そうでなければ（行が無い、欠けがある、違う値がある）undefined。 */
export function seriesStatus(rows                    , column        )                     {
  const first = rows[0]?.[column];
  return typeof first === "string" && rows.every((r) => Object.hasOwn(r, column) && r[column] === first) ? first : undefined;
}

/** 先頭の shown 点の折れ線の長さ ÷ 全長。全点、または全長 0 なら 1。 */
function drawFraction(points                  , shown        )         {
  const total = polylineLength(points);
  return shown >= points.length || total === 0 ? 1 : polylineLength(points.slice(0, shown)) / total;
}

/** 1 つの層（基本、または 1 つの state）。 */
                                  

                     
                  
                                             
                                                        
                                                  
  

/**
 * キーフレームから項目ごとの軌道を作る。開始値（t = 0）は、その層を重ねた直後の値。
 * ただし項目の最初のキーが t = 0 なら、そのキーの値を開始値にする（同じ時刻のキーを重ねない）。
 */
function buildTracks(keyframes                     , acc     , placed         )          {
  const start                             = { x: acc.ax, y: acc.ay, w: acc.w, h: acc.h, opacity: acc.opacity };
  const fields               = placed ? ["x", "y", "w", "h", "opacity"] : ["opacity"];
  return fields.flatMap((field) => {
    const keys = keyframes.filter((k) => k[field] !== undefined).map((k) => ({ t: k.t, v: k[field] , easing: k.easing }));
    if (keys.length === 0) return [];
    return [{ field, keys: keys[0].t === 0 ? keys : [{ t: 0, v: start[field] }, ...keys] }];
  });
}

/** 層を重ねる。書かれた項目だけを上書きし、その層のステップ内再生を返す。 */
function overlay(acc     , layer       , ctx              )                   {
  let motionPlay                  ;
  if (ctx.placed) {
    if (layer.w !== undefined) acc.w = layer.w;
    if (layer.h !== undefined) acc.h = layer.h;
    if (layer.x !== undefined) {
      acc.ax = layer.x;
      acc.motion.delete("x");
    }
    if (layer.y !== undefined) {
      acc.ay = layer.y;
      acc.motion.delete("y");
    }
    const points = layer.motion && ctx.pathPoints(layer.motion.path);
    if (layer.motion && points !== undefined && points.length > 0) {
      const clamp = (v        ) => Math.min(1, Math.max(0, v));
      const [from, to] = [clamp(layer.motion.from), clamp(layer.motion.to)];
      [acc.ax, acc.ay] = pointAtFraction(points, to);
      acc.motion.add("x").add("y");
      motionPlay = { type: "motion", path: layer.motion.path, from, to };
    }
  }
  if (layer.opacity !== undefined) acc.opacity = layer.opacity;
  if (layer.text !== undefined) {
    acc.text = layer.text;
    acc.runs = layer.runs;
  }
  if (layer.xMax !== undefined) acc.xMax = Math.max(acc.xMax ?? layer.xMax, layer.xMax);
  // status の優先順位 (a): status を持つ層は、それまでの「status が決める欄」の直接の色を消す。
  // 直接の色を持つ層は、それまでの status を消す。同じ層に両方あるのは L2 の status-conflict（ここでは直接の色が残る）。
  if (ctx.statusField !== undefined && layer.status !== undefined) {
    acc.paint.status = layer.status;
    delete acc.paint[ctx.statusField];
  }
  for (const f of COLOR_FIELDS) {
    const token = layer[f];
    if (token === undefined) continue;
    acc.paint[f] = token;
    if (f === ctx.statusField) delete acc.paint.status;
  }
  if (layer.keyframes !== undefined && layer.keyframes.length > 0) {
    const tracks = buildTracks(layer.keyframes, acc, ctx.placed);
    // 静的な状態は各項目の最後のキーフレームの値。
    for (const track of tracks) {
      const v = track.keys[track.keys.length - 1].v;
      if (track.field === "x") acc.ax = v;
      else if (track.field === "y") acc.ay = v;
      else acc[track.field] = v;
      if (track.field === "x" || track.field === "y") acc.motion.delete(track.field);
    }
    if (tracks.length > 0) return { type: "keyframes", tracks };
  }
  return motionPlay;
}

function frameColors(raw            , acc     , theme       , defaultColor       )              {
  const status = own(theme.statusColors, acc.paint.status);
  const { color, fill, stroke } = acc.paint;
  const out              = {};
  switch (raw.kind) {
    case "text":
      out.color = color ?? status ?? defaultColor;
      break;
    case "math":
      out.color = color ?? defaultColor;
      break;
    case "shape":
      if (fill ?? status) out.fill = fill ?? status;
      if (stroke) out.stroke = stroke;
      break;
    case "path":
      out.stroke = stroke ?? status ?? defaultColor;
      break;
    case "region":
      out.color = color ?? status ?? defaultColor;
      break;
    case "table":
      out.color = color ?? theme.textStyles.table.color;
      out.fill = fill ?? TABLE_COLORS.fill;
      out.stroke = stroke ?? TABLE_COLORS.stroke;
      break;
  }
  return out;
}

function resolveElement(
  raw            , slide          , stepCount        , theme       , dir        ,
  seriesOf                                          ,
)                  {
  const slot = raw.slot === undefined ? undefined : theme.layouts[slide.layout]?.slots[raw.slot];
  const role = textRole(raw, slot);
  const style = theme.textStyles[role];
  const placed = !isPointKind(raw.kind);

  // 基本の層の幾何。x, y を省くと、要素のアンカーの点をスロットの同じアンカーの点にそろえる
  // （固有の点のアンカーでは、要素の左上をスロットの左上にそろえる）。w, h を省くとスロットの大きさを継承する。
  const base       = slot ?? { x: 0, y: 0, w: 0, h: 0 };
  const w = raw.w ?? base.w;
  const h = raw.h ?? base.h;
  const anchor = anchorOffset(raw);
  const anchorName = raw.anchor ?? "top-left";
  const [fx, fy] = isStandardAnchor(anchorName) ? STANDARD_FACTORS[anchorName] : [0, 0];
  const left = base.x + fx * (base.w - w);
  const top = base.y + fy * (base.h - h);
  const acc      = {
    ax: raw.x ?? left + anchor.fx * w + anchor.cx,
    ay: raw.y ?? top + anchor.fy * h + anchor.cy,
    w, h,
    motion: new Set(),
    opacity: 1,
    text: raw.kind === "text" ? raw.text : undefined,
    runs: undefined,
    paint: {},
    xMax: undefined,
  };

  const byId = new Map(slide.elements.map((e) => [e.id, e]));
  const ctx               = {
    placed,
    statusField: STATUS_FIELD[raw.kind],
    pathPoints: (id) => {
      const target = byId.get(id);
      return target?.kind === "path" ? (seriesOf(id)?.expansion.points ?? target.points) : undefined;
    },
  };
  const series = seriesOf(raw.id);
  const points = raw.kind === "path" || raw.kind === "region" ? (series?.expansion.points ?? raw.points ?? []) : [];
  const pointRect = isPointKind(raw.kind) ? boundingRect(points) : undefined;
  const defaultColor = raw.kind === "text" || raw.kind === "math" ? style.color : theme.textStyles.figure.color;
  const rectOf = ()       => pointRect ?? { x: acc.ax - (anchor.fx * acc.w + anchor.cx), y: acc.ay - (anchor.fy * acc.h + anchor.cy), w: acc.w, h: acc.h };

  const appearAt = raw.appearAt ?? 0;
  // 系列の status 列の値は、基本の層に status を書いたのと同じに重ねる（基本に書いた status があればそちらが勝つ）。
  const column = raw.kind === "path" ? raw.series?.status : undefined;
  const dataStatus = column !== undefined && series?.rows !== undefined ? seriesStatus(series.rows, column) : undefined;
  const baseLayer        = raw.kind === "path" && dataStatus !== undefined ? { ...raw, status: raw.status ?? dataStatus } : raw;
  let basePlay = overlay(acc, baseLayer, ctx);
  if (raw.kind === "path" && raw.drawOn) basePlay = { type: "drawOn" };
  // state は at の昇順に重ねる（同じ at は書いた順）。
  const states = [...(raw.states ?? [])].sort((a, b) => a.at - b.at);
  const frames          = [];
  const limits                         = [];
  const shown           = [];
  let next = 0;
  for (let s = 0; s < stepCount; s++) {
    let play = s === appearAt ? basePlay : undefined;
    for (; next < states.length && states[next].at <= s; next++) {
      const { at, ...layer } = states[next];
      const p = overlay(acc, layer, ctx);
      if (at === s && p !== undefined) play = p;
    }
    const frame        = { rect: rectOf(), opacity: acc.opacity, colors: frameColors(raw, acc, theme, defaultColor) };
    if (acc.text !== undefined) frame.text = acc.text;
    if (acc.runs !== undefined && acc.runs.length > 0) frame.runs = acc.runs;
    if (play !== undefined) frame.play = play;
    if (acc.motion.size > 0) frame.motionAxes = (["x", "y"]         ).filter((a) => acc.motion.has(a));
    if (raw.kind === "path") {
      const n = series === undefined ? points.length : shownCount(series.expansion.xs, acc.xMax);
      frame.draw = drawFraction(points, n);
      limits.push(acc.xMax);
      shown.push(n);
    }
    frames.push(frame);
  }

  // 即時の種類は、プリセットの effect と easing を残し、長さだけ 0 にする（プレイヤーは長さ 0 を即座に最終状態にする）。
  const elementPreset = (kind                                  )                 => {
    const preset = resolvePreset(theme, kind, raw[kind]);
    return INSTANT_KINDS.has(raw.kind) ? { ...preset, durationMs: 0 } : preset;
  };
  const common = {
    id: raw.id,
    objectTag: raw.objectTag,
    slot: raw.slot,
    z: raw.z ?? 0,
    appearAt,
    disappearAt: raw.disappearAt ?? stepCount,
    anchor,
    appear: elementPreset("appear"),
    disappear: elementPreset("disappear"),
    morph: elementPreset("morph"),
    frames,
  };
  switch (raw.kind) {
    case "text":
      return { ...common, ...placement(slot, raw.valign), kind: "text", role, sizePt: raw.size ?? style.sizePt, align: raw.align ?? style.align, lineHeight: style.lineHeight, weight: style.weight };
    case "math":
      return { ...common, ...placement(slot, raw.valign), kind: "math", tex: raw.tex, display: raw.display ?? false, role, sizePt: raw.size ?? style.sizePt };
    case "ipe":
    case "image":
      return { ...common, kind: raw.kind, src: raw.src, srcPath: resolvePath(dir, raw.src) };
    case "video":
      return { ...common, kind: "video", src: raw.src, srcPath: resolvePath(dir, raw.src), loop: raw.loop ?? false, muted: raw.muted ?? false };
    case "table": {
      const columns = tableColumns(raw.rows);
      const ts = theme.textStyles.table;
      const colWidths = raw.colWidths?.length === columns ? raw.colWidths : Array.from({ length: columns }, () => 1);
      const align               = raw.align?.length === columns ? raw.align : Array.from({ length: columns }, () => "left"         );
      return {
        ...common, kind: "table", rows: raw.rows, header: raw.header ?? false, columns, colWidths, align,
        sizePt: ts.sizePt, lineHeight: ts.lineHeight, weight: ts.weight, look: theme.table ?? TABLE_DEFAULTS,
      };
    }
    case "shape":
      return { ...common, kind: "shape", shape: raw.shape, strokeWidth: raw.strokeWidth ?? 2 };
    case "path":
      return {
        ...common, kind: "path", points, strokeWidth: raw.strokeWidth ?? 2, drawOn: raw.drawOn ?? false,
        ...(series === undefined ? {} : { series: { ...series, limits, shown } }),
      };
    case "region":
      return { ...common, kind: "region", points, fillOpacity: raw.fillOpacity ?? 0.15, strokeWidth: raw.strokeWidth ?? 2 };
  }
}

/** 内側余白 0・上寄せ（スロットを持たない文字と、項目の無いスロット）。 */
const NO_INSET            = { x: 0, y: 0 };

/**
 * 文字の置き方。スロットを持つ文字はスロットの値（無い項目は既定）、持たない文字は内側余白 0・上寄せ。
 * 上下寄せは、要素の valign（明示したとき）→ スロットの textValign → top の順に決める。
 */
function placement(slot                  , valign             )                                                   {
  return { textInset: slot?.textInset ?? NO_INSET, textValign: valign ?? slot?.textValign ?? "top" };
}

function resolveSlide(raw          , theme       , dir        , declared                 , loaded            )                {
  const stepCount = effectiveStepCount(raw.stepCount, raw.elements);
  const lookups = new Map                      ();
  for (const e of raw.elements) if (e.kind === "path" && e.series !== undefined) lookups.set(e.id, lookupSeries(e.series, declared, loaded));
  return {
    id: raw.id,
    layout: raw.layout,
    appendix: raw.section === "appendix",
    pageNumber: hasPageNumber(raw, theme),
    stepCount,
    transition: resolvePreset(theme, "slide", raw.transition),
    stepDurations: Array.from({ length: stepCount }, (_, s) => stepDuration(raw, theme, s)),
    elements: raw.elements.map((e) => resolveElement(e, raw, stepCount, theme, dir, (id) => lookups.get(id))),
  };
}

/** data は loadDeckData（src/model/data.ts）が読んだ計算データ。 */
export function resolveDeck(raw         , theme       , dir        , data            )               {
  return { title: raw.title, lang: raw.lang ?? "ja", dir, theme, data, slides: raw.slides.map((s) => resolveSlide(s, theme, dir, raw.data, data)) };
}

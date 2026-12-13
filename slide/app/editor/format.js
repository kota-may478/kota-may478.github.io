// deck.json の整形（書き戻しの形）。整形の規則はこのファイルの 1 か所だけに置く。
//   UTF-8、LF、インデントは空白 2 個、末尾に改行 1 個。非 ASCII はエスケープしない。文字列と数値は JSON.stringify の表記。
//   キーは元の順を保存せず、下の表（SHAPES）の順に並べ直す。表に無いキーは落とさず、表のキーの後ろに元の順で置く。
//   展開する（1 項目 1 行にする）のは、deck、data、slides、各 slide、elements の 5 つの階層だけ。
//   それより内側（要素、steps、data の各項目、スライドの transition）は 1 行に書く:
//   オブジェクトは { "k": v, "k2": v2 }、配列は [a, b]、空は {} と []。
// 値が undefined のキーは JSON.stringify と同じく書かない。
// この形にすると、git diff が要素単位（1 要素 1 行）で読める。

/** 値の並べ方。keys はキーの順、fields はキーごとの内側の並べ方、items は配列の項目の、values は任意のキーの値の並べ方。 */
              
                           
                                           
                
                 
                               
                   
  

export const DECK_KEYS = ["$schema", "title", "lang", "theme", "data", "slides"]         ;
export const SLIDE_KEYS = ["id", "layout", "section", "pageNumber", "stepCount", "transition", "durationMs", "steps", "elements"]         ;
export const ELEMENT_KEYS = [
  "id", "objectTag", "kind", "shape", "src", "loop", "muted", "tex", "display", "text", "runs", "rows", "header", "colWidths", "points", "series", "slot", "anchor",
  "x", "y", "w", "h", "originOffset", "role", "size", "align", "valign", "color", "fill", "stroke", "strokeWidth", "fillOpacity",
  "status", "opacity", "z", "drawOn", "xMax", "appearAt", "disappearAt", "appear", "disappear", "morph", "motion",
  "keyframes", "states",
]         ;
export const STATE_KEYS = ["at", ...ELEMENT_KEYS]         ;
export const KEYFRAME_KEYS = ["t", "x", "y", "w", "h", "opacity", "easing"]         ;
/** 以下はスキーマの properties の順。 */
export const SERIES_KEYS = ["source", "name", "x", "y", "status", "frame", "domain"]         ;
export const FRAME_KEYS = ["x", "y", "w", "h"]         ;
export const DOMAIN_KEYS = ["x", "y"]         ;
export const MOTION_KEYS = ["path", "from", "to"]         ;
export const TRANSITION_KEYS = ["preset", "durationMs"]         ;
export const STEP_KEYS = ["at", "durationMs"]         ;
export const DATA_ITEM_KEYS = ["src"]         ;
export const RUN_KEYS = ["start", "end", "bold", "italic", "color"]         ;

const TRANSITION        = { keys: TRANSITION_KEYS };
const MOTION        = { keys: MOTION_KEYS };
const KEYFRAMES        = { items: { keys: KEYFRAME_KEYS } };
const RUNS        = { items: { keys: RUN_KEYS } };
const SERIES        = { keys: SERIES_KEYS, fields: { frame: { keys: FRAME_KEYS }, domain: { keys: DOMAIN_KEYS } } };
const STATE        = { keys: STATE_KEYS, fields: { runs: RUNS, motion: MOTION, keyframes: KEYFRAMES } };
const ELEMENT        = {
  keys: ELEMENT_KEYS,
  fields: {
    runs: RUNS, series: SERIES, motion: MOTION, keyframes: KEYFRAMES, states: { items: STATE },
    appear: TRANSITION, disappear: TRANSITION, morph: TRANSITION,
  },
};
const SLIDE        = {
  keys: SLIDE_KEYS,
  expand: true,
  fields: { transition: TRANSITION, steps: { items: { keys: STEP_KEYS } }, elements: { items: ELEMENT, expand: true } },
};
const DECK        = {
  keys: DECK_KEYS,
  expand: true,
  fields: { data: { values: { keys: DATA_ITEM_KEYS }, expand: true }, slides: { items: SLIDE, expand: true } },
};

const INDENT = "  ";

function isObject(v         )                               {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** オブジェクトの項目を、表の順 → 表に無いキーを元の順、で並べる。値が undefined の項目は落とす。 */
function entries(obj                         , shape                   )                      {
  const order = shape?.keys ?? [];
  const known = order.filter((k) => Object.hasOwn(obj, k));
  const rest = Object.keys(obj).filter((k) => !order.includes(k));
  return [...known, ...rest].filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]);
}

function childOf(shape                   , key        )                    {
  return shape?.fields?.[key] ?? shape?.values;
}

function render(value         , shape                   , depth        )         {
  if (Array.isArray(value)) {
    const items = value.map((v) => render(v === undefined ? null : v, shape?.items, depth + 1));
    if (items.length === 0) return "[]";
    if (!shape?.expand) return `[${items.join(", ")}]`;
    const pad = INDENT.repeat(depth + 1);
    return `[\n${items.map((s) => pad + s).join(",\n")}\n${INDENT.repeat(depth)}]`;
  }
  if (isObject(value)) {
    const parts = entries(value, shape).map(([k, v]) => `${JSON.stringify(k)}: ${render(v, childOf(shape, k), depth + 1)}`);
    if (parts.length === 0) return "{}";
    if (!shape?.expand) return `{ ${parts.join(", ")} }`;
    const pad = INDENT.repeat(depth + 1);
    return `{\n${parts.map((s) => pad + s).join(",\n")}\n${INDENT.repeat(depth)}}`;
  }
  return JSON.stringify(value);
}

/** deck を、固定の整形で deck.json の中身（末尾に改行 1 個）にする。入力は変えない。 */
export function formatDeck(deck         )         {
  return `${render(deck, DECK, 0)}\n`;
}

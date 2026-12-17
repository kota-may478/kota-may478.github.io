// L1（スキーマ）: JSON Schema による形の検査、トークンの実在、id の一意、参照先の実在。
// ここが外部データの境界であり、通ったデータは以降 RawDeck / Theme として信頼する。
import { readFileSync } from "../web/shim/fs.js";
import { Ajv2020,                                         } from "../../vendor/ajv2020.js";
import { gridSteps, rectProblems } from "../model/grid.js";
import { InputError } from "../model/load.js";
import { anchoredRect } from "../model/resolve.js";
                                                                                          
                                             

const ajv = new Ajv2020({ allErrors: true, strict: true, strictTypes: false, strictRequired: false });

function compile(name        )                   {
  const url = new URL(`../../schemas/${name}`, import.meta.url);
  return ajv.compile(JSON.parse(readFileSync(url, "utf8")));
}

const validateDeckSchema = compile("deck.schema.json");
const validateThemeSchema = compile("theme.schema.json");

/** Ajv のエラーの位置（/slides/1/elements/0/anchor）を、スライドと要素の id に直す。 */
function locate(json         , instancePath        )                                       {
  const m = /^\/slides\/(\d+)(?:\/elements\/(\d+))?/.exec(instancePath);
  if (!m) return {};
  const idOf = (v         ) => (v && typeof v === "object" && typeof (v                    ).id === "string" ? (v                  ).id : undefined);
  const slide = (json                          ).slides?.[Number(m[1])];
  const element = m[2] === undefined ? undefined : (slide                                        )?.elements?.[Number(m[2])];
  return { slide: idOf(slide) ?? `#${m[1]}`, element: m[2] === undefined ? undefined : (idOf(element) ?? `#${m[2]}`) };
}

function describe(e             )         {
  const where = e.instancePath || "/";
  const allowed = e.keyword === "enum" ? `（許される値: ${(e.params                                ).allowedValues.join(", ")}）` : "";
  const extra = e.keyword === "unevaluatedProperties" ? `（${(e.params                                   ).unevaluatedProperty}）` : "";
  return `スキーマに合わない: ${where} ${e.message}${allowed}${extra}`;
}

/** 廃止した anchor の値。 */
const RETIRED_ANCHOR = "baseline-start";
/** 廃止した anchor の、スキーマに通すための置き換え（入力そのものは変えない）。 */
const STAND_IN_ANCHOR = "top-left";

/** 規則 baseline-start の文言。 */
export const BASELINE_START_MESSAGE =
  "anchor の baseline-start は廃止した。文字ブロックの標準 9 点（top-left、top、top-right、left、center、right、bottom-left、bottom、bottom-right）のどれかに書き換える";

/** anchor に baseline-start を書いた要素の位置（スライドと要素の添字）。 */
function retiredAnchors(json         )                                       {
  const slides = (json                               )?.slides;
  if (!Array.isArray(slides)) return [];
  return slides.flatMap((slide, i) => {
    const elements = (slide                                 )?.elements;
    if (!Array.isArray(elements)) return [];
    return elements.flatMap((el, j) => ((el                               )?.anchor === RETIRED_ANCHOR ? [{ slide: i, element: j }] : []));
  });
}

/**
 * 規則 schema と baseline-start。合格なら json は RawDeck として扱える。
 * anchor の baseline-start は、Ajv の enum の誤り（共通と text の 2 か所に掛かる）ではなく、規則 baseline-start の 1 要素 1 件で名指しする。
 * そのため、baseline-start を標準の値に置き換えた写しをスキーマに通し、ほかのスキーマ違反は今までどおり出す。名指しは一覧の先頭に置く。
 */
export function checkDeckSchema(json         )              {
  const retired = retiredAnchors(json);
  let target = json;
  if (retired.length > 0) {
    const copy = structuredClone(json)                                                    ;
    for (const { slide, element } of retired) copy.slides[slide].elements[element].anchor = STAND_IN_ANCHOR;
    target = copy;
  }
  const named              = retired.map(({ slide, element }) => ({
    level: "L1", rule: "baseline-start", ...locate(json, `/slides/${slide}/elements/${element}`), message: BASELINE_START_MESSAGE,
  }));
  if (validateDeckSchema(target)) return named;
  const schema = (validateDeckSchema.errors ?? [])
    .filter((e) => e.keyword !== "if")
    .map((e)            => ({ level: "L1", rule: "schema", ...locate(json, e.instancePath), message: describe(e) }));
  return [...named, ...schema];
}

/** theme.json を Theme にする。テーマの誤りはデッキの違反ではなく読めない入力として扱う。 */
export function parseTheme(json         , path        )        {
  if (!validateThemeSchema(json)) {
    const why = (validateThemeSchema.errors ?? []).map(describe).join("; ");
    throw new InputError(`theme がスキーマに合わない: ${path}: ${why}`);
  }
  const theme = json         ;
  const refs = [
    theme.background,
    ...Object.values(theme.textStyles).map((s) => s.color),
    ...Object.values(theme.statusColors),
  ];
  const missing = refs.filter((t) => !Object.hasOwn(theme.colors, t));
  if (missing.length > 0) throw new InputError(`theme が無いトークンを参照している: ${path}: ${missing.join(", ")}`);
  const names = animationNameProblems(theme);
  if (names.length > 0) throw new InputError(`theme の animation が無い名前を参照している: ${path}: ${names.join(", ")}`);
  const grid = gridProblems(theme);
  if (grid.length > 0) throw new InputError(`theme がグリッドに乗らない: ${path}: ${grid.join("、")}`);
  return theme;
}

/**
 * テーマ自体のグリッドの検査。全レイアウトの全スロットと、ページ番号の枠（anchoredRect の後の矩形）が、
 * 位置は 1 pt、幅と高さは偶数 pt の刻みに乗ること。grid.pitch が stage.unitsPerPt（1 pt）に等しいこと。
 * grid.ipeGridPt（Ipe の図の点のグリッド、pt）が、スライドの位置のグリッドと同じ 1 pt であること。
 * 舞台の寸法、文字の内側余白、表の cellPadding、線の太さは見ない。外れた枠と項目と値の説明を返す。
 */
function gridProblems(theme       )           {
  const { unitsPerPt } = theme.stage;
  const g = gridSteps(unitsPerPt);
  const out           = [];
  const check = (where        , r      ) => {
    for (const f of rectProblems(r, g)) out.push(`${where} の ${f}=${r[f]}`);
  };
  for (const [layout, { slots }] of Object.entries(theme.layouts)) {
    for (const [name, slot] of Object.entries(slots)) check(`レイアウト ${layout} のスロット ${name}`, slot);
  }
  const p = theme.pageNumber;
  check("ページ番号の枠", anchoredRect(p.anchor, p.x, p.y, p.w, p.h));
  if (theme.grid.pitch !== unitsPerPt) out.push(`grid.pitch=${theme.grid.pitch}（stage.unitsPerPt=${unitsPerPt} であること）`);
  // Ipe の図の点のグリッド（pt）は、スライドの位置のグリッド（1 pt）と同じであること
  if (theme.grid.ipeGridPt !== g.pos / unitsPerPt) out.push(`grid.ipeGridPt=${theme.grid.ipeGridPt}（スライドの位置のグリッドと同じ ${g.pos / unitsPerPt} pt であること）`);
  return out;
}

/** animation の easing・stepEasing・defaults が指す名前の実在。無い名前の説明を返す。 */
function animationNameProblems(theme       )           {
  const { easings, stepEasing, defaults, presets } = theme.animation;
  const problems           = [];
  if (!Object.hasOwn(easings, stepEasing)) problems.push(`stepEasing「${stepEasing}」`);
  for (const kind of PRESET_KINDS) {
    if (!Object.hasOwn(presets[kind], defaults[kind])) problems.push(`defaults.${kind}「${defaults[kind]}」`);
    for (const [name, preset] of Object.entries(presets[kind])) {
      if (!Object.hasOwn(easings, preset.easing)) problems.push(`presets.${kind}.${name}.easing「${preset.easing}」`);
    }
  }
  return problems;
}

const PRESET_KINDS = ["slide", "appear", "disappear", "morph"]                                         ;

/** 要素と state の中の、色トークンを書く項目。 */
const COLOR_FIELDS = ["color", "fill", "stroke"]         ;

/**
 * 規則 unknown-token / duplicate-id / unknown-slot。checkDeckSchema に通った後に呼ぶ。
 * status の実在は L2 の規則 unknown-status が見る（state の status も含めて、解決の後で報告する）。
 */
export function checkReferences(deck         , theme       )              {
  const out              = [];
  const v = (rule        , slide        , element                    , message        ) =>
    out.push({ level: "L1", rule, slide, element, message });

  const slideIds = new Set        ();
  const elementIds = new Map                ();
  for (const slide of deck.slides) {
    if (slideIds.has(slide.id)) v("duplicate-id", slide.id, undefined, `スライドの id「${slide.id}」が重複している`);
    slideIds.add(slide.id);
    const slots = theme.layouts[slide.layout].slots;
    for (const el of slide.elements) {
      const first = elementIds.get(el.id);
      if (first !== undefined) v("duplicate-id", slide.id, el.id, `要素の id「${el.id}」が重複している（最初はスライド ${first}）`);
      else elementIds.set(el.id, slide.id);

      const layers                                                                                     = [
        { where: "", fields: el                                                          },
        ...(el.states ?? []).map((st, i) => ({ where: `states[${i}] の `, fields: st })),
      ];
      for (const { where, fields } of layers) {
        for (const f of COLOR_FIELDS) {
          const token = fields[f];
          if (token !== undefined && !Object.hasOwn(theme.colors, token)) {
            v("unknown-token", slide.id, el.id, `${where}${f} の「${token}」は theme の色トークンに無い`);
          }
        }
        // 文字の一部の色（runs）も、要素の色と同じに見る。
        const runs = (fields                        ).runs ?? [];
        runs.forEach((r, i) => {
          if (r.color !== undefined && !Object.hasOwn(theme.colors, r.color)) {
            v("unknown-token", slide.id, el.id, `${where}runs[${i}] の color の「${r.color}」は theme の色トークンに無い`);
          }
        });
      }
      if (el.slot !== undefined && !Object.hasOwn(slots, el.slot)) {
        v("unknown-slot", slide.id, el.id, `スロット「${el.slot}」はレイアウト ${slide.layout} に無い（ある: ${Object.keys(slots).join(", ") || "なし"}）`);
      }
    }
  }
  return out;
}

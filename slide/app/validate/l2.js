// L2（意味）: 継承を解決したデッキに対する規則。
// 規則は「規則名と検査関数」の登録表 L2_RULES に並べる。規則を足すときは表に 1 行足す。
// 検査関数は、解決後のデッキと、書かれたままの RawDeck（state やキーフレームの層を見る規則のため）の両方を受け取る。
// ステップで変わる項目（矩形・色）は、要素が見えているステップごとの静的な状態（frames）で見る。
// raw-hex だけは、L1 に落ちたデッキでも走らせるため、生の JSON を受け取る別の関数 rawHexViolations にしてある。
// 計算データの規則（data-*）は、前段の誤りの連鎖を止める。データが読めない（data-file）か系列が無い（data-series）
// 要素では後段の規則を飛ばし、展開に問題（data-column / data-number / data-domain）がある要素では、
// 点列を使う規則（point-count、data-limit-*、data-x-order）を飛ばす（点列は空なので out-of-stage も出ない）。
import { existsSync, readFileSync } from "../web/shim/fs.js";
import katex from "../../vendor/katex.mjs";
import { figureLimit, fitsFigureLimit, gridSteps, isGridField, isGridPoint, isSize, stageBounds,                } from "../model/grid.js";
import { isPointKind, seriesStatus, STATUS_FIELD, tableColumns } from "../model/resolve.js";
import { isVisible, stepRangeProblem } from "../model/steps.js";
             
                                                                                                                   
                                                                                     
                           
import { ipeExtent } from "./ipe-extent.js";
                                             

                                                                     
                                                                                       

/** スライドと要素の全組について、要素ごとの検査を走らせる。 */
function perElement(deck              , f                                                                   )            {
  return deck.slides.flatMap((slide) =>
    slide.elements.flatMap((el) => {
      const message = f(el, slide);
      return message === undefined ? [] : [{ slide: slide.id, element: el.id, message }];
    }),
  );
}

/** 表の 1 つの段の文字の読みやすさ（規則 contrast）。下限未満の組の文言（無ければ undefined）。未知のトークンの組は飛ばす。 */
function tableContrast(el               , frame       , theme       )                     {
  const { colors, background, validation } = theme;
  const text = frame.colors.color;
  const pairs                                                                = [];
  // 本文の行が 1 行以上あるときだけ本文を見る（見出しの 1 行だけの表は見出しだけ）。
  if (el.rows.length > (el.header ? 1 : 0)) pairs.push({ what: "表の本文の文字色", against: `背景 ${background}`, token: background });
  if (el.header && el.rows.length > 0) pairs.push({ what: "表の見出しの文字色", against: `見出しの地 ${frame.colors.fill}`, token: frame.colors.fill });
  const problems           = [];
  for (const { what, against, token } of pairs) {
    if (text === undefined || token === undefined || !Object.hasOwn(colors, text) || !Object.hasOwn(colors, token)) continue;
    const ratio = contrastRatio(colors[text].hex, colors[token].hex);
    if (ratio < validation.minTextContrast) problems.push(`${what} ${text} と${against} のコントラスト比 ${ratio.toFixed(2)} が下限 ${validation.minTextContrast} 未満`);
  }
  return problems.length === 0 ? undefined : problems.join("、");
}

/** 要素が見えているステップごとに検査し、最初に見つかった問題を「ステップ s で …」として返す。 */
function perVisibleFrame(
  deck              ,
  f                                                                                 ,
)            {
  return perElement(deck, (el, slide) => {
    for (let s = 0; s < el.frames.length; s++) {
      if (!isVisible(el, s)) continue;
      const message = f(el, el.frames[s], slide);
      if (message !== undefined) return slide.stepCount > 1 ? `ステップ ${s} で${message}` : message;
    }
    return undefined;
  });
}

/** 書かれたままの要素の、層（基本と state）。step はその層が属するステップ。 */
                                                                                                    

function rawLayers(el            )             {
  return [
    { where: "基本", step: el.appearAt ?? 0, layer: el },
    ...(el.states ?? []).map((st, i) => ({ where: `states[${i}]`, step: st.at, layer: st })),
  ];
}

/** 書かれたままのスライドと要素の全組について、要素ごとの検査を走らせる（問題は複数返せる）。 */
function perRawElement(
  deck              ,
  raw         ,
  f                                                                        ,
)            {
  return raw.slides.flatMap((slide, i) =>
    slide.elements.flatMap((el) => f(el, slide, deck.slides[i]).map((message) => ({ slide: slide.id, element: el.id, message }))),
  );
}

                                                     
                                                                                                   

/** 系列に結びついた path の全組について、要素ごとの検査を走らせる（問題は複数返せる）。 */
function perSeriesPath(deck              , raw         , f                             )            {
  return raw.slides.flatMap((rawSlide, i) =>
    rawSlide.elements.flatMap((rawEl, j) => {
      const slide = deck.slides[i];
      const el = slide.elements[j];
      if (rawEl.kind !== "path" || el.kind !== "path" || el.series === undefined) return [];
      return f({ raw: rawEl, el, series: el.series, slide }).map((message) => ({ slide: rawSlide.id, element: rawEl.id, message }));
    }),
  );
}

/** 系列が引けた（data-file と data-series の誤りが無い）。 */
function found(s                )                                            {
  return s.found === "ok" && s.rows !== undefined;
}

/** 系列が引けて、展開に問題が無い。 */
function expanded(s                )                                            {
  return found(s) && s.expansion.problems.length === 0;
}

/** status 列が無い行の番号。 */
function rowsWithout(rows                    , column        )           {
  return rows.flatMap((r, i) => (Object.hasOwn(r, column) ? [] : [i]));
}

/** status 列から引く status の値。列が全行にあり、全行で同じ文字列のときだけ。 */
function dataStatus({ raw, series }            )                     {
  const column = raw.series?.status;
  return column !== undefined && found(series) ? seriesStatus(series.rows, column) : undefined;
}

function presetName(ref               )         {
  return typeof ref === "string" ? ref : ref.preset;
}

/** 要素が使う色トークン（解決後の値）。全ステップの frames の和集合。文字の一部の色（runs）も含める。 */
function elementColors(el                 )          {
  return el.frames.flatMap((f) => [
    ...Object.values(f.colors).filter((t)             => t !== undefined),
    ...(f.runs ?? []).flatMap((r) => (r.color === undefined ? [] : [r.color])),
  ]);
}

/** 1 つの層の runs の食い違い。length はその層の text の UTF-16 の長さ。 */
function runProblems(runs                    , length        )           {
  const out           = [];
  runs.forEach((r, i) => {
    const at = `runs[${i}]`;
    if (r.start < 0) out.push(`${at} の start=${r.start} が 0 未満`);
    if (r.end > length) out.push(`${at} の end=${r.end} が text の長さ ${length} を超える`);
    if (r.start >= r.end) out.push(`${at} の start=${r.start} が end=${r.end} 以上`);
    if (i > 0 && r.start < runs[i - 1].end) out.push(`${at} が前の run（${runs[i - 1].start}..${runs[i - 1].end}）と重なるか昇順でない`);
    if (r.bold !== true && r.italic !== true && r.color === undefined) out.push(`${at} が書式（bold・italic・color）を 1 つも持たない`);
  });
  return out;
}

/** WCAG 2 の相対輝度。 */
function luminance(hex        )         {
  const channel = (i        ) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(hexA        , hexB        )         {
  const [hi, lo] = [luminance(hexA), luminance(hexB)].sort((a, b) => b - a);
  return (hi + 0.05) / (lo + 0.05);
}

/** 幾何の項目。 */
const GEOMETRY = ["x", "y", "w", "h"]         ;

/** 数の表示（計算の端数を 3 桁に丸める）。 */
const fmtNumber = (n        ) => String(Math.round(n * 1000) / 1000);

/**
 * 規則 grid の、1 つの要素のグリッドに乗らない項目（「項目=値」。同じ項目と値は 1 度だけ）。見るもの:
 *   書いた値: 基本の層と各 state の x, y（1 pt）と w, h（偶数 pt）、それぞれの keyframes の各キーの同じ項目（項目単位）、
 *            path と region の点列の各点（1 pt）、系列の path の series.frame（x, y は 1 pt、w, h は偶数 pt）、ipe の originOffset（1 pt）。
 *   解決後: 位置を持つ種類の、見えている各ステップの静的な矩形（x, y は 1 pt、w, h は偶数 pt）。位置が motion で決まる軸（frame の motionAxes）の
 *          x, y は見ない（寸法は見る）。
 * 見ないもの: アニメーションの途中、motion の軌道（キーフレームの軌道の開始値を含む）、系列のデータから展開した点、点列の外接矩形の幅と高さ、
 * opacity、表の colWidths、strokeWidth、文字の内側余白、cellPadding、ruleWidth。基準点には刻みを課さない（見るのは矩形の辺）。
 */
export function gridProblems(raw            , el                 , g           )           {
  const out = new Map                ();
  const add = (key        , label        , value        ) => {
    if (!out.has(`${key}=${value}`)) out.set(`${key}=${value}`, `${label}=${value}`);
  };
  const point = (p                   ) => `[${p.map(fmtNumber).join(", ")}]`;
  for (const { where, layer } of rawLayers(raw)) {
    const of = where === "基本" ? "基本の" : `${where} の`;
    for (const f of GEOMETRY) {
      const v = layer[f];
      if (v !== undefined && !isGridField(f, v, g)) add(`${of} ${f}`, `${of} ${f}`, fmtNumber(v));
    }
    (layer.keyframes ?? []).forEach((k, i) => {
      for (const f of GEOMETRY) {
        const v = k[f];
        if (v !== undefined && !isGridField(f, v, g)) add(`${of} keyframes[${i}].${f}`, `${of} keyframes[${i}].${f}`, fmtNumber(v));
      }
    });
  }
  if ((raw.kind === "path" || raw.kind === "region") && raw.points !== undefined) {
    raw.points.forEach((p, i) => {
      if (!isGridPoint(p, g)) add(`points[${i}]`, `points[${i}]`, point(p));
    });
  }
  if (raw.kind === "path" && raw.series !== undefined) {
    const frame = raw.series.frame;
    for (const f of GEOMETRY) if (!isGridField(f, frame[f], g)) add(`series.frame.${f}`, `series.frame.${f}`, fmtNumber(frame[f]));
  }
  if (raw.kind === "ipe" && raw.originOffset !== undefined && !isGridPoint(raw.originOffset, g)) add("originOffset", "originOffset", point(raw.originOffset));
  if (!isPointKind(raw.kind)) {
    for (let s = 0; s < el.frames.length; s++) {
      if (!isVisible(el, s)) continue;
      const { rect, motionAxes } = el.frames[s];
      for (const f of GEOMETRY) {
        if ((f === "x" || f === "y") && motionAxes?.includes(f)) continue;
        if (!isGridField(f, rect[f], g)) add(`矩形の ${f}`, `ステップ ${s} の矩形の ${f}`, fmtNumber(rect[f]));
      }
    }
  }
  return [...out.values()];
}

/** 規則 grid の文言の頭（刻みはテーマの unitsPerPt から作る）。 */
export function gridRuleHead(g           , unitsPerPt        )         {
  return `グリッド（位置 ${g.pos / unitsPerPt} pt = ${g.pos} units、大きさ ${g.size / unitsPerPt} pt = ${g.size} units）に乗らない`;
}

function slotOf(theme       , slide               , el                 ) {
  return el.slot === undefined ? undefined : theme.layouts[slide.layout].slots[el.slot];
}

/**
 * .ipe の <page> の中の、要素名がちょうど text の要素について、文字サイズの問題を返す。
 * <ipestyle> の中の <textsize> / <textstyle> は <page> の外にあり、タグ名も違うので対象外。
 * 開始タグの属性だけを読む。数値でない size、size の欠落、matrix 付き、<group> の中は違反にする。
 */
export function ipeTextSizeProblems(xml        , sizePt        )           {
  const problems           = [];
  for (const page of xml.matchAll(/<page\b[^>]*>([\s\S]*?)<\/page>/g)) {
    let groupDepth = 0;
    for (const tag of page[1].matchAll(/<(\/?)([A-Za-z_][\w.-]*)((?:\s[^>]*)?)>/g)) {
      const [, closing, name, attrText] = tag;
      const selfClosing = attrText.endsWith("/");
      if (name === "group") {
        if (closing) groupDepth--;
        else if (!selfClosing) groupDepth++;
        continue;
      }
      if (name !== "text" || closing) continue;
      const attrs = Object.fromEntries([...attrText.matchAll(/([\w-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
      const pos = attrs.pos ?? "?";
      if (groupDepth > 0) problems.push(`pos=${pos} の text が <group> の中にある`);
      if (attrs.matrix !== undefined) problems.push(`pos=${pos} の text に matrix がある`);
      if (attrs.size === undefined) problems.push(`pos=${pos} の text に size が無い`);
      else if (!/^\d+(\.\d+)?$/.test(attrs.size)) problems.push(`pos=${pos} の text の size「${attrs.size}」が数値でない`);
      else if (Number(attrs.size) !== sizePt) problems.push(`pos=${pos} の text の size が ${attrs.size}（${sizePt} であること）`);
    }
  }
  return problems;
}

export const L2_RULES                    = [
  {
    name: "step-range",
    check: (deck) => perElement(deck, (el, slide) => stepRangeProblem(el.appearAt, el.disappearAt, slide.stepCount)),
  },
  {
    name: "chromatic-count",
    check: (deck) =>
      deck.slides.flatMap((slide) => {
        const colors = deck.theme.colors;
        const chromatic = new Set(slide.elements.flatMap(elementColors).filter((t) => Object.hasOwn(colors, t) && colors[t].chromatic));
        const max = deck.theme.validation.maxChromaticPerSlide;
        return chromatic.size > max
          ? [{ slide: slide.id, message: `有彩色が ${chromatic.size} 色ある（${[...chromatic].join(", ")}。上限 ${max}。全ステップの和集合）` }]
          : [];
      }),
  },
  {
    name: "text-size",
    check: (deck) =>
      perElement(deck, (el) => {
        if (el.kind !== "text" && el.kind !== "math") return undefined;
        const fixed = deck.theme.textStyles[el.role].sizePt;
        return el.sizePt === fixed ? undefined : `役割 ${el.role} の文字が ${el.sizePt} pt（${fixed} pt に固定）`;
      }),
  },
  {
    name: "out-of-stage",
    check: (deck) =>
      perVisibleFrame(deck, (_el, { rect: r }) => {
        const { width, height } = deck.theme.stage;
        const b = stageBounds(deck.theme.stage);
        return r.x < b.x || r.y < b.y || r.x + r.w > b.x + b.w || r.y + r.h > b.y + b.h
          ? `矩形 (${r.x}, ${r.y}, ${r.w}×${r.h}) が舞台 ${width}×${height} からはみ出す`
          : undefined;
      }),
  },
  {
    // 図の大きさの上限は、スロットの幅と高さ（pt）に figureScale を掛けて偶数 pt へ切り捨てた CW × CH（grid.ts の figureLimit）。
    // 通るのは「幅 = CW かつ 高さ ≤ CH」か「高さ = CH かつ 幅 ≤ CW」だけ（許容差なし）。スロットを持つ ipe と image が対象。
    name: "figure-size",
    check: (deck) =>
      perVisibleFrame(deck, (el, { rect }, slide) => {
        const slot = slotOf(deck.theme, slide, el);
        if ((el.kind !== "ipe" && el.kind !== "image") || slot === undefined) return undefined;
        const s = deck.theme.validation.figureScale;
        const u = deck.theme.stage.unitsPerPt;
        const limit = figureLimit(slot.w, slot.h, s, u);
        const [wPt, hPt] = [rect.w / u, rect.h / u];
        return fitsFigureLimit(wPt, hPt, limit)
          ? undefined
          : `図の大きさ ${fmtNumber(rect.w)}×${fmtNumber(rect.h)} units（${fmtNumber(wPt)}×${fmtNumber(hPt)} pt）が、スロット ${el.slot} の ${s} 倍の上限（${limit.cw}×${limit.ch} pt = ${limit.cw * u}×${limit.ch * u} units。幅か高さの片方が上限に等しく、もう片方が上限以下）に合わない`;
      }),
  },
  {
    // 1 pt グリッド。違反は要素ごとに全問題をまとめて 1 件（gridProblems）。
    name: "grid",
    check: (deck, raw) => {
      const u = deck.theme.stage.unitsPerPt;
      const g = gridSteps(u);
      return raw.slides.flatMap((rawSlide, i) =>
        rawSlide.elements.flatMap((rawEl, j) => {
          const problems = gridProblems(rawEl, deck.slides[i].elements[j], g);
          return problems.length === 0 ? [] : [{ slide: rawSlide.id, element: rawEl.id, message: `${gridRuleHead(g, u)}: ${problems.join("、")}` }];
        }),
      );
    },
  },
  {
    name: "math-parse",
    check: (deck) =>
      perElement(deck, (el) => {
        if (el.kind !== "math") return undefined;
        try {
          katex.renderToString(el.tex, { throwOnError: true, displayMode: el.display });
          return undefined;
        } catch (e) {
          return `TeX を組めない: ${(e         ).message}`;
        }
      }),
  },
  {
    name: "appendix-order",
    check: (deck) => {
      const first = deck.slides.findIndex((s) => s.appendix);
      if (first < 0) return [];
      return deck.slides
        .slice(first)
        .filter((s) => !s.appendix)
        .map((s) => ({ slide: s.id, message: "appendix のスライドの後ろに、appendix でないスライドがある" }));
    },
  },
  {
    // 文字の読みやすさ。文字要素と表の文字に、テーマの同じ下限（validation.minTextContrast）を課す。
    // 表は描画の実物（src/render/html.ts の .table-box）に合わせて比べる: 地の色を持つのは見出しのセル（th）だけで、本文のセルは
    // 舞台の背景の上に出る。そこで本文の文字は背景と、見出しの文字は見出しの地（fill）と比べる。見出しが無ければ fill は見ない。
    // 罫線（stroke）は文字でないので見ない。1 つの段で本文と見出しの両方が下限未満なら「、」でつないで 1 件にする。
    name: "contrast",
    check: (deck) =>
      perVisibleFrame(deck, (el, frame) => {
        const { colors, background, validation } = deck.theme;
        if (el.kind === "table") return tableContrast(el, frame, deck.theme);
        if (el.kind !== "text") return undefined;
        // 要素の色と、文字の一部の色（runs）に同じ下限を課す。未知のトークンは飛ばす（L1 の unknown-token が見る）。
        const tokens = [
          { what: "文字色", token: frame.colors.color },
          ...(frame.runs ?? []).map((r, i) => ({ what: `runs[${i}] の文字色`, token: r.color })),
        ];
        for (const { what, token } of tokens) {
          if (token === undefined || !Object.hasOwn(colors, token)) continue;
          const ratio = contrastRatio(colors[token].hex, colors[background].hex);
          if (ratio < validation.minTextContrast) {
            return `${what} ${token} と背景 ${background} のコントラスト比 ${ratio.toFixed(2)} が下限 ${validation.minTextContrast} 未満`;
          }
        }
        return undefined;
      }),
  },
  {
    name: "asset-missing",
    check: (deck) =>
      perElement(deck, (el) =>
        (el.kind === "ipe" || el.kind === "image" || el.kind === "video") && !existsSync(el.srcPath) ? `ファイルが無い: ${el.src}` : undefined,
      ),
  },
  {
    // 表の形: 行の列数がそろうこと、colWidths と align の長さが列数と同じこと（スキーマで決まらない分）。1 要素につき 1 件にまとめる。
    name: "table-shape",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el) => {
        if (el.kind !== "table") return [];
        const columns = tableColumns(el.rows);
        const problems           = [];
        const counts = el.rows.map((r) => r.length);
        if (counts.some((n) => n !== columns)) problems.push(`行の列数がそろわない（${counts.map((n, i) => `${i + 1} 行目 ${n} 列`).join("、")}）`);
        if (el.colWidths !== undefined && el.colWidths.length !== columns) problems.push(`colWidths の長さ ${el.colWidths.length} が列数 ${columns} と違う`);
        if (el.align !== undefined && el.align.length !== columns) problems.push(`align の長さ ${el.align.length} が列数 ${columns} と違う`);
        return problems.length === 0 ? [] : [problems.join("。")];
      }),
  },
  {
    // 文字の一部の書式（runs）の食い違い。L1 は型だけを見るので、範囲・順序・書式の有無はここで見る。1 要素につき 1 件にまとめる。
    name: "text-runs",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el) => {
        if (el.kind !== "text") return [];
        const problems = rawLayers(el).flatMap(({ where, layer }) => {
          if (layer.runs === undefined) return [];
          if (layer.text === undefined) return [`${where} が text を持たないのに runs を持つ（runs は同じ層の text の書式）`];
          return runProblems(layer.runs, layer.text.length).map((p) => `${where} の ${p}`);
        });
        return problems.length === 0 ? [] : [problems.join("、")];
      }),
  },
  {
    // ipe 図の実寸（.ipe の第 1 ページの、図を構成する点の外形、pt。点の定義は tools/slide-ipe/README.md の「点の定義」）と
    // 要素の w と h の照合。要素ごとに 1 件で、順に、測れない、点が grid.ipeGridPt のグリッドに乗らない、外形が偶数 pt でない、
    // 要素の大きさが外形とちょうど合わない、を見る（外形は整数にそろえた点から測るので許容差は無い）。
    // ファイルが無い図は asset-missing だけ、<page> を読めない図は描画の失敗（図の絵の failed）で分かるので、ここでは何も出さない。
    name: "ipe-real-size",
    check: (deck) => {
      const { unitsPerPt } = deck.theme.stage;
      const gridPt = deck.theme.grid.ipeGridPt;
      const steps = gridSteps(unitsPerPt);
      const fmt = (n        ) => String(Math.round(n * 1000) / 1000);
      return perElement(deck, (el, slide) => {
        if (el.kind !== "ipe" || !existsSync(el.srcPath)) return undefined;
        const extent = ipeExtent(readFileSync(el.srcPath, "utf8"), gridPt);
        if (extent.kind === "unreadable") return undefined;
        if (extent.kind === "unmeasurable") return `${el.src}: 実寸を測れない（${extent.reason}）`;
        if (extent.kind === "off-grid") {
          // 外れた点の座標は小数 6 桁まで出す（3 桁に丸めると 16.0002 が 16 に見える）
          const at = (n        ) => String(Math.round(n * 1e6) / 1e6);
          const shown = extent.points.slice(0, 3).map((p) => `${p.what} (${at(p.x)}, ${at(p.y)})`);
          const rest = extent.points.length > 3 ? `、ほか ${extent.points.length - 3} 点` : "";
          return `${el.src}: 図の点が ${fmt(gridPt)} pt のグリッドに乗らない（${shown.join("、")}${rest}）。図を構成する点は全部 ${fmt(gridPt)} pt のグリッドに乗ること`;
        }
        const [tw, th] = [extent.w * unitsPerPt, extent.h * unitsPerPt];
        if (!isSize(tw, steps) || !isSize(th, steps)) {
          return `${el.src}: 図全体の点の外形 ${fmt(extent.w)}×${fmt(extent.h)} pt が偶数 pt でない（外形の幅と高さはどちらも偶数 pt であること）`;
        }
        for (let s = 0; s < el.frames.length; s++) {
          if (!isVisible(el, s)) continue;
          const { w, h } = el.frames[s].rect;
          if (w === tw && h === th) continue;
          const message = `${el.src}: 要素の大きさ ${fmt(w)}×${fmt(h)} が図の実寸 ${fmt(extent.w)}×${fmt(extent.h)} pt（${fmt(tw)}×${fmt(th)} units）に合わない`;
          return slide.stepCount > 1 ? `ステップ ${s} で${message}` : message;
        }
        return undefined;
      });
    },
  },
  {
    name: "ipe-text-size",
    check: (deck) =>
      deck.slides.flatMap((slide) =>
        slide.elements.flatMap((el) => {
          if (el.kind !== "ipe" || !existsSync(el.srcPath)) return [];
          const problems = ipeTextSizeProblems(readFileSync(el.srcPath, "utf8"), deck.theme.textStyles.figure.sizePt);
          return problems.map((p) => ({ slide: slide.id, element: el.id, message: `${el.src}: ${p}` }));
        }),
      ),
  },
  {
    name: "unknown-preset",
    check: (deck, raw) => {
      const { presets, easings } = deck.theme.animation;
      const problem = (kind            , ref                           ) => {
        if (ref === undefined || Object.hasOwn(presets[kind], presetName(ref))) return [];
        return [`${kind} のプリセット「${presetName(ref)}」は theme の animation.presets.${kind} に無い（ある: ${Object.keys(presets[kind]).join(", ")}）`];
      };
      const slides = raw.slides.flatMap((slide) => problem("slide", slide.transition).map((message) => ({ slide: slide.id, message })));
      const elements = perRawElement(deck, raw, (el) => [
        ...problem("appear", el.appear),
        ...problem("disappear", el.disappear),
        ...problem("morph", el.morph),
        ...rawLayers(el).flatMap(({ where, layer }) =>
          (layer.keyframes ?? []).flatMap((k, i) =>
            k.easing === undefined || Object.hasOwn(easings, k.easing)
              ? []
              : [`${where} の keyframes[${i}] の easing「${k.easing}」は theme の animation.easings に無い`],
          ),
        ),
      ]);
      return [...slides, ...elements];
    },
  },
  {
    name: "unknown-status",
    check: (deck, raw) => {
      const known = (status        ) => Object.hasOwn(deck.theme.statusColors, status);
      const names = Object.keys(deck.theme.statusColors).join(", ");
      const layers = perRawElement(deck, raw, (el) =>
        rawLayers(el).flatMap(({ where, layer }) =>
          layer.status === undefined || known(layer.status)
            ? []
            : [`${where} の status「${layer.status}」は theme の statusColors に無い（ある: ${names}）`],
        ),
      );
      const data = perSeriesPath(deck, raw, (p) => {
        const status = dataStatus(p);
        return status === undefined || known(status)
          ? []
          : [`series.status の列「${p.raw.series .status}」の値「${status}」は theme の statusColors に無い（ある: ${names}）`];
      });
      return [...layers, ...data];
    },
  },
  {
    name: "status-conflict",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el) => {
        const field = STATUS_FIELD[el.kind];
        if (field === undefined) return [];
        const layers = rawLayers(el).flatMap(({ where, layer }) =>
          layer.status !== undefined && layer[field] !== undefined
            ? [`${where} が status「${layer.status}」と ${field} の直接の色「${layer[field]}」を両方持つ（どちらか一方にする）`]
            : [],
        );
        const column = el.kind === "path" ? el.series?.status : undefined;
        const direct = el.kind === "path" ? (["status", "stroke"]         ).filter((k) => el[k] !== undefined) : [];
        const data = column !== undefined && direct.length > 0
          ? [`基本が series.status（列「${column}」）と ${direct.join(" と ")} を両方持つ（どちらか一方にする）`]
          : [];
        return [...layers, ...data];
      }),
  },
  {
    name: "state-order",
    check: (deck, raw) => {
      const elements = perRawElement(deck, raw, (el, _slide, resolved) => {
        const appearAt = el.appearAt ?? 0;
        const disappearAt = el.disappearAt ?? resolved.stepCount;
        const states = el.states ?? [];
        return states.flatMap((st, i) => [
          ...(i > 0 && st.at <= states[i - 1].at ? [`states[${i}] の at=${st.at} が前の at=${states[i - 1].at} より大きくない（厳密な昇順にする）`] : []),
          ...(st.at <= appearAt || st.at >= disappearAt ? [`states[${i}] の at=${st.at} が appearAt=${appearAt} < at < disappearAt=${disappearAt} の外にある`] : []),
        ]);
      });
      const steps = raw.slides.flatMap((slide, i) => {
        const stepCount = deck.slides[i].stepCount;
        const seen = new Set        ();
        return (slide.steps ?? []).flatMap((st, j) => {
          const out           = [];
          if (st.at >= stepCount) out.push(`steps[${j}] の at=${st.at} が stepCount=${stepCount} 以上`);
          if (seen.has(st.at)) out.push(`steps[${j}] の at=${st.at} が重複している`);
          seen.add(st.at);
          return out.map((message) => ({ slide: slide.id, message }));
        });
      });
      return [...elements, ...steps];
    },
  },
  {
    name: "keyframe-order",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el) =>
        rawLayers(el).flatMap(({ where, layer }) =>
          (layer.keyframes ?? []).flatMap((k, i, all) =>
            i > 0 && k.t <= all[i - 1].t ? [`${where} の keyframes[${i}] の t=${k.t} が前の t=${all[i - 1].t} より大きくない（厳密な単調増加にする）`] : [],
          ),
        ),
      ),
  },
  {
    name: "keyframe-range",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el, _slide, resolved) =>
        rawLayers(el).flatMap(({ where, step, layer }) => {
          const d = resolved.stepDurations[step] ?? deck.theme.animation.stepDurationMs;
          return (layer.keyframes ?? []).flatMap((k, i) =>
            k.t < 0 || k.t > d ? [`${where} の keyframes[${i}] の t=${k.t} がステップ ${step} の durationMs の範囲 0..${d} の外にある`] : [],
          );
        }),
      ),
  },
  {
    name: "motion-path",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el, slide) =>
        rawLayers(el).flatMap(({ where, layer }) => {
          if (layer.motion === undefined) return [];
          const target = slide.elements.find((e) => e.id === layer.motion .path);
          if (target === undefined) return [`${where} の motion.path「${layer.motion.path}」は同じスライドの要素に無い`];
          return target.kind === "path" ? [] : [`${where} の motion.path「${layer.motion.path}」は path 要素でない（${target.kind}）`];
        }),
      ),
  },
  {
    name: "motion-range",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el) =>
        rawLayers(el).flatMap(({ where, layer }) => {
          const m = layer.motion;
          if (m === undefined) return [];
          return (["from", "to"]         ).flatMap((k) => (m[k] < 0 || m[k] > 1 ? [`${where} の motion.${k}=${m[k]} が 0..1 の外にある`] : []));
        }),
      ),
  },
  {
    name: "play-conflict",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el) => [
        ...rawLayers(el).flatMap(({ where, layer }) => {
          const out           = [];
          const hasKeyframes = (layer.keyframes ?? []).length > 0;
          if (layer.motion !== undefined && hasKeyframes) out.push(`${where} が motion と keyframes を両方持つ`);
          if (layer.motion !== undefined && (layer.x !== undefined || layer.y !== undefined)) out.push(`${where} が motion と x / y を両方持つ`);
          if (isPointKind(el.kind)) {
            const bad = (layer.keyframes ?? []).flatMap((k, i) =>
              (["x", "y", "w", "h"]         ).filter((f) => k[f] !== undefined).map((f) => `keyframes[${i}].${f}`),
            );
            if (bad.length > 0) out.push(`${where} の ${el.kind} のキーフレームが opacity 以外を持つ（${bad.join(", ")}）`);
          }
          return out;
        }),
        ...(el.kind === "path" && el.drawOn && (el.keyframes ?? []).length > 0 ? ["drawOn の path の基本が keyframes を持つ"] : []),
      ]),
  },
  {
    name: "point-count",
    check: (deck, raw) =>
      perRawElement(deck, raw, (el, _slide, resolved) => {
        if (el.kind === "path" && el.points !== undefined && el.points.length < 2) return [`path の点が ${el.points.length} 個（2 個以上にする）`];
        if (el.kind === "region" && el.points.length < 3) return [`region の点が ${el.points.length} 個（3 個以上にする）`];
        const path = resolved.elements.find((e) => e.id === el.id);
        if (path?.kind !== "path" || path.series === undefined || !expanded(path.series)) return [];
        const { points } = path;
        if (points.length < 2) return [`系列「${path.series.name}」から展開した点が ${points.length} 個（2 個以上にする）`];
        const s = path.series.shown.findIndex((n, step) => isVisible(path, step) && n < 2);
        return s < 0 ? [] : [`ステップ ${s} で見える点が ${path.series.shown[s]} 個（表示上限 xMax=${path.series.limits[s]}。2 個以上にする）`];
      }),
  },
  {
    name: "object-tag-page",
    check: (deck) => {
      // figure タグ → それを持つスライドの id（出現順、重複なし）。
      const figureSlides = new Map                  ();
      for (const slide of deck.slides) {
        for (const el of slide.elements) {
          if (!el.objectTag?.startsWith("figure-")) continue;
          const ids = figureSlides.get(el.objectTag) ?? [];
          if (!ids.includes(slide.id)) ids.push(slide.id);
          figureSlides.set(el.objectTag, ids);
        }
      }
      return deck.slides.flatMap((slide, i) =>
        slide.elements.flatMap((el) => {
          const page = el.objectTag === undefined ? undefined : Number(/-p(\d+)-/.exec(el.objectTag)?.[1]);
          if (page === undefined || page === i + 1) return [];
          const others = (figureSlides.get(el.objectTag ) ?? []).filter((id) => id !== slide.id);
          const across = others.length === 0 ? "" : `。他のスライド（${others.join(", ")}）にも同じ figure タグがある（図はスライドをまたげない）`;
          return [{ slide: slide.id, element: el.id, message: `objectTag「${el.objectTag}」の page ${page} が、スライドの位置 ${i + 1} と合わない${across}` }];
        }),
      );
    },
  },
  {
    name: "data-file",
    check: (deck) => deck.data.problems.map((p) => ({ message: `data の「${p.source}」: ${p.message}` })),
  },
  {
    name: "data-series",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ series: { binding, name, found } }) => {
        if (found === "no-source") return [`series.source「${binding.source}」は deck の data に無い（ある: ${Object.keys(raw.data ?? {}).join(", ") || "なし"}）`];
        if (found === "no-series") return [`データ「${binding.source}」に系列「${name}」が無い（ある: ${Object.keys(deck.data.data[binding.source]).join(", ") || "なし"}）`];
        return [];
      }),
  },
  {
    name: "data-column",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ raw: el, series }) => {
        if (!found(series)) return [];
        const missing = series.expansion.problems.flatMap((p) => (p.kind === "column" ? [{ column: p.column, rows: p.count, first: p.row }] : []));
        const status = el.series?.status;
        const without = status === undefined ? [] : rowsWithout(series.rows, status);
        if (status !== undefined && without.length > 0) missing.push({ column: status, rows: without.length, first: without[0] });
        return missing.map((m) => `系列「${series.name}」に列「${m.column}」が無い行が ${m.rows} 行ある（最初は ${m.first + 1} 番目の行）`);
      }),
  },
  {
    name: "data-number",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ series }) => {
        if (!found(series)) return [];
        return series.expansion.problems.flatMap((p) =>
          p.kind === "number"
            ? [`系列「${series.name}」の列「${p.column}」に数値でない値が ${p.count} 個ある（最初は ${p.row + 1} 番目の行の「${series.rows[p.row][p.column]}」）`]
            : [],
        );
      }),
  },
  {
    name: "data-domain",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ series }) => {
        if (!found(series)) return [];
        return series.expansion.problems.flatMap((p) =>
          p.kind === "domain"
            ? [`系列「${series.name}」の ${p.axis} の範囲 [${p.min}, ${p.max}] の幅が 0 以下（series.domain.${p.axis} に min < max の範囲を書く）`]
            : [],
        );
      }),
  },
  {
    name: "data-status",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, (p) => {
        const column = p.raw.series?.status;
        const { series } = p;
        if (column === undefined || !found(series) || series.rows.length === 0 || rowsWithout(series.rows, column).length > 0) return [];
        if (dataStatus(p) !== undefined) return [];
        const values = [...new Set(series.rows.map((r) => JSON.stringify(r[column])))];
        return [`系列「${series.name}」の status 列「${column}」の値が、全行で同じ文字列でない（${values.join(", ")}）`];
      }),
  },
  {
    name: "data-limit-order",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ raw: el, series }) => {
        if (!expanded(series)) return [];
        const states = (el.states ?? []).map((st, i) => ({ ...st, i })).filter((st) => st.xMax !== undefined).sort((a, b) => a.at - b.at);
        if (states.length === 0) return [];
        if (el.xMax === undefined) return [`states[${states[0].i}] が xMax を持つのに、基本に xMax が無い（基本のステップの上限が決まらない）`];
        let limit = el.xMax;
        return states.flatMap((st) => {
          const out = st.xMax  < limit ? [`states[${st.i}] の xMax=${st.xMax} が、それまでの上限 ${limit} より小さい（上限はステップで減らせない）`] : [];
          limit = Math.max(limit, st.xMax );
          return out;
        });
      }),
  },
  {
    name: "data-limit-final",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ raw: el, series, slide }) => {
        if (!expanded(series) || el.xMax === undefined || series.expansion.xs.length === 0) return [];
        const last = slide.stepCount - 1;
        const limit = series.limits[last] ;
        const max = Math.max(...series.expansion.xs);
        return limit < max ? [`最終ステップ ${last} の上限 xMax=${limit} が x 列「${series.binding.x}」の最大 ${max} 未満（最終ステップで全点を見せる）`] : [];
      }),
  },
  {
    name: "data-x-order",
    check: (deck, raw) =>
      perSeriesPath(deck, raw, ({ raw: el, series }) => {
        if (!expanded(series) || el.xMax === undefined) return [];
        const { xs } = series.expansion;
        const i = xs.findIndex((x, k) => k > 0 && x < xs[k - 1]);
        return i < 0 ? [] : [`xMax を持つのに、x 列「${series.binding.x}」が昇順でない（${i + 1} 番目の行の ${xs[i]} が前の ${xs[i - 1]} より小さい）`];
      }),
  },
];

export function checkL2(deck              , raw         )              {
  return L2_RULES.flatMap((rule) => rule.check(deck, raw).map((f) => ({ level: "L2"         , rule: rule.name, ...f })));
}

const HEX_COLOR = /#(?:[0-9A-Fa-f]{8}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{3,4})(?![0-9A-Fa-f])/;

/**
 * 規則 raw-hex: deck.json の全文字列値を走査し、生の hex 色（#RGB, #RGBA, #RRGGBB, #RRGGBBAA）を違反にする。
 * 色はトークンだけで書く。L1 の成否によらず走らせるので、生の JSON を受け取る。
 */
export function rawHexViolations(json         )              {
  const out              = [];
  const idOf = (v         ) =>
    v && typeof v === "object" && typeof (v                    ).id === "string" ? (v                  ).id : undefined;
  const walk = (v         , path        , slide                    , element                    ) => {
    if (typeof v === "string") {
      const m = HEX_COLOR.exec(v);
      if (m) out.push({ level: "L2", rule: "raw-hex", slide, element, message: `${path} に生の hex「${m[0]}」がある（色トークンで書く）` });
    } else if (Array.isArray(v)) {
      v.forEach((item, i) => walk(item, `${path}/${i}`, slide, element));
    } else if (v && typeof v === "object") {
      for (const [k, child] of Object.entries(v)) {
        const p = `${path}/${k}`;
        if (k === "slides" && Array.isArray(child)) child.forEach((s, i) => walk(s, `${p}/${i}`, idOf(s) ?? `#${i}`, undefined));
        else if (k === "elements" && Array.isArray(child)) child.forEach((e, i) => walk(e, `${p}/${i}`, slide, idOf(e) ?? `#${i}`));
        else walk(child, p, slide, element);
      }
    }
  };
  walk(json, "", undefined, undefined);
  return out;
}

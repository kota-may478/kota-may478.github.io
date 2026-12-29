// 継承を解決したデッキを、外部への参照を持たない単一の HTML にする。
// 舞台は 1920×1080 px の箱（1 pt = 2 px）で、プレイヤーがビューポートに合わせて拡大縮小する。
// 色は必ず theme のトークンから引く。文字は縮めない。
// 書体は同梱の Roboto と Noto Sans JP（vendor/fonts/）で、文字に要る分割片だけを data URI で埋め込む（src/render/fonts.ts）。
// KaTeX の数式用フォントも埋め込む。文字の決まり（禁則、行頭の約物の詰め、和欧間の空き、カーニング、等幅数字）は全役割で同じで、
// ブラウザの組版に任せる。文中の空白は消さない。
// 各要素の inline の style はステップ appearAt の静的な状態で、ステップごとの状態（frames）と遷移のプリセットは
// プレイヤー用データ（<script type="application/json" id="deck-data">）に埋め込み、プレイヤーがそれを当てはめる。
// 系列に結びついた path は、点列ではなく参照された系列の行を埋め込み、プレイヤーが同じ expandSeries で点列にする。
// 動画（video）は操作部品つきの <video>（自動再生しない）で、ファイルは data URI で埋め込む。同じ箱に印刷用の枠（.video-print。動画であることと
// ファイル名）を置き、画面では隠し、印刷（@media print）では動画を隠して枠を出す。編集画面・発表・発表用 HTML・PDF が同じ DOM になる。
// 表（table）は本物の <table>（列の比は <colgroup>、見出しの行は <th>）で、文字は textStyles.table、見た目はテーマの table（省けば TABLE_DEFAULTS）。
import { readFileSync } from "../web/shim/fs.js";
import { stripTypeScriptTypes } from "../web/shim/node.js";
import { extname } from "../web/shim/path.js";
                                                                                                                                                                         
import { anchoredRect, TABLE_DEFAULTS } from "../model/resolve.js";
import { polylineLength, toTopLeftRect } from "../player/interp.js";
                                                                        
import { renderIpe,              } from "./ipe.js";
import { inlineKatexCss, renderMath } from "./math.js";
import { pageNumberLabel } from "./pageNumber.js";
import { lineClass, pieceStyle, textPieceLines, textShape,                                } from "../player/text.js";
import { deckSlices, embeddedFontCss, fontNote, videoLabel } from "./fonts.js";
import { readFontManifest, readSlice } from "./font-files.js";

                                                             

/** 写真と図の画像の拡張子 → MIME。スキーマが小文字の .svg・.png・.jpg・.webp だけを受ける。 */
export const IMAGE_MIME                                            = { ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
/** 動画の拡張子 → MIME。スキーマが小文字の .mp4 と .webm だけを受ける。 */
export const VIDEO_MIME                                   = { ".mp4": "video/mp4", ".webm": "video/webm" };


/**
 * 表の中身の HTML（<table>）。src/player/runtime.ts の applyVisual は、この table の style の color と --table-fill・--table-stroke だけを替える。
 * 列の比は <colgroup> の百分率、見出しの行（header）は <th>、セルの改行は <br>。行頭の記号は箇条書きにしない。
 */
export function tableHtml(el               , colors                                                 , px                        )         {
  const total = el.colWidths.reduce((a, b) => a + b, 0);
  const cols = el.colWidths.map((w) => `<col style="width:${Math.round((w / total) * 1e6) / 1e4}%">`).join("");
  const rows = el.rows.map((row, r) => {
    const tag = el.header && r === 0 ? "th" : "td";
    const cells = row.map((cell, c) => `<${tag} style="text-align:${el.align[c] ?? "left"}">${cell.split("\n").map(esc).join("<br>")}</${tag}>`).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  const style = `font-size:${px(el.sizePt)}px;font-weight:${el.weight};line-height:${el.lineHeight};color:${colors.color};--table-fill:${colors.fill};--table-stroke:${colors.stroke}`;
  return `<table style="${style}"><colgroup>${cols}</colgroup><tbody>${rows}</tbody></table>`;
}

function esc(s        )         {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function boxStyle(r      , extra = "")         {
  return `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;${extra}`;
}

/**
 * 文字の箱の置き方の style。内側余白は padding（箱の外形は変えない。.el は border-box）、中央寄せは縦の flex の中央
 * （中身が高さを超えたら上下へ同じだけあふれる）、下寄せは縦の flex の終わり（中身が高さを超えたら上へあふれる）。
 * 内側余白 0・上寄せは空文字列（今までの出力のまま）。
 */
export function placementStyle(inset           , valign            )         {
  const pad = inset.x === 0 && inset.y === 0 ? "" : `padding:${inset.y}px ${inset.x}px;`;
  const flex = valign === "center" ? "display:flex;flex-direction:column;justify-content:center;"
    : valign === "bottom" ? "display:flex;flex-direction:column;justify-content:flex-end;" : "";
  return pad + flex;
}

function dataUri(p         )         {
  return `data:${p.mime};base64,${p.data.toString("base64")}`;
}

/** プレイヤーの script を作るファイル。この順に連結する（runtime.ts が series.ts、interp.ts、text.ts の名前を使う）。 */
const PLAYER_SOURCES = ["../player/series.ts", "../player/interp.ts", "../player/text.ts", "../player/runtime.ts"];
/** 相対 import の行。連結すると同じ module になるので落とす。 */
const RELATIVE_IMPORT = /^[ \t]*import\s[^;]*?\sfrom\s+["']\.\.?\/[^"']+["'];?[ \t]*$/gm;

/** PLAYER_SOURCES を型除去して連結し、相対 import の行を落とした module script の中身。 */
export function playerScript()         {
  const script = PLAYER_SOURCES.map((rel) =>
    stripTypeScriptTypes(readFileSync(new URL(rel, import.meta.url), "utf8")).replace(RELATIVE_IMPORT, ""),
  ).join("\n");
  if (/^[ \t]*import\s/m.test(script)) throw new Error("プレイヤーの script に import の行が残っている");
  return script;
}

/** 結びついた path が参照する系列の行。行は参照された x 列・y 列だけを持つ（データ id → 系列名 → 行）。 */
function embeddedData(deck              )                                  {
  const files = new Map                                ();
  for (const slide of deck.slides) {
    for (const el of slide.elements) {
      if (el.kind !== "path" || el.series?.rows === undefined) continue;
      const { binding: { source, x, y }, name, rows } = el.series;
      const file = files.get(source) ?? new Map                   ();
      files.set(source, file);
      const prev = file.get(name);
      file.set(name, rows.map((r, i) => ({ ...prev?.[i], [x]: r[x], [y]: r[y] })));
    }
  }
  return Object.fromEntries([...files].map(([source, file]) => [source, Object.fromEntries(file)]));
}

/** path の点列の持ち方。結びついた path は展開の指定、そうでなければ点列と全長。 */
function pathGeometry(el                 )                                                 {
  if (el.kind !== "path") return {};
  if (el.series === undefined) return { points: el.points, length: polylineLength(el.points) };
  const { binding: { source, x, y, frame, domain }, name } = el.series;
  return { series: { source, name, x, y, frame, ...(domain === undefined ? {} : { domain }) } };
}

/** 文字の一部の書式の色を hex に解決する（無いトークンは色を外す。L1 の unknown-token が報告する）。runs が無ければ undefined。 */
export function hexRuns(theme       , runs                                )                          {
  if (runs === undefined) return undefined;
  return runs.map(({ color, ...rest }) => {
    const hex = color !== undefined && Object.hasOwn(theme.colors, color) ? theme.colors[color].hex : undefined;
    return hex === undefined ? rest : { ...rest, color: hex };
  });
}

/** プレイヤー用データ（HTML に JSON で埋め込む）。色は hex に解決し、path は点列と全長、または展開の指定を持つ。 */
export function playerData(deck              )             {
  const { theme } = deck;
  const hex = (t       ) => theme.colors[t].hex;
  const frame = (f       )         => {
    const colors                         = {};
    for (const [k, t] of Object.entries(f.colors)) if (t !== undefined) colors[k] = hex(t);
    return {
      rect: f.rect, opacity: f.opacity, colors,
      ...(f.text === undefined ? {} : { text: f.text }),
      ...(f.runs === undefined ? {} : { runs: hexRuns(theme, f.runs) }),
      ...(f.play === undefined ? {} : { play: f.play }),
      ...(f.draw === undefined ? {} : { draw: f.draw }),
    };
  };
  return {
    stage: { width: theme.stage.width, height: theme.stage.height },
    easings: theme.animation.easings,
    stepEasing: theme.animation.stepEasing,
    data: embeddedData(deck),
    slides: deck.slides.map((slide) => ({
      id: slide.id,
      stepCount: slide.stepCount,
      transition: slide.transition,
      stepDurations: slide.stepDurations,
      elements: slide.elements.map((el) => ({
        id: el.id,
        kind: el.kind,
        appearAt: el.appearAt,
        disappearAt: el.disappearAt,
        anchor: el.anchor,
        appear: el.appear,
        disappear: el.disappear,
        morph: el.morph,
        ...pathGeometry(el),
        ...(el.kind === "text" ? { bullets: theme.bullet.markers } : {}),
        frames: el.frames.map(frame),
      })),
    })),
  };
}

/** JSON を <script> に埋め込むとき、</script> などで閉じないように < を逃がす。 */
function embedJson(value         )         {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** 要素の、ステップ appearAt の静的な状態（inline の style の元）。 */
function initialFrame(el                 )        {
  return el.frames[Math.max(0, Math.min(el.appearAt, el.frames.length - 1))];
}

function renderSlide(slide               , index        , deck              , picture                                                        )         {
  const { theme } = deck;
  const hex = (t       ) => theme.colors[t].hex;
  const px = (pt        ) => pt * theme.stage.unitsPerPt;

  const body = (el                 , f       )         => {
    const { x: left, y: top, w, h } = f.rect;
    switch (el.kind) {
      case "text": {
        // 英語のデッキは左揃え（両端揃えは日本語の本文だけ）。
        const align = deck.lang === "en" && el.align === "justify" ? "left" : el.align;
        const lastLine = align === "justify" ? "text-align-last:left;" : "";
        const style = `font-size:${px(el.sizePt)}px;font-weight:${el.weight};line-height:${el.lineHeight};color:${hex(f.colors.color )};text-align:${align};${lastLine}`;
        return `<div class="text role-${el.role}" style="${style}">${textHtml(f.text ?? "", theme.bullet.markers, hexRuns(theme, f.runs))}</div>`;
      }
      case "math":
        return `<div class="math" style="font-size:${px(el.sizePt)}px;color:${hex(f.colors.color )}">${renderMath(el.tex, el.display)}</div>`;
      case "ipe":
      case "image":
        return `<img alt="" src="${dataUri(picture(el))}">`;
      case "video": {
        // 自動再生しない（発表で押して再生する）。loop と muted は属性。印刷用の枠は画面では隠す（baseCss）。
        const src = `data:${VIDEO_MIME[extname(el.srcPath)]};base64,${readFileSync(el.srcPath).toString("base64")}`;
        return `<video controls preload="metadata" playsinline${el.loop ? " loop" : ""}${el.muted ? " muted" : ""} src="${src}"></video><div class="video-print">${esc(videoLabel(el.src))}</div>`;
      }
      case "table": {
        const { color, fill, stroke } = f.colors;
        return tableHtml(el, { color: hex(color ), fill: hex(fill ), stroke: hex(stroke ) }, px);
      }
      case "shape": {
        const { fill, stroke } = f.colors;
        const sw = stroke === undefined ? 0 : el.strokeWidth;
        const paint = `fill="${fill === undefined ? "none" : hex(fill)}" stroke="${stroke === undefined ? "none" : hex(stroke)}" stroke-width="${sw}"`;
        const shape = el.shape === "rect"
          ? `<rect x="${sw / 2}" y="${sw / 2}" width="${w - sw}" height="${h - sw}" ${paint}/>`
          : `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${(w - sw) / 2}" ry="${(h - sw) / 2}" ${paint}/>`;
        return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${shape}</svg>`;
      }
      case "path":
      case "region": {
        // 点列はステージ座標なので、外接矩形の左上を原点に直す。viewBox は付けない（1 単位 = 1 px）。
        // 幅や高さが 0 の線や、縁にかかる線幅が切れないように overflow="visible" にする。
        // 大きさ 0 の svg は描かれない（水平・垂直な線）ので、CSS（baseCss）で最小 1 px にする。
        const points = el.points.map(([x, y]) => `${x - left},${y - top}`).join(" ");
        // 描き進みの途中（表示上限で一部だけ見える線）は、プレイヤーと同じ破線のずらしで draw の割合だけ見せる。
        const length = polylineLength(el.points);
        const draw = f.draw ?? 1;
        const dash = draw >= 1 ? "" : ` stroke-dasharray="${length} ${length}" stroke-dashoffset="${length * (1 - draw)}"${draw <= 0 ? ` visibility="hidden"` : ""}`;
        const shape = el.kind === "path"
          ? `<polyline points="${points}" fill="none" stroke="${hex(f.colors.stroke )}" stroke-width="${el.strokeWidth}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`
          : `<polygon points="${points}" fill="${hex(f.colors.color )}" fill-opacity="${el.fillOpacity}" stroke="${hex(f.colors.color )}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"/>`;
        return `<svg width="${w}" height="${h}" overflow="visible">${shape}</svg>`;
      }
    }
  };

  const elements = slide.elements.map((el) => {
    const f = initialFrame(el);
    const place = el.kind === "text" || el.kind === "math" ? placementStyle(el.textInset, el.textValign) : "";
    return `<div class="el ${el.kind}-box" id="${esc(el.id)}" style="${boxStyle(toTopLeftRect(f.rect, theme.stage), `z-index:${el.z};opacity:${f.opacity};${place}`)}">${body(el, f)}</div>`;
  });
  // ページ番号は文字設定の行間で枠の上から描く（枠の高さを行の高さにしない）。オフのスライド（白紙だけ）には節点を出さない。
  const pn = theme.pageNumber;
  const pnStyle = theme.textStyles.pageNumber;
  const pnPlace = placementStyle(pn.textInset ?? { x: 0, y: 0 }, pn.textValign ?? "top");
  const pageNumber = slide.pageNumber
    ? [`<div class="el page-number" style="${boxStyle(toTopLeftRect(anchoredRect(pn.anchor, pn.x, pn.y, pn.w, pn.h), theme.stage), `font-size:${px(pnStyle.sizePt)}px;font-weight:${pnStyle.weight};line-height:${pnStyle.lineHeight};color:${hex(pnStyle.color)};text-align:${pnStyle.align};${pnPlace}`)}">${esc(pageNumberLabel(deck.slides, index))}</div>`]
    : [];
  return `<section class="slide" id="${esc(slide.id)}" data-steps="${slide.stepCount}" lang="${deck.lang}" hidden>\n${[...elements, ...pageNumber].join("\n")}\n</section>`;
}

/**
 * 文章の中身の HTML。src/player/runtime.ts の setPlayerText と同じ DOM の形にする:
 * 箇条書きの行が無ければ改行を <br> にし、あれば行ごとの div（箇条書きの行は記号の span と本文の span）にする。
 * runs（色は hex に解決済み）があれば、書式の付く断片だけを <span class="run" style="…"> で包む（記号には色だけ）。
 * runs が無ければ今までと同じ出力になる。
 */
export function textHtml(text        , markers                   , runs                       )         {
  const lines = textPieceLines(text, markers, runs);
  const html = (pieces                      ) =>
    pieces.map((p) => (p.format === undefined ? esc(p.text) : `<span class="run" style="${pieceStyle(p.format)}">${esc(p.text)}</span>`)).join("");
  if (textShape(lines.map((l) => l.line)) === "plain") return lines.map((l) => html(l.body)).join("<br>");
  return lines.map(({ line: l, marker, body }) => {
    const inner = l.marker === undefined
      ? (l.text === "" ? "<br>" : html(body))
      : `<span class="marker">${html(marker)}</span><span class="item">${html(body)}</span>`;
    return `<div class="${lineClass(l)}">${inner}</div>`;
  }).join("");
}

/**
 * 文字の決まり（全役割で同じ。文章とページ番号に当てる）。禁則、行頭の約物だけの詰め、和欧間の空き、カーニング、等幅数字、
 * 段落の折り返しの調整、長い語だけの折り返し、ハイフネーションなし。約物の幅（全角のまま）と字間は変えない。
 * 未対応のブラウザでは指定が無視されるだけで、配置の計算はこれに頼らない。
 */
const TEXT_RULES = "line-break:strict;text-spacing-trim:trim-start;text-autospace:normal;font-kerning:normal;font-variant-numeric:tabular-nums;text-wrap:pretty;overflow-wrap:break-word;hyphens:manual";

/**
 * 舞台の CSS（舞台の寸法、背景、書体、文字の決まり、要素の箱）。ビルドした HTML とエディタの画面が使う。
 * 表のセルは文章と同じ文字の決まり（.text,.page-number の規則にセルを足す）。動画の印刷用の枠は図中の文字（figure）の大きさと色で、
 * 枠線は同じ色の 2 units。
 */
export function baseCss(theme       )         {
  const { width, height } = theme.stage;
  const gap = theme.bullet.gapPt * theme.stage.unitsPerPt;
  const table = theme.table ?? TABLE_DEFAULTS;
  const fig = theme.textStyles.figure;
  const figColor = theme.colors[fig.color].hex;
  return `
html,body{margin:0;height:100%;overflow:hidden;background:#000}
.stage{position:absolute;left:0;top:0;width:${width}px;height:${height}px;transform-origin:0 0;background:${theme.colors[theme.background].hex};overflow:hidden;font-family:"${theme.fonts.latin}","${theme.fonts.japanese}",sans-serif}
.slide{position:absolute;inset:0}
.slide[hidden]{display:none}
.el{position:absolute;box-sizing:border-box}
.el>img,.el>svg{display:block;width:100%;height:100%;object-fit:contain}
.path-box>svg,.region-box>svg{min-width:1px;min-height:1px}
.video-box>video{display:block;width:100%;height:100%;object-fit:contain}
.video-print{display:none;box-sizing:border-box;width:100%;height:100%;align-items:center;justify-content:center;text-align:center;border:2px solid ${figColor};color:${figColor};font-size:${fig.sizePt * theme.stage.unitsPerPt}px;font-weight:${fig.weight};line-height:${fig.lineHeight};overflow-wrap:break-word}
@media print{.video-box>video{display:none}.video-print{display:flex}}
.table-box>table{width:100%;table-layout:fixed;border-collapse:collapse}
.table-box th,.table-box td{border:${table.ruleWidth}px solid var(--table-stroke);padding:${table.cellPadding.y}px ${table.cellPadding.x}px;vertical-align:top;font-weight:inherit;white-space:normal;word-break:normal}
.table-box th{font-weight:${table.headerWeight};background:var(--table-fill)}
.text,.page-number,.table-box th,.table-box td{${TEXT_RULES}}
.text{white-space:normal;word-break:normal}
.text.role-title,.text.role-main{word-break:auto-phrase}
.text>.bullet{display:flex;text-align:left;text-align-last:left;word-break:auto-phrase}
.text>.bullet>.marker{flex:none;white-space:pre}
.text>.bullet>.item{flex:1 1 auto;min-width:0}
.text>.line+.bullet{margin-top:${gap}px}
`;
}

/** 舞台の部分。slides はスライドの section の並び（.stage の中身）、css は baseCss、notes は図の変換の記録。 */
                                                                           

/**
 * 舞台の部分（スライドの section の並び）を描く。renderDeck とエディタが共有する（描画を二重に実装しない）。
 * ipe は Ipe の図を画像にする関数で、既定は renderIpe。エディタは変換の結果を使い回す関数を渡す。
 */
export function renderStage(deck              , ipe                               = renderIpe)              {
  const notes           = [];
  const picture = (el                                       )          => {
    if (el.kind === "ipe") {
      const p = ipe(el.srcPath);
      notes.push(`ipe ${el.src}: ${p.mime === "image/svg+xml" ? "SVG" : "PNG（2 倍）"}`);
      return p;
    }
    return { mime: IMAGE_MIME[extname(el.srcPath)], data: readFileSync(el.srcPath) };
  };
  const slides = deck.slides.map((s, i) => renderSlide(s, i, deck, picture)).join("\n");
  return { slides, css: baseCss(deck.theme), notes };
}

/**
 * 単一の HTML に入れる、舞台の外の材料。katexCss は inlineKatexCss() の結果、player は playerScript() の結果、
 * fontCss は文字に要る分割片だけを data URI で持つ @font-face（src/render/fonts.ts の embeddedFontCss）。
 */
                                                                               

/**
 * 単一の HTML を組み立てる（純関数。ファイルを読まない）。stage は renderStage の結果。
 * renderDeck と Web 版の発表用 HTML の出力（src/web/export.ts）が共有する。Web 版は、バンドルを作るときにページへ入れた
 * KaTeX の CSS とプレイヤーの script を assets に渡す。
 */
export function deckHtml(deck              , stage             , assets            )         {
  return `<!doctype html>
<html lang="${deck.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(deck.title)}</title>
<style>${stage.css}</style>
<style>${assets.katexCss}</style>
<style data-font-css>${assets.fontCss}</style>
</head>
<body>
<div class="stage">
${stage.slides}
</div>
<script type="application/json" id="deck-data">${embedJson(playerData(deck))}</script>
<script type="module">
${assets.player}
</script>
</body>
</html>
`;
}

export function renderDeck(deck              )               {
  const stage = renderStage(deck);
  const slices = deckSlices(readFontManifest(), deck);
  const fontCss = embeddedFontCss(slices, (s) => readSlice(s).toString("base64"));
  const html = deckHtml(deck, stage, { katexCss: inlineKatexCss(), player: playerScript(), fontCss });
  return { html, notes: [...stage.notes, fontNote(slices, fontCss, html)] };
}

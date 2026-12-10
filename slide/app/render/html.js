// 継承を解決したデッキを、外部への参照を持たない単一の HTML にする。
// 舞台は 1920×1080 px の箱（1 pt = 2 px）で、プレイヤーがビューポートに合わせて拡大縮小する。
// 色は必ず theme のトークンから引く。文字は縮めない。フォントは埋め込まない（KaTeX の数式用フォントを除く）。
// 各要素の inline の style はステップ appearAt の静的な状態で、ステップごとの状態（frames）と遷移のプリセットは
// プレイヤー用データ（<script type="application/json" id="deck-data">）に埋め込み、プレイヤーがそれを当てはめる。
// 系列に結びついた path は、点列ではなく参照された系列の行を埋め込み、プレイヤーが同じ expandSeries で点列にする。
import { readFileSync } from "../web/shim/fs.js";
import { stripTypeScriptTypes } from "../web/shim/node.js";
import { extname } from "../web/shim/path.js";
                                                                                                                          
import { anchoredRect } from "../model/resolve.js";
import { polylineLength } from "../player/interp.js";
                                                                        
import { renderIpe,              } from "./ipe.js";
import { inlineKatexCss, renderMath } from "./math.js";
import { pageNumberLabel } from "./pageNumber.js";

                                                             

const IMAGE_MIME                                  = { ".svg": "image/svg+xml", ".png": "image/png" };

function esc(s        )         {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function boxStyle(r      , extra = "")         {
  return `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px;${extra}`;
}

function dataUri(p         )         {
  return `data:${p.mime};base64,${p.data.toString("base64")}`;
}

/** プレイヤーの script を作るファイル。この順に連結する（runtime.ts が series.ts と interp.ts の名前を使う）。 */
const PLAYER_SOURCES = ["../player/series.ts", "../player/interp.ts", "../player/runtime.ts"];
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
        const lastLine = el.align === "justify" ? "text-align-last:left;" : "";
        const style = `font-size:${px(el.sizePt)}px;line-height:${el.lineHeight};color:${hex(f.colors.color )};text-align:${el.align};${lastLine}`;
        return `<div class="text role-${el.role}" style="${style}">${esc(f.text ?? "").replace(/\n/g, "<br>")}</div>`;
      }
      case "math":
        return `<div class="math" style="font-size:${px(el.sizePt)}px;color:${hex(f.colors.color )}">${renderMath(el.tex, el.display)}</div>`;
      case "ipe":
      case "image":
        return `<img alt="" src="${dataUri(picture(el))}">`;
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
    return `<div class="el ${el.kind}-box" id="${esc(el.id)}" style="${boxStyle(f.rect, `z-index:${el.z};opacity:${f.opacity};`)}">${body(el, f)}</div>`;
  });
  const pn = theme.pageNumber;
  const pnStyle = theme.textStyles.pageNumber;
  const pageNumber = `<div class="el page-number" style="${boxStyle(anchoredRect(pn.anchor, pn.x, pn.y, pn.w, pn.h), `font-size:${px(pnStyle.sizePt)}px;line-height:${pn.h}px;color:${hex(pnStyle.color)};text-align:${pnStyle.align};`)}">${esc(pageNumberLabel(deck.slides, index))}</div>`;
  return `<section class="slide" id="${esc(slide.id)}" data-steps="${slide.stepCount}" hidden>\n${[...elements, pageNumber].join("\n")}\n</section>`;
}

/** 舞台の CSS（舞台の寸法、背景、フォント、要素の箱）。ビルドした HTML とエディタの画面が使う。 */
export function baseCss(theme       )         {
  const { width, height } = theme.stage;
  return `
html,body{margin:0;height:100%;overflow:hidden;background:#000}
.stage{position:absolute;left:0;top:0;width:${width}px;height:${height}px;transform-origin:0 0;background:${theme.colors[theme.background].hex};overflow:hidden;font-family:"${theme.fonts.latin}","${theme.fonts.japanese}",sans-serif}
.slide{position:absolute;inset:0}
.slide[hidden]{display:none}
.el{position:absolute;box-sizing:border-box}
.el>img,.el>svg{display:block;width:100%;height:100%;object-fit:contain}
.path-box>svg,.region-box>svg{min-width:1px;min-height:1px}
.text{white-space:normal;line-break:strict;word-break:normal;overflow-wrap:anywhere}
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
    return { mime: IMAGE_MIME[extname(el.srcPath).toLowerCase()], data: readFileSync(el.srcPath) };
  };
  const slides = deck.slides.map((s, i) => renderSlide(s, i, deck, picture)).join("\n");
  return { slides, css: baseCss(deck.theme), notes };
}

export function renderDeck(deck              )               {
  const { slides, css, notes } = renderStage(deck);
  const html = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(deck.title)}</title>
<style>${css}</style>
<style>${inlineKatexCss()}</style>
</head>
<body>
<div class="stage">
${slides}
</div>
<script type="application/json" id="deck-data">${embedJson(playerData(deck))}</script>
<script type="module">
${playerScript()}
</script>
</body>
</html>
`;
  return { html, notes };
}

// 同梱書体（vendor/fonts/）の分割片を選び、@font-face の CSS にする純関数（node: を import しない）。
// 手元版（build・L3・エディタの配信）と Web 版（バンドルと発表用 HTML の出力）が同じ関数を使い、同じ片と同じ組み立てにする。
// 編集時は全分割片を URL で配り、ブラウザが unicode-range に従って要る片だけを読む。
// 発表用 HTML には、その時点のデッキの文字に要る片だけを data URI で入れる（字単位の切り出しはしない）。
// 片の一覧は vendor/fonts/manifest.json（tools/fonts/build_slices.py が作る）で、file は vendor/fonts/ からの相対パス。
                                                                  
import { pageNumberLabel } from "./pageNumber.js";

/** 印刷用の枠に出す動画の文言（動画であることとファイル名）。描画（src/render/html.ts）と字の収集が同じ関数を使う。 */
export function videoLabel(src        )         {
  return `動画: ${src.slice(src.lastIndexOf("/") + 1)}`;
}

/** 実体の項目。file は vendor/fonts/ からの相対パス（static/…）、sha256 は 16 進の小文字。 */
                                                                                                                                       
/** 分割片の項目。file は web/…、source は切り出し元の実体の file、unicodeRange は CSS の unicode-range の値。 */
                                                            
                            
                     
                      
                                                               
  

/** 片の basename（配信と Web 版の同梱で使う名前）。manifest の中で互いに重ならない。 */
export function sliceBasename(slice                         )         {
  return slice.file.slice(slice.file.lastIndexOf("/") + 1);
}

/** unicode-range の値を、閉区間の並びにする。 */
export function parseUnicodeRange(range        )                     {
  return range.split(",").map((part) => {
    const [a, b] = part.replace(/^U\+/i, "").split("-");
    const lo = parseInt(a, 16);
    return [lo, b === undefined ? lo : parseInt(b, 16)];
  });
}

function covers(ranges                             , cp        )          {
  return ranges.some(([a, b]) => a <= cp && cp <= b);
}

/** 太さ → その太さで描く字（コードポイント）。 */
                                                      

/**
 * デッキが描く字を、役割の太さごとに集める。全 text 要素の全ステップの文章（太字の run の字は 500 でも）、表のセル（textStyles.table の太さ。見出しの行は
 * テーマの table の headerWeight）、動画の印刷用の枠の文言（figure の太さ）と、ページ番号を出すスライドのページ番号の文字。
 */
export function deckGlyphs(deck              )             {
  const out             = new Map();
  const add = (weight            , text        ) => {
    const set = out.get(weight) ?? new Set        ();
    out.set(weight, set);
    for (const ch of text) if (ch !== "\n") set.add(ch.codePointAt(0) );
  };
  deck.slides.forEach((slide, i) => {
    for (const el of slide.elements) {
      if (el.kind === "text") {
        for (const f of el.frames) {
          add(el.weight, f.text ?? "");
          // 太字の run の字は、役割の太さに加えて 500 の片でも描く。
          for (const r of f.runs ?? []) if (r.bold === true) add(500, (f.text ?? "").slice(r.start, r.end));
        }
      }
      if (el.kind === "table") el.rows.forEach((row, r) => add(el.header && r === 0 ? el.look.headerWeight : el.weight, row.join("")));
      if (el.kind === "video") add(deck.theme.textStyles.figure.weight, videoLabel(el.src));
    }
    if (slide.pageNumber) add(deck.theme.textStyles.pageNumber.weight, pageNumberLabel(deck.slides, i));
  });
  return out;
}

/**
 * 字を描くのに要る片を選ぶ。字と太さごとに families（CSS の書体の代替の順）を順に見て、その太さの片のうち
 * 範囲にその字を含む最初の片を選ぶ。どの片にも無い字は選ばない。並びは manifest の順。
 */
export function neededSlices(manifest              , families                   , glyphs            )              {
  const ranges = new Map(manifest.slices.map((s) => [s, parseUnicodeRange(s.unicodeRange)]));
  const chosen = new Set           ();
  for (const [weight, cps] of glyphs) {
    const candidates = families.flatMap((family) => manifest.slices.filter((s) => s.family === family && s.weight === weight));
    for (const cp of cps) {
      const hit = candidates.find((s) => covers(ranges.get(s) , cp));
      if (hit !== undefined) chosen.add(hit);
    }
  }
  return manifest.slices.filter((s) => chosen.has(s));
}

/** 片ごとに 1 つの @font-face。url は片の src に書く URL（相対パスか data URI）。 */
export function fontFaceCss(slices                      , url                              )         {
  return slices.map((s) =>
    `@font-face{font-family:"${s.family}";font-style:normal;font-weight:${s.weight};font-display:block;src:url(${url(s)}) format("woff2");unicode-range:${s.unicodeRange}}`,
  ).join("\n");
}

/** 編集時の CSS。全分割片を相対の URL（fonts/<basename>）で配る。手元版のエディタと Web 版のページが同じ文字列を使う。 */
export function editorFontCss(manifest              )         {
  return fontFaceCss(manifest.slices, (s) => `fonts/${sliceBasename(s)}`);
}

/** 発表用 HTML に入れる片を選ぶ（デッキの書体の代替の順で、文字に要る片だけ）。 */
export function deckSlices(manifest              , deck              )              {
  return neededSlices(manifest, [deck.theme.fonts.latin, deck.theme.fonts.japanese], deckGlyphs(deck));
}

/** 発表用 HTML の CSS。片のバイト列を base64 にした data URI で持つ。 */
export function embeddedFontCss(slices                      , base64                              )         {
  return fontFaceCss(slices, (s) => `data:font/woff2;base64,${base64(s)}`);
}

/** 発表用 HTML の大きさの記録（build・L3・Web 版の出力が同じ形で出す）。 */
export function fontNote(slices                      , fontCss        , html        )         {
  return `書体: 分割片 ${slices.length} 個、書体の分 ${new TextEncoder().encode(fontCss).length} バイト、HTML 全体 ${new TextEncoder().encode(html).length} バイト`;
}

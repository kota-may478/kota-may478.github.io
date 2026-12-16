// PDF の出力の書体の表（ブラウザ用。node: の import を持たない）。PDF に埋め込む書体は、出力のときにだけ、使うものだけを読む。
// 本文は同梱の静的書体（vendor/fonts/static/。Roboto と Noto Sans JP の 400・500）、数式は KaTeX の TTF（woff2 は PDFKit で描けない）。
// ascender と unitsPerEm は各ファイルの hhea と head の値（fonttools で読んだ実物の値）。基準線の式（pdf-list.ts の baselineOf）が使う。

/** 書体の 1 件。family は CSS の font-family の名前、file は配る名前（手元版は GET /pdf/<file>、Web 版は pdf-fonts/<file>）。 */
                                                                                                                                       

const f = (family        , weight                 , italic         , file        , ascender        , unitsPerEm = 1000)          =>
  ({ family, weight, italic, file, ascender, unitsPerEm });

/** 書体の表（静的書体 4 件と KaTeX の TTF 20 件）。 */
export const PDF_FONTS                     = [
  f("Roboto", 400, false, "Roboto-Regular.ttf", 1900, 2048),
  f("Roboto", 500, false, "Roboto-Medium.ttf", 1900, 2048),
  f("Noto Sans JP", 400, false, "NotoSansJP-Regular.otf", 1160),
  f("Noto Sans JP", 500, false, "NotoSansJP-Medium.otf", 1160),
  f("KaTeX_AMS", 400, false, "KaTeX_AMS-Regular.ttf", 1003),
  f("KaTeX_Caligraphic", 700, false, "KaTeX_Caligraphic-Bold.ttf", 840),
  f("KaTeX_Caligraphic", 400, false, "KaTeX_Caligraphic-Regular.ttf", 789),
  f("KaTeX_Fraktur", 700, false, "KaTeX_Fraktur-Bold.ttf", 741),
  f("KaTeX_Fraktur", 400, false, "KaTeX_Fraktur-Regular.ttf", 741),
  f("KaTeX_Main", 700, false, "KaTeX_Main-Bold.ttf", 951),
  f("KaTeX_Main", 700, true, "KaTeX_Main-BoldItalic.ttf", 761),
  f("KaTeX_Main", 400, true, "KaTeX_Main-Italic.ttf", 750),
  f("KaTeX_Main", 400, false, "KaTeX_Main-Regular.ttf", 903),
  f("KaTeX_Math", 700, true, "KaTeX_Math-BoldItalic.ttf", 725),
  f("KaTeX_Math", 400, true, "KaTeX_Math-Italic.ttf", 717),
  f("KaTeX_SansSerif", 700, false, "KaTeX_SansSerif-Bold.ttf", 750),
  f("KaTeX_SansSerif", 400, true, "KaTeX_SansSerif-Italic.ttf", 751),
  f("KaTeX_SansSerif", 400, false, "KaTeX_SansSerif-Regular.ttf", 750),
  f("KaTeX_Script", 400, false, "KaTeX_Script-Regular.ttf", 735),
  f("KaTeX_Size1", 400, false, "KaTeX_Size1-Regular.ttf", 850),
  f("KaTeX_Size2", 400, false, "KaTeX_Size2-Regular.ttf", 1360),
  f("KaTeX_Size3", 400, false, "KaTeX_Size3-Regular.ttf", 1450),
  f("KaTeX_Size4", 400, false, "KaTeX_Size4-Regular.ttf", 1750),
  f("KaTeX_Typewriter", 400, false, "KaTeX_Typewriter-Regular.ttf", 694),
];

/** 本文の書体の並び（数式の中の字が KaTeX の書体に無いとき、引き直す先）。 */
export const BODY_FAMILIES                    = ["Roboto", "Noto Sans JP"];

/**
 * CSS の書体の選び方に合わせて、family の中から weight と italic に合う書体を選ぶ（無ければ undefined）。
 * 太さは CSS の規則（400 以下は軽い方から、500 は 500 → 400、600 以上は重い方から）。斜体の実体が無ければ正体を返す（PDF の側で傾ける）。
 */
export function pickFont(family        , weight        , italic         )                                                      {
  const all = PDF_FONTS.filter((x) => x.family === family);
  if (all.length === 0) return undefined;
  const styled = all.filter((x) => x.italic === italic);
  const pool = styled.length > 0 ? styled : all;
  const order = (w        ) => (weight >= 600 ? (w >= weight ? w - weight : 10000 + (weight - w)) : w <= weight ? weight - w : 10000 + (w - weight));
  const font = [...pool].sort((a, b) => order(a.weight) - order(b.weight))[0];
  return { font, synthItalic: italic && !font.italic };
}

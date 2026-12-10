// KaTeX による数式の組版と、KaTeX の CSS・フォントのインライン化。
// 単一の HTML に収めるため、CSS の woff2 の参照を data URI に置き換え、woff と ttf の参照は落とす。
import { readFileSync } from "../web/shim/fs.js";
import { dirname, join } from "../web/shim/path.js";
import { fileURLToPath } from "../web/shim/node.js";
import katex from "../../vendor/katex.mjs";

export function renderMath(tex        , display         )         {
  return katex.renderToString(tex, { displayMode: display, output: "html", throwOnError: true });
}

export function inlineKatexCss()         {
  const cssPath = fileURLToPath(import.meta.resolve("katex/dist/katex.min.css"));
  const fontDir = join(dirname(cssPath), "fonts");
  return readFileSync(cssPath, "utf8")
    .replace(/,\s*url\(fonts\/[^)]+\.(?:woff|ttf)\)\s*format\("(?:woff|truetype)"\)/g, "")
    .replace(/url\(fonts\/([^)]+\.woff2)\)/g, (_, file        ) =>
      `url(data:font/woff2;base64,${readFileSync(join(fontDir, file)).toString("base64")})`,
    );
}

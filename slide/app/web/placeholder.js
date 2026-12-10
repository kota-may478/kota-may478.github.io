// Web 版で、Ipe の図の絵がまだ無いときの代わりの画像。2 種類ある:
//   pending  絵を作っている（隠した Ipe が図を開いて書き出すのを待っている）
//   failed   絵を作れない（XML として読めない、Ipe が開けない、など）。図のパスと理由を書く
// SVG の根に data-absm-placeholder="pending" | "failed" を置く（場面のスクリプトが、実物の絵と機械的に見分ける）。
// SVG は viewBox を持たず幅と高さが 100% なので、img（.el>img は箱いっぱい）の大きさに合わせて枠が伸び、文字の大きさは変わらない。
                                                
import { Bytes } from "./shim/fs.js";

                                                   

const escXml = (s        ) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** 枠に書く理由の長さの上限（文字数）。全文は図の状態の一覧で読める。 */
const REASON_LIMIT = 90;

const HEADINGS                                            = {
  pending: "Ipe の図を準備している…",
  failed: "Ipe の図を表示できない",
};
const COLORS                                                                                    = {
  pending: { fill: "#f4f5f7", stroke: "#8a93a3", text: "#4b5563" },
  failed: { fill: "#fdf0f0", stroke: "#b42318", text: "#8a1c12" },
};

/** 図の代わりの画像。label は図のパス（デッキからの相対パス）、reason は failed の理由。 */
export function figurePlaceholder(kind                 , label        , reason         )          {
  const c = COLORS[kind];
  const shortReason = reason === undefined ? undefined : reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT)}…` : reason;
  const lines = [HEADINGS[kind], label, ...(shortReason === undefined ? [] : [shortReason])];
  const tspans = lines.map((line, i) => `<tspan x="50%" dy="${i === 0 ? `${-0.7 * (lines.length - 1)}em` : "1.4em"}">${escXml(line)}</tspan>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" data-absm-placeholder="${kind}">
<rect width="100%" height="100%" fill="${c.fill}" stroke="${c.stroke}" stroke-width="6" stroke-dasharray="18 10"/>
<text x="50%" y="50%" text-anchor="middle" font-family="sans-serif" font-size="24" fill="${c.text}">${tspans}</text>
</svg>
`;
  // Picture の data は Buffer の型だが、描画（src/render/html.ts）が使うのは toString("base64") だけなので、同じものを持つ Bytes を渡す。
  return { mime: "image/svg+xml", data: new Bytes(new TextEncoder().encode(svg))                      };
}

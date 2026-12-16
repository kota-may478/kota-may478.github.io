// PDF の出力の測る段（ブラウザ用。node: の import を持たない）。測る層（print.ts）の各ページの .stage を根にして、
// 画面に配置済みの文字・枠・地色・SVG・絵を測り、描画リスト（pdf-list.ts の PdfList）にする。依存（PDFKit）も書体も読まない。
// 走査は一般の形（class 名で分岐しない）: 地色と枠線は rect、inline の <svg> の図形は座標から path、<img> は image か svg、文字は書記素 1 つずつ。
// 見えるかどうか（visibility・display）と切り取り（overflow）は .stage から下だけを数える（層そのものは visibility:hidden で幅 0）。
// 描く順は、スライドの直下の .el を算出された z-index の小さい順、同じなら DOM の順（舞台の CSS と同じ規則）。.el の中は DOM の順で、
// 中の z-index は到達しない（baseCss にも KaTeX の CSS にも .el の中の z-index は無く、算出値はすべて auto）。
// 要素の不透明度の下で塗られる範囲が重なりうる要素（pdf-list.ts の overlapping）は、その要素の op に透明のグループの印（group）を付ける。
// 描けないもの（::before・::after の字、反転、text-shadow、SVG でない Ipe 図、許す一覧に無い SVG の要素、自身の opacity を読めない SVG の図形、
// パターンの中で描く、自身の opacity と塗りと線を持つ SVG の図形、合成の太字、読めない絵）は名指しで断る。
// 見えないもの（display:none、不透明度 0 の部分木、visibility:hidden の要素自身、見えない擬似要素）では断らない。
// 絵は src ごとに 1 回だけ読み（状態が ok でなければ状態コードつきで断る）、そのバイト列を描画リストの pictures で描く段へ渡す。
                                                 
import { pickFont, PDF_FONTS } from "./pdf-fonts.js";
import { baselineOf, byZ, fitBox, glyphBounds, groupElement, multiply, ownOpacity, ownOpacityRefusal, parseColor, patternDrawn, SVG_ALLOWED_IPE, SVG_ALLOWED_PHOTO, svgDisallowed, uniqueRefusals, viewBoxMatrix, ZERO_WIDTH, zOf } from "./pdf-list.js";
                                                                                       

/** 絵を読んだ結果（読めたバイト列か、読めなかった HTTP の状態コード）。 */
                                                                               
/** pictures は src → 読んだ結果（同じ src は 1 回だけ読む）。 */
                                                                                                                                                                   

/** 層の全ページを測る。deck は押した時点の deck（要素の種類を id で引く）。 */
export async function measurePdf(layer             , deck         )                    {
  const pages            = [];
  const refusals               = [];
  const pictures = new Map                          ();
  for (const page of layer.querySelectorAll             ("[data-print-page]")) {
    const i = Number(page.dataset.printPage);
    const stage = page.querySelector             (":scope > .stage");
    const slideEl = stage?.querySelector             (":scope > .slide");
    if (stage === null || slideEl === null || slideEl === undefined) continue;
    const origin = stage.getBoundingClientRect();
    // 要素の id は複製の前に写した data-pdf-element（print.ts）から引き、種類は deck のその id の要素から引く。id の無い .el はページ番号。
    const raw = deck.slides[i]?.elements ?? [];
    const els = [...slideEl.querySelectorAll             (":scope > .el")].map((node) => {
      const id = node.dataset.pdfElement ?? "page-number";
      return { node, id, kind: raw.find((r) => r.id === id)?.kind ?? "page-number" };
    });
    const ops          = [];
    const stageCs = getComputedStyle(stage);
    const background = parseColor(stageCs.backgroundColor)?.color ?? "#ffffff";
    const stageClip = [{ x: 0, y: 0, w: origin.width, h: origin.height }];
    for (const e of byZ(els, (e) => zOf(getComputedStyle(e.node).zIndex))) {
      const ctx      = { slide: i + 1, element: e.id, kind: e.kind, ops, refusals, ox: origin.left, oy: origin.top, pictures };
      const start = ops.length;
      await walk(e.node, ctx, opacityOf(slideEl, stage), stageClip);
      // 要素の不透明度で塗られる範囲が重なりうる要素（overlapping）だけを、透明のグループにする（groupElement）。不透明度は .el までの積で、
      // walk が .el で掛けた値と同じ積。当たらない要素の op は今のまま。
      const mine = ops.slice(start);
      ops.splice(start, mine.length, ...groupElement(mine, opacityOf(e.node, stage)));
    }
    pages.push({ background, ops });
  }
  const unique = uniqueRefusals(refusals);
  if (unique.length > 0) return { ok: false, refusals: unique };
  // 描く段へ渡すのは、描画リストが使う src の読めたバイト列だけ（読めなかった src は上で断っている）。
  const bytes = new Map                    ();
  for (const [src, got] of pictures) {
    const f = await got;
    if (f.ok) bytes.set(src, f.bytes);
  }
  return { ok: true, list: { pages, pictures: bytes } };
}

/**
 * node から .stage の手前までの祖先（node を含む）の opacity の積。
 * .el より内側の opacity は到達しない（舞台の CSS の baseCss と KaTeX の CSS に opacity は無く、opacity を書くのは html.ts と runtime.ts の applyVisual の
 * .el だけ）ので、透明のグループの境目は .el に置く（内側に opacity が現れたら、その op の opacity に積として残る）。
 */
function opacityOf(node         , stage         )         {
  let o = 1;
  for (let n                 = node; n !== null && n !== stage; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
  return o;
}

const rel = (r         , ctx     )      => ({ x: r.left - ctx.ox, y: r.top - ctx.oy, w: r.width, h: r.height });
const refuse = (ctx     , what        )       => void ctx.refusals.push({ slide: ctx.slide, element: ctx.element, what });

/** node の下（node を含まない）に、visibility が visible の要素があるか（visibility:hidden の親の下で、子が見え直すことがある）。 */
const visibleBelow = (node         )          => [...node.querySelectorAll("*")].some((n) => getComputedStyle(n).visibility === "visible");

/**
 * 要素 1 つ（とその中身）を測る。opacity は祖先の積、clip は効いている切り取り。
 * 見えないもの（display:none、不透明度 0 の部分木、visibility:hidden の要素自身、見えない擬似要素）は、断りも描画もしない。
 * visibility:hidden の要素の部分木は捨てない（子が visibility:visible で見え直すので、子は今までどおり測って断る）。
 */
async function walk(node         , ctx     , parentOpacity        , clip       )                {
  const cs = getComputedStyle(node);
  if (cs.display === "none") return;
  const opacity = parentOpacity * Number(cs.opacity);
  if (opacity <= 0) return;
  const visible = cs.visibility === "visible";
  // transform は見え直す子にも効くので、要素自身が見えないときも、下に見える要素があれば見る。
  // 断るのは反転（行列式が負）だけ。反転は到達する（KaTeX の CSS の .reflectbox{transform:scaleX(-1)}。\reflectbox・\mathreflectbox・\mapsfrom が作る）。
  // 回転・拡大縮小・傾斜・matrix3d は到達しない: 舞台の CSS（src/render/html.ts の baseCss）と staticClone（thumbs.ts）→ applyStaticStep
  // （player/runtime.ts）は .el の中に transform を付けず、KaTeX の入口（src/render/math.ts の renderMath）は trust が既定の false、
  // throwOnError が true で、\rotatebox と \scalebox は未定義の命令として断られる（L2 の math-parse）。KaTeX の CSS の transform は .reflectbox だけ。
  if (cs.transform !== "none" && (visible || visibleBelow(node))) {
    const m = /matrix\(([^)]*)\)/.exec(cs.transform)?.[1].split(",").map(Number);
    if (m !== undefined && m[0] * m[3] - m[1] * m[2] < 0) refuse(ctx, "反転（transform）は PDF に描けない");
  }
  if (visible && cs.textShadow !== "none") refuse(ctx, "影（text-shadow）は PDF に描けない");
  for (const pseudo of ["::before", "::after"]) {
    const ps = getComputedStyle(node, pseudo);
    const content = ps.content;
    if (ps.display === "none" || ps.visibility !== "visible" || !(Number(ps.opacity) > 0)) continue;
    if (content !== "none" && content !== "normal" && content !== '""') refuse(ctx, `CSS が出す字（${pseudo}）は PDF に描けない`);
  }
  const box = rel(node.getBoundingClientRect(), ctx);
  if (node instanceof SVGSVGElement) return svgShapes(node, ctx, opacity, clip, box);
  if (node instanceof HTMLImageElement) return visible ? picture(node, cs, ctx, opacity, clip, box) : undefined;
  if (visible) boxPaint(cs, ctx, opacity, clip, box);
  // 切り取りは要素の外接矩形（border 箱）。CSS の overflow は padding 箱で切るが、枠線と overflow を併せ持つ節点（KaTeX の .katex-stretchy に
  // .fbox・.fcolorbox・.katex-sout・.angl が重なる \boxed・\fcolorbox・\sout・\angl）は子孫を持たないので、箱の違いは描画に効かない（到達しない）。
  // 舞台の枠線（表のセル、動画の .video-print）は overflow:visible。子孫を持つ枠線つきの切り取りが現れたら、padding 箱で切る。
  const inner = cs.overflowX !== "visible" || cs.overflowY !== "visible" ? [...clip, box] : clip;
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) glyphs(child        , cs, ctx, opacity, inner);
    else if (child instanceof Element) await walk(child, ctx, opacity, inner);
  }
}

/**
 * 地色と枠線（4 辺を、それぞれの太さの塗りの矩形にする）。
 * 角の丸み（border-radius）・box-shadow・背景の絵やグラデーション（background-image）は読まない。どれも到達しない: 舞台の CSS（src/render/html.ts の
 * baseCss）にも KaTeX の CSS にも無い（page.ts の .ed-frame>.stage の角丸は編集画面だけで、測る層の .ed-print-page>.stage には当たらない）。
 * 文字の装飾（text-decoration）も到達しない: runs は bold・italic・color だけで、KaTeX の \underline・\overline・\sout は border-bottom の枠線
 * （ここで描く）、\cancel 系は SVG の line（svgShapes で描く）。
 */
function boxPaint(cs                     , ctx     , opacity        , clip       , box     )       {
  const common = { opacity, clip, slide: ctx.slide, element: ctx.element };
  const bg = parseColor(cs.backgroundColor);
  if (bg !== undefined && box.w > 0 && box.h > 0) ctx.ops.push({ ...common, kind: "rect", box, fill: bg, bounds: box });
  const collapsed = cs.borderCollapse === "collapse" && cs.display === "table-cell";
  const side = (name                                     ) => {
    const width = parseFloat(cs.getPropertyValue(`border-${name.toLowerCase()}-width`));
    const style = cs.getPropertyValue(`border-${name.toLowerCase()}-style`);
    const color = parseColor(cs.getPropertyValue(`border-${name.toLowerCase()}-color`));
    if (!(width > 0) || style === "none" || style === "hidden" || color === undefined) return;
    if (style !== "solid") refuse(ctx, `枠線の形（${style}）は PDF に描けない`);
    // 重ねた枠線（border-collapse:collapse のセル）は、隣のセルと共有する線が箱の辺を中心に置かれる（箱は線の半分を含む）。
    const c = collapsed ? width / 2 : 0;
    const b = name === "Top" ? { x: box.x - c, y: box.y - c, w: box.w + 2 * c, h: width }
      : name === "Bottom" ? { x: box.x - c, y: box.y + box.h - width + c, w: box.w + 2 * c, h: width }
      : name === "Left" ? { x: box.x - c, y: box.y - c, w: width, h: box.h + 2 * c }
      : { x: box.x + box.w - width + c, y: box.y - c, w: width, h: box.h + 2 * c };
    ctx.ops.push({ ...common, kind: "rect", box: b, fill: color, bounds: b });
  };
  side("Top"); side("Right"); side("Bottom"); side("Left");
}

/** 書体の並び（算出値の font-family を分けて引用符を外す）。 */
const familiesOf = (value        )           => value.split(",").map((s) => s.trim().replace(/^["']|["']$/g, "")).filter((s) => s !== "");
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** 文字の節点を、書記素 1 つずつ測って glyph にする（幅ゼロの字は落とし、空白は文字として置く。透明な字は描かない）。 */
function glyphs(text      , cs                     , ctx     , opacity        , clip       )       {
  if (cs.visibility !== "visible") return;
  const paint = parseColor(cs.color);
  if (paint === undefined) return;
  const families = familiesOf(cs.fontFamily);
  const primary = families.find((f) => PDF_FONTS.some((x) => x.family === f));
  const size = parseFloat(cs.fontSize);
  const weight = Number(cs.fontWeight) || 400;
  const italic = cs.fontStyle !== "normal";
  if (primary === undefined) return refuse(ctx, `書体 ${families.join(", ")} は PDF に入れられない`);
  const main = pickFont(primary, weight, italic);
  if (main === undefined) return;
  if (weight >= 600 && main.font.weight < 600) refuse(ctx, `合成の太字（${primary} の ${weight}）は PDF に描けない`);
  const range = text.ownerDocument.createRange();
  const value = text.data;
  for (const { segment, index } of segmenter.segment(value)) {
    if (ZERO_WIDTH.test(segment)) continue;
    range.setStart(text, index);
    range.setEnd(text, index + segment.length);
    const r = [...range.getClientRects()].find((x) => x.width > 0);
    if (r === undefined) continue;
    const b = rel(r, ctx);
    ctx.ops.push({
      opacity: opacity * paint.opacity, clip, slide: ctx.slide, element: ctx.element, kind: "glyph",
      families, weight, italic, size, x: b.x, baseline: baselineOf(b.y, size, main.font.ascender, main.font.unitsPerEm), advance: b.w,
      text: /^\s+$/.test(segment) ? " " : segment, color: paint.color, tnum: cs.fontVariantNumeric.includes("tabular-nums"), bounds: glyphBounds(b),
    });
  }
}

/** SVG の図形の要素 → path の d（座標はその要素の座標系）。対応しない要素は undefined。 */
function shapeD(el            )                     {
  if (el instanceof SVGPathElement) return el.getAttribute("d") ?? "";
  if (el instanceof SVGRectElement) {
    const [x, y, w, h] = [el.x, el.y, el.width, el.height].map((a) => a.baseVal.value);
    return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
  }
  if (el instanceof SVGEllipseElement || el instanceof SVGCircleElement) {
    const cx = el.cx.baseVal.value;
    const cy = el.cy.baseVal.value;
    const rx = el instanceof SVGEllipseElement ? el.rx.baseVal.value : el.r.baseVal.value;
    const ry = el instanceof SVGEllipseElement ? el.ry.baseVal.value : el.r.baseVal.value;
    return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
  }
  if (el instanceof SVGLineElement) return `M${el.x1.baseVal.value} ${el.y1.baseVal.value}L${el.x2.baseVal.value} ${el.y2.baseVal.value}`;
  if (el instanceof SVGPolylineElement || el instanceof SVGPolygonElement) {
    const pts = [...el.points].map((p) => `${p.x} ${p.y}`);
    return pts.length === 0 ? "" : `M${pts.join("L")}${el instanceof SVGPolygonElement ? "Z" : ""}`;
  }
  return undefined;
}

/** 要素の transform 属性の行列（無ければ単位行列）。 */
function ownMatrix(el         )           {
  const t = el instanceof SVGGraphicsElement ? el.transform.baseVal.consolidate() : null;
  if (t === null) return [1, 0, 0, 1, 0, 0];
  const m = t.matrix;
  return [m.a, m.b, m.c, m.d, m.e, m.f];
}

/**
 * inline の SVG（舞台の図形・線・領域、数式の根号や大きい括弧）の図形を、座標から path にする。viewBox の換算と切り取りはここで行う。
 * 塗りと線の色は parseColor（rgb()・rgba()・#hex）で読む。単色でない塗り（url(#…) のグラデーション、color(srgb …)）は到達しない: 色はテーマの
 * トークンだけ（theme の hex は ^#[0-9A-Fa-f]{6}$）で、KaTeX の SVG は fill:currentColor、KaTeX の \color・\textcolor の算出値も rgb()。
 */
function svgShapes(svg               , ctx     , opacity        , clip       , box     )       {
  const cs = getComputedStyle(svg);
  const vb = svg.getAttribute("viewBox") === null ? undefined : svg.viewBox.baseVal;
  const base = vb === undefined ? [1, 0, 0, 1, box.x, box.y] : viewBoxMatrix(box, { x: vb.x, y: vb.y, w: vb.width, h: vb.height }, svg.getAttribute("preserveAspectRatio") ?? "");
  const inner = cs.overflowX !== "visible" || cs.overflowY !== "visible" ? [...clip, box] : clip;
  const visit = (el         , matrix          , parentOpacity        )       => {
    const name = el.localName;
    if (["title", "desc", "defs"].includes(name)) return;
    const ecs = getComputedStyle(el);
    if (ecs.display === "none") return;
    const o = parentOpacity * Number(ecs.opacity);
    // 不透明度 0 の部分木と、見えない（visibility が visible でない）図形は、断りも描画もしない（g の下の子は見え直すことがあるので、g は捨てない）。
    if (o <= 0) return;
    const m = multiply(matrix, ownMatrix(el));
    if (name === "g") return void [...el.children].forEach((c) => visit(c, m, o));
    if (ecs.visibility !== "visible") return;
    const d = el instanceof SVGElement ? shapeD(el) : undefined;
    if (d === undefined) return refuse(ctx, `SVG の要素 ${name} は PDF に描けない`);
    if (d === "") return;
    const fill = ecs.fill === "none" ? undefined : parseColor(ecs.fill);
    const strokePaint = ecs.stroke === "none" ? undefined : parseColor(ecs.stroke);
    const width = parseFloat(ecs.strokeWidth);
    const stroke                     = strokePaint === undefined || !(width > 0) ? undefined
      : { color: strokePaint.color, opacity: strokePaint.opacity * Number(ecs.strokeOpacity), width, cap: ecs.strokeLinecap, join: ecs.strokeLinejoin };
    const dashArray = ecs.strokeDasharray === "none" ? [] : ecs.strokeDasharray.split(/[\s,]+/).map(parseFloat).filter((v) => Number.isFinite(v));
    if (fill === undefined && stroke === undefined) return;
    ctx.ops.push({
      opacity: o, clip: inner, slide: ctx.slide, element: ctx.element, kind: "path", d, matrix: m, bounds: pathBounds(el                      , m, stroke, ecs),
      ...(fill === undefined ? {} : { fill: { color: fill.color, opacity: fill.opacity * Number(ecs.fillOpacity) } }),
      ...(stroke === undefined ? {} : { stroke }),
      ...(dashArray.length > 0 && stroke !== undefined ? { dash: { array: dashArray, offset: parseFloat(ecs.strokeDashoffset) || 0 } } : {}),
      ...(ecs.fillRule === "evenodd" ? { evenOdd: true } : {}),
    });
  };
  [...svg.children].forEach((c) => visit(c, base, opacity));
}

/**
 * path の塗られる範囲の外接矩形（units。重なりの判定だけに使う）。図形の外接矩形は Chrome の getBBox（図形の座標系。自身の transform の前）で測り、
 * 線があれば、線が図形の外へ出る分（線の太さの半分に、端が square なら √2、角が miter なら stroke-miterlimit を掛けた値。どちらでもなければ 1）を
 * 図形の座標系で四方へ足してから、4 つの角を m で舞台へ写した外接矩形にする（破線の切れ目は引かない。広く取る側）。
 */
function pathBounds(el                    , m          , stroke                    , ecs                     )      {
  const bb = el.getBBox();
  const out = stroke === undefined ? 0 : (stroke.width / 2) * Math.max(stroke.cap === "square" ? Math.SQRT2 : 1, stroke.join === "miter" ? parseFloat(ecs.strokeMiterlimit) || 4 : 1);
  const [a, b, c, d, e, f] = m;
  const xs           = [];
  const ys           = [];
  for (const [x, y] of [[bb.x - out, bb.y - out], [bb.x + bb.width + out, bb.y - out], [bb.x - out, bb.y + bb.height + out], [bb.x + bb.width + out, bb.y + bb.height + out]]) {
    xs.push(a * x + c * y + e);
    ys.push(b * x + d * y + f);
  }
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

/** バイト列の形（png・jpg・webp・svg。分からなければ undefined）。 */
export function pictureType(bytes            )                                             {
  const at = (i        ) => bytes[i];
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return "png";
  if (at(0) === 0xff && at(1) === 0xd8) return "jpg";
  const head = new TextDecoder().decode(bytes.subarray(0, 512));
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "webp";
  return /<svg[\s>]/.test(new TextDecoder().decode(bytes.subarray(0, 4096))) ? "svg" : undefined;
}

/** 絵を読む（res.ok でなければ状態コードを返す）。同じ src は 1 回だけ読み、読んだバイト列を描く段へ渡す。 */
function fetchPicture(ctx     , src        )                   {
  let got = ctx.pictures.get(src);
  if (got === undefined) {
    got = fetch(src).then(async (res)                   => (res.ok ? { ok: true, bytes: new Uint8Array(await res.arrayBuffer()) } : { ok: false, status: res.status }));
    ctx.pictures.set(src, got);
  }
  return got;
}

/**
 * <img>（Ipe 図と写真）。Ipe 図は SVG のときだけ描き、SVG は許す一覧（Ipe 図は SVG_ALLOWED_IPE、写真は SVG_ALLOWED_PHOTO）の要素だけを描く。
 * 置き方は object-fit のとおり。絵を読めない（HTTP の状態が ok でない）ときは、状態コードつきで断る。
 */
async function picture(img                  , cs                     , ctx     , opacity        , clip       , box     )                {
  const src = img.currentSrc || img.src;
  const got = await fetchPicture(ctx, src);
  if (!got.ok) return refuse(ctx, `絵を読めない（HTTP ${got.status}）`);
  const bytes = got.bytes;
  const type = pictureType(bytes);
  const common = { opacity, clip: [...clip, box], slide: ctx.slide, element: ctx.element };
  const view = fitBox(box, img.naturalWidth, img.naturalHeight, cs.objectFit);
  if (ctx.kind === "ipe" && type !== "svg") return refuse(ctx, `Ipe 図の絵が SVG でない（${type ?? "形が分からない"}）。絵として貼らない`);
  if (type === undefined) return refuse(ctx, "絵の形が分からない");
  if (type === "svg") {
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), "image/svg+xml");
    const names = [...doc.querySelectorAll("*")].map((n) => n.localName);
    const bad = svgDisallowed(names, ctx.kind === "ipe" ? SVG_ALLOWED_IPE : SVG_ALLOWED_PHOTO);
    if (bad.length > 0) return refuse(ctx, `SVG の要素 ${bad.join(", ")} は PDF に描けない`);
    // 図形自身の opacity を読めない図形と、パターンの中で描く塗りと線の両方を持つ図形（描く段の svgForPdf と同じ判定 ownOpacity）は名指しで断る。
    const all = [doc.documentElement, ...doc.querySelectorAll("*")];
    const inPattern = patternDrawn(all);
    const odd = all.flatMap((n) => {
      const own = ownOpacity(n, inPattern.has(n));
      return own.do === "refuse" ? [ownOpacityRefusal(n.localName, own.value, own.pattern)] : [];
    });
    if (odd.length > 0) return odd.forEach((what) => refuse(ctx, what));
    ctx.ops.push({ ...common, kind: "svg", src, box, view, label: ctx.element });
    return;
  }
  ctx.ops.push({ ...common, kind: "image", src, box, view });
}

// PDF の出力の描画リスト（測る側 pdf-measure.ts が作り、描く側 pdf-draw.ts が描く）の型と純関数（ブラウザ用。node: の import を持たない）。
// 座標はすべて舞台の units（1920×1080）。描くときに 1pt = 2 units で 960×540pt へ写す（unitsToPt）。
// 断り（PdfRefusal）は、黙って落とさずに名指しで出力を断る理由。slide は 1 始まり、element は deck の要素の id（ページ番号は page-number）。

/** 舞台の units の矩形。 */
                                                                 
/** 塗り（色は #rrggbb、opacity は塗りの不透明度）。 */
                                                       
/** 線（色・太さ（線の座標系の値）・不透明度・端と角）。 */
                                                                          
/** 破線（線の座標系の長さの並びとずらし）。 */
                                                       
/**
 * 描画の 1 件の共通部分。opacity は祖先の opacity の積、clip は効いている切り取りの矩形（全部の共通部分が見える）。
 * bounds は rect・path・glyph の塗られる範囲の外接矩形（切り取りの前。glyph は glyphBounds で格子の丸めを戻した矩形）で、重なりの判定（overlapping）だけに使い、描く座標には使わない。
 * group は、要素の不透明度で塗られる範囲が重なりうる要素（overlapping）の op にだけ付く、透明のグループの不透明度（.el までの opacity の積）。
 * group を持つ op の opacity は .el より内側の積で、描く段は同じ要素の続いた op を 1 つの透明のグループに描いてから group の不透明度で置く。
 */
                                                                                                                    
                              
                                           
                                                                                                                
                                                                                                                                                                                  
                                                       
                                                                      
/** 1 ページ（1 スライドの最終ステップ）。ops は描く順。 */
                                                           
/**
 * 描画リスト。pictures は測る段が src ごとに 1 回だけ読んだ絵のバイト列（image と svg の op の src → バイト列）。
 * 描く段は絵を取り直さず、測る段が形と許す一覧を確かめたのと同じバイト列で描く（同じ Uint8Array を参照で渡し、複製しない）。
 */
                                                                                      
                                                                          
                                                                                           
                                                                                            

/** 舞台の units → PDF のポイント（1pt = 2 units）。 */
export const UNITS_PER_PT = 2;
export const unitsToPt = (v        )         => v / UNITS_PER_PT;
/** PDF の 1 ページの大きさ（ポイント）。 */
export const PAGE_PT                            = [960, 540];

/** Ipe 図に許す SVG の要素（手元版の iperender と Web 版の export_svg の 2 通りが使う要素）。広げない。 */
export const SVG_ALLOWED_IPE                    = ["svg", "defs", "g", "path", "use", "clipPath"];

/**
 * SVG の写真に許す SVG の要素。Ipe 図の 6 要素に、svg-to-pdfkit が位置・色・線を元のとおりに描くことを、要素ごとに Chrome の絵と
 * pdf.js で描いた絵の画素と描画の命令で確かめた要素だけを足す（図形 6 つ、グラデーションとその stop、パターン、symbol、何も描かない title と desc）。
 * ここに無い要素は名指しで断る。試して入れなかったもの: text と tspan（書体が黙って Helvetica に置き換わり、和文の字が落ちる）、
 * image（小さな絵を大きく伸ばすと Chrome は滑らかに、pdf.js は粗く描く）、marker（orient="auto-start-reverse" を黙って無視する）、
 * mask（mask-type="alpha" で中身を黙って落とす）、filter（黙って無視する）、style（一部のセレクタを黙って無視する）、
 * a（画面に無いリンクを PDF に足す）、switch と foreignObject（何も描かない）。script などの危ない要素は入れない。
 */
export const SVG_ALLOWED_PHOTO                    = [
  ...SVG_ALLOWED_IPE, "rect", "circle", "ellipse", "line", "polyline", "polygon", "linearGradient", "radialGradient", "stop", "pattern", "symbol", "title", "desc",
];

/** 字の位置で落とす幅ゼロの字。 */
export const ZERO_WIDTH = /^[​‌‍⁠﻿]+$/;

/** 送り幅の合いの許容差（units）。数式の中の字を本文の書体で引き直したときに使う。 */
export const ADVANCE_TOLERANCE = 0.5;

/** Chrome の合成の斜体の傾き（Skia の偽の斜体: 横へ 1/4 ずらす。約 14.04°）。 */
export const SYNTH_ITALIC_SKEW = 0.25;

/**
 * 基準線（units）: 字の箱の top + round(ascender / unitsPerEm × font-size)。ascender は算出された書体の並びの最初に読めた書体（主書体）の値。
 * 実際に字を描く書体が代わりの書体になる形（数式の中の和文を OS の書体が描く、など）でも、実 Chrome の基準線との差は 0（20〜77px で測った）なので、
 * 字ごとの書体の指標には切り替えない（許容差は 0.5 units）。
 */
export function baselineOf(top        , size        , ascender        , unitsPerEm        )         {
  return top + Math.round((ascender / unitsPerEm) * size);
}

/** 安定な並べ替え: z の小さい順、同じなら元の順（舞台の CSS と同じ規則）。z が数でなければ（auto）0。 */
export function byZ   (items              , z                     )      {
  return items.map((item, i) => ({ item, i, z: Number.isFinite(z(item)) ? z(item) : 0 })).sort((a, b) => a.z - b.z || a.i - b.i).map((x) => x.item);
}

/** 算出された z-index の文字列 → 数（auto は 0）。 */
export const zOf = (value        )         => (value === "auto" || value === "" ? 0 : Number(value) || 0);

/** viewBox を持つ SVG の座標 → 舞台の units の行列（[a, b, c, d, e, f]）。box は SVG の箱（units）。preserveAspectRatio の既定は xMidYMid meet。 */
export function viewBoxMatrix(box     , vb     , par        )           {
  const words = par.trim().split(/\s+/).filter((w) => w !== "" && w !== "defer");
  const [align = "xMidYMid", mode = "meet"] = words;
  if (vb.w <= 0 || vb.h <= 0) return [1, 0, 0, 1, box.x, box.y];
  let sx = box.w / vb.w;
  let sy = box.h / vb.h;
  if (align !== "none") {
    const s = mode === "slice" ? Math.max(sx, sy) : Math.min(sx, sy);
    sx = s;
    sy = s;
  }
  const ax = align.includes("xMid") ? 0.5 : align.includes("xMax") ? 1 : 0;
  const ay = align.includes("YMid") ? 0.5 : align.includes("YMax") ? 1 : 0;
  const tx = box.x + (box.w - vb.w * sx) * (align === "none" ? 0 : ax) - vb.x * sx;
  const ty = box.y + (box.h - vb.h * sy) * (align === "none" ? 0 : ay) - vb.y * sy;
  return [sx, 0, 0, sy, tx, ty];
}

/** 行列の積（m の後に n。点は n(m(p))）。 */
export function multiply(n          , m          )           {
  const [a1, b1, c1, d1, e1, f1] = n;
  const [a2, b2, c2, d2, e2, f2] = m;
  return [a1 * a2 + c1 * b2, b1 * a2 + d1 * b2, a1 * c2 + c1 * d2, b1 * c2 + d1 * d2, a1 * e2 + c1 * f2 + e1, b1 * e2 + d1 * f2 + f1];
}

/** 矩形の共通部分（無ければ幅か高さが 0 以下）。 */
export function intersect(boxes                )                  {
  if (boxes.length === 0) return undefined;
  const x0 = Math.max(...boxes.map((b) => b.x));
  const y0 = Math.max(...boxes.map((b) => b.y));
  const x1 = Math.min(...boxes.map((b) => b.x + b.w));
  const y1 = Math.min(...boxes.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/**
 * object-fit（contain・cover・fill・none・scale-down）で、中身の大きさ nw×nh を箱に置いた矩形（位置は中央）。
 * object-position は読まない。中央以外は到達しない: 舞台の CSS（src/render/html.ts の baseCss の .el>img・.el>svg・.video-box>video）は
 * object-fit:contain だけを書き、スキーマにも項目が無い（算出値はすべて 50% 50%）。
 */
export function fitBox(box     , nw        , nh        , fit        )      {
  if (fit === "fill" || nw <= 0 || nh <= 0) return box;
  const contain = Math.min(box.w / nw, box.h / nh);
  const s = fit === "cover" ? Math.max(box.w / nw, box.h / nh) : fit === "none" ? 1 : fit === "scale-down" ? Math.min(1, contain) : contain;
  const w = nw * s;
  const h = nh * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/**
 * PNG の eXIf の塊の向き（EXIF の Orientation、1〜8）。塊が無い・読めないときは 1。
 * Chrome は PNG の eXIf の向きを当てて表示する（naturalWidth と naturalHeight も向きを当てた値）が、PDFKit は PNG の向きを読まない。
 * 描く段（pdf-draw.ts）はこの値を PDFKit の画像に渡し、JPEG と同じ PDFKit の変換で向きを当てる（元のバイト列はそのまま 1 回だけ書く）。
 */
export function pngOrientation(bytes            )         {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (at        ) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  for (let at = 8; at + 8 <= bytes.length; ) {
    const len = view.getUint32(at);
    const type = tag(at + 4);
    if (type === "IDAT" || type === "IEND") return 1;
    if (type === "eXIf" && at + 8 + len <= bytes.length) {
      const t = at + 8;
      const little = tag(t).startsWith("II");
      const u16 = (o        ) => view.getUint16(t + o, little);
      const u32 = (o        ) => view.getUint32(t + o, little);
      if (t + 8 > bytes.length) return 1;
      const ifd = u32(4);
      if (t + ifd + 2 > at + 8 + len) return 1;
      const n = u16(ifd);
      for (let i = 0; i < n && t + ifd + 2 + i * 12 + 12 <= at + 8 + len; i += 1) {
        const e = ifd + 2 + i * 12;
        if (u16(e) === 0x0112) {
          const o = u16(e + 8);
          return o >= 1 && o <= 8 ? o : 1;
        }
      }
      return 1;
    }
    at += 12 + len;
  }
  return 1;
}

/** CSS の色（rgb() / rgba() / #hex）→ #rrggbb と不透明度。読めない・透明なら undefined。 */
export function parseColor(value        )                    {
  const v = value.trim();
  const hex = /^#([0-9a-f]{6})$/i.exec(v);
  if (hex !== null) return { color: `#${hex[1].toLowerCase()}`, opacity: 1 };
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (m === null) return undefined;
  const alpha = m[4] === undefined ? 1 : m[4].endsWith("%") ? Number(m[4].slice(0, -1)) / 100 : Number(m[4]);
  if (!(alpha > 0)) return undefined;
  const h = (s        ) => Math.max(0, Math.min(255, Math.round(Number(s)))).toString(16).padStart(2, "0");
  return { color: `#${h(m[1])}${h(m[2])}${h(m[3])}`, opacity: alpha };
}

/**
 * 字の判定用の外接矩形（overlapping だけに使い、描く座標には使わない）。r は書記素 1 つの Range の矩形（units）。
 * Chrome は Range の矩形の辺を LayoutUnit（1/64 CSS px）の格子に置くので、隣り合う字の矩形が送りの境目で 1/64 px だけ交わる
 * （impl24ur の実測。48px の「半」8〜56.015625 と「透」56〜104.015625。Roboto・Noto Sans JP の 400・500、12〜96px、端数の位置、
 * 倍率 1・1.5・2 の 1932 組で、交わりの幅は最大 0.015625。CSS の zoom 2 では交わりが次の字の左の辺の側に出た）。
 * そこで左右の辺をそれぞれ半格子（1/128 px）ずつ内へ戻し、この丸めの交わりを辺で接する形（幅 0）にする。上下の辺には丸めの交わりが
 * 無かった（行をまたぐ交わりは行の送りが内容の高さより狭い実際の交わりだけ）ので戻さない。測る層の舞台は 1920×1080 CSS px で変換が無く、units は CSS px と同じ。
 * 限界: 字どうしが 1/64 px 以下だけ重なる置き方は重なりとして見ない。
 */
export function glyphBounds(r     )      {
  const d = 1 / 128;
  return { x: r.x + d, y: r.y, w: Math.max(0, r.w - 2 * d), h: r.h };
}

/** 塗るか（無い塗り・線と、不透明度 0 の塗り・線は塗らない）。 */
const paints = (p                   )          => p !== undefined && p.opacity > 0;

/**
 * 重なりの判定に入る、op の塗られる範囲（切り取りの後の外接矩形）。判定に入らない op は undefined:
 * rect・path・glyph 以外（SVG の絵と写真）、bounds の無い op、空白だけの字、塗りも線も塗らない path、不透明度 0 の op、切り取りで空になる op。
 */
function paintedBox(op       )                  {
  if (op.kind !== "rect" && op.kind !== "path" && op.kind !== "glyph") return undefined;
  if (op.bounds === undefined || !(op.opacity > 0)) return undefined;
  if (op.kind === "glyph" && op.text.trim() === "") return undefined;
  if (op.kind === "path" && !paints(op.fill) && !paints(op.stroke)) return undefined;
  if (op.kind === "rect" && !paints(op.fill)) return undefined;
  const b = intersect([...op.clip, op.bounds]) ;
  return b.w > 0 && b.h > 0 ? b : undefined;
}

/**
 * 要素の不透明度 opacity（.el までの opacity の積）の下で、同じ要素の op（ops）の塗られる範囲が重なりうるか。
 * 画面は要素を 1 つのグループとして透かすが、op ごとに不透明度を掛けると重なる所の色が違うので、当たる要素は描く段が透明のグループで描く。
 * 当たるのは opacity が 1 未満で、(i) 塗りと線の両方を塗る path が 1 件ある、または (ii) 塗られる範囲（paintedBox）の 2 件が正の面積で交わる
 * （辺で接するだけは当たらない）とき。命令の件数や要素の種類では決めない（字どうしが交わらないふつうの文字要素は当たらない）。
 * 外接矩形は塗られる形より広いことがあるので、墨が重ならない要素が当たることはある（グループで描くので色は画面と同じ）。
 */
export function overlapping(ops                  , opacity        )          {
  if (!(opacity < 1)) return false;
  const seen        = [];
  for (const op of ops) {
    const b = paintedBox(op);
    if (b === undefined) continue;
    if (op.kind === "path" && paints(op.fill) && paints(op.stroke)) return true;
    if (seen.some((s) => { const x = intersect([s, b]) ; return x.w > 0 && x.h > 0; })) return true;
    seen.push(b);
  }
  return false;
}

/**
 * 要素 1 つの op（ops。描く順）を、要素の不透明度 own（.el までの opacity の積）の下で重なりうる（overlapping）なら、透明のグループの op にする:
 * opacity は .el より内側の積（own で割る）にし、group に own を付ける。当たらなければ ops をそのまま返す（今の命令列のまま）。
 */
export function groupElement(ops         , own        )          {
  return overlapping(ops, own) ? ops.map((op) => ({ ...op, opacity: op.opacity / own, group: own })) : ops;
}

/**
 * 描く順の op を、描く単位の [始め, 終わり) に分ける: group の付いた同じ要素の続いた op は 1 つの透明のグループ、ほかは 1 件ずつ。
 * 要素の id はスライドの中で重複しない（L1 の duplicate-id）ので、続いた同じ id は同じ要素の op。
 */
export function groupRuns(ops                  )                     {
  const out                     = [];
  for (let i = 0; i < ops.length;) {
    let j = i + 1;
    if (ops[i].group !== undefined) while (j < ops.length && ops[j].group !== undefined && ops[j].element === ops[i].element) j += 1;
    out.push([i, j]);
    i = j;
  }
  return out;
}

/** 断りを畳む（スライド・要素・中身の組が同じものは、最初の 1 件だけを出た順に残す）。測る段と描く段の両方が使う。 */
export function uniqueRefusals(rs                       )               {
  const seen = new Set        ();
  return rs.filter((r) => {
    const key = `${r.slide}\u0000${r.element}\u0000${r.what}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}

/** 断りの 1 件の文言（スライド N の要素 <id>: <中身>）。 */
export const refusalText = (r            )         => `スライド ${r.slide} の要素 ${r.element}: ${r.what}`;
/** 断りの全部の文言（「、」でつなぐ）。 */
export const refusalsText = (rs                       )         => rs.map(refusalText).join("、");

/** SVG の文字列に使われている要素の名前のうち、許す一覧 allowed（SVG_ALLOWED_IPE か SVG_ALLOWED_PHOTO）に無いもの（重複なし、出た順）。 */
export function svgDisallowed(names                   , allowed                   )           {
  return [...new Set(names.filter((n) => !allowed.includes(n)))];
}

/** 塗りと線を自分で描く SVG の図形の要素（図形自身の opacity を PDF 用の写しで扱う対象）。 */
export const SVG_SHAPES                    = ["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"];

/** 図形自身の opacity の判定に使う SVG の要素の形（DOM の Element が満たす。単体テストは素の物で作る）。 */
                                                                                                                                        

/**
 * 図形自身の opacity の、PDF 用の写しでの扱い。keep は元のまま、group はその図形だけを <g opacity> に包む、refuse は名指しで断る
 * （value は opacity の値。pattern は、読めはするがパターンの中で描くので包めないこと）。
 */
                                                                                                                             

/** style 属性の宣言（名前 → 値。同じ名前は後の宣言が勝つ）。 */
function styleDeclarations(style               )                      {
  const out = new Map                ();
  for (const part of (style ?? "").split(";")) {
    const at = part.indexOf(":");
    if (at > 0) out.set(part.slice(0, at).trim().toLowerCase(), part.slice(at + 1).trim());
  }
  return out;
}

/** 要素自身の性質の宣言（Chrome と同じく style 属性が属性に勝つ。空の値は無いものとする）。 */
function declared(node         , name        )                     {
  const v = styleDeclarations(node.getAttribute("style")).get(name) || node.getAttribute(name)?.trim();
  return v === "" ? undefined : v;
}

/** 不透明度の値（数か百分率。Chrome と同じく 0〜1 に収める）。読めなければ undefined。 */
export function parseOpacity(value        )                     {
  const m = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(%?)$/i.exec(value.trim());
  if (m === null) return undefined;
  const n = Number(m[1]) / (m[2] === "%" ? 100 : 1);
  return Math.min(1, Math.max(0, n));
}

/**
 * 継承する性質の値（図形から祖先へたどる）。どこにも無ければ undefined（既定値）。
 * use で引かれた図形は、DOM の親でなく use から継承する（svg-to-pdfkit の SvgElemUse は引いた図形を use の子として作る。Chrome も同じ）。
 * そのため、defs と symbol の中の図形と、宣言の無いまま id を持つ節点（図形自身か祖先。use が引きうる）に着いた図形は、決められず null。
 * pattern の中身は、塗りに使う図形からも use からも継がない（use が引けるのは pattern の中の id を持つ節点だけ）。そのため pattern の id では
 * 止めず、pattern より上は DOM の祖先から継ぐものとして、defs・symbol・id でも止めずにたどる。
 */
function inherited(node         , name        )                            {
  let pattern = false;
  for (let n                 = node; n !== null; n = n.parentElement) {
    if (!pattern && n !== node && (n.localName === "defs" || n.localName === "symbol")) return null;
    const v = declared(n, name);
    if (v !== undefined && v !== "inherit") return v;
    if (n.localName === "pattern") pattern = true;
    else if (!pattern && n.getAttribute("id") !== null) return null;
  }
  return undefined;
}

/**
 * パターンの中で描く節点: pattern の子孫と、そこにある use が引く要素の部分木（引いた先の use もたどる）。all は SVG の全要素。
 * svg-to-pdfkit は、パターンのタイルの中の透明のグループの BBox を、塗る図形の座標でのページの矩形（source.js の getPageBBox）で決め、
 * パターンの x・y・patternTransform と viewBox の写し方を入れない。そのため、パターンの中に <g opacity> を足すと、SVG の原点がページの外に
 * 写る置き方（例: viewBox="1000 1000 …"）で中身が切れて消える（impl24t loop 3 の実測。原点がページの中に写る置き方では消えない）。
 */
export function patternDrawn(all                    )               {
  const byId = new Map                 ();
  for (const n of all) {
    const id = n.getAttribute("id");
    if (id !== null && !byId.has(id)) byId.set(id, n);
  }
  const roots = new Set(all.filter((n) => n.localName === "pattern"));
  const inside = (n         ) => {
    for (let a                 = n; a !== null; a = a.parentElement) if (roots.has(a)) return true;
    return false;
  };
  for (let grew = roots.size > 0; grew;) {
    grew = false;
    for (const n of all) {
      if (n.localName !== "use" || !inside(n)) continue;
      for (const key of ["href", "xlink:href"]) {
        const id = /#([^"')\s]+)/.exec(n.getAttribute(key) ?? "")?.[1];
        const to = id === undefined ? undefined : byId.get(id);
        if (to !== undefined && !roots.has(to)) {
          roots.add(to);
          grew = true;
        }
      }
    }
  }
  return new Set(all.filter(inside));
}

/** 塗りと線の両方を描きうるか（塗りの既定は黒、線の既定は無し。決められないときは両方を描きうるとする）。 */
function fillAndStroke(node         )          {
  const fill = node.localName === "line" ? "none" : inherited(node, "fill");
  const stroke = inherited(node, "stroke");
  const width = inherited(node, "stroke-width");
  const hasFill = fill === null || (fill ?? "black") !== "none";
  const hasStroke = stroke === null || ((stroke ?? "none") !== "none" && (typeof width !== "string" || parseFloat(width) !== 0));
  return hasFill && hasStroke;
}

/**
 * 図形自身の opacity の扱い。svg-to-pdfkit は図形自身の opacity を塗りと線に別々に掛ける（source.js の getFill と getStroke）ので、
 * 塗りと線が重なる所が画面（図形を 1 つのグループとして透かす）と違う。g・use・symbol・svg の opacity はグループとして当てる
 * （SvgElemContainer の drawContent）ので、塗りと線を両方描きうる図形だけを、その図形だけを包む <g opacity> へ移す（group）。
 * 百分率（50%）は Chrome と同じく 0.5 と読む（svg-to-pdfkit が読めるよう、描く段が数に書き直す。percentOpacity）。
 * 数でも百分率でもない値は、Chrome は図形を 1 つのグループとして透かすが、svg-to-pdfkit は違うので、図形ごとに断る（refuse）。
 * calc() などは get（source.js の parseFloat）が読めずに捨てて 1 になり、inherit は get が親の opacity の値として読んで、塗りと線に別々に掛ける。
 * clipPath の中の図形は形だけを使い、opacity は効かないので元のまま。
 * パターンの中で描く図形（inPattern。patternDrawn）は包めない（包むと中身が消えうる）ので、塗りと線を両方描きうるなら断る（refuse の pattern）。
 * 塗りだけ・線だけと決まる図形は、パターンの中でも元のまま（svg-to-pdfkit が塗りか線の一方に掛け、画面と同じ色になる）。
 * Ipe 図には当たらない: Ipe は図形の opacity と stroke-opacity を塗りと線に別々に当て（PDF の /ca と /CA）、手元版の iperender -svg も
 * Web 版の export_svg も、それを path の fill-opacity と stroke-opacity に書き、図形自身の opacity を出さない（impl24t に実物の出力で確かめた）。
 */
export function ownOpacity(node         , inPattern = false)             {
  if (!SVG_SHAPES.includes(node.localName)) return { do: "keep" };
  for (let n = node.parentElement; n !== null; n = n.parentElement) if (n.localName === "clipPath") return { do: "keep" };
  const value = declared(node, "opacity");
  if (value === undefined) return { do: "keep" };
  const opacity = parseOpacity(value);
  if (opacity === undefined) return { do: "refuse", value };
  if (opacity <= 0 || opacity >= 1) return { do: "keep" };
  if (!fillAndStroke(node)) return { do: "keep" };
  return inPattern ? { do: "refuse", value, pattern: true } : { do: "group", opacity };
}

/** 不透明度の性質。svg-to-pdfkit はどれも parseFloat で読むので、百分率（50%）を 1 と読む（描く段が数に書き直す）。 */
export const SVG_OPACITY_PROPS                    = ["opacity", "fill-opacity", "stroke-opacity", "stop-opacity"];

/** 百分率の不透明度を数の文字列にする（Chrome と同じく 0〜1 に収める）。百分率でなければ undefined。 */
export function percentOpacity(value        )                     {
  const n = value.trim().endsWith("%") ? parseOpacity(value) : undefined;
  return n === undefined ? undefined : String(n);
}

/** style 属性の宣言を書き直す（f は名前と値から新しい値を返し、null なら宣言を除く。値が変わらない宣言と名前の無い部分は 1 字も変えない）。 */
export function mapStyle(style        , f                                                )         {
  return style.split(";").flatMap((part) => {
    const at = part.indexOf(":");
    if (at <= 0) return [part];
    const value = part.slice(at + 1).trim();
    const v = f(part.slice(0, at).trim().toLowerCase(), value);
    return v === null ? [] : v === value ? [part] : [`${part.slice(0, at)}:${v}`];
  }).join(";");
}

/**
 * 図形自身の opacity を断るときの中身。読めない値（その値が塗りと線にどう当たるかを決められない）と、パターンの中で描く図形
 * （pattern。グループとして透かすための包みを足せない）。
 */
export const ownOpacityRefusal = (name        , value        , pattern = false)         =>
  `SVG の${pattern ? "パターンの中で描く" : ""}図形 ${name} の不透明度（opacity「${value}」）と塗り・線の組み合わせは PDF に描けない`;

// ---- 動画（impl25）: 静止画と下端の帯、含める出力の Screen 注釈と添付 ----

/**
 * 最終ステップで見えている動画要素 1 つ。src は deck の src（assets/… の相対パス）、area は要素の箱から下端の帯を除いた部分（units。videoArea）。
 * 静止画はこの部分の中、帯（ラベル「動画: <ファイル名>」と下の枠線）はその下に置く。含める出力の Screen 注釈の長方形はこの部分ちょうど。
 */
                                                                                  
/** 動画の形（スキーマが許す拡張子は小文字の .mp4 と .webm だけ）。 */
                                                   
/** 含める出力の動画 1 本（src ごとに 1 つ）。name は添付の名前（attachmentNames）、bytes は元のバイト列そのまま（変換・圧縮しない）。 */
                                                                            
/**
 * 含める出力の中身。screens は見えている動画要素ごとの Screen 注釈（page は 0 始まりのページ、rect は pt・左下原点の [x0, y0, x1, y1]）、
 * files は src → 埋め込む動画（src ごとに 1 つ。注釈と文書の添付一覧が同じ実物を指す）。含めない出力では両方とも空。
 */
                                                                                                                                          

/** 要素の箱 frame から、下端の帯を除いた部分（上・左・右は箱の辺そのまま、下は静止画の箱の下端 posterBottom）。 */
export function videoArea(frame     , posterBottom        )      {
  return { x: frame.x, y: frame.y, w: frame.w, h: posterBottom - frame.y };
}

/** units の矩形 → PDF の注釈の長方形（pt、左下原点の [x0, y0, x1, y1]）。1pt = 2 units、ページの高さは 540pt。 */
export function screenRect(area     )                                   {
  return [unitsToPt(area.x), PAGE_PT[1] - unitsToPt(area.y + area.h), unitsToPt(area.x + area.w), PAGE_PT[1] - unitsToPt(area.y)];
}

/** 静止画を取る 1 件の上限（ミリ秒）。超えたら断る。 */
export const POSTER_LIMIT_MS = 30_000;

/**
 * 静止画を取る位置の決まり（loadedmetadata の後の videoWidth・videoHeight・duration から決める）。
 *   幅か高さが 0 → 断る。長さが有限で正 → min(1, 長さ / 2) 秒へ送り seeked を待つ（seek）。
 *   長さが有限でない（Infinity）→ 送らずに loadeddata の後の位置 0 の絵（first）。長さが 0・NaN・負 → 断る。
 * 関門（impl25）で、実 Chrome は見本の webm（長さの情報なし）も URL と data URI の両方で有限の長さを返し、Infinity は作れなかった。
 * first は、有限の見本に強いて試した 2 つの候補（送らない・0.1 秒へ送る）のうち、先に試して画素の確かめを通った方。
 */
                                                                                                          
export function posterVerdict(width        , height        , duration        )                {
  if (!(width > 0 && height > 0)) return { do: "refuse", what: posterRefusal("幅か高さが 0") };
  if (duration === Infinity) return { do: "first" };
  if (!(duration > 0) || !Number.isFinite(duration)) return { do: "refuse", what: posterRefusal("長さが 0") };
  return { do: "seek", at: Math.min(1, duration / 2) };
}

/** 静止画を取れないときの断りの文言。 */
export const posterRefusal = (why        )         => `動画の静止画を取れない（${why}）`;

/** 箱が小さすぎて、静止画とファイル名の帯を置けないときの断りの文言。 */
export const VIDEO_BOX_SMALL = "動画の箱が小さすぎて、静止画とファイル名の帯を置けない";

/**
 * 組んだ動画の枠が、静止画と帯を置けているか（置けていれば undefined、置けなければ VIDEO_BOX_SMALL）。frame は要素の箱、poster は静止画の箱、
 * label はファイル名の字の外接矩形（Range の矩形）、border は下の枠線の太さ（どれも units）。帯のファイル名の行の高さは
 * frame の下端 − border − 静止画の下端。置けないのは、静止画の幅か高さが 0 以下、静止画の高さが帯のファイル名の行の高さより小さい、
 * 字が帯（静止画の下端から下の枠線の上まで、左右は要素の箱）からはみ出す、のどれか。比べるときは Chrome の矩形の格子（1/64）だけ許す。
 */
export function posterBandRefusal(frame     , poster     , label     , border        )                     {
  const e = 1 / 64;
  const bottom = poster.y + poster.h;
  const inner = frame.y + frame.h - border;
  const inside = label.x >= frame.x - e && label.x + label.w <= frame.x + frame.w + e && label.y >= bottom - e && label.y + label.h <= inner + e;
  return poster.w > 0 && poster.h > 0 && poster.h >= inner - bottom && inside ? undefined : VIDEO_BOX_SMALL;
}

/** 静止画の 1 unit あたりの画素の上限。 */
export const POSTER_PX_PER_UNIT = 2;

/**
 * 静止画の画素の寸法: 動画の実寸 width×height を上限とし、その動画を使う見えている要素の静止画の箱へ contain で置いた幅（units）の
 * 最大 placed の POSTER_PX_PER_UNIT 倍を超えない。縦横比は保ち（高さは幅から決める）、丸めは Math.round、最小は 1。
 */
export function posterSize(width        , height        , placed                   )                           {
  const most = Math.max(0, ...placed) * POSTER_PX_PER_UNIT;
  const w = Math.max(1, Math.round(Math.min(width, most)));
  return { w, h: Math.max(1, Math.round((w * height) / width)) };
}

/** 動画の src の拡張子 → MIME（小文字の .mp4 と .webm だけ。ほかは undefined）。 */
export function videoMime(src        )                        {
  return src.endsWith(".mp4") ? "video/mp4" : src.endsWith(".webm") ? "video/webm" : undefined;
}

/** パスのファイル名（最後の / の後ろ）。 */
const fileName = (src        )         => src.slice(src.lastIndexOf("/") + 1);

/**
 * 添付の名前（src → 名前）。srcs は見えている動画の src を、最初に現れた順（スライドの順、要素の配列の順）に並べたもの（重複は無視）。
 * 候補は k = 1 がファイル名、k ≥ 2 が「<拡張子の前>-<k><拡張子>」。まだ別の src に割り当てておらず、k ≥ 2 のときは一覧のどの src の
 * ファイル名とも同じでない、最小の k を取る（違う src で同じファイル名でも衝突しない）。日本語の名前はそのまま。
 */
export function attachmentNames(srcs                   )                      {
  const unique = [...new Set(srcs)];
  const bases = new Set(unique.map(fileName));
  const taken = new Set        ();
  const out = new Map                ();
  for (const src of unique) {
    const base = fileName(src);
    const dot = base.lastIndexOf(".");
    const [stem, ext] = dot > 0 ? [base.slice(0, dot), base.slice(dot)] : [base, ""];
    let name = base;
    for (let k = 2; taken.has(name); k += 1) {
      name = `${stem}-${k}${ext}`;
      if (bases.has(name)) name = base;
    }
    taken.add(name);
    out.set(src, name);
  }
  return out;
}

/**
 * 含める・含めないの中身。media が無ければ（含めない出力）注釈も添付も空。あれば、見えている動画要素ごとに Screen 注釈を 1 つ
 * （長方形は screenRect(area)）、src ごとに埋め込みを 1 つ（files は media のまま）。
 */
export function embedPlan(videos                     , media                                           )           {
  if (media === undefined) return { screens: [], files: new Map() };
  return { screens: videos.map((v) => ({ page: v.slide - 1, rect: screenRect(v.area), src: v.src })), files: new Map(media) };
}

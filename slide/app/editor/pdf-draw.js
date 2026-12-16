// PDF の出力の描く段（ブラウザ用。node: の import を持たない）。描画リスト（pdf-list.ts）を PDFKit で 960×540pt のページに描く。
// 依存と書体は接続口の材料（PdfSource）から、出力のときにだけ、使うものだけを読む。
// 1 字も描く前に、全部の字の書体を決めて断りを集める（書体の並びの順に、その字を持つ最初の書体。どれにも無ければ本文の書体で引き直し、
// 送り幅が測った幅と ADVANCE_TOLERANCE 以内で合うときだけ置く）。webp の写真を png に直せないときも断る。断りがあればバイト列を作らない。
// 文字は文字のまま（埋め込み・サブセットの書体）で置き、選択と検索ができる。斜体の実体が無い字は、Chrome の合成と同じ傾きで傾ける。
// png と jpg の写真は元のバイト列、webp は canvas で png に直し（解像度は元のまま）、svg の写真と Ipe 図は svg-to-pdfkit でベクタのまま描く。
// 絵は取り直さない: 測る段が src ごとに 1 回だけ読んだバイト列（PdfList の pictures）で描く。断りは測る段と同じ畳み方（uniqueRefusals）で畳む。
// SVG の絵の要素の不透明度と、塗りと線を両方持つ SVG の図形自身の不透明度は、<g opacity> の透明のグループで線と塗りの両方に当て、
// 不透明度の百分率は数に書き直す（どれも PDF 用の写しに当て、元の SVG の文字列は書き換えない）。PNG の eXIf の向きは PDFKit の画像の向きの変換で当てる。
// 要素の不透明度で塗られる範囲が重なりうる要素（印 group の付いた op の並び）は、透明のグループ（beginGroup・endGroup）に描いてから、
// その不透明度で 1 回置く（画面と同じく要素を 1 つのグループとして透かす）。
// 動画を含める出力（embed の files がある）だけ、版を 1.5 にして、src ごとに 1 つの埋め込みファイル（元のバイト列を圧縮せずに 1 回だけ書く）と
// その Filespec を文書の添付一覧（Names の EmbeddedFiles）に置き、見えている動画要素ごとの Screen 注釈（/P つき。動作は Rendition で、
// MediaClip が同じ Filespec を指す）をそのページに足す。注釈の見た目（AP）は付けない（静止画とファイル名はページ本文に描いてある）。
// 含めない出力は、注釈も添付も書かず、版も PDFKit の既定のまま。
                                              
                                             
import { BODY_FAMILIES, pickFont } from "./pdf-fonts.js";
                                              
import { ADVANCE_TOLERANCE, groupRuns, intersect, mapStyle, ownOpacity, PAGE_PT, patternDrawn, percentOpacity, pngOrientation, SVG_OPACITY_PROPS, SYNTH_ITALIC_SKEW, uniqueRefusals, UNITS_PER_PT } from "./pdf-list.js";
                                                                                 
import { pictureType } from "./pdf-measure.js";

/** fontkit の書体（PDFKit が中で使うもの。使う部分だけ）。 */
                                                                                                                                 
                                               
                                                      

/**
 * 描画リストを描いて PDF のバイト列にする。alive が false を返したら（デッキを閉じた・開き直した）途中でやめて undefined を返す。
 * embed は動画を含める出力の中身（pdf-list.ts の embedPlan）。無いか files が空なら、注釈も添付も書かない。
 */
export async function drawPdf(list         , source           , title        , alive               , embed           )                             {
  const { PDFDocument, SVGtoPDF } = await source.modules();
  if (!alive()) return undefined;
  const media = embed !== undefined && embed.files.size > 0 ? embed : undefined;
  const doc = new PDFDocument({ size: [...PAGE_PT], margin: 0, autoFirstPage: false, info: { Title: title }, ...(media === undefined ? {} : { pdfVersion: "1.5" }) });
  const chunks               = [];
  doc.on("data", (c) => void chunks.push(c));
  const finished = new Promise      ((resolve) => doc.on("end", resolve));
  const refusals               = [];
  const refuse = (op       , what        ) => void refusals.push({ slide: op.slide, element: op.element, what });

  // 書体を読む（読んだものは文書に登録し、fontkit の書体を引けるようにする）。
  const loaded = new Map                 ();
  const load = async (font         )                   => {
    const have = loaded.get(font.file);
    if (have !== undefined) return have;
    doc.registerFont(font.file, await source.font(font.file));
    doc.font(font.file);
    const fk = (doc                                           )._font.font;
    loaded.set(font.file, fk);
    return fk;
  };
  const has = (fk         , text        ) => [...text].every((ch) => fk.hasGlyphForCodePoint(ch.codePointAt(0) ));

  // 1 字も描く前に、全部の字の書体を決める。
  const chosen = new Map               ();
  for (const page of list.pages) {
    for (const op of page.ops) {
      if (op.kind !== "glyph") continue;
      let pick                    ;
      for (const family of op.families) {
        const c = pickFont(family, op.weight, op.italic);
        if (c === undefined) continue;
        if (has(await load(c.font), op.text)) {
          pick = c;
          break;
        }
      }
      if (pick === undefined) {
        for (const family of BODY_FAMILIES) {
          const c = pickFont(family, op.weight, op.italic);
          if (c === undefined) continue;
          const fk = await load(c.font);
          const advance = (fk.layout(op.text).advanceWidth / fk.unitsPerEm) * op.size;
          if (has(fk, op.text) && Math.abs(advance - op.advance) <= ADVANCE_TOLERANCE) {
            pick = c;
            break;
          }
        }
      }
      if (!alive()) return undefined;
      if (pick === undefined) refuse(op, `字「${op.text}」（U+${op.text.codePointAt(0) .toString(16).toUpperCase().padStart(4, "0")}）は同梱の書体に無い`);
      else chosen.set(op, pick);
    }
  }

  // 絵を用意する（測る段が読んだバイト列。png と jpg はそのまま、webp は png に直し、svg は文字列にする。どれも src ごとに 1 回だけ）。
  // 用意できなかった src は、その理由を控えて、同じ src を使う要素ごとに名指しする。
  const pictures = new Map                             ();
  const unusable = new Map                ();
  const prepare = async (op                                           )                                          => {
    const bytes = list.pictures.get(op.src);
    if (bytes === undefined) return ["絵のバイト列が測る段から渡っていない"];
    if (op.kind === "svg") return new TextDecoder().decode(bytes);
    const type = pictureType(bytes);
    if (type === "png" || type === "jpg") return bytes;
    if (type !== "webp") return [`写真の形（${type ?? "不明"}）は PDF に描けない`];
    return (await webpToPng(bytes).catch(() => undefined)) ?? ["webp の写真を png に直せない"];
  };
  for (const page of list.pages) {
    for (const op of page.ops) {
      if ((op.kind !== "image" && op.kind !== "svg") || pictures.has(op.src)) continue;
      if (!unusable.has(op.src)) {
        const got = await prepare(op);
        if (!alive()) return undefined;
        if (Array.isArray(got)) unusable.set(op.src, got[0]);
        else pictures.set(op.src, got);
      }
      const why = unusable.get(op.src);
      if (why !== undefined) refuse(op, why);
    }
  }
  if (refusals.length > 0) return { ok: false, refusals: uniqueRefusals(refusals) };

  const warnings               = [];
  const specs = media === undefined ? new Map                () : embedFiles(doc, media);
  for (const [index, page] of list.pages.entries()) {
    doc.addPage({ size: [...PAGE_PT], margin: 0 });
    doc.save();
    doc.transform(1 / UNITS_PER_PT, 0, 0, 1 / UNITS_PER_PT, 0, 0);
    doc.rect(0, 0, PAGE_PT[0] * UNITS_PER_PT, PAGE_PT[1] * UNITS_PER_PT).fillColor(page.background, 1).fill();
    // 印 group の付いた同じ要素の続いた op は、1 つの透明のグループに描く（groupRuns）。
    for (const [i, j] of groupRuns(page.ops)) {
      const group = page.ops[i].group;
      const g = group === undefined ? undefined : beginGroup(doc);
      for (const op of page.ops.slice(i, j)) {
        const clip = intersect(op.clip);
        if (clip !== undefined && (clip.w <= 0 || clip.h <= 0)) continue;
        doc.save();
        if (clip !== undefined) doc.rect(clip.x, clip.y, clip.w, clip.h).clip();
        drawOp(doc, op, chosen, pictures, SVGtoPDF, warnings);
        doc.restore();
      }
      if (g !== undefined) endGroup(doc, g, group );
    }
    doc.restore();
    for (const screen of media?.screens ?? []) if (screen.page === index) addScreen(doc, screen.rect, specs.get(screen.src) , media .files.get(screen.src) .mime);
  }
  if (warnings.length > 0) return { ok: false, refusals: uniqueRefusals(warnings) };
  doc.end();
  await finished;
  const size = chunks.reduce((n, c) => n + c.length, 0);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  return { ok: true, bytes };
}

/** PDFKit の内部（公開の型に無い）: 書き込み先のページと、間接オブジェクトと、内容の書き込み、名前の添付一覧。 */
                                                                                                                                                                                                                        
                                                                                                                             
                                                                                                             
/** 注釈を足せるページ（ページの辞書の ref と、その Annots の並び）。 */
                                                                  

/**
 * 動画を埋め込む（src ごとに 1 つ）。埋め込みファイルの stream は doc.ref で作って圧縮を止め、元のバイト列をそのまま 1 回だけ書く
 * （PDFKit の doc.file は圧縮して MD5 も取るので使わない）。Filespec（F・UF は添付の名前。日本語は PDFKit が UTF-16BE の文字列にする）を
 * 文書の添付一覧（Names の EmbeddedFiles）に置き、src → Filespec を返す（Screen 注釈の MediaClip が同じ Filespec を指す）。
 */
function embedFiles(doc                , embed          )                      {
  const kit = doc                                                                                 ;
  const specs = new Map                ();
  for (const [src, file] of embed.files) {
    const stream = kit.ref({ Type: "EmbeddedFile", Subtype: file.mime.replace("/", "#2F"), Params: { Size: file.bytes.length } });
    stream.compress = false;
    stream.end(file.bytes);
    const spec = kit.ref({ Type: "Filespec", F: new String(file.name), UF: new String(file.name), EF: { F: stream } });
    spec.end();
    kit.addNamedEmbeddedFile(file.name, spec);
    specs.set(src, spec);
  }
  return specs;
}

/**
 * 今のページに Screen 注釈を 1 つ足す。rect は pt・左下原点、/P はこのページ、動作は Rendition（OP 0 で再生、AN は注釈自身）で、
 * Rendition（MR）の MediaClip（MCD）が埋め込みの Filespec を指す（TF は閲覧ソフトが一時ファイルに書いて再生することを許す）。AP は付けない。
 */
function addScreen(doc                , rect                                  , spec        , mime        )       {
  const kit = doc                     ;
  const page = kit.page                           ;
  const annot = kit.ref({ Type: "Annot", Subtype: "Screen", Rect: rect, P: page.dictionary });
  annot.data.A = {
    S: "Rendition", OP: 0, AN: annot,
    R: { Type: "Rendition", S: "MR", C: { Type: "MediaClip", S: "MCD", CT: new String(mime), D: spec, P: { TF: new String("TEMPACCESS") } } },
  };
  annot.end();
  page.annotations.push(annot);
}
/** 開いた透明のグループ（元のページ、グループの中の書き込み先、資源の辞書、Form XObject）。 */
                                                                                

/**
 * 透明のグループを開く。以後の描画は、ページでなく Form XObject（/Group の /S /Transparency、/I true）の中身へ書く。
 * svg-to-pdfkit 0.1.8 の docBeginGroup（source.js）と同じ PDFKit 0.21.0 の内部の口（doc.page の差し替え、doc.ref、PDFReference の write と end）で、
 * 中の描画が使う書体・ExtGState・絵は、グループの中の書き込み先の辞書に集まり、閉じるときにグループの資源の辞書にする。
 * BBox は、グループを開いたときの座標系（ページの変換で 1pt = 2 units の舞台の units）でのページ全体（1920×1080 units）。
 */
function beginGroup(doc                )        {
  const kit = doc                     ;
  const page = kit.page;
  const resources = kit.ref();
  const xobj = kit.ref({
    Type: "XObject", Subtype: "Form", FormType: 1, BBox: [0, 0, PAGE_PT[0] * UNITS_PER_PT, PAGE_PT[1] * UNITS_PER_PT],
    Group: { S: "Transparency", CS: "DeviceRGB", I: true, K: false }, Resources: resources,
  });
  xobj.write("");
  const inner          = { width: page.width, height: page.height, write: (data) => xobj.write(data), fonts: {}, xobjects: {}, ext_gstates: {}, patterns: {} };
  kit.page = inner;
  return { page, inner, resources, xobj };
}

/** 透明のグループを閉じ、元のページへ戻して、グループを不透明度 opacity（ExtGState の ca と CA）で 1 回置く。 */
function endGroup(doc                , g       , opacity        )       {
  const kit = doc                     ;
  const dicts                                      = [["Font", g.inner.fonts], ["XObject", g.inner.xobjects], ["ExtGState", g.inner.ext_gstates], ["Pattern", g.inner.patterns]];
  for (const [key, dict] of dicts) if (Object.keys(dict).length > 0) g.resources.data[key] = dict;
  g.resources.end();
  g.xobj.end();
  kit.page = g.page;
  // 名前はページの資源の中で重ならない（EG で始まる名前はここだけが足し、資源の数は足すたびに増える）。
  const name = `EG${Object.keys(g.page.xobjects).length + 1}`;
  g.page.xobjects[name] = g.xobj;
  doc.save();
  doc.opacity(opacity);
  kit.addContent(`/${name} Do`);
  doc.restore();
}

/** 描画の 1 件を描く（座標は units。ページの変換で 1pt = 2 units）。 */
function drawOp(
  doc                , op       , chosen                    , pictures                                  ,
  SVGtoPDF                                                                                                  , warnings              ,
)       {
  switch (op.kind) {
    case "rect":
      doc.rect(op.box.x, op.box.y, op.box.w, op.box.h).fillColor(op.fill.color, op.opacity * op.fill.opacity).fill();
      return;
    case "path": {
      const [a, b, c, d, e, f] = op.matrix;
      doc.transform(a, b, c, d, e, f);
      doc.path(op.d);
      if (op.fill !== undefined) doc.fillColor(op.fill.color, op.opacity * op.fill.opacity);
      if (op.stroke !== undefined) {
        doc.strokeColor(op.stroke.color, op.opacity * op.stroke.opacity).lineWidth(op.stroke.width);
        doc.lineCap(op.stroke.cap === "square" ? "square" : op.stroke.cap === "round" ? "round" : "butt");
        doc.lineJoin(op.stroke.join === "round" ? "round" : op.stroke.join === "bevel" ? "bevel" : "miter");
        // 0 を含む破線（"0 6" の点線）は到達しない: スキーマに破線の項目は無く、舞台の破線は path の描き進み（html.ts の draw<1 と runtime.ts の
        // applyVisual）だけで、最終ステップの draw は L2 の data-limit-final で 1（resolve.ts の drawFraction は全長 0 なら 1）になり、破線が外れる。
        if (op.dash !== undefined && op.dash.array.every((v) => v > 0)) doc.dash(op.dash.array, { phase: op.dash.offset });
      }
      const rule = op.evenOdd === true ? "even-odd" : "non-zero";
      if (op.fill !== undefined && op.stroke !== undefined) doc.fillAndStroke(undefined, undefined, rule);
      else if (op.fill !== undefined) doc.fill(undefined, rule);
      else doc.stroke();
      return;
    }
    case "glyph": {
      const pick = chosen.get(op) ;
      if (pick.synthItalic) doc.transform(1, 0, -SYNTH_ITALIC_SKEW, 1, SYNTH_ITALIC_SKEW * op.baseline, 0);
      doc.font(pick.font.file).fontSize(op.size).fillColor(op.color, op.opacity);
      doc.text(op.text, op.x, op.baseline, { lineBreak: false, baseline: "alphabetic", ...(op.tnum ? { features: ["tnum"] } : {}) });
      return;
    }
    case "image": {
      const bytes = pictures.get(op.src)              ;
      if (op.opacity < 1) doc.fillOpacity(op.opacity);
      // PNG の eXIf の向きは、画面（Chrome）と同じく当てる。PDFKit が JPEG の EXIF の向きに使う変換（画像の orientation）に渡すだけで、
      // バイト列はそのまま（webp を直した png には eXIf は無い）。view は向きを当てた後の寸法（naturalWidth・naturalHeight）で置いた箱。
      const kit = doc                                                                                                                                                                 ;
      const orientation = bytes[0] === 0x89 && bytes[1] === 0x50 ? pngOrientation(bytes) : 1;
      if (orientation === 1) doc.image(bytes, op.view.x, op.view.y, { width: op.view.w, height: op.view.h });
      else {
        const image = kit.openImage(bytes);
        image.orientation = orientation;
        kit.image(image, op.view.x, op.view.y, { width: op.view.w, height: op.view.h });
      }
      return;
    }
    case "svg": {
      // 要素の不透明度（祖先の opacity の積）と図形自身の不透明度は、PDF 用の写し（svgForPdf）で <g opacity> に包み、
      // svg-to-pdfkit の透明のグループとして線と塗りの両方に当てる（doc.fillOpacity は svg-to-pdfkit が要素ごとに塗りの不透明度を設定し直すので効かず、線にも効かない）。
      SVGtoPDF(doc, svgForPdf(pictures.get(op.src)          , op.opacity), op.view.x, op.view.y, {
        width: op.view.w, height: op.view.h, preserveAspectRatio: "none",
        warningCallback: (w        ) => void warnings.push({ slide: op.slide, element: op.element, what: `SVG を描けない（${w}）` }),
      });
      return;
    }
  }
}

/**
 * PDF を描くためだけの SVG の写し（元の文字列は書き換えない）。
 * 1. 不透明度の性質（SVG_OPACITY_PROPS）の百分率は、属性でも style 属性でも数に書き直す（svg-to-pdfkit は 50% を 1 と読む）。
 * 2. 図形自身の不透明度は pdf-list.ts の ownOpacity の扱いのとおり、塗りと線を両方描きうる図形だけを、その図形だけを包む <g opacity> へ移す
 *    （図形の id も包みへ移し、use が包みごと引く）。パターンの中で描く図形（patternDrawn）は包まない（測る段が断る）。
 * 3. 要素の不透明度 opacity < 1 は、根の子を全部 <g opacity> に包む（CSS の opacity と同じく、中身全体を 1 つのグループとして透かす）。
 * どれも当たらなければ、元の文字列をそのまま返す。測る段の断り（refuse）は描く段に来ない。
 */
function svgForPdf(svg        , opacity        )         {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  const root = doc.documentElement;
  const ns = "http://www.w3.org/2000/svg";
  const all = [root, ...root.querySelectorAll("*")];
  const inPattern = patternDrawn(all);
  const groups = all.flatMap((el) => {
    const own = ownOpacity(el, inPattern.has(el));
    return own.do === "group" ? [{ el, opacity: own.opacity }] : [];
  });
  let changed = false;
  for (const el of all) {
    for (const name of SVG_OPACITY_PROPS) {
      const n = percentOpacity(el.getAttribute(name) ?? "");
      if (n !== undefined) el.setAttribute(name, n);
      changed ||= n !== undefined;
    }
    const style = el.getAttribute("style");
    if (style === null) continue;
    const fixed = mapStyle(style, (name, value) => (SVG_OPACITY_PROPS.includes(name) ? (percentOpacity(value) ?? value) : value));
    if (fixed !== style) el.setAttribute("style", fixed);
    changed ||= fixed !== style;
  }
  for (const { el, opacity: own } of groups) {
    el.removeAttribute("opacity");
    const style = el.getAttribute("style");
    if (style !== null) el.setAttribute("style", mapStyle(style, (name, value) => (name === "opacity" ? null : value)));
    const g = doc.createElementNS(ns, "g");
    g.setAttribute("opacity", String(own));
    const id = el.getAttribute("id");
    if (id !== null) {
      el.removeAttribute("id");
      g.setAttribute("id", id);
    }
    el.replaceWith(g);
    g.append(el);
    changed = true;
  }
  if (opacity < 1) {
    const g = doc.createElementNS(ns, "g");
    g.setAttribute("opacity", String(opacity));
    while (root.firstChild !== null) g.append(root.firstChild);
    root.append(g);
    changed = true;
  }
  return changed ? new XMLSerializer().serializeToString(doc) : svg;
}

/** webp のバイト列を、同じ解像度の png にする（canvas）。 */
async function webpToPng(bytes            )                      {
  const bitmap = await createImageBitmap(new Blob([bytes            ], { type: "image/webp" }));
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  canvas.getContext("2d") .drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
}


// 直接テキスト編集（DOM）。舞台の要素の矩形の上に編集用の枠を重ね、その中で編集させる。
// 舞台は確定のたびに描き直され、プレイヤーが文字を上書きするので、舞台の要素そのものは編集可能にしない（枠を重ねる）。
// 枠（.ed-direct-box）は舞台の箱（.el）の内側余白（padding）と上下寄せ（縦の flex の justify-content）を computed style から写すので、
// 文字は舞台と同じ内容領域の同じ位置から始まる。枠は舞台の寸法の箱（.ed-frame）の中に表示上の左上原点の位置で置く（呼ぶ側が渡す）。
// 枠の位置と大きさは要素の矩形とちょうど同じで、枠線（outline）は内側へ引く。編集中は選択の枠とハンドルを出さない（app.ts）。
//
// text（文章）の編集要素は、舞台の .text と同じクラス・同じ inline の style・同じ DOM の形（src/player/text.ts の textLines と
// textShape。行は <br> か div.line / div.line.bullet > span.marker + span.item）の contenteditable な div にする。舞台の CSS の
// .text の規則（文字の決まり、word-break、箇条書きのぶら下げ）がクラスでそのまま当たるので、折り返しは舞台と同じになる。
// 舞台の書体は .stage に掛かっていて枠（.stage の外）には届かないので、書体は舞台の .text の computed style から写し、
// 言語（lang）は舞台の .text に最も近い [lang] から写す。
// 中身は text-model.ts のモデル（値と選択範囲）が持ち、入力（beforeinput）はすべてモデルの置き換えにして、そのたびに DOM を
// 舞台と同じ形に組み直す（行頭に「・」を打てば、その場で箇条書きの行になる）。日本語入力の変換中（compositionstart〜compositionend）は
// DOM に触れず、確定した文字（compositionend の data）を変換を始めたときの選択範囲に入れてから組み直す。
// 文字の選択はブラウザの素の動きのまま。コピーと切り取り（copy・cut のイベント）は既定の動きを取り消し、モデルの選択範囲の文字列を
// clipboardData の text/plain に入れる（切り取りは同じ範囲をモデルで空にする。履歴の 1 件）。貼り付けは beforeinput の
// insertFromPaste で text/plain だけを受け、モデルの置き換えにする（書式は持ち込まない）。
// Enter は改行（\n）、Ctrl+Z / Ctrl+Shift+Z / Ctrl+Y は編集の中の履歴。
// math（TeX）の編集要素は今までどおり textarea（舞台の KaTeX の字形は TeX の文字列と対応しないので、押した位置から開く口は無い）。
// 編集要素の中の押下とドラッグは舞台へ届かせない（要素は動かない）。
// 確定は blur か Ctrl/Cmd+Enter、取消は Esc。どちらも done を 1 回だけ呼ぶ（確定は値、取消は undefined）。
// 文字の一部の書式（runs）: 書式の付く字は舞台と同じ span.run で組む。文を編集すると text-runs.ts の adjustRuns で追随させ、
// 選択範囲への太字・斜体・色の適用と解除（format。Ctrl/Cmd+B・Ctrl/Cmd+I も）は、編集の中の履歴の 1 件にする。選択が空なら何もしない。
// 書式の口（formats）は text 要素だけで、表のセルと math では使えない。確定の done は値と runs を返す。
// 目印: [data-direct-edit="<要素の id>"]（編集要素。text は data-value に今の値、data-sel-start と data-sel-end に選択範囲の
// 文字列の位置〔小さい方と大きい方〕、data-runs に今の runs〔JSON〕を持つ）、[data-direct-box="<要素の id>"]（編集用の枠）
                                                        
                                                 
import { pieceStyle, runPieces } from "../player/text.js";
                                                              
import { pushEdit, redoEdit, replaceRange, startEditHistory, textSegments, undoEdit } from "./text-model.js";
                                                   
import { adjustRuns, allHave, commonColor, normalizeRuns, setRunColor, toggleFlag } from "./text-runs.js";
                                              

/** 書式の操作。flag は太字か斜体の切り替え、color は選んだトークンを付ける（undefined なら色を外す）。 */
                                                                                                     
/** 選択範囲の書式（書式の口の押された表示）。empty は選択が空。 */
                                                                                                       

                          
                                                    
                               
                                                   
                              
                   
                              
                                                                  
                                        
  

                                 
                            
                    
             
              
                
     
                                                                                  
                                    
     
                             
                          
                     
                                        
               
                                              
                              
                                                 
                 
                       
                            
                                                                  
                                                  
                                          
                    
                                    
                                                                   
  

/** textarea（math）へ写す書式の項目。 */
const COPIED = ["fontFamily", "fontSize", "fontWeight", "lineHeight", "color", "textAlign", "textAlignLast", "letterSpacing", "fontFeatureSettings", "fontKerning", "wordBreak", "lineBreak"]         ;

/** 舞台の箱（.el）から枠へ写す、内容領域と上下寄せの項目。 */
const PLACED = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "justifyContent"]         ;

export function openDirectEdit(opts                   )             {
  const doc = opts.host.ownerDocument;
  const box = Object.assign(doc.createElement("div"), { className: "ed-direct-box" });
  box.dataset.directBox = opts.id;
  const { x, y, w, h } = opts.rect;
  Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  const cell = opts.source?.matches("td, th") === true;
  const el = cell ? opts.source : opts.source?.parentElement ?? null;
  if (el !== null) {
    const c = getComputedStyle(el);
    for (const k of PLACED) box.style[k] = c[k];
    if (c.display !== "flex") box.style.justifyContent = "flex-start";
  }
  box.style.background = getComputedStyle(opts.stage).backgroundColor;
  // 枠の余白を押しても編集要素のフォーカスを外さない（確定にしない）。舞台のドラッグと選択（.ed-frame の pointerdown）に届かせない。
  box.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (e.target === box) e.preventDefault();
  });
  return opts.tex ? openTex(opts, box) : openText(opts, box);
}

/** 確定と取消のキー（Esc、Ctrl/Cmd+Enter）と blur をつなぎ、閉じる口を返す。 */
function closer(
  opts                   , box             , target             , value              , cleanup = () => {},
  runs                                       = () => undefined,
)                            {
  let closed = false;
  const close = (commit         ) => {
    if (closed) return;
    closed = true;
    const v = value();
    const r = runs();
    cleanup();
    box.remove();
    if (commit) opts.done(v, r);
    else opts.done(undefined);
  };
  target.addEventListener("keydown", (e) => {
    // エディタのキー操作（削除、矢印、Ctrl+Z など）に届かせない。文字の入力は奪わない。
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      close(false);
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      close(true);
    }
  });
  target.addEventListener("blur", () => close(true));
  target.addEventListener("pointerdown", (e) => e.stopPropagation());
  return close;
}

// ---- math（textarea） ----

function openTex(opts                   , box             )             {
  const doc = box.ownerDocument;
  const area = Object.assign(doc.createElement("textarea"), { className: "ed-direct", value: opts.value, spellcheck: false });
  area.dataset.directEdit = opts.id;
  if (opts.source !== null) {
    const c = getComputedStyle(opts.source);
    for (const k of COPIED) area.style[k] = c[k];
  }
  area.style.fontFamily = "inherit";
  area.style.textAlign = "left";
  area.style.textAlignLast = "auto";
  box.append(area);
  // textarea の高さを中身に合わせる（中央寄せの枠の中で、文字の塊にする）。行の高さが決まっていれば、行数 × 行の高さに丸める。
  const fit = () => {
    area.style.height = "0px";
    const full = area.scrollHeight;
    const line = parseFloat(getComputedStyle(area).lineHeight);
    area.style.height = Number.isFinite(line) && line > 0 ? `${Math.max(1, Math.round(full / line)) * line}px` : `${full}px`;
  };
  area.addEventListener("input", fit);
  const close = closer(opts, box, area, () => area.value);
  opts.host.append(box);
  fit();
  area.focus();
  area.select();
  return { close };
}

// ---- text（舞台と同じ形の contenteditable） ----

/** 節点ごとの、元の文字列での範囲。 */
                                                       

/** 末尾の空行にカーソルを置くための補助の <br>（文字列には数えない）。 */
const AUX = "aux";

/**
 * 舞台の .text と同じ形の DOM（舞台そのものでも、編集要素でもよい）の、節点ごとの文字列の範囲。
 * 形が plain なら <br> が改行 1 文字、blocks なら行の div の間が改行 1 文字（行の中の <br> は空行の印で 0 文字）。補助の <br> は 0 文字。
 */
export function indexText(root             )        {
  const index        = new Map();
  const blocks = [...root.children].some((c) => c.classList.contains("line"));
  let pos = 0;
  const visit = (node      ) => {
    const start = pos;
    if (node.nodeType === Node.TEXT_NODE) pos += (node        ).data.length;
    else if (node.nodeName === "BR") pos += !blocks && (node               ).dataset.edit !== AUX ? 1 : 0;
    else node.childNodes.forEach(visit);
    index.set(node, { start, end: pos });
  };
  root.childNodes.forEach((c, i) => {
    if (blocks && i > 0) pos += 1;
    visit(c);
  });
  index.set(root, { start: 0, end: pos });
  return index;
}

/** DOM の位置（節点と、その中の位置）の、文字列の位置。索引に無い節点（変換中にブラウザが足したもの）は、索引にある祖先の始めにする。 */
export function offsetIn(index       , node      , offset        )         {
  if (node.nodeType === Node.TEXT_NODE) {
    const r = index.get(node);
    if (r !== undefined) return r.start + Math.min(offset, r.end - r.start);
  } else {
    const kids = node.childNodes;
    const r = offset < kids.length ? index.get(kids[offset]) : undefined;
    if (r !== undefined) return r.start;
    const own = index.get(node);
    if (own !== undefined && offset >= kids.length) return own.end;
  }
  for (let p              = node; p !== null; p = p.parentNode) {
    const r = index.get(p);
    if (r !== undefined) return r.start;
  }
  return 0;
}

/** 文字列の位置の、DOM の位置。字の中か行末なら文字の節点、空行なら行の節点の中。 */
function locate(root             , index       , o        )                 {
  const texts = [...index].filter(([n]) => n.nodeType === Node.TEXT_NODE);
  const inside = texts.find(([, r]) => r.start <= o && o < r.end) ?? texts.find(([, r]) => r.end === o);
  if (inside !== undefined) return [inside[0], o - inside[1].start];
  let node       = root;
  for (;;) {
    const kids = [...node.childNodes];
    const k = kids.findIndex((c) => (index.get(c)?.start ?? -1) >= o);
    if (k < 0) return [node, kids.length];
    const kid = kids[k];
    const r = index.get(kid) ;
    if (kid.nodeType === Node.ELEMENT_NODE && kid.nodeName !== "BR" && r.start === o) node = kid;
    else return [node, k];
  }
}

/**
 * 舞台の white-space:normal では消える半角空白（行頭・行末・空白の直後）を、見える空白（U+00A0）にして字の節点に入れる。
 * 消える空白のままだと、そこへ置いたカーソルをブラウザが手前へ寄せ、続けて打った字が空白の前に入る。字数は変わらないので
 * 文字列の位置の対応はそのまま。値（モデル）は半角空白のまま持つ。単語の間の 1 つの空白は舞台と同じ半角空白のまま（折り返しは同じ）。
 */
export const visibleSpaces = (s        )         => s.replace(/^ | $|(?<= ) /g, "\u00a0");

/**
 * 断片を節点にする。shown は断片をつないだ範囲の見せる文字列（visibleSpaces の後。字数は同じ）で、断片の長さで割って使う。
 * 書式の無い断片は字の節点、書式の付く断片は舞台と同じ span.run。
 */
function pieceNodes(doc          , shown        , pieces                      )         {
  let at = 0;
  return pieces.map((p) => {
    const t = doc.createTextNode(shown.slice(at, at + p.text.length));
    at += p.text.length;
    if (p.format === undefined) return t;
    const span = doc.createElement("span");
    span.className = "run";
    span.setAttribute("style", pieceStyle(p.format));
    span.append(t);
    return span;
  });
}

/**
 * 文章 value を、舞台と同じ形の DOM にして root に組む（src/render/html.ts の textHtml と同じ形。末尾の空行には補助の <br>）。
 * runs（色は描く色）があれば、書式の付く字を span.run にする（箇条書きの記号には色だけ）。見える空白にするかどうかは、
 * 今までどおり行（記号の後ろの本文）全体で決めてから断片へ割る。
 */
function build(root             , value        , markers                   , runs                       )       {
  const doc = root.ownerDocument;
  const segs = textSegments(value, markers);
  const text = (a        , b        ) => pieceNodes(doc, visibleSpaces(value.slice(a, b)), runPieces(value, a, b, runs));
  const nodes         = [];
  if (!segs.some((s) => s.marker !== undefined)) {
    segs.forEach((s, i) => {
      if (i > 0) nodes.push(doc.createElement("br"));
      if (s.end > s.start) nodes.push(...text(s.start, s.end));
    });
    const last = segs[segs.length - 1];
    if (last.start === last.end) {
      const aux = doc.createElement("br");
      aux.dataset.edit = AUX;
      nodes.push(aux);
    }
  } else {
    for (const s of segs) {
      const line = doc.createElement("div");
      if (s.marker !== undefined) {
        line.className = "line bullet";
        const marker = Object.assign(doc.createElement("span"), { className: "marker" });
        const item = Object.assign(doc.createElement("span"), { className: "item" });
        marker.append(...pieceNodes(doc, value.slice(s.marker.start, s.marker.end), runPieces(value, s.marker.start, s.marker.end, runs, true)));
        if (s.end > s.marker.end) item.append(...text(s.marker.end, s.end));
        line.append(marker, item);
      } else {
        line.className = "line";
        line.append(...(s.end > s.start ? text(s.start, s.end) : [doc.createElement("br")]));
      }
      nodes.push(line);
    }
  }
  root.replaceChildren(...nodes);
}

/** 画面の点 (x, y) にある字の、DOM の位置（caretPositionFromPoint。無ければ caretRangeFromPoint）。 */
export function caretAt(doc          , x        , y        )                             {
  const d = doc                                                                                                             ;
  if (typeof d.caretPositionFromPoint === "function") {
    const p = d.caretPositionFromPoint(x, y);
    return p === null ? undefined : [p.offsetNode, p.offset];
  }
  const r = doc.caretRangeFromPoint(x, y);
  return r === null ? undefined : [r.startContainer, r.startOffset];
}

/** 舞台の .text の中で、画面の点 (x, y) の字の文字列の位置。点が root の字に無ければ undefined。 */
export function offsetAtPoint(root             , x        , y        )                     {
  const at = caretAt(root.ownerDocument, x, y);
  if (at === undefined || !root.contains(at[0])) return undefined;
  return offsetIn(indexText(root), at[0], at[1]);
}

/**
 * 舞台の .text の、描かれた字の行の塊（画面の座標）。文字の節点ごとの Range の矩形を、縦に重なるものどうしで 1 つにまとめる
 * （行の最初の字から最後の字まで。字間と箇条書きの記号を含む）。
 */
export function glyphLines(root             )            {
  const doc = root.ownerDocument;
  const lines            = [];
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const range = doc.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) {
      if (r.width <= 0 || r.height <= 0) continue;
      const same = lines.findIndex((l) => Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top) > Math.min(l.height, r.height) / 2);
      if (same < 0) {
        lines.push(DOMRect.fromRect(r));
      } else {
        const l = lines[same];
        const left = Math.min(l.left, r.left);
        const top = Math.min(l.top, r.top);
        lines[same] = new DOMRect(left, top, Math.max(l.right, r.right) - left, Math.max(l.bottom, r.bottom) - top);
      }
    }
  }
  return lines;
}

function openText(opts                   , box             )             {
  const doc = box.ownerDocument;
  const markers = opts.markers ?? [];
  const edit = doc.createElement("div");
  edit.dataset.directEdit = opts.id;
  if (opts.source !== null) {
    edit.className = opts.source.className;
    edit.style.cssText = opts.source.style.cssText;
    edit.style.fontFamily = getComputedStyle(opts.source).fontFamily;
    if (opts.source.matches("td, th")) {
      // 表のセル: 書式は <table> から継いでいるので計算後の値を写し、文章と同じ文字の決まり（.text）を当てる。
      edit.className = "text";
      const c = getComputedStyle(opts.source);
      for (const k of COPIED) edit.style[k] = c[k];
    }
    const lang = opts.source.closest("[lang]")?.getAttribute("lang");
    if (lang !== null && lang !== undefined) edit.lang = lang;
  } else {
    edit.className = "text";
  }
  edit.classList.add("ed-direct-text");
  edit.contentEditable = "true";
  edit.spellcheck = false;
  box.append(edit);

  const caret = opts.caret;
  const first = caret === undefined ? { start: 0, end: opts.value.length } : { start: caret, end: caret };
  const runColor = opts.runColor;
  const startRuns = runColor === undefined ? undefined : normalizeRuns(opts.runs ?? [], opts.value.length);
  let history              = startEditHistory({ value: opts.value, ...first, ...(startRuns === undefined ? {} : { runs: startRuns }) });
  let index        = new Map();
  /** 変換を始めたときの選択範囲（変換中だけ）。 */
  let composing                                            ;
  const value = () => history.present.value;
  /** 今の runs（書式の口を使わない編集では undefined）。 */
  const runs = () => (runColor === undefined ? undefined : history.present.runs ?? []);
  /** 描く形の runs（色を描く色にする）。 */
  const drawn = ()                          =>
    runs()?.map(({ color, ...rest }) => {
      const hex = color === undefined ? undefined : runColor (color);
      return hex === undefined ? rest : { ...rest, color: hex };
    });

  /** 今の値で DOM を組み直し、選択範囲を start〜end にする。 */
  const paint = (start        , end        ) => {
    build(edit, value(), markers, drawn());
    index = indexText(edit);
    edit.dataset.value = value();
    const r = runs();
    if (r !== undefined) edit.dataset.runs = JSON.stringify(r);
    select(start, end);
  };
  const select = (start        , end        ) => {
    const sel = doc.getSelection();
    if (sel === null) return;
    const a = locate(edit, index, start);
    const b = locate(edit, index, end);
    sel.setBaseAndExtent(a[0], a[1], b[0], b[1]);
    track();
  };
  /** 選択範囲の目印（data-sel-start、data-sel-end）を今の選択に合わせる。選択が編集要素の外なら変えない。 */
  const track = () => {
    const sel = doc.getSelection();
    if (composing !== undefined || sel === null || sel.anchorNode === null || !edit.contains(sel.anchorNode)) return;
    const s = selection();
    edit.dataset.selStart = String(Math.min(s.start, s.end));
    edit.dataset.selEnd = String(Math.max(s.start, s.end));
    opts.onChange?.();
  };
  doc.addEventListener("selectionchange", track);
  /** 今の選択範囲（文字列の位置。start が選択の起点）。編集要素の外なら末尾。 */
  const selection = ()                                 => {
    const sel = doc.getSelection();
    if (sel === null || sel.anchorNode === null || sel.focusNode === null || !edit.contains(sel.anchorNode) || !edit.contains(sel.focusNode)) {
      return { start: value().length, end: value().length };
    }
    return { start: offsetIn(index, sel.anchorNode, sel.anchorOffset), end: offsetIn(index, sel.focusNode, sel.focusOffset) };
  };
  /** start〜end を insert に置き換えて 1 件積み、組み直す。typed は打鍵（続けて打った文字を 1 件にまとめる）。 */
  const replace = (start        , end        , insert        , typed = false) => {
    const next = replaceRange(value(), start, end, insert);
    const r = runs();
    const moved = r === undefined ? {} : { runs: normalizeRuns(adjustRuns(r, start, end, insert.length), next.value.length) };
    history = pushEdit(history, { value: next.value, start: next.caret, end: next.caret, ...moved }, typed ? Math.min(start, end) : undefined);
    paint(next.caret, next.caret);
  };
  /** 選択範囲に書式を当てて 1 件積む（選択はそのまま）。選択が空か、書式の口を使わない編集なら何もしない。 */
  const format = (op          ) => {
    const r = runs();
    const s = selection();
    if (r === undefined || composing !== undefined || s.start === s.end) return;
    const next = op.type === "flag" ? toggleFlag(r, s.start, s.end, op.flag) : setRunColor(r, s.start, s.end, op.color);
    if (next === r) return;
    history = pushEdit(history, { value: value(), start: s.start, end: s.end, runs: next });
    paint(s.start, s.end);
  };
  const formatState = ()              => {
    const r = runs() ?? [];
    const s = selection();
    return { empty: s.start === s.end, bold: allHave(r, s.start, s.end, "bold"), italic: allHave(r, s.start, s.end, "italic"), color: commonColor(r, s.start, s.end) };
  };
  const travel = (to             ) => {
    history = to;
    paint(history.present.start, history.present.end);
  };
  /** beforeinput の対象の範囲（無ければ今の選択範囲）。 */
  const target = (e            )                                 => {
    const ranges = e.getTargetRanges();
    if (ranges.length === 0) {
      const s = selection();
      return { start: Math.min(s.start, s.end), end: Math.max(s.start, s.end) };
    }
    const ends = ranges.flatMap((r) => [offsetIn(index, r.startContainer, r.startOffset), offsetIn(index, r.endContainer, r.endOffset)]);
    return { start: Math.min(...ends), end: Math.max(...ends) };
  };

  edit.addEventListener("beforeinput", (e) => {
    // 変換中の入力はブラウザに任せる（DOM に触れない）。確定は compositionend で受ける。
    if (e.inputType === "insertCompositionText" || composing !== undefined) return;
    e.preventDefault();
    const t = e.inputType;
    if (t === "historyUndo") return travel(undoEdit(history));
    if (t === "historyRedo") return travel(redoEdit(history));
    const r = target(e);
    if (t === "insertText" || t === "insertReplacementText") {
      const text = e.data ?? e.dataTransfer?.getData("text/plain") ?? "";
      return replace(r.start, r.end, text.replace(/\r\n?/g, "\n"), t === "insertText");
    }
    if (t === "insertParagraph" || t === "insertLineBreak") return replace(r.start, r.end, "\n");
    if (t === "insertFromPaste" || t === "insertFromDrop" || t === "insertFromYank" || t === "insertFromPasteAsQuotation") {
      return replace(r.start, r.end, (e.dataTransfer?.getData("text/plain") ?? e.data ?? "").replace(/\r\n?/g, "\n"));
    }
    if (t.startsWith("delete") && r.end > r.start) replace(r.start, r.end, "");
    // 書式の変更（太字など）は受け付けない。
  });
  // コピーと切り取り: クリップボードへはモデルの選択範囲の文字列（text/plain だけ）を入れる。ブラウザの素の書き出しは、箇条書きの行の
  // 記号と本文（display:flex の別々の箱）の間に改行を足すので、行をまたいで選ぶと元の文字列と違ってしまう。
  // 切り取りは同じ範囲をモデルで空にする（履歴の 1 件）。既定の動きを取り消すので、deleteByCut の beforeinput は来ない。
  const clip = (e                , cut         ) => {
    const s = selection();
    const start = Math.min(s.start, s.end);
    const end = Math.max(s.start, s.end);
    if (composing !== undefined || e.clipboardData === null || end <= start) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", value().slice(start, end));
    if (cut) replace(start, end, "");
  };
  edit.addEventListener("copy", (e) => clip(e, false));
  edit.addEventListener("cut", (e) => clip(e, true));
  edit.addEventListener("compositionstart", () => {
    const s = selection();
    composing = { start: Math.min(s.start, s.end), end: Math.max(s.start, s.end) };
  });
  edit.addEventListener("compositionend", (e) => {
    const at = composing;
    composing = undefined;
    if (at !== undefined) replace(at.start, at.end, e.data ?? "", true);
  });
  edit.addEventListener("keydown", (e) => {
    if (e.isComposing || composing !== undefined || !(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key === "z" || key === "y") {
      e.preventDefault();
      travel(key === "y" || e.shiftKey ? redoEdit(history) : undoEdit(history));
    } else if ((key === "b" || key === "i") && !e.shiftKey) {
      // Ctrl/Cmd+B・I は、書式の口を使える編集では太字・斜体の切り替え。ブラウザの書式の変更はどの編集でも受け付けない。
      e.preventDefault();
      format({ type: "flag", flag: key === "b" ? "bold" : "italic" });
    }
  });
  const close = closer(opts, box, edit, value, () => doc.removeEventListener("selectionchange", track), runs);

  opts.host.append(box);
  edit.focus();
  paint(first.start, first.end);
  return {
    close,
    ...(runColor === undefined ? {} : { format, formatState }),
    selectTo(px        , py        ) {
      const at = caretAt(doc, px, py);
      if (at === undefined || !edit.contains(at[0]) || caret === undefined) return;
      select(caret, offsetIn(index, at[0], at[1]));
    },
  };
}

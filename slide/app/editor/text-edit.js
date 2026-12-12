// 直接テキスト編集（DOM）。舞台の要素の矩形の上に textarea を重ね、舞台と同じ書体・大きさ・太さ・行間・揃え・色で編集させる。
// 舞台は確定のたびに描き直され、プレイヤーが文字を上書きするので、舞台の要素そのものは編集可能にしない（textarea を重ねる）。
// textarea は、要素の矩形に置いた枠（.ed-direct-box）の中に置く。枠は舞台の箱（.el）の内側余白（padding）と上下寄せ
// （縦の flex の justify-content）を computed style から写し、textarea の高さを中身に合わせるので、文字は舞台と同じ内容領域の
// 同じ位置から始まる（中央寄せの title・lead・main でも、開いた直後に文字が上下へ飛ばない）。
// 枠は舞台の寸法の箱（.ed-frame）の中に舞台の座標で置くので、倍率は箱ごと追随する。枠の位置と大きさは要素の矩形とちょうど同じで、
// 枠線（outline）は内側へ引く（外側の縁が矩形に重なる）。編集中は選択の枠とハンドルを出さない（app.ts）ので、見える枠はこの 1 つだけ。
// textarea の中の押下とドラッグは舞台へ届かせない（文字のドラッグ選択・コピー・切り取り・貼り付けはブラウザの素の動きのまま。要素は動かない）。
// 確定は blur か Ctrl/Cmd+Enter、取消は Esc。どちらも done を 1 回だけ呼ぶ（確定は値、取消は undefined）。
// 目印: [data-direct-edit="<要素の id>"]（textarea）、[data-direct-box="<要素の id>"]（編集用の枠）
                                                 

                          
                                                    
                               
  

                                 
                                
                    
             
              
                
                                                                                        
                             
                          
                     
                                
               
                                        
  

/** 写す書式の項目。 */
const COPIED = ["fontFamily", "fontSize", "fontWeight", "lineHeight", "color", "textAlign", "textAlignLast", "letterSpacing", "fontFeatureSettings", "fontKerning", "wordBreak", "lineBreak"]         ;

/** 舞台の箱（.el）から枠へ写す、内容領域と上下寄せの項目。 */
const PLACED = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft", "justifyContent"]         ;

export function openDirectEdit(opts                   )             {
  const doc = opts.host.ownerDocument;
  const box = Object.assign(doc.createElement("div"), { className: "ed-direct-box" });
  const area = Object.assign(doc.createElement("textarea"), { className: "ed-direct", value: opts.value, spellcheck: false });
  area.dataset.directEdit = opts.id;
  box.dataset.directBox = opts.id;
  const { x, y, w, h } = opts.rect;
  Object.assign(box.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  const el = opts.source?.parentElement ?? null;
  if (el !== null) {
    const c = getComputedStyle(el);
    for (const k of PLACED) box.style[k] = c[k];
    if (c.display !== "flex") box.style.justifyContent = "flex-start";
  }
  if (opts.source !== null) {
    const c = getComputedStyle(opts.source);
    for (const k of COPIED) area.style[k] = c[k];
  }
  if (opts.tex) {
    area.style.fontFamily = "inherit";
    area.style.textAlign = "left";
    area.style.textAlignLast = "auto";
  }
  box.style.background = getComputedStyle(opts.stage).backgroundColor;
  box.append(area);
  // textarea の高さを中身に合わせる（中央寄せの枠の中で、舞台の文字と同じ高さの塊にする）。
  // Chrome の textarea の scrollHeight は字形の高さ（行の高さより大きいことがある）まで含むので、
  // 行の高さが決まっていれば、行数 × 行の高さに丸める（舞台の .text の高さと同じになる）。
  const fit = () => {
    area.style.height = "0px";
    const full = area.scrollHeight;
    const line = parseFloat(getComputedStyle(area).lineHeight);
    area.style.height = Number.isFinite(line) && line > 0 ? `${Math.max(1, Math.round(full / line)) * line}px` : `${full}px`;
  };
  area.addEventListener("input", fit);

  let closed = false;
  function close(commit         )       {
    if (closed) return;
    closed = true;
    const value = area.value;
    box.remove();
    opts.done(commit ? value : undefined);
  }
  area.addEventListener("keydown", (e) => {
    // エディタのキー操作（削除、矢印、Ctrl+Z など）に届かせない。文字の入力は奪わない。
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      close(false);
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      close(true);
    }
  });
  area.addEventListener("blur", () => close(true));
  // 舞台のドラッグと選択（.ed-frame の pointerdown）に届かせない（カーソルの位置決めは textarea のまま）。
  // 枠の余白を押しても textarea のフォーカスを外さない（確定にしない）。
  area.addEventListener("pointerdown", (e) => e.stopPropagation());
  box.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (e.target === box) e.preventDefault();
  });
  opts.host.append(box);
  fit();
  area.focus();
  area.select();
  return { close };
}

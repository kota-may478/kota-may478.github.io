// 左のサムネイルの列（DOM）。新しい描画経路は作らず、接続口が返した舞台の HTML の section を複製し、
// プレイヤーと同じ applyStaticStep で最終ステップの静的な状態を当てたものを縮めて出す（図・数式・ページ番号・図の待ち枠と失敗枠もそのまま）。
// 作り直しの判定は view.ts の thumbKey（文書につながない template に読んだ section の HTML ＋ そのスライドのプレイヤー用データ）で、
// 鍵が変わった枚だけを作り直し、そのたびにその枚の data-thumb-rev を 1 増やす。絵はスライドの id ごとに持つ。
// 当てた後の複製からは section と .el の id 属性と data-steps を外す（文書全体から id で引く箇所と、.slide[data-steps] を数える箇所に当たらない）。
// 列の骨格（枚数と番号）はいつも deck から作り、絵は id で引けるものだけを置く（舞台の枚数が deck と合わない間も）。
// 並べ替えは pointer イベントのドラッグ（4px 未満の動きはクリック）で、HTML5 のドラッグ＆ドロップは使わない。
// 目印: [data-slide-index="<i>"]（枚のボタン。aria-current、data-thumb-rev）、[data-thumb-picture]（絵の入れ物）
import { applyStaticStep } from "../player/runtime.js";
                                                      
import { thumbKey } from "./view.js";

/** ドラッグとみなす動きの下限（px）。 */
const DRAG_MIN = 4;

                             
                                
                            
                                     
                                       
  

                                                                

                      
                                             
                                                     
                                                                                     
                                                                                 
  

/** サムネイルの列を list（ol）に作る。width は舞台の幅（縮める倍率の元）。 */
export function startThumbs(list                  , stageWidth        , handlers               )         {
  const doc = list.ownerDocument;
  const cache = new Map               ();
  /** 列に出している id の並び（改行で区切る）と、選んでいる枚。 */
  let shownIds                    ;
  let shownCurrent = -1;
  const thumbWidth = () => parseFloat(getComputedStyle(list).getPropertyValue("--ab-thumb-w")) || 168;

  function picture(section         , slide                              )              {
    const clone = doc.importNode(section, true)               ;
    applyStaticStep(doc, clone, slide, slide.stepCount - 1);
    clone.removeAttribute("id");
    clone.removeAttribute("data-steps");
    clone.hidden = false;
    for (const el of clone.querySelectorAll(":scope > .el[id]")) el.removeAttribute("id");
    const stage = Object.assign(doc.createElement("div"), { className: "stage" });
    stage.style.transform = `scale(${thumbWidth() / stageWidth})`;
    stage.append(clone);
    const pic = Object.assign(doc.createElement("div"), { className: "ed-thumb-pic" });
    pic.dataset.thumbPicture = "";
    pic.append(stage);
    return pic;
  }

  // ---- ドラッグ ----
  let drag                                                                      ;
  let suppressClick = false;
  const items = () => [...list.children]                   ;
  const clearMarks = () => items().forEach((li) => li.classList.remove("ed-drop-before", "ed-drop-after"));

  function onMove(e              )       {
    if (drag === undefined) return;
    if (!drag.active && Math.abs(e.clientY - drag.y) < DRAG_MIN) return;
    drag.active = true;
    const lis = items();
    const others = lis.map((_, i) => i).filter((i) => i !== drag .from);
    const mid = (i        ) => {
      const r = lis[i].getBoundingClientRect();
      return r.top + r.height / 2;
    };
    drag.to = others.filter((i) => mid(i) < e.clientY).length;
    clearMarks();
    if (others.length === 0) return;
    if (drag.to < others.length) lis[others[drag.to]].classList.add("ed-drop-before");
    else lis[others[others.length - 1]].classList.add("ed-drop-after");
  }
  function onUp()       {
    doc.removeEventListener("pointermove", onMove);
    doc.removeEventListener("pointerup", onUp);
    doc.removeEventListener("pointercancel", onUp);
    const done = drag;
    drag = undefined;
    clearMarks();
    if (done === undefined || !done.active) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    if (done.to !== done.from) handlers.move(done.from, done.to);
  }
  list.addEventListener("pointerdown", (e) => {
    const button = (e.target               ).closest             ("[data-slide-index]");
    if (button === null || e.button !== 0) return;
    const from = Number(button.dataset.slideIndex);
    drag = { from, y: e.clientY, to: from, active: false };
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    doc.addEventListener("pointercancel", onUp);
  });

  return {
    paint(stageHtml, player) {
      const template = doc.createElement("template");
      template.innerHTML = stageHtml;
      const sections = [...template.content.children].filter((n) => n.classList.contains("slide"));
      sections.forEach((section, i) => {
        const slide = player.slides[i];
        if (slide === undefined || section.id === "") return;
        const key = thumbKey(section.outerHTML, slide);
        const entry = cache.get(section.id);
        if (entry?.key === key) return;
        cache.set(section.id, { key, rev: (entry?.rev ?? 0) + 1, picture: picture(section, slide) });
      });
      // 消えたスライドの絵は捨てる（舞台が古い間は paint が呼ばれないので、直前の絵はそのまま残る）。
      const live = new Set(sections.map((n) => n.id));
      for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
    },
    show(slides, current, stale) {
      list.classList.toggle("ed-stale", stale);
      const ids = slides.map((s) => s.id).join("\n");
      // id の並びが前回と同じなら枚の節点は作り直さない（押した枚のフォーカスと列のスクロールを保つ）。並びが変わったときだけ作り直す。
      const rebuilt = ids !== shownIds;
      if (rebuilt) {
        shownIds = ids;
        list.replaceChildren(...slides.map((s, i) => {
          const button = Object.assign(doc.createElement("button"), { type: "button", title: s.id });
          button.className = "ed-thumb";
          button.dataset.slideIndex = String(i);
          button.setAttribute("aria-label", `スライド ${i + 1}（${s.id}）`);
          button.addEventListener("click", () => {
            if (!suppressClick) handlers.pick(i);
          });
          const li = doc.createElement("li");
          li.append(Object.assign(doc.createElement("span"), { className: "ed-thumb-num", textContent: String(i + 1) }), button);
          return li;
        }));
      }
      const buttons = [...list.querySelectorAll                   (":scope > li > [data-slide-index]")];
      slides.forEach((s, i) => {
        const button = buttons[i];
        const entry = cache.get(s.id);
        button.dataset.thumbRev = String(entry?.rev ?? 0);
        button.setAttribute("aria-current", String(i === current));
        const pic = entry?.picture ?? (button.firstElementChild ?? Object.assign(doc.createElement("div"), { className: "ed-thumb-pic" }));
        if (button.firstElementChild !== pic) button.replaceChildren(pic);
      });
      // 今の枚が列の見える範囲に入るようにする（選ぶ枚が替わったときと、列を作り直したときだけ）。
      if (rebuilt || current !== shownCurrent) buttons[current]?.scrollIntoView({ block: "nearest" });
      shownCurrent = current;
    },
  };
}

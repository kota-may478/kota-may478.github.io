// 左のサムネイルの列（DOM）。新しい描画経路は作らず、接続口が返した舞台の HTML の section を複製し、
// プレイヤーと同じ applyStaticStep で最終ステップの静的な状態を当てたものを縮めて出す（図・数式・ページ番号・図の待ち枠と失敗枠もそのまま）。
// 作り直しの判定は view.ts の thumbKey（文書につながない template に読んだ section の HTML ＋ そのスライドのプレイヤー用データ）で、
// 鍵が変わった枚だけを作り直し、そのたびにその枚の data-thumb-rev を 1 増やす。絵はスライドの id ごとに持つ。
// 当てた後の複製からは section と .el の id 属性と data-steps を外す（文書全体から id で引く箇所と、.slide[data-steps] を数える箇所に当たらない）。
// 動画は操作部品（controls）を外し、再生しない。この複製の関数（staticClone）は PDF の印刷層（print.ts）も使う。
// 列の骨格（枚数と番号）はいつも deck から作り、絵は id で引けるものだけを置く（舞台の枚数が deck と合わない間も）。
// 並べ替えはマウスとペンの pointer イベントのドラッグ（4px 未満の動きはクリック）で、HTML5 のドラッグ＆ドロップは使わない。
// 指（pointerType が touch）ではドラッグを始めず、上下のスワイプは列の送りにする（枚とステップのボタンは touch-action:pan-y。page.ts）。
// 指の並べ替えはスライドのメニューの「上へ／下へ」で行う。pointercancel（ブラウザが送りに替えたときなど）は並べ替えを確定しない。
// ステップ: 選んでいる枚のステップが 2 つ以上なら、その枚の li の中、枚のボタンの下に、ステップごとの小さいサムネイルを字下げして出す
// （1 つなら出さない）。絵は枚の絵と同じ作り方（舞台の section の複製にそのステップを当てる）で、枚の鍵（thumbKey）ごとに持ち、
// 鍵が変わった枚だけを作り直す（ステップとスライドの切り替えでは作り直さず、data-thumb-rev も増やさない）。ステップの一覧だけを
// 付け替え、枚の li とボタンは作り直さない。ステップのボタンからは並べ替えのドラッグを始めない。
// デッキを閉じるとき（Web 版の一覧へ戻る）は dispose で列の聞き手を外す（次のデッキの startThumbs が聞き手を重ねない）。
// 目印: [data-slide-index="<i>"]（枚のボタン。aria-current、data-thumb-rev）、[data-thumb-picture]（絵の入れ物）、
//   [data-step-list]（ステップの一覧）の [data-step="<s>"]（ステップのボタン。aria-current）
import { applyStaticStep } from "../player/runtime.js";
                                                                      
import { thumbKey } from "./view.js";

/** ドラッグとみなす動きの下限（px）。 */
const DRAG_MIN = 4;

                             
                                
                            
                                     
                                       
                            
                        
  

/** 枚の絵。section と slide はステップの絵の材料、steps はステップの絵（初めて出すときに作る）。 */
                                                                                                                        

                      
                                             
                                                     
     
                                                                                 
                                    
     
                                                                                                                            
                                                                
                  
  

/**
 * 舞台の section の、ステップ step の静的な状態を当てた複製（見える状態）。section と .el の id 属性と data-steps を外し、
 * 動画は操作部品を外す（再生しない）。サムネイルと PDF の印刷層（print.ts）が使う。
 */
export function staticClone(doc          , section         , slide        , step        , stage        )              {
  const clone = doc.importNode(section, true)               ;
  applyStaticStep(doc, clone, slide, step, stage);
  clone.removeAttribute("id");
  clone.removeAttribute("data-steps");
  clone.hidden = false;
  for (const el of clone.querySelectorAll(":scope > .el[id]")) el.removeAttribute("id");
  for (const video of clone.querySelectorAll("video")) video.removeAttribute("controls");
  return clone;
}

/** サムネイルの列を list（ol）に作る。stage は舞台の寸法（縮める倍率の元と、要素の配置の換算）。 */
export function startThumbs(list                  , stage        , handlers               )         {
  const doc = list.ownerDocument;
  const cache = new Map               ();
  /** 列に出している id の並び（改行で区切る）と、選んでいる枚。 */
  let shownIds                    ;
  let shownCurrent = -1;
  let shownStep = -1;
  const thumbWidth = () => parseFloat(getComputedStyle(list).getPropertyValue("--ab-thumb-w")) || 168;
  const stepWidth = () => parseFloat(getComputedStyle(list).getPropertyValue("--ab-step-thumb-w")) || 128;

  /** 枚の絵（最終ステップ）。 */
  function picture(section         , slide        )              {
    const pic = drawn(section, slide, slide.stepCount - 1, thumbWidth(), "ed-thumb-pic");
    pic.dataset.thumbPicture = "";
    return pic;
  }

  /** section の複製に step を当てて、幅 width に縮めた絵（クラス className の入れ物）。 */
  function drawn(section         , slide        , step        , width        , className        )              {
    const clone = staticClone(doc, section, slide, step, stage);
    const frame = Object.assign(doc.createElement("div"), { className: "stage" });
    frame.style.transform = `scale(${width / stage.width})`;
    frame.append(clone);
    const pic = Object.assign(doc.createElement("div"), { className });
    pic.append(frame);
    return pic;
  }

  /** 枚のステップの絵（初めて求められたときに作り、鍵が変わるまで使い回す）。 */
  function stepPictures(entry       )                {
    entry.steps ??= Array.from({ length: entry.slide.stepCount }, (_, s) => drawn(entry.section, entry.slide, s, stepWidth(), "ed-step-pic"));
    return entry.steps;
  }

  /** ステップの一覧（ol）。count はステップの数、entry は枚の絵（無ければ絵の無い枠）。 */
  function stepList(count        , entry                   )                   {
    const pics = entry !== undefined && entry.slide.stepCount === count ? stepPictures(entry) : [];
    const ol = Object.assign(doc.createElement("ol"), { className: "ed-steps" });
    ol.dataset.stepList = "";
    ol.append(...Array.from({ length: count }, (_, s) => {
      const button = Object.assign(doc.createElement("button"), { type: "button", className: "ed-step" });
      button.dataset.step = String(s);
      button.setAttribute("aria-label", `ステップ ${s}`);
      button.addEventListener("click", () => handlers.step(s));
      const frame = Object.assign(doc.createElement("span"), { className: "ed-step-frame" });
      frame.append(pics[s] ?? Object.assign(doc.createElement("div"), { className: "ed-step-pic" }));
      button.append(Object.assign(doc.createElement("span"), { className: "ed-step-num", textContent: String(s) }), frame);
      const li = doc.createElement("li");
      li.append(button);
      return li;
    }));
    return ol;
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
  /** ドラッグを終える（受け手を外し、印を消す）。終えたドラッグを返す。 */
  function stop()              {
    doc.removeEventListener("pointermove", onMove);
    doc.removeEventListener("pointerup", onUp);
    doc.removeEventListener("pointercancel", stop);
    const done = drag;
    drag = undefined;
    clearMarks();
    return done;
  }
  function onUp()       {
    const done = stop();
    if (done === undefined || !done.active) return;
    suppressClick = true;
    setTimeout(() => (suppressClick = false), 0);
    if (done.to !== done.from) handlers.move(done.from, done.to);
  }
  const listening = new AbortController();
  list.addEventListener("pointerdown", (e) => {
    const button = (e.target               ).closest             ("[data-slide-index]");
    if (button === null || e.button !== 0 || e.pointerType === "touch") return;
    const from = Number(button.dataset.slideIndex);
    drag = { from, y: e.clientY, to: from, active: false };
    doc.addEventListener("pointermove", onMove);
    doc.addEventListener("pointerup", onUp);
    doc.addEventListener("pointercancel", stop);
  }, { signal: listening.signal });

  return {
    dispose() {
      stop();
      listening.abort();
      cache.clear();
      list.replaceChildren();
      list.classList.remove("ed-stale");
    },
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
        cache.set(section.id, { key, rev: (entry?.rev ?? 0) + 1, picture: picture(section, slide), section, slide });
      });
      // 消えたスライドの絵は捨てる（舞台が古い間は paint が呼ばれないので、直前の絵はそのまま残る）。
      const live = new Set(sections.map((n) => n.id));
      for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
    },
    show(slides, current, stale, steps) {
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
      // ステップの一覧: 選んでいる枚の li にだけ置く。枚・ステップの数・絵の版が同じなら節点を保ち、押された印だけを替える。
      const old = list.querySelector                  (":scope > li > [data-step-list]");
      const host = buttons[current]?.parentElement ?? null;
      if (steps.count < 2 || host === null) {
        old?.remove();
      } else {
        const entry = cache.get(slides[current].id);
        const sig = `${slides[current].id}\n${steps.count}\n${entry?.rev ?? 0}`;
        const ol = old !== null && old.dataset.sig === sig ? old : stepList(steps.count, entry);
        ol.dataset.sig = sig;
        if (ol !== old) old?.remove();
        if (ol.parentElement !== host) host.append(ol);
        for (const b of ol.querySelectorAll             ("[data-step]")) b.setAttribute("aria-current", String(Number(b.dataset.step) === steps.current));
      }
      // 今の枚が列の見える範囲に入るようにする（選ぶ枚が替わったときと、列を作り直したときだけ）。
      // ステップが替わったときは、今のステップの小さいサムネイルも見える範囲に入れる（上下キーで移ったとき）。
      const moved = rebuilt || current !== shownCurrent;
      if (moved) buttons[current]?.scrollIntoView({ block: "nearest" });
      if ((moved || steps.current !== shownStep) && steps.count >= 2) {
        host?.querySelector             (`[data-step-list] [data-step="${steps.current}"]`)?.scrollIntoView({ block: "nearest" });
      }
      shownCurrent = current;
      shownStep = steps.current;
    },
  };
}

// エディタの画面のメニュー（ドロップダウン）。上部のメニューと、ツールバーの倍率の入口が使う。
// メニューは「ボタン（目印 data-menu="<名前>"）＋ 項目の一覧（.ed-dropdown）」で、一度に開くのは 1 つだけ。
// ボタンで開閉し、項目を押すと閉じてから onPick に項目の dataset を渡す。外を押すと閉じる。Esc は app.ts が closeMenus で閉じる。
// 項目の目印（data-menu-item、data-layout、data-zoom-choice）と動作は呼ぶ側が決める（ここは開閉と DOM だけを持つ）。
// 中身は定数の文言と、呼ぶ側が渡す名前（テーマのレイアウト名など）だけで、textContent で入れる（アイコンは icons.ts の定数）。
// 開いた一覧が画面の右か下へ出るときだけ、narrow.ts の fitDropdown の量で左へ寄せ（style.left）、高さを抑える（style.maxHeight）。
// 収まっているメニューには style を付けない。閉じるときに寄せを消す。
// 一覧の計算済みの position が fixed のとき（狭い画面のツールバーの倍率の一覧。page.ts）は、narrow.ts の placeDropdown で
// ボタンの矩形から画面基準で置く（style.left・style.top・style.maxHeight）。一覧の外がスクロールしたら置き直し、ボタンの真ん中が
// スクロールした入れ物の見える範囲から外れたときだけ閉じる。画面の大きさが変わったら（回転、960px をまたぐ幅の変化）、
// 開いたときに画面基準で置いた一覧は閉じる（置いたかどうかは開いた時点で決め、resize の後の計算済みの position では決めない）。
// 絶対配置の一覧（メニューの行の 6 つ）は、画面の大きさが変わっても閉じない。
import { fitDropdown, placeDropdown } from "./narrow.js";

/** 項目。data は項目のボタンの dataset、checked は選ばれている印（aria-checked）。heading は見出し、"sep" は区切り線。 */
                                                                                                                                           

                        
                                   
               
                                                            
                
                
                     
                    
  

/** 今開いているメニュー。placed は、開いたときに画面基準で置いたか（place を通ったか）。 */
let open                                                                               ;

function setOpen(next                                                              )       {
  if (open !== undefined) {
    open.list.hidden = true;
    open.list.style.left = "";
    open.list.style.top = "";
    open.list.style.maxHeight = "";
    open.button.setAttribute("aria-expanded", "false");
  }
  open = next === undefined ? undefined : { ...next, placed: false };
  if (open !== undefined) {
    open.list.hidden = false;
    open.button.setAttribute("aria-expanded", "true");
    open.placed = fixed(open.list);
    if (open.placed) place(open);
    else fit(open.list);
  }
}

const fixed = (list             )          => getComputedStyle(list).position === "fixed";

/** fixed の一覧を、ボタンの左下に画面基準で置く。 */
function place({ button, list }                                                  )       {
  const view = list.ownerDocument.documentElement;
  list.style.maxHeight = "";
  const r = list.getBoundingClientRect();
  const { left, top, maxHeight } = placeDropdown(button.getBoundingClientRect(), { w: r.width, h: r.height }, { w: view.clientWidth, h: view.clientHeight });
  list.style.left = `${left}px`;
  list.style.top = `${top}px`;
  if (maxHeight !== undefined) list.style.maxHeight = `${maxHeight}px`;
}

/** 開いた一覧を画面の中へ寄せる（収まっていれば何も付けない）。 */
function fit(list             )       {
  const view = list.ownerDocument.documentElement;
  const { shift, maxHeight } = fitDropdown(list.getBoundingClientRect(), { w: view.clientWidth, h: view.clientHeight });
  if (shift !== 0) list.style.left = `${list.offsetLeft - shift}px`;
  if (maxHeight !== undefined) list.style.maxHeight = `${maxHeight}px`;
}

/** 開いているメニューを閉じる。閉じたら true（Esc を先にメニューへ使ったか）。 */
export function closeMenus()          {
  if (open === undefined) return false;
  setOpen(undefined);
  return true;
}

/** メニューが開いているか。 */
export const menuOpen = ()          => open !== undefined;

function itemNode(doc          , item          )              {
  if (item === "sep") return doc.createElement("hr");
  if ("heading" in item) return Object.assign(doc.createElement("div"), { className: "ed-dropdown-label", textContent: item.heading });
  const button = Object.assign(doc.createElement("button"), { type: "button", textContent: item.label });
  button.setAttribute("role", "menuitem");
  Object.assign(button.dataset, item.data);
  if (item.checked !== undefined) button.setAttribute("aria-checked", String(item.checked));
  if (item.shortcut !== undefined) button.append(Object.assign(doc.createElement("span"), { className: "ed-shortcut", textContent: item.shortcut }));
  return button;
}

/** host（.ed-menu の入れ物）にメニューを 1 つ作る。項目を押すと onPick にその dataset を渡す。 */
export function createMenu(host             , spec          , onPick                              )                                                   {
  const doc = host.ownerDocument;
  const button = Object.assign(doc.createElement("button"), { type: "button", className: spec.className ?? "ed-menu-button" });
  if (spec.html !== undefined) button.innerHTML = spec.html;
  else button.textContent = spec.label;
  button.title = spec.label;
  button.dataset.menu = spec.name;
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  const list = Object.assign(doc.createElement("div"), { className: "ed-dropdown", hidden: true });
  list.setAttribute("role", "menu");
  list.append(...spec.items.map((item) => itemNode(doc, item)));
  host.append(button, list);
  button.addEventListener("click", () => setOpen(open?.button === button ? undefined : { button, list }));
  // 別のメニューが開いている間は、ボタンに乗るだけで切り替える。
  button.addEventListener("pointerenter", () => {
    if (open !== undefined && open.button !== button && open.button.classList.contains("ed-menu-button") && button.classList.contains("ed-menu-button")) setOpen({ button, list });
  });
  list.addEventListener("click", (e) => {
    const target = (e.target               ).closest                   ("button");
    if (target === null || target.disabled) return;
    setOpen(undefined);
    onPick(target.dataset);
  });
  return { button, list };
}

/**
 * 外を押したら閉じる（メニューの入れ物の中は除く）。fixed の一覧は、一覧の外のスクロールで置き直し、ボタンが
 * スクロールした入れ物の見える範囲から外れたら閉じる。画面基準で置いた一覧は、画面の大きさが変わったら閉じる。文書ごとに 1 回呼ぶ。
 */
export function closeOnOutside(doc          )       {
  doc.defaultView?.addEventListener("resize", () => {
    if (open?.placed === true) setOpen(undefined);
  });
  doc.addEventListener("scroll", (e) => {
    if (open === undefined || !fixed(open.list)) return;
    const target = e.target;
    if (target instanceof Node && open.list.contains(target)) return;
    if (target instanceof Element && target.contains(open.button)) {
      const b = open.button.getBoundingClientRect();
      const s = target.getBoundingClientRect();
      const x = (b.left + b.right) / 2;
      if (x < s.left || x > s.right) return void setOpen(undefined);
    }
    place(open);
  }, true);
  doc.addEventListener("pointerdown", (e) => {
    if (open === undefined) return;
    const host = open.button.parentElement;
    if (host !== null && host.contains(e.target        )) return;
    setOpen(undefined);
  }, true);
}

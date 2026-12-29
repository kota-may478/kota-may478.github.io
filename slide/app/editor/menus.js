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
// サブメニュー（配置のメニューの「重なり」「整列」「等間隔」）: 親の項目（目印 data-submenu="<名前>"、aria-haspopup と aria-expanded）と、
// その直後の入れ物（目印 data-submenu-list="<名前>"、.ed-submenu。子の項目は初めから DOM にあり、閉じている間は hidden）。
// 開くサブメニューは一度に 1 つで、メニューを閉じると一緒に閉じる。入れ物の計算済みの position が fixed（従来の幅。page.ts）なら
// 親の右に画面基準で置き（narrow.ts の placeSubmenu）、親に乗る（pointerenter）か押すと開く（押しても閉じない）。
// fixed でなければ（狭い画面）一覧の中のその場に展開し、親を押すたびに開閉して、そのたびに一覧を画面の中へ寄せ直す（中はスクロールする）。
// 画面基準のサブメニューは、一覧のスクロールと画面の大きさの変化で閉じる（展開は画面の大きさの変化でだけ閉じる）。
// 子の項目を押すと、ほかの項目と同じくメニュー全体を閉じてから onPick を呼ぶ。親を押しても onPick は呼ばない。
// 一覧のキー操作（一覧の keydown。処理したキーだけ preventDefault と stopPropagation で止める）: ↓↑ は同じ階の使える項目の間で
// フォーカスを動かし、→ は親の上でサブメニューを開いて最初の使える子へ、← は子の上でサブメニューを閉じて親へ戻る。
// Enter・Space（ボタンの作動）・Tab（フォーカスの移動）・Esc（app.ts の closeMenus）はここでは扱わない。
import { fitDropdown, placeDropdown, placeSubmenu } from "./narrow.js";

/**
 * 項目。data は項目のボタンの dataset、checked は選ばれている印（aria-checked）。heading は見出し、"sep" は区切り線。
 * submenu はサブメニュー（親の項目の文言 label、目印の名前 submenu、子の項目 items）。
 */
                      
                                                                                         
                                                         
                       
          

                        
                                   
               
                                                            
                
                
                     
                    
  

/** 今開いているメニュー。placed は、開いたときに画面基準で置いたか（place を通ったか）、hover は乗って切り替わったか。 */
let open                                                                                               ;
/** 今開いているサブメニュー（親の項目と入れ物）。開いているメニューの中にだけある。 */
let sub                                                              ;

/** サブメニューを開く（next）か閉じる（undefined）。開くのは一度に 1 つ。 */
function setSub(next                                                              )       {
  if (sub !== undefined) {
    sub.list.hidden = true;
    sub.list.style.left = "";
    sub.list.style.top = "";
    sub.list.style.maxHeight = "";
    sub.parent.setAttribute("aria-expanded", "false");
  }
  sub = next;
  if (sub !== undefined) {
    sub.list.hidden = false;
    sub.parent.setAttribute("aria-expanded", "true");
    if (fixed(sub.list)) placeSub(sub);
  }
  // その場の展開は一覧の高さを変えるので、開いている一覧を画面の中へ寄せ直す。
  if (open !== undefined && !open.placed) {
    open.list.style.maxHeight = "";
    fit(open.list);
  }
}

/** 画面基準のサブメニューを、親の項目の右（入らなければ左）に置く。 */
function placeSub({ parent, list }                                                  )       {
  const view = list.ownerDocument.documentElement;
  list.style.maxHeight = "";
  const r = list.getBoundingClientRect();
  const { left, top, maxHeight } = placeSubmenu(parent.getBoundingClientRect(), { w: r.width, h: r.height }, { w: view.clientWidth, h: view.clientHeight });
  list.style.left = `${left}px`;
  list.style.top = `${top}px`;
  if (maxHeight !== undefined) list.style.maxHeight = `${maxHeight}px`;
}

function setOpen(next                                                              , hover = false)       {
  if (sub !== undefined) setSub(undefined);
  if (open !== undefined) {
    open.list.hidden = true;
    open.list.style.left = "";
    open.list.style.top = "";
    open.list.style.maxHeight = "";
    open.button.setAttribute("aria-expanded", "false");
  }
  open = next === undefined ? undefined : { ...next, placed: false, hover };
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

/** 開いているメニューを閉じる。閉じたら true（Esc を先にメニューへ使ったか）。フォーカスが一覧の中にあれば、メニューのボタンへ戻す。 */
export function closeMenus()          {
  if (open === undefined) return false;
  const { button, list } = open;
  const focused = list.ownerDocument.activeElement;
  setOpen(undefined);
  if (focused instanceof Node && list.contains(focused)) button.focus();
  return true;
}

/** メニューが開いているか。 */
export const menuOpen = ()          => open !== undefined;

/** 項目の節点（サブメニューは親の項目と入れ物の 2 つ）。 */
function itemNodes(doc          , item          )                {
  if (item === "sep") return [doc.createElement("hr")];
  if ("heading" in item) return [Object.assign(doc.createElement("div"), { className: "ed-dropdown-label", textContent: item.heading })];
  if ("submenu" in item) {
    const parent = Object.assign(doc.createElement("button"), { type: "button", className: "ed-submenu-parent", textContent: item.label });
    parent.setAttribute("role", "menuitem");
    parent.setAttribute("aria-haspopup", "menu");
    parent.setAttribute("aria-expanded", "false");
    parent.dataset.submenu = item.submenu;
    const list = Object.assign(doc.createElement("div"), { className: "ed-submenu", hidden: true });
    list.setAttribute("role", "menu");
    list.setAttribute("aria-label", item.label);
    list.dataset.submenuList = item.submenu;
    list.append(...item.items.flatMap((child) => itemNodes(doc, child)));
    return [parent, list];
  }
  const button = Object.assign(doc.createElement("button"), { type: "button", textContent: item.label });
  button.setAttribute("role", "menuitem");
  Object.assign(button.dataset, item.data);
  if (item.checked !== undefined) button.setAttribute("aria-checked", String(item.checked));
  if (item.shortcut !== undefined) button.append(Object.assign(doc.createElement("span"), { className: "ed-shortcut", textContent: item.shortcut }));
  return [button];
}

/** 親の項目 parent のサブメニューの入れ物。 */
const subListOf = (parent             )              => parent.nextElementSibling               ;

/** 一覧 list の中で、node と同じ階の使える項目（サブメニューの中ならその入れ物の直下、そうでなければ一覧の直下）。 */
function levelItems(list             , node             )                      {
  const level = node.closest             ("[data-submenu-list]") ?? list;
  return [...level.children].filter((n)                         => n instanceof HTMLButtonElement && !n.disabled);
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
  list.append(...spec.items.flatMap((item) => itemNodes(doc, item)));
  host.append(button, list);
  button.addEventListener("click", () => {
    if (open?.button !== button) return setOpen({ button, list });
    if (open.hover) {
      open.hover = false;
      return;
    }
    setOpen(undefined);
  });
  // 別のメニューが開いている間は、ボタンに乗るだけで切り替える。
  button.addEventListener("pointerenter", () => {
    if (open !== undefined && open.button !== button && open.button.classList.contains("ed-menu-button") && button.classList.contains("ed-menu-button")) setOpen({ button, list }, true);
  });
  list.addEventListener("click", (e) => {
    const target = (e.target               ).closest                   ("button");
    if (target === null || target.disabled) return;
    if (target.dataset.submenu !== undefined) {
      // 親の項目: 画面基準のサブメニューは開くだけ（乗って開いた後の押下で閉じない）、その場の展開は開閉する。
      const child = subListOf(target);
      if (sub?.parent !== target) setSub({ parent: target, list: child });
      else if (!fixed(child)) setSub(undefined);
      return;
    }
    setOpen(undefined);
    onPick(target.dataset);
  });
  // 従来の幅（画面基準のサブメニュー）では、親の項目に乗ると開く。
  list.addEventListener("pointerover", (e) => {
    const target = (e.target               ).closest                   ("[data-submenu]");
    if (target === null || target.disabled || sub?.parent === target || !fixed(subListOf(target))) return;
    setSub({ parent: target, list: subListOf(target) });
  });
  list.addEventListener("keydown", (e) => {
    const node = e.target;
    if (!(node instanceof HTMLButtonElement) || !list.contains(node)) return;
    let to                               ;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = levelItems(list, node);
      const at = items.indexOf(node);
      to = items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length];
    } else if (e.key === "ArrowRight" && node.dataset.submenu !== undefined) {
      const child = subListOf(node);
      if (sub?.parent !== node) setSub({ parent: node, list: child });
      to = [...child.children].find((n)                         => n instanceof HTMLButtonElement && !n.disabled);
    } else if (e.key === "ArrowLeft" && sub !== undefined && sub.list.contains(node)) {
      to = sub.parent;
      setSub(undefined);
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    to?.focus();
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
    // 開いたサブメニュー（画面基準もその場の展開も）は、画面の大きさが変わったら閉じる。
    else if (sub !== undefined) setSub(undefined);
  });
  doc.addEventListener("scroll", (e) => {
    const target = e.target;
    // 画面基準のサブメニューは、その外（一覧など）がスクロールしたら閉じる（親の項目から離れるため）。
    if (sub !== undefined && fixed(sub.list) && !(target instanceof Node && sub.list.contains(target))) setSub(undefined);
    if (open === undefined || !fixed(open.list)) return;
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

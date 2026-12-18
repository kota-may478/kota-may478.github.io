// デッキのページの中の Ipe のパネル。解錠の後に DOM で足す（殻 src/editor/page.ts は変えない）。2 つの部分がある:
// 色と形と書体は、殻が置く外側の見た目の値（page.ts の CSS のカスタムプロパティ --ab-*）を使う。
//   右の作業パネルの「Ipeパネル」のタブ（[data-panel-body="figures"]）
//                 図の選択欄（デッキの assets/ の下の .ipe）、「Ipe で開く」、状態の 1 行（「状態: 」と「組版完了」「組版不要」「組版未完了」の
//                 どれか）、ログの欄（理由とログの抜き出し）、「各図の状態:」の一覧（図ごとの状態と理由）。エディタで選んだ ipe 要素の
//                 「Ipe で開く」は、戻り値の open で同じ道を通る
//   重ねる枠      開いたときだけ出る。帯（図の名前、「広げる／戻す」「閉じる」、保存の結果）と、iframe（ipe/frame.html?figure=<図>&frame=<枠の ID>）
// 状態の 1 行とログの欄は、選択欄で選んでいる図のもの（舞台の選択には連動しない）。判定は figure-pictures.ts の純関数 figureStatus で、
// 入力は最後に受けた図ごとの状態（showPictures）と、選択欄の図が開いた枠で開いているときだけの印（未保存、保存の失敗、組版と保存の
// 要求が飛んでいる、直近の組版）。選択欄が替わったとき、状態の全部が届いたとき、選べる図が入れ替わったとき、枠を開いた・閉じたとき、
// 未保存かどうかが替わったとき、組版と保存の要求の前後で出し直す。図が 1 つも無いときは、状態の 1 行とログの欄を出さない。
// 開くと、重ねる枠の中の iframe に無改造の Ipe が起き、図を GitHub から読む（図の置き場 figure-store.ts。独立したページへは遷移しない）。
// 組版サービスがあり、図に文字があれば、開いた直後に組版する（Ipe の run_latex）。開いた直後の組版も、Ipe の中で手で求めた組版も、
// 開いた枠専用の組版の口を通り、そこで要求の前後（飛んでいる間）と直近の組版の結果を持つ（例外でも飛んでいる印は戻す）。
// 未保存かどうかは、iframe の入口（ipe-frame.ts）が Ipe の題名を付ける口を包んで、枠の口の modified で知らせる。最後の保存が
// GitHub 側で失敗したままであることと、保存の往復中であることは、ここで重ねる（保存が通ったら失敗の記録を消す）。
// 直近の組版の失敗は、未保存かどうかが替わったとき、保存が通ったとき、枠を閉じたときに消す。
// 保存は Ipe の保存（Ctrl+S）で、置き場が版の照合つきで同じ .ipe へコミットする（相手側が変わっていれば 409）。
// 保存が通ったら、保存したバイト列と新しい版を saved へ渡す（ページのメモリ → 図の絵の置き場 → 再検証と再描画）。
// 閉じるときは iframe を外すだけで、図の絵には何も知らせない（版が変わっていなければ絵を作り直さない）。閉じたことは closed で知らせる
// （共同編集はパネルが開いている間、外の変更を当てずに待つ。開いている図を外の版で黙って置き換えない）。
// 未保存（Ipe の中の未保存、または最後の保存の GitHub 側の失敗）のまま「閉じる」を押したときと、別の図（同じ図の開き直しを含む）を
// 開こうとしたときは、確認の層（見た目はデッキ一覧へ戻る確認と同じ .ed-leave 系）を出す。ボタンは捨てる側と「やめる」の 2 つで、
// 捨てる側を選んだときだけ今までどおり閉じる（別の図・同じ図を開こうとしていたなら、続けてその図を開く）。「やめる」と Esc では
// 枠も図も選択欄もそのまま。保存の要求が飛んでいるだけのときは確認を出さない（要求は枠を外しても続く）。層が出ている間のキーは
// エディタへ渡さない（window の捕捉の段で止める。Esc は「やめる」、Tab は層の中で回す）。
// 外の変更で図が増えた・消えたときは、setFigures で選べる図を入れ替える（開いている図はそのまま）。
// デッキ一覧へ戻るときは dispose で部品と目印を外す（開いた枠は閉じない。戻るのは枠が開いていない間だけ。src/editor/leave.ts）。
// 場面のスクリプト（src/web/e2e.ts）が使う目印（body）:
//   data-ipe-panel="closed" | "open" | "expanded"   パネルの開閉と、広げた状態
//   data-figure-loaded="1" | "0"                     開いた図を読めた / 読めなかった
//   data-figure-save-count、data-figure-save-result  保存の要求に答えた回数と、最後の保存の状態コード（200、409 など）
//   data-latex="configured" | "unconfigured"         組版サービスが設定されているか
//   data-latex-status                                パネルの開いた枠の最後の組版の状態コード（0 は届かない、または送っていない）
//   data-ipe-unsaved="1" | "0"                       開いた枠の Ipe の中の未保存（Ipe が最後に知らせた値。枠が閉じていると無い）
//   data-figure-pictures="ready=<n> pending=<n> failed=<n>"   図の絵の状態の数
// パネルの部品の目印: [data-ipe-dock]（作業パネルの部分）、[data-ipe-overlay]（重ねる枠）、[data-ipe-figure]（選択欄）、[data-ipe-open]、[data-ipe-expand]、[data-ipe-close]、[data-ipe-frame]（iframe）、
//   [data-ipe-save-message]、[data-latex-result]（状態の 1 行）とその中の [data-latex-summary]（3 語のどれか）、[data-latex-log]（ログの欄）、
//   [data-figure-status] の li[data-figure-path][data-state]（理由は文言）、
//   [data-ipe-discard-dialog]（確認の層のカード。role="dialog"、aria-modal="true"）と [data-ipe-discard="discard" | "cancel"]
import { NARROW_QUERY } from "../editor/narrow.js";
import { figureStatus,                                   } from "./figure-pictures.js";
import { FigureStoreError,                  } from "./figure-store.js";
import { figureFetch } from "./figure-fetch.js";
                                                          
                                                             

                            
                                     
                  
                                           
                    
                          
                                     
                                          
                           
                      
                       
                                                               
                                                                  
                         
                  
  

                        
                        
                                                       
                                                                     
                             
                  
                    
                                    
                                               
     
                                                                           
                                                                        
     
                  
  

/**
 * パネルの CSS。重ねる枠は、従来の幅では右下（右 64px・下 8px）、広げると画面の内側 8px。
 * 狭い画面（NARROW_QUERY。殻と同じ文字列）では、左右 8px の内側に置き、下を 56px 空ける。56px は、最下行のレールの高さ 48px
 * （src/editor/page.ts の NARROW_CSS の .ed-rail{height:48px}）と余白 8px の和で、枠がレールを覆わない。媒体クエリなので、
 * 枠を開いたまま幅が境界をまたいでも、置き場所はその場で切り替わる。
 */
const CSS = `
.ab-ipe-side select{width:100%;box-sizing:border-box}
.ab-ipe-side button{margin:4px 0}
.ab-ipe-side pre{margin:2px 0;max-height:8em;overflow:auto;white-space:pre-wrap;word-break:break-all;font:11px/1.35 var(--ab-font);background:var(--ab-canvas);border-radius:4px;padding:4px 6px}
.ab-ipe-side ul{margin:2px 0;padding-left:14px;font-size:var(--ab-small-size)}
.ab-ipe-side .ab-failed{color:var(--ab-error)}
.ab-ipe-side .ab-untypeset{color:var(--ab-warn)}
.ab-ipe-bar [data-message-kind="success"]{color:var(--ab-ok)}
.ab-ipe-bar [data-message-kind="failure"]{color:var(--ab-error)}
.ed-body .ab-ipe-side>button,.ed-body .ab-ipe-bar button{height:32px;padding:0 14px;border:1px solid var(--ab-border);border-radius:16px;background:var(--ab-surface);color:var(--ab-accent);font-weight:500}
.ed-body .ab-ipe-side>button:hover:not(:disabled),.ed-body .ab-ipe-bar button:hover:not(:disabled){background:var(--ab-hover)}
.ed-body .ab-ipe-side>button:disabled,.ed-body .ab-ipe-bar button:disabled{color:var(--ab-disabled)}
.ab-ipe-overlay{position:fixed;right:64px;bottom:8px;z-index:50;width:min(960px,70vw);height:min(700px,80vh);display:none;flex-direction:column;
  box-sizing:border-box;background:var(--ab-surface);border-radius:var(--ab-dropdown-radius);overflow:hidden;box-shadow:var(--ab-dropdown-shadow);font:var(--ab-small-size)/1.4 var(--ab-font);color:var(--ab-text)}
.ab-ipe-overlay.ab-open{display:flex}
.ab-ipe-overlay.ab-expanded{inset:8px;width:auto;height:auto}
.ab-ipe-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 12px;background:var(--ab-toolbar);color:var(--ab-text)}
.ab-ipe-overlay iframe{flex:1;min-height:0;width:100%;border:0;display:block}
@media ${NARROW_QUERY}{
.ab-ipe-overlay{left:8px;right:8px;bottom:56px;width:auto;height:min(700px,80vh,calc(100dvh - 64px))}
.ab-ipe-overlay.ab-expanded{inset:8px 8px 56px 8px;width:auto;height:auto}
}
`;

/** 「各図の状態:」の一覧の行の文言（パスの後）。 */
function stateLabel(state              )         {
  if (state.kind === "pending") return "準備中";
  if (state.kind === "failed") return `表示できない（${state.reason}）`;
  return typeof state.text === "object" ? `表示中（文字の組版未完了: ${state.text.untypeset}）` : "表示中";
}

/** 確認の層の文言（見出しは共通）。cur は開いている図、next は開こうとしている図（閉じるときは undefined）。 */
function discardWording(cur        , next                    )                                    {
  if (next === undefined) return { text: `${cur} の変更は保存されていない。保存せずに閉じると、変更は失われる。`, discard: "保存せずに閉じる" };
  if (next === cur) return { text: `${cur} の変更は保存されていない。保存せずに同じ図を開き直すと、変更は失われる。`, discard: "保存せずに開き直す" };
  return { text: `${cur} の変更は保存されていない。保存せずに ${next} を開くと、変更は失われる。`, discard: "保存せずに開く" };
}

const body = document.body;

function make                                       (tag   , props                                    = {}, data                         = {})                           {
  const node = Object.assign(document.createElement(tag), props);
  Object.assign(node.dataset, data);
  return node;
}

let serial = 0;

/** 組版の欄に出すログの抜き出し。先頭の数行と、誤りの行（"! " で始まる最初の行から数行）。誤りが先頭の中にあれば先頭だけ。 */
function logExcerpt(log        )         {
  const lines = log.split("\n");
  const error = lines.findIndex((l) => l.startsWith("!"));
  if (error < 0 || error < 12) return lines.slice(0, 12).join("\n");
  return [...lines.slice(0, 4), "…", ...lines.slice(error, error + 8)].join("\n");
}

export function startIpePanel(opts              )           {
  const style = make("style", { textContent: CSS });
  const select = make("select", {}, { ipeFigure: "" });
  const open = make("button", { type: "button", textContent: "Ipe で開く" }, { ipeOpen: "" });
  const latexSummary = make("span", {}, { latexSummary: "" });
  const latexResult = make("div", {}, { latexResult: "" });
  latexResult.append("状態: ", latexSummary);
  const latexLog = make("pre", {}, { latexLog: "" });
  const statusList = make("ul", {}, { figureStatus: "" });
  // 選択・開く・状態の 1 行・ログの欄・各図の状態は、右の作業パネルの「Ipeパネル」のタブ（スクロールする）に置く。舞台の操作を覆わない。
  const side = make("div", { className: "ab-ipe-side" }, { ipeDock: "" });
  side.append(select, open, latexResult, latexLog, make("div", { textContent: "各図の状態:" }), statusList);
  const tab = document.querySelector('[data-panel-body="figures"]') ?? document.body;
  tab.append(side);
  // 開いた Ipe は、ページに重ねる枠（自分の操作の帯つき）に置く。広げると、ページの大半を覆う。
  const title = make("strong");
  const expand = make("button", { type: "button", textContent: "広げる", disabled: true }, { ipeExpand: "" });
  const close = make("button", { type: "button", textContent: "閉じる", disabled: true }, { ipeClose: "" });
  const saveMessage = make("span", {}, { ipeSaveMessage: "" });
  const overlay = make("section", { className: "ab-ipe-overlay" }, { ipeOverlay: "" });
  overlay.append(make("div", { className: "ab-ipe-bar" }));
  overlay.children[0].append(title, expand, close, saveMessage);
  document.head.append(style);
  document.body.append(overlay);

  body.dataset.latex = opts.latex === undefined ? "unconfigured" : "configured";

  /** 最後に受けた図ごとの状態の全部（showPictures）。 */
  let pictureStates = new Map                      ();
  /**
   * 今の iframe とその口の ID、開いている図と、その図の印（未保存、保存の失敗、飛んでいる要求、直近の組版）。閉じているときは undefined。
   * typesets と saves は飛んでいる要求の数（印の typesetting と saving はその数が 0 より多いか）。
   */
  let current                                                                                                                         ;
  /** 出ている確認の層。 */
  let discard                               ;

  let figures                    = [];

  /** 状態の 1 行とログの欄を、選択欄の図について出し直す（図が 1 つも無ければ、どちらも出さない）。 */
  function refresh()       {
    const empty = figures.length === 0;
    latexResult.hidden = empty;
    latexLog.hidden = empty;
    const figure = select.value;
    const shown = empty ? { word: "", log: "" } : figureStatus(pictureStates.get(figure), current?.figure === figure ? current.marks : undefined, opts.latex !== undefined);
    // 字が同じなら書き直さない（変化の記録に、同じ字の書き直しを残さない）。
    if (latexSummary.textContent !== shown.word) latexSummary.textContent = shown.word;
    if (latexLog.textContent !== shown.log) latexLog.textContent = shown.log;
  }

  function setFigures(next                   )       {
    const chosen = select.value;
    figures = [...next];
    select.replaceChildren(...figures.map((f) => make("option", { value: f, textContent: f })));
    if (figures.includes(chosen)) select.value = chosen;
    open.disabled = figures.length === 0;
    refresh();
  }
  setFigures(opts.figures);

  function setState(state                                )       {
    body.dataset.ipePanel = state;
    overlay.classList.toggle("ab-open", state !== "closed");
    overlay.classList.toggle("ab-expanded", state === "expanded");
    expand.textContent = state === "expanded" ? "戻す" : "広げる";
    expand.disabled = state === "closed";
    close.disabled = state === "closed";
  }

  /** 開いた枠の直近の組版の失敗を消す（未保存かどうかが替わったとき、保存が通ったとき）。 */
  function forgetFailedTypeset(marks           )       {
    if (marks.lastTypeset !== undefined && !marks.lastTypeset.ok) marks.lastTypeset = undefined;
  }

  /** 図の置き場の読み書きの結果を、目印と保存の結果の欄と枠の印に写し、保存が通ったら saved を呼ぶ。 */
  function marked(figure        , store             , frameOf                             , onLoad                             )              {
    const { marks } = frameOf;
    return {
      async load(path) {
        try {
          const data = await store.load(path);
          body.dataset.figureLoaded = "1";
          onLoad(data);
          return data;
        } catch (e) {
          body.dataset.figureLoaded = "0";
          throw e;
        }
      },
      async save(path, data) {
        let status = 200;
        marks.saving = ++frameOf.saves > 0;
        refresh();
        try {
          const version = await store.save(path, data);
          saveMessage.textContent = `保存完了: ${figure}`;
          saveMessage.dataset.messageKind = "success";
          // 保存が通ったら、保存の失敗と直近の組版の失敗の記録を消す。
          marks.saveFailure = undefined;
          forgetFailedTypeset(marks);
          opts.saved(figure, data, version);
          return version;
        } catch (e) {
          status = e instanceof FigureStoreError ? e.status : 500;
          saveMessage.textContent = `保存できない（${status}）: ${(e         ).message}`;
          saveMessage.dataset.messageKind = "failure";
          marks.saveFailure = saveMessage.textContent;
          throw e;
        } finally {
          body.dataset.figureSaveResult = String(status);
          body.dataset.figureSaveCount = String(Number(body.dataset.figureSaveCount ?? 0) + 1);
          marks.saving = --frameOf.saves > 0;
          refresh();
        }
      },
    };
  }

  function closeFrame()       {
    if (current === undefined) return;
    current.frame.remove();
    opts.host.delete(current.id);
    current = undefined;
    delete body.dataset.ipeUnsaved;
    setState("closed");
    refresh();
    opts.closed?.();
  }

  function openFrame(figure        )       {
    closeFrame();
    const id = `edit-${++serial}-${Math.random().toString(36).slice(2)}`;
    const frame = make("iframe", { title: `Ipe: ${figure}` }, { ipeFrame: figure });
    const opened                              = { frame, id, figure, marks: { unsaved: false, typesetting: false, saving: false }, typesets: 0, saves: 0 };
    const { marks } = opened;
    // 文字の有無の正規表現は、開いた直後に組版するかどうかを決めるためだけに使う（状態の判定には使わない）。
    let hasText = false;
    const store = marked(figure, opts.store(figure), opened, (bytes) => (hasText = /<text\b/.test(new TextDecoder().decode(bytes))));
    // 開いた枠専用の組版の口。開いた直後の組版も、Ipe の中で手で求めた組版もここを通る。要求の前後で飛んでいる印を持ち、例外でも戻す。
    const latex                    = opts.latex === undefined ? undefined : async (tex, engine) => {
      let outcome                          ;
      marks.typesetting = ++opened.typesets > 0;
      refresh();
      try {
        outcome = await opts.latex (tex, engine);
        return outcome;
      } finally {
        marks.typesetting = --opened.typesets > 0;
        if (outcome !== undefined) {
          body.dataset.latexStatus = String(outcome.status);
          marks.lastTypeset = { ok: outcome.pdf !== undefined, log: logExcerpt(outcome.log) };
        }
        refresh();
      }
    };
    opts.host.set(id, {
      quiet: false,
      fetch: (frameFetch) => figureFetch(store, frameFetch, location.origin, latex),
      modified: (unsaved) => {
        if (current !== opened) return;
        body.dataset.ipeUnsaved = unsaved ? "1" : "0";
        if (marks.unsaved === unsaved) return;
        marks.unsaved = unsaved;
        forgetFailedTypeset(marks);
        refresh();
      },
      opened: (ui           ) => {
        // 組版サービスがあり、図に文字があれば、開いた直後に組版する（組めなければ Ipe が誤りのダイアログを出し、ログの欄にも出る）。
        if (latex !== undefined && hasText) ui.action("run_latex");
      },
    });
    frame.src = `ipe/frame.html?figure=${encodeURIComponent(figure)}&frame=${encodeURIComponent(id)}`;
    overlay.append(frame);
    title.textContent = `Ipe: ${figure}`;
    current = opened;
    saveMessage.textContent = "";
    delete body.dataset.figureLoaded;
    setState("open");
    refresh();
  }

  /** 開いている図が未保存か（Ipe の中の未保存、または最後の保存の GitHub 側の失敗）。保存の要求が飛んでいるだけでは未保存としない。 */
  const unsavedOpen = () => current !== undefined && (current.marks.unsaved || current.marks.saveFailure !== undefined);

  /**
   * 開いている図を捨てる操作（閉じる、別の図・同じ図を開く。next は開こうとしている図）の前の確認。未保存でなければすぐ go を呼ぶ。
   * 未保存なら確認の層を出し、捨てる側を選んだときだけ go を呼ぶ（「やめる」と Esc では何も変えない）。
   */
  function confirmDiscard(next                    , go            )       {
    if (current === undefined || !unsavedOpen()) return go();
    if (discard !== undefined) return;
    const wording = discardWording(current.figure, next);
    const layer = make("div", { className: "ed-leave" });
    const card = make("section", { className: "ed-leave-card" }, { ipeDiscardDialog: "" });
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", "保存していない変更がある");
    const row = make("div", { className: "ed-leave-buttons" });
    const buttons = ([["discard", wording.discard], ["cancel", "やめる"]]         ).map(([choice, label]) => {
      const b = make("button", { type: "button", textContent: label }, { ipeDiscard: choice });
      b.addEventListener("click", () => choose(choice));
      return b;
    });
    row.append(...buttons);
    card.append(make("h2", { textContent: "保存していない変更がある" }), make("p", { textContent: wording.text }), row);
    layer.append(card);
    // 層が出ている間のキーは、window の捕捉の段で受けてエディタ（文書の keydown）へ渡さない。Enter と Space はボタンの通常の作動に任せる。
    const onKey = (e               ) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        choose("cancel");
        return;
      }
      if (e.key !== "Tab") return;
      const [first, last] = [buttons[0], buttons[buttons.length - 1]];
      const at = document.activeElement;
      // 層の端でだけ反対の端へ回す。フォーカスが層の外にあれば中へ戻す。
      if (!(at instanceof Node) || !card.contains(at) || (e.shiftKey && at === first) || (!e.shiftKey && at === last)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    function choose(choice                      )       {
      discard?.close();
      if (choice === "discard") go();
    }
    window.addEventListener("keydown", onKey, true);
    document.body.append(layer);
    discard = {
      close() {
        window.removeEventListener("keydown", onKey, true);
        layer.remove();
        discard = undefined;
      },
    };
    buttons[1].focus();
  }

  /** figure を開く（開いている図が未保存なら、先に確認する）。before は確認が通った後、開く直前に呼ぶ。 */
  function requestOpen(figure        , before             = () => {})       {
    confirmDiscard(figure, () => {
      before();
      openFrame(figure);
    });
  }

  select.addEventListener("change", refresh);
  open.addEventListener("click", () => requestOpen(select.value));
  expand.addEventListener("click", () => setState(body.dataset.ipePanel === "expanded" ? "open" : "expanded"));
  close.addEventListener("click", () => confirmDiscard(undefined, closeFrame));
  setState("closed");

  return {
    isOpen: () => current !== undefined,
    setFigures,
    dispose() {
      discard?.close();
      style.remove();
      side.remove();
      overlay.remove();
      for (const key of ["ipePanel", "latex", "latexStatus", "ipeUnsaved", "figureLoaded", "figureSaveCount", "figureSaveResult", "figurePictures"]) delete body.dataset[key];
    },
    open(figure) {
      if (!figures.includes(figure)) return;
      requestOpen(figure, () => {
        select.value = figure;
      });
    },
    showPictures(states) {
      pictureStates = new Map(states);
      const counts = { ready: 0, pending: 0, failed: 0 };
      statusList.replaceChildren(...states.map(([path, state]) => {
        counts[state.kind]++;
        const li = make("li", { textContent: `${path}: ${stateLabel(state)}` }, { figurePath: path, state: state.kind });
        if (state.kind === "failed") li.className = "ab-failed";
        else if (state.kind === "ready" && typeof state.text === "object") li.className = "ab-untypeset";
        return li;
      }));
      body.dataset.figurePictures = `ready=${counts.ready} pending=${counts.pending} failed=${counts.failed}`;
      refresh();
    },
  };
}

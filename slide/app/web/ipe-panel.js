// デッキのページの中の Ipe のパネル。解錠の後に DOM で足す（殻 src/editor/page.ts は変えない）。2 つの部分がある:
// 色と形と書体は、殻が置く外側の見た目の値（page.ts の CSS のカスタムプロパティ --ab-*）を使う。
//   右の作業パネルの「Ipe の図」のタブ（[data-panel-body="figures"]）
//                 図の選択（デッキの assets/ の下の .ipe）、「Ipe で開く」、組版の結果の欄（最後の状態コードと、ログの先頭の数行と誤りの行）、
//                 図の絵の状態の一覧（図ごとの状態と理由）。エディタで選んだ ipe 要素の「Ipe で開く」は、戻り値の open で同じ道を通る
//   重ねる枠      開いたときだけ出る。帯（図の名前、「広げる／戻す」「閉じる」、保存の結果）と、iframe（ipe/frame.html?figure=<図>&frame=<枠の ID>）
// 開くと、重ねる枠の中の iframe に無改造の Ipe が起き、図を GitHub から読む（図の置き場 figure-store.ts。独立したページへは遷移しない）。
// 組版サービスがあり、図に文字があれば、開いた直後に組版する（Ipe の run_latex）。無ければ組版せず、組版できない理由を組版の欄に出す。
// 保存は Ipe の保存（Ctrl+S）で、置き場が版の照合つきで同じ .ipe へコミットする（相手側が変わっていれば 409）。
// 保存が通ったら、保存したバイト列と新しい版を saved へ渡す（ページのメモリ → 図の絵の置き場 → 再検証と再描画）。
// 閉じるときは iframe を外すだけで、図の絵には何も知らせない（版が変わっていなければ絵を作り直さない）。閉じたことは closed で知らせる
// （共同編集はパネルが開いている間、外の変更を当てずに待つ。開いている図を外の版で黙って置き換えない）。
// 外の変更で図が増えた・消えたときは、setFigures で選べる図を入れ替える（開いている図はそのまま）。
// デッキ一覧へ戻るときは dispose で部品と目印を外す（開いた枠は閉じない。戻るのは枠が開いていない間だけ。src/editor/leave.ts）。
// 場面のスクリプト（src/web/e2e.ts）が使う目印（body）:
//   data-ipe-panel="closed" | "open" | "expanded"   パネルの開閉と、広げた状態
//   data-figure-loaded="1" | "0"                     開いた図を読めた / 読めなかった
//   data-figure-save-count、data-figure-save-result  保存の要求に答えた回数と、最後の保存の状態コード（200、409 など）
//   data-latex="configured" | "unconfigured"         組版サービスが設定されているか
//   data-latex-status                                パネルの最後の組版の状態コード（0 は届かない、または送っていない）
//   data-figure-pictures="ready=<n> pending=<n> failed=<n>"   図の絵の状態の数
// パネルの部品の目印: [data-ipe-dock]（作業パネルの部分）、[data-ipe-overlay]（重ねる枠）、[data-ipe-figure]（選択）、[data-ipe-open]、[data-ipe-expand]、[data-ipe-close]、[data-ipe-frame]（iframe）、
//   [data-ipe-save-message]、[data-latex-summary]、[data-latex-log]、[data-figure-status] の li[data-figure-path][data-state]（理由は文言）
import { NARROW_QUERY } from "../editor/narrow.js";
                                                         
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

const STATE_LABELS                                                 = { pending: "準備中", ready: "表示中", failed: "表示できない" };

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
  let figures                    = [];
  function setFigures(next                   )       {
    const chosen = select.value;
    figures = [...next];
    select.replaceChildren(...figures.map((f) => make("option", { value: f, textContent: f })));
    if (figures.includes(chosen)) select.value = chosen;
    open.disabled = figures.length === 0;
  }
  setFigures(opts.figures);
  const latexSummary = make("span", {}, { latexSummary: "" });
  const latexLog = make("pre", {}, { latexLog: "" });
  const statusList = make("ul", {}, { figureStatus: "" });
  // 選択・開く・組版の結果・図の絵の状態は、右の作業パネルの「Ipe の図」のタブ（スクロールする）に置く。舞台の操作を覆わない。
  const side = make("div", { className: "ab-ipe-side" }, { ipeDock: "" });
  side.append(select, open, make("div", {}, { latexResult: "" }), latexLog, make("div", { textContent: "図の絵:" }), statusList);
  side.children[2].append("組版: ", latexSummary);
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
  latexSummary.textContent = opts.latex === undefined ? `${opts.unconfigured}。線と形の編集と保存はできる` : "まだ組版していない";

  /** 今の iframe とその口の ID。閉じているときは undefined。 */
  let current                                                      ;

  function setState(state                                )       {
    body.dataset.ipePanel = state;
    overlay.classList.toggle("ab-open", state !== "closed");
    overlay.classList.toggle("ab-expanded", state === "expanded");
    expand.textContent = state === "expanded" ? "戻す" : "広げる";
    expand.disabled = state === "closed";
    close.disabled = state === "closed";
  }

  function showLatex(outcome              )       {
    body.dataset.latexStatus = String(outcome.status);
    latexSummary.textContent = outcome.pdf !== undefined ? `組めた（${outcome.status}）` : `組めない（状態コード ${outcome.status}）`;
    latexLog.textContent = logExcerpt(outcome.log);
  }

  /** 図の置き場の読み書きの結果を、目印と保存の結果の欄に写し、保存が通ったら saved を呼ぶ。 */
  function marked(figure        , store             , onLoad                             )              {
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
        try {
          const version = await store.save(path, data);
          saveMessage.textContent = `保存完了: ${figure}`;
          saveMessage.dataset.messageKind = "success";
          opts.saved(figure, data, version);
          return version;
        } catch (e) {
          status = e instanceof FigureStoreError ? e.status : 500;
          saveMessage.textContent = `保存できない（${status}）: ${(e         ).message}`;
          saveMessage.dataset.messageKind = "failure";
          throw e;
        } finally {
          body.dataset.figureSaveResult = String(status);
          body.dataset.figureSaveCount = String(Number(body.dataset.figureSaveCount ?? 0) + 1);
        }
      },
    };
  }

  function closeFrame()       {
    if (current === undefined) return;
    current.frame.remove();
    opts.host.delete(current.id);
    current = undefined;
    setState("closed");
    opts.closed?.();
  }

  function openFrame(figure        )       {
    closeFrame();
    const id = `edit-${++serial}-${Math.random().toString(36).slice(2)}`;
    let hasText = false;
    const store = marked(figure, opts.store(figure), (bytes) => (hasText = /<text\b/.test(new TextDecoder().decode(bytes))));
    const latex                    = opts.latex === undefined ? undefined : async (tex, engine) => {
      const outcome = await opts.latex (tex, engine);
      showLatex(outcome);
      return outcome;
    };
    opts.host.set(id, {
      quiet: false,
      fetch: (frameFetch) => figureFetch(store, frameFetch, location.origin, latex),
      opened: (ui           ) => {
        // 組版サービスがあり、図に文字があれば、開いた直後に組版する（組めなければ Ipe が誤りのダイアログを出し、組版の欄にも出る）。
        if (latex !== undefined && hasText) {
          latexSummary.textContent = "組版している…";
          ui.action("run_latex");
        }
      },
    });
    const frame = make("iframe", { title: `Ipe: ${figure}` }, { ipeFrame: figure });
    frame.src = `ipe/frame.html?figure=${encodeURIComponent(figure)}&frame=${encodeURIComponent(id)}`;
    overlay.append(frame);
    title.textContent = `Ipe: ${figure}`;
    current = { frame, id };
    saveMessage.textContent = "";
    delete body.dataset.figureLoaded;
    setState("open");
  }

  open.addEventListener("click", () => openFrame(select.value));
  expand.addEventListener("click", () => setState(body.dataset.ipePanel === "expanded" ? "open" : "expanded"));
  close.addEventListener("click", closeFrame);
  setState("closed");

  return {
    isOpen: () => current !== undefined,
    setFigures,
    dispose() {
      style.remove();
      side.remove();
      overlay.remove();
      for (const key of ["ipePanel", "latex", "latexStatus", "figureLoaded", "figureSaveCount", "figureSaveResult", "figurePictures"]) delete body.dataset[key];
    },
    open(figure) {
      if (!figures.includes(figure)) return;
      select.value = figure;
      openFrame(figure);
    },
    showPictures(states) {
      const counts = { ready: 0, pending: 0, failed: 0 };
      statusList.replaceChildren(...states.map(([path, state]) => {
        counts[state.kind]++;
        const why = state.kind === "failed" ? state.reason : state.kind === "ready" && state.text !== "typeset" ? `文字は組版していない: ${state.text.untypeset}` : "";
        const li = make("li", { textContent: `${path}: ${STATE_LABELS[state.kind]}${why === "" ? "" : `（${why}）`}` }, { figurePath: path, state: state.kind });
        if (state.kind === "failed") li.className = "ab-failed";
        else if (why !== "") li.className = "ab-untypeset";
        return li;
      }));
      body.dataset.figurePictures = `ready=${counts.ready} pending=${counts.pending} failed=${counts.failed}`;
    },
  };
}

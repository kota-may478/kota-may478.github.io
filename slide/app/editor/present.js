// エディタの発表表示。ページ全体を覆う層に、接続口の render が最後に返した舞台の HTML を置き、プレイヤー（runtime.ts の mountPlayer）を
// そのまま動かす（描画とプレイヤーを二重に実装しない）。手元版と Web 版の共通の画面（app.ts）が使う。
// 層の舞台は始めたときの写しで、発表中にエディタの舞台が描き直されても変えない。舞台の中の要素は層の舞台を起点に引く
// （エディタの舞台と id が重なるので、文書全体から id で引かない）。
// 全画面は層に requestFullscreen を求める。断られた・使えないときは、ページ全体を覆う表示のまま続け、注記に理由を数秒出す。
// 終わり方は 3 つで、どれも同じ end() に入る: Esc、全画面が外れたとき（fullscreenchange）、隅のボタン「発表を終わる」。
// end() はプレイヤーを stop() し、全画面なら抜け、層を外し、発表用の聞き手をすべて外す。エディタの状態には触れない。
// 終わるボタンは、始めたときとマウスが動いたときに出し（不透明）、マウスが EXIT_IDLE_MS 動かなければ消す（透明）。
// ボタンにフォーカスがある間は、ずっと出す。
// 目印:
//   body[data-presenting="fullscreen" | "page"]   発表中の表示（全画面の求めの答えが出た後に置く。終わると消す）
//   [data-present]（層）の data-slide、data-step、data-animating="1" | "0"   プレイヤーの位置と、遷移が走っているか
//   [data-present-exit]（終わるボタン。data-exit-shown="1" | "0" で出ているか）、[data-present-note]（全画面にできなかったときの注記）
import { mountPlayer,                  } from "../player/runtime.js";
                                                      

/** 全画面にできなかったときの注記を出しておく時間（ミリ秒）。 */
const NOTE_MS = 4000;
/** マウスが動かなければ、終わるボタンを消すまでの時間（ミリ秒）。 */
export const EXIT_IDLE_MS = 2000;

                              
                                     
                
                                                
                   
                                    
                     
                  
                
  

/** 発表を始める。戻り値の end() で終わる（2 回目からは何もしない）。 */
export function startPresentation(doc          , opts                )                  {
  const body = doc.body;
  const layer = doc.createElement("div");
  layer.className = "ed-present";
  layer.dataset.present = "";
  const stage = doc.createElement("div");
  stage.className = "stage";
  // 接続口が描いた舞台の HTML だけを innerHTML に置く（エディタの舞台と同じもの）。
  stage.innerHTML = opts.stage;
  const exit = Object.assign(doc.createElement("button"), { type: "button", textContent: "発表を終わる", className: "ed-present-exit" });
  exit.dataset.presentExit = "";
  exit.dataset.exitShown = "1";
  const note = Object.assign(doc.createElement("div"), { className: "ed-present-note", hidden: true });
  note.dataset.presentNote = "";
  layer.append(stage, exit, note);
  body.append(layer);

  let ended = false;
  let noteTimer                                           ;
  let idleTimer                                           ;
  let focused = false;
  /** 終わるボタンを出し、EXIT_IDLE_MS の後に消す予約をし直す（フォーカスがある間は消さない）。 */
  function showExit()       {
    exit.dataset.exitShown = "1";
    if (idleTimer !== undefined) clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      if (!focused) exit.dataset.exitShown = "0";
    }, EXIT_IDLE_MS);
  }
  const onFocus = () => {
    focused = true;
    exit.dataset.exitShown = "1";
  };
  const onBlur = () => {
    focused = false;
    showExit();
  };
  const player = mountPlayer(doc, {
    stage,
    data: opts.data,
    animate: true,
    start: opts.start,
    clickTarget: layer,
    onChange: ({ pos, animating }) => {
      layer.dataset.slide = String(pos.slide);
      layer.dataset.step = String(pos.step);
      layer.dataset.animating = animating ? "1" : "0";
    },
  });

  function end()       {
    if (ended) return;
    ended = true;
    player.stop();
    doc.removeEventListener("keydown", onKey);
    doc.removeEventListener("fullscreenchange", onFullscreen);
    exit.removeEventListener("click", onExit);
    layer.removeEventListener("pointermove", showExit);
    exit.removeEventListener("focus", onFocus);
    exit.removeEventListener("blur", onBlur);
    if (noteTimer !== undefined) clearTimeout(noteTimer);
    if (idleTimer !== undefined) clearTimeout(idleTimer);
    if (doc.fullscreenElement === layer) void doc.exitFullscreen().catch(() => {});
    layer.remove();
    delete body.dataset.presenting;
    opts.ended();
  }
  function onKey(e               )       {
    if (e.key !== "Escape") return;
    e.preventDefault();
    end();
  }
  function onFullscreen()       {
    if (doc.fullscreenElement !== layer) end();
  }
  function onExit(e       )       {
    // 層のクリック（次へ）に届かせない。
    e.stopPropagation();
    end();
  }
  function pageMode(reason        )       {
    if (ended) return;
    body.dataset.presenting = "page";
    note.textContent = `全画面にできなかった。ページ全体で表示している（${reason}）`;
    note.hidden = false;
    noteTimer = setTimeout(() => (note.hidden = true), NOTE_MS);
  }

  doc.addEventListener("keydown", onKey);
  exit.addEventListener("click", onExit);
  layer.addEventListener("pointermove", showExit);
  exit.addEventListener("focus", onFocus);
  exit.addEventListener("blur", onBlur);
  showExit();
  if (typeof layer.requestFullscreen !== "function") {
    pageMode("このブラウザでは全画面の求めが使えない");
  } else {
    layer.requestFullscreen().then(
      () => {
        if (ended) return;
        body.dataset.presenting = "fullscreen";
        doc.addEventListener("fullscreenchange", onFullscreen);
      },
      (e         ) => pageMode(e instanceof Error ? e.message : String(e)),
    );
  }
  return { end };
}

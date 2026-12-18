// Web 版のデッキのページの入口（index.html が読み込む）。流れ:
//   1. 解錠の入口（unlock.ts）を準備する。ページの前提は URL の ?deck=<ID> で、無くてもよい。ID は decks/ からの相対パス（部分は 1 つか 2 つ。
//      ?deck=<ディレクトリ>%2F<名前> と手で書いた ?deck=<ディレクトリ>/<名前> のどちらも、URLSearchParams が戻した値は <ディレクトリ>/<名前>）。
//      形が違うときだけ（3 段以上、.. など）、入口に理由を出して止まる（API は呼ばない）。
//   2. 解錠できたら、GitHub のクライアントを作る。?deck= が無ければ、decks/ の一覧（deck-list.ts）を出して選ばせる（選ぶと URL に
//      ?deck=<ID> が付く。/ は %2F）。?deck=<ID> があれば一覧は読まずに、そのデッキを開く。続けて、組版の口（config.json に latex があるときだけ。latex-client.ts）、
//      Ipe の枠の口の表（ipe-host.ts）、図の絵の置き場（figure-pictures.ts。絵は figure-render.ts の隠した Ipe で作る）、
//      GitHub API の接続口（backend.ts）を作り、エディタの画面（src/editor/app.ts）をここで初めて読み込んで起こす。
//      舞台の CSS（テーマの baseCss）は、テーマを読んだ後に <style data-stage-css> へ入れる。
//      接続口には、発表用 HTML の材料として、バンドルがページに入れた KaTeX の CSS（style[data-katex-css]）とプレイヤーの script
//      （script[data-player-script]。実行されない形）の中身を渡す（写しを別に持たない）。
//   3. デッキを読めたら、Ipe のパネル（ipe-panel.ts。右の作業パネルの「Ipeパネル」のタブ）を足し、5 分ごとの自動保存の時計（autosave.ts）と、
//      4 秒ごとの共同編集の確認の時計（sync.ts）を起こす。図の絵の状態が変わったときと、パネルで図の保存が通ったときは、
//      エディタに再検証と再描画を求める（保存した図は接続口がメモリへ入れるので、その後の L2 の検証は新しい図を読む）。
//      共同編集は、エディタの口（snapshot・adopt・showSync・checked と、onIdle・onSaveConflict・onPick）と、パネルの開閉（開いている間は
//      外の変更を当てない。閉じたら当てる）をつなぐ。解錠の前と、デッキを読めなかったときは時計を起こさない。
//   4. エディタの「デッキ一覧へ戻る」（ファイルのメニューの先頭と、いるかのボタン。判定は src/editor/leave.ts）で離れたら、2 つの時計を止め、
//      パネルを外し（開いた図は閉じない。図が開いている間は戻れない）、舞台の CSS を空にし、URL から ?deck= を外して、1 の後の一覧へ戻る。
//      ページは読み直さず、解錠したまま。GitHub のクライアント、組版の口、Ipe の枠の口の表はページで 1 つで、図の絵の置き場、接続口、
//      エディタの状態、パネル、共同編集、時計はデッキごとに作る。閉じたデッキへの遅れた変化（図の絵、図の保存、共同編集の取り込み）は捨てる。
//      一覧を読み直してデッキが無い・読めないときは、一覧が理由と「もう一度読む」を出し、デッキが選ばれるまで待つ（deck-list.ts）。
// 復号した秘密（GitHub の鍵と組版サービスの合言葉）は unlock.ts から受けた変数と、各クライアントの中だけに持つ。
// 保存領域・URL・DOM・ログには書かない（再読み込みで消える）。Ipe の枠にも値としては渡さない。
// 解錠の目印は unlock.ts、エディタの目印は app.ts、パネルと図の絵の目印は ipe-panel.ts の冒頭コメントにある。
                                                     
                                                          
import { baseCss } from "../render/html.js";
import { startAutosave } from "./autosave.js";
import { DECK_ID, webBackend } from "./backend.js";
import { chooseDeck } from "./deck-list.js";
import { figurePictures } from "./figure-pictures.js";
import { ipeRenderer } from "./figure-render.js";
import { figurePathProblem, gitHubFigureStore } from "./figure-store.js";
import { gitHub } from "./github.js";
import { HOST_KEY,                } from "./ipe-host.js";
import { startIpePanel,               } from "./ipe-panel.js";
import { latexClient } from "./latex-client.js";
import { startUnlock,                } from "./unlock.js";
import { createSync, startSync,           } from "./sync.js";

/** 組版サービスが設定されていないときの理由。 */
const LATEX_UNCONFIGURED = "組版サービスが設定されていない（バンドルを web-build --latex <住所> で作ると組版できる）";

/** URL の ?deck=。無ければ undefined（解錠の後に一覧から選ぶ）、形が違えば止まる。 */
function deckOf(query                 )                                {
  const id = query.get("deck");
  if (id === null) return { ok: true, value: undefined };
  if (!DECK_ID.test(id)) return { ok: false, reason: "開くデッキの指定の形が違う（index.html?deck=<ID> で開く）" };
  return { ok: true, value: id };
}

/** バンドルがページに入れた、発表用 HTML の材料（無ければ空。出力が理由を出して断る）。 */
const pageAssets = () => ({
  katexCss: document.querySelector("style[data-katex-css]")?.textContent ?? "",
  player: document.querySelector("script[data-player-script]")?.textContent ?? "",
  fontBase: document.baseURI,
});

startUnlock(deckOf, async ({ config, token, latexToken }, given) => {
  // GitHub のクライアント、組版の口、Ipe の枠の口の表はページで 1 つ（デッキを行き来しても作り直さない）。
  const client = gitHub(config, token);
  const latex = config.latex === undefined ? undefined : latexClient({ url: config.latex, token: latexToken });
  const host            = new Map();
  (window                                        )[HOST_KEY] = host;
  const page       = { client, latex, host };
  // 一覧で選ぶ → デッキを開く → 離れるまで待つ → 一覧へ戻る、を繰り返す（ページは読み直さない。解錠は外れない）。
  let id = given;
  for (;;) {
    id ??= await chooseDeck(client);
    await openDeck(page, id);
    id = undefined;
    // 一覧の間は開いているデッキが無いので、URL から ?deck= を外す（選ぶと chooseDeck が付け直す）。
    history.replaceState(null, "", location.pathname);
  }
});

/** ページで 1 つの部品。 */
                                                                                                                      

/**
 * デッキ id を開き、デッキ一覧へ戻るまで待つ。デッキごとに作るのは、図の絵の置き場、接続口、エディタ、パネル、共同編集、2 つの時計で、
 * 離れるときに時計を止め、パネルを外し、舞台の CSS を空にする。閉じた後に届く図の絵の変化・図の保存・共同編集の取り込みは何もしない。
 */
async function openDeck({ client, latex, host }      , id        )                {
  let alive = true;
  let stops                 = [];
  let leave             ;
  const left = new Promise      ((done) => (leave = done));
  const pictures = figurePictures(ipeRenderer({ host, latex, unconfigured: LATEX_UNCONFIGURED, container: document.body }));
  const web = webBackend(client, id, pictures, pageAssets());
  const stageCss = document.querySelector                  ("style[data-stage-css]");
  let figures           = [];
  const backend                = {
    ...web,
    async load() {
      const result = await web.load();
      if (result.ok && alive) {
        if (stageCss !== null) stageCss.textContent = baseCss(result.theme);
        // パネルに出すのは、図の置き場（gitHubFigureStore）が受けるパスだけ（assets/X.IPE などは出さない）。
        figures = result.assets.filter((f) => figurePathProblem(f) === undefined);
      }
      return result;
    },
  };

  // エディタとパネルができる前の変化は、できた後でまとめて反映する。
  let editor                          ;
  let panel                      ;
  let missed = false;
  pictures.onChange(() => {
    if (!alive) return;
    panel?.showPictures(pictures.states());
    if (editor === undefined) missed = true;
    else editor.rerender();
  });

  const { startEditor } = await import("../editor/app.js");
  // 共同編集の確認（デッキを読めた後に作る）。エディタの口は、それまでは何もしない。
  let sync                  ;
  // 選んだ ipe 要素の「Ipe で開く」は、パネル（デッキを読めた後に作る）の open に渡す。
  editor = await startEditor(backend, {
    openFigure: (figure) => panel?.open(figure),
    onIdle: () => sync?.idle(),
    onSaveConflict: () => void sync?.recheck(),
    onPick: (key, side) => sync?.pick(key, side),
    figureOpen: () => panel?.isOpen() ?? false,
    // エディタはデッキを閉じてから呼ぶ（エディタの判定表が、Ipe の図が開いている間は呼ばない）。
    onLeave: () => {
      alive = false;
      for (const stop of stops) stop();
      stops = [];
      panel?.dispose();
      if (stageCss !== null) stageCss.textContent = "";
      leave();
    },
  });
  if (alive && document.body.dataset.loaded === "1") {
    panel = startIpePanel({
      host,
      figures,
      store: (figure) => gitHubFigureStore(client, id, figure),
      latex,
      unconfigured: LATEX_UNCONFIGURED,
      saved: (figure, bytes, version) => {
        if (alive) web.figureSaved(figure, bytes, version);
      },
      closed: () => sync?.idle(),
    });
    panel.showPictures(pictures.states());
    if (missed) editor.rerender();
    const handle = editor;
    const shownPanel = panel;
    // 時計を止めた後に聞き手が呼ばれても（止める前に積まれた 1 回など）、閉じたデッキでは何もしない。
    stops.push(startAutosave(() => {
      if (alive) void handle.autosave();
    }));
    sync = createSync(
      {
        ...web,
        branchState: (etag) => client.branchState(etag),
        readBlob: (sha) => client.readBlob(sha),
        adopt(listing, blobs, removed) {
          if (!alive) return;
          web.adopt(listing, blobs, removed);
          shownPanel.setFigures(Object.keys(listing.files).filter((f) => figurePathProblem(f) === undefined).sort());
          // 消えた図は図の絵の置き場から外れても聞き手に知らされないので、取り込んだ後の状態の全部で一覧を出し直す（古い状態を残さない）。
          shownPanel.showPictures(pictures.states());
        },
      },
      handle,
      () => shownPanel.isOpen(),
    );
    const running = sync;
    stops.push(startSync(() => {
      if (alive) void running.check();
    }));
  }
  // デッキを読めなかった回は、時計とパネルを起こさずに離れるのを待つ（いるかのボタンから戻れる）。
  await left;
}

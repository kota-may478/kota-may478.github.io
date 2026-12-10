// Web 版のデッキのページの入口（index.html が読み込む）。流れ:
//   1. 解錠の入口（unlock.ts）を準備する。ページの前提は URL の ?deck=<ID>。だめなら入口に理由を出して止まる（API は呼ばない）。
//   2. 解錠できたら、GitHub のクライアント、組版の口（config.json に latex があるときだけ。latex-client.ts）、
//      Ipe の枠の口の表（ipe-host.ts）、図の絵の置き場（figure-pictures.ts。絵は figure-render.ts の隠した Ipe で作る）、
//      GitHub API の接続口（backend.ts）を作り、エディタの画面（src/editor/app.ts）をここで初めて読み込んで起こす。
//      舞台の CSS（テーマの baseCss）は、テーマを読んだ後に <style data-stage-css> へ入れる。
//   3. デッキを読めたら、Ipe のパネル（ipe-panel.ts）を足す。図の絵の状態が変わったときと、パネルで図の保存が通ったときは、
//      エディタに再検証と再描画を求める（保存した図は接続口がメモリへ入れるので、その後の L2 の検証は新しい図を読む）。
// 復号した秘密（GitHub の鍵と組版サービスの合言葉）は unlock.ts から受けた変数と、各クライアントの中だけに持つ。
// 保存領域・URL・DOM・ログには書かない（再読み込みで消える）。Ipe の枠にも値としては渡さない。
// 解錠の目印は unlock.ts、エディタの目印は app.ts、パネルと図の絵の目印は ipe-panel.ts の冒頭コメントにある。
                                                          
import { baseCss } from "../render/html.js";
import { DECK_ID, webBackend } from "./backend.js";
import { figurePictures } from "./figure-pictures.js";
import { ipeRenderer } from "./figure-render.js";
import { figurePathProblem, gitHubFigureStore } from "./figure-store.js";
import { gitHub } from "./github.js";
import { HOST_KEY,                } from "./ipe-host.js";
import { startIpePanel,               } from "./ipe-panel.js";
import { latexClient } from "./latex-client.js";
import { startUnlock,                } from "./unlock.js";

/** 組版サービスが設定されていないときの理由。 */
const LATEX_UNCONFIGURED = "組版サービスが設定されていない（バンドルを web-build --latex <住所> で作ると組版できる）";

function deckOf(query                 )                    {
  const id = query.get("deck");
  if (id === null || !DECK_ID.test(id)) return { ok: false, reason: "開くデッキの指定が無いか、形が違う（index.html?deck=<ID> で開く）" };
  return { ok: true, value: id };
}

startUnlock(deckOf, async ({ config, token, latexToken }, id) => {
  const client = gitHub(config, token);
  const latex = config.latex === undefined ? undefined : latexClient({ url: config.latex, token: latexToken });
  const host            = new Map();
  (window                                        )[HOST_KEY] = host;
  const pictures = figurePictures(ipeRenderer({ host, latex, unconfigured: LATEX_UNCONFIGURED, container: document.body }));
  const web = webBackend(client, id, pictures);
  const stageCss = document.querySelector                  ("style[data-stage-css]");
  let figures           = [];
  const backend                = {
    ...web,
    async load() {
      const result = await web.load();
      if (result.ok) {
        if (stageCss !== null) stageCss.textContent = baseCss(result.theme);
        // パネルに出すのは、図の置き場（gitHubFigureStore）が受けるパスだけ（assets/X.IPE などは出さない）。
        figures = result.assets.filter((f) => figurePathProblem(f) === undefined);
      }
      return result;
    },
  };

  // エディタとパネルができる前の変化は、できた後でまとめて反映する。
  let editor                                  ;
  let panel                      ;
  let missed = false;
  pictures.onChange(() => {
    panel?.showPictures(pictures.states());
    if (editor === undefined) missed = true;
    else editor.rerender();
  });

  const { startEditor } = await import("../editor/app.js");
  editor = await startEditor(backend);
  if (document.body.dataset.loaded !== "1") return;
  panel = startIpePanel({
    host,
    figures,
    store: (figure) => gitHubFigureStore(client, id, figure),
    latex,
    unconfigured: LATEX_UNCONFIGURED,
    saved: (figure, bytes, version) => web.figureSaved(figure, bytes, version),
  });
  panel.showPictures(pictures.states());
  if (missed) editor.rerender();
});

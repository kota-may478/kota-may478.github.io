// iframe（ipe/frame.html）の中の入口。デッキのページ（親、同じ出どころ）が置いた口（ipe-host.ts）を受け取ってから、無改造の Ipe を読む。流れ:
//   1. URL の ?frame=<枠の ID> で、親の window[HOST_KEY] から口を引く。無ければ理由を出して止まる（Ipe は読まない）。
//   2. window.fetch を、口が作る関数に替える（Ipe の橋が呼ぶ /api/figure と /api/latex を親が答え、ほかは元の fetch へ渡す）。
//   3. Ipe が図を開くとページの URL を /index.html に書き換える（history.replaceState）ので、パスが違う書き換えでは URL を捨てる
//      （状態と題名は渡す）。パスが同じ書き換えと、URL の無い呼び出しは、元の関数へそのまま渡す。
//   4. window.ipeui（Ipe が自分で置く IpeUi）の代入を見張り、置かれたら（quiet なら文言のダイアログを記録に替え、ほかのダイアログはすぐ閉じて）、
//      同じ同期の処理の中の openFile が済んだ後で、口の opened を呼ぶ。
//      あわせて Ipe の setTitle（未保存か、題名、ファイル名）を包み、元の処理を呼んだ後で、未保存かどうかを口の modified へ知らせる。
//   5. その後で ipe/assets/index.js を読む（Ipe の入口は ?figure= の図を橋で読み、開く）。
// 鍵と合言葉はこの枠には来ない（親のクライアントが持つ）。URL・DOM・保存領域・ログにも書かない。
import { HOST_KEY,                                } from "./ipe-host.js";

const id = new URLSearchParams(location.search).get("frame");
const host = (window.parent                                                    )[HOST_KEY];
const spec = id === null ? undefined : host?.get(id);

if (spec === undefined) {
  document.body.textContent = "この枠は、デッキのページ（index.html?deck=<ID>）の中で開く。";
} else {
  window.fetch = spec.fetch(window.fetch.bind(window));
  const replaceState = history.replaceState.bind(history);
  history.replaceState = (data         , unused        , url                      ) => {
    if (url === undefined || url === null || new URL(url, location.href).pathname === location.pathname) replaceState(data, unused, url);
    else replaceState(data, unused);
  };
  const messages           = [];
  let ui                       ;
  Object.defineProperty(window, "ipeui", {
    configurable: true,
    get: () => ui,
    set(value           ) {
      ui = value;
      if (spec.quiet) {
        value.messageBox = (options, threadRef) => {
          messages.push(`${options.text}${options.details ? `: ${options.details}` : ""}`);
          setTimeout(() => value.resume(0, threadRef), 0);
        };
        // 組版の誤りは messageBox ではなく showDialog で出る。Ipe の箱に出させてから「×」と同じに閉じ、Ipe を続けさせる。
        const showDialog = value.showDialog.bind(value);
        value.showDialog = (options) => {
          messages.push(options.caption);
          const shown = showDialog(options);
          setTimeout(() => value.modal.close(-1), 0);
          return shown;
        };
      }
      // 題名を付ける口を包み、元の処理をそのまま呼んだ後で、未保存かどうかを親へ知らせる（知らせ先が無い隠した枠でも元の処理は呼ぶ）。
      const setTitle = value.setTitle.bind(value);
      value.setTitle = (modified, title, filename) => {
        setTitle(modified, title, filename);
        spec.modified?.(Boolean(modified));
      };
      // Ipe の入口は IpeUi を作った同じ同期の処理の中で startIpe と openFile を呼ぶので、次の macrotask では開き終わっている。
      setTimeout(() => spec.opened(value, messages), 0);
    },
  });
  const script = document.createElement("script");
  script.type = "module";
  script.src = "assets/index.js";
  document.head.append(script);
}

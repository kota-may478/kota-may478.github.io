// Ipe の橋（src/figure/bridge.ts、無改造）が呼ぶ 2 つの口を、Web 版の図の置き場（figure-store.ts）と組版の口（latex-client.ts）へつなぐ fetch の差し替え。
// 橋は手元版と同じく、ページと同じ出どころの /api/figure と /api/latex を fetch で呼ぶ。この 2 つだけをここで答え、
// ほかの要求（ipe.wasm など）は元の fetch（passthrough）へそのまま渡す。答え方は手元版の図サーバー（src/figure/server.ts）と同じ約束:
//   GET  /api/figure?path=<デッキからの相対パス>   200 と図のバイト列（application/xml）
//   PUT  /api/figure?path=<デッキからの相対パス>   本文の図を保存して 200
//   POST /api/latex?engine=<エンジン>               組版の口があれば、本文（tex）とエンジンを渡し、結果を橋の約束（200 と PDF、または 422 とログ）で返す。
//                                                   口が無い（組版サービスが設定されていない）ときは、422 と、組版できないことを説明するログ
// path が無ければ 400、上に無いメソッドは 405、置き場の誤り（FigureStoreError）はその状態コードと文言。
import { FigureStoreError,                  } from "./figure-store.js";
import { bridgeResponse,            } from "./latex-client.js";

/**
 * /api/latex に返すログ。Ipe は 1 行目が "This is " で始まるログを「組版は走ったが失敗した」と見分け、
 * 組版の誤りのダイアログ（Ipe: error running Latex）を出す。
 */
export const LATEX_UNAVAILABLE_LOG = [
  "This is the web figure editor of agent-based-slide-maker: LaTeX is not available here.",
  "! 組版サービスが設定されていないので、文字を組版できない（バンドルを web-build --latex <住所> で作ると組版できる）。",
  "線や形の編集と保存はできる。文字の原稿（TeX）は書き換えても、そのまま保存される。",
  "文字の見た目は、ローカル版（node src/main.ts figure）でも確かめられる。",
  "",
].join("\n");

const plain = (status        , text        , headers                         = {}) =>
  new Response(text.endsWith("\n") ? text : `${text}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", ...headers } });

                                                                 

/**
 * store を相手に /api/figure と /api/latex に答え、ほかは passthrough へ渡す fetch。origin はページの出どころ。
 * latex は組版の口（組版サービスが設定されていなければ渡さない）。
 */
export function figureFetch(store             , passthrough              , origin        , latex        )               {
  function figurePath(url     )         {
    const path = url.searchParams.get("path");
    if (path === null || path === "") throw new FigureStoreError(400, "path がない（デッキからの相対パスで図を指す）");
    return path;
  }

  /** パス → メソッド → 処理。 */
  const routes                                                              = {
    "/api/figure": {
      GET: async (url) => new Response(await store.load(figurePath(url))                           , { status: 200, headers: { "content-type": "application/xml" } }),
      PUT: async (url, request) => {
        const path = figurePath(url);
        await store.save(path, new Uint8Array(await request.arrayBuffer()));
        return plain(200, "保存した");
      },
    },
    "/api/latex": {
      POST: async (url, request) => {
        if (latex === undefined) return plain(422, LATEX_UNAVAILABLE_LOG);
        return bridgeResponse(await latex(await request.text(), url.searchParams.get("engine") ?? ""));
      },
    },
  };

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), origin);
    const route = url.origin === origin && Object.hasOwn(routes, url.pathname) ? routes[url.pathname] : undefined;
    if (route === undefined) return passthrough(input, init);
    const request = input instanceof Request ? new Request(input, init) : new Request(url, init);
    const handler = Object.hasOwn(route, request.method) ? route[request.method] : undefined;
    if (handler === undefined) {
      const methods = Object.keys(route);
      return plain(405, `使えるのは ${methods.join(" と ")} だけ`, { allow: methods.join(", ") });
    }
    try {
      return await handler(url, request);
    } catch (e) {
      if (e instanceof FigureStoreError) return plain(e.status, e.message);
      throw e;
    }
  };
}

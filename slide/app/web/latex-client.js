// 組版サービス（latex-service/main.py）のクライアント。DOM に依らない（Node のテストでも、ページでも、同じコードが動く）。
// Ipe の橋（src/figure/bridge.ts、無改造）は /api/latex に tex の本文とエンジンを送るが、サービスは ipetemp.tex 1 つだけの tar を受ける。
// その変換と、サービスの応答を橋の約束（200 と PDF、または 422 とログ）へ写すのは、ここ（ページ側の層）で行う。
//   要求: tex を ipetemp.tex 1 つだけの tar（ustar）にし、multipart/form-data の file の欄（ファイル名つき）で
//         <住所>/data?target=ipetemp.tex&command=xelatex へ POST する。合言葉があれば Authorization: Bearer <合言葉> を足す。
//   エンジン: 空か無いものは xelatex として扱う。xelatex でないものは、サービスを呼ばずに断る（サービスは xelatex だけを組む）。
// 結果（LatexOutcome）の status はサービスの状態コード。要求を送らなかったか、届かなかった（fetch の TypeError。CORS で断られた場合を含む）ときは 0。
// 応答の写像（outcomeOf と HINTS の表、bridgeResponse）:
//   サービスの応答                                   橋への応答
//   200 と PDF                                       200 と PDF。x-latex-log-head に LOG_HEAD（"This is " で始まる行）を encodeURIComponent で入れる
//   400 で、本文が "This is " で始まるログ            422 と、そのログ（Ipe が誤りの行を読む）
//   400 で、ログでない本文（ログの無い組版の失敗など） 422 と、作ったログ（状態コードと本文がそのまま読める）
//   401、403、404、411、413、5xx、その他              422 と、作ったログ
//   届かない（状態コード 0）                          422 と、作ったログ
// 作ったログの 1 行目は "This is " で始まる（Ipe はこの行で「組版は走ったが失敗した」と見分ける）。続けて "! " で始まる行に
// 状態コードと理由の見当、その後に応答の本文をそのまま置く。合言葉はどの文言にも入れない（Authorization の値にだけ使う）。

/** 組版サービスの相手。url はサービスの根（config.json の latex）、token は合言葉（封筒にあるときだけ）。 */
                                                           
/** 組版の結果。status はサービスの状態コード（要求を送らなかったか、届かなかったときは 0）。pdf は組めたときだけ。 */
                                                                             
/** tex の本文とエンジンを受けて組版する口。 */
                                                                           

/** サービスが組むエンジン（これ以外は送らない）。 */
const ENGINE = "xelatex";
/** tar の中の原稿の名前（サービスが受けるのはこれだけ）。 */
const TEX_NAME = "ipetemp.tex";
/** 作ったログに入れる応答の本文の上限（文字数）。 */
const BODY_LIMIT = 4000;

/** 組めたときにログの 1 行目として橋へ渡す行（サービスは PDF だけを返し、ログを返さない）。 */
export const LOG_HEAD = `This is ${ENGINE} via the latex-service (agent-based-slide-maker)`;
/** 作ったログの 1 行目。 */
const MADE_HEAD = "This is the latex-service connection of agent-based-slide-maker: the service did not typeset the figure.";
/** 橋が組めたときのログの 1 行目を読むヘッダー（src/figure/bridge.ts の LATEX_LOG_HEADER と同じ名前）。 */
const LOG_HEADER = "x-latex-log-head";

/** 状態コードごとの、理由の見当。表に無い 5xx は SERVER_HINT、ほかは OTHER_HINT。 */
const HINTS                                   = {
  0: "組版サービスに届かない（住所が違う、サービスが止まっている、またはこのページの出どころが許されていない（CORS））",
  400: "組版サービスが要求を断った（原稿の tar か、引数の形が違う。ログの無い組版の失敗もここに入る）",
  401: "組版サービスの合言葉が違うか、封筒に合言葉が無い",
  403: "組版サービスが、このページの出どころを許していない",
  404: "組版サービスの住所（パス）が違う",
  411: "要求に長さ（Content-Length）が無い",
  413: "原稿が大きすぎる（要求は 2MB まで）",
};
const SERVER_HINT = "組版サービスの中の失敗";
const OTHER_HINT = "予期しない応答";

const hint = (status        ) => HINTS[status] ?? (status >= 500 ? SERVER_HINT : OTHER_HINT);

/** 組めなかったことを説明するログを作る。body はサービスの応答の本文（そのまま読めるように置く）。 */
export function madeLog(status        , reason        , body = "")         {
  const shown = body.length > BODY_LIMIT ? `${body.slice(0, BODY_LIMIT)}\n…（以下略）` : body;
  return [
    MADE_HEAD,
    `! 組版できない（状態コード ${status}）: ${reason}`,
    ...(shown === "" ? [] : ["応答の本文:", shown.replace(/\n+$/, "")]),
    "",
  ].join("\n");
}

/** name のファイル 1 つだけの tar（ustar）。 */
export function ustar(name        , data            )             {
  const header = new Uint8Array(512);
  const put = (offset        , text        ) => header.set(new TextEncoder().encode(text), offset);
  const octal = (n        , width        ) => `${n.toString(8).padStart(width - 1, "0")}\0`;
  put(0, name);
  put(100, octal(0o644, 8));
  put(108, octal(0, 8));
  put(116, octal(0, 8));
  put(124, octal(data.length, 12));
  put(136, octal(0, 12));
  put(148, "        ");
  put(156, "0");
  put(257, "ustar\0");
  put(263, "00");
  const sum = header.reduce((a, b) => a + b, 0);
  put(148, `${sum.toString(8).padStart(6, "0")}\0 `);
  const padded = Math.ceil(data.length / 512) * 512;
  const out = new Uint8Array(512 + padded + 1024);
  out.set(header, 0);
  out.set(data, 512);
  return out;
}

/** サービスの応答を結果に写す。 */
async function outcomeOf(res          )                        {
  if (res.status === 200) return { status: 200, pdf: new Uint8Array(await res.arrayBuffer()), log: `${LOG_HEAD}\n` };
  const body = await res.text().catch(() => "");
  if (res.status === 400 && body.startsWith("This is ")) return { status: 400, log: body };
  return { status: res.status, log: madeLog(res.status, hint(res.status), body) };
}

/** service を相手に組版する口。fetchFn は差し替えられる（テストは偽の fetch を渡す）。 */
export function latexClient(service              , fetchFn               = fetch)        {
  const endpoint = `${service.url.replace(/\/+$/, "")}/data?target=${TEX_NAME}&command=${ENGINE}`;
  return async (tex, engine) => {
    const wanted = engine === "" ? ENGINE : engine;
    if (wanted !== ENGINE) {
      return { status: 0, log: madeLog(0, `組版サービスは ${ENGINE} だけを組む（図のエンジン: ${wanted}。要求は送っていない）。図を tools/slide-ipe/ の雛形（tex="xetex"）で作り直す`) };
    }
    const form = new FormData();
    form.append("file", new Blob([ustar(TEX_NAME, new TextEncoder().encode(tex))                           ], { type: "application/x-tar" }), "ipetemp.tar");
    const headers                         = service.token === undefined ? {} : { authorization: `Bearer ${service.token}` };
    let res          ;
    try {
      res = await fetchFn(endpoint, { method: "POST", headers, body: form });
    } catch (e) {
      if (e instanceof TypeError) return { status: 0, log: madeLog(0, hint(0)) };
      throw e;
    }
    return outcomeOf(res);
  };
}

/** 結果を、橋（SlideMakerBridge.runlatex）が読む応答にする。 */
export function bridgeResponse(outcome              )           {
  if (outcome.pdf !== undefined) {
    const head = outcome.log.split("\n")[0];
    return new Response(outcome.pdf                           , { status: 200, headers: { "content-type": "application/pdf", [LOG_HEADER]: encodeURIComponent(head) } });
  }
  return new Response(outcome.log, { status: 422, headers: { "content-type": "text/plain; charset=utf-8" } });
}

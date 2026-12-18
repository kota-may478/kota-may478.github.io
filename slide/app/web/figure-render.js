// 図の絵を作る（figure-pictures.ts に渡す RenderFigure）。図 1 つごとに、見えない場所に置いた iframe（ipe/frame.html）で
// 無改造の Ipe を起こし、図を開いて（組版サービスがあれば組版して）、Ipe の export_svg で SVG に書き出す。流れ:
//   1. 図のバイト列を先に確かめる。Ipe の文書の形でないか、XML として読めなければ、Ipe を起こさずに failed と理由。
//   2. 枠の口（ipe-host.ts）を置き、iframe を作る。/api/figure はメモリ上のバイト列で答え（GitHub を読み直さない）、
//      /api/latex はデッキのページと同じ組版の口（latex-client.ts）へつなぐ。Ipe の文言のダイアログは出さずに記録する（quiet）。
//   3. 図を開いたときに文言が出ていれば（Ipe が開けない）、failed とその文言。
//   4. 文字があり、組版の口があれば run_latex を走らせ、済むか、組版が失敗して Ipe が文言を出すまで待つ。
//      組版できなかったとき（口が無い、サービスが断った、届かない）は、文字の字形を外した線と形の絵と、理由（untypeset）にする。
//      文字が無ければ組版せず、文字の結果は「文字なし」（none）にする。
//   5. export_svg のファイル名のダイアログに、その場で /home/ipe/images/figure.svg と答え、書き出した SVG を WASM のファイルから読む。
// 費用（図 1 つあたり）: Ipe の起動（index.js 約 200KB と ipe.wasm 約 4MB の読み込み。同じ URL なのでブラウザのキャッシュが効けば 2 回目からは軽い）、
// 図を開く数百 ms、組版サービスの往復（手元の xelatex で約 1 秒）。同時に起こす枠は 1 つ（figure-pictures.ts が 1 つずつ順に呼ぶ）。
// 枠は inert（フォーカスも入力も受けない）で、絵ができたら（失敗しても）外す。
import { looksLikeIpeDocument } from "../figure/document.js";
                                                
                                                                
import { FigureStoreError,                  } from "./figure-store.js";
import { figureFetch } from "./figure-fetch.js";
                                                          
                                                             
import { Bytes } from "./shim/fs.js";

                               
                                     
                  
                                          
                           
                      
                       
                               
                         
                            
                     
  

/** 図 1 つあたりの待ちの上限の既定値。Pi の組版（実時間の上限 60 秒）を待てる長さ。 */
const DEFAULT_TIMEOUT_MS = 120_000;
/** Ipe に書き出させる SVG の、WASM の中のパス。 */
const SVG_DIR = "/home/ipe/images";
const SVG_PATH = `${SVG_DIR}/figure.svg`;
/** 文言の記録を見に行く間隔（ms）。 */
const POLL_MS = 50;

/** 待ちの上限を過ぎた。 */
class Timeout extends Error {}

function within   (ms        , what        , pending            )             {
  let timer                                           ;
  return Promise.race([
    pending,
    new Promise       ((_ok, fail) => (timer = setTimeout(() => fail(new Timeout(`${what}が ${Math.round(ms / 1000)} 秒のうちに済まない`)), ms))),
  ]).finally(() => clearTimeout(timer));
}

/** cond が真になるまで待つ（POLL_MS ごとに見る）。stop を呼ぶと見るのをやめる（そのとき reached は決まらないまま残る）。 */
function until(cond               )                                           {
  let timer                                           ;
  let stopped = false;
  const reached = new Promise      ((done) => {
    const look = () => {
      if (stopped) return;
      if (cond()) done();
      else timer = setTimeout(look, POLL_MS);
    };
    look();
  });
  return {
    reached,
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}

/** 図のバイト列を、Ipe を起こす前に確かめる。だめなら理由、よければ文字の要素があるかどうか。 */
function precheck(bytes            )                                                                 {
  if (!looksLikeIpeDocument(bytes)) return { ok: false, reason: "Ipe の文書ではない（<?xml で始まり、<ipe の根を持ち、</ipe> で終わること）" };
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml");
  const error = doc.querySelector("parsererror");
  if (error !== null) return { ok: false, reason: `XML として読めない: ${(error.textContent ?? "").trim().split("\n")[0]}` };
  return { ok: true, hasText: doc.querySelector("page text") !== null };
}

/** 組版できなかった理由。outcome は最後の組版の結果、messages は Ipe の文言。 */
function untypesetReason(outcome                          , messages          )         {
  if (outcome !== undefined) {
    const bang = outcome.log.split("\n").find((line) => line.startsWith("! "));
    const code = outcome.status === 0 ? "届かない、または送っていない" : `状態コード ${outcome.status}`;
    return `組版できない（${code}）: ${bang === undefined ? "ログに誤りの行が無い" : bang.slice(2)}`;
  }
  return messages.length > 0 ? `組版できない: ${messages[messages.length - 1]}` : "組版できない（理由が分からない）";
}

/** メモリ上のバイト列で /api/figure に答える置き場（読むだけ）。 */
function memoryStore(figure        , bytes            )              {
  return {
    async load(path) {
      if (path !== figure) throw new FigureStoreError(403, `断った: 絵を作る対象の図ではない: ${path}`);
      return bytes;
    },
    async save() {
      throw new FigureStoreError(405, "絵を作る枠では保存しない");
    },
  };
}

/** SVG から文字の字形（cairo が書く <use xlink:href="#glyph-…"/>）を外す。組版していない原稿の文字は、崩れた形で描かれるため。 */
const withoutGlyphs = (svg        ) => svg.replace(/<use\b[^>]*\bxlink:href="#glyph-[^"]*"[^>]*\/>/g, "");

let serial = 0;

/** 隠した Ipe で図の絵を作る関数。 */
export function ipeRenderer(opts                 )                                                         {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return async (figure, bytes) => {
    const checked = precheck(bytes);
    if (!checked.ok) return { kind: "failed", reason: checked.reason };

    const id = `render-${++serial}-${Math.random().toString(36).slice(2)}`;
    let outcome                          ;
    const latex                    = opts.latex === undefined ? undefined : async (tex, engine) => (outcome = await opts.latex (tex, engine));
    let opened                                                     ;
    const ready = new Promise                                       ((done) => (opened = done));
    opts.host.set(id, {
      quiet: true,
      fetch: (frameFetch) => figureFetch(memoryStore(figure, bytes), frameFetch, location.origin, latex),
      opened: (ui, messages) => opened({ ui, messages }),
    });
    const frame = document.createElement("iframe");
    frame.inert = true;
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.dataset.ipeRender = figure;
    Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "960px", height: "720px", border: "0" });
    frame.src = `ipe/frame.html?figure=${encodeURIComponent(figure)}&frame=${encodeURIComponent(id)}`;
    opts.container.append(frame);
    try {
      const { ui, messages } = await within(timeoutMs, "Ipe の起動", ready);
      if (messages.length > 0) return { kind: "failed", reason: `Ipe が図を開けない: ${messages[0]}` };

      // 事前確認で文字の要素が無ければ「文字なし」（組版しない）。あれば、組めたか、組めなかった理由。
      let text            = checked.hasText ? "typeset" : "none";
      if (checked.hasText && latex === undefined) text = { untypeset: opts.unconfigured };
      else if (checked.hasText) {
        const before = messages.length;
        const message = until(() => messages.length > before);
        let finished                    ;
        try {
          finished = await within(timeoutMs, "組版", Promise.race([
            ui.actionSync("run_latex").then(() => "done"         ),
            message.reached.then(() => "message"         ),
          ]));
        } finally {
          // 組版が先に済んでも、上限で打ち切られても、文言を見に行くタイマーを残さない。
          message.stop();
        }
        if (finished !== "done" || outcome?.pdf === undefined) text = { untypeset: untypesetReason(outcome, messages.slice(before)) };
      }

      try {
        ui.ipe.FS.mkdir(SVG_DIR);
      } catch {
        // すでにある。
      }
      ui.fileDialog = (_options, threadRef) => setTimeout(() => ui.resume(SVG_PATH, threadRef), 0);
      await within(timeoutMs, "SVG の書き出し", ui.actionSync("export_svg"));
      let svg        ;
      try {
        svg = ui.ipe.FS.readFile(SVG_PATH, { encoding: "utf8" });
      } catch {
        return { kind: "failed", reason: `Ipe が SVG を書き出さなかった${messages.length > 0 ? `: ${messages[messages.length - 1]}` : ""}` };
      }
      // 字形を外すのは、組めなかった理由を持つときだけ（文字の無い図には外す字形が無い）。
      if (typeof text === "object") svg = withoutGlyphs(svg);
      const picture          = { mime: "image/svg+xml", data: new Bytes(new TextEncoder().encode(svg))                      };
      return { kind: "ready", picture, text };
    } catch (e) {
      if (e instanceof Timeout) return { kind: "failed", reason: e.message };
      throw e;
    } finally {
      frame.remove();
      opts.host.delete(id);
    }
  };
}

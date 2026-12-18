// Web 版の、舞台に渡す図の絵（stagePictures）と、発表用の単一 HTML の出力（exportDeckHtml）。接続口（backend.ts）が使う。
// 図の絵は図の絵の置き場（figure-pictures.ts）のものだけを使い、図を組み直さない。ready なら実物、pending・failed・絵が無いときは
// 理由の分かる枠（placeholder.ts）を渡し、実物でない図と、文字を組めていない ready の図を FigureIssue として集める
// （集まるのは、今の deck が置いている図だけ）。画面の検証（render）と出力が同じ関数を使う。
// 出力は、検証（違反があれば断る）→ 同じ図の絵で舞台を描く → 実物でない図があれば名指しで断る（文言は core の figureRefusal）→
// ビルドと同じ組み立て（src/render/html.ts の deckHtml）。KaTeX の CSS とプレイヤーの script は、バンドルを作るときにページへ入れたもの
// （src/web/bundle.ts）を受け取る。鍵・合言葉・封筒・config・GitHub の住所は材料に無いので、出力に入らない。書体は、deck の文字に要る
// 分割片だけを data URI で持つ CSS（assets.fontCss。接続口が src/web/fonts.ts で読む）を受け取り、単独・オフラインでも同じ書体で描かれる。
import { relative } from "./shim/path.js";
                                                                      
import { figureRefusal } from "../editor/core.js";
import { deckHtml, renderStage,                                   } from "../render/html.js";
                                                
import { validateDeckJson } from "../validate/deck.js";
import { deckLeaf } from "./deck-id.js";
                                                           
import { figurePlaceholder } from "./placeholder.js";

/** 図の絵が無い（置き場が知らない図）ときの理由。 */
const NO_PICTURE = "図の絵が無い（絵を作るのは、デッキの assets/ の下の .ipe だけ）";

/**
 * 舞台を描く共通の部分（renderStage・renderForEditor）の ipe の引数に渡す関数と、描いた図のうち実物で描けなかったものの一覧。
 * dir はデッキのフォルダ（置き場のパス）。issues() は、ipe が呼ばれた図だけを、最初に呼ばれた順に返す（同じ図は 1 件）。
 */
export function stagePictures(pictures                               , dir        )                                                             {
  const found = new Map                     ();
  const ipe = (srcPath        )          => {
    const path = relative(dir, srcPath);
    const state = pictures.state(path);
    if (state === undefined) {
      found.set(path, { path, kind: "failed", reason: NO_PICTURE });
      return figurePlaceholder("failed", path, NO_PICTURE);
    }
    if (state.kind === "ready") {
      // 未組版として集めるのは、組めなかった理由を持つ形だけ（文字の無い図は出力を断らない）。
      if (typeof state.text === "object") found.set(path, { path, kind: "untypeset", reason: state.text.untypeset });
      return state.picture;
    }
    if (state.kind === "pending") {
      found.set(path, { path, kind: "pending" });
      return figurePlaceholder("pending", path);
    }
    found.set(path, { path, kind: "failed", reason: state.reason });
    return figurePlaceholder("failed", path, state.reason);
  };
  return { ipe, issues: () => [...found.values()] };
}

/**
 * 画面の deck（json）から発表用の単一 HTML を作る。dir はデッキのフォルダ、deckPath は deck.json のパス（置き場の中）、
 * id はデッキの ID（ファイル名 <ID の最後の部分>.html に使う。deck-id.ts の deckLeaf。違うディレクトリの同名は同じ名前になる）。
 * 違反、描画の例外、実物でない図、材料の欠けでは断る（理由を返す）。
 */
export function exportDeckHtml(json         , dir        , deckPath        , pictures                               , assets            , id        )               {
  const refuse = (reason        )               => ({ ok: false, reason });
  if (assets.katexCss === "" || assets.player === "") return refuse("出力の材料（プレイヤーの script か KaTeX の CSS）がページに無い。バンドルを作り直す");
  const { violations, deck } = validateDeckJson(json, dir, deckPath);
  if (deck === undefined || violations.length > 0) return refuse(`違反が ${violations.length} 件ある`);
  const { ipe, issues } = stagePictures(pictures, dir);
  let stage             ;
  try {
    stage = renderStage(deck, ipe);
  } catch (e) {
    return refuse(`描画できない: ${(e         ).message.split("\n")[0]}`);
  }
  const figures = figureRefusal("export", issues());
  if (figures !== undefined) return refuse(figures);
  return { ok: true, html: deckHtml(deck, stage, assets), name: `${deckLeaf(id)}.html` };
}

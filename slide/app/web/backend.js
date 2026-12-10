// Web 版の接続口（エディタの画面 src/editor/app.ts に渡す EditorBackend）。読み書きの相手は GitHub API（github.ts）。
//   load    decks/<ID>/deck.json と、その theme が指す themes/ の下のテーマ、decks/<ID>/ の下の残りのファイル（assets/、data/）を読み、
//           メモリ上の置き場（shim/fs.ts）の /repo/<リポジトリ内のパス> に入れる。版は deck.json の blob の SHA。
//           assets/ の下の .ipe ごとに、blob の SHA を版として図の絵の置き場（figure-pictures.ts）へ知らせる（絵はそこで作る）。
//           theme が themes/ の外を指すとき、deck.json が無いとき・JSON でないときは読まずに断る。
//           GitHub が失敗を返したとき（401・403・5xx など）と通信に失敗したときは、状態コードの分かる文言で断る（文言に鍵は入れない）。
//   render  置き場を相手に、手元版と同じ共通部分（src/editor/render.ts）で検証と描画をする。Ipe の図は、図の絵の置き場の絵を
//           共通部分の ipe の引数へ渡す（ready なら実物、pending なら「準備中」の枠、failed なら理由を書いた枠。placeholder.ts）。
//   figureSaved  Ipe のパネルで図の保存が通ったときに呼ぶ。保存したバイト列を置き場へ入れ（その後の L2 の検証が新しい図を読む）、
//           新しい版を図の絵の置き場へ知らせる。
//   save    検証 → 違反があれば 422（API は呼ばない）→ 固定の整形（src/editor/format.ts）→ 読み込み時の版を付けた PUT。
//           GitHub の 409 は 409（版が合わない）、ほかの失敗は 502 にする。
// 手元版のサーバーと同じく、theme の変更と、デッキのフォルダの外を指す src は検証の前に断る（書くのは deck.json だけ。テーマは読むだけ）。
import { isAbsolute, relative, resolve } from "./shim/path.js";
                                                                      
import { formatDeck } from "../editor/format.js";
import { isAssetChoice, renderForEditor, withText } from "../editor/render.js";
import { InputError, readJson } from "../model/load.js";
                                                        
import { validateDeckJson } from "../validate/deck.js";
import { parseTheme } from "../validate/l1.js";
import { DECK_ID } from "./deck-id.js";
                                                           
import { GitHubError,             } from "./github.js";
import { figurePlaceholder } from "./placeholder.js";
import { putFile } from "./shim/fs.js";

// デッキの ID の形は deck-id.ts にある（図の置き場 figure-store.ts と共有する）。従来どおりここからも書き出す。
export { DECK_ID };
/** 置き場の中の、リポジトリの根。 */
const ROOT = "/repo";

/** 図の絵を作る図（デッキからの相対パス）か。 */
const isPictureFigure = (rel        ) => rel.startsWith("assets/") && rel.toLowerCase().endsWith(".ipe");

/** Web 版の接続口。エディタの口に、図の保存を知らせる口を足したもの。 */
                                          
                                                                        
                                                                        
  

/** 読み込みで GitHub から読めなかった（画面に出す文言を持つ）。 */
class ReadFailure extends Error {}

/** 状態コードごとの、読めない理由の見当。 */
const READ_HINTS                                   = {
  401: "書き込み鍵が無効か、期限が切れている",
  403: "書き込み鍵にこのリポジトリを読む権限が無いか、API の呼び出しの上限に達した",
  404: "見つからない",
};

/** GitHub の読みを待つ。GitHub の失敗と通信の失敗（fetch の TypeError）は ReadFailure にし、それ以外の例外はそのまま投げる。 */
async function read   (call            )             {
  try {
    return await call;
  } catch (e) {
    if (e instanceof GitHubError) {
      const hint = READ_HINTS[e.status] ?? (e.status >= 500 ? "GitHub 側の障害" : "予期しない応答");
      throw new ReadFailure(`GitHub から読めない（${e.status}）: ${hint}`);
    }
    if (e instanceof TypeError) throw new ReadFailure("GitHub から読めない: 通信に失敗した");
    throw e;
  }
}

/** decks/<id>/ のデッキを GitHub API で読み書きする接続口。id は DECK_ID に合うこと。pictures は図の絵の置き場。 */
export function webBackend(client        , id        , pictures                )             {
  if (!DECK_ID.test(id)) throw new Error(`デッキの ID の形が違う: ${id}`);
  const repoDeckPath = `decks/${id}/deck.json`;
  const dir = `${ROOT}/decks/${id}`;
  const deckPath = `${ROOT}/${repoDeckPath}`;
  let themeRef                    ;

  /** 検証の前に断る理由（theme の変更、デッキの外を指す src）。断らなければ undefined。 */
  function refusal(deck         )                     {
    if (deck?.theme !== themeRef) return `theme は変えられない（${themeRef} のまま送る）`;
    for (const slide of Array.isArray(deck.slides) ? deck.slides : []) {
      for (const el of Array.isArray(slide?.elements) ? slide.elements : []) {
        const src = (el                            )?.src;
        if (typeof src !== "string") continue;
        const rel = relative(dir, resolve(dir, src));
        if (src.includes("\0") || src.includes("\\") || isAbsolute(src) || rel === ".." || rel.startsWith("../")) {
          return `断った: 要素 ${String(el.id)} の src: デッキのフォルダの外を指す`;
        }
      }
    }
    return undefined;
  }

  /** decks/<id>/ を読んで置き場に入れる。GitHub から読めなければ ReadFailure を投げる。 */
  async function loadDeck()                      {
    const file = await read(client.readFile(repoDeckPath));
    if (file === undefined) return { ok: false, message: `${repoDeckPath} が無い` };
    let deck         ;
    try {
      deck = JSON.parse(new TextDecoder().decode(file.bytes));
    } catch {
      return { ok: false, message: `${repoDeckPath} が JSON として読めない` };
    }
    const ref = (deck                              )?.theme;
    if (typeof ref !== "string" || ref === "") return { ok: false, message: `${repoDeckPath} に theme が無い` };
    const themePath = resolve(dir, ref);
    if (!themePath.startsWith(`${ROOT}/themes/`)) return { ok: false, message: `テーマは themes/ の下だけを読む: ${ref}` };
    const themeFile = await read(client.readFile(themePath.slice(ROOT.length + 1)));
    if (themeFile === undefined) return { ok: false, message: `テーマが無い: ${themePath.slice(ROOT.length + 1)}` };
    putFile(themePath, themeFile.bytes);
    let theme       ;
    try {
      theme = parseTheme(readJson(themePath), ref);
    } catch (e) {
      if (e instanceof InputError) return { ok: false, message: e.message };
      throw e;
    }
    const others           = [];
    for (const f of await read(client.listFiles(`decks/${id}`))) {
      if (f.path === repoDeckPath) continue;
      const bytes = await read(client.readBlob(f.sha));
      const rel = f.path.slice(`decks/${id}/`.length);
      putFile(`${ROOT}/${f.path}`, bytes);
      others.push(rel);
      if (isPictureFigure(rel)) pictures.setVersion(rel, f.sha, bytes);
    }
    putFile(deckPath, file.bytes);
    themeRef = ref;
    return { ok: true, deck: deck           , version: file.sha, theme, assets: others.filter(isAssetChoice).sort() };
  }

  return {
    async load() {
      try {
        return await loadDeck();
      } catch (e) {
        if (e instanceof ReadFailure) return { ok: false, message: e.message };
        throw e;
      }
    },

    async render(deck) {
      const refused = refusal(deck);
      if (refused !== undefined) return { violations: [], error: refused };
      return renderForEditor(deck, dir, deckPath, (srcPath) => {
        const rel = relative(dir, srcPath);
        const state = pictures.state(rel);
        if (state === undefined) return figurePlaceholder("failed", rel, "図の絵が無い（絵を作るのは、デッキの assets/ の下の .ipe だけ）");
        if (state.kind === "ready") return state.picture;
        return state.kind === "pending" ? figurePlaceholder("pending", rel) : figurePlaceholder("failed", rel, state.reason);
      });
    },

    async save(deck, version) {
      const refused = refusal(deck);
      if (refused !== undefined) return { status: 400, text: refused };
      const { violations } = validateDeckJson(deck, dir, deckPath);
      if (violations.length > 0) return { status: 422, violations: withText(violations), text: "" };
      const text = formatDeck(deck);
      const result = await client.putFile(repoDeckPath, text, version, `Edit ${repoDeckPath} (web editor)`);
      switch (result.kind) {
        case "saved":
          putFile(deckPath, text);
          return { status: 200, version: result.sha, text: "" };
        case "conflict":
          return { status: 409, text: result.text };
        case "failed":
          return { status: 502, text: `GitHub が保存を断った（${result.status}）: ${result.text}` };
      }
    },

    figureSaved(figure, bytes, version) {
      putFile(`${dir}/${figure}`, bytes);
      pictures.setVersion(figure, version, bytes);
    },
  };
}

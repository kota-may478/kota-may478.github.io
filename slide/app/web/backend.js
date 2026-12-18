// Web 版の接続口（エディタの画面 src/editor/app.ts に渡す EditorBackend）。読み書きの相手は GitHub API（github.ts）。
//   load    decks/<ID>/deck.json と、その theme が指す themes/ の下のテーマ、decks/<ID>/ の下の残りのファイル（assets/、data/）を読み、
//           メモリ上の置き場（shim/fs.ts）の /repo/<リポジトリ内のパス> に入れる。版は deck.json の blob の SHA。
//           assets/ の下の .ipe ごとに、blob の SHA を版として図の絵の置き場（figure-pictures.ts）へ知らせる（絵はそこで作る）。
//           theme が themes/ の外を指すとき、deck.json が無いとき・JSON でないときは読まずに断る。
//           GitHub が失敗を返したとき（401・403・5xx など）と通信に失敗したときは、状態コードの分かる文言で断る（文言に鍵は入れない）。
//   render  置き場を相手に、手元版と同じ共通部分（src/editor/render.ts）で検証と描画をする。Ipe の図は、図の絵の置き場の絵を
//           共通部分の ipe の引数へ渡す（ready なら実物、pending なら「準備中」の枠、failed なら理由を書いた枠。placeholder.ts）。
//           実物で描けなかった図と、文字を組めていない図を figures として返す（export.ts の stagePictures）。
//   exportHtml  画面の deck から発表用の単一 HTML を作る（export.ts）。保存はしない。ファイル名は <ID の最後の部分>.html。
//   pdf     PDF の出力の材料（pdf-source.ts）。module はバンドルの vendor/、書体は pdf-fonts/ から取る。
//   uploadAsset  写真か動画を decks/<ID>/assets/ の直下に新しく作る（asset-upload.ts の決まり。同名は上書きせず断る）。
//           deck.json の保存とは別のコミットで、deck を保存しなければ使われないファイルが残る。通ったら置き場と知っている一覧を進める。
//   figureSaved  Ipe のパネルで図の保存が通ったときに呼ぶ。保存したバイト列を置き場へ入れ（その後の L2 の検証が新しい図を読む）、
//           新しい版を図の絵の置き場へ知らせる。
//   save    検証 → 違反があれば 422（API は呼ばない）→ 固定の整形（src/editor/format.ts）→ 読み込み時の版を付けた PUT。
//           GitHub の 409 は 409（版が合わない）、ほかの失敗は 502 にする。
// 共同編集（sync.ts）のために、知っている一覧（deck.json の SHA と、ほかのファイルのパスと SHA）を持つ。読み込みで一覧から作り
// （deck.json の SHA は実際に読んだ版。読みと一覧の間に外の変更が挟まっても、最初の確認が一覧の違いで見つける）、
// deck.json の保存と図の保存のたびに進め、外の版の取り込み（adopt）で外の一覧へ進める。一覧は更新のたびに別のオブジェクトにする。
//   adopt   外の版のファイルを置き場へ入れ、消えたファイルを置き場と図の絵の置き場から外す。変わった .ipe だけ絵を作り直す
//           （同じ版では作り直さない図の絵の置き場の仕組みのまま）。テーマは取り込まない。
//   deckProblem  外の deck.json と、合流した deck を当ててよいか（L1 と、theme が今と同じか）。
// 手元版のサーバーと同じく、theme の変更と、デッキのフォルダの外を指す src は検証の前に断る（書くのは deck.json だけ。テーマは読むだけ）。
import { isAbsolute, relative, resolve } from "./shim/path.js";
                                                                      
import { formatDeck } from "../editor/format.js";
import { isAssetChoice, renderForEditor, withText } from "../editor/render.js";
import { InputError, readJson } from "../model/load.js";
                                                        
import { validateDeckJson } from "../validate/deck.js";
import { parseTheme } from "../validate/l1.js";
import { readFontManifest } from "../render/font-files.js";
import { fetchSlice, loadDeckFontCss,                 } from "./fonts.js";
import { DECK_ID } from "./deck-id.js";
import { exportDeckHtml, stagePictures } from "./export.js";
                                                           
import { GitHubError,             } from "./github.js";
import { existsSync, readFileSync, putFile, removeFile } from "./shim/fs.js";
import { duplicateReason, uploadFailure, uploadPlan } from "./asset-upload.js";
import { checkDeckSchema } from "../validate/l1.js";
import { webPdfSource } from "./pdf-source.js";
import { DECK_FILE, listRemote,                             } from "./sync.js";

// デッキの ID の形は deck-id.ts にある（図の置き場 figure-store.ts と一覧 deck-list.ts と共有する）。従来どおりここからも書き出す。
export { DECK_ID };
/** 置き場の中の、リポジトリの根。 */
const ROOT = "/repo";

/** 図の絵を作る図（デッキからの相対パス）か。拡張子は大文字小文字を区別する（スキーマが .IPE を断るのと同じ側）。 */
/** 発表用 HTML の材料（ページの KaTeX の CSS とプレイヤーの script）と、書体の分割片を読む場所（fontBase）と関数。 */
                                                                                                          

const isPictureFigure = (rel        ) => rel.startsWith("assets/") && rel.endsWith(".ipe");

/** Web 版の接続口。エディタの口に、図の保存を知らせる口と、共同編集の確認の口（sync.ts の SyncSource）を足したもの。 */
                                                                                         
                                                                        
                                                                        
  

/** 読み込みで GitHub から読めなかった（画面に出す文言を持つ）。 */
class ReadFailure extends Error {}

/** 状態コードごとの、読めない理由の見当。 */
const READ_HINTS                                   = {
  401: "書き込み鍵が無効か、期限が切れている",
  403: "書き込み鍵にこのリポジトリを読む権限が無いか、API の呼び出しの上限に達した",
  404: "見つからない",
};

/**
 * GitHub の読みの失敗（GitHub の失敗と、通信の失敗 = fetch の TypeError）の、画面に出す文言。それ以外の例外なら undefined。
 * デッキの読み込みと、デッキの一覧（deck-list.ts）が使う。文言に鍵は入れない。
 */
export function readFailureMessage(e         )                     {
  if (e instanceof GitHubError) {
    const hint = READ_HINTS[e.status] ?? (e.status >= 500 ? "GitHub 側の障害" : "予期しない応答");
    return `GitHub から読めない（${e.status}）: ${hint}`;
  }
  if (e instanceof TypeError) return "GitHub から読めない: 通信に失敗した";
  return undefined;
}

/** GitHub の読みを待つ。読みの失敗は ReadFailure にし、それ以外の例外はそのまま投げる。 */
async function read   (call            )             {
  try {
    return await call;
  } catch (e) {
    const message = readFailureMessage(e);
    if (message !== undefined) throw new ReadFailure(message);
    throw e;
  }
}

/**
 * decks/<id>/ のデッキを GitHub API で読み書きする接続口。id は DECK_ID に合うこと（decks/ からの相対パスで、部分は 1 つか 2 つ）。
 * 読み書きのパスはどれも decks/<id>/ の後ろに付けるだけなので、ディレクトリ入りの ID もそのまま使える。pictures は図の絵の置き場。
 * assets は発表用 HTML の材料（ページの KaTeX の CSS とプレイヤーの script）。空なら出力は理由を出して断る。
 * 書体の分割片は、出力のときに fontBase（ページの URL）の隣の fonts/<basename> から読む（src/web/fonts.ts）。
 */
export function webBackend(client        , id        , pictures                , assets             = { katexCss: "", player: "" })             {
  if (!DECK_ID.test(id)) throw new Error(`デッキの ID の形が違う: ${id}`);
  const repoDeckPath = `decks/${id}/deck.json`;
  const dir = `${ROOT}/decks/${id}`;
  const deckPath = `${ROOT}/${repoDeckPath}`;
  let themeRef                    ;
  /** 知っている一覧（sync.ts の Known）。 */
  let known        = { deckSha: "", files: {} };

  /**
   * 発表用 HTML に入れる書体の CSS（deck の文字に要る分割片だけ）。材料の欠けと違反は exportDeckHtml が断るので、
   * そのときは片を読まずに空の CSS を返す。片を読めなければ { reason }。
   */
  async function exportFontCss(json         )                                                {
    if (assets.katexCss === "" || assets.player === "") return { css: "" };
    const { violations, deck } = validateDeckJson(json, dir, deckPath);
    if (deck === undefined || violations.length > 0) return { css: "" };
    return loadDeckFontCss(readFontManifest(), deck, assets.fontBase ?? "", assets.fetchSlice ?? fetchSlice);
  }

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
    const listing = await read(listRemote(client, id));
    for (const [rel, sha] of Object.entries(listing.files)) {
      const bytes = await read(client.readBlob(sha));
      putFile(`${dir}/${rel}`, bytes);
      others.push(rel);
      if (isPictureFigure(rel)) pictures.setVersion(rel, sha, bytes);
    }
    putFile(deckPath, file.bytes);
    themeRef = ref;
    known = { deckSha: file.sha, files: listing.files };
    return { ok: true, deck: deck           , version: file.sha, theme, assets: others.filter(isAssetChoice).sort(), id };
  }

  return {
    pdf: webPdfSource,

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
      const { ipe, issues } = stagePictures(pictures, dir);
      const result = renderForEditor(deck, dir, deckPath, ipe, Object.keys(known.files));
      return { ...result, figures: issues() };
    },

    async exportHtml(deck) {
      const refused = refusal(deck);
      if (refused !== undefined) return { ok: false, reason: refused };
      const fonts = await exportFontCss(deck);
      if ("reason" in fonts) return { ok: false, reason: fonts.reason };
      return exportDeckHtml(deck, dir, deckPath, pictures, { katexCss: assets.katexCss, player: assets.player, fontCss: fonts.css }, id);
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
          known = { ...known, deckSha: result.sha };
          return { status: 200, version: result.sha, text: "" };
        case "conflict":
          return { status: 409, text: result.text };
        case "failed":
          return { status: 502, text: `GitHub が保存を断った（${result.status}）: ${result.text}` };
      }
    },

    async uploadAsset(file) {
      // 名前と大きさの番人 → 手元の記録の同名 → 上げる直前の assets/ の一覧の同名 → sha なしの PUT（新しく作る。同名は GitHub が 422）。
      const plan = uploadPlan(file.name, file.bytes.length);
      if (!plan.ok) return plan;
      if (Object.hasOwn(known.files, plan.path)) return { ok: false, reason: duplicateReason(plan.path) };
      try {
        const remote = await client.listDir(`decks/${id}/assets`);
        if (remote.some((e) => e.name.normalize("NFC") === plan.name)) return { ok: false, reason: duplicateReason(plan.path) };
        const result = await client.putFile(`decks/${id}/${plan.path}`, file.bytes, undefined, `Add ${plan.path} (web editor)`);
        if (result.kind !== "saved") return { ok: false, reason: uploadFailure(result.kind === "conflict" ? 409 : result.status) };
        // 通ってから置き場と知っている一覧を進める（失敗では何も変えない）。共同編集の確認が自分のコミットを外の変更として読み直さない。
        putFile(`${dir}/${plan.path}`, file.bytes);
        known = { ...known, files: { ...known.files, [plan.path]: result.sha } };
        return { ok: true, path: plan.path, assets: Object.keys(known.files).filter(isAssetChoice).sort() };
      } catch (e) {
        if (e instanceof GitHubError) return { ok: false, reason: uploadFailure(e.status) };
        if (e instanceof TypeError) return { ok: false, reason: uploadFailure("network") };
        throw e;
      }
    },

    videoBytes() {
      return Object.keys(known.files)
        .filter((rel) => rel.startsWith("assets/") && (rel.endsWith(".mp4") || rel.endsWith(".webm")) && existsSync(`${dir}/${rel}`))
        .reduce((sum, rel) => sum + readFileSync(`${dir}/${rel}`).length, 0);
    },

    figureSaved(figure, bytes, version) {
      putFile(`${dir}/${figure}`, bytes);
      pictures.setVersion(figure, version, bytes);
      known = { ...known, files: { ...known.files, [figure]: version } };
    },

    known: () => known,
    listRemote: () => listRemote(client, id),
    failure: readFailureMessage,
    assets: (listing) => Object.keys(listing.files).filter(isAssetChoice).sort(),

    deckProblem(json) {
      const violations = checkDeckSchema(json);
      if (violations.length > 0) return `L1 を通らない: ${violations[0].message}${violations.length > 1 ? ` ほか ${violations.length - 1} 件` : ""}`;
      const ref = (json           ).theme;
      return ref === themeRef ? undefined : `theme が変わっている（${ref}。テーマの変更はページを開き直すまで反映されない）`;
    },

    adopt(listing, blobs, removed) {
      for (const [rel, bytes] of blobs) {
        if (rel === DECK_FILE) {
          putFile(deckPath, bytes);
          continue;
        }
        putFile(`${dir}/${rel}`, bytes);
        if (isPictureFigure(rel)) pictures.setVersion(rel, listing.files[rel], bytes);
      }
      for (const rel of removed) {
        removeFile(`${dir}/${rel}`);
        if (isPictureFigure(rel)) pictures.remove(rel);
      }
      known = listing;
    },
  };
}

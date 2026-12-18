// Web 版のデッキの一覧。URL に ?deck= が無いときに解錠の後と、エディタの「デッキ一覧へ戻る」で戻った後に main.ts が使う（ページは読み直さない）。
// 非公開リポジトリの decks/ の直下を、GitHub の contents API で 1 回だけ読み（github.ts の listDir。下のフォルダはたどらない）、
// フォルダで、名前がデッキの ID の形（deck-id.ts の DECK_ID）に合うものだけを、名前の順（符号単位の昇順）に出す。
// 出すのは ID だけ（タイトルと更新日時はデッキごとの追加の読みが要るので出さない）。デッキ名は解錠の前には読まず、バンドルにも置かない。
// 選ぶと、URL を ?deck=<ID> にして（history.replaceState。ほかの引数と秘密は足さない）、一覧の層を外し、選んだ ID を返す。
// デッキが無い・読めないときは、理由と「もう一度読む」のボタンを出して待つ。押すと、ページを読み直さず、解錠したまま decks/ を読み直す
// （何回でも。読み直している間はボタンを押せない）。
// 見出しは「デッキを選択してください」。一覧を出したときは説明の行（[data-deck-list-message]）を hidden にし、読んでいる間・デッキが無い・
// 読めない・読み直しでは hidden を外して文言を出す。
// 目印:
//   body[data-deck-list="ready" | "empty" | "failed" | "reading"]   一覧を出した / デッキが無い / 読めない（理由は [data-deck-list-message]）
//                                                                    / 再試行で読み直している（最初の読みの間は付けない）
//   [data-deck-list]（一覧の層）、[data-deck-id="<ID>"]（デッキのボタン）、[data-deck-list-message]、
//   [data-deck-list-retry]（「もう一度読む」。デッキが無い・読めないときだけ出す。読み直している間は disabled）
import { readFailureMessage } from "./backend.js";
import { DECK_ID } from "./deck-id.js";
                                          

/** 一覧を読む先のフォルダ。 */
const DECKS = "decks";
/** 読んでいる間の文言。 */
const READING = "デッキの一覧を読んでいる…";
/** デッキが 1 つも無いときの文言。 */
export const NO_DECKS = "decks/ にデッキが無い（decks/<ID>/deck.json を置く）";

                                                                                   

/** decks/ の直下のフォルダのうち、デッキの ID の形に合うものの名前（名前の順）。読めなければ理由の文言。 */
export async function readDeckIds(client                         )                   {
  try {
    const entries = await client.listDir(DECKS);
    const ids = entries.filter((e) => e.type === "dir" && DECK_ID.test(e.name)).map((e) => e.name);
    return { ok: true, ids: ids.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) };
  } catch (e) {
    const message = readFailureMessage(e);
    if (message === undefined) throw e;
    return { ok: false, message };
  }
}

/**
 * 一覧の層を出し、選ばれた ID を返す（選ばれるまで終わらない）。デッキが無い・読めないときは、理由と「もう一度読む」を出して待つ
 * （層は残す）。押すと、ページを読み直さず、同じクライアント（解錠したまま）で decks/ を読み直す。読み直している間はボタンを押せない。
 */
export function chooseDeck(client                         )                  {
  const body = document.body;
  const layer = Object.assign(document.createElement("section"), { className: "ed-decks" });
  layer.dataset.deckList = "";
  const card = Object.assign(document.createElement("div"), { className: "ed-decks-card" });
  const message = Object.assign(document.createElement("p"), { textContent: READING });
  message.dataset.deckListMessage = "";
  const list = document.createElement("ul");
  const retry = Object.assign(document.createElement("button"), { type: "button", className: "ed-decks-retry", textContent: "もう一度読む" });
  retry.dataset.deckListRetry = "";
  card.append(Object.assign(document.createElement("h1"), { textContent: "デッキを選択してください" }), message, list);
  layer.append(card);
  body.append(layer);

  return new Promise((done, fail) => {
    /** 読んだ結果を出す。デッキがあれば一覧、無い・読めなければ理由と再試行のボタン。 */
    const show = (got         ) => {
      if (!got.ok || got.ids.length === 0) {
        message.hidden = false;
        message.textContent = got.ok ? NO_DECKS : got.message;
        body.dataset.deckList = got.ok ? "empty" : "failed";
        retry.disabled = false;
        message.after(retry);
        return;
      }
      retry.remove();
      // 一覧が出たときは説明の行を出さない（節点は残して隠すだけ。空の行の間隔も残さない）。
      message.textContent = "";
      message.hidden = true;
      list.replaceChildren(...got.ids.map((id) => {
        const button = Object.assign(document.createElement("button"), { type: "button", textContent: id });
        button.dataset.deckId = id;
        button.addEventListener("click", () => {
          history.replaceState(null, "", `?deck=${encodeURIComponent(id)}`);
          layer.remove();
          delete body.dataset.deckList;
          done(id);
        });
        const item = document.createElement("li");
        item.append(button);
        return item;
      }));
      body.dataset.deckList = "ready";
    };
    retry.addEventListener("click", async () => {
      if (retry.disabled) return;
      const before = { text: message.textContent, hidden: message.hidden, state: body.dataset.deckList };
      retry.disabled = true;
      message.hidden = false;
      message.textContent = READING;
      body.dataset.deckList = "reading";
      try {
        show(await readDeckIds(client));
      } catch (e) {
        // 読みの失敗でない例外（readDeckIds が投げ直したもの）: 読む前の理由とボタンへ戻し（reading のまま止めない）、上へ投げる。
        message.textContent = before.text;
        message.hidden = before.hidden;
        if (before.state !== undefined) body.dataset.deckList = before.state;
        retry.disabled = false;
        throw e;
      }
    });
    // 最初の読みの間は body[data-deck-list] を付けない（読みの失敗でない例外は今までどおり上へ投げる）。
    readDeckIds(client).then(show, fail);
  });
}

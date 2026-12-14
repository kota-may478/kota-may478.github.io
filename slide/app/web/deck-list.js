// Web 版のデッキの一覧。URL に ?deck= が無いときに解錠の後と、エディタの「デッキ一覧へ戻る」で戻った後に main.ts が使う（ページは読み直さない）。
// 非公開リポジトリの decks/ の直下を、GitHub の contents API で 1 回だけ読み（github.ts の listDir。下のフォルダはたどらない）、
// フォルダで、名前がデッキの ID の形（deck-id.ts の DECK_ID）に合うものだけを、名前の順（符号単位の昇順）に出す。
// 出すのは ID だけ（タイトルと更新日時はデッキごとの追加の読みが要るので出さない）。デッキ名は解錠の前には読まず、バンドルにも置かない。
// 選ぶと、URL を ?deck=<ID> にして（history.replaceState。ほかの引数と秘密は足さない）、一覧の層を外し、選んだ ID を返す。
// 目印:
//   body[data-deck-list="ready" | "empty" | "failed"]   一覧を出した / デッキが無い / 読めない（理由は [data-deck-list-message]）
//   [data-deck-list]（一覧の層）、[data-deck-id="<ID>"]（デッキのボタン）、[data-deck-list-message]
import { readFailureMessage } from "./backend.js";
import { DECK_ID } from "./deck-id.js";
                                          

/** 一覧を読む先のフォルダ。 */
const DECKS = "decks";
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

/** 一覧の層を出し、選ばれた ID を返す。デッキが無い・読めないときは理由を出したまま undefined を返す（層は残す）。 */
export async function chooseDeck(client                         )                              {
  const body = document.body;
  const layer = Object.assign(document.createElement("section"), { className: "ed-decks" });
  layer.dataset.deckList = "";
  const card = Object.assign(document.createElement("div"), { className: "ed-decks-card" });
  const message = Object.assign(document.createElement("p"), { textContent: "デッキの一覧を読んでいる…" });
  message.dataset.deckListMessage = "";
  const list = document.createElement("ul");
  card.append(Object.assign(document.createElement("h1"), { textContent: "デッキを選ぶ" }), message, list);
  layer.append(card);
  body.append(layer);

  const got = await readDeckIds(client);
  if (!got.ok || got.ids.length === 0) {
    message.textContent = got.ok ? NO_DECKS : got.message;
    body.dataset.deckList = got.ok ? "empty" : "failed";
    return undefined;
  }
  message.textContent = "開くデッキを選ぶ（ID の順）";
  return new Promise((done) => {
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
  });
}

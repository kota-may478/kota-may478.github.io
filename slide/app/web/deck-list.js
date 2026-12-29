// Web 版のデッキの一覧。URL に ?deck= が無いときに解錠の後と、エディタの「デッキ一覧へ戻る」で戻った後に main.ts が使う（ページは読み直さない）。
// 非公開リポジトリの decks/ を、GitHub の contents API（github.ts の listDir）で 2 段だけ読む。直下を 1 回読み、フォルダで名前が ID の部分の形
// （deck-id.ts の DECK_PART）に合うものだけを残し、その各直下を 1 回ずつ並行に読む（呼び出しは 1＋残したフォルダの数。3 段目は読まない）。
//   - deck.json があるフォルダは、直下のデッキ（ID は <名前>）。
//   - deck.json が無く、名前が部分の形に合うフォルダがあるフォルダは、ディレクトリ。その下の形に合うフォルダを、デッキ（ID は
//     <ディレクトリ>/<名前>）として出す（その下の deck.json の有無は見ない。無いフォルダも出て、選べば読み込みが理由を出す）。
//   - deck.json もフォルダも無いフォルダは、そのフォルダ自体を直下のデッキとして出す。
// どれか 1 つの読みが失敗したら、一覧全体を失敗として理由を出す（一部だけ黙って落とさない）。
// 出すのは ID だけ（タイトルと更新日時はデッキごとの追加の読みが要るので出さない）。デッキ名もディレクトリ名も解錠の前には読まず、
// バンドルにも置かない。
// 見せ方: 1 枚のカードに、直下のデッキ（見出し無し）を一番上に置き、その下にディレクトリごとの開けるカードを置く。ディレクトリの
// カードは、名前と逆くの字の付いた見出しのボタンでできていて、最初は閉じている。押すとカードが開き、中のデッキのボタンが出る。
// ディレクトリは個別に開閉でき、複数を同時に開ける。並びは、直下のデッキが名前の順、ディレクトリが名前の順、
// その中でデッキ名の順（どれも符号単位の昇順）。
// ボタンの字は ID の最後の部分（deckLeaf）で、data-deck-id は ID 全体。
// 選ぶと、URL を ?deck=<ID>（encodeURIComponent。/ は %2F）にして（history.replaceState。ほかの引数と秘密は足さない）、一覧の層を外し、
// 選んだ ID を返す。
// デッキが無い・読めないときは、理由と「もう一度読む」のボタンを出して待つ。押すと、ページを読み直さず、解錠したまま decks/ を読み直す
// （何回でも。読み直している間はボタンを押せない）。
// 見出しは「デッキを選択してください」。一覧を出したときは説明の行（[data-deck-list-message]）を hidden にし、読んでいる間・デッキが無い・
// 読めない・読み直しでは hidden を外して文言を出す。
// 目印:
//   body[data-deck-list="ready" | "empty" | "failed" | "reading"]   一覧を出した / デッキが無い / 読めない（理由は [data-deck-list-message]）
//                                                                    / 再試行で読み直している（最初の読みの間は付けない）
//   [data-deck-list]（一覧の層）、[data-deck-id="<ID>"]（デッキのボタン）、[data-deck-dir="<ディレクトリ>"]（ディレクトリのカードの見出しのボタン）、
//   [data-deck-list-message]、[data-deck-list-retry]（「もう一度読む」。デッキが無い・読めないときだけ出す。読み直している間は disabled）
import { readFailureMessage } from "./backend.js";
import { DECK_PART, deckLeaf } from "./deck-id.js";
                                                    

/** 一覧を読む先のフォルダ。 */
const DECKS = "decks";
/** 読んでいる間の文言。 */
const READING = "デッキの一覧を読んでいる…";
/** デッキが 1 つも無いときの文言。 */
export const NO_DECKS = "decks/ にデッキが無い（decks/<ディレクトリ>/<デッキ名>/deck.json を置く）";

                                                                                   
                                                                                      

/** 符号単位の昇順。 */
const byCode = (a        , b        ) => (a < b ? -1 : a > b ? 1 : 0);

/** 項目のうち、名前が ID の部分の形に合うフォルダの名前（符号単位の昇順）。 */
const folders = (entries            ) => entries.filter((e) => e.type === "dir" && DECK_PART.test(e.name)).map((e) => e.name).sort(byCode);

/** 2 段読みで得た ID を、直下のデッキとディレクトリ別のデッキに分ける（どちらも名前の順）。 */
export function groupDeckIds(ids                   )             {
  const direct           = [];
  const byDir = new Map                  ();
  for (const id of ids) {
    const at = id.indexOf("/");
    if (at < 0) {
      direct.push(id);
      continue;
    }
    const dir = id.slice(0, at);
    const list = byDir.get(dir) ?? [];
    list.push(id);
    byDir.set(dir, list);
  }
  return {
    direct: direct.sort(byCode),
    dirs: [...byDir.keys()].sort(byCode).map((dir) => ({ dir, ids: byDir.get(dir) .sort(byCode) })),
  };
}

/** decks/ を 2 段読んだデッキの ID（見せる順。直下のデッキの後に、ディレクトリの順にその中のデッキ）。読めなければ理由の文言。 */
export async function readDeckIds(client                         )                   {
  try {
    const top = folders(await client.listDir(DECKS));
    const inside = await Promise.all(top.map((name) => client.listDir(`${DECKS}/${name}`)));
    const direct           = [];
    const nested           = [];
    top.forEach((name, i) => {
      const entries = inside[i];
      const children = entries.some((e) => e.type === "file" && e.name === "deck.json") ? [] : folders(entries);
      if (children.length === 0) direct.push(name);
      else nested.push(...children.map((child) => `${name}/${child}`));
    });
    return { ok: true, ids: [...direct, ...nested] };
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

  const groups                = [];

  return new Promise((done, fail) => {
    const item = (id        ) => {
      const button = Object.assign(document.createElement("button"), { type: "button", className: "ed-deck-item" });
      button.append(Object.assign(document.createElement("span"), { textContent: deckLeaf(id) }));
      const chev = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      chev.setAttribute("class", "ed-deck-chev");
      chev.setAttribute("viewBox", "0 0 24 24");
      chev.setAttribute("aria-hidden", "true");
      chev.setAttribute("focusable", "false");
      const chevPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      chevPath.setAttribute("d", "M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z");
      chev.append(chevPath);
      button.append(chev);
      button.dataset.deckId = id;
      button.addEventListener("click", () => {
        history.replaceState(null, "", `?deck=${encodeURIComponent(id)}`);
        layer.remove();
        delete body.dataset.deckList;
        done(id);
      });
      const li = document.createElement("li");
      li.append(button);
      return li;
    };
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
      message.textContent = "";
      message.hidden = true;
      const direct = got.ids.filter((id) => !id.includes("/"));
      list.replaceChildren(...direct.map(item));
      list.hidden = direct.length === 0;
      for (const group of groups.splice(0)) group.remove();
      let dir                    ;
      let ul                         ;
      for (const id of got.ids.filter((id) => id.includes("/"))) {
        const name = id.slice(0, id.indexOf("/"));
        if (name !== dir || ul === undefined) {
          dir = name;
          ul = document.createElement("ul");
          const chev = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          chev.setAttribute("class", "ed-decks-dir-chev");
          chev.setAttribute("viewBox", "0 0 24 24");
          chev.setAttribute("aria-hidden", "true");
          chev.setAttribute("focusable", "false");
          const chevPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
          chevPath.setAttribute("d", "M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z");
          chev.append(chevPath);
          const heading = Object.assign(document.createElement("button"), { type: "button", className: "ed-decks-dir", textContent: name });
          heading.append(chev);
          heading.dataset.deckDir = name;
          heading.setAttribute("aria-expanded", "false");
          const dirBody = Object.assign(document.createElement("div"), { className: "ed-decks-dir-body", hidden: true });
          dirBody.append(ul);
          const group = Object.assign(document.createElement("div"), { className: "ed-decks-group" });
          group.append(heading, dirBody);
          heading.addEventListener("click", () => {
            const open = dirBody.hidden;
            dirBody.hidden = !open;
            heading.setAttribute("aria-expanded", String(open));
            group.classList.toggle("open", open);
          });
          groups.push(group);
        }
        ul.append(item(id));
      }
      list.after(...groups);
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
        message.textContent = before.text;
        message.hidden = before.hidden;
        if (before.state !== undefined) body.dataset.deckList = before.state;
        retry.disabled = false;
        throw e;
      }
    });
    readDeckIds(client).then(show, fail);
  });
}

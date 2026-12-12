// 文章（改行入りのプレーンテキスト）を行に分け、箇条書きの行を見分ける純関数。
// HTML の生成（src/render/html.ts）とプレイヤーの文字の差し替え（runtime.ts の setPlayerText）が共有し、同じ DOM の形にする。
// deck.json の text は改行入りのプレーンテキストのままで、要素は分割しない（保存の整形と既存デッキの読み込みは変わらない）。
// プレイヤーの連結の約束（runtime.ts 冒頭）に従い、相対 import は持たず、最上位の名前を他のプレイヤーのファイルと重ねない。

/** 1 行。marker があれば箇条書きの行で、marker は記号と直後の半角空白（あれば）、text はその後ろの本文。 */
                                                         

/** 文章を行に分ける。行が markers のどれかで始まれば箇条書きの行にする（長い記号を先に見る）。 */
export function textLines(text        , markers                   )             {
  const sorted = [...markers].filter((m) => m !== "").sort((a, b) => b.length - a.length);
  return text.split("\n").map((line) => {
    const m = sorted.find((x) => line.startsWith(x));
    if (m === undefined) return { text: line };
    const spaces = /^ */.exec(line.slice(m.length)) [0];
    return { marker: m + spaces, text: line.slice(m.length + spaces.length) };
  });
}

/**
 * 文章の DOM の形。箇条書きの行が 1 つも無ければ "plain"（行を <br> でつなぐ、今までの形）、
 * 1 つでもあれば "blocks"（行ごとのブロック。箇条書きの行は記号の箱と本文の箱に分ける）。
 */
export function textShape(lines                     )                     {
  return lines.some((l) => l.marker !== undefined) ? "blocks" : "plain";
}

/** ブロックの class。箇条書きの行は "line bullet"、普通の行は "line"。 */
export function lineClass(line          )         {
  return line.marker === undefined ? "line" : "line bullet";
}

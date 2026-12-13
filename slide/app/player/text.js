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

/** 文字の一部の書式。color は描画に使う値（HTML とプレイヤーでは hex に解決済み）。 */
                                                                             
/** 書式の範囲。start と end は文章の UTF-16 の位置（end は含まない）。 */
                                                                   
/** 文章の断片。format が無ければ書式の無い文字（素のテキストのまま置く）。 */
                                                             
/** 1 行の、記号の断片と本文の断片（textLines の行と、その行の書式の割り方）。 */
                                                                                   

/**
 * 壊れた書式（範囲外、重なり、空、書式なし）を、落ちずに扱える形へ寄せる。範囲は 0..length に切り詰め、
 * start の順に並べ、前の run と重なる部分は前の run を残して捨てる（違反は L2 の text-runs が報告する）。
 */
function usableRuns(runs                                  , length        )              {
  if (runs === undefined || runs.length === 0) return [];
  const out              = [];
  let last = 0;
  for (const r of [...runs].sort((a, b) => a.start - b.start)) {
    const start = Math.max(last, Math.min(length, Math.max(0, r.start)));
    const end = Math.min(length, r.end);
    if (end <= start || (r.bold !== true && r.italic !== true && r.color === undefined)) continue;
    out.push({ ...r, start, end });
    last = end;
  }
  return out;
}

/**
 * 文章の start..end を、書式の境界で断片に割る。colorOnly なら色だけを掛ける（箇条書きの記号。太字と斜体で記号の幅と
 * ぶら下げの位置が変わらないように）。空の範囲は断片を返さない。断片をつなぐと元の文字列になる。
 */
export function runPieces(text        , start        , end        , runs                                  , colorOnly = false)              {
  const out              = [];
  let at = start;
  const push = (to        , format            ) => {
    if (to <= at) return;
    const piece            = { text: text.slice(at, to) };
    if (format !== undefined) piece.format = format;
    out.push(piece);
    at = to;
  };
  for (const r of usableRuns(runs, text.length)) {
    if (r.end <= start || r.start >= end) continue;
    push(Math.max(start, r.start));
    const format            = {};
    if (r.bold === true && !colorOnly) format.bold = true;
    if (r.italic === true && !colorOnly) format.italic = true;
    if (r.color !== undefined) format.color = r.color;
    push(Math.min(end, r.end), Object.keys(format).length > 0 ? format : undefined);
  }
  push(end);
  return out;
}

/** 文章を行に分け、行ごとに記号と本文を書式の境界で割る（textLines と同じ行。改行の字はどの断片にも入らない）。 */
export function textPieceLines(text        , markers                   , runs                                  )              {
  let offset = 0;
  return textLines(text, markers).map((line) => {
    const markerEnd = offset + (line.marker?.length ?? 0);
    const lineEnd = markerEnd + line.text.length;
    const piece            = {
      line,
      marker: line.marker === undefined ? [] : runPieces(text, offset, markerEnd, runs, true),
      body: runPieces(text, markerEnd, lineEnd, runs),
    };
    offset = lineEnd + 1;
    return piece;
  });
}

/** 書式の断片の inline の style（該当するものだけを、太さ・斜体・色の順に書く）。 */
export function pieceStyle(f           )         {
  return [
    ...(f.bold === true ? ["font-weight:500"] : []),
    ...(f.italic === true ? ["font-style:italic"] : []),
    ...(f.color !== undefined ? [`color:${f.color}`] : []),
  ].join(";");
}

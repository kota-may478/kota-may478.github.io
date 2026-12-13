// 直接テキスト編集の中身のモデル（純関数。DOM に触れない）。ブラウザ（text-edit.ts）と Node（テスト）の両方で動く。
// 値は deck.json の text と同じ改行入りのプレーンテキストで、位置はその文字列の位置（UTF-16 の添字）で持つ。
// 編集要素の DOM は舞台と同じ形（src/player/text.ts の textLines・textShape）に組むので、行ごとに
// 「行の範囲」と「箇条書きの記号（直後の半角空白を含む）の範囲」を、元の文字列の位置で出す（textSegments）。
// 範囲の置き換え（replaceRange）と、編集の中だけの元に戻す・やり直す（EditHistory）もここに置く。
                                                 
import { textLines, textShape } from "../player/text.js";

/** 1 行の範囲（end は行末の位置で、改行は含まない）。marker は箇条書きの記号と直後の半角空白の範囲。 */
                                                                                              

/** 文章を行ごとの範囲に分ける。行の範囲を改行でつなぐと元の文字列の全体になる。 */
export function textSegments(value        , markers                   )            {
  let at = 0;
  return textLines(value, markers).map((l) => {
    const start = at;
    const marker = l.marker === undefined ? undefined : { start, end: start + l.marker.length };
    const end = start + (l.marker?.length ?? 0) + l.text.length;
    at = end + 1;
    return marker === undefined ? { start, end } : { start, end, marker };
  });
}

/** 文章の DOM の形（舞台と同じ。箇条書きの行が 1 つでもあれば blocks）。 */
export const shapeOf = (value        , markers                   )                     => textShape(textLines(value, markers));

/** 位置 offset の行と、行の中の位置。範囲の外は両端へ寄せる。 */
export function lineAt(value        , offset        )                                {
  const o = clamp(offset, value.length);
  const before = value.slice(0, o).split("\n");
  return { line: before.length - 1, col: before[before.length - 1].length };
}

/** start から end までを insert に置き換える（start と end は逆順でもよい）。カーソルは入れた文字の後ろ。 */
export function replaceRange(value        , start        , end        , insert        )                                   {
  const a = clamp(Math.min(start, end), value.length);
  const b = clamp(Math.max(start, end), value.length);
  return { value: value.slice(0, a) + insert + value.slice(b), caret: a + insert.length };
}

const clamp = (n        , max        ) => Math.max(0, Math.min(max, Math.round(n)));

// ---- 編集の中の履歴 ----

/** 編集の 1 つの状態（値と選択範囲。start は選択の起点、end は終点）。runs は値の文字の一部の書式（無ければ書式なし）。 */
                                                                                                 

/**
 * 編集の中だけの元に戻す・やり直す。typing は続けて打っている文字の塊の終わりの位置で、次の打鍵がそこから続けば
 * 同じ 1 件にまとめる（ほかの編集や、位置が飛んだ打鍵で切る）。
 */
                                                                                                                     

export const startEditHistory = (s           )              => ({ past: [], present: s, future: [], typing: undefined });

/** 編集を 1 件積む。typedAt は文字を打った編集の始めの位置（打鍵でなければ undefined）。値と書式が変わらなければ積まない。 */
export function pushEdit(h             , next           , typedAt         )              {
  if (next.value === h.present.value && JSON.stringify(next.runs ?? []) === JSON.stringify(h.present.runs ?? [])) return { ...h, present: next };
  const merge = typedAt !== undefined && h.typing === typedAt && h.past.length > 0;
  const typing = typedAt === undefined ? undefined : next.end;
  return { past: merge ? h.past : [...h.past, h.present], present: next, future: [], typing };
}

/** 元に戻す。戻す先が無ければ同じ履歴。 */
export function undoEdit(h             )              {
  const prev = h.past[h.past.length - 1];
  if (prev === undefined) return h;
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future], typing: undefined };
}

/** やり直す。やり直す先が無ければ同じ履歴。 */
export function redoEdit(h             )              {
  const next = h.future[0];
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: h.future.slice(1), typing: undefined };
}

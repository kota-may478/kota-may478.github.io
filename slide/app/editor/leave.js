// デッキを離れて一覧へ戻ってよいか（Web 版の「デッキ一覧へ戻る」）の判定表。DOM に依らない純関数で、app.ts の requestLeave が使う。
// 表は上から順に見て、最初に当たった行で決まる:
//   1  Ipe の図（パネルの枠）が開いている       → 断る（理由を出す。未保存の確認の層は出さない。開いた図を捨てない）
//   2  保存中か素材のアップロード中             → 断る（終わるのを待つ）
//   3  デッキを読めていない                     → 離れる（捨てる編集が無い）
//   4  未保存の変更が無い                       → 離れる（409 の競合中や保存の失敗の後でも、捨てる編集が無い）
//   5  未保存の変更がある                       → 確認の層を出す。保存の門が通らないときは「保存して戻る」を使えなくし、その理由を出す

/** 判定の材料。saveReason は保存の門が断るときの理由（canSave が false のときだけ意味を持つ）。 */
                                                                                                                                           

/** 判定の答え。refuse は断る（理由を出す）、leave はそのまま離れる、confirm は未保存の確認の層を出す。 */
                          
                                    
                   
                                                                          

/** Ipe の図が開いているときの理由。 */
export const FIGURE_OPEN_REASON = "Ipeの図を閉じてから戻ってください";
/** 保存中・アップロード中の理由。 */
export const SAVING_REASON = "保存が終わってから戻ってください";

export function leaveGate(s            )               {
  if (s.figureOpen) return { do: "refuse", reason: FIGURE_OPEN_REASON };
  if (s.saving) return { do: "refuse", reason: SAVING_REASON };
  if (!s.loaded || !s.unsaved) return { do: "leave" };
  return { do: "confirm", save: s.canSave ? { ok: true } : { ok: false, reason: s.saveReason } };
}

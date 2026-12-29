// 狭い画面（スマホ幅）の殻の状態。左のサムネイルと右の作業パネルの開閉を 1 つの状態 Shell に持ち、変え方は純関数 shellStep だけにする。
// 狭い画面かどうかは画面幅だけで決める（媒体クエリ NARROW_QUERY。User-Agent やタッチの有無は見ない）。CSS（page.ts）と app.ts の
// matchMedia が同じ文字列を使う。screen に限るので、印刷のメディアでは狭い画面の CSS を当てない。
// 開閉の状態は deck.json に書かない（画面だけの状態）。
// 守ること（禁じる状態）: 従来の幅でサムネイルが開いている（F1）。狭い画面でサムネイルと作業パネルが同時に開いている（F2）。
// 遷移（T1〜T15）は shellStep のコメントにある。変わらない遷移は、受け取ったのと同じオブジェクトを返す（呼ぶ側は何もしない）。
// ドロップダウンを画面の中へ寄せる計算 fitDropdown と、画面基準で置く計算 placeDropdown もここに置く（menus.ts が使う）。
                                          

/** 狭い画面とみなす境界の幅（px）。幅がこれ未満なら狭い画面。 */
export const NARROW_MAX = 960;
/** 狭い画面の媒体クエリ（幅 < NARROW_MAX。小数の幅でも境界をまたがないよう 0.02 だけ引く）。 */
export const NARROW_QUERY = "screen and (max-width:959.98px)";

/** 殻の状態。narrow は狭い画面か、thumbs は狭い画面でサムネイルを重ねて開いているか、panel は開いている作業パネルのタブ。 */
                                                                                      

/**
 * 殻の出来事。width は画面幅の変化（narrow は今の幅が狭い画面か、printing は印刷の間か）、toggle-thumbs はサムネイルの開閉のボタン、
 * pick はサムネイルかステップのサムネイルを選んだ、move はサムネイルのドラッグでの並べ替え、panel はパネルを tab にする（undefined は閉じる）、
 * escape は Esc。
 */
                        
                                                         
                             
                            
                    
                    
                                                
                       

/** s に patch を当てた状態。何も変わらなければ s そのもの。 */
function patched(s       , patch                )        {
  const next = { ...s, ...patch };
  return next.narrow === s.narrow && next.thumbs === s.thumbs && next.panel === s.panel ? s : next;
}

/**
 * 次の状態。遷移は次の 16 件で全部:
 *   T1  width で printing → 変えない（印刷の間は寸法も媒体も画面と違うので置き直さない）
 *   T2  width で narrow が今と同じ → 変えない
 *   T3  width で従来 → 狭い → サムネイルもパネルも閉じる（狭い画面の既定の形）
 *   T4  width で狭い → 従来 → サムネイルを閉じ（従来の幅では格子の中に見える）、パネルはそのまま
 *   T5  toggle-thumbs、従来の幅 → 変えない
 *   T6  toggle-thumbs、狭い画面で閉じている → サムネイルを開き、パネルを閉じる
 *   T7  toggle-thumbs、狭い画面で開いている → サムネイルを閉じる
 *   T8  pick → 変えない（欄の中の選択では閉じない）
 *   T9  close-thumbs、狭い画面で開いている → サムネイルを閉じる
 *   T9b close-thumbs、それ以外 → 変えない
 *   T10 move → いつも変えない（並べ替えの間は開いたまま）
 *   T11 panel(tab)、従来の幅 → パネルを tab にする
 *   T12 panel(tab が undefined でない)、狭い画面 → パネルを tab にし、サムネイルを閉じる
 *   T13 panel(undefined)、狭い画面 → パネルを閉じる（サムネイルはそのまま）
 *   T14 escape、狭い画面で開いている → サムネイルを閉じる
 *   T15 escape、それ以外 → 変えない（呼ぶ側は選択の解除へ落とす）
 */
export function shellStep(s       , e            )        {
  switch (e.type) {
    case "width":
      if (e.printing || e.narrow === s.narrow) return s;
      return e.narrow ? patched(s, { narrow: true, thumbs: false, panel: undefined }) : patched(s, { narrow: false, thumbs: false });
    case "toggle-thumbs":
      if (!s.narrow) return s;
      return s.thumbs ? patched(s, { thumbs: false }) : patched(s, { thumbs: true, panel: undefined });
    case "close-thumbs":
      return s.narrow && s.thumbs ? patched(s, { thumbs: false }) : s;
    case "pick":
    case "move":
      return s;
    case "escape":
      return s.narrow && s.thumbs ? patched(s, { thumbs: false }) : s;
    case "panel":
      if (s.narrow && e.tab !== undefined) return patched(s, { panel: e.tab, thumbs: false });
      return patched(s, { panel: e.tab });
  }
}

/** 矩形（画面の座標、px）。 */
                                                                                

/**
 * 開いたドロップダウン（矩形 rect）を、画面（幅 w、高さ h）の中へ寄せる量。shift は左へ寄せる量（px。収まっていれば 0。
 * 左端を margin より左へは出さない）、maxHeight は下へ出るときの高さの上限（収まっていれば undefined）。
 */
export function fitDropdown(rect      , view                          , margin = 8)                                                   {
  const over = rect.right - (view.w - margin);
  const shift = over > 0 ? Math.max(0, Math.min(over, rect.left - margin)) : 0;
  const maxHeight = rect.bottom > view.h - margin ? Math.max(0, view.h - margin - rect.top) : undefined;
  return { shift, maxHeight };
}

/**
 * 画面基準（position:fixed）で出すドロップダウン（大きさ size）の置き場所。button はボタンの矩形、view は画面の幅と高さ（px）。
 * ボタンの左下に置き、右へ出る分は左へ寄せ、左端は margin より左へ出さない。下へ出るときは maxHeight で高さを抑える
 * （収まっていれば undefined）。狭い画面のツールバーの倍率の一覧が使う（menus.ts）。
 */
export function placeDropdown(button      , size                          , view                          , margin = 8)                                                               {
  const left = Math.max(margin, Math.min(button.left, view.w - margin - size.w));
  const top = button.bottom;
  const maxHeight = top + size.h > view.h - margin ? Math.max(0, view.h - margin - top) : undefined;
  return { left, top, maxHeight };
}

/**
 * 画面基準（position:fixed）で出すサブメニュー（大きさ size）の置き場所。parent は親の項目の矩形、view は画面の幅と高さ（px）。
 * 親の右上に置き、右へ出るなら親の左へ返す（それでも左へ出るなら左端を margin に揃える）。下へ出る分は上へ寄せ（上端は margin より
 * 上へ出さない）、画面より高ければ maxHeight で高さを抑える（収まっていれば undefined）。従来の幅の配置のメニューが使う（menus.ts）。
 */
export function placeSubmenu(parent      , size                          , view                          , margin = 8)                                                               {
  const right = parent.right + size.w <= view.w - margin;
  const left = right ? parent.right : Math.max(margin, parent.left - size.w);
  const room = view.h - 2 * margin;
  const maxHeight = size.h > room ? Math.max(0, room) : undefined;
  const h = Math.min(size.h, room);
  const top = Math.max(margin, Math.min(parent.top, view.h - margin - h));
  return { left, top, maxHeight };
}

// ページ番号の規則。表記を変えるときはこの関数だけを直す。
// 本編は「n / N」。N は表紙（1 枚目）から、最初の appendix の前までの枚数。
// appendix のスライドは「A-1」「A-2」… で、分母を付けない。
// ページ番号を出すかは hasPageNumber だけが決める。切り替えられるのは白紙だけで、白紙以外は常に出す。
// 出さない白紙も、枚数と Appendix の数え方には含める（pageNumberLabel は出すかどうかを見ない）。
// この module はブラウザにも配る（エディタの白紙の切り替え）。型のほかは import しない。
                                                                     

/** ページ番号の既定とスライドの切り替えが効く、ただ 1 つのレイアウト。 */
export const BLANK_LAYOUT             = "白紙";

/** ページ番号を出すか。白紙はスライドの項目 → テーマのレイアウトの既定 → true の順、白紙以外は書かれた値によらず true。 */
export function hasPageNumber(slide                                         , theme                        )          {
  if (slide.layout !== BLANK_LAYOUT) return true;
  return slide.pageNumber ?? theme.layouts[BLANK_LAYOUT]?.pageNumber ?? true;
}

export function pageNumberLabel(slides                                  , index        )         {
  const firstAppendix = slides.findIndex((s) => s.appendix);
  const mainCount = firstAppendix < 0 ? slides.length : firstAppendix;
  return slides[index].appendix ? `A-${index - mainCount + 1}` : `${index + 1} / ${mainCount}`;
}

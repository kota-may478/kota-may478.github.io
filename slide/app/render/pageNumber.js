// ページ番号の規則。表記を変えるときはこの関数だけを直す。
// 本編は「n / N」。N は表紙（1 枚目）から、最初の appendix の前までの枚数。
// appendix のスライドは「A-1」「A-2」… で、分母を付けない。

export function pageNumberLabel(slides                                  , index        )         {
  const firstAppendix = slides.findIndex((s) => s.appendix);
  const mainCount = firstAppendix < 0 ? slides.length : firstAppendix;
  return slides[index].appendix ? `A-${index - mainCount + 1}` : `${index + 1} / ${mainCount}`;
}

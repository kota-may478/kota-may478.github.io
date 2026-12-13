// エディタの画面のアイコン（自前の SVG。外部の CDN と、ほかの製品のアイコン・ロゴは使わない）と、印の節点（絵は logo.ts の CSS）。
// 殻（page.ts、Node）と画面（app.ts、ブラウザ）の両方が読む。値は定数の文字列だけで、deck の値は入れない。
// どれも 24 の格子の線画で、色は currentColor。src・href の属性は使わない（殻の HTML の外部参照の照合に当たらないように）。

/** 線画の SVG（大きさは CSS の .ed-icon で決める）。 */
const icon = (body        )         =>
  `<svg class="ed-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

/**
 * 左上と解錠画面の印（いるかの丸マーク）の節点。絵のデータは持たない: 絵は殻の CSS の .ed-logo の規則（logo.ts）が 1 か所だけ持ち、
 * 編集画面と解錠画面が同じ規則の同じ絵を使う。
 */
export const LOGO = `<span class="ed-logo" role="img" aria-label="いるかの印"></span>`;

export const ICONS = {
  play: icon(`<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>`),
  download: icon(`<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>`),
  undo: icon(`<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H11"/>`),
  redo: icon(`<path d="m15 7 4.5 4.5L15 16"/><path d="M19 11.5H9.5a5 5 0 0 0 0 10H13"/>`),
  save: icon(`<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>`),
  caret: `<svg class="ed-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5z" fill="currentColor"/></svg>`,
  plus: icon(`<path d="M12 5v14M5 12h14"/>`),
  text: icon(`<path d="M5 6.5V5h14v1.5M12 5v14M9 19h6"/>`),
  math: icon(`<path d="M17 5H6.5l6 7-6 7H17"/>`),
  shape: icon(`<rect x="4.5" y="6" width="9" height="9" rx="1"/><circle cx="15" cy="14.5" r="4.5"/>`),
  path: icon(`<path d="M4 18c3-9 6-9 8-4s5 5 8-6"/>`),
  region: icon(`<path d="m5 17 3-10 7 2 4 8z"/>`),
  ipe: icon(`<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="m7 15 3.5-4 3 3 2-2 2.5 3"/>`),
  image: icon(`<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.8"/><path d="m5 18 5-5 3.5 3.5 2-2L19 18"/>`),
  video: icon(`<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M10 9.5v5l4.5-2.5z" fill="currentColor"/>`),
  table: icon(`<rect x="3.5" y="5" width="17" height="14" rx="1"/><path d="M3.5 9.5h17M3.5 14.2h17M9.2 5v14M14.8 5v14"/>`),
  pdf: icon(`<path d="M6 3.5h8.5L18 7v13.5H6z"/><path d="M14.5 3.5V7H18M9 12.5h6M9 15.5h6M9 9.5h3"/>`),
  trash: icon(`<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>`),
  duplicate: icon(`<rect x="8" y="8" width="11.5" height="11.5" rx="1.5"/><path d="M5 15.5V6a1.5 1.5 0 0 1 1.5-1.5H16"/>`),
  copy: icon(`<rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/><rect x="4.5" y="4.5" width="11" height="11" rx="1.5"/>`),
  paste: icon(`<path d="M9 5H6.5A1.5 1.5 0 0 0 5 6.5v12A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-12A1.5 1.5 0 0 0 17.5 5H15"/><rect x="9" y="3.5" width="6" height="3" rx="1"/>`),
  front: icon(`<rect x="8" y="8" width="11" height="11" rx="1" fill="currentColor"/><path d="M5 15V5h10"/>`),
  back: icon(`<rect x="8" y="8" width="11" height="11" rx="1"/><rect x="4.5" y="4.5" width="8" height="8" rx="1" fill="currentColor"/>`),
  forward: icon(`<path d="M12 19V7M7.5 11.5 12 7l4.5 4.5M6 4h12"/>`),
  backward: icon(`<path d="M12 5v12M7.5 12.5 12 17l4.5-4.5M6 20h12"/>`),
  alignLeft: icon(`<path d="M4.5 4v16M8 8h11M8 16h7"/>`),
  alignCenter: icon(`<path d="M12 4v16M6 8h12M8 16h8"/>`),
  alignRight: icon(`<path d="M19.5 4v16M5 8h11M9 16h7"/>`),
  alignTop: icon(`<path d="M4 4.5h16M8 8v11M16 8v7"/>`),
  alignMiddle: icon(`<path d="M4 12h16M8 6v12M16 8v8"/>`),
  alignBottom: icon(`<path d="M4 19.5h16M8 5v11M16 9v7"/>`),
  distributeH: icon(`<path d="M4 4v16M20 4v16"/><rect x="9.5" y="7" width="5" height="10" rx="1"/>`),
  distributeV: icon(`<path d="M4 4h16M4 20h16"/><rect x="7" y="9.5" width="10" height="5" rx="1"/>`),
  textLeft: icon(`<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>`),
  textCenter: icon(`<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>`),
  textRight: icon(`<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>`),
  textJustify: icon(`<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>`),
  valignTop: icon(`<path d="M4 4.5h16M12 8v12M8.5 11.5 12 8l3.5 3.5"/>`),
  valignCenter: icon(`<path d="M4 12h16M12 3v5.5M12 15.5V21M9.5 6 12 8.5 14.5 6M9.5 18 12 15.5 14.5 18"/>`),
  valignBottom: icon(`<path d="M4 19.5h16M12 4v12M8.5 12.5 12 16l3.5-3.5"/>`),
  format: icon(`<path d="M5 7h8M17 7h2M5 17h2M11 17h8"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>`),
  layers: icon(`<path d="m12 4 8 4.5-8 4.5-8-4.5z"/><path d="m4 12.5 8 4.5 8-4.5M4 16.5l8 4.5 8-4.5"/>`),
  figures: icon(`<path d="M4 19 10 6l4 8 2-3 4 8z"/>`),
  warning: icon(`<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.5M12 17.2v.1"/>`),
  close: icon(`<path d="m6 6 12 12M18 6 6 18"/>`),
}         ;

                                          

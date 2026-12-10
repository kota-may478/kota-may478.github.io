// Ipe の文書に見えるかの判定。手元版の図サーバー（server.ts）と Web 版の図の置き場（src/web/figure-store.ts）が同じものを使う。
// ブラウザでも動くように、Node の Buffer を使わず、ほかのファイルも import しない。

const decoder = new TextDecoder("utf-8", { ignoreBOM: true });

/** Ipe の文書に見えるか（XML 宣言で始まり、ipe の根を持ち、</ipe> で終わる）。 */
export function looksLikeIpeDocument(data            )          {
  const head = decoder.decode(data).replace(/^﻿/, "").trimStart();
  return head.startsWith("<?xml") && /<ipe\s/.test(head) && head.trimEnd().endsWith("</ipe>");
}

// Web 版の PDF の出力の材料（接続口の pdf。src/editor/backend.ts の PdfSource）。
// module はバンドルの vendor/pdfkit.js と vendor/svg-to-pdfkit.js（裸の指定を web-build の対応表が書き換える）を
// 動的な import で読む。ふだんの画面の読み込みには入らず、出力のボタンを押したときに初めて取りに行く。
// 書体はページからの相対の pdf-fonts/<name>（同梱書体の実体と KaTeX の TTF。src/render/pdf-files.ts の PDF_FONT_FILES）。
// 手元版（src/editor/backend.ts の httpBackend）は同じものをサーバーの GET /pdf/<name> から取る。
                                                                                 

/** ページからの相対で材料を置いている場所（バンドルの根）。 */
const base = ()         => document.baseURI;

export const webPdfSource            = {
  async modules() {
    const [kit, svg] = await Promise.all([
      import("../../vendor/pdfkit.js")                                         ,
      import("../../vendor/svg-to-pdfkit.js")                                  ,
    ]);
    return { PDFDocument: kit.default, SVGtoPDF: svg.default };
  },
  async font(name) {
    const res = await fetch(new URL(`pdf-fonts/${name}`, base()).href);
    if (!res.ok) throw new Error(`書体 ${name} を読めない: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  },
};

// PDF の出力の測る層。手元版と Web 版の両方の画面（app.ts）が使う。新しい描画経路は作らない:
// 最後の検証が返した舞台の HTML の section を、サムネイルと同じ staticClone（thumbs.ts）で複製して各スライドの最終ステップを当て、
// 1 枚ずつ div.ed-print-page > div.stage に入れて、同じ文書の body の直下の層 div.ed-print[data-print-layer] に並べる。
// 層は画面には見せない（page.ts の CSS）。各ページは縮めない 1920×1080 の舞台で、書体と画像を読み終えてから pdf-measure.ts が測る。
// 測る前に pdf-video.ts が、見えている動画要素の .video-print の先頭へ静止画の <img>（data URL）を足し、層の <video> を全部外す
// （pdf-measure.ts は動画を見ず、静止画は絵として、帯の字は文字として測る）。
// 測り終えたら層を片付ける。保存はせず、エディタの状態（選択・スライド・ステップ・倍率・未保存）は触らない。
// 目印: body の直下の [data-print-layer]（層）、その中の [data-print-page="<i>"]（スライド i のページ。0 始まり）。
// 複製は .el の id を外すので、複製の前に各 .el の id を data-pdf-element に写す（pdf-measure.ts が断りの要素をこの id で名指しする）。
                                                      
import { staticClone } from "./thumbs.js";

/** 測る層を作り直して body の直下に置く（前の層があれば消す）。各スライドの最終ステップの複製を 1 枚 1 ページで並べる。 */
export function buildPrintLayer(doc          , stageHtml        , player            )              {
  removePrintLayer(doc);
  const template = doc.createElement("template");
  template.innerHTML = stageHtml;
  const sections = [...template.content.children].filter((n) => n.classList.contains("slide"));
  const layer = Object.assign(doc.createElement("div"), { className: "ed-print" });
  layer.dataset.printLayer = "";
  sections.forEach((section, i) => {
    const slide = player.slides[i];
    if (slide === undefined) return;
    for (const el of section.querySelectorAll             (":scope > .el[id]")) el.dataset.pdfElement = el.id;
    const stage = Object.assign(doc.createElement("div"), { className: "stage" });
    stage.append(staticClone(doc, section, slide, slide.stepCount - 1, player.stage));
    const page = Object.assign(doc.createElement("div"), { className: "ed-print-page" });
    page.dataset.printPage = String(i);
    page.append(stage);
    layer.append(page);
  });
  doc.body.append(layer);
  return layer;
}

/** 層の書体と画像の準備を待つ（層は画面では見えないが組まれているので、使う書体の読み込みが始まる）。 */
export async function printReady(layer             )                {
  layer.getBoundingClientRect();
  await layer.ownerDocument.fonts.ready;
  await Promise.all([...layer.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined)));
}

/** 測る層を片付ける（無ければ何もしない）。 */
export function removePrintLayer(doc          )       {
  doc.body.querySelector(":scope > [data-print-layer]")?.remove();
}

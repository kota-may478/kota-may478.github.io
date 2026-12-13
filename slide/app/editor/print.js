// PDF の出力（ブラウザの印刷）の印刷層。手元版と Web 版の両方の画面（app.ts）が使う。新しい描画経路は作らない:
// 最後の検証が返した舞台の HTML の section を、サムネイルと同じ staticClone（thumbs.ts）で複製して各スライドの最終ステップを当て、
// 1 枚ずつ div.ed-print-page > div.stage に入れて、同じ文書の body の直下の層 div.ed-print[data-print-layer] に並べる。
// 層は画面には見せない（page.ts の CSS。印刷のときだけ層を出し、ほかを隠す）。書体と画像を読み終えてから印刷を始め、
// 印刷が終わったら（afterprint）層を片付ける。保存はせず、エディタの状態（選択・スライド・ステップ・倍率・未保存）は触らない。
// 目印: body の直下の [data-print-layer]（層）、その中の [data-print-page="<i>"]（スライド i のページ。0 始まり）。
// 層がある間は body に [data-print-active] を付ける（印刷の CSS が、これがあるときだけエディタを隠す）。
// 層がある間は、名前の無いページの紙の style（page.ts の <style data-print-paper>）の media を print にし、片付けると not all に戻す。
                                                      
import { staticClone } from "./thumbs.js";

/** 印刷層を作り直して body の直下に置く（前の層があれば消す）。各スライドの最終ステップの複製を 1 枚 1 ページで並べる。 */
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
    const stage = Object.assign(doc.createElement("div"), { className: "stage" });
    stage.append(staticClone(doc, section, slide, slide.stepCount - 1));
    const page = Object.assign(doc.createElement("div"), { className: "ed-print-page" });
    page.dataset.printPage = String(i);
    page.append(stage);
    layer.append(page);
  });
  doc.body.append(layer);
  doc.body.dataset.printActive = "";
  paper(doc, "print");
  return layer;
}

/** 層の書体と画像の準備を待つ（層は画面では見えないが組まれているので、使う書体の読み込みが始まる）。 */
export async function printReady(layer             )                {
  layer.getBoundingClientRect();
  await layer.ownerDocument.fonts.ready;
  await Promise.all([...layer.querySelectorAll("img")].map((img) => img.decode().catch(() => undefined)));
}

/** 印刷層を片付ける（無ければ何もしない）。 */
export function removePrintLayer(doc          )       {
  doc.body.querySelector(":scope > [data-print-layer]")?.remove();
  delete doc.body.dataset.printActive;
  paper(doc, "not all");
}

/** 名前の無いページの紙の style の media を替える（何度呼んでも同じ結果）。 */
function paper(doc          , media        )       {
  doc.querySelector("style[data-print-paper]")?.setAttribute("media", media);
}

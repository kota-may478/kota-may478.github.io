// Ipe 図の実寸を測る純関数。ブラウザの束にも入るので node: は読まない。
// 実寸は、第 1 ページの図を構成する点の外形（全部の点のいちばん小さい座標からいちばん大きい座標まで、pt）である。
// どの点が入るかの基準は tools/slide-ipe/README.md の節「点の定義」で、このファイルはそれに従う
// （Python の点検 tools/slide-ipe/ipe_check.py の figure_pages と同じ定義。違う判定は同じ節の表にある）。
// 曲線の極値、文字の箱、線の太さ、矢じり、記号の大きさは点に入れない（描かれる形は外形から多少はみ出しうる）。

/** 外形を測れた（size）、点がグリッドに乗らない（off-grid）、測れない、読めない。size の値はグリッドにそろえた点の外形（pt）。 */
                       
                                                                                          
                                                                          
                                            
                           

                                                                     
                                    
                                         

                
               
                                
                   
               
 

const IDENTITY      = [1, 0, 0, 1, 0, 0];
const TAU = 2 * Math.PI;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
// ページ直下で物体でないもの（測らない）
const IGNORED = new Set(["layer", "view", "notes", "title", "section", "subsection"]);
/** グリッドに乗っているとみなす幅（座標 ÷ グリッドが整数からこれ未満）。Python の点検の ON_GRID と同じ。 */
const ON_GRID = 1e-4;

// 測れないと分かった時点で投げ、ipeExtent で受ける
class Unmeasurable {
  reason        ;
  constructor(reason        ) {
    this.reason = reason;
  }
}
const fail = (reason        )        => {
  throw new Unmeasurable(reason);
};

function nums(text        , count        , what        )           {
  const parts = text.trim().split(/\s+/).filter((s) => s !== "");
  if (parts.length !== count) fail(`${what}「${text}」が ${count} 個の数でない`);
  return parts.map((p) => (NUMBER.test(p) ? Number(p) : fail(`${what} の「${p}」が数でない`)));
}

const matOf = (text        , what        )      => nums(text, 6, what)                  ;

// 親 ∘ 子（子を先に当てる）
const mul = (p     , c     )      => [
  p[0] * c[0] + p[2] * c[1],
  p[1] * c[0] + p[3] * c[1],
  p[0] * c[2] + p[2] * c[3],
  p[1] * c[2] + p[3] * c[3],
  p[0] * c[4] + p[2] * c[5] + p[4],
  p[1] * c[4] + p[3] * c[5] + p[5],
];

const apply = (m     , [x, y]    )     => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** グリッドに乗っていれば、そろえた値（グリッドの整数倍）。乗っていなければ undefined。 */
function snap(v        , gridPt        )                     {
  const k = v / gridPt;
  return Math.abs(k - Math.round(k)) < ON_GRID ? Math.round(k) * gridPt : undefined;
}

/** Ipe の XML から第 1 ページの実寸（点の外形）を測る。gridPt は点のグリッド（テーマの grid.ipeGridPt）。 */
export function ipeExtent(xml        , gridPt        )            {
  const open = /<page\b([^>]*)>/.exec(xml);
  if (open === null) return { kind: "unreadable" };
  let body = "";
  if (!open[1].endsWith("/")) {
    const start = open.index + open[0].length;
    const end = xml.indexOf("</page>", start);
    if (end < 0) return { kind: "unreadable" };
    body = xml.slice(start, end);
  }
  const points                                           = [];
  const add      = ([x, y], what) => points.push({ what, x, y });
  try {
    const objects = parseBody(body).filter((n) => !IGNORED.has(n.name));
    if (objects.length === 0) fail("ページに物体が無い");
    for (const node of objects) measure(node, IDENTITY, add);
    if (points.length === 0) fail("ページに測れる点が無い");
  } catch (e) {
    if (e instanceof Unmeasurable) return { kind: "unmeasurable", reason: e.reason };
    throw e;
  }
  const off = points.filter((p) => snap(p.x, gridPt) === undefined || snap(p.y, gridPt) === undefined);
  if (off.length > 0) return { kind: "off-grid", points: off };
  const xs = points.map((p) => snap(p.x, gridPt) );
  const ys = points.map((p) => snap(p.y, gridPt) );
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return { kind: "size", x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// ページの中身を要素の木にする（正規表現で読む簡易版）
function parseBody(body        )         {
  const root       = { name: "page", attrs: {}, children: [], text: "" };
  const stack = [root];
  const src = body.replace(/<!--[\s\S]*?-->/g, "");
  let last = 0;
  for (const tag of src.matchAll(/<(\/?)([A-Za-z_][\w.:-]*)([^>]*?)(\/?)>/g)) {
    const [whole, closing, name, attrText, selfClosing] = tag;
    stack[stack.length - 1].text += src.slice(last, tag.index);
    last = tag.index + whole.length;
    if (closing) {
      if (stack.length === 1 || stack[stack.length - 1].name !== name) fail(`ページの中のタグ </${name}> の入れ子が合わない`);
      stack.pop();
      continue;
    }
    const attrs = Object.fromEntries(
      [...attrText.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1], m[2] ?? m[3]]),
    );
    const node       = { name, attrs, children: [], text: "" };
    stack[stack.length - 1].children.push(node);
    if (!selfClosing) stack.push(node);
  }
  if (stack.length > 1) fail(`ページの中のタグ <${stack[stack.length - 1].name}> が閉じていない`);
  return root.children;
}

function measure(node      , parent     , add     )       {
  const m = node.attrs.matrix === undefined ? parent : mul(parent, matOf(node.attrs.matrix, `<${node.name}> の matrix`));
  switch (node.name) {
    case "group":
      // clip は無視する
      for (const child of node.children) measure(child, m, add);
      return;
    case "path":
      return pathPoints(node.text, m, add);
    case "text":
      return textPoints(node.attrs, m, add);
    case "image": {
      if (node.attrs.rect === undefined) fail("<image> に rect が無い");
      const [x0, y0, x1, y1] = nums(node.attrs.rect, 4, "<image> の rect");
      for (const p of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]         ) add(apply(m, p), "corner");
      return;
    }
    case "use": {
      // 記号の大きさは入れず、置き場所を行列全体で写した 1 点だけ（transformations は記号の形にしか効かない）
      const pos = nums(node.attrs.pos ?? "0 0", 2, "<use> の pos")                 ;
      add(apply(m, pos), "position");
      return;
    }
    default:
      fail(`ページに測れない要素 <${node.name}> がある`);
  }
}

// text は pos を行列全体で写した 1 点だけ（箱の幅・高さ・深さ、halign、valign、transformations は点に入れない）。
// 属性の値の読めなさは、今までどおり「測れない」とする（測れる図の範囲を変えない）。
function textPoints(attrs                        , m     , add     )       {
  if (attrs.pos === undefined) fail("<text> に pos が無い");
  const pos = nums(attrs.pos, 2, "<text> の pos")                 ;
  if (!["affine", "translations", "rigid"].includes(attrs.transformations ?? "affine")) {
    fail(`<text> の transformations「${attrs.transformations}」が分からない`);
  }
  if (attrs.width !== undefined && attrs.height !== undefined && attrs.depth !== undefined) {
    nums(attrs.width, 1, "<text> の width");
    nums(attrs.height, 1, "<text> の height");
    nums(attrs.depth, 1, "<text> の depth");
    const halign = attrs.halign ?? "left";
    const valign = attrs.valign ?? "baseline";
    if (!["left", "center", "right"].includes(halign)) fail(`<text> の halign「${halign}」が分からない`);
    if (!["baseline", "bottom", "top", "center"].includes(valign)) fail(`<text> の valign「${valign}」が分からない`);
  }
  add(apply(m, pos), "position");
}

const mod = (x        ) => ((x % TAU) + TAU) % TAU;

// 共役直径の端（単位円の上の媒介変数の角 0、π/2、π、3π/2 の点）
const DIAMETER_ENDS                                     = [
  [0, [1, 0]],
  [Math.PI / 2, [0, 1]],
  [Math.PI, [-1, 0]],
  [(3 * Math.PI) / 2, [0, -1]],
];

// 円弧。単位円の上で角 alpha から beta へ反時計回りに進む
// （行列式が負なら描かれた向きは時計回りになるが、それは行列が勝手に担う）
// 根拠は ipetoipe -pdf（Ipe 7.2.28）の CropBox。半径 10 の円で (10, 0) から (-10, 0) への弧の図で確かめた
// （CropBox は線の分だけ 0.75 外へ出る。その幅の理由は未確認）:
//   "10 0 m 10 0 0 10 0 0 -10 0 a" は [-10.75, -0.75, 10.75, 10.75]（y = +10 を通る。反時計回り）
//   "-10 0 m 10 0 0 10 0 0 10 0 a" は [-10.75, -10.75, 10.75, 0.75]（逆の端からも反時計回りで y = -10 を通る）
//   "10 0 m 10 0 0 -10 0 0 -10 0 a" は [-10.75, -10.75, 10.75, 0.75]（行列式が負。描かれた向きは時計回り）
// Ipe の C++ の Arc の定義そのものは、リポジトリにも手元にも写しが無く読んでいない（取りに行っていない）。
// 点は、終点と、弧の上にある共役直径の端（始点は前の演算子の点としてもう入っている）。
function arcPoints(from    , to    , ellipse     , m     , add     )       {
  const e = mul(m, ellipse);
  const [a, b, c, d, tx, ty] = e;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 1e-12 * (a * a + b * b + c * c + d * d))) fail("path の円弧 a の行列が特異（行列式がほぼ 0）で測れない");
  const start = apply(m, from);
  const end = apply(m, to);
  // 逆行列で単位円に戻して角を取る
  const angle = ([x, y]    ) => {
    const [dx, dy] = [x - tx, y - ty];
    return Math.atan2((-b * dx + a * dy) / det, (d * dx - c * dy) / det);
  };
  const alpha = angle(start);
  const sweep = mod(angle(end) - alpha);
  if (sweep !== 0) {
    for (const [theta, u] of DIAMETER_ENDS) if (mod(theta - alpha) < sweep) add(apply(e, u), "diameter end");
  }
  add(end, "arc end");
}

function pathPoints(text        , m     , add     )       {
  let args           = [];
  let cur                ;
  for (const token of text.trim().split(/\s+/).filter((s) => s !== "")) {
    if (NUMBER.test(token)) {
      args.push(Number(token));
      continue;
    }
    if (!/^[A-Za-z]$/.test(token)) fail(`path の「${token}」が数でも演算子でもない`);
    const given = args;
    args = [];
    const need = (n        ) => {
      if (given.length !== n) fail(`path の演算子 ${token} の前の数が ${given.length} 個（${n} 個であること）`);
    };
    const pts = (from        )       => {
      const out       = [];
      for (let i = from; i < given.length; i += 2) out.push([given[i], given[i + 1]]);
      return out;
    };
    const here = ()     => cur ?? fail(`path の演算子 ${token} の前に現在点が無い`);
    switch (token) {
      case "m":
      case "l":
        need(2);
        if (token === "l") here();
        cur = [given[0], given[1]];
        add(apply(m, cur), "point");
        break;
      case "h":
        need(0);
        break;
      case "q":
        need(4);
        here();
        // 制御点と終点（曲線の極値は入れない）
        for (const p of pts(0)) add(apply(m, p), "point");
        cur = [given[2], given[3]];
        break;
      case "c":
        // 3 点は 3 次ベジエ、2 点は 2 次ベジエ。それ以外は古いスプライン
        if (given.length !== 6 && given.length !== 4) {
          fail(`path の c に数が ${given.length} 個ある（3 点か 2 点でないスプラインは測れない）`);
        }
        here();
        for (const p of pts(0)) add(apply(m, p), "point");
        cur = [given[given.length - 2], given[given.length - 1]];
        break;
      case "e": {
        need(6);
        // 共役直径の端 4 点（中心と曲線の極値は入れない）
        const e = mul(m, given                  );
        for (const [, u] of DIAMETER_ENDS) add(apply(e, u), "diameter end");
        break;
      }
      case "a": {
        need(8);
        const to     = [given[6], given[7]];
        arcPoints(here(), to, given.slice(0, 6)                  , m, add);
        cur = to;
        break;
      }
      case "s":
      case "u":
      case "C":
      case "L":
        fail(`path の演算子 ${token}（スプライン）は測れない`);
        break;
      default:
        fail(`path の演算子「${token}」が分からない`);
    }
  }
  if (args.length > 0) fail("path の終わりに演算子の無い数が残る");
}

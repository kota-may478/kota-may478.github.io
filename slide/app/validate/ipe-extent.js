// Ipe 図の実寸を測る純関数。ブラウザの束にも入るので node: は読まない。

/** 第 1 ページの全物体の外接矩形（pt）。測れない・読めないときはその旨。 */
                       
                                                                                          
                                            
                           

                                                                     
                                    

                
               
                                
                   
               
 

const IDENTITY      = [1, 0, 0, 1, 0, 0];
const TAU = 2 * Math.PI;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
// ページ直下で物体でないもの（測らない）
const IGNORED = new Set(["layer", "view", "notes", "title", "section", "subsection"]);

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

/** Ipe の XML から第 1 ページの実寸を測る。 */
export function ipeExtent(xml        )            {
  const open = /<page\b([^>]*)>/.exec(xml);
  if (open === null) return { kind: "unreadable" };
  let body = "";
  if (!open[1].endsWith("/")) {
    const start = open.index + open[0].length;
    const end = xml.indexOf("</page>", start);
    if (end < 0) return { kind: "unreadable" };
    body = xml.slice(start, end);
  }
  const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const add = ([x, y]    ) => {
    box.x0 = Math.min(box.x0, x);
    box.y0 = Math.min(box.y0, y);
    box.x1 = Math.max(box.x1, x);
    box.y1 = Math.max(box.y1, y);
  };
  try {
    const objects = parseBody(body).filter((n) => !IGNORED.has(n.name));
    if (objects.length === 0) fail("ページに物体が無い");
    for (const node of objects) measure(node, IDENTITY, add);
    if (!(box.x0 <= box.x1 && box.y0 <= box.y1)) fail("ページに測れる点が無い");
  } catch (e) {
    if (e instanceof Unmeasurable) return { kind: "unmeasurable", reason: e.reason };
    throw e;
  }
  return { kind: "size", ...box, w: box.x1 - box.x0, h: box.y1 - box.y0 };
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

function measure(node      , parent     , add                 )       {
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
      for (const p of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]         ) add(apply(m, p));
      return;
    }
    case "use": {
      // 記号の大きさは入れず、置き場所を行列全体で写した 1 点だけ（transformations は記号の形にしか効かない）
      const pos = nums(node.attrs.pos ?? "0 0", 2, "<use> の pos")                 ;
      add(apply(m, pos));
      return;
    }
    default:
      fail(`ページに測れない要素 <${node.name}> がある`);
  }
}

// text の箱の座標（pos と同じ座標系）を頁へ写す行列。pos は m の全体で o = m(pos) へ写り、
// 箱の形には transformations で残す線形部分 L だけが効く（o + L(p − pos)。Ipe の Painter::untransform と同じ）。
function placement(m     , [px, py]    , transformations                    )      {
  let l                                           ;
  switch (transformations ?? "affine") {
    case "affine":
      l = [m[0], m[1], m[2], m[3]];
      break;
    case "translations":
      l = [1, 0, 0, 1];
      break;
    case "rigid": {
      const a = Math.atan2(m[1], m[0]);
      l = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a)];
      break;
    }
    default:
      return fail(`<text> の transformations「${transformations}」が分からない`);
  }
  const [ox, oy] = apply(m, [px, py]);
  return [l[0], l[1], l[2], l[3], ox - (l[0] * px + l[2] * py), oy - (l[1] * px + l[3] * py)];
}

function textPoints(attrs                        , m     , add                 )       {
  if (attrs.pos === undefined) fail("<text> に pos が無い");
  const [px, py] = nums(attrs.pos, 2, "<text> の pos");
  const place = placement(m, [px, py], attrs.transformations);
  if (attrs.width === undefined || attrs.height === undefined || attrs.depth === undefined) {
    add(apply(m, [px, py]));
    return;
  }
  const [w] = nums(attrs.width, 1, "<text> の width");
  const [ht] = nums(attrs.height, 1, "<text> の height");
  const [dp] = nums(attrs.depth, 1, "<text> の depth");
  const total = ht + dp;
  const xs                     = { left: [px, px + w], center: [px - w / 2, px + w / 2], right: [px - w, px] };
  const ys                     = {
    baseline: [py - dp, py + ht],
    bottom: [py, py + total],
    top: [py - total, py],
    center: [py - total / 2, py + total / 2],
  };
  const halign = attrs.halign ?? "left";
  const valign = attrs.valign ?? "baseline";
  if (!Object.hasOwn(xs, halign)) fail(`<text> の halign「${halign}」が分からない`);
  if (!Object.hasOwn(ys, valign)) fail(`<text> の valign「${valign}」が分からない`);
  const [x0, x1] = xs[halign];
  const [y0, y1] = ys[valign];
  for (const p of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]         ) add(apply(place, p));
}

// 3 次ベジエの 1 軸の導関数が 0 になる t（0 < t < 1）
function cubicRoots(p0        , p1        , p2        , p3        )           {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  // 桁落ちしない解の公式
  const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(disc)) / 2;
  const ts = [];
  if (a !== 0) ts.push(q / a);
  if (q !== 0) ts.push(c / q);
  return ts.filter((t) => t > 0 && t < 1);
}

// 2 次ベジエの 1 軸の導関数が 0 になる t（0 < t < 1）
function quadRoots(p0        , p1        , p2        )           {
  const den = p0 - 2 * p1 + p2;
  if (den === 0) return [];
  const t = (p0 - p1) / den;
  return t > 0 && t < 1 ? [t] : [];
}

function cubicAt(p               , t        )     {
  const s = 1 - t;
  const k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [0, 1].map((i) => k.reduce((sum, ki, j) => sum + ki * p[j][i], 0))                 ;
}

function quadAt(p               , t        )     {
  const s = 1 - t;
  const k = [s * s, 2 * s * t, t * t];
  return [0, 1].map((i) => k.reduce((sum, ki, j) => sum + ki * p[j][i], 0))                 ;
}

// 制御点を先に写し（アフィン写像でベジエはベジエのまま）、写した先で極値を取る
function bezierPoints(raw               , m     , add                 )       {
  const p = raw.map((q) => apply(m, q));
  add(p[p.length - 1]);
  for (const i of [0, 1]) {
    const ts = p.length === 4 ? cubicRoots(p[0][i], p[1][i], p[2][i], p[3][i]) : quadRoots(p[0][i], p[1][i], p[2][i]);
    for (const t of ts) add(p.length === 4 ? cubicAt(p, t) : quadAt(p, t));
  }
}

const mod = (x        ) => ((x % TAU) + TAU) % TAU;

// 円弧。単位円の上で角 alpha から beta へ反時計回りに進む
// （行列式が負なら描かれた向きは時計回りになるが、それは行列が勝手に担う）
// 根拠は ipetoipe -pdf（Ipe 7.2.28）の CropBox。半径 10 の円で (10, 0) から (-10, 0) への弧の図で確かめた
// （CropBox は線の分だけ 0.75 外へ出る。その幅の理由は未確認）:
//   "10 0 m 10 0 0 10 0 0 -10 0 a" は [-10.75, -0.75, 10.75, 10.75]（y = +10 を通る。反時計回り）
//   "-10 0 m 10 0 0 10 0 0 10 0 a" は [-10.75, -10.75, 10.75, 0.75]（逆の端からも反時計回りで y = -10 を通る）
//   "10 0 m 10 0 0 -10 0 0 -10 0 a" は [-10.75, -10.75, 10.75, 0.75]（行列式が負。描かれた向きは時計回り）
// Ipe の C++ の Arc の定義そのものは、リポジトリにも手元にも写しが無く読んでいない（取りに行っていない）。
function arcPoints(from    , to    , ellipse     , m     , add                 )       {
  const e = mul(m, ellipse);
  const [a, b, c, d, tx, ty] = e;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 1e-12 * (a * a + b * b + c * c + d * d))) fail("path の円弧 a の行列が特異（行列式がほぼ 0）で測れない");
  const start = apply(m, from);
  const end = apply(m, to);
  add(start);
  add(end);
  // 逆行列で単位円に戻して角を取る
  const angle = ([x, y]    ) => {
    const [dx, dy] = [x - tx, y - ty];
    return Math.atan2((-b * dx + a * dy) / det, (d * dx - c * dy) / det);
  };
  const alpha = angle(start);
  const sweep = mod(angle(end) - alpha);
  if (sweep === 0) return;
  // 描かれた x が極値になる角と、y が極値になる角
  const tx0 = Math.atan2(c, a);
  const ty0 = Math.atan2(d, b);
  for (const theta of [tx0, tx0 + Math.PI, ty0, ty0 + Math.PI]) {
    if (mod(theta - alpha) < sweep) add(apply(e, [Math.cos(theta), Math.sin(theta)]));
  }
}

function pathPoints(text        , m     , add                 )       {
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
        add(apply(m, cur));
        break;
      case "h":
        need(0);
        break;
      case "q":
        need(4);
        bezierPoints([here(), ...pts(0)], m, add);
        cur = [given[2], given[3]];
        break;
      case "c":
        // 3 点は 3 次ベジエ、2 点は 2 次ベジエ。それ以外は古いスプライン
        if (given.length !== 6 && given.length !== 4) {
          fail(`path の c に数が ${given.length} 個ある（3 点か 2 点でないスプラインは測れない）`);
        }
        bezierPoints([here(), ...pts(0)], m, add);
        cur = [given[given.length - 2], given[given.length - 1]];
        break;
      case "e": {
        need(6);
        const [a, b, c, d, tx, ty] = mul(m, given                  );
        const [rx, ry] = [Math.hypot(a, c), Math.hypot(b, d)];
        add([tx - rx, ty - ry]);
        add([tx + rx, ty + ry]);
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

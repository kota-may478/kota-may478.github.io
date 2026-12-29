// プレイヤーの補間の純関数。DOM にも時計にも触らない。
// HTML には、series.ts・このファイル・runtime.ts を型除去して、この順に連結したものが入る。
// そのため、このファイルは何も import しない（import type も書かない）。必要な型はここで定義する。
// series.ts、runtime.ts と最上位の名前を重ねないこと（連結すると同じ module の宣言になる）。
// 入力は、ビルドが HTML に埋め込むプレイヤー用データ（色は hex に解決済み）である。
// ビルド側（src/model/resolve.ts）も折れ線の関数をここから使い、静的な位置と再生の終点を一致させる。

// ---- プレイヤー用データの形 ----

                                                                   
                                      
/** 舞台の寸法。座標の原点は舞台の中心で、右と下が正。 */
                                                       

/** 舞台座標（中心原点）の矩形を、画面上の左上原点の矩形にする。x, y だけを半幅・半高ずらす。 */
export function toTopLeftRect(r       , stage        )        {
  return { x: r.x + stage.width / 2, y: r.y + stage.height / 2, w: r.w, h: r.h };
}

/** 画面上の左上原点の矩形を、舞台座標（中心原点）の矩形にする。x, y だけを半幅・半高ずらす。 */
export function toCenterRect(r       , stage        )        {
  return { x: r.x - stage.width / 2, y: r.y - stage.height / 2, w: r.w, h: r.h };
}

/** 舞台座標（中心原点）の点を、画面上の左上原点の点にする。 */
export function toTopLeftPoint(p        , stage        )         {
  return [p[0] + stage.width / 2, p[1] + stage.height / 2];
}

/** 画面上の左上原点の点を、舞台座標（中心原点）の点にする。 */
export function toCenterPoint(p        , stage        )         {
  return [p[0] - stage.width / 2, p[1] - stage.height / 2];
}
/** 解決済みのプリセット。effect は morph には無い。 */
                                                                                                 
                                                                                                                     
                   
                                           
                                                              
                       
/**
 * あるステップの静的な状態。colors は欄（color / fill / stroke）から hex への対応。
 * draw は path の描き進みの割合（見える先頭の折れ線の長さ ÷ 全長。省略は 1）。
 */
                                                                                                                                                 
/** text の文字の一部の書式（start..end は UTF-16 の位置、color は hex）。src/player/text.ts の FormatRun と同じ形。 */
                                                                                                    
/** 系列に結びついた path の展開の指定（src/player/series.ts の SeriesSpec と同じ形 ＋ 系列の在りか）。 */
                       
                 
               
            
            
               
                                                          
  
/** anchor の点の、矩形の左上からの位置 (fx·w + cx, fy·h + cy)。 */
                                                                         
                        
             
               
                   
                      
                  
                  
                     
                 
     
                                
                                                                           
     
                    
                  
                   
                                                                                        
                     
                   
  
                                                                                                                           
                          
                                           
                                    
                     
                                                                   
                                                                           
                   
  

/** 位置（スライドとステップ）。 */
                                                       

/** 走っている遷移。start は始まった時刻（ミリ秒）、slideMs はスライド間の段の長さ（同じスライドなら 0）。 */
                                                                                                         

/**
 * 要素の、ある時点の見え方。
 * draw は path の描き進みの割合（1 = 全長）。
 */
                      
                   
              
                  
                                 
                
                           
                
               
  

/** 1 枚のスライドの見え方。dx, dy と opacity はスライド間の遷移の分。 */
                                                                                                                     

// ---- easing と数の補間 ----

const LINEAR_BEZIER = [0, 0, 1, 1];

export function clamp01(v        )         {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function lerp(a        , b        , p        )         {
  return a + (b - a) * p;
}

/** cubic-bezier(x1, y1, x2, y2) の、時間の割合 t（0..1）での値。端点はちょうど 0 と 1。 */
export function cubicBezier(b                   , t        )         {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const [x1, y1, x2, y2] = b;
  const coord = (s        , p1        , p2        ) => 3 * (1 - s) * (1 - s) * s * p1 + 3 * (1 - s) * s * s * p2 + s * s * s;
  // x1, x2 が 0..1 なので x(s) は単調。二分法で x(s) = t の s を求める。
  let lo = 0;
  let hi = 1;
  let s = t;
  for (let i = 0; i < 60; i++) {
    const x = coord(s, x1, x2);
    if (Math.abs(x - t) < 1e-9) break;
    if (x < t) lo = s;
    else hi = s;
    s = (lo + hi) / 2;
  }
  return coord(s, y1, y2);
}

/** 名前の easing で、時間の割合 p を進みの割合にする。無い名前は線形。 */
export function easeNamed(easings                                   , name                    , p        )         {
  const b = name === undefined ? LINEAR_BEZIER : (easings[name] ?? LINEAR_BEZIER);
  return cubicBezier(b, p);
}

/** 経過 elapsed の、長さ durationMs に対する割合（0..1）。長さ 0 は即座に 1。 */
export function progress(elapsed        , durationMs        )         {
  return durationMs <= 0 ? 1 : clamp01(elapsed / durationMs);
}

function parseHex(hex        )           {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** #RRGGBB の 2 色を RGB の各成分で補間する。 */
export function lerpHex(a        , b        , p        )         {
  const ca = parseHex(a);
  const cb = parseHex(b);
  return "#" + ca.map((c, i) => Math.round(lerp(c, cb[i], p)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

// ---- 折れ線 ----

export function polylineLength(points                   )         {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  return total;
}

/**
 * 折れ線の上で、始点から全長の f（0..1 に切り詰める）の長さだけ進んだ点。
 * 点が無ければ [0, 0]、1 つだけなら その点。
 */
export function pointAtFraction(points                   , f        )         {
  if (points.length === 0) return [0, 0];
  const total = polylineLength(points);
  if (points.length === 1 || total === 0) return [points[0][0], points[0][1]];
  let rest = clamp01(f) * total;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const seg = Math.hypot(bx - ax, by - ay);
    if (rest <= seg && seg > 0) return [lerp(ax, bx, rest / seg), lerp(ay, by, rest / seg)];
    rest -= seg;
  }
  const last = points[points.length - 1];
  return [last[0], last[1]];
}

// ---- キーフレーム ----

/** 軌道の、ステップ開始から elapsed ミリ秒の値。最初のキーより前は最初の値、最後のキーより後は最後の値。 */
export function trackValue(track        , elapsed        , easings                                   )         {
  const { keys } = track;
  if (elapsed <= keys[0].t) return keys[0].v;
  for (let i = 1; i < keys.length; i++) {
    const k = keys[i];
    if (elapsed <= k.t) {
      const prev = keys[i - 1];
      const p = k.t > prev.t ? (elapsed - prev.t) / (k.t - prev.t) : 1;
      return lerp(prev.v, k.v, easeNamed(easings, k.easing, p));
    }
  }
  return keys[keys.length - 1].v;
}

// ---- 静的な見え方 ----

function frameAt(el          , step        )         {
  return el.frames[Math.max(0, Math.min(step, el.frames.length - 1))];
}

function frameVisual(el          , step        )         {
  const f = frameAt(el, step);
  return {
    visible: el.appearAt <= step && step < el.disappearAt,
    rect: { ...f.rect },
    opacity: f.opacity,
    colors: { ...f.colors },
    text: f.text,
    ...(f.runs === undefined ? {} : { runs: f.runs }),
    draw: f.draw ?? 1,
  };
}

/** スライドのステップ step の静的な見え方（要素の id から Visual）。見えない要素は visible が false。 */
export function staticVisuals(slide        , step        )                         {
  const out                         = {};
  for (const el of slide.elements) out[el.id] = frameVisual(el, step);
  return out;
}

/** 位置 pos の静的な場面（スライド 1 枚）。 */
export function staticScene(data            , pos          )              {
  return [{ slide: pos.slide, dx: 0, dy: 0, opacity: 1, elements: staticVisuals(data.slides[pos.slide], pos.step) }];
}

// ---- ステップ内再生 ----

// anchor の計算はこの 2 つの関数だけが受け持つ（プレイヤーとエディタが共有する）。

/** anchor の点 (ax, ay)（舞台座標、中心原点）と大きさから、左上を表す矩形を求める。 */
export function rectFromAnchor(a         , ax        , ay        , w        , h        )        {
  return { x: ax - (a.fx * w + a.cx), y: ay - (a.fy * h + a.cy), w, h };
}

/** 矩形の anchor の点（左上に (fx·w + cx, fy·h + cy) を足した点）。 */
export function anchorPoint(a         , r       )         {
  return [r.x + a.fx * r.w + a.cx, r.y + a.fy * r.h + a.cy];
}

/** 要素がステップ step に入ったときのステップ内再生の、経過 elapsed での見え方。再生が無ければ静的な見え方。 */
function playVisual(data            , slide        , el          , step        , elapsed        )         {
  const v = frameVisual(el, step);
  const play = frameAt(el, step).play;
  const d = slide.stepDurations[step] ?? 0;
  if (play === undefined || !v.visible) return v;
  const { rect: r } = v;
  const a = el.anchor;
  if (play.type === "keyframes") {
    const [x, y] = anchorPoint(a, r);
    const cur                                  = { x, y, w: r.w, h: r.h, opacity: v.opacity };
    for (const track of play.tracks) cur[track.field] = trackValue(track, elapsed, data.easings);
    return { ...v, rect: rectFromAnchor(a, cur.x, cur.y, cur.w, cur.h), opacity: cur.opacity };
  }
  const p = easeNamed(data.easings, data.stepEasing, progress(elapsed, d));
  // 描き進みは 0 から、そのステップの静的な draw まで伸びる。
  if (play.type === "drawOn") return { ...v, draw: p * v.draw };
  const path = slide.elements.find((e) => e.id === play.path && e.points !== undefined);
  if (path === undefined || path.points === undefined || path.points.length === 0) return v;
  const [px, py] = pointAtFraction(path.points, lerp(play.from, play.to, p));
  return { ...v, rect: rectFromAnchor(a, px, py, r.w, r.h) };
}

function hasPlay(el          , step        )          {
  return frameAt(el, step).play !== undefined && el.appearAt <= step && step < el.disappearAt;
}

// ---- 同じスライドの s → s+1 ----

/** slide-* の向き（単位ベクトル）。fade と none は動かない。 */
const EFFECT_DIRECTION                         = {
  "slide-left": [-1, 0], "slide-right": [1, 0], "slide-up": [0, -1], "slide-down": [0, 1],
};

function shifted(v        , dx        , dy        )         {
  return { ...v, rect: { ...v.rect, x: v.rect.x + dx, y: v.rect.y + dy } };
}

function differs(a        , b        )          {
  const keys = new Set([...Object.keys(a.colors), ...Object.keys(b.colors)]);
  return a.rect.x !== b.rect.x || a.rect.y !== b.rect.y || a.rect.w !== b.rect.w || a.rect.h !== b.rect.h ||
    a.opacity !== b.opacity || a.text !== b.text || JSON.stringify(a.runs) !== JSON.stringify(b.runs) || a.draw !== b.draw || [...keys].some((k) => a.colors[k] !== b.colors[k]);
}

function morphVisual(a        , b        , p        )         {
  if (p >= 1) return b;
  const colors                         = {};
  for (const k of new Set([...Object.keys(a.colors), ...Object.keys(b.colors)])) {
    const ca = a.colors[k];
    const cb = b.colors[k];
    // 片方に色が無い（塗りなし等）ときは補間できないので、半分で切り替える。
    const c = ca !== undefined && cb !== undefined ? lerpHex(ca, cb, p) : p < 0.5 ? ca : cb;
    if (c !== undefined) colors[k] = c;
  }
  return {
    visible: true,
    rect: { x: lerp(a.rect.x, b.rect.x, p), y: lerp(a.rect.y, b.rect.y, p), w: lerp(a.rect.w, b.rect.w, p), h: lerp(a.rect.h, b.rect.h, p) },
    opacity: lerp(a.opacity, b.opacity, p),
    colors,
    text: b.text,
    ...(b.runs === undefined ? {} : { runs: b.runs }),
    draw: lerp(a.draw, b.draw, p),
  };
}

function appearVisual(b        , preset         , p        )         {
  if (preset.effect === "none" || p >= 1) return b;
  const [dx, dy] = EFFECT_DIRECTION[preset.effect ?? ""] ?? [0, 0];
  const dist = (preset.distance ?? 0) * (1 - p);
  return { ...shifted(b, -dx * dist, -dy * dist), opacity: b.opacity * p };
}

function disappearVisual(a        , preset         , p        )         {
  if (preset.effect === "none" || p >= 1) return { ...a, visible: false };
  const [dx, dy] = EFFECT_DIRECTION[preset.effect ?? ""] ?? [0, 0];
  const dist = (preset.distance ?? 0) * p;
  return { ...shifted(a, dx * dist, dy * dist), opacity: a.opacity * (1 - p) };
}

/** 要素の s → s1 の遷移の長さ。 */
function elementStepLength(slide        , el          , s        , s1        )         {
  const a = frameVisual(el, s);
  const b = frameVisual(el, s1);
  if (b.visible && hasPlay(el, s1)) return slide.stepDurations[s1] ?? 0;
  if (a.visible && b.visible) return differs(a, b) ? el.morph.durationMs : 0;
  if (b.visible) return el.appear.durationMs;
  if (a.visible) return el.disappear.durationMs;
  return 0;
}

function elementStepVisual(data            , slide        , el          , s        , s1        , elapsed        )         {
  const a = frameVisual(el, s);
  const b = frameVisual(el, s1);
  if (b.visible && hasPlay(el, s1)) return playVisual(data, slide, el, s1, elapsed);
  if (a.visible && b.visible) return morphVisual(a, b, easeNamed(data.easings, el.morph.easing, progress(elapsed, el.morph.durationMs)));
  if (b.visible) return appearVisual(b, el.appear, easeNamed(data.easings, el.appear.easing, progress(elapsed, el.appear.durationMs)));
  if (a.visible) return disappearVisual(a, el.disappear, easeNamed(data.easings, el.disappear.easing, progress(elapsed, el.disappear.durationMs)));
  return b;
}

// ---- 別のスライドの step 0 へ ----

/** スライドのステップ step のステップ内再生の、経過 elapsed での見え方。再生の無い要素は静的。 */
function playingVisuals(data            , slide        , step        , elapsed        )                         {
  const out                         = {};
  for (const el of slide.elements) out[el.id] = playVisual(data, slide, el, step, elapsed);
  return out;
}

function playLength(slide        , step        )         {
  return slide.elements.some((el) => hasPlay(el, step)) ? (slide.stepDurations[step] ?? 0) : 0;
}

// ---- 遷移の組み立てと評価 ----

/**
 * from から to（「次へ」の行き先）への遷移を組み立てる。now はその時刻。
 * 同じスライドなら s → s+1 の 1 段、別のスライドなら slide プリセットの段とステップ内再生の段の 2 段。
 */
export function buildTransition(data            , from          , to          , now        )             {
  const dest = data.slides[to.slide];
  if (from.slide === to.slide) {
    const total = dest.elements.reduce((m, el) => Math.max(m, elementStepLength(dest, el, from.step, to.step)), 0);
    return { from, to, start: now, slideMs: 0, total };
  }
  const slideMs = dest.transition.durationMs;
  return { from, to, start: now, slideMs, total: slideMs + playLength(dest, to.step) };
}

/** 遷移の、始まりから elapsed ミリ秒の場面。elapsed が全長以上なら行き先の静的な場面。 */
export function sceneAt(data            , tr            , elapsed        )              {
  if (elapsed >= tr.total) return staticScene(data, tr.to);
  const dest = data.slides[tr.to.slide];
  if (tr.from.slide === tr.to.slide) {
    const elements                         = {};
    for (const el of dest.elements) elements[el.id] = elementStepVisual(data, dest, el, tr.from.step, tr.to.step, elapsed);
    return [{ slide: tr.to.slide, dx: 0, dy: 0, opacity: 1, elements }];
  }
  if (elapsed >= tr.slideMs) {
    return [{ slide: tr.to.slide, dx: 0, dy: 0, opacity: 1, elements: playingVisuals(data, dest, tr.to.step, elapsed - tr.slideMs) }];
  }
  const preset = dest.transition;
  const p = easeNamed(data.easings, preset.easing, progress(elapsed, tr.slideMs));
  const incoming            = { slide: tr.to.slide, dx: 0, dy: 0, opacity: 1, elements: playingVisuals(data, dest, tr.to.step, 0) };
  if (preset.effect === "fade") {
    return [{ ...staticScene(data, tr.from)[0], opacity: 1 - p }, { ...incoming, opacity: p }];
  }
  const dir = EFFECT_DIRECTION[preset.effect ?? ""];
  if (dir === undefined) return [incoming];
  const { width, height } = data.stage;
  const outgoing = staticScene(data, tr.from)[0];
  return [
    { ...outgoing, dx: dir[0] * width * p, dy: dir[1] * height * p },
    { ...incoming, dx: -dir[0] * width * (1 - p), dy: -dir[1] * height * (1 - p) },
  ];
}

// ブラウザ側のプレイヤー。HTML には、series.ts・interp.ts・text.ts・このファイルを型除去して、この順に連結したものが入る。
// エディタ（src/editor/client.ts）は、このファイルを module のまま読み込み、applyStaticStep と expandPlayerSeries を使う。
// 連結のとき相対 import の行は落とされるので、series.ts、interp.ts、text.ts からは名前を挙げる形（named import）だけで、
// 1 文を 1 行に書き、別名（as）も名前空間の import も使わない。series.ts、interp.ts、text.ts と最上位の名前を重ねない。
// 状態機械（遷移表 T1〜T7）は純関数 reducePlayer で、DOM と requestAnimationFrame は mountPlayer の中だけにある。
// エディタの発表表示（src/editor/present.ts）も mountPlayer を呼び、終わるときに stop() で聞き手とアニメーションを片付ける。
// 再生の中身（補間）は interp.ts の純関数が受け持つ。URL の ?animation=off で、すべて即時の切り替えになる。
// 動画（<video>）の上のクリックは次へ進めない（操作部品を使えるように）。見えなくなった動画（隠れた要素と、隠れたスライドの中）は止める。
import { buildTransition, polylineLength, sceneAt, staticScene, staticVisuals } from "./interp.js";
                                                                                                     
import { expandSeries } from "./series.js";
import { lineClass, pieceStyle, textPieceLines, textShape } from "./text.js";
                                           

                                                          

export const INITIAL_STATE              = { slide: 0, step: 0 };

/** 次へ: step+1。スライドの最終ステップなら次のスライドの step 0 へ。最後のスライドの最終ステップでは何もしない。 */
export function next(state             , stepCounts                   )              {
  if (state.step < stepCounts[state.slide] - 1) return { slide: state.slide, step: state.step + 1 };
  if (state.slide < stepCounts.length - 1) return { slide: state.slide + 1, step: 0 };
  return state;
}

/** 前へ: step−1。step 0 なら前のスライドの最終ステップへ。最初の状態では何もしない。 */
export function prev(state             , stepCounts                   )              {
  if (state.step > 0) return { slide: state.slide, step: state.step - 1 };
  if (state.slide > 0) return { slide: state.slide - 1, step: stepCounts[state.slide - 1] - 1 };
  return state;
}

/** プレイヤーの状態: 現在の位置と、走っている遷移（無ければ null）。遷移ありのとき pos は遷移の行き先。 */
                                                                                

/** 入力: 次へ・前へ・時刻の進み。now はその時刻（ミリ秒）。 */
                                                                          

/** 読み込み直後: slide 0 / step 0 の静的な状態を、遷移なしで表示する。 */
export const INITIAL_MACHINE                = { pos: INITIAL_STATE, transition: null };

/**
 * 遷移表 T1〜T7 の reducer。animate が false（?animation=off）なら遷移を作らない。
 *   T1 遷移なし・次へ（行き先あり、animate、全長 > 0）→ 位置は行き先、遷移あり
 *   T2 遷移なし・次へ（animate でない、または全長 0）→ 位置は行き先、遷移なし
 *   T3 遷移なし・次へ（最後のスライドの最終ステップ）→ 何も変わらない
 *   T4 遷移なし・前へ → 位置は 1 つ前、遷移なし（最初の状態では何も変わらない）
 *   T5 遷移あり・次へ / 前へ → 遷移の最終状態へ跳んで遷移なしにし、同じ入力を T1〜T4 で 1 回だけ処理する
 *   T6 遷移あり・時刻（経過 ≥ 全長）→ 遷移なし（行き先の静的な状態）
 *   T7 遷移あり・時刻（経過 < 全長）→ そのまま（その時点の補間値を描く）
 */
export function reducePlayer(m               , input             , data            , animate         )                {
  if (input.type === "tick") {
    if (m.transition === null) return m;
    return input.now - m.transition.start >= m.transition.total ? { pos: m.pos, transition: null } : m;
  }
  if (m.transition !== null) return reducePlayer({ pos: m.pos, transition: null }, input, data, animate);
  const counts = data.slides.map((s) => s.stepCount);
  if (input.type === "prev") {
    const to = prev(m.pos, counts);
    return to === m.pos ? m : { pos: to, transition: null };
  }
  const to = next(m.pos, counts);
  if (to === m.pos) return m;
  if (!animate) return { pos: to, transition: null };
  const transition = buildTransition(data, m.pos, to, input.now);
  return { pos: to, transition: transition.total > 0 ? transition : null };
}

/**
 * 埋め込みデータから、系列に結びついた path の点列と全長を作る（ビルド側と同じ expandSeries を通す）。
 * 入力は変えず、作った PlayerData を返す。系列が無ければ点列は空。
 */
export function expandPlayerSeries(data            )             {
  const element = (el          )           => {
    if (el.series === undefined) return el;
    const rows = data.data?.[el.series.source]?.[el.series.name] ?? [];
    const { points } = expandSeries(rows, el.series);
    return { ...el, points, length: polylineLength(points) };
  };
  return { ...data, slides: data.slides.map((slide) => ({ ...slide, elements: slide.elements.map(element) })) };
}

/**
 * text の中身を置く。HTML の生成（src/render/html.ts の textHtml）と同じ DOM の形にする:
 * 箇条書きの行が無ければ改行を <br> にし、あれば行ごとの div（箇条書きの行は記号の span と本文の span）にする。
 * runs（色は hex）があれば、書式の付く断片だけを span.run で包む（記号には色だけ）。
 */
function setPlayerText(doc          , node             , text        , bullets                   , runs                  )       {
  const lines = textPieceLines(text, bullets, runs);
  const pieceNodes = (pieces                      )         =>
    pieces.map((p) => {
      if (p.format === undefined) return doc.createTextNode(p.text);
      const span = doc.createElement("span");
      span.className = "run";
      span.setAttribute("style", pieceStyle(p.format));
      span.textContent = p.text;
      return span;
    });
  const parts         = [];
  if (textShape(lines.map((l) => l.line)) === "plain") {
    lines.forEach((l, i) => {
      if (i > 0) parts.push(doc.createElement("br"));
      parts.push(...(l.body.length === 0 ? [doc.createTextNode("")] : pieceNodes(l.body)));
    });
  } else {
    for (const { line, marker: markerPieces, body } of lines) {
      const div = doc.createElement("div");
      div.className = lineClass(line);
      if (line.marker === undefined) {
        div.append(...(line.text === "" ? [doc.createElement("br")] : pieceNodes(body)));
      } else {
        const marker = doc.createElement("span");
        marker.className = "marker";
        marker.append(...pieceNodes(markerPieces));
        const item = doc.createElement("span");
        item.className = "item";
        item.append(...pieceNodes(body));
        div.append(marker, item);
      }
      parts.push(div);
    }
  }
  node.replaceChildren(...parts);
}

/** 要素の見え方を DOM に当てはめる。矩形は左上が原点のまま left / top / width / height に入れる。 */
function applyVisual(doc          , node             , el          , v        )       {
  const { rect: r } = v;
  node.style.visibility = v.visible ? "" : "hidden";
  node.style.left = `${r.x}px`;
  node.style.top = `${r.y}px`;
  node.style.width = `${r.w}px`;
  node.style.height = `${r.h}px`;
  node.style.opacity = String(v.opacity);
  const svg = node.querySelector               (":scope > svg");
  switch (el.kind) {
    case "video":
      if (!v.visible) node.querySelector                  (":scope > video")?.pause();
      break;
    case "table": {
      const table = node.querySelector             (":scope > table") ;
      table.style.color = v.colors.color ?? "";
      table.style.setProperty("--table-fill", v.colors.fill ?? "");
      table.style.setProperty("--table-stroke", v.colors.stroke ?? "");
      break;
    }
    case "text": {
      const main = node.querySelector             (":scope > .text") ;
      main.style.color = v.colors.color ?? "";
      // 文か書式（runs）が替わったときだけ組み直す。runs の無い文では data-runs を持たない（今までの dataset.text の動きのまま）。
      const runs = v.runs === undefined || v.runs.length === 0 ? undefined : JSON.stringify(v.runs);
      if (main.dataset.text !== v.text || main.dataset.runs !== runs) {
        setPlayerText(doc, main, v.text ?? "", el.bullets ?? [], v.runs);
        main.dataset.text = v.text ?? "";
        if (runs === undefined) delete main.dataset.runs;
        else main.dataset.runs = runs;
      }
      break;
    }
    case "math":
      node.querySelector             (":scope > .math") .style.color = v.colors.color ?? "";
      break;
    case "shape": {
      const shape = svg .firstElementChild ;
      const sw = Number(shape.getAttribute("stroke-width") ?? 0);
      svg .setAttribute("width", String(r.w));
      svg .setAttribute("height", String(r.h));
      svg .setAttribute("viewBox", `0 0 ${r.w} ${r.h}`);
      if (shape.tagName === "rect") {
        shape.setAttribute("width", String(Math.max(0, r.w - sw)));
        shape.setAttribute("height", String(Math.max(0, r.h - sw)));
      } else {
        shape.setAttribute("cx", String(r.w / 2));
        shape.setAttribute("cy", String(r.h / 2));
        shape.setAttribute("rx", String(Math.max(0, (r.w - sw) / 2)));
        shape.setAttribute("ry", String(Math.max(0, (r.h - sw) / 2)));
      }
      shape.setAttribute("fill", v.colors.fill ?? "none");
      if (v.colors.stroke !== undefined) shape.setAttribute("stroke", v.colors.stroke);
      break;
    }
    case "path": {
      const line = svg .firstElementChild ;
      line.setAttribute("stroke", v.colors.stroke ?? "none");
      // 描き進み: 全長の破線をずらして、draw の割合だけ見せる。
      const length = el.length ?? 0;
      // draw が 0 以下では、丸い線端が始点に点として残るので、線ごと隠す。
      if (v.draw <= 0) line.setAttribute("visibility", "hidden");
      else line.removeAttribute("visibility");
      if (v.draw < 1) {
        line.setAttribute("stroke-dasharray", `${length} ${length}`);
        line.setAttribute("stroke-dashoffset", String(length * (1 - v.draw)));
      } else {
        line.removeAttribute("stroke-dasharray");
        line.removeAttribute("stroke-dashoffset");
      }
      break;
    }
    case "region": {
      const polygon = svg .firstElementChild ;
      polygon.setAttribute("fill", v.colors.color ?? "none");
      polygon.setAttribute("stroke", v.colors.color ?? "none");
      break;
    }
  }
}

/** section の中の動画を全部止める（スライドが隠れたとき）。 */
export function pauseVideos(section             )       {
  for (const video of section.querySelectorAll("video")) video.pause();
}

/** スライドの section の中の要素の箱（.el[id]）を、要素の id から引けるようにする。 */
function elementNodes(section             )                           {
  const byId = new Map                     ();
  for (const node of section.querySelectorAll             (":scope > .el[id]")) byId.set(node.id, node);
  return byId;
}

/** スライド 1 枚の要素の見え方（要素の id から Visual）を、section の中の箱に当てはめる。 */
function applySlide(doc          , nodes                          , slide        , visuals                        )       {
  for (const el of slide.elements) {
    const node = nodes.get(el.id);
    const v = visuals[el.id];
    if (node !== undefined && v !== undefined) applyVisual(doc, node, el, v);
  }
}

/**
 * スライド 1 枚のステップ step の静的な状態を、そのスライドの section に当てはめる（プレイヤーと同じ描画）。
 * section の表示・非表示と舞台の拡大縮小は呼ぶ側が受け持つ。エディタのキャンバスが使う。
 */
export function applyStaticStep(doc          , section             , slide        , step        )       {
  applySlide(doc, elementNodes(section), slide, staticVisuals(slide, step));
}

/** プレイヤーの今の位置と、遷移が走っているか。mountPlayer が状態の変わるたびに onChange へ渡す。 */
                                                                  

/**
 * mountPlayer の引数。
 *   stage: 舞台（.stage）。スライドの section はその直下の .slide で、要素の箱はこの舞台を起点に引く（文書全体から id で引かない）。
 *   data: プレイヤー用データ。expandPlayerSeries を通した後のものを渡す（ここでは展開しない）。
 *   animate: false なら遷移を作らない（?animation=off と同じ）。start: 始める位置（既定 INITIAL_STATE）。範囲の外は端に寄せる。
 *   clickTarget: クリックで次へ進む対象（既定は文書）。onChange: 描くたびに位置と遷移の有無を知らせる口。
 */
                            
                     
                   
                   
                      
                            
                                        
  

/**
 * プレイヤーを起こす。キー（→・Space で次へ、← で前へ）とクリックで reducePlayer を回し、舞台に描く。
 * 返す stop() は、keydown・click・resize の聞き手を外し、予約済みの requestAnimationFrame を取り消す。stop() の後は DOM を触らない。
 */
export function mountPlayer(doc          , opts              )                   {
  const view = doc.defaultView ;
  const { stage, data, animate } = opts;
  const sections = [...stage.querySelectorAll             (":scope > .slide")];
  const nodes = sections.map(elementNodes);
  const counts = data.slides.map((s) => s.stepCount);
  const start = opts.start ?? INITIAL_STATE;
  const slide = Math.max(0, Math.min(start.slide, counts.length - 1));
  let machine                = { pos: { slide, step: Math.max(0, Math.min(start.step, (counts[slide] ?? 1) - 1)) }, transition: null };
  let frame                    ;
  let stopped = false;

  const draw = (scene             ) => {
    const shown = new Set(scene.map((v) => v.slide));
    sections.forEach((section, i) => {
      section.hidden = !shown.has(i);
      if (section.hidden) pauseVideos(section);
    });
    scene.forEach((sv, order) => {
      const section = sections[sv.slide];
      section.style.zIndex = String(order);
      section.style.opacity = sv.opacity === 1 ? "" : String(sv.opacity);
      section.style.transform = sv.dx === 0 && sv.dy === 0 ? "" : `translate(${sv.dx}px, ${sv.dy}px)`;
      applySlide(doc, nodes[sv.slide], data.slides[sv.slide], sv.elements);
    });
  };
  const render = (now        ) => {
    const tr = machine.transition;
    draw(tr === null ? staticScene(data, machine.pos) : sceneAt(data, tr, now - tr.start));
    opts.onChange?.({ pos: machine.pos, animating: tr !== null });
  };
  const tick = (now        ) => {
    frame = undefined;
    if (stopped) return;
    machine = reducePlayer(machine, { type: "tick", now }, data, animate);
    render(now);
    if (machine.transition !== null) request();
  };
  const request = () => {
    if (frame === undefined) frame = view.requestAnimationFrame(tick);
  };
  const input = (type                 ) => {
    const now = view.performance.now();
    machine = reducePlayer(machine, { type, now }, data, animate);
    render(now);
    if (machine.transition !== null) request();
  };
  const fit = () => {
    // 舞台の寸法の基準は theme.stage で、.stage の CSS がそれを持つ。transform は offsetWidth/offsetHeight に効かない。
    const width = stage.offsetWidth;
    const height = stage.offsetHeight;
    const scale = Math.min(view.innerWidth / width, view.innerHeight / height);
    const left = (view.innerWidth - width * scale) / 2;
    const top = (view.innerHeight - height * scale) / 2;
    stage.style.transform = `translate(${left}px, ${top}px) scale(${scale})`;
  };
  const onKey = (e       ) => {
    const key = (e                 ).key;
    if (key === "ArrowRight" || key === " ") input("next");
    else if (key === "ArrowLeft") input("prev");
    else return;
    e.preventDefault();
  };
  // 動画の上のクリック（操作部品を含む）では次へ進まない。
  const onClick = (e       ) => {
    if ((e.target                  )?.closest?.("video") != null) return;
    input("next");
  };
  const clickTarget = opts.clickTarget ?? doc;

  doc.addEventListener("keydown", onKey);
  clickTarget.addEventListener("click", onClick);
  view.addEventListener("resize", fit);
  fit();
  render(view.performance.now());
  return {
    stop() {
      if (stopped) return;
      stopped = true;
      doc.removeEventListener("keydown", onKey);
      clickTarget.removeEventListener("click", onClick);
      view.removeEventListener("resize", fit);
      if (frame !== undefined) view.cancelAnimationFrame(frame);
      frame = undefined;
    },
  };
}

// 埋め込みデータ（#deck-data）のある文書（ビルドした HTML）でだけ、既定の引数で自動に起動する。
// エディタはこのファイルを module として読み込むが、その画面には #deck-data を置かないので、読み込んだだけでは起動しない。
if (typeof document !== "undefined" && document.getElementById("deck-data") !== null) {
  mountPlayer(document, {
    stage: document.querySelector             (".stage") ,
    data: expandPlayerSeries(JSON.parse(document.getElementById("deck-data") .textContent )              ),
    animate: new URLSearchParams(location.search).get("animation") !== "off",
  });
}

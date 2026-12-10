// エディタのブラウザ側（DOM の処理）。編集の中身はすべて core.ts の純関数で、ここは画面との受け渡しだけを持つ。
// 読み書きの相手は接続口（backend.ts の EditorBackend）で、startEditor に渡す。手元版は client.ts が httpBackend を、
// Web 版は src/web/main.ts が GitHub API の接続口を渡す。この module は読み込んだ時点で画面の部品を引き、キーとボタンを受け付けるので、
// 殻（page.ts）を置いたページで、エディタを起こす直前に読み込む。
// 描画はプレイヤーと同じもの: 接続口が renderStage で描いた舞台の HTML を置き、プレイヤー用データに expandPlayerSeries をかけ、
// runtime.ts の applyStaticStep で表示中のステップの静的な状態を当てはめる。選択枠・ハンドル・ガイドは舞台の外側の層（.ed-overlay）に描く。
// deck を確定して変えるたびに接続口の render で検証と描画を求め、古い応答は通し番号で捨てる。
// 応答が舞台を返さなかったとき（L1 の違反、描画の例外）は、舞台が今の deck と合わないので、キャンバスの選択・移動・リサイズを止めて
// 理由を出す。インスペクタ・要素の一覧・Undo / Redo は使える。次に舞台が返ったら戻す。
// 保存の入口（ボタンと Ctrl+S）は、インスペクタの欄にフォーカスがあれば先に確定させ（blur で change）、core の saveGate にかける。
// 検証の応答を待っている間は保存待ちに入り、応答が届いたら同じ判定で保存するか取り消す。
// 最後に読んだ・保存した deck の参照と今の deck が違う間は「未保存」と出す（beforeunload の確認は出さない）。
// ドラッグ中は DOM の矩形（要素の箱と選択枠）だけを動かし、離したときに core の操作で deck を変える（1 回のドラッグが履歴の 1 件）。
// deck の値を画面に出すときは textContent を使う（innerHTML に入れるのは、接続口が返した舞台の HTML だけ）。
//
// 場面のスクリプト（src/editor/e2e.ts）が使う目印:
//   body[data-loaded="1"]                    最初の検証と描画が済み、画面が操作できる（読み込み完了）
//   body[data-render-requested] と body[data-render-done]
//                                            求めた検証の通し番号と、反映した検証の通し番号。等しければ検証完了
//   body[data-save-count] と body[data-save-result]
//                                            済んだ保存の要求の数と、最後の応答の状態コード（200 / 409 / 422 / 0 = 通信の失敗）
//   body[data-save-refused]                  保存の入口が saveGate に断られた回数（保存待ちにも入らなかったもの）
//   body[data-save-pending="1"]              保存待ち（検証の応答が届いたら保存する）
//   body[data-unsaved="1" | "0"]             保存していない変更があるか。[data-unsaved-note] がその表示
//   body[data-stale="1" | "0"]               舞台が今の deck と合わない（キャンバスの操作は止まる）。[data-stale-note] が理由
//   [data-action="save" | "undo" | "redo"]   保存・元に戻す・やり直すのボタン（保存を断るときは disabled）
//   [data-save-reason]                       保存できない理由。[data-message] は保存の結果などの文言
//   [data-slide-index="<i>"]、[data-step="<s>"]、[data-element-id="<id>"]
//                                            スライド・ステップ・要素の一覧のボタン
//   [data-frame]（data-scale に倍率）、[data-stage]、[data-overlay]、[data-handle="<方角>"]
//                                            キャンバス（舞台の寸法の箱）、舞台、重ねる層、リサイズのハンドル
//   [data-field="<項目>"]、[data-why="<項目>"]  インスペクタの欄と、編集できない理由
//   [data-slide-field="transition" | "stepCount"]  スライドの設定の欄
//   [data-add-kind="<種類>"]、[data-add-src="ipe" | "image"]  要素追加のボタンと、図・画像のファイルの選択
//   [data-violations] の li                   違反の 1 件 1 行（検証の CLI と同じ形）
// キー操作: Ctrl+S（Mac では Cmd+S）で保存、Ctrl+Z で元に戻す、Ctrl+Shift+Z と Ctrl+Y でやり直す。
import { applyStaticStep, expandPlayerSeries } from "../player/runtime.js";
                                                                             
                                                                                             
                                                                                
import {
  ADD_KINDS, FIELD_SPECS, HANDLES, KIND_FIELDS, addElement, assetChoices, canAdd, canEdit, canEditSlide, frameRect, handlePoint,
  hitTest, moveElement, presetName, record, redo, resizeElement, resizeRect, saveGate, setElementField, setSlideField,
  snapMove, snapPoint, snapTargets, startHistory, undo,
} from "./core.js";
                                                                                                      

const CONFLICT_MESSAGE = "deck.json が外で書き換わった。読み込み直すと、ここでの編集は失われる";
const ROLES = ["title", "main", "body", "figure"];

// ---- 画面の部品 ----

function part                                     (name        )    {
  const node = document.querySelector   (`[data-${name}]`);
  if (node === null) throw new Error(`画面に [data-${name}] が無い`);
  return node;
}

const body = document.body;
const frame = part("frame");
const stageEl = part("stage");
const overlay = part("overlay");
const canvas = part("canvas");
const staleNote = part("stale-note");
const unsavedNote = part("unsaved-note");
const saveButton = part                   ('action="save"');
const undoButton = part                   ('action="undo"');
const redoButton = part                   ('action="redo"');

function make                                       (tag   , props                                    = {}, data                         = {})                           {
  const node = Object.assign(document.createElement(tag), props);
  Object.assign(node.dataset, data);
  return node;
}

// ---- 状態 ----

           
                                                                                                 
                                                                                                     

/** 読み書きの相手。startEditor で決まる。 */
let backend               ;

const S = {
  history: startHistory         ({ title: "", theme: "", slides: [] })                    ,
  version: "",
  theme: undefined                    ,
  assets: []            ,
  slide: 0,
  step: 0,
  selected: undefined                      ,
  player: undefined                          ,
  violations: []                  ,
  renderError: undefined                      ,
  requested: 0,
  done: 0,
  saving: false,
  conflict: false,
  saves: 0,
  /** 保存待ち: 検証の応答が届いたら saveGate にかけ直して保存する。 */
  pending: false,
  refused: 0,
  /** 最後に読んだ、または保存した deck（参照で比べる。Undo で同じ deck に戻れば未保存でなくなる）。 */
  saved: undefined                       ,
  /** 舞台が今の deck と合わない理由。合っていれば undefined。 */
  stale: "最初の検証を待っている"                      ,
  message: "",
  scale: 1,
  drag: undefined                    ,
  inspectorKey: "",
  /** deck が変わるたびに増える番号（インスペクタを作り直すかの判定に使う）。 */
  revision: 0,
};

const deck = ()          => S.history.present;
const rawSlide = () => deck().slides[S.slide];
const pslide = ()                     => S.player?.slides[S.slide];
const rawElement = (id                    )                         => rawSlide()?.elements.find((e) => e.id === id);
const playerElement = (id                    ) => pslide()?.elements.find((e) => e.id === id);
const saveState = () => ({ validating: S.requested !== S.done, violations: S.violations.length, saving: S.saving, conflict: S.conflict });

// ---- 検証と描画 ----

async function requestRender()                {
  const seq = ++S.requested;
  body.dataset.renderRequested = String(seq);
  refreshSave();
  let result                ;
  try {
    result = await backend.render(deck());
  } catch (e) {
    result = { violations: [], error: `検証を受け取れない: ${(e         ).message}` };
  }
  if (seq !== S.requested) return;
  S.violations = result.violations;
  S.renderError = result.error;
  if (result.stage !== undefined && result.data !== undefined) {
    // 接続口が描いた舞台の HTML だけは innerHTML に置く（プレイヤーと同じ描画）。
    stageEl.innerHTML = result.stage;
    S.player = expandPlayerSeries(result.data);
    S.stale = undefined;
  } else {
    S.stale = result.error ?? "L1 の違反があるので舞台を描けない";
  }
  S.done = seq;
  body.dataset.renderDone = String(seq);
  showCanvas();
  refreshPanels();
  body.dataset.loaded = "1";
  if (S.pending) settlePending();
}

/** deck を確定して変える（履歴に 1 件積む）。 */
function commit(next         )       {
  if (next === deck()) return;
  S.history = record(S.history, next);
  S.revision++;
  S.message = "";
  afterDeckChange();
}

function afterDeckChange()       {
  if (S.selected !== undefined && rawElement(S.selected) === undefined) S.selected = undefined;
  refreshPanels();
  void requestRender();
}

function travel(to                  )       {
  if (to === S.history) return;
  S.history = to;
  S.revision++;
  S.message = "";
  afterDeckChange();
}

// ---- キャンバス ----

function fit()       {
  const { width, height } = S.theme.stage;
  const scale = Math.min(canvas.clientWidth / width, canvas.clientHeight / height);
  S.scale = scale > 0 ? scale : 1;
  const left = (canvas.clientWidth - width * S.scale) / 2;
  const top = (canvas.clientHeight - height * S.scale) / 2;
  frame.style.width = `${width}px`;
  frame.style.height = `${height}px`;
  frame.style.transform = `translate(${left}px, ${top}px) scale(${S.scale})`;
  frame.style.setProperty("--ed-scale", String(S.scale));
  frame.dataset.scale = String(S.scale);
}

function showCanvas()       {
  body.dataset.stale = S.stale === undefined ? "0" : "1";
  canvas.classList.toggle("ed-stale", S.stale !== undefined);
  staleNote.hidden = S.stale === undefined;
  staleNote.textContent = S.stale === undefined ? "" : `キャンバスは操作できない（インスペクタと元に戻すで直す）: ${S.stale}`;
  const slide = pslide();
  stageEl.querySelectorAll             (":scope > .slide").forEach((section, i) => {
    section.hidden = i !== S.slide;
    if (i === S.slide && slide !== undefined) applyStaticStep(document, section, slide, Math.min(S.step, slide.stepCount - 1));
  });
  drawOverlay();
}

function stageNode(id        )                     {
  const section = stageEl.querySelectorAll             (":scope > .slide")[S.slide];
  return section?.querySelector             (`:scope > .el[id="${CSS.escape(id)}"]`) ?? null;
}

/** 重ねる層を描き直す。rect と guides はドラッグ中の仮の矩形とガイド。 */
function drawOverlay(rect        , guides          = [])       {
  const nodes                = [];
  const el = rawElement(S.selected);
  const pel = playerElement(S.selected);
  if (el !== undefined && pel !== undefined && S.stale === undefined) {
    const r = rect ?? frameRect(pel, S.step);
    const visible = pel.appearAt <= S.step && S.step < pel.disappearAt;
    const box = make("div", { className: visible ? "ed-sel" : "ed-sel ed-hidden" });
    Object.assign(box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    nodes.push(box);
    if (canEdit(el, S.step, "resize").ok) {
      for (const h of HANDLES) {
        const [x, y] = handlePoint(r, h);
        const handle = make("div", { className: "ed-handle" }, { handle: h });
        Object.assign(handle.style, { left: `${x}px`, top: `${y}px`, cursor: `${h}-resize` });
        nodes.push(handle);
      }
    }
  }
  for (const g of guides) {
    const line = make("div", { className: `ed-guide ed-${g.axis}`, title: g.label });
    if (g.axis === "x") line.style.left = `${g.at}px`;
    else line.style.top = `${g.at}px`;
    nodes.push(line);
  }
  overlay.replaceChildren(...nodes);
}

function toStage(e              )         {
  const box = frame.getBoundingClientRect();
  return [(e.clientX - box.left) / S.scale, (e.clientY - box.top) / S.scale];
}

function previewRect(id        , r       )       {
  const node = stageNode(id);
  if (node !== null) Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

frame.addEventListener("pointerdown", (e) => {
  const slide = pslide();
  if (slide === undefined || e.button !== 0 || S.stale !== undefined) return;
  const p = toStage(e);
  const handle = (e.target               ).closest             ("[data-handle]")?.dataset.handle                      ;
  const targets = (id        ) => snapTargets(S.theme, rawSlide(), slide, S.step, id);
  if (handle !== undefined && S.selected !== undefined) {
    const pel = playerElement(S.selected);
    if (pel === undefined) return;
    const rect = frameRect(pel, S.step);
    S.drag = { type: "resize", id: S.selected, handle, rect, targets: targets(S.selected), result: rect };
  } else {
    const id = hitTest(rawSlide(), slide, S.step, p, 4 / S.scale);
    select(id);
    const el = rawElement(id);
    const pel = playerElement(id);
    if (id === undefined || el === undefined || pel === undefined || !canEdit(el, S.step, "move").ok) return;
    S.drag = { type: "move", id, start: p, rect: frameRect(pel, S.step), targets: targets(id), delta: [0, 0] };
  }
  frame.setPointerCapture(e.pointerId);
  e.preventDefault();
});

frame.addEventListener("pointermove", (e) => {
  const drag = S.drag;
  const pel = playerElement(drag?.id);
  if (drag === undefined || pel === undefined) return;
  const p = toStage(e);
  if (drag.type === "move") {
    const snapped = snapMove(pel, S.step, [p[0] - drag.start[0], p[1] - drag.start[1]], drag.targets, S.theme);
    drag.delta = snapped.delta;
    const r = { ...drag.rect, x: drag.rect.x + drag.delta[0], y: drag.rect.y + drag.delta[1] };
    previewRect(drag.id, r);
    drawOverlay(r, snapped.guides);
  } else {
    const snapped = snapPoint(p, drag.targets, S.theme);
    drag.result = resizeRect(drag.rect, drag.handle, snapped.point, S.theme.grid.pitch);
    previewRect(drag.id, drag.result);
    drawOverlay(drag.result, snapped.guides);
  }
});

function endDrag()       {
  const drag = S.drag;
  S.drag = undefined;
  const pel = playerElement(drag?.id);
  if (drag === undefined || pel === undefined) return;
  if (S.stale !== undefined) return showCanvas();
  if (drag.type === "move" && (drag.delta[0] !== 0 || drag.delta[1] !== 0)) {
    commit(moveElement(deck(), S.slide, drag.id, pel, S.step, drag.delta));
  } else if (drag.type === "resize" && JSON.stringify(drag.result) !== JSON.stringify(drag.rect)) {
    commit(resizeElement(deck(), S.slide, drag.id, pel, S.step, drag.result, S.theme));
  } else {
    showCanvas();
  }
}
frame.addEventListener("pointerup", endDrag);
frame.addEventListener("pointercancel", endDrag);

// ---- 一覧 ----

function select(id                    )       {
  S.selected = id;
  refreshPanels();
  drawOverlay();
}

function listButton(text        , current         , data                        , onClick            , dim = false)                {
  const button = make("button", { type: "button", textContent: text, className: dim ? "ed-dim" : "" }, data);
  button.setAttribute("aria-current", String(current));
  button.addEventListener("click", onClick);
  const li = make("li");
  li.append(button);
  return li;
}

function refreshLists()       {
  part("slides").replaceChildren(...deck().slides.map((s, i) =>
    listButton(`${i + 1}. ${s.id}`, i === S.slide, { slideIndex: String(i) }, () => {
      S.slide = i;
      S.step = 0;
      S.selected = undefined;
      showCanvas();
      refreshPanels();
    })));
  const count = pslide()?.stepCount ?? 1;
  part("steps").replaceChildren(...Array.from({ length: count }, (_, s) =>
    listButton(`ステップ ${s}`, s === S.step, { step: String(s) }, () => {
      S.step = s;
      showCanvas();
      refreshPanels();
    })));
  part("elements").replaceChildren(...(rawSlide()?.elements ?? []).map((el) => {
    const visible = (el.appearAt ?? 0) <= S.step && (el.disappearAt === undefined || S.step < el.disappearAt);
    return listButton(`${el.id}（${el.kind}）`, el.id === S.selected, { elementId: el.id }, () => select(el.id), !visible);
  }));
  part("violations").replaceChildren(
    ...(S.renderError === undefined ? [] : [make("li", { textContent: S.renderError })]),
    ...(S.violations.length === 0 && S.renderError === undefined ? [make("li", { className: "ed-ok", textContent: "違反なし" }, { none: "" })] : []),
    ...S.violations.map((v) => make("li", { textContent: v.text }, { rule: v.rule })),
  );
}

// ---- インスペクタ ----

function why(verdict         , key        )                          {
  return verdict.ok ? undefined : make("div", { className: "ed-why", textContent: verdict.reason }, { why: key });
}

function options(select                   , empty        , names                   , value                    )       {
  select.replaceChildren(make("option", { value: "", textContent: empty }), ...names.map((n) => make("option", { value: n, textContent: n })));
  select.value = value ?? "";
}

/** 欄 1 つ。値が確定したとき（change）に onValue を呼ぶ。 */
function fieldRow(key        , label        , control                                                            , verdict         )              {
  control.disabled = !verdict.ok;
  const row = make("div", { className: "ed-field" });
  const caption = make("label", { textContent: label });
  caption.append(control);
  row.append(caption);
  const reason = why(verdict, key);
  if (reason !== undefined) row.append(reason);
  return row;
}

function numberValue(text        )                            {
  if (text.trim() === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function presetKindOf(field              )             {
  return field === "appear" ? "appear" : field === "disappear" ? "disappear" : "morph";
}

function elementControl(el            , field              )                                                             {
  const spec = FIELD_SPECS[field];
  const raw = (el                           )[field];
  const set = (value                                       ) => commit(setElementField(deck(), S.slide, el.id, field, value));
  const data = { field };
  switch (spec.input) {
    case "text":
    case "tex": {
      const control = spec.input === "text" ? make("textarea", {}, data) : make("input", { type: "text" }, data);
      control.value = typeof raw === "string" ? raw : "";
      control.addEventListener("change", () => set(control.value));
      return control;
    }
    case "bool": {
      const control = make("input", { type: "checkbox", checked: raw === true }, data);
      control.addEventListener("change", () => set(control.checked));
      return control;
    }
    case "token":
    case "status":
    case "role":
    case "preset": {
      const control = make("select", {}, data);
      const names = spec.input === "token" ? Object.keys(S.theme.colors)
        : spec.input === "status" ? Object.keys(S.theme.statusColors)
          : spec.input === "role" ? ROLES
            : Object.keys(S.theme.animation.presets[presetKindOf(field)]);
      const value = spec.input === "preset" ? presetName(raw         ) : (raw                      );
      options(control, spec.input === "status" ? "なし" : "既定", names, value);
      control.addEventListener("change", () => set(control.value === "" ? undefined : control.value));
      return control;
    }
    default: {
      const control = make("input", { type: "number", step: spec.input === "number" ? "any" : "1", min: spec.input === "number" ? "" : "0" }, data);
      control.value = typeof raw === "number" ? String(raw) : "";
      const pel = playerElement(el.id);
      if (raw === undefined && pel !== undefined && (field === "x" || field === "y" || field === "w" || field === "h")) {
        const r = frameRect(pel, S.step);
        control.placeholder = String({ x: r.x, y: r.y, w: r.w, h: r.h }[field]);
      }
      if (field === "disappearAt") control.placeholder = "最後まで";
      control.addEventListener("change", () => {
        const n = numberValue(control.value);
        if (n === null) return refreshPanels(true);
        set(n);
      });
      return control;
    }
  }
}

function refreshInspector(force         )       {
  const key = `${S.slide}/${S.step}/${S.selected ?? ""}/${S.revision}`;
  const slide = rawSlide();
  if (!force && key === S.inspectorKey && body.dataset.loaded === "1") return;
  S.inspectorKey = key;
  if (slide === undefined) return;

  const transition = make("select", {}, { slideField: "transition" });
  options(transition, "既定", Object.keys(S.theme.animation.presets.slide), presetName(slide.transition));
  transition.addEventListener("change", () => commit(setSlideField(deck(), S.slide, "transition", transition.value === "" ? undefined : transition.value)));
  const stepCount = make("input", { type: "number", step: "1", min: "1", value: slide.stepCount === undefined ? "" : String(slide.stepCount) }, { slideField: "stepCount" });
  stepCount.placeholder = `自動（${pslide()?.stepCount ?? 1}）`;
  stepCount.addEventListener("change", () => {
    const n = numberValue(stepCount.value);
    if (typeof n !== "number") return refreshPanels(true);
    commit(setSlideField(deck(), S.slide, "stepCount", n));
  });
  part("slide-inspector").replaceChildren(
    fieldRow("transition", "遷移（このスライドに入るとき）", transition, canEditSlide(slide, "transition")),
    fieldRow("stepCount", "stepCount", stepCount, canEditSlide(slide, "stepCount")),
  );

  const el = rawElement(S.selected);
  const inspector = part("inspector");
  if (el === undefined) {
    inspector.replaceChildren(make("div", { className: "ed-reason", textContent: "キャンバスか要素の一覧で要素を選ぶ" }));
    return;
  }
  const head = make("div", { textContent: `${el.id}（${el.kind}${el.objectTag === undefined ? "" : `、${el.objectTag}`}）` });
  head.style.fontWeight = "600";
  const rows = KIND_FIELDS[el.kind].map((field) => fieldRow(field, FIELD_SPECS[field].label, elementControl(el, field), canEdit(el, S.step, field)));
  const notes                = [];
  for (const action of ["move", "resize"]         ) {
    const verdict = canEdit(el, S.step, action);
    if (!verdict.ok) notes.push(make("div", { className: "ed-why", textContent: `${action === "move" ? "移動" : "リサイズ"}: ${verdict.reason}` }, { why: action }));
  }
  if (el.states !== undefined || el.keyframes !== undefined || el.motion !== undefined) {
    notes.push(make("div", { className: "ed-reason", textContent: "states / keyframes / motion は読み取り専用（v1 では編集しない）" }));
  }
  inspector.replaceChildren(head, ...notes, ...rows);
}

// ---- 要素追加 ----

function buildAddMenu()       {
  const items                = [make("span", { textContent: "追加:" })];
  for (const kind of ADD_KINDS) {
    const verdict = canAdd(kind, S.assets);
    const button = make("button", { type: "button", textContent: kind, disabled: !verdict.ok, title: verdict.ok ? `${kind} を足す` : verdict.reason }, { addKind: kind });
    let source                               ;
    if (kind === "ipe" || kind === "image") {
      source = make("select", { disabled: !verdict.ok }, { addSrc: kind });
      source.replaceChildren(...assetChoices(kind, S.assets).map((a) => make("option", { value: a, textContent: a })));
    }
    button.addEventListener("click", () => addKind(kind, source?.value));
    items.push(button);
    if (source !== undefined) items.push(source);
  }
  part("add").replaceChildren(...items);
}

function addKind(kind             , src                    )       {
  if (!canAdd(kind, S.assets).ok || rawSlide() === undefined) return;
  if ((kind === "ipe" || kind === "image") && (src === undefined || src === "")) return;
  const added = addElement(deck(), S.slide, kind, S.step, S.theme, src);
  S.selected = added.id;
  commit(added.deck);
}

// ---- 保存 ----

function refreshSave()       {
  const gate = saveGate(saveState());
  saveButton.disabled = gate.do === "refuse";
  part("save-reason").textContent = gate.do === "refuse" ? gate.reason : S.pending ? "検証が済んだら保存する" : "";
  part("message").textContent = S.message;
  const unsaved = deck() !== S.saved;
  body.dataset.unsaved = unsaved ? "1" : "0";
  unsavedNote.hidden = !unsaved;
  body.dataset.savePending = S.pending ? "1" : "0";
  undoButton.disabled = S.history.past.length === 0;
  redoButton.disabled = S.history.future.length === 0;
}

/** 保存の入口（ボタンと Ctrl+S）。インスペクタの欄の入力を先に確定させてから判定する。 */
function requestSave()       {
  const focused = document.activeElement;
  if (editable(focused) && focused.closest("[data-inspector], [data-slide-inspector]") !== null) focused.blur();
  const gate = saveGate(saveState());
  if (gate.do === "refuse") {
    S.refused++;
    body.dataset.saveRefused = String(S.refused);
  }
  act(gate);
}

/** 保存待ちを、届いた検証の応答で決着させる（合格なら保存、違反なら取り消し、まだ待つならそのまま）。 */
function settlePending()       {
  const gate = saveGate(saveState());
  if (gate.do === "refuse") S.message = `保存しなかった: ${gate.reason}`;
  act(gate);
}

function act(gate          )       {
  S.pending = gate.do === "wait";
  if (gate.do === "save") void save();
  else refreshSave();
}

async function save()                {
  const sent = deck();
  S.saving = true;
  refreshSave();
  let status = 0;
  try {
    const out = await backend.save(sent, S.version);
    status = out.status;
    const text = out.text;
    if (status === 200 && out.version !== undefined) {
      S.version = out.version;
      S.saved = sent;
      // 保存の間に deck が変わったら「保存した」は出さない（未保存の表示が残る）。
      S.message = deck() === sent ? "保存した" : "";
    } else if (status === 409) {
      S.conflict = true;
      S.message = CONFLICT_MESSAGE;
    } else if (status === 422) {
      S.violations = out.violations ?? [];
      S.message = "保存しなかった: 違反がある";
    } else {
      S.message = `保存できなかった（${status}）: ${text.trim()}`;
    }
  } catch (e) {
    S.message = `保存できなかった: ${(e         ).message}`;
  } finally {
    S.saving = false;
    S.saves++;
    body.dataset.saveResult = String(status);
    body.dataset.saveCount = String(S.saves);
    refreshPanels();
  }
}

// ---- まとめ ----

function refreshPanels(force = false)       {
  if (S.player !== undefined && S.step >= (pslide()?.stepCount ?? 1)) S.step = (pslide()?.stepCount ?? 1) - 1;
  refreshLists();
  refreshInspector(force);
  refreshSave();
}

function editable(target                    )                                                                       {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

document.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === "s") {
    e.preventDefault();
    requestSave();
  } else if ((key === "z" || key === "y") && !editable(e.target)) {
    e.preventDefault();
    travel(key === "y" || e.shiftKey ? redo(S.history) : undo(S.history));
  }
});
saveButton.addEventListener("click", requestSave);
undoButton.addEventListener("click", () => travel(undo(S.history)));
redoButton.addEventListener("click", () => travel(redo(S.history)));
window.addEventListener("resize", () => {
  fit();
  drawOverlay();
});

/** エディタを起こした後に、外から求められる口。rerender は今の deck の検証と描画を求め直す（接続口の外で、検証や描画の材料が変わったとき）。 */
                                                

/** エディタを起こす。読み書きの相手を決めて、デッキを読み込み、最初の検証と描画を求める。読み込めなければ rerender は何もしない。 */
export async function startEditor(to               )                        {
  backend = to;
  const init = await backend.load();
  if (!init.ok) {
    part("message").textContent = `デッキを読めない: ${init.message}`;
    return { rerender: () => {} };
  }
  S.history = startHistory(init.deck);
  S.saved = deck();
  S.version = init.version;
  S.theme = init.theme;
  S.assets = init.assets;
  fit();
  buildAddMenu();
  refreshPanels(true);
  await requestRender();
  return { rerender: () => void requestRender() };
}

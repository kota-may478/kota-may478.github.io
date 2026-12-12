// エディタのブラウザ側（DOM の処理）。編集の中身はすべて core.ts と ops.ts の純関数、画面の状態の決め方は view.ts の純関数で、
// ここは画面との受け渡しだけを持つ。
// 読み書きの相手は接続口（backend.ts の EditorBackend）で、startEditor に渡す。手元版は client.ts が httpBackend を、
// Web 版は src/web/main.ts が GitHub API の接続口を渡す。この module は読み込んだ時点で画面の部品を引き、キーとボタンを受け付けるので、
// 殻（page.ts）を置いたページで、エディタを起こす直前に読み込む。
// 描画はプレイヤーと同じもの: 接続口が renderStage で描いた舞台の HTML を置き、プレイヤー用データに expandPlayerSeries をかけ、
// runtime.ts の applyStaticStep で表示中のステップの静的な状態を当てはめる。選択枠・ハンドル・ガイドは舞台の外側の層（.ed-overlay）に描く。
// サムネイル（thumbs.ts）も同じ舞台の HTML の section を複製して最終ステップを当てる（新しい描画経路は作らない）。
// deck を確定して変えるたびに（commit。どの編集もここを通り、履歴の 1 件になる）接続口の render で検証と描画を求め、古い応答は通し番号で捨てる。
// commit・Undo・Redo の後は、view.ts の settlePosition でスライド・ステップ・選択を範囲へ寄せる。
// 応答が舞台を返さなかったとき（L1 の違反、描画の例外）は、舞台が今の deck と合わないので、キャンバスの選択・移動・リサイズを止めて
// 理由を出す。インスペクタ・要素の一覧・Undo / Redo は使える。次に舞台が返ったら戻す。
// 保存の入口（ボタンと Ctrl+S）は、インスペクタの欄にフォーカスがあれば先に確定させ（blur で change）、core の saveGate にかける。
// 検証の応答を待っている間は保存待ちに入り、応答が届いたら同じ判定で保存するか取り消す。
// 最後に読んだ・保存した deck の参照と今の deck が違う間は「未保存」と出す（beforeunload の確認は出さない）。
// 保存状態（view.ts の saveStatus）は上部に文言で出す（未保存・保存中・保存済み HH:MM・自動保存済み HH:MM・失敗の理由・409）。
// 409 の競合中だけ「deck.json を書き出す」を出す（今の画面の deck を format.ts の固定の整形でダウンロードさせる。図は対象外。保存はしない）。
// 発表（present.ts）と発表用 HTML の出力（接続口に exportHtml があるときだけ）は、画面の deck（未保存の編集を含む）と、最後の検証が
// 返した舞台・プレイヤー用データ・図の状態を使い、保存しない。可否は core の outputGate で決め、検証待ちなら保存と同じく待ちに入る。
// 発表中・直接テキスト編集中・欄の入力中は、エディタのキー操作を処理しない（Ctrl+S は欄の入力中も保存する）。
// 自動保存の口（EditorHandle.autosave）は core の autosaveGate で判定し、保存するときだけ保存の入口と同じ save() を通る。
// ドラッグ中は DOM の矩形（要素の箱と選択枠）だけを動かし、離したときに core の操作で deck を変える（1 回のドラッグが履歴の 1 件）。
// 右の作業パネルは、レールのタブを押したときだけ開閉する（要素の選択、スライドの切り替え、違反の発生では開かない）。
// 倍率は、倍率の入口を操作したときだけ変わる（スライド・ステップの切り替え、編集、Undo では保つ）。
// 選択した Ipe の図を開く口は、startEditor の引数 openFigure があるとき（Web 版）だけ出す。手元版は figure コマンドの案内だけを出す。
// 共同編集の口（Web 版の src/web/sync.ts だけが使う。手元版は呼ばず、動きは今と同じ）:
//   EditorHandle の snapshot（今の deck、最後に読んだ・保存した deck、版、操作中か）、adopt（外の版と合流した deck を履歴の始めにし、
//   最後に同期した版を外の版へ進める。表示中のスライドは id で保ち、ステップと選択も保つ）、showSync（知らせ）、checked（確認が済んだ）。
//   EditorOptions の onIdle（直接テキスト編集・ドラッグ・発表・保存が終わった）と onSaveConflict（保存が 409。渡したときは手元版の
//   「読み込み直すまで保存できない」状態にせず、口を呼ぶ）と onPick（知らせでコンフリクトの側を選んだ）。
//   未解決のコンフリクトの間は、保存の門が断り、自動保存は conflict を答え、「deck.json を書き出す」を出す。
// deck の値を画面に出すときは textContent を使う（innerHTML に入れるのは、接続口が返した舞台の HTML と、icons.ts の定数だけ）。
//
// 場面のスクリプト（src/editor/e2e.ts、src/web/e2e.ts）が使う目印。body に出す名前と、部品に付ける名前は重ねない
// （例外は、body と一覧の層の両方にある data-deck-list〔src/web/deck-list.ts〕と、発表の層の data-step〔present.ts〕）:
//   body[data-loaded="1"]                    最初の検証と描画が済み、画面が操作できる（読み込み完了）
//   body[data-render-requested] と body[data-render-done]
//                                            求めた検証の通し番号と、反映した検証の通し番号。等しければ検証完了
//   body[data-save-count] と body[data-save-result]
//                                            済んだ保存の要求の数と、最後の応答の状態コード（200 / 409 / 422 / 0 = 通信の失敗）
//   body[data-save-refused]                  保存の入口が saveGate に断られた回数（保存待ちにも入らなかったもの）
//   body[data-save-pending="1"]              保存待ち（検証の応答が届いたら保存する）
//   body[data-unsaved="1" | "0"]             保存していない変更があるか。[data-unsaved-note] がその表示
//   body[data-save-kind="saved" | "unsaved" | "saving" | "failed" | "conflict"]
//                                            保存状態。[data-save-status] がその文言
//   body[data-stale="1" | "0"]               舞台が今の deck と合わない（キャンバスの操作は止まる）。[data-stale-note] が理由
//   body[data-panel-open="format" | "elements" | "figures" | "violations" | ""]
//                                            開いている作業パネルのタブ（空なら閉じている）
//   body[data-violation-count]               違反の件数（描けない理由も 1 件に数える）。[data-rail-badge] がレールの印
//   body[data-zoom-mode="fit" | "50" | …]    倍率の選び方。[data-zoom-label] が実倍率の表示、[data-frame] の data-scale が実倍率
//   body[data-clipboard="1" | "0"]           ページ内のコピーがあるか
//   body[data-text-editing="1" | "0"]        直接テキスト編集中か
//   body[data-op-refused]                    操作が断られた回数（理由は [data-message]）
//   body[data-deck-export-count]             409 の後に deck.json を書き出した回数
//   [data-action="save" | "undo" | "redo"]   保存・元に戻す・やり直すのボタン（保存を断るときは disabled）
//   [data-action="present" | "export"]       発表と、発表用 HTML の出力のボタン（門が断るときは disabled。出力は接続口に exportHtml があるときだけ見せる）
//   [data-action="export-deck"]              409 の競合中と、共同編集の未解決のコンフリクトの間だけ見える「deck.json を書き出す」
//   [data-output-reason]                     発表・出力できない理由（出力が断られていれば出力の理由、そうでなければ発表の理由）
//   body[data-output-refused]                発表・出力の入口が outputGate に断られた回数
//   body[data-output-pending="1" | "0"]      発表・出力の待ち（検証の応答が届いたら判定し直す）
//   body[data-export-count] と body[data-export-result="ok" | "refused"]
//                                            出力の答えが出た回数と、最後の答え（ok ならダウンロードした）
//   body[data-autosave-count] と body[data-autosave-result="saved" | "unchanged" | "blocked" | "conflict" | "failed"]
//                                            自動保存の口が呼ばれて答えが出た回数と、最後の答え
//   body[data-sync-state="idle" | "merged" | "conflict" | "error"]、body[data-sync-checks]、body[data-sync-merges]
//                                            Web 版の共同編集の状態、済んだ確認の数、反映した合流の数
//   [data-sync-notice]                       共同編集の知らせ（理由の文言。コンフリクトのときは 1 件 1 行の [data-sync-conflict="<単位のキー>"] と、
//                                            行ごとの [data-sync-pick="mine" | "theirs"] のボタン）
//   発表表示の目印は present.ts の冒頭コメントにある
//   [data-save-reason]                       保存できない理由。[data-message] は保存の結果や、断った操作の理由などの文言
//   [data-deck-title]、[data-deck-name]       題名の欄（確定で履歴に積む）と、デッキの ID の表示
//   [data-menu="<名前>"]、[data-menu-item="<操作>"]、[data-layout="<レイアウト>"]、[data-zoom-choice="fit|50|75|100|150|200"]
//                                            メニューのボタンと、その項目（操作、スライドの追加のレイアウト、倍率）
//   [data-tool="<操作>"]                      ツールバーの要素の操作のボタン（操作の名前はメニューの項目と同じ）
//   [data-slide-index="<i>"]（data-thumb-rev に作り直した回数）、[data-thumb-picture]   サムネイルの枚と絵
//   [data-step-list] の [data-step="<s>"]、[data-element-id="<id>"]   ステップと要素の一覧のボタン
//   [data-rail-tab="<タブ>"]、[data-work-panel]、[data-panel-body="<タブ>"]   レールのタブ、作業パネル、その中身
//   [data-frame]（data-scale に倍率）、[data-stage]、[data-overlay]、[data-handle="<方角>"]、[data-direct-edit="<id>"]
//                                            キャンバス（舞台の寸法の箱）、舞台、重ねる層、リサイズのハンドル、直接テキスト編集の欄
//   [data-field="<項目>"]、[data-why="<項目>"]  インスペクタの欄（src と shape を含む）と、編集できない理由
//   [data-open-figure]、[data-figure-guide]   選んだ Ipe の図を開くボタン（Web 版）と、figure コマンドの案内（手元版）
//   [data-slide-field="transition" | "stepCount" | "pageNumber"]
//                                            スライドの設定の欄（ステップの帯）。pageNumber は白紙のスライドでだけ出るチェックボックス
//   [data-deck-field="lang"]                 デッキの設定の欄（言語。ja / en。ja を選ぶと deck.json の lang を消す）
//   [data-add-kind="<種類>"]、[data-add-src="ipe" | "image"]  要素追加のボタンと、図・画像のファイルの選択（ツールバー）
//   [data-violations] の li                   違反の 1 件 1 行（検証の CLI と同じ形）
// キー操作: Ctrl+S（Mac では Cmd+S）で保存、Ctrl+Z で元に戻す、Ctrl+Shift+Z と Ctrl+Y でやり直す、Ctrl+D で複製、
//   Ctrl+C / Ctrl+V でページ内のコピーと貼り付け、Delete / Backspace で要素の削除、矢印で 1、Shift+矢印で 10 の微移動、
//   Esc で開いているメニューを閉じ、無ければ選択を外す、PageUp / PageDown で前後のスライドのステップ 0 へ。
import { applyStaticStep, expandPlayerSeries } from "../player/runtime.js";
import { startPresentation } from "./present.js";
                                                                             
                                                                                             
                                                                                                           
import {
  ADD_KINDS, FIELD_SPECS, HANDLES, KIND_FIELDS, addElement, assetChoices, autosaveGate, canAdd, canEdit, canEditSlide, frameRect, handlePoint,
  hitTest, moveElement, outputGate, presetName, record, redo, resizeElement, resizeRect, saveGate, setDeckField, setElementField, setSlideField,
  snapMove, snapPoint, snapTargets, startHistory, undo,
} from "./core.js";
                                                                                                                              
import {
  addSlide, alignElement, copyElement, deleteElement, deleteSlide, duplicateElement, duplicateSlide, moveSlide, pasteElement, reorderElement,
  setDeckTitle, setElementSrc, setShapeKind,
} from "./ops.js";
                                                   
import {
  FIT_MARGIN, PANEL_TABS, ZOOM_CHOICES, hhmm, keepPosition, saveStatus, settlePosition, togglePanel, zoomLabel, zoomScale,
} from "./view.js";
                                                    
import { formatDeck } from "./format.js";
import { closeMenus, closeOnOutside, createMenu } from "./menus.js";
                                           
import { startThumbs } from "./thumbs.js";
                                          
import { openDirectEdit } from "./text-edit.js";
                                                 
import { ICONS } from "./icons.js";
import { hasPageNumber } from "../render/pageNumber.js";
                                                                             

const CONFLICT_MESSAGE = "deck.json が外で書き換わった。読み込み直すと、ここでの編集は失われる";
const SYNC_CONFLICT_MESSAGE = "deck.json が外で書き換わっていた。上書きせず、外の版を読んで合流する";
const ROLES = ["title", "main", "body", "figure"];
/** 矢印キーの微移動の量（Shift なしと Shift あり、units）。 */
const NUDGE = { small: 1, large: 10 };
const PANEL_TITLES                                     = { format: "書式", elements: "要素の一覧", figures: "Ipe の図", violations: "違反（L1・L2）" };
const ADD_LABELS                                        = { text: "テキスト", math: "数式", shape: "図形", path: "線", region: "領域", ipe: "Ipe の図", image: "画像" };
const ADD_ICONS                                        = {
  text: ICONS.text, math: ICONS.math, shape: ICONS.shape, path: ICONS.path, region: ICONS.region, ipe: ICONS.ipe, image: ICONS.image,
};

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
const sizer = frame.parentElement ;
const staleNote = part("stale-note");
const unsavedNote = part("unsaved-note");
const saveStatusEl = part("save-status");
const titleField = part                  ("deck-title");
const saveButton = part                   ('action="save"');
const undoButton = part                   ('action="undo"');
const redoButton = part                   ('action="redo"');
const presentButton = part                   ('action="present"');
const exportButton = part                   ('action="export"');
const exportDeckButton = part                   ('action="export-deck"');
const workPanel = part("work-panel");
const syncNotice = part("sync-notice");
const railBadge = part("rail-badge");

function make                                       (tag   , props                                    = {}, data                         = {})                           {
  const node = Object.assign(document.createElement(tag), props);
  Object.assign(node.dataset, data);
  return node;
}

/** body の目印を、値が変わるときだけ書く（MutationObserver で並びを記録する場面のため）。 */
function mark(key        , value        )       {
  if (body.dataset[key] !== value) body.dataset[key] = value;
}

// ---- 状態 ----

           
                                                                                                 
                                                                                                     

/** 読み書きの相手。startEditor で決まる。 */
let backend               ;
/** 起こすときの口（Web 版の図を開く口など）。 */
let editorOptions                = {};
let thumbs                    ;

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
  /** 最後に保存できた時刻と、それが自動保存か（読み込み直後は undefined）。 */
  lastSaved: undefined                                               ,
  /** 最後の保存の失敗の理由（成功したら undefined）。 */
  failure: undefined                      ,
  /** 舞台が今の deck と合わない理由。合っていれば undefined。 */
  stale: "最初の検証を待っている"                      ,
  message: "",
  scale: 1,
  zoom: "fit"            ,
  panel: undefined                        ,
  clip: undefined                    ,
  textEdit: undefined                          ,
  opRefused: 0,
  deckExports: 0,
  drag: undefined                    ,
  inspectorKey: "",
  /** deck が変わるたびに増える番号（インスペクタを作り直すかの判定に使う）。 */
  revision: 0,
  /** 最後に反映した検証が返した舞台の HTML（発表の層に写す）。 */
  stageHtml: undefined                      ,
  /** 最後に反映した検証での、実物で描けなかった図。 */
  figures: []                 ,
  /** 発表中なら、その終わりの口。 */
  presentation: undefined                               ,
  /** 発表・出力の待ち（検証の応答が届いたら outputGate にかけ直す）。待ちは 1 件だけ。 */
  outputPending: undefined                          ,
  outputRefused: 0,
  exports: 0,
  autosaves: 0,
  /** 自動保存が通信などで失敗し続けている（文言は最初の失敗のときだけ書く）。成功か手動の保存で戻す。 */
  autoFailing: false,
  /** Web 版の共同編集で、外の版との未解決のコンフリクトがある。 */
  unresolved: false,
  syncChecks: 0,
  syncMerges: 0,
};

const deck = ()          => S.history.present;
const rawSlide = () => deck().slides[S.slide];
const pslide = ()                     => S.player?.slides[S.slide];
const rawElement = (id                    )                         => rawSlide()?.elements.find((e) => e.id === id);
const playerElement = (id                    ) => pslide()?.elements.find((e) => e.id === id);
const saveState = () => ({ validating: S.requested !== S.done, violations: S.violations.length, saving: S.saving, conflict: S.conflict, unresolved: S.unresolved });
/** 操作が終わったことを共同編集へ知らせる（Web 版だけ）。 */
const idle = () => editorOptions.onIdle?.();
const outputState = () => ({ validating: S.requested !== S.done, stale: S.stale, violations: S.violations.length, figures: S.figures });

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
  S.figures = result.figures ?? [];
  if (result.stage !== undefined && result.data !== undefined) {
    // 接続口が描いた舞台の HTML だけは innerHTML に置く（プレイヤーと同じ描画）。
    stageEl.innerHTML = result.stage;
    S.stageHtml = result.stage;
    S.player = expandPlayerSeries(result.data);
    S.stale = undefined;
    thumbs?.paint(result.stage, S.player);
  } else {
    S.stale = result.error ?? "L1 の違反があるので舞台を描けない";
  }
  S.done = seq;
  body.dataset.renderDone = String(seq);
  showCanvas();
  refreshPanels();
  body.dataset.loaded = "1";
  if (S.pending) settlePending();
  if (S.outputPending !== undefined) settleOutput();
}

/** deck を確定して変える（履歴に 1 件積む）。 */
function commit(next         )       {
  if (next === deck()) return;
  S.history = record(S.history, next);
  S.revision++;
  S.message = "";
  afterDeckChange();
}

/** commit・Undo・Redo の共通の通り道。スライド・ステップ・選択を範囲へ寄せ、検証と描画を求める。 */
function afterDeckChange()       {
  const pos = settlePosition(deck(), { slide: S.slide, step: S.step, selected: S.selected });
  S.slide = pos.slide;
  S.step = pos.step;
  S.selected = pos.selected;
  showCanvas();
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

/** 操作を断る（理由を出し、断った回数を数える。deck は変えない）。 */
function refuse(reason        )       {
  S.message = reason;
  S.opRefused++;
  body.dataset.opRefused = String(S.opRefused);
  refreshSave();
}

// ---- キャンバス ----

/** 倍率を決めて、舞台の寸法の箱を置く。合わせる（fit）以外の倍率で舞台がキャンバスより大きければ、キャンバスがスクロールする。 */
function layout()       {
  if (S.theme === undefined) return;
  const { width, height } = S.theme.stage;
  for (let pass = 0; pass < 2; pass++) {
    // スクロールバーが出ると clientWidth が変わるので、2 回置いて落ち着かせる。
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    S.scale = zoomScale(S.zoom, { w: cw, h: ch }, { w: width, h: height });
    const w = width * S.scale;
    const h = height * S.scale;
    const sw = Math.max(cw, w + 2 * FIT_MARGIN);
    const sh = Math.max(ch, h + 2 * FIT_MARGIN);
    sizer.style.width = `${sw}px`;
    sizer.style.height = `${sh}px`;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    frame.style.transform = `translate(${(sw - w) / 2}px, ${(sh - h) / 2}px) scale(${S.scale})`;
  }
  frame.style.setProperty("--ed-scale", String(S.scale));
  frame.dataset.scale = String(S.scale);
  mark("zoomMode", String(S.zoom));
  for (const label of document.querySelectorAll("[data-zoom-label]")) label.textContent = zoomLabel(S.scale);
  for (const item of document.querySelectorAll             ("[data-zoom-choice]")) item.setAttribute("aria-checked", String(item.dataset.zoomChoice === String(S.zoom)));
}

/** 倍率の入口。倍率を変えるのはここだけ。 */
function setZoom(mode          )       {
  S.zoom = mode;
  layout();
  canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
  canvas.scrollTop = (canvas.scrollHeight - canvas.clientHeight) / 2;
  drawOverlay();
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

function toStage(e                           )         {
  const box = frame.getBoundingClientRect();
  return [(e.clientX - box.left) / S.scale, (e.clientY - box.top) / S.scale];
}

function previewRect(id        , r       )       {
  const node = stageNode(id);
  if (node !== null) Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

frame.addEventListener("pointerdown", (e) => {
  S.textEdit?.close(true);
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
  if (S.stale !== undefined) showCanvas();
  else if (drag.type === "move" && (drag.delta[0] !== 0 || drag.delta[1] !== 0)) {
    commit(moveElement(deck(), S.slide, drag.id, pel, S.step, drag.delta));
  } else if (drag.type === "resize" && JSON.stringify(drag.result) !== JSON.stringify(drag.rect)) {
    commit(resizeElement(deck(), S.slide, drag.id, pel, S.step, drag.result, S.theme));
  } else {
    showCanvas();
  }
  idle();
}
frame.addEventListener("pointerup", endDrag);
frame.addEventListener("pointercancel", endDrag);

// ---- 直接テキスト編集 ----

/** text 要素（文章）と math 要素（TeX）を、矩形に重ねた textarea で編集する。編集できない要素は理由を出して開かない。 */
function openDirect(id        )       {
  const el = rawElement(id);
  const pel = playerElement(id);
  if (el === undefined || pel === undefined || S.stale !== undefined || (el.kind !== "text" && el.kind !== "math")) return;
  const field               = el.kind === "text" ? "text" : "tex";
  const verdict = canEdit(el, S.step, field);
  if (!verdict.ok) return refuse(`直接は編集できない: ${verdict.reason}`);
  const slideIndex = S.slide;
  const original = el.kind === "text" ? el.text ?? "" : el.tex;
  S.textEdit = openDirectEdit({
    host: frame, id, rect: frameRect(pel, S.step), value: original, stage: stageEl, tex: el.kind === "math",
    source: stageNode(id)?.querySelector             (el.kind === "text" ? ".text" : ".math") ?? null,
    done: (value) => {
      S.textEdit = undefined;
      mark("textEditing", "0");
      if (value !== undefined && value !== original) commit(setElementField(deck(), slideIndex, id, field, value));
      idle();
    },
  });
  mark("textEditing", "1");
}

frame.addEventListener("dblclick", (e) => {
  const slide = pslide();
  if (slide === undefined || S.stale !== undefined || S.textEdit !== undefined) return;
  const id = hitTest(rawSlide(), slide, S.step, toStage(e), 4 / S.scale);
  if (id !== undefined) openDirect(id);
});

// ---- 一覧 ----

function select(id                    )       {
  S.selected = id;
  refreshPanels();
  drawOverlay();
}

/** スライド index のステップ 0 へ移り、要素の選択を外す（サムネイル、PageUp / PageDown）。 */
function goSlide(index        )       {
  if (index < 0 || index >= deck().slides.length) return;
  S.slide = index;
  S.step = 0;
  S.selected = undefined;
  showCanvas();
  refreshPanels();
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
  thumbs?.show(deck().slides, S.slide, S.stale !== undefined);
  const count = pslide()?.stepCount ?? 1;
  part("step-list").replaceChildren(...Array.from({ length: count }, (_, s) =>
    listButton(String(s), s === S.step, { step: String(s) }, () => {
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
  const problems = S.violations.length + (S.renderError === undefined ? 0 : 1);
  mark("violationCount", String(problems));
  railBadge.hidden = problems === 0;
  railBadge.textContent = problems === 0 ? "" : String(problems);
}

// ---- 右の作業パネル ----

/** 作業パネルを開く（tab）か閉じる（undefined）。開閉はレールのタブと、表示のメニューと、図を開く口からだけ呼ぶ。 */
function setPanel(tab                      )       {
  S.panel = tab;
  workPanel.hidden = tab === undefined;
  for (const t of PANEL_TABS) part(`panel-body="${t}"`).hidden = t !== tab;
  for (const b of document.querySelectorAll             ("[data-rail-tab]")) b.setAttribute("aria-pressed", String(b.dataset.railTab === tab));
  workPanel.querySelector(".ed-panel-head") .textContent = tab === undefined ? "" : PANEL_TITLES[tab];
  mark("panelOpen", tab ?? "");
  layout();
  drawOverlay();
}

for (const b of document.querySelectorAll             ("[data-rail-tab]")) {
  b.addEventListener("click", () => setPanel(togglePanel(S.panel, b.dataset.railTab            )));
}

// ---- インスペクタ ----

function why(verdict         , key        )                          {
  return verdict.ok ? undefined : make("div", { className: "ed-why", textContent: verdict.reason }, { why: key });
}

function options(select                   , empty                    , names                   , value                    )       {
  select.replaceChildren(...(empty === undefined ? [] : [make("option", { value: "", textContent: empty })]), ...names.map((n) => make("option", { value: n, textContent: n })));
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

/** 種類ごとの、基本の層を組み替える欄（ipe / image のファイル、shape の形）と、Ipe の図を開く口。 */
function kindRows(el            )                {
  const rows                = [];
  if (el.kind === "ipe" || el.kind === "image") {
    const control = make("select", {}, { field: "src" });
    const choices = assetChoices(el.kind, S.assets);
    options(control, undefined, choices.includes(el.src) ? choices : [el.src, ...choices], el.src);
    control.addEventListener("change", () => commit(setElementSrc(deck(), S.slide, el.id, control.value, S.assets)));
    rows.push(fieldRow("src", el.kind === "ipe" ? "図のファイル" : "画像のファイル", control, { ok: true }));
  }
  if (el.kind === "shape") {
    const control = make("select", {}, { field: "shape" });
    control.replaceChildren(make("option", { value: "rect", textContent: "四角（rect）" }), make("option", { value: "ellipse", textContent: "楕円（ellipse）" }));
    control.value = el.shape;
    control.addEventListener("change", () => commit(setShapeKind(deck(), S.slide, el.id, control.value === "ellipse" ? "ellipse" : "rect")));
    rows.push(fieldRow("shape", "形", control, { ok: true }));
  }
  if (el.kind === "ipe") {
    const open = editorOptions.openFigure;
    if (open !== undefined) {
      const box = make("div", { className: "ed-element-actions" });
      const button = make("button", { type: "button", textContent: "Ipe で開く" }, { openFigure: el.src });
      button.addEventListener("click", () => {
        setPanel("figures");
        open(el.src);
      });
      box.append(button);
      rows.push(box);
    } else {
      rows.push(make("div", { className: "ed-reason", textContent: `図は Ipe で直す: node src/main.ts figure <デッキのフォルダ> ${el.src}` }, { figureGuide: "" }));
    }
  }
  return rows;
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
  const slideRows = [
    fieldRow("transition", "遷移", transition, canEditSlide(slide, "transition")),
    fieldRow("stepCount", "stepCount", stepCount, canEditSlide(slide, "stepCount")),
  ];
  // ページ番号の切り替えは白紙のスライドでだけ出す（白紙以外は常にページ番号あり）。表示は解決後の有無（省略ならテーマの既定）。
  const pageVerdict = canEditSlide(slide, "pageNumber");
  if (pageVerdict.ok) {
    const pageNumber = make("input", { type: "checkbox", checked: hasPageNumber(slide, S.theme) }, { slideField: "pageNumber" });
    pageNumber.addEventListener("change", () => commit(setSlideField(deck(), S.slide, "pageNumber", pageNumber.checked)));
    slideRows.push(fieldRow("pageNumber", "ページ番号", pageNumber, pageVerdict));
  }
  part("slide-inspector").replaceChildren(...slideRows);

  const el = rawElement(S.selected);
  const inspector = part("inspector");
  if (el === undefined) {
    inspector.replaceChildren(make("div", { className: "ed-reason", textContent: "キャンバスか要素の一覧で要素を選ぶ" }));
    return;
  }
  const head = make("div", { className: "ed-head", textContent: `${el.id}（${el.kind}${el.objectTag === undefined ? "" : `、${el.objectTag}`}）` });
  const rows = KIND_FIELDS[el.kind].map((field) => fieldRow(field, FIELD_SPECS[field].label, elementControl(el, field), canEdit(el, S.step, field)));
  const notes                = [];
  for (const action of ["move", "resize"]         ) {
    const verdict = canEdit(el, S.step, action);
    if (!verdict.ok) notes.push(make("div", { className: "ed-why", textContent: `${action === "move" ? "移動" : "リサイズ"}: ${verdict.reason}` }, { why: action }));
  }
  if (el.states !== undefined || el.keyframes !== undefined || el.motion !== undefined) {
    notes.push(make("div", { className: "ed-reason", textContent: "states / keyframes / motion は読み取り専用（v1 では編集しない）" }));
  }
  inspector.replaceChildren(head, ...notes, ...kindRows(el), ...rows);
}

// ---- 要素とスライドの操作 ----

/** 選んでいる要素と、そのプレイヤー用データ。無ければ理由を出して undefined。 */
function selectedPair()                                                                                     {
  const el = rawElement(S.selected);
  if (el === undefined) return undefined;
  const pel = playerElement(el.id);
  if (pel === undefined || S.stale !== undefined) {
    refuse("舞台がまだ今の deck を描いていない（検証の結果を待つ）");
    return undefined;
  }
  return { el, pel };
}

function slideOp(op                             )       {
  if (!op.ok) return refuse(op.reason);
  S.slide = op.slide;
  S.step = 0;
  S.selected = undefined;
  commit(op.deck);
}

function deleteSelected()       {
  const el = rawElement(S.selected);
  if (el === undefined) return;
  const op = deleteElement(deck(), S.slide, el.id);
  if (!op.ok) return refuse(op.reason);
  S.selected = undefined;
  commit(op.deck);
}

function duplicateSelected()       {
  const pair = selectedPair();
  if (pair === undefined) return;
  const op = duplicateElement(deck(), S.slide, pair.el.id, pair.pel, S.step, S.theme);
  if (!op.ok) return refuse(op.reason);
  S.selected = op.id;
  commit(op.deck);
}

function copySelected()       {
  const pair = selectedPair();
  if (pair === undefined) return;
  S.clip = copyElement(deck(), S.slide, pair.el.id, pair.pel, S.step);
  mark("clipboard", S.clip === undefined ? "0" : "1");
  S.message = S.clip === undefined ? "" : `コピーした: ${pair.el.id}`;
  refreshSave();
}

function paste()       {
  if (S.clip === undefined || rawSlide() === undefined) return;
  const op = pasteElement(deck(), S.slide, S.clip, S.theme);
  if (!op.ok) return refuse(`貼り付けなかった: ${op.reason}`);
  S.selected = op.id;
  commit(op.deck);
}

function reorder(where       )       {
  const el = rawElement(S.selected);
  if (el !== undefined) commit(reorderElement(deck(), S.slide, el.id, where));
}

function align(how       )       {
  const pair = selectedPair();
  if (pair === undefined) return;
  const op = alignElement(deck(), S.slide, pair.el.id, pair.pel, S.step, S.theme, how);
  if (!op.ok) return refuse(`揃えられない: ${op.reason}`);
  commit(op.deck);
}

/** 矢印キーの微移動（1 回が履歴の 1 件）。キャンバスで動かせない要素は理由を出して動かさない。 */
function nudge(dx        , dy        )       {
  const pair = selectedPair();
  if (pair === undefined) return;
  const verdict = canEdit(pair.el, S.step, "move");
  if (!verdict.ok) return refuse(`動かせない: ${verdict.reason}`);
  commit(moveElement(deck(), S.slide, pair.el.id, pair.pel, S.step, [dx, dy]));
}

const hasSelection = () => rawElement(S.selected) !== undefined;
const ready = () => rawSlide() !== undefined;

/** 画面の操作の表。メニューの項目（data-menu-item）とツールバーのボタン（data-tool）は、同じ名前でここを引く。 */
const COMMANDS                                                                = {
  save: { run: () => requestSave(), enabled: () => !saveButton.disabled },
  undo: { run: () => travel(undo(S.history)), enabled: () => S.history.past.length > 0 },
  redo: { run: () => travel(redo(S.history)), enabled: () => S.history.future.length > 0 },
  present: { run: () => requestOutput("present"), enabled: () => !presentButton.disabled },
  export: { run: () => requestOutput("export"), enabled: () => !exportButton.hidden && !exportButton.disabled },
  copy: { run: copySelected, enabled: hasSelection },
  paste: { run: paste, enabled: () => S.clip !== undefined && ready() },
  duplicate: { run: duplicateSelected, enabled: hasSelection },
  delete: { run: deleteSelected, enabled: hasSelection },
  deselect: { run: () => select(undefined), enabled: hasSelection },
  front: { run: () => reorder("front"), enabled: hasSelection },
  forward: { run: () => reorder("forward"), enabled: hasSelection },
  backward: { run: () => reorder("backward"), enabled: hasSelection },
  back: { run: () => reorder("back"), enabled: hasSelection },
  "align-left": { run: () => align("left"), enabled: hasSelection },
  "align-center": { run: () => align("center"), enabled: hasSelection },
  "align-right": { run: () => align("right"), enabled: hasSelection },
  "align-top": { run: () => align("top"), enabled: hasSelection },
  "align-middle": { run: () => align("middle"), enabled: hasSelection },
  "align-bottom": { run: () => align("bottom"), enabled: hasSelection },
  "slide-duplicate": { run: () => slideOp(duplicateSlide(deck(), S.slide)), enabled: ready },
  "slide-delete": { run: () => slideOp(deleteSlide(deck(), S.slide)), enabled: () => deck().slides.length > 1 },
  "slide-up": { run: () => slideOp(moveSlide(deck(), S.slide, S.slide - 1)), enabled: () => S.slide > 0 },
  "slide-down": { run: () => slideOp(moveSlide(deck(), S.slide, S.slide + 1)), enabled: () => S.slide < deck().slides.length - 1 },
  ...Object.fromEntries(PANEL_TABS.map((t) => [`panel-${t}`, { run: () => setPanel(togglePanel(S.panel, t)), enabled: () => t !== "figures" || editorOptions.openFigure !== undefined }])),
  ...Object.fromEntries(ADD_KINDS.map((k) => [`add-${k}`, { run: () => addKind(k, addSource(k)), enabled: () => canAdd(k, S.assets).ok && ready() }])),
};

function runCommand(name                    )       {
  const command = name === undefined ? undefined : COMMANDS[name];
  if (command !== undefined && command.enabled()) command.run();
}

/** メニューの項目とツールバーのボタンの、使える・使えないを今の状態に合わせる。 */
function refreshCommands()       {
  for (const node of document.querySelectorAll                   ("[data-menu-item], [data-tool]")) {
    const command = COMMANDS[node.dataset.menuItem ?? node.dataset.tool ?? ""];
    node.disabled = command === undefined || !command.enabled();
  }
}

// ---- メニューとツールバー ----

function buildMenus()       {
  const bar = document.querySelector             (".ed-menubar") ;
  const cmd = (command        , label        , shortcut         )           => ({ label, data: { menuItem: command }, shortcut });
  const web = backend.exportHtml !== undefined;
  const menus                                                       = [
    { name: "file", label: "ファイル", items: [
      cmd("save", "保存", "Ctrl+S"), ...(web ? [cmd("export", "発表用 HTML を出力")] : []), "sep", cmd("present", "スライドショー"),
    ] },
    { name: "edit", label: "編集", items: [
      cmd("undo", "元に戻す", "Ctrl+Z"), cmd("redo", "やり直す", "Ctrl+Shift+Z"), "sep",
      cmd("copy", "コピー", "Ctrl+C"), cmd("paste", "貼り付け", "Ctrl+V"), cmd("duplicate", "複製", "Ctrl+D"), cmd("delete", "削除", "Delete"), "sep",
      cmd("deselect", "選択を解除", "Esc"),
    ] },
    { name: "view", label: "表示", items: PANEL_TABS.filter((t) => t !== "figures" || editorOptions.openFigure !== undefined).map((t) => cmd(`panel-${t}`, `${PANEL_TITLES[t]}のパネル`)) },
    { name: "insert", label: "挿入", items: ADD_KINDS.map((k) => cmd(`add-${k}`, ADD_LABELS[k])) },
    { name: "slide", label: "スライド", items: [
      { heading: "新しいスライド（レイアウトを選ぶ）" },
      ...Object.keys(S.theme.layouts).map((name)           => ({ label: name, data: { layout: name } })),
      "sep", cmd("slide-duplicate", "スライドを複製"), cmd("slide-delete", "スライドを削除"), cmd("slide-up", "スライドを上へ"), cmd("slide-down", "スライドを下へ"),
    ] },
    { name: "arrange", label: "配置", items: [
      cmd("front", "最前面へ"), cmd("forward", "前へ"), cmd("backward", "後ろへ"), cmd("back", "最背面へ"), "sep",
      { heading: "舞台に揃える" },
      cmd("align-left", "左"), cmd("align-center", "左右中央"), cmd("align-right", "右"), cmd("align-top", "上"), cmd("align-middle", "上下中央"), cmd("align-bottom", "下"),
    ] },
  ];
  for (const m of menus) {
    const host = make("span", { className: "ed-menu" });
    bar.append(host);
    createMenu(host, m, onMenuPick);
  }
  createMenu(document.querySelector             (".ed-zoom") , {
    name: "zoom", label: "倍率", className: "ed-tool ed-tool-wide",
    html: `<span data-zoom-label></span>${ICONS.caret}`,
    items: ZOOM_CHOICES.map((z)           => ({ label: z === "fit" ? "合わせる" : `${z}%`, data: { zoomChoice: String(z) } })),
  }, onMenuPick);
  closeOnOutside(document);
}

function onMenuPick(data              )       {
  if (data.layout !== undefined) slideOp(addSlide(deck(), S.slide, data.layout, S.theme));
  else if (data.zoomChoice !== undefined) setZoom(data.zoomChoice === "fit" ? "fit" : (Number(data.zoomChoice)            ));
  else runCommand(data.menuItem);
}

for (const node of document.querySelectorAll                   ("[data-tool]")) node.addEventListener("click", () => runCommand(node.dataset.tool));

// ---- 要素追加 ----

/** ipe / image を足すときのファイル（ツールバーの選択の値）。 */
function addSource(kind             )                     {
  return document.querySelector                   (`[data-add-src="${kind}"]`)?.value;
}

function buildAddMenu()       {
  const items                = [];
  for (const kind of ADD_KINDS) {
    const verdict = canAdd(kind, S.assets);
    const button = make("button", { type: "button", className: "ed-tool", disabled: !verdict.ok, title: verdict.ok ? `${ADD_LABELS[kind]}（${kind}）を足す` : verdict.reason }, { addKind: kind });
    button.innerHTML = ADD_ICONS[kind];
    button.setAttribute("aria-label", `${ADD_LABELS[kind]}を足す`);
    let source                               ;
    if (kind === "ipe" || kind === "image") {
      source = make("select", { disabled: !verdict.ok, title: `${ADD_LABELS[kind]}のファイル` }, { addSrc: kind });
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
  const status = saveStatus({ conflict: S.conflict, unresolved: S.unresolved, saving: S.saving, unsaved, failure: S.failure, last: S.lastSaved });
  saveStatusEl.textContent = status.text;
  mark("saveKind", status.kind);
  exportDeckButton.hidden = !S.conflict && !S.unresolved;
  undoButton.disabled = S.history.past.length === 0;
  redoButton.disabled = S.history.future.length === 0;
  refreshOutput();
  refreshCommands();
}

/** 保存の入口（ボタンと Ctrl+S）。インスペクタの欄の入力を先に確定させてから判定する。 */
function requestSave()       {
  const focused = document.activeElement;
  if (editable(focused) && focused.closest("[data-inspector], [data-slide-inspector], [data-deck-title]") !== null) focused.blur();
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

/** 保存の要求を送る。auto は自動保存から呼んだとき。答えの状態コード（0 は通信の失敗）を返す。 */
async function save(auto = false)                  {
  const sent = deck();
  S.saving = true;
  if (!auto) S.autoFailing = false;
  refreshSave();
  let status = 0;
  /** 失敗の文言と理由。自動保存の失敗が続く間は、最初の文言のまま書き直さない。 */
  const failed = (message        , reason        ) => {
    if (auto && S.autoFailing) return;
    S.message = auto ? `自動${message}` : message;
    S.failure = reason;
    S.autoFailing = auto;
  };
  try {
    const out = await backend.save(sent, S.version);
    status = out.status;
    const text = out.text;
    if (status === 200 && out.version !== undefined) {
      S.version = out.version;
      S.saved = sent;
      S.autoFailing = false;
      S.failure = undefined;
      S.lastSaved = { time: hhmm(new Date()), auto };
      // 保存の間に deck が変わったら「保存した」は出さない（未保存の表示が残る）。
      S.message = deck() === sent ? (auto ? "自動保存した" : "保存した") : "";
    } else if (status === 409 && editorOptions.onSaveConflict !== undefined) {
      S.message = SYNC_CONFLICT_MESSAGE;
    } else if (status === 409) {
      S.conflict = true;
      S.message = CONFLICT_MESSAGE;
    } else if (status === 422) {
      S.violations = out.violations ?? [];
      S.message = "保存しなかった: 違反がある";
      S.failure = "違反がある（422）";
    } else {
      failed(`保存できなかった（${status}）: ${text.trim()}`, `（${status}）${text.trim()}`);
    }
  } catch (e) {
    failed(`保存できなかった: ${(e         ).message}`, `通信の失敗: ${(e         ).message}`);
  } finally {
    S.saving = false;
    S.saves++;
    body.dataset.saveResult = String(status);
    body.dataset.saveCount = String(S.saves);
    refreshPanels();
  }
  if (status === 409) editorOptions.onSaveConflict?.();
  idle();
  return status;
}

/** 自動保存の 1 回。変更があり、保存の門が通るときだけ save() を通る。何もしないときは画面の文言も待ちも変えない。 */
async function autosave()                {
  const gate = autosaveGate({ ...saveState(), changed: deck() !== S.saved, pending: S.pending });
  let result         = gate.do === "skip" ? gate.result : "";
  if (gate.do === "save") {
    const status = await save(true);
    result = status === 200 ? "saved" : status === 409 ? "conflict" : "failed";
  }
  S.autosaves++;
  body.dataset.autosaveResult = result;
  body.dataset.autosaveCount = String(S.autosaves);
}

/**
 * 409 の競合中と、共同編集の未解決のコンフリクトの間だけ: 今の画面の deck を固定の整形（format.ts）で deck.json としてダウンロードさせる。
 * 保存はしない（図は対象外）。
 */
function exportDeck()       {
  if (!S.conflict && !S.unresolved) return;
  download("deck.json", formatDeck(deck()), "application/json;charset=utf-8");
  S.deckExports++;
  body.dataset.deckExportCount = String(S.deckExports);
  S.message = "deck.json を書き出した（GitHub には保存していない）";
  refreshSave();
}

// ---- 発表と出力 ----

function refreshOutput()       {
  const present = outputGate("present", outputState());
  const exported = outputGate("export", outputState());
  presentButton.disabled = present.do === "refuse" || S.presentation !== undefined;
  exportButton.disabled = exported.do === "refuse";
  const reason = !exportButton.hidden && exported.do === "refuse" ? exported.reason : present.do === "refuse" ? present.reason : "";
  part("output-reason").textContent = reason !== "" ? reason : S.outputPending !== undefined ? "検証が済んだら始める" : "";
  body.dataset.outputPending = S.outputPending === undefined ? "0" : "1";
}

const OUTPUT_NAMES                                       = { present: "発表", export: "出力" };

/** 発表・出力の入口（ボタン）。フォーカスのある欄を先に確定させてから判定する。 */
function requestOutput(kind            )       {
  if (S.presentation !== undefined) return;
  S.textEdit?.close(true);
  // 欄は blur で確定する（change）。ボタンのフォーカスも外す（発表中の Space でボタンを押し直さない）。
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== body) focused.blur();
  judgeOutput(kind);
}

/** 発表・出力を outputGate にかける（入口と、待ちの決着の両方）。 */
function judgeOutput(kind            )       {
  const gate             = outputGate(kind, outputState());
  S.outputPending = gate.do === "wait" ? kind : undefined;
  if (gate.do === "refuse") {
    S.outputRefused++;
    body.dataset.outputRefused = String(S.outputRefused);
    S.message = `${OUTPUT_NAMES[kind]}しなかった: ${gate.reason}`;
  }
  refreshSave();
  if (gate.do !== "run") return;
  if (kind === "present") present();
  else void runExport();
}

/** 発表・出力の待ちを、届いた検証の応答で決着させる。 */
function settleOutput()       {
  if (S.outputPending !== undefined) judgeOutput(S.outputPending);
}

function present()       {
  if (S.presentation !== undefined || S.stageHtml === undefined || S.player === undefined) return;
  closeMenus();
  const count = pslide()?.stepCount ?? 1;
  S.presentation = startPresentation(document, {
    stage: S.stageHtml,
    data: S.player,
    start: { slide: S.slide, step: Math.min(S.step, count - 1) },
    ended: () => {
      S.presentation = undefined;
      refreshSave();
      idle();
    },
  });
  refreshSave();
}

async function runExport()                {
  if (backend.exportHtml === undefined) return;
  let result              ;
  try {
    result = await backend.exportHtml(deck());
  } catch (e) {
    result = { ok: false, reason: (e         ).message };
  }
  if (result.ok) {
    download(result.name, result.html, "text/html;charset=utf-8");
    S.message = `発表用 HTML を出力した: ${result.name}`;
  } else {
    S.message = `出力しなかった: ${result.reason}`;
  }
  refreshSave();
  S.exports++;
  body.dataset.exportResult = result.ok ? "ok" : "refused";
  body.dataset.exportCount = String(S.exports);
}

/** 文字列を、name のファイルとしてダウンロードさせる（Blob と <a download>）。 */
function download(name        , text        , type        )       {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = make("a", { href: url, download: name, hidden: true });
  body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---- まとめ ----

/** デッキの設定の欄（言語）。殻（page.ts）に置いてあり、値だけを今の deck に合わせる。 */
const langField = part                   ("deck-field");
langField.addEventListener("change", () => commit(setDeckField(deck(), "lang", langField.value)));

/** 題名の欄。確定（change。blur と Enter）で履歴に積む。空白だけなら元の題名に戻す。 */
titleField.addEventListener("change", () => {
  const next = setDeckTitle(deck(), titleField.value);
  if (next === deck()) titleField.value = deck().title;
  else commit(next);
});
titleField.addEventListener("keydown", (e) => {
  if (e.key === "Enter") titleField.blur();
});

function refreshPanels(force = false)       {
  if (S.player !== undefined && S.step >= (pslide()?.stepCount ?? 1)) S.step = (pslide()?.stepCount ?? 1) - 1;
  langField.value = deck().lang ?? "ja";
  if (document.activeElement !== titleField) titleField.value = deck().title;
  refreshLists();
  refreshInspector(force);
  refreshSave();
}

function editable(target                    )                                                                       {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

function textSelected()          {
  const sel = document.getSelection();
  return sel !== null && !sel.isCollapsed;
}

const ARROWS                                   = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

document.addEventListener("keydown", (e) => {
  if (S.presentation !== undefined || S.textEdit !== undefined || body.dataset.loaded !== "1") return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && !e.altKey && key === "s") {
    e.preventDefault();
    requestSave();
    return;
  }
  // 欄の入力中は、文字の入力と欄の中のコピー・貼り付けを奪わない。
  if (editable(e.target)) return;
  if (e.key === "Escape") {
    if (closeMenus()) e.preventDefault();
    else if (S.selected !== undefined) select(undefined);
    return;
  }
  if (mod) {
    if (e.altKey) return;
    if (key === "z" || key === "y") {
      e.preventDefault();
      travel(key === "y" || e.shiftKey ? redo(S.history) : undo(S.history));
    } else if (key === "d" && hasSelection()) {
      e.preventDefault();
      duplicateSelected();
    } else if (key === "c" && hasSelection() && !textSelected()) {
      // 文書の文字を選んでいる間は、ブラウザの文字のコピーに任せる。
      e.preventDefault();
      copySelected();
    } else if (key === "v" && S.clip !== undefined) {
      e.preventDefault();
      paste();
    }
    return;
  }
  if (e.altKey) return;
  const arrow = ARROWS[e.key];
  if (arrow !== undefined && hasSelection()) {
    e.preventDefault();
    const n = e.shiftKey ? NUDGE.large : NUDGE.small;
    nudge(arrow[0] * n, arrow[1] * n);
  } else if ((e.key === "Delete" || e.key === "Backspace") && hasSelection()) {
    e.preventDefault();
    deleteSelected();
  } else if (e.key === "PageUp" || e.key === "PageDown") {
    e.preventDefault();
    goSlide(S.slide + (e.key === "PageUp" ? -1 : 1));
  }
});
saveButton.addEventListener("click", requestSave);
undoButton.addEventListener("click", () => travel(undo(S.history)));
redoButton.addEventListener("click", () => travel(redo(S.history)));
presentButton.addEventListener("click", () => requestOutput("present"));
exportButton.addEventListener("click", () => requestOutput("export"));
exportDeckButton.addEventListener("click", exportDeck);

// ---- 共同編集（Web 版） ----

/** 今の版（src/web/sync.ts が合流の材料にする）。 */
function snapshot()               {
  return {
    deck: deck(),
    saved: S.saved ?? deck(),
    version: S.version,
    busy: S.textEdit !== undefined || S.drag !== undefined || S.presentation !== undefined || S.saving,
    saving: S.saving,
  };
}

/**
 * 外の版と合流した deck を取り込む。最後に同期した版（S.saved と S.version）を外の版へ進め、自分の変更は未保存のまま残す。
 * deck が変わったときだけ履歴を合流後の版から始め直し、表示中のスライドを id で保つ（ステップと選択も保ち、消えていたら範囲へ寄せる）。
 */
function adopt(a              )       {
  const changed = a.deck !== deck() || a.saved !== S.saved;
  S.assets = a.assets;
  S.version = a.version;
  S.saved = a.saved;
  S.unresolved = false;
  S.syncMerges++;
  mark("syncMerges", String(S.syncMerges));
  mark("syncState", "merged");
  if (changed) {
    const slideId = rawSlide()?.id;
    S.history = startHistory(a.deck);
    S.revision++;
    const pos = keepPosition(deck(), { slide: S.slide, step: S.step, selected: S.selected }, slideId);
    S.slide = pos.slide;
    S.step = pos.step;
    S.selected = pos.selected;
    S.message = deck() === S.saved ? "外の変更を反映した" : "外の変更を合流した（ここでの変更は未保存のまま）";
  }
  showCanvas();
  refreshPanels(true);
  void requestRender();
}

/** 共同編集の知らせを出す（undefined で消す）。deck の値は textContent で出す。 */
function showSync(notice                        )       {
  S.unresolved = notice?.state === "conflict";
  mark("syncState", notice?.state ?? "idle");
  syncNotice.hidden = notice === undefined;
  if (notice === undefined) {
    syncNotice.replaceChildren();
  } else {
    const rows = notice.state !== "conflict" ? [] : notice.conflicts.map((c) => {
      const pick = (side                   , text        ) => {
        const b = make("button", { type: "button", textContent: text }, { syncPick: side });
        b.setAttribute("aria-pressed", String(c.picked === side));
        b.addEventListener("click", () => editorOptions.onPick?.(c.key, side));
        return b;
      };
      const why = c.reason === "delete-edit" ? "片方が消し、片方が変えた" : "両方が違う内容に変えた";
      const row = make("li", {}, { syncConflict: c.key });
      row.append(make("span", { textContent: `${c.label}（${why}）` }), pick("mine", "自分の版"), pick("theirs", "外の版"));
      return row;
    });
    const list = make("ul");
    list.append(...rows);
    syncNotice.replaceChildren(make("div", { textContent: notice.message }), ...(rows.length === 0 ? [] : [list]));
  }
  refreshSave();
}

/**
 * エディタを起こした後に、外から求められる口。rerender は今の deck の検証と描画を求め直す（接続口の外で、検証や描画の材料が変わったとき）。
 * autosave は自動保存の 1 回（Web 版の時計 src/web/autosave.ts が呼ぶ）。snapshot・adopt・showSync・checked は共同編集（Web 版の sync.ts）の口。
 */
                            
                   
                            
                           
                               
                                                 
                  
  

/**
 * 起こすときの口。openFigure は選んだ Ipe の図（デッキからの相対パス）を開く口で、渡したとき（Web 版）だけ図を開くボタンと「Ipe の図」のタブを出す。
 * onIdle・onSaveConflict・onPick は共同編集の口（冒頭コメント）。
 */
                                                                                                                                                              

const checked = () => {
  S.syncChecks++;
  mark("syncChecks", String(S.syncChecks));
  if (body.dataset.syncState === undefined) mark("syncState", "idle");
};

/** エディタを起こす。読み書きの相手を決めて、デッキを読み込み、最初の検証と描画を求める。読み込めなければ rerender は何もしない。 */
export async function startEditor(to               , opts                = {})                        {
  backend = to;
  editorOptions = opts;
  mark("saveKind", "saved");
  mark("panelOpen", "");
  mark("clipboard", "0");
  mark("textEditing", "0");
  const init = await backend.load();
  if (!init.ok) {
    part("message").textContent = `デッキを読めない: ${init.message}`;
    return { rerender: () => {}, autosave: async () => {}, snapshot, adopt: () => {}, showSync: () => {}, checked: () => {} };
  }
  S.history = startHistory(init.deck);
  S.saved = deck();
  S.version = init.version;
  S.theme = init.theme;
  S.assets = init.assets;
  part("deck-name").textContent = init.id;
  exportButton.hidden = backend.exportHtml === undefined;
  part('rail-tab="figures"').hidden = opts.openFigure === undefined;
  thumbs = startThumbs(part                  ("slides"), S.theme.stage.width, { pick: goSlide, move: (from, to) => slideOp(moveSlide(deck(), from, to)) });
  buildMenus();
  buildAddMenu();
  setPanel(undefined);
  new ResizeObserver(() => {
    layout();
    drawOverlay();
  }).observe(canvas);
  refreshPanels(true);
  await requestRender();
  return { rerender: () => void requestRender(), autosave, snapshot, adopt, showSync, checked };
}

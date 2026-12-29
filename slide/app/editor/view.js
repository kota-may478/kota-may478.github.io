// エディタの画面の状態（純関数。DOM に触れない）。ブラウザ（app.ts）と Node（テスト）の両方で動く。
// 値として import するのは src/model/steps.ts だけにする。型は import type で読む。
//
// 中身:
//   保存状態 saveStatus（kind と文言。優先は conflict → saving → failed → unsaved → saved）と、時刻の文言 hhmm
//   右の作業パネルの開閉 togglePanel（同じタブで閉じ、別のタブで替える）と、パネルの名前 PANEL_TITLES（表示メニューの項目・パネル上部の見出し・
//   レールのツールチップと読み上げ名の 3 か所が同じ定数を使う。page.ts も読む）
//   倍率 ZOOM_CHOICES と zoomScale（合わせるときはキャンバスに収まる倍率）。自由倍率（Ctrl+ホイールと 2 本指）の下限 zoomFloor
//   （合わせる倍率と ZOOM_MIN の小さい方。上限は ZOOM_MAX）、Ctrl+ホイールの次の倍率 wheelZoom、2 本指の間隔の比からの倍率 pinchZoom と、
//   カーソル（2 本指では中心）の下の舞台の点を保つスクロール量 anchoredScroll。グリッド線の見える段階 gridLineSteps（実倍率と unitsPerPt から）
//   選択が無いときの上下キーの移り先 stepNeighbor（次・前のステップ。スライドの境目をまたぐ。デッキの両端では動かない）
//   選択とステップの寄せ settlePosition（deck が変わった後に、スライド・ステップ・選択〔id の配列〕を範囲へ寄せる）と、
//   外の版との合流の後にスライドを id で探して保つ keepPosition
//   サムネイルの作り直しの鍵 thumbKey（接続口が返した舞台の section の HTML ＋ そのスライドのプレイヤー用データ）
import { effectiveStepCount } from "../model/steps.js";
                                                 
                                                  

// ---- 保存状態 ----

                                                                              

/**
 * 保存状態を決める材料。
 *   conflict: 409 を受けた（読み込み直すまで続く）。saving: 保存の要求が進行中。unsaved: 今の deck が最後に読んだ・保存した deck と違う。
 *   failure: 最後の保存の失敗の理由（成功したら undefined）。last: 最後に保存できた時刻（HH:MM）と、それが自動保存か（読み込み直後は undefined）。
 */
                         
                    
                                      
                       
                  
                   
                              
                                                    
  

export const CONFLICT_STATUS = "競合（409）: deck.json が外で書き換わった";
export const UNRESOLVED_STATUS = "コンフリクト: 外の変更と同じところを変えている。どちらの版を採るか選ぶ";

/** 保存状態の kind と、上部に出す文言。failed は理由を文言で出す（アイコンだけにしない）。 */
export function saveStatus(f           )                                   {
  if (f.conflict) return { kind: "conflict", text: CONFLICT_STATUS };
  if (f.unresolved === true) return { kind: "conflict", text: UNRESOLVED_STATUS };
  if (f.saving) return { kind: "saving", text: "保存中…" };
  if (f.unsaved && f.failure !== undefined) return { kind: "failed", text: `保存できなかった: ${f.failure}` };
  if (f.unsaved) return { kind: "unsaved", text: "未保存" };
  if (f.last === undefined) return { kind: "saved", text: "保存済み" };
  return { kind: "saved", text: `${f.last.auto ? "自動保存済み" : "保存済み"} ${f.last.time}` };
}

export function saveFailureMessage(status        , text        )         {
  return `保存できなかった（${status}）: ${text.trim()}`;
}

/** 時刻の文言（HH:MM、手元の時刻）。 */
export function hhmm(d      )         {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ---- 右の作業パネル ----

                                                                        
export const PANEL_TABS                      = ["format", "elements", "figures", "violations"];
/** パネルの名前。表示メニューの項目、パネル上部の見出し、レールのツールチップと読み上げ名に、この字をそのまま出す（付け足しをしない）。 */
export const PANEL_TITLES                                     = { format: "書式パネル", elements: "要素パネル", figures: "Ipeパネル", violations: "違反（L1・L2）パネル" };

/** レールのタブを押したときの、次に開いているタブ（undefined は閉じる）。同じタブなら閉じ、別のタブならそのタブを開く。 */
export function togglePanel(open                      , tab          )                       {
  return open === tab ? undefined : tab;
}

// ---- 倍率 ----

/** メニューの倍率の選び方（合わせると、離散の百分率）。 */
                                                           
/** 倍率の選び方。メニューの選び方か、Ctrl+ホイールか 2 本指で決めた自由倍率（scale は実倍率）。 */
                                                      
export const ZOOM_CHOICES                        = ["fit", 50, 75, 100, 150, 200];
/** 合わせるときに、キャンバスの縁に残す余白（px、片側）。 */
export const FIT_MARGIN = 24;
/** 自由倍率の下限の既定と上限（25% と 400%）。下限は合わせる倍率がこれより小さければその倍率まで下がる（zoomFloor）。 */
export const ZOOM_MIN = 0.25;
export const ZOOM_MAX = 4;
/** 2 本指の間隔として使える最小（px）。始めの間隔がこれ未満なら比を取らない（倍率を変えない）。 */
export const PINCH_MIN_DIST = 1;
/** ホイールの量（px）1 あたりの、倍率の対数の変わり方。ホイールの 1 刻み（100px）で約 1.22 倍（e^0.2）。 */
export const WHEEL_RATE = 0.002;

/** 倍率。fit はキャンバス（余白を除く）に舞台が収まる倍率、百分率はその値、自由倍率はその実倍率。0 以下になるときは 1。 */
export function zoomScale(mode          , canvas                          , stage                          )         {
  if (typeof mode === "object") return mode.scale;
  if (mode !== "fit") return mode / 100;
  const s = Math.min((canvas.w - 2 * FIT_MARGIN) / stage.w, (canvas.h - 2 * FIT_MARGIN) / stage.h);
  return s > 0 ? s : 1;
}

/** 倍率の選び方の目印（body[data-zoom-mode]）。自由倍率は custom。 */
export const zoomModeName = (mode          )         => (typeof mode === "object" ? "custom" : String(mode));

/**
 * 自由倍率の下限。fit は合わせる倍率（zoomScale("fit", …)）で、それと ZOOM_MIN の小さい方（スマホ幅で合わせた状態から動かしても
 * 25% へ跳ばず、合わせるより小さくはならない）。fit が有限の正の数でなければ ZOOM_MIN。
 */
export function zoomFloor(fit        )         {
  return Number.isFinite(fit) && fit > 0 ? Math.min(ZOOM_MIN, fit) : ZOOM_MIN;
}

const clampZoom = (scale        , floor        ) => Math.min(ZOOM_MAX, Math.max(floor, scale));

/** Ctrl+ホイールの次の倍率。deltaY（px。正は縮小）に応じて掛け算で滑らかに変え、floor（既定は ZOOM_MIN）〜ZOOM_MAX に収める。 */
export function wheelZoom(scale        , deltaY        , floor = ZOOM_MIN)         {
  return clampZoom(scale * Math.exp(-deltaY * WHEEL_RATE), floor);
}

/**
 * 2 本指の倍率。始めた時点の倍率 startScale に、始めの間隔 startDist に対する今の間隔 dist の比を掛け、floor〜ZOOM_MAX に収める
 * （増分を掛け重ねないので、同じ間隔に戻せば同じ倍率に戻る）。startDist が有限でないか PINCH_MIN_DIST 未満、dist が有限でないか負なら、
 * 比を取らずに startScale を範囲に収めた値。dist が 0 なら比 0 として floor。
 */
export function pinchZoom(startScale        , startDist        , dist        , floor        )         {
  if (!Number.isFinite(startDist) || startDist < PINCH_MIN_DIST || !Number.isFinite(dist) || dist < 0) return clampZoom(startScale, floor);
  return clampZoom(startScale * (dist / startDist), floor);
}

/**
 * 倍率を before から after に変えたとき、カーソル（2 本指では中心）の下の舞台の点を動かさないスクロール量（1 つの軸）。
 * scroll は今のスクロール量、cursor はキャンバスの左上からのカーソルの位置、offsetBefore / offsetAfter は変える前と後の
 * 舞台の箱の置き位置（スクロールする中身の左上から）。範囲の外への寄せはブラウザに任せる。
 */
export function anchoredScroll(scroll        , cursor        , offsetBefore        , offsetAfter        , before        , after        )         {
  const point = (scroll + cursor - offsetBefore) / before;
  return offsetAfter + point * after - cursor;
}

/**
 * グリッド線の段階（間隔 pt と、その線を足す画面上の間隔の下限 CSS px）。太い順。50 pt は常に出す（下限 0）。
 * 10 pt は画面上 6px 以上、5 pt は 10px 以上、1 pt は 4px 以上で足す（線が詰まって地を塗りつぶさない間だけ）。
 */
export const GRID_LINE_STEPS                                           = [
  { pt: 50, minPx: 0 }, { pt: 10, minPx: 6 }, { pt: 5, minPx: 10 }, { pt: 1, minPx: 4 },
];

/**
 * 実倍率 scale のときに見せるグリッド線の間隔（pt。太い順）。画面上の間隔は「間隔(pt) × unitsPerPt × scale」CSS px で、
 * それが段階の下限以上の間隔だけを返す（ちょうど下限なら出す）。見える線だけの話で、吸着と検証の 1 pt は倍率によらない。
 */
export function gridLineSteps(scale        , unitsPerPt        )           {
  return GRID_LINE_STEPS.filter((s) => s.pt * unitsPerPt * scale >= s.minPx).map((s) => s.pt);
}

/** 倍率の表示（百分率、整数）。 */
export const zoomLabel = (scale        )         => `${Math.round(scale * 100)}%`;

// ---- 選択とステップ ----

/** 表示中のスライドとステップと、選んでいる要素の id（複数選択。選んだ順）。 */
                                                                                    

/**
 * deck が変わった後の位置の寄せ（commit・Undo・Redo の共通の通り道でかける）。
 *   スライドは 0 .. slides.length-1 へ、ステップは 0 .. 実効の stepCount-1 へ寄せる。選択はそのスライドに無い id だけを外す。
 * 変わらなければ同じオブジェクトを返す。
 */
export function settlePosition(deck         , pos          )           {
  const slide = Math.max(0, Math.min(pos.slide, deck.slides.length - 1));
  const raw = deck.slides[slide];
  const count = raw === undefined ? 1 : effectiveStepCount(raw.stepCount, raw.elements);
  const step = Math.max(0, Math.min(pos.step, count - 1));
  const kept = pos.selected.filter((id) => raw?.elements.some((e) => e.id === id) === true);
  const selected = kept.length === pos.selected.length ? pos.selected : kept;
  return slide === pos.slide && step === pos.step && selected === pos.selected ? pos : { slide, step, selected };
}

/**
 * 選択が無いときの上下キーの移り先（Google スライドと同じ流儀）。dir が 1 なら次のステップ、最後のステップなら次のスライドのステップ 0。
 * -1 なら前のステップ、ステップ 0 なら前のスライドの最後のステップ。デッキの最初と最後では同じ位置を返す（動かない）。
 * ステップの数は settlePosition と同じ実効の stepCount。
 */
export function stepNeighbor(deck         , at                                 , dir        )                                  {
  const count = (i        ) => {
    const raw = deck.slides[i];
    return raw === undefined ? 1 : effectiveStepCount(raw.stepCount, raw.elements);
  };
  const step = at.step + dir;
  if (step >= 0 && step < count(at.slide)) return { slide: at.slide, step };
  const slide = at.slide + dir;
  if (slide < 0 || slide >= deck.slides.length) return at;
  return { slide, step: dir === 1 ? 0 : count(slide) - 1 };
}

/**
 * 外の版との合流の後の位置。表示中のスライドを id で探し（並びが変わっても同じスライドを保つ）、見つからなければ同じ番号のまま、
 * どちらも settlePosition で範囲へ寄せる。slideId は合流の前に表示していたスライドの id。
 */
export function keepPosition(deck         , pos          , slideId                    )           {
  const found = slideId === undefined ? -1 : deck.slides.findIndex((s) => s.id === slideId);
  return settlePosition(deck, found < 0 || found === pos.slide ? pos : { ...pos, slide: found });
}

// ---- サムネイル ----

/**
 * サムネイルの作り直しの鍵。sectionHtml は接続口が返した舞台の HTML から取った、そのスライドの section の HTML
 * （生きた DOM からは取らない。hidden の付け外しと applyStaticStep が当たるため）。pslide はそのスライドのプレイヤー用データ
 * （section の HTML に無い disappearAt や states も最終ステップの見え方を決めるので、鍵に入れる）。
 */
export function thumbKey(sectionHtml        , pslide                    )         {
  return `${sectionHtml}\n${JSON.stringify(pslide ?? null)}`;
}

// エディタの画面の状態（純関数。DOM に触れない）。ブラウザ（app.ts）と Node（テスト）の両方で動く。
// 値として import するのは src/model/steps.ts だけにする。型は import type で読む。
//
// 中身:
//   保存状態 saveStatus（kind と文言。優先は conflict → saving → failed → unsaved → saved）と、時刻の文言 hhmm
//   右の作業パネルの開閉 togglePanel（同じタブで閉じ、別のタブで替える）
//   倍率 ZOOM_CHOICES と zoomScale（合わせるときはキャンバスに収まる倍率）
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

/** 時刻の文言（HH:MM、手元の時刻）。 */
export function hhmm(d      )         {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

// ---- 右の作業パネル ----

                                                                        
export const PANEL_TABS                      = ["format", "elements", "figures", "violations"];

/** レールのタブを押したときの、次に開いているタブ（undefined は閉じる）。同じタブなら閉じ、別のタブならそのタブを開く。 */
export function togglePanel(open                      , tab          )                       {
  return open === tab ? undefined : tab;
}

// ---- 倍率 ----

                                                         
export const ZOOM_CHOICES                      = ["fit", 50, 75, 100, 150, 200];
/** 合わせるときに、キャンバスの縁に残す余白（px、片側）。 */
export const FIT_MARGIN = 24;

/** 倍率。fit はキャンバス（余白を除く）に舞台が収まる倍率、ほかは百分率。0 以下になるときは 1。 */
export function zoomScale(mode          , canvas                          , stage                          )         {
  if (mode !== "fit") return mode / 100;
  const s = Math.min((canvas.w - 2 * FIT_MARGIN) / stage.w, (canvas.h - 2 * FIT_MARGIN) / stage.h);
  return s > 0 ? s : 1;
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

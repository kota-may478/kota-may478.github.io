// 素材のアップロードの画面（Web 版だけ。接続口に uploadAsset があるときだけ app.ts が開く）。1 回に 1 ファイルを扱う。
// ファイルを選ぶと、元の名前と置く名前、大きさ、上限 20 MiB、動画の目安（1 本 5 MB、assets/ の動画の合計 20 MB と今の合計）を出す。
// 断る理由（src/web/asset-upload.ts の uploadPlan、同名、壊れたファイル）があればその場で出し、「アップロード」を押せなくする。
// 壊れたファイルの確認: 画像はブラウザで復号できるか（img の load）、動画は metadata を読めるか（video の loadedmetadata。
// 時間切れは読めない扱い）を、上げる前に確かめる。
// 目安を超えた動画には別の確認を挟まない。注意の色で「目安を超えている」と出し、「アップロード」を押すことを確認とする。
// 上げた後は要素を自動で足さない（app.ts が、上げたファイルをその種類の選択肢で選んだ状態にする）。
// 画面が出ている間は、焦点が画面の外にあっても、app.ts の文書全体の keydown がエディタのキー操作を一切扱わない（未保存の確認の層と
// 同じ扱い）。画面の中のキーはここで止め（stopPropagation）、Esc で閉じる（上げている間は閉じない）。
// 目印: [data-upload-dialog]（画面。data-upload-state に idle / checking / ready / refused / uploading / done / failed）、
// [data-upload-file]（ファイルの欄）、[data-upload-info]（名前と大きさ）、[data-upload-guide]（目安。超えたら data-over="1"）、
// [data-upload-reason]（断る理由と失敗の文言）、[data-upload-go]（アップロード）、[data-upload-close]（閉じる）
import { formatBytes, UPLOAD_MAX_BYTES, uploadPlan, VIDEO_GUIDE_FILE_BYTES, VIDEO_GUIDE_TOTAL_BYTES } from "../web/asset-upload.js";
                                                 

                                   
                 
                    
                                        
                              
                               
                       
                               
                                                                           
                        
                                                 
             
                 
  

/** metadata か復号を待つ上限（ms）。 */
const PROBE_TIMEOUT_MS = 10_000;

/** ブラウザで読めるか（画像は復号、動画は metadata）。読めなければ理由。 */
function probe(doc          , file      , kind                   )                              {
  const url = URL.createObjectURL(file);
  return new Promise                    ((resolve) => {
    let settled = false;
    const finish = (reason                    ) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(reason);
    };
    setTimeout(() => finish(kind === "image" ? "画像として読めない（時間切れ）" : "動画の情報（metadata）を読めない（時間切れ）"), PROBE_TIMEOUT_MS);
    if (kind === "image") {
      const img = doc.createElement("img");
      img.addEventListener("load", () => finish(img.naturalWidth > 0 && img.naturalHeight > 0 ? undefined : "画像の大きさが 0"));
      img.addEventListener("error", () => finish("画像として読めない（壊れているか、形式と中身が違う）"));
      img.src = url;
    } else {
      const video = doc.createElement("video");
      video.preload = "metadata";
      video.muted = true;
      video.addEventListener("loadedmetadata", () => finish(undefined));
      video.addEventListener("error", () => finish("動画の情報（metadata）を読めない（壊れているか、形式と中身が違う）"));
      video.src = url;
    }
  });
}

export function openUploadDialog(opts                     )                    {
  const doc = opts.host.ownerDocument;
  const make =                                        (tag   , props                          = {}, data                         = {})                           => {
    const el = doc.createElement(tag);
    Object.assign(el, props);
    Object.assign(el.dataset, data);
    return el;
  };
  const dialog = make("div", { className: "ed-upload" }, { uploadDialog: "", uploadState: "idle" });
  dialog.setAttribute("role", "dialog");
  dialog.setAttribute("aria-label", "素材をアップロード");
  const title = make("div", { className: "ed-head", textContent: "素材をアップロード（このデッキの assets/ に置く）" });
  const input = make("input", { type: "file", accept: ".png,.jpg,.jpeg,.webp,.mp4,.webm" }, { uploadFile: "" });
  const info = make("div", { className: "ed-upload-info" }, { uploadInfo: "" });
  const guide = make("div", { className: "ed-upload-guide" }, { uploadGuide: "" });
  const reason = make("div", { className: "ed-upload-reason" }, { uploadReason: "" });
  const go = make("button", { type: "button", textContent: "アップロード", disabled: true }, { uploadGo: "" });
  const close = make("button", { type: "button", textContent: "閉じる" }, { uploadClose: "" });
  const actions = make("div", { className: "ed-element-actions" });
  actions.append(go, close);
  const note = make("div", { className: "ed-reason", textContent: `上限は 1 ファイル 20 MiB（${UPLOAD_MAX_BYTES} バイト）。同じ名前のファイルは上書きしない。上げた素材は deck.json の保存とは別のコミットになる。` });
  dialog.append(title, input, info, guide, reason, actions, note);

  let file                  ;
  let busy = false;
  const state = (s        ) => (dialog.dataset.uploadState = s);
  const refuse = (why        ) => {
    reason.textContent = why;
    go.disabled = true;
    state("refused");
  };

  input.addEventListener("change", async () => {
    file = input.files?.[0];
    reason.textContent = "";
    guide.textContent = "";
    delete guide.dataset.over;
    go.disabled = true;
    if (file === undefined) return state("idle");
    const chosen = file;
    const plan = uploadPlan(chosen.name, chosen.size);
    info.textContent = `元の名前: ${chosen.name} ／ 置く名前: ${plan.ok ? plan.path : "—"} ／ 大きさ: ${formatBytes(chosen.size)}（上限 20 MiB）`;
    if (!plan.ok) return refuse(plan.reason);
    if (opts.assets().includes(plan.path)) return refuse(`同じ名前のファイルが既にある: ${plan.path}（上書きしない。名前を変えて上げる）`);
    if (plan.kind === "video") {
      const total = opts.videoBytes() + chosen.size;
      const over = chosen.size > VIDEO_GUIDE_FILE_BYTES || total > VIDEO_GUIDE_TOTAL_BYTES;
      guide.textContent = `動画の目安: 1 本 5 MB 以下（この動画 ${formatBytes(chosen.size)}）、assets/ の動画の合計 20 MB 以下（上げた後 ${formatBytes(total)}）。` +
        (over ? "目安を超えている（違反にはならず、検証も保存も止めない。発表用 HTML が重くなる）。このまま上げるなら「アップロード」を押す。" : "");
      if (over) guide.dataset.over = "1";
    }
    state("checking");
    const broken = await probe(doc, chosen, plan.kind);
    if (file !== chosen) return;
    if (broken !== undefined) return refuse(broken);
    go.disabled = false;
    state("ready");
  });

  go.addEventListener("click", async () => {
    const chosen = file;
    if (chosen === undefined || busy) return;
    busy = true;
    go.disabled = true;
    input.disabled = true;
    state("uploading");
    reason.textContent = "アップロード中…";
    const result = await opts.upload({ name: chosen.name, bytes: new Uint8Array(await chosen.arrayBuffer()) });
    busy = false;
    input.disabled = false;
    if (result.ok) {
      reason.textContent = `アップロード完了: ${result.path}`;
      state("done");
      opts.uploaded(result.path, result.assets);
    } else {
      reason.textContent = result.reason;
      state("failed");
      go.disabled = false;
    }
  });

  const shut = () => {
    if (busy) return;
    dialog.remove();
    opts.closed();
  };
  close.addEventListener("click", shut);
  dialog.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") shut();
  });
  opts.host.append(dialog);
  input.focus();
  return { close: shut };
}

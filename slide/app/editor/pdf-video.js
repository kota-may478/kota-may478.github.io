// PDF の出力の動画の段（ブラウザ用。node: の import を持たない）。測る層（print.ts）の、最終ステップで見えている動画要素に静止画を置き、
// 含める出力のときは動画のバイト列を読む。新しい描画経路は作らない: 静止画は data URL の <img> として .video-print の最初の子に入れ、
// 測る段（pdf-measure.ts の <img> の一般の扱い）と描く段（pdf-draw.ts の image）がそのまま描く。組み方は page.ts の PRINT_CSS
// （縦に並べ、静止画が残りの高さを取って contain で収まり、ファイル名の行と下の枠線が下端の帯になる）。
// 静止画は、出力のために新しく作る文書につながない <video>（muted・playsInline・preload="auto"）で取る。舞台の <video> には触らない。
// 待ちは出来事（loadedmetadata・seeked と送った位置の絵が出たこと（requestVideoFrameCallback）・loadeddata・error）で行い、1 件の上限は POSTER_LIMIT_MS。送る位置は pdf-list.ts の posterVerdict。
// 同じ src の動画は、静止画を取るのもバイト列を読むのも 1 回だけ。取れない動画は、その src を使う見えている要素の全部を名指しして断る
// （その動画だけ枠に落とす逃げ道は無い。含めない出力でも同じ）。読み込み用の <video> は、成功でも失敗でも例外でも放す。
                                                 
import { attachmentNames, fitBox, POSTER_LIMIT_MS, posterBandRefusal, posterRefusal, posterSize, posterVerdict, uniqueRefusals, videoArea, videoMime } from "./pdf-list.js";
                                                                         

/** 静止画を置いた結果。urls は deck の src → 層の <video> の src（data URI。含める出力のときに読む）。 */
                                                                                                                          
/** 動画のバイト列を読んだ結果（src → 埋め込む動画）。 */
                                                                                                       

/** 静止画を置く 1 要素（slide は 1 始まり、frame は要素の箱、img は足した静止画）。 */
                                                                                                                                               

/** node から .stage の手前までの opacity の積が 0 より大きく、node が表示されて visibility が visible か。 */
function shown(node             , stage             )          {
  const cs = getComputedStyle(node);
  if (cs.display === "none" || cs.visibility !== "visible") return false;
  let o = 1;
  for (let n                 = node; n !== null && n !== stage; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
  return o > 0;
}

/** 要素の矩形（.stage の左上からの units）。 */
const relTo = (r         , stage             )      => {
  const o = stage.getBoundingClientRect();
  return { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
};

/**
 * 層の各ページの、最終ステップで見えている動画要素に静止画を置く。deck は押した時点の deck（要素の src を id で引く）。
 * 層の <video>（舞台の複製）は src を読んでから全部外す。alive が false を返したら（デッキを閉じた・開き直した）、何も返さずにやめる。
 */
export async function addPosters(layer             , deck         , alive               )                               {
  const targets           = [];
  const urls = new Map                ();
  for (const page of layer.querySelectorAll             ("[data-print-page]")) {
    const i = Number(page.dataset.printPage);
    const stage = page.querySelector             (":scope > .stage");
    if (stage === null) continue;
    for (const raw of deck.slides[i]?.elements ?? []) {
      if (raw.kind !== "video") continue;
      const box = stage.querySelector             (`:scope > .slide > .el[data-pdf-element="${CSS.escape(raw.id)}"]`);
      const video = box?.querySelector                  (":scope > video");
      const print = box?.querySelector             (":scope > .video-print");
      if (box === null || box === undefined || video === null || video === undefined || print === null || print === undefined) continue;
      const url = video.getAttribute("src") ?? "";
      if (!shown(box, stage)) continue;
      if (!urls.has(raw.src)) urls.set(raw.src, url);
      const img = Object.assign(layer.ownerDocument.createElement("img"), { alt: "" });
      print.prepend(img);
      targets.push({ slide: i + 1, element: raw.id, src: raw.src, stage, box, print, img });
    }
  }
  for (const video of layer.querySelectorAll("video")) video.remove();

  // 組んだ箱を測る（静止画の <img> の箱は CSS だけで決まり、絵の寸法によらない）。帯に収まらない小さい箱は名指しで断る。
  const refusals               = [];
  const placed = new Map             ();
  const videos             = [];
  for (const t of targets) {
    const frame = relTo(t.box.getBoundingClientRect(), t.stage);
    const poster = relTo(t.img.getBoundingClientRect(), t.stage);
    const range = t.img.ownerDocument.createRange();
    range.selectNodeContents(t.print);
    range.setStartAfter(t.img);
    const label = relTo(range.getBoundingClientRect(), t.stage);
    const why = posterBandRefusal(frame, poster, label, parseFloat(getComputedStyle(t.print).borderBottomWidth) || 0);
    if (why !== undefined) refusals.push({ slide: t.slide, element: t.element, what: why });
    placed.set(t, poster);
    videos.push({ slide: t.slide, element: t.element, src: t.src, area: videoArea(frame, poster.y + poster.h) });
  }
  if (refusals.length > 0) return { ok: false, refusals: uniqueRefusals(refusals) };

  // src ごとに 1 回だけ静止画を取り、その src の要素の全部に同じ data URL の文字列を置く（測る段が読むバイト列も src ごとに 1 つ）。
  for (const [src, url] of urls) {
    const mine = targets.filter((t) => t.src === src);
    const got = await grabPoster(url, (w, h) => posterSize(w, h, mine.map((t) => fitBox(placed.get(t) , w, h, "contain").w)));
    if (!alive()) return undefined;
    if (typeof got !== "string") {
      refusals.push(...mine.map((t) => ({ slide: t.slide, element: t.element, what: got.what })));
      continue;
    }
    for (const t of mine) t.img.src = got;
  }
  return refusals.length > 0 ? { ok: false, refusals: uniqueRefusals(refusals) } : { ok: true, videos, urls };
}

/**
 * 動画 1 本の静止画を取って PNG の data URL にする（取れなければ断りの文言）。size は動画の実寸から静止画の画素の寸法を決める。
 * 送る位置は posterVerdict。全体の上限は POSTER_LIMIT_MS で、超えたら断る。読み込み用の <video> は必ず放す。
 */
async function grabPoster(url        , size                                                    )                                     {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  let timer                                           ;
  const timeout = new Promise           ((resolve) => (timer = setTimeout(() => resolve("timeout"), POSTER_LIMIT_MS)));
  const next = (names          ) => Promise.race([new Promise        ((resolve) => {
    const on = (e       ) => {
      for (const n of names) video.removeEventListener(n, on);
      resolve(e.type);
    };
    for (const n of names) video.addEventListener(n, on);
  }), timeout]);
  const failed = (got        )                   => ({
    what: posterRefusal(got === "timeout" ? `${POSTER_LIMIT_MS / 1000} 秒待っても読めない` : `動画を読めない・復号できない: MediaError ${video.error?.code ?? "?"}`),
  });
  try {
    const meta = next(["loadedmetadata", "error"]);
    video.src = url;
    const m = await meta;
    if (m !== "loadedmetadata") return failed(m);
    const verdict = posterVerdict(video.videoWidth, video.videoHeight, video.duration);
    if (verdict.do === "refuse") return { what: verdict.what };
    if (verdict.do === "seek") {
      // seeked の時点では、送った位置の絵がまだ出ていないことがある（Chrome では seeked の数 ms 後に出る）。その間に drawImage すると
      // 何も描かれず、静止画が黒くなる。絵が出たことを requestVideoFrameCallback で待つ。止まった動画は送った後に絵を 1 回しか出さないので、送る前に頼む。
      const shown = Promise.race([new Promise         ((resolve) => video.requestVideoFrameCallback(() => resolve("shown"))), timeout]);
      const seeked = next(["seeked", "error"]);
      video.currentTime = verdict.at;
      const s = await seeked;
      if (s !== "seeked") return failed(s);
      const f = await shown;
      if (f !== "shown") return failed(f);
    } else if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      const d = await next(["loadeddata", "error"]);
      if (d !== "loadeddata") return failed(d);
    }
    const { w, h } = size(video.videoWidth, video.videoHeight);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (ctx === null) return { what: posterRefusal("絵にできない") };
    ctx.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL("image/png");
  } catch {
    return { what: posterRefusal("絵にできない") };
  } finally {
    clearTimeout(timer);
    video.removeAttribute("src");
    video.load();
  }
}

/**
 * 含める出力の動画のバイト列を読む（src ごとに 1 回だけ、元のまま）。名前は attachmentNames、MIME は videoMime。
 * 読めない（HTTP の状態が ok でない）src は、その src の要素の全部を名指しして断る。alive が false を返したら undefined。
 */
export async function readVideos(videos                     , urls                             , alive               )                             {
  const names = attachmentNames(videos.map((v) => v.src));
  const media = new Map                  ();
  const refusals               = [];
  const refuse = (src        , what        ) => refusals.push(...videos.filter((v) => v.src === src).map((v) => ({ slide: v.slide, element: v.element, what })));
  for (const [src, name] of names) {
    const mime = videoMime(src);
    if (mime === undefined) {
      refuse(src, "動画の形が mp4 でも webm でもない");
      continue;
    }
    const res = await fetch(urls.get(src) );
    if (!alive()) return undefined;
    if (!res.ok) {
      refuse(src, `動画を読めない（HTTP ${res.status}）`);
      continue;
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!alive()) return undefined;
    media.set(src, { name, mime, bytes });
  }
  return refusals.length > 0 ? { ok: false, refusals: uniqueRefusals(refusals) } : { ok: true, media };
}

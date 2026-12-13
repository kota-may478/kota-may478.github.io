// 素材のアップロード（Web 版）の決まり。純関数で、DOM にも GitHub にも触らない。画面（src/editor/upload-dialog.ts）と
// 接続口（src/web/backend.ts）の両方が同じ関数で判定する（画面で通った名前を、接続口がもう一度同じ決まりで確かめる）。
//   置き先: そのデッキの assets/ の直下だけ（下位フォルダを作らない。全デッキ共通の置き場は無い）。
//   形式: 写真 .png・.jpg（.jpeg は .jpg に寄せる）・.webp、動画 .mp4・.webm。.ipe・.svg・.heic などは受けない。
//   名前: 元の名前を基本とし、Unicode を NFC に寄せ（macOS の NFD の名前を同じ見た目の別名にしない）、拡張子を小文字にする
//         （.JPG や .MP4 のままでは、検証と素材の選択肢の両方で使えないため）。日本語の名前も通る。
//   断る名前: /、\、NUL、..、絶対パス、先頭のドット、空の名前、対応外の拡張子。
//   大きさ: 1 ファイル 20 MiB（UPLOAD_MAX_BYTES）を超えたら断る。これはアップロードの門で、L2 の違反ではない
//          （リポジトリに既にある大きいファイルは今までどおり読める）。動画の目安（1 本 5 MB、デッキの合計 20 MB）は表示だけで止めない。
// 失敗の文言（uploadFailure）は状態コードだけから作り、鍵も応答の本文も入れない。

/** アップロードの門（1 ファイルの上限、バイト）。 */
export const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;
/** 動画の大きさの目安（impl17。超えても違反にせず止めない）。1 本と、デッキの動画の合計（バイト）。 */
export const VIDEO_GUIDE_FILE_BYTES = 5_000_000;
export const VIDEO_GUIDE_TOTAL_BYTES = 20_000_000;

/** 受ける拡張子（小文字）→ 置くときの拡張子と種類。 */
const ACCEPTED                                                                     = {
  ".png": { ext: ".png", kind: "image" },
  ".jpg": { ext: ".jpg", kind: "image" },
  ".jpeg": { ext: ".jpg", kind: "image" },
  ".webp": { ext: ".webp", kind: "image" },
  ".mp4": { ext: ".mp4", kind: "video" },
  ".webm": { ext: ".webm", kind: "video" },
};

/** 画面に出す、受ける形式の一覧。 */
export const ACCEPTED_LABEL = ".png・.jpg（.jpeg）・.webp の写真と、.mp4・.webm の動画";

/** 置く計画。name は置く名前、path はデッキからの相対パス（assets/<name>）。 */
                                                                                                                           

/** 元のファイル名 original と大きさ size（バイト）から、置く名前を決める。断るなら理由。 */
export function uploadPlan(original        , size        )             {
  const name = original.normalize("NFC");
  if (name.trim() === "") return { ok: false, reason: "ファイル名が空" };
  if (/[/\\\0]/.test(name)) return { ok: false, reason: "ファイル名にパスの区切り（/ か \\）か NUL がある（assets/ の直下にだけ置く）" };
  if (name.includes("..")) return { ok: false, reason: "ファイル名に .. がある" };
  if (name.startsWith(".")) return { ok: false, reason: "ファイル名がドットで始まる" };
  if (/^[A-Za-z]:/.test(name)) return { ok: false, reason: "ファイル名が絶対パス" };
  const dot = name.lastIndexOf(".");
  const ext = dot < 0 ? "" : name.slice(dot).toLowerCase();
  const accepted = Object.hasOwn(ACCEPTED, ext) ? ACCEPTED[ext] : undefined;
  if (accepted === undefined) return { ok: false, reason: `対応していない形式（${ext === "" ? "拡張子なし" : ext}）。受けるのは ${ACCEPTED_LABEL}` };
  if (size > UPLOAD_MAX_BYTES) return { ok: false, reason: `ファイルが ${formatBytes(size)}で、上限 20 MiB（${UPLOAD_MAX_BYTES} バイト）を超える` };
  const placed = name.slice(0, dot) + accepted.ext;
  return { ok: true, name: placed, path: `assets/${placed}`, kind: accepted.kind };
}

/** バイト数の表示（1000 未満はバイト、100 万未満は KB の小数 1 桁、それより上は MB と MiB の小数 1 桁）。 */
export function formatBytes(n        )         {
  if (n < 1000) return `${n} バイト`;
  if (n < 1_000_000) return `${(n / 1000).toFixed(1)} KB`;
  return `${(n / 1_000_000).toFixed(1)} MB（${(n / 1024 / 1024).toFixed(1)} MiB）`;
}

/**
 * アップロードの失敗の文言。status は GitHub の状態コード、"network" は届かなかった（通信の失敗）。
 * 鍵と応答の本文は入れない。
 */
export function uploadFailure(status                    )         {
  if (status === "network") return "アップロードできなかった: GitHub に届かない（通信の失敗。もう一度試す）";
  if (status === 401) return "アップロードできなかった: GitHub が鍵を受け付けない（401。鍵を入れ直す）";
  if (status === 403) return "アップロードできなかった: GitHub が書き込みを許さない（403。鍵の権限か、回数の上限）";
  if (status === 409) return "アップロードできなかった: GitHub のブランチが先に進んだ（409。少し待ってもう一度試す）";
  if (status === 422) return "アップロードできなかった: 同じ名前のファイルが既にあるか、GitHub が内容を受け付けない（422。名前を変えて試す）";
  return `アップロードできなかった: GitHub が断った（${status}）`;
}

/** 同じ名前のファイルが既にあるときの文言。 */
export function duplicateReason(path        )         {
  return `同じ名前のファイルが既にある: ${path}（上書きしない。名前を変えて上げる）`;
}

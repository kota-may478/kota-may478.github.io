// エディタの検証と描画の共通部分（「L1・L2 の検証 → 舞台の描画 → プレイヤー用データ」）。
// 手元版のサーバー（server.ts）と Web 版の接続口（src/web/backend.ts）が共有する（描画を二重に実装しない）。
// ipe は Ipe の図を画像にする関数で、手元版は変換の結果を使い回す関数を渡す。Web 版は、図の絵が ready なら実物の絵を、
// 準備中・失敗・絵が無いときは理由の分かる枠（src/web/placeholder.ts）を渡す。
import { existsSync, readFileSync } from "../web/shim/fs.js";
import { resolve } from "../web/shim/path.js";
                                                
import { ipeExtent } from "../validate/ipe-extent.js";
import { playerData, renderStage } from "../render/html.js";
import { validateDeckJson } from "../validate/deck.js";
import { formatViolation,                } from "../validate/report.js";
                                                                 

/** assets/ の下で、要素追加の選択肢にするファイルの拡張子（図、画像、動画）。 */
const ASSET_EXTENSIONS = [".ipe", ".svg", ".png", ".jpg", ".webp", ".mp4", ".webm"];

/**
 * デッキからの相対パス（/ 区切り）が、要素追加の選択肢にするファイル（assets/ の下の図と画像と動画）か。
 * 拡張子は大文字小文字を区別する（スキーマが小文字の拡張子だけを受けるので、大文字の .IPE などは選択肢に出さない）。
 */
export function isAssetChoice(rel        )          {
  return rel.startsWith("assets/") && ASSET_EXTENSIONS.some((x) => rel.endsWith(x));
}

export const withText = (vs                      )                 => vs.map((v) => ({ ...v, text: formatViolation(v) }));

/**
 * assets の .ipe のうち実寸を測れた図の、実寸の大きさ（units = 点の外形の pt × unitsPerPt）。assets はデッキからの相対パスの一覧で、
 * 読むのは今のファイル（手元版はディスク、Web 版はメモリ上の置き場）。gridPt は図の点のグリッド（テーマの grid.ipeGridPt）。
 * 読めない・測れない図と、点がグリッドに乗らない図は入れない。外形が偶数 pt でない図は入れる（追加と「実寸に戻す」が名指しで断る）。
 */
export function ipeSizes(dir        , assets                   , unitsPerPt        , gridPt        )                                           {
  const out                                           = {};
  for (const rel of assets) {
    if (!rel.endsWith(".ipe") || !existsSync(resolve(dir, rel))) continue;
    const extent = ipeExtent(readFileSync(resolve(dir, rel), "utf8"), gridPt);
    if (extent.kind === "size") out[rel] = { w: extent.w * unitsPerPt, h: extent.h * unitsPerPt };
  }
  return out;
}

/**
 * json を検証し、L1 に通れば舞台とプレイヤー用データを描く。dir はデッキのフォルダ、deckPath は deck.json のパス。
 * assets（素材の一覧）を渡せば、その .ipe の実寸（ipeSizes）も付ける。
 */
export function renderForEditor(json         , dir        , deckPath        , ipe                              , assets                    )                 {
  const { violations, deck } = validateDeckJson(json, dir, deckPath);
  if (deck === undefined) return { violations: withText(violations) };
  const sizes = assets === undefined ? {} : { ipeSizes: ipeSizes(dir, assets, deck.theme.stage.unitsPerPt, deck.theme.grid.ipeGridPt) };
  try {
    return { violations: withText(violations), stage: renderStage(deck, ipe).slides, data: playerData(deck), ...sizes };
  } catch (e) {
    return { violations: withText(violations), error: `描画できない: ${(e         ).message.split("\n")[0]}`, ...sizes };
  }
}

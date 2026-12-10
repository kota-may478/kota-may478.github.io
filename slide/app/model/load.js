// デッキのフォルダと theme の読み込み（ファイルの境界）。
// ここでは読めるかどうかだけを見る。形の検査は L1（src/validate/l1.ts）が行う。
import { readFileSync, statSync } from "../web/shim/fs.js";
import { dirname, isAbsolute, join, resolve } from "../web/shim/path.js";

/** 使い方の誤りや読めない入力。CLI は終了コード 2 にする。 */
export class InputError extends Error {}

export function readJson(path        )          {
  let text        ;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new InputError(`読めない: ${path}`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new InputError(`JSON として読めない: ${path}: ${(e         ).message}`);
  }
}

                                                                         

export function loadDeckInput(deckDir        )            {
  const dir = resolve(deckDir);
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new InputError(`デッキのフォルダが無い: ${deckDir}`);
  const deckPath = join(dir, "deck.json");
  return { dir, deckPath, json: readJson(deckPath) };
}

/** deck.json の theme（deck.json からの相対パス、または絶対パス）を絶対パスにする。 */
export function themePath(deckPath        , theme        )         {
  return isAbsolute(theme) ? theme : resolve(dirname(deckPath), theme);
}

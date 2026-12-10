// デッキの検証（L1 → L2）。ファイルから読む validateDeckDir と、読み込み済みの JSON を検証する validateDeckJson。
// エディタは編集中のデッキ（メモリ上の JSON）を、保存の前にディスクの deck.json と同じ道筋で検証する。
import { loadDeckData } from "../model/data.js";
import { loadDeckInput, readJson, themePath } from "../model/load.js";
import { resolveDeck } from "../model/resolve.js";
                                                               
import { checkDeckSchema, checkReferences, parseTheme } from "./l1.js";
import { checkL2, rawHexViolations } from "./l2.js";
                                             

                                                                          

/**
 * L1 → L2 の順に検証する。json は deck.json の中身、dir はデッキのフォルダ、deckPath は deck.json のパス（theme の相対パスの起点）。
 * L1 に落ちたら L2 は raw-hex だけを走らせる。
 * 計算データは参照の検査の後に読む。読めないデータは読めない入力（終了コード 2）ではなく、L2 の違反（data-file）にする。
 * theme が読めなければ InputError。
 */
export function validateDeckJson(json         , dir        , deckPath        )             {
  const rawHex = rawHexViolations(json);
  const schema = checkDeckSchema(json);
  if (schema.length > 0) return { violations: [...schema, ...rawHex] };
  const raw = json           ;
  const path = themePath(deckPath, raw.theme);
  const theme = parseTheme(readJson(path), path);
  const refs = checkReferences(raw, theme);
  if (refs.length > 0) return { violations: [...refs, ...rawHex] };
  const deck = resolveDeck(raw, theme, dir, loadDeckData(raw, dir));
  return { violations: [...rawHex, ...checkL2(deck, raw)], deck };
}

/** デッキのフォルダの deck.json を読んで検証する。フォルダや deck.json が読めなければ InputError。 */
export function validateDeckDir(deckDir        )             {
  const input = loadDeckInput(deckDir);
  return validateDeckJson(input.json, input.dir, input.deckPath);
}

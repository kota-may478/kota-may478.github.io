// node:fs の代わり。ブラウザに持ち込む module（検証・描画）が読むファイルを、メモリ上の置き場（絶対パス → バイト列）から返す。
// 置き場には Web 版の接続口（src/web/backend.ts）が、GitHub から読んだファイルを /repo/<リポジトリ内のパス> として入れる。
// URL を渡す readFileSync（src/validate/l1.ts のスキーマ）は、バンドルの根からの相対パスに直して、埋め込んだ中身（embedded.ts）を返す。
// 書き込みと一時フォルダの関数は、持ち込む module が import するので名前だけを置き、呼ばれたら例外を投げる。
import { toBase64 } from "../base64.js";
import { EMBEDDED } from "./embedded.js";
import { dirname, resolve } from "./path.js";

/** バンドルの根（src/ の中では、リポジトリの根）。このファイルは <根>/app/web/shim/fs.js（src/web/shim/fs.ts）にある。 */
const ROOT = new URL("../../../", import.meta.url).href;

const files = new Map                    ();
const folders = new Set        ();

/** エンコーディングを省いた readFileSync の戻り値。Buffer と同じく toString("base64") と toString("utf8") が使える。 */
export class Bytes extends Uint8Array {
           toString(encoding                    = "utf8")         {
    return encoding === "utf8" ? new TextDecoder().decode(this) : toBase64(this);
  }
}

function notFound(path        )        {
  return Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), { code: "ENOENT" });
}

/** 置き場にファイルを入れる（同じパスがあれば置き換える）。文字列は UTF-8 で入れる。 */
export function putFile(path        , data                     )       {
  const abs = resolve(path);
  files.set(abs, typeof data === "string" ? new TextEncoder().encode(data) : data);
  for (let dir = dirname(abs); !folders.has(dir); dir = dirname(dir)) {
    folders.add(dir);
    if (dir === "/") break;
  }
}

/** 置き場からファイルを消す（外の変更で消えたファイル。フォルダの記録は残す）。 */
export function removeFile(path        )       {
  files.delete(resolve(path));
}

export function existsSync(path        )          {
  const abs = resolve(path);
  return files.has(abs) || folders.has(abs);
}

                                                                            

export function statSync(path        , opts                               )                    {
  const abs = resolve(path);
  const file = files.has(abs);
  if (!file && !folders.has(abs)) {
    if (opts?.throwIfNoEntry === false) return undefined;
    throw notFound(path);
  }
  return { isFile: () => file, isDirectory: () => !file, mtimeMs: 0 };
}

                                                                           
                                                        
export function readFileSync(path              , encoding         )                 {
  let data            ;
  if (path instanceof URL) {
    const text = path.href.startsWith(ROOT) ? EMBEDDED[path.href.slice(ROOT.length)] : undefined;
    if (text === undefined) throw notFound(path.href);
    data = new TextEncoder().encode(text);
  } else {
    const found = files.get(resolve(path));
    if (found === undefined) throw notFound(path);
    data = found;
  }
  return encoding === "utf8" ? new TextDecoder().decode(data) : new Bytes(data);
}

function unavailable(name        )                                {
  return () => {
    throw new Error(`ブラウザでは使えない: node:fs の ${name}`);
  };
}

export const copyFileSync = unavailable("copyFileSync");
export const mkdtempSync = unavailable("mkdtempSync");
export const rmSync = unavailable("rmSync");

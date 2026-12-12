// 同梱書体（vendor/fonts/）をファイルから読む側。分割片の一覧（manifest.json）と片のバイト列、
// 図の文字（Ipe の LaTeX）に使う実体の置き場所と、それを XeLaTeX に渡す環境変数。
// 書体はシステムに入れない。kpathsea の OSFONTDIR に実体のフォルダを足し、プリアンブルがファイル名（Roboto-Regular.ttf など）で読む。
// フォルダが見えなければ代わりの書体になる。
// このファイルは src/render/html.ts を通して Web 版のバンドルにも入るので、読み込みの時点では node: の関数を呼ばない
// （Web 版の node:url は呼ばれたら例外を投げる代わりの関数）。manifest は URL で読み、Web 版ではバンドルに埋め込んだ中身になる。
import { readFileSync } from "../web/shim/fs.js";
import { fileURLToPath } from "../web/shim/node.js";
import { sliceBasename,                                   } from "./fonts.js";

/** 同梱書体のフォルダ（vendor/fonts/）。manifest の file はここからの相対パス。 */
const FONT_URL = new URL("../../vendor/fonts/", import.meta.url);

/** 同梱書体のフォルダの絶対パス。 */
export function fontDir()         {
  return fileURLToPath(FONT_URL);
}

/** 同梱の実体（Roboto と Noto Sans JP の 400/500）のフォルダの絶対パス。 */
export function staticFontDir()         {
  return fileURLToPath(new URL("static", FONT_URL));
}

/** base に OSFONTDIR（実体のフォルダを先頭に、元の値があれば ":" でつなぐ）を足した環境を返す。 */
export function latexFontEnv(base                    = process.env)                    {
  const current = base.OSFONTDIR;
  const dir = staticFontDir();
  return { ...base, OSFONTDIR: current === undefined || current === "" ? dir : `${dir}:${current}` };
}

let manifestCache                          ;

/** vendor/fonts/manifest.json を読む（1 回だけ読み、以後は同じものを返す）。 */
export function readFontManifest()               {
  manifestCache ??= JSON.parse(readFileSync(new URL("manifest.json", FONT_URL), "utf8"))                ;
  return manifestCache;
}

/** 分割片のバイト列。 */
export function readSlice(slice           )         {
  return readFileSync(new URL(slice.file, FONT_URL));
}

/** basename（fonts/<basename> の部分）から、manifest に挙がる分割片を引く。一覧に無ければ undefined。 */
export function sliceByBasename(basename        )                        {
  return readFontManifest().slices.find((s) => sliceBasename(s) === basename);
}

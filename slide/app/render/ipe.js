// Ipe の図（.ipe が基準）を、HTML に置く画像にする。
// OS の一時フォルダで ipetoipe -pdf と iperender -svg を走らせ、.ipe の隣には何も書かない。
// SVG にできない環境では iperender -png（2 倍の解像度）にする。
import { execFileSync } from "../web/shim/node.js";
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from "../web/shim/fs.js";
import { tmpdir } from "../web/shim/node.js";
import { join } from "../web/shim/path.js";
import { latexFontEnv } from "./font-files.js";

/** 画像の絵。jpeg と webp は写真（image 要素）だけで、Ipe の図は svg か png。 */
                                                                                                          

/** PNG にするときの解像度（dpi）。72 dpi = 1 pt/px の 2 倍。 */
const PNG_DPI = 144;

export function renderIpe(srcPath        )          {
  const dir = mkdtempSync(join(tmpdir(), "absm-ipe-"));
  try {
    // ipetoipe が走らせる XeLaTeX に同梱フォントのフォルダを見せる（iperender にも渡すが害はない）。
    const env = { ...latexFontEnv(), IPELATEXDIR: dir };
    const run = (cmd        , args          ) => execFileSync(cmd, args, { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"] });
    copyFileSync(srcPath, join(dir, "figure.ipe"));
    run("ipetoipe", ["-pdf", "figure.ipe", "figure.pdf"]);
    try {
      run("iperender", ["-svg", "figure.pdf", "figure.svg"]);
    } catch {
      // SVG にできないときだけ PNG に落とす。
    }
    if (existsSync(join(dir, "figure.svg"))) return { mime: "image/svg+xml", data: readFileSync(join(dir, "figure.svg")) };
    run("iperender", ["-png", "-resolution", String(PNG_DPI), "figure.pdf", "figure.png"]);
    return { mime: "image/png", data: readFileSync(join(dir, "figure.png")) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

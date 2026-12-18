// Web 版の図の置き場。読み書きの相手は GitHub API（github.ts）で、decks/<ID>/ の下の 1 つの図（assets/ の下の .ipe）だけを扱う。
//   load    decks/<ID>/<figure> を読み、blob の SHA を版として覚える。無ければ 404。
//   save    Ipe の文書でなければ 400（API は呼ばない）。読み込む前なら 409。覚えた版を付けてコミットし、通れば版を新しい SHA に替えて、
//           その SHA を返す（呼び手は、保存したバイト列と新しい版をページのメモリと図の絵へ渡す）。
//           GitHub の 409（版が合わない）は 409、ほかの失敗は 502。
// 対象でない図のパスは 403。GitHub の失敗と通信の失敗は、状態コードの分かる文言の 502 にする（文言に鍵は入れない）。
// 誤りは FigureStoreError（status に、手元版の図サーバー src/figure/server.ts と同じ状態コード）で投げる。
import { looksLikeIpeDocument } from "../figure/document.js";
import { DECK_ID } from "./deck-id.js";
import { GitHubError,             } from "./github.js";

                           
                                          
                                  
                                                        
  

/** 置き場が断った。status は応答の状態コード。 */
export class FigureStoreError extends Error {
           status        ;
  constructor(status        , message        ) {
    super(message);
    this.status = status;
  }
}

/**
 * 図のパス（デッキからの相対パス）を確かめる。assets/ の下の .ipe で、\、NUL、絶対パス、空・.・.. の部分を含まないこと。
 * 使えなければ理由の文言、使えれば undefined。
 */
export function figurePathProblem(figure        )                     {
  if (figure.includes("\\") || figure.includes("\0") || figure.startsWith("/")) return `図のパスを使えない（\\、NUL、絶対パスは使えない）: ${figure}`;
  if (figure.split("/").some((part) => part === "" || part === "." || part === "..")) return `図のパスを使えない（空・.・.. の部分がある）: ${figure}`;
  if (!figure.startsWith("assets/")) return `図はデッキの assets/ の下に置く: ${figure}`;
  if (!figure.endsWith(".ipe")) return `図は .ipe でなければならない: ${figure}`;
  return undefined;
}

/** GitHub への呼び出しを待つ。GitHub の失敗と通信の失敗（fetch の TypeError）は 502 にし、それ以外の例外はそのまま投げる。 */
async function call   (what        , pending            )             {
  try {
    return await pending;
  } catch (e) {
    if (e instanceof GitHubError) throw new FigureStoreError(502, `GitHub ${what}（${e.status}）`);
    if (e instanceof TypeError) throw new FigureStoreError(502, `GitHub ${what}: 通信に失敗した`);
    throw e;
  }
}

/**
 * decks/<deckId>/<figure> を GitHub API で読み書きする置き場。deckId は DECK_ID（decks/ からの相対パスで、部分は 1 つか 2 つ）に、
 * figure は figurePathProblem に合うこと。
 */
export function gitHubFigureStore(client        , deckId        , figure        )              {
  if (!DECK_ID.test(deckId)) throw new Error(`デッキの ID の形が違う: ${deckId}`);
  const problem = figurePathProblem(figure);
  if (problem !== undefined) throw new Error(problem);
  const repoPath = `decks/${deckId}/${figure}`;
  /** 読み込んだ版（blob の SHA）。読み込む前は undefined。 */
  let version                    ;

  function target(path        )       {
    if (path !== figure) throw new FigureStoreError(403, `断った: 編集の対象の図ではない（このページが扱うのは ${figure} だけ）: ${path}`);
  }

  return {
    async load(path) {
      target(path);
      const file = await call("から読めない", client.readFile(repoPath));
      if (file === undefined) throw new FigureStoreError(404, `図が無い: ${repoPath}`);
      version = file.sha;
      return file.bytes;
    },

    async save(path, data) {
      target(path);
      if (!looksLikeIpeDocument(data)) throw new FigureStoreError(400, "Ipe の文書ではない（<?xml で始まり、<ipe の根を持ち、</ipe> で終わること）");
      if (version === undefined) throw new FigureStoreError(409, "断った: 図を読み込む前には保存できない");
      const result = await call("へ保存できない", client.putFile(repoPath, data, version, `Edit ${repoPath} (web figure editor)`));
      switch (result.kind) {
        case "saved":
          version = result.sha;
          return result.sha;
        case "conflict":
          throw new FigureStoreError(409, `断った: ${repoPath} が外で書き換わった（読み込んだ版と違う）。再読み込みして編集し直す`);
        case "failed":
          throw new FigureStoreError(502, `GitHub が保存を断った（${result.status}）: ${result.text}`);
      }
    },
  };
}

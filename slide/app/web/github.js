// GitHub API のクライアント（contents API と git/blobs）。Web 版の接続口（backend.ts）が、デッキの読み書きに使う。
// デッキの一覧（deck-list.ts）は、decks/ を listDir で 2 段だけ読む（直下を 1 回と、その下の形の合うフォルダを 1 回ずつ）。
// パスは / で分けて部分ごとに符号化するので、ID に / が入る（decks/<ディレクトリ>/<名前>/）ときもそのまま使える。
// 鍵（token）はこのクライアントを作った関数の中だけに持ち、要求の Authorization にだけ使う。
// 読みは cache: "no-store"（保存の直後の再読み込みで、古い版を返させない）。fetch は引数で受ける（テストはモックを相手にする）。
// 保存は contents API の PUT に、読み込み時の blob の SHA（版）を付けて送る。GitHub は SHA が今の版と違えば 409 で断る。
// 共同編集の確認（sync.ts）は、branch の ref を ETag 付きで 1 回だけ読む（branchState）。変わっていなければ 304 で、何も読まない。
import { fromBase64, toBase64 } from "./base64.js";

                                                                                        
                                                                        
/** フォルダの直下の項目。type は "file" か "dir" など（contents API のまま）。 */
                                                                    
/** branch の状態の確認の結果。changed が false なら 304（前の ETag のまま）。etag は次の確認に付ける値。 */
                                                                                           
/** 保存の結果。版が合わない（409）と、それ以外の失敗を分ける。 */
                                                                                                                                               

                      
                                     
                                                        
                                            
                                                                   
                                                                    
                                            
                                             
                                                                                                   
                                                                                                                 
                                                                                          
                                                   
  

/** API が予期しない状態コードを返した。 */
export class GitHubError extends Error {
           status        ;
  constructor(status        , message        ) {
    super(message);
    this.status = status;
  }
}

                                                                                                                   

const encodePath = (path        ) => path.split("/").map(encodeURIComponent).join("/");

export function gitHub(config              , token        , fetchFn               = fetch)         {
  const repoUrl = `${config.api.replace(/\/+$/, "")}/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}`;
  const headers = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
  const ref = `?ref=${encodeURIComponent(config.branch)}`;

  async function get(url        )                               {
    const res = await fetchFn(url, { headers, cache: "no-store" });
    if (res.status === 404) return undefined;
    if (!res.ok) throw new GitHubError(res.status, `GitHub の応答が ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }

  async function readBlob(sha        )                      {
    const blob = (await get(`${repoUrl}/git/blobs/${encodeURIComponent(sha)}`))                                                     ;
    if (blob === undefined || blob.encoding !== "base64") throw new GitHubError(404, `blob を読めない: ${sha}`);
    return fromBase64(blob.content);
  }

  async function listFiles(dir        )                                           {
    const entries = (await get(`${repoUrl}/contents/${encodePath(dir)}${ref}`))                                             ;
    if (!Array.isArray(entries)) return [];
    const out                                  = [];
    for (const e of entries) {
      if (e.type === "file") out.push({ path: e.path, sha: e.sha });
      else if (e.type === "dir") out.push(...(await listFiles(e.path)));
    }
    return out;
  }

  async function listDir(dir        )                      {
    const entries = (await get(`${repoUrl}/contents/${encodePath(dir)}${ref}`))                                             ;
    return Array.isArray(entries) ? entries.map((e) => ({ type: e.type, name: e.name, path: e.path })) : [];
  }

  return {
    async readFile(path) {
      const entry = (await get(`${repoUrl}/contents/${encodePath(path)}${ref}`))                                             ;
      if (entry === undefined || Array.isArray(entry) || entry.type !== "file") return undefined;
      // 1 MB を超えるファイルは content が空（encoding が none）で返るので、blob で読む。
      const bytes = entry.encoding === "base64" && entry.content !== undefined ? fromBase64(entry.content) : await readBlob(entry.sha);
      return { path: entry.path, sha: entry.sha, bytes };
    },
    listFiles,
    listDir,
    readBlob,
    async branchState(etag) {
      const res = await fetchFn(`${repoUrl}/git/ref/heads/${encodePath(config.branch)}`, {
        headers: etag === undefined ? headers : { ...headers, "if-none-match": etag },
        cache: "no-store",
      });
      if (res.status === 304) return { changed: false };
      if (!res.ok) throw new GitHubError(res.status, `GitHub の応答が ${res.status}: ${(await res.text()).slice(0, 200)}`);
      await res.arrayBuffer();
      return { changed: true, etag: res.headers.get("etag") ?? undefined };
    },
    async putFile(path, data, sha, message) {
      const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
      const res = await fetchFn(`${repoUrl}/contents/${encodePath(path)}`, {
        method: "PUT",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ message, content: toBase64(bytes), ...(sha === undefined ? {} : { sha }), branch: config.branch }),
      });
      const body = await res.text();
      if (res.status === 200 || res.status === 201) return { kind: "saved", sha: (JSON.parse(body)                                ).content.sha };
      if (res.status === 409) return { kind: "conflict", text: body };
      return { kind: "failed", status: res.status, text: body };
    },
  };
}

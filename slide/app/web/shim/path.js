// node:path の代わり（POSIX だけ）。ブラウザに持ち込む module が使う関数を、Node の posix 版と同じ結果になるように書く。
// 作業フォルダは無いので、相対パスは "/" から解決する。
export const sep = "/";

/** "." と ".." を畳む。absolute なら根より上へは行かない。 */
function collapse(path        , absolute         )         {
  const out           = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") {
      if (out.length > 0 && out[out.length - 1] !== "..") out.pop();
      else if (!absolute) out.push("..");
    } else {
      out.push(part);
    }
  }
  return out.join("/");
}

export function isAbsolute(path        )          {
  return path.startsWith("/");
}

export function normalize(path        )         {
  if (path === "") return ".";
  const absolute = isAbsolute(path);
  const trailing = path.endsWith("/");
  let body = collapse(path, absolute);
  if (body === "" && !absolute) body = ".";
  if (body !== "" && trailing) body += "/";
  return absolute ? `/${body}` : body;
}

export function join(...paths          )         {
  const joined = paths.filter((p) => p !== "").join("/");
  return joined === "" ? "." : normalize(joined);
}

export function resolve(...paths          )         {
  let resolved = "";
  for (let i = paths.length - 1; i >= 0 && !isAbsolute(resolved); i--) {
    if (paths[i] === "") continue;
    resolved = resolved === "" ? paths[i] : `${paths[i]}/${resolved}`;
  }
  return `/${collapse(resolved, true)}`;
}

export function relative(from        , to        )         {
  const a = resolve(from).split("/").filter((p) => p !== "");
  const b = resolve(to).split("/").filter((p) => p !== "");
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/");
}

/** 末尾の "/" を落とした形（根だけなら "/"）。 */
function trimEnd(path        )         {
  const trimmed = path.replace(/\/+$/, "");
  return trimmed === "" && path !== "" ? "/" : trimmed;
}

export function dirname(path        )         {
  const p = trimEnd(path);
  if (p === "") return ".";
  if (p === "/") return "/";
  const cut = p.lastIndexOf("/");
  if (cut === -1) return ".";
  return cut === 0 ? "/" : p.slice(0, cut);
}

export function basename(path        , ext         )         {
  const p = trimEnd(path);
  const base = p === "/" ? "" : p.slice(p.lastIndexOf("/") + 1);
  return ext !== undefined && ext !== base && base.endsWith(ext) ? base.slice(0, base.length - ext.length) : base;
}

export function extname(path        )         {
  const base = basename(path);
  const dot = base.lastIndexOf(".");
  // 先頭の "." だけ（.bashrc）と、"." と ".." は拡張子を持たない。
  if (dot <= 0 || base === "..") return "";
  return base.slice(dot);
}

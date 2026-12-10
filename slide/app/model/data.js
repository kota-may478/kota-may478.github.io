// 計算データ（JSON / CSV）の読み込みと正規化（ファイルの境界）。
// どちらの形式も「データ id → 系列名 → 行（列名 → 値）」の正規形 DeckData にする。以降の処理は形式に依存しない。
//   JSON: 行オブジェクトの配列（系列は 1 つで、系列名はデータ id）、または 系列名 → 行オブジェクトの配列 のオブジェクト。
//   CSV:  見出し行 ＋ 行（系列は 1 つで、系列名はデータ id）。値は文字列のまま持つ。
// 数値として読むのは使う場所（src/player/series.ts の readNumber）である。
// 読めないデータは例外にせず LoadedData.problems に入れ、L2 の規則 data-file が報告する。
import { readFileSync } from "../web/shim/fs.js";
import { extname, isAbsolute, relative, resolve, sep } from "../web/shim/path.js";
                                                                         

/** データの形の誤り。loadDeckData が problems に移す。 */
class DataFormatError extends Error {}

/**
 * RFC 4180 の最小の CSV パーサ。カンマ区切り、二重引用符と "" の逃がし、CRLF と LF、先頭の BOM を扱う。
 * 末尾の空行は無視する。見出し行は必須で、見出しの重複・空、列数の不一致、閉じない引用符は誤り。
 */
export function parseCsv(text        )            {
  const records             = [];
  let record           = [];
  let field = "";
  let quoted = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const endField = () => {
    record.push(field);
    field = "";
  };
  const endRecord = () => {
    endField();
    records.push(record);
    record = [];
  };
  for (; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') field += text[i++];
      else if (![",", "\n", "\r", undefined].includes(text[i + 1])) throw new DataFormatError(`${records.length + 1} 行目: 閉じた引用符の後に文字がある`);
      else quoted = false;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === '"') throw new DataFormatError(`${records.length + 1} 行目: 引用符の外に " がある`);
    else if (c === ",") endField();
    else if (c === "\n") endRecord();
    else if (c === "\r" && text[i + 1] === "\n") {
      endRecord();
      i++;
    } else field += c;
  }
  if (quoted) throw new DataFormatError("引用符が閉じていない");
  if (field !== "" || record.length > 0) endRecord();
  while (records.length > 0 && records[records.length - 1].length === 1 && records[records.length - 1][0] === "") records.pop();

  const [header, ...body] = records;
  if (header === undefined) throw new DataFormatError("見出し行が無い");
  const seen = new Set        ();
  for (const name of header) {
    if (name === "") throw new DataFormatError("見出しに空の列名がある");
    if (seen.has(name)) throw new DataFormatError(`見出しの列名「${name}」が重複している`);
    seen.add(name);
  }
  return body.map((cells, j) => {
    if (cells.length !== header.length) throw new DataFormatError(`${j + 2} 行目の列数 ${cells.length} が見出しの列数 ${header.length} と違う`);
    return Object.fromEntries(header.map((name, k) => [name, cells[k]]));
  });
}

function isRecord(v         )                               {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function normalizeRows(value         , where        )            {
  if (!Array.isArray(value)) throw new DataFormatError(`${where} が行の配列でない`);
  return value.map((row, i) => {
    if (!isRecord(row)) throw new DataFormatError(`${where}[${i}] がオブジェクトでない`);
    for (const [k, v] of Object.entries(row)) {
      if (typeof v !== "number" && typeof v !== "string") throw new DataFormatError(`${where}[${i}].${k} が number でも string でもない`);
    }
    return row           ;
  });
}

/** JSON の値を、系列名 → 行の列 にする。配列形の系列名は id。 */
export function normalizeJson(value         , id        )                            {
  if (Array.isArray(value)) return { [id]: normalizeRows(value, "最上位") };
  if (!isRecord(value)) throw new DataFormatError("最上位が行の配列でも、系列名 → 行の配列 のオブジェクトでもない");
  return Object.fromEntries(Object.entries(value).map(([name, rows]) => [name, normalizeRows(rows, `系列「${name}」`)]));
}

/** 1 つのデータファイルを読んで正規化する。 */
function loadOne(id        , src        , dir        )                            {
  const path = resolve(dir, src);
  const rel = relative(dir, path);
  if (rel === "" || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) throw new DataFormatError("デッキのフォルダの外を指す");
  let text        ;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    throw new DataFormatError("ファイルが無い、または読めない");
  }
  const ext = extname(src).toLowerCase();
  if (ext === ".csv") return { [id]: parseCsv(text) };
  let json         ;
  try {
    json = JSON.parse(text);
  } catch (e) {
    throw new DataFormatError(`JSON として読めない: ${(e         ).message}`);
  }
  return normalizeJson(json, id);
}

/** deck.json の data が宣言するファイルを全部読む。参照されていないデータ id も読む。例外は投げない。 */
export function loadDeckData(raw         , dir        )             {
  const data           = {};
  const problems                         = [];
  for (const [id, { src }] of Object.entries(raw.data ?? {})) {
    try {
      data[id] = loadOne(id, src, dir);
    } catch (e) {
      if (!(e instanceof DataFormatError)) throw e;
      problems.push({ source: id, message: `${src}: ${e.message}` });
    }
  }
  return { data, problems };
}

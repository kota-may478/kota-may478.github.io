// 秘密の封筒（key.json）。秘密（GitHub の書き込み鍵と、組版サービスの合言葉）をマスターパスワードで暗号化した JSON で、ページにはこれだけを置く。
//   鍵の導出: PBKDF2-HMAC-SHA256、600000 回、salt 16 バイト（封筒ごとに乱数）
//   暗号: AES-256-GCM、IV 12 バイト（封筒ごとに乱数）、タグ 128 ビット（ct の末尾 16 バイト）
//   形: { v: 2, kdf, iterations, salt, cipher, iv, ct }。salt・iv・ct の値は base64
//   中身（暗号化する平文）: JSON の { "github": "<鍵>", "latex"?: "<合言葉>" }。合言葉は組版サービスを使うときだけ入れる
// 版 1（中身が鍵の文字列そのもの）は読まない（本物の封筒はまだ置かれていないので、互換の層は作らない）。
// WebCrypto（globalThis.crypto.subtle）だけで書くので、作る側（web-key コマンド、Node）と開く側（ページ）が同じコードを使う。
// 開くときは形を先に確かめ（違えば EnvelopeError）、パスワードの誤りと改ざんは区別せずに UnlockError にする。
// 開いた中身の形が違うときも EnvelopeError にする。どの文言にも、鍵・合言葉・パスワードを含めない。
import { fromBase64, toBase64 } from "./base64.js";

const KDF = "PBKDF2-HMAC-SHA256";
const CIPHER = "AES-256-GCM";
const ITERATIONS = 600000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BITS = 128;

const VERSION = 2;

                                                                                                                                                          

/** 封筒に入れる秘密。github は GitHub の書き込み鍵、latex は組版サービスの合言葉（使うときだけ）。 */
                                                         

/** 封筒の形が違う（版、方式、回数、長さ、base64、開いた中身の形）。 */
export class EnvelopeError extends Error {}
/** 開けない（パスワードが違うか、暗号文が改ざんされている）。 */
export class UnlockError extends Error {}

/** 外から来た値を封筒として読む。形が違えば EnvelopeError。 */
export function parseEnvelope(json         )           {
  const e = json                                                   ;
  if (typeof e !== "object" || e === null) throw new EnvelopeError("鍵のデータが JSON のオブジェクトでない");
  if (e.v !== VERSION || e.kdf !== KDF || e.iterations !== ITERATIONS || e.cipher !== CIPHER) {
    throw new EnvelopeError(`鍵のデータの方式が違う（v=${VERSION}、${KDF}、${ITERATIONS} 回、${CIPHER} だけを読む）`);
  }
  const bytes = (key                      , ok                        )       => {
    let n        ;
    try {
      n = typeof e[key] === "string" ? fromBase64(e[key]).length : -1;
    } catch {
      n = -1;
    }
    if (!ok(n)) throw new EnvelopeError(`鍵のデータの ${key} の長さか base64 が違う`);
  };
  bytes("salt", (n) => n === SALT_BYTES);
  bytes("iv", (n) => n === IV_BYTES);
  bytes("ct", (n) => n > TAG_BITS / 8);
  return { v: VERSION, kdf: KDF, iterations: ITERATIONS, salt: e.salt          , cipher: CIPHER, iv: e.iv          , ct: e.ct           };
}

async function deriveKey(password        , salt                         )                     {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** 開いた平文を秘密として読む。形が違えば EnvelopeError（文言に中身を入れない）。 */
function parseSecrets(plain        )          {
  let json         ;
  try {
    json = JSON.parse(plain);
  } catch {
    throw new EnvelopeError("鍵のデータの中身が JSON でない");
  }
  const s = json                                                  ;
  if (typeof s !== "object" || s === null || Array.isArray(s)) throw new EnvelopeError("鍵のデータの中身が JSON のオブジェクトでない");
  const extra = Object.keys(s).filter((k) => k !== "github" && k !== "latex");
  if (extra.length > 0 || typeof s.github !== "string" || s.github === "" || (s.latex !== undefined && (typeof s.latex !== "string" || s.latex === ""))) {
    throw new EnvelopeError("鍵のデータの中身の形が違う（github は空でない文字列、latex は無いか空でない文字列）");
  }
  return s.latex === undefined ? { github: s.github } : { github: s.github, latex: s.latex };
}

/** 秘密をパスワードで封筒にする。salt と IV は毎回乱数で作る。latex が空なら入れない。 */
export async function encryptSecrets(secrets         , password        )                    {
  const plain = JSON.stringify(secrets.latex === undefined || secrets.latex === "" ? { github: secrets.github } : { github: secrets.github, latex: secrets.latex });
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, tagLength: TAG_BITS }, key, new TextEncoder().encode(plain)));
  return { v: VERSION, kdf: KDF, iterations: ITERATIONS, salt: toBase64(salt), cipher: CIPHER, iv: toBase64(iv), ct: toBase64(ct) };
}

/** 封筒をパスワードで開いて秘密に戻す。形（開いた中身を含む）が違えば EnvelopeError、開けなければ UnlockError。 */
export async function decryptSecrets(json         , password        )                   {
  const envelope = parseEnvelope(json);
  const key = await deriveKey(password, fromBase64(envelope.salt));
  let plain             ;
  try {
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(envelope.iv), tagLength: TAG_BITS }, key, fromBase64(envelope.ct));
  } catch {
    throw new UnlockError("鍵のデータを開けない（パスワードが違うか、データが壊れている）");
  }
  return parseSecrets(new TextDecoder().decode(plain));
}

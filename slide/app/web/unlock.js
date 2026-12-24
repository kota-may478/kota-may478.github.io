// Web 版のデッキのページ（main.ts）の解錠の入口。流れ:
//   1. config.json（API の根、owner、repo、branch と、組版サービスを使うときだけ latex にその住所）と key.json（秘密の封筒）を、
//      ページからの相対パスで読む。
//      続けて、ページごとの前提（URL の ?deck= など）を check で確かめる。
//      どれかが無い・形が違うときは、解錠の入口に理由を出して止まる（API は呼ばない）。
//   2. 解錠の入口に入れたパスワードで封筒を開く。開けなければ文言を出し、入口をそのまま残す（API は呼ばない）。
//   3. 開けたら入口を外し、data-unlocked="1" を置いてから、ページの続き（next）を呼ぶ。
// 復号した秘密（GitHub の鍵と、組版サービスの合言葉）は unlock の中の変数と、next に渡す値だけに持つ。
// 保存領域・URL・DOM・ログには書かない（再読み込みで消える）。
// 場面のスクリプト（src/web/e2e.ts）が使う目印:
//   body[data-unlock-ready="1" | "0"]   解錠の入口が使える / 使えない（[data-unlock-message] に理由）
//   body[data-unlock-failed]            パスワードで開けなかった回数
//   [data-unlock-message] の data-message-kind="success" | "failure" | "other"   文言の種類（色。成功 my_b・失敗 my_r・その他 my_g）
//   body[data-unlocked="1"]             解錠が済んだ（この後にページの続きを読み込む）
import { decryptSecrets, EnvelopeError, parseEnvelope, UnlockError,                             } from "./envelope.js";
                                                

/** ページの前提を確かめた結果。だめなら解錠の入口に出す理由を持つ。 */
                                                                                  
/** config.json の中身。latex は組版サービスの住所（web-build --latex。無ければ組版しない）。 */
                                                          
/** 解錠できたときに、ページの続きへ渡すもの。token は GitHub の鍵、latexToken は組版サービスの合言葉（封筒にあるときだけ）。 */
                                                                                 

const body = document.body;

function part                       (name        )    {
  const node = document.querySelector   (`[data-${name}]`);
  if (node === null) throw new Error(`画面に [data-${name}] が無い`);
  return node;
}

/** ページの隣のファイルを JSON で読む。無ければ undefined。 */
async function sibling(name        )                   {
  const res = await fetch(name, { cache: "no-store" });
  if (res.status === 404) return undefined;
  if (!res.ok) throw new Error(`${name} を読めない: ${res.status}`);
  return res.json();
}

function parseConfig(json         )            {
  const c = json                                                    ;
  const fields = [c?.api, c?.owner, c?.repo, c?.branch];
  if (!fields.every((f) => typeof f === "string" && f !== "")) throw new Error("config.json の形が違う（api、owner、repo、branch）");
  const latex = c?.latex;
  if (latex !== undefined && (typeof latex !== "string" || !URL.canParse(latex) || !["http:", "https:"].includes(new URL(latex).protocol))) {
    throw new Error("config.json の latex が http(s) の URL でない");
  }
  return c             ;
}

/** 解錠の入口を準備する。check はページの前提（URL の引数）を確かめ、next は解錠できた後のページの続き。 */
export function startUnlock   (check                                          , next                                                )       {
  const form = part                 ("unlock");
  const password = part                  ("unlock-password");
  const submit = part                   ("unlock-submit");
  const message = part("unlock-message");
  /** 文言を出す。kind は文言の種類（色。page.ts の .ed-message[data-message-kind]）。 */
  const say = (text        , kind                                 ) => {
    message.textContent = text;
    message.dataset.messageKind = kind;
  };

  /** 解錠できない状態にして、理由を出す。 */
  function unavailable(reason        )       {
    submit.textContent = "開く";
    say(reason, "failure");
    password.disabled = true;
    submit.disabled = true;
    body.dataset.unlockReady = "0";
  }

  async function unlock(config           , page   , envelope          )                {
    submit.disabled = true;
    submit.textContent = "開いている…";
    say("", "other");
    let secrets         ;
    try {
      secrets = await decryptSecrets(envelope, password.value);
    } catch (e) {
      // 開けたが中身の形が違う封筒は、パスワードを入れ直しても開けないので、入口を使えなくする。
      if (e instanceof EnvelopeError) return unavailable(`鍵のデータを読めない: ${e.message}`);
      if (!(e instanceof UnlockError)) throw e;
      body.dataset.unlockFailed = String(Number(body.dataset.unlockFailed ?? 0) + 1);
      password.value = "";
      submit.disabled = false;
      submit.textContent = "開く";
      say("パスワードが違います。", "failure");
      password.focus();
      return;
    }
    password.value = "";
    form.remove();
    body.dataset.unlocked = "1";
    await next({ config, token: secrets.github, latexToken: secrets.latex }, page);
  }

  async function boot()                {
    let config           ;
    let raw         ;
    try {
      config = parseConfig(await sibling("config.json"));
      raw = await sibling("key.json");
    } catch (e) {
      return unavailable(`ページを準備できない: ${(e         ).message}`);
    }
    const page = check(new URLSearchParams(location.search));
    if (!page.ok) return unavailable(page.reason);
    if (raw === undefined) return unavailable("鍵のデータが無い（key.json が置かれていない）");
    let envelope          ;
    try {
      envelope = parseEnvelope(raw);
    } catch (e) {
      return unavailable(`鍵のデータを読めない: ${(e         ).message}`);
    }
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void unlock(config, page.value, envelope);
    });
    body.dataset.unlockReady = "1";
    password.focus();
  }

  void boot();
}

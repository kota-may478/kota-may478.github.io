// ブラウザでは呼ばれない Node の関数（node:module、node:url、node:child_process、node:os）の代わり。
// ESM の名前つき import は読み込みの時点で export の実在を求めるので、持ち込む module が import する名前だけを置き、
// 呼ばれたら例外を投げる（Ipe の変換、プレイヤーの script の組み立て、KaTeX の CSS の読み込みは、ブラウザでは通らない道筋）。
function unavailable(name        )                                {
  return () => {
    throw new Error(`ブラウザでは使えない: ${name}`);
  };
}

export const stripTypeScriptTypes = unavailable("node:module の stripTypeScriptTypes");
export const fileURLToPath = unavailable("node:url の fileURLToPath");
export const execFileSync = unavailable("node:child_process の execFileSync");
export const tmpdir = unavailable("node:os の tmpdir");

// base64 とバイト列の変換。Node とブラウザで同じコードにするため、Buffer を使わず btoa / atob で書く。
// atob は base64 でない文字を含むと例外を投げる（GitHub の応答の改行は先に落とす）。

export function toBase64(bytes            )         {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export function fromBase64(text        )                          {
  const binary = atob(text.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

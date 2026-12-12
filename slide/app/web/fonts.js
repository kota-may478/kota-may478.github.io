// Web 版の発表用 HTML に入れる書体の CSS。押した時点の deck の文字に要る分割片だけを、ページの隣の fonts/<basename>
// （バンドルが写した片。src/web/bundle.ts）から読み、手元版の build と同じ組み立て（src/render/fonts.ts の embeddedFontCss）の
// data URI の @font-face にする。片を選ぶ関数も手元版と同じ（deckSlices）。片を 1 つでも読めなければ、理由を付けて出力を断る。
                                                      
import { deckSlices, embeddedFontCss, sliceBasename,                                   } from "../render/fonts.js";
import { toBase64 } from "./base64.js";

/** 片を読む関数（既定は fetch）。応答の状態コードと中身を返す。通信に失敗したら例外を投げる。 */
                                                                                                    

export const fetchSlice             = async (url) => {
  const res = await fetch(url);
  return { status: res.status, bytes: async () => new Uint8Array(await res.arrayBuffer()) };
};

/** 片を読めないときの、出力の断り理由。 */
export function sliceRefusal(slice           , cause                    )         {
  return `書体の分割片を読めない: ${sliceBasename(slice)}（${cause === "network" ? "通信に失敗した" : cause}）`;
}

/**
 * deck の文字に要る片を fonts/<basename> から読み、data URI の CSS にする。読めない片があれば { reason } を返す。
 * base は fonts/ の場所の基点（ページの URL）。
 */
export async function loadDeckFontCss(manifest              , deck              , base        , get             = fetchSlice)                                                {
  const slices = deckSlices(manifest, deck);
  const data = new Map                   ();
  for (const slice of slices) {
    let res                                 ;
    try {
      res = await get(new URL(`fonts/${sliceBasename(slice)}`, base).href);
    } catch {
      return { reason: sliceRefusal(slice, "network") };
    }
    if (res.status !== 200) return { reason: sliceRefusal(slice, res.status) };
    data.set(slice, toBase64(await res.bytes()));
  }
  return { css: embeddedFontCss(slices, (s) => data.get(s) ) };
}

// Web 版の共同編集で使う、デッキの三方向マージ（純関数）。DOM も GitHub も node: の module も使わない。
// base は最後に保存（または同期）した版、mine は手元の版、theirs はリモートの最新の版。
// 入力は変えず、選んだ側のスライドと要素のオブジェクトをそのまま使って新しいデッキを組む（整形は別の場所がする）。
//
// 比べる単位（どれも値の深い等しさで比べる）:
//   root:<key>              deck.json の slides 以外の項目 1 つずつ（$schema, title, lang, theme, data など。無い項目は undefined）
//   slide-order             スライドの並び（3 者すべてに残る id の相対順）
//   slide:<slideId>         スライドの elements 以外の項目の全体
//   element-order:<slideId> スライドの中の要素の並び
//   element:<slideId>/<id>  要素の中身の全体（要素の中は混ぜない）
//   file:<path>             デッキのフォルダの中のファイル（blob SHA）
// 片方だけが変えた単位はその側を取り、両方が同じに変えたらその値、両方が違うふうに変えたら衝突（both-changed）。
// 並びは chooseOrder で骨組みの側を決め、もう片方だけにある id を weave で差し込む。差し込む先は、その id の側の並びで
// 前にあって結果に残っている最も近い id の後ろ（無ければ先頭）。同じ場所への差し込みは theirs の分を先にする。
// 片方が消し、もう片方が変えたら衝突（delete-edit）。スライドを消した側と、そのスライドの中を変えた側は、slide:<id> の 1 つの衝突にまとめる。
// 衝突は picks（キー → 取る側）で決着でき、決着しない衝突が残れば ok: false で全部を返す。
                                                                       

/** デッキのフォルダからの相対パス → blob SHA。deck.json は含めない。 */
                                                        
/** マージの入力の 1 版。 */
                                                         
/** 衝突の決着で取る側。 */
                                     
/** 比べる単位の種類。 */
                                                                                               
/** 決着していない衝突。label は id とパスだけで単位を名指しする短い説明（要素の文字は出さない）。 */
                                                                                                              
/**
 * マージの結果。fromTheirs は結果の SHA が theirs から来て mine と違うファイル（呼び出し側がリモートから取り込む）、
 * removed は mine にあって結果に無いファイル。
 */
                         
                                                                                         
                                         

/** JSON の値としての深い等しさ。オブジェクトのキーの順は見ず、値が undefined の項目は無い項目とみなす。 */
function same(a         , b         )          {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => same(v, b[i]));
  }
  const ra = a                           ;
  const rb = b                           ;
  const ka = Object.keys(ra).filter((k) => ra[k] !== undefined);
  const kb = Object.keys(rb).filter((k) => rb[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => same(ra[k], rb[k]));
}

/** スライドの elements 以外の項目。 */
function slideFields(s          )                          {
  const { elements: _elements, ...rest } = s;
  return rest;
}

/** 1 単位の判定。取る側、または衝突の理由。両方が同じなら theirs を取る（theirs の参照を残すため）。 */
function choose(b         , m         , t         )                            {
  if (same(m, t)) return "theirs";
  if (same(b, m)) return "theirs";
  if (same(b, t)) return "mine";
  return b !== undefined && (m === undefined || t === undefined) ? "delete-edit" : "both-changed";
}

/** 並びの判定。3 者すべてに残る id の相対順を比べ、骨組みにする側か、衝突を返す。どちらも変えていなければ theirs。 */
function chooseOrder(b                   , m                   , t                   )                        {
  const common = new Set(b.filter((id) => m.includes(id) && t.includes(id)));
  const rel = (list                   ) => list.filter((id) => common.has(id));
  const rb = rel(b), rm = rel(m), rt = rel(t);
  const mineChanged = !same(rm, rb), theirsChanged = !same(rt, rb);
  if (mineChanged && theirsChanged && !same(rm, rt)) return "both-changed";
  return mineChanged && !theirsChanged ? "mine" : "theirs";
}

/**
 * 骨組みの側の並びに、もう片方だけにある id を差し込む。keep は結果に残る id。
 * 差し込む id は、もう片方の並びを前へたどって、結果に残っている最も近い id の後ろに入る
 * （直前の id が骨組みの側で消されていても先頭へは飛ばさない。前に残る id が 1 つも無いときだけ先頭）。
 * 差し込んだ id も次の差し込みの前の id になる。同じ場所への差し込みは theirs の分を先にする。
 */
function weave(skeletonSide      , skeleton                   , other                   , keep                     )           {
  const out = skeleton.filter((id) => keep.has(id));
  const inOther = new Set(other);
  other.forEach((id, i) => {
    if (!keep.has(id) || out.includes(id)) return;
    let j = i - 1;
    while (j >= 0 && !out.includes(other[j])) j--;
    let at = j >= 0 ? out.indexOf(other[j]) + 1 : 0;
    // 骨組みが theirs なら、同じ場所にある theirs だけの id の後ろへ回す
    if (skeletonSide === "theirs") while (at < out.length && !inOther.has(out[at])) at++;
    out.splice(at, 0, id);
  });
  return out;
}

/** 3 者の id の和（mine の順、theirs だけの id、base だけの id の順）。衝突の並びを決める。 */
function unionIds(m                   , t                   , b                   )           {
  return [...new Set([...m, ...t, ...b])];
}

const byId =                           (list              )                 => {
  const map = new Map           ();
  for (const x of list) if (!map.has(x.id)) map.set(x.id, x);
  return map;
};

/** base・mine・theirs の三方向マージ。picks は衝突のキー → 取る側。入力は変えない。 */
export function mergeVersions(base         , mine         , theirs         , picks                                 = {})              {
  const rootC             = [], orderC             = [], slideC             = [], elementC             = [], fileC             = [];

  /** 判定の結果を取る側にする。衝突は picks で決着し、無ければ記録して仮に mine を取る（結果は ok: false になる）。 */
  const decide = (verdict                           , key        , kind          , label        , bucket            )       => {
    if (verdict === "mine" || verdict === "theirs") return verdict;
    const pick = picks[key];
    if (pick === "mine" || pick === "theirs") return pick;
    bucket.push({ key, kind, label, reason: verdict });
    return "mine";
  };
  const of =    (side      , m   , t   )    => (side === "mine" ? m : t);

  // ---- デッキの項目（slides 以外） ----
  const rootOf = (d         ) => d                                      ;
  const rb = rootOf(base.deck), rm = rootOf(mine.deck), rt = rootOf(theirs.deck);
  const root                          = {};
  for (const key of unionIds(Object.keys(rt), Object.keys(rm), Object.keys(rb))) {
    if (key === "slides") { root.slides = []; continue; }
    const side = decide(choose(rb[key], rm[key], rt[key]), `root:${key}`, "root", `デッキの項目 ${key}`, rootC);
    const value = of(side, rm[key], rt[key]);
    if (value !== undefined) root[key] = value;
  }

  // ---- スライド ----
  const bS = byId(base.deck.slides), mS = byId(mine.deck.slides), tS = byId(theirs.deck.slides);
  const slides = new Map                  ();
  const slideIds = unionIds([...mS.keys()], [...tS.keys()], [...bS.keys()]);
  for (const id of slideIds) {
    const b = bS.get(id), m = mS.get(id), t = tS.get(id);
    if (!b || !m || !t) {
      // どれかの版に無いスライドは丸ごと 1 単位（消した側と中を変えた側は delete-edit、両方が違う中身で足せば both-changed）
      const side = decide(choose(b, m, t), `slide:${id}`, "slide", `スライド ${id}`, slideC);
      const chosen = of(side, m, t);
      if (chosen) slides.set(id, chosen);
      continue;
    }
    const fieldSide = decide(choose(slideFields(b), slideFields(m), slideFields(t)), `slide:${id}`, "slide", `スライド ${id}`, slideC);

    // 要素の並び（衝突は、そのスライドの要素の衝突より前に置く）と要素
    const bE = byId(b.elements), mE = byId(m.elements), tE = byId(t.elements);
    const bIds = [...bE.keys()], mIds = [...mE.keys()], tIds = [...tE.keys()];
    const orderSide = decide(chooseOrder(bIds, mIds, tIds), `element-order:${id}`, "element-order", `スライド ${id} の要素の並び`, elementC);
    const elements = new Map                    ();
    for (const eid of unionIds([...mE.keys()], [...tE.keys()], [...bE.keys()])) {
      const key = `element:${id}/${eid}`;
      const side = decide(choose(bE.get(eid), mE.get(eid), tE.get(eid)), key, "element", `スライド ${id} の要素 ${eid}`, elementC);
      const chosen = of(side, mE.get(eid), tE.get(eid));
      if (chosen) elements.set(eid, chosen);
    }
    const order = weave(orderSide, of(orderSide, mIds, tIds), of(orderSide, tIds, mIds), new Set(elements.keys()));
    slides.set(id, { ...of(fieldSide, m, t), elements: order.map((eid) => elements.get(eid) ) });
  }
  const bIds = [...bS.keys()], mIds = [...mS.keys()], tIds = [...tS.keys()];
  const slideSide = decide(chooseOrder(bIds, mIds, tIds), "slide-order", "slide-order", "スライドの並び", orderC);
  const slideOrder = weave(slideSide, of(slideSide, mIds, tIds), of(slideSide, tIds, mIds), new Set(slides.keys()));
  root.slides = slideOrder.map((id) => slides.get(id) );

  // ---- ファイル ----
  const files                         = {};
  const fromTheirs           = [], removed           = [];
  const paths = [...new Set([...Object.keys(base.files), ...Object.keys(mine.files), ...Object.keys(theirs.files)])].sort();
  for (const path of paths) {
    const b = base.files[path], m = mine.files[path], t = theirs.files[path];
    const side = decide(choose(b, m, t), `file:${path}`, "file", `ファイル ${path}`, fileC);
    const sha = of(side, m, t);
    if (sha !== undefined) files[path] = sha;
    if (sha !== undefined && sha !== m) fromTheirs.push(path);
    if (m !== undefined && sha === undefined) removed.push(path);
  }

  const conflicts = [...rootC, ...orderC, ...slideC, ...elementC, ...fileC];
  if (conflicts.length > 0) return { ok: false, conflicts };
  const merged = root                      ;
  const deck = same(merged, theirs.deck) ? theirs.deck : same(merged, mine.deck) ? mine.deck : merged;
  return { ok: true, deck, files, fromTheirs, removed };
}

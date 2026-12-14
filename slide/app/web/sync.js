// Web 版の共同編集の確認（Muse が同じ branch の decks/<ID>/ へコミットした変更を、開いているページへ合流する）。DOM に依らない。
// デッキを読めた後に main.ts がデッキごとに 1 回起こし（離れるときに止める）、SYNC_INTERVAL_MS ごとに check を呼ぶ。手元版には起こさない。
// 1 回の確認（check）:
//   前の確認が走っている間と、エディタが保存中の間は何もしない（重ねて走らせない）。ほかの操作中は読むが、当てない。
//   branch の ref を ETag 付きで 1 回読む。304 なら一覧も blob も読まない。
//   変わった回だけ decks/<ID>/ のパスと blob SHA の一覧を読み、知っている一覧（接続口の known）と比べる。同じなら ETag だけ進める
//   （自分の保存の後や、デッキの外だけが変わった branch の変更では、外部変更にしない）。
//   違えば、増えたファイルと SHA が変わったファイルの blob だけを読み、外の版（held）として持つ。ETag は一覧を処理し終えてから進める。
//   テーマは確認の対象にしない（テーマの変更はページを開き直すまで反映されない）。
// 外の版の当て方（apply。blob を読み終えた後、await を挟まずにエディタの今の版を読み、合流し、取り込む）:
//   base は最後に同期した版（エディタの「最後に読んだ・保存した deck」と、接続口の知っている一覧）、mine は画面の deck（未保存の編集を含む）、
//   theirs は外の版。merge.ts の mergeVersions で合流する。
//   操作中（直接テキスト編集、ドラッグ、発表、保存中、Ipe のパネルが開いている）は持ったまま当てず、終わった時点（idle）で当てる。
//   合流できたら、未保存の編集の有無によらず反映する。接続口がファイルを取り込み（変わった .ipe だけ絵を作り直す）、
//   エディタが合流した deck を履歴の始めにし、最後に同期した版を外の版へ進める。自分の変更は未保存のまま残す（保存しない）。
//   コンフリクトがあれば当てずに知らせを出し、単位ごとに選ばれた側（picks）がそろったら、その時点の画面の版で合流し直す。
//   途中で新しい外の版が来たら、選んだ分を捨てて合流し直す。知らせは中身が変わったときだけ書き直す。
// 壊れた外の版（JSON でない、L1 を通らない、theme が今と違う）と、合流した deck が L1 を通らないときは、当てずに理由を 1 回だけ知らせる。
// 通信と GitHub の失敗も、今の画面を保ち、理由を最初の 1 回だけ知らせ、ETag を進めない。次に確認が通ったら知らせを消す。
// 保存の 409（確認と保存の間に外の変更が挟まった）は、上書きも繰り返しもせず、ETag を見ずに一覧から読み直して同じ合流へ回す（recheck）。
                                                 
                                                       
import { mergeVersions,                                         } from "./merge.js";

/** 確認の間隔（4 秒）。 */
export const SYNC_INTERVAL_MS = 4000;

/**
 * tick を SYNC_INTERVAL_MS ごとに呼ぶ時計を 1 つ起こす（timer を 1 回だけ呼ぶ）。返す関数で、その時計を止める（clear に timer の答えを 1 回だけ渡す。
 * 2 回目からは何もしない）。デッキを離れるとき（main.ts）に止める。
 */
export function startSync(
  tick            ,
  timer                                               = setInterval,
  clear                        = (id) => clearInterval(id                                  ),
)             {
  let id          = timer(tick, SYNC_INTERVAL_MS);
  let running = true;
  return () => {
    if (!running) return;
    running = false;
    clear(id);
    id = undefined;
  };
}

/** 知っている一覧。deckSha は deck.json の blob の SHA、files はほかのファイル（デッキからの相対パス → SHA）。 */
                                                         

/** deck.json の、一覧と読みの中での名前。 */
export const DECK_FILE = "deck.json";

/** decks/<id>/ の一覧（パスと SHA）を読む。deck.json が無ければ deckSha は空文字列。 */
export async function listRemote(client                           , id        )                 {
  const prefix = `decks/${id}/`;
  let deckSha = "";
  const files                         = {};
  for (const f of await client.listFiles(`decks/${id}`)) {
    const rel = f.path.slice(prefix.length);
    if (rel === DECK_FILE) deckSha = f.sha;
    else files[rel] = f.sha;
  }
  return { deckSha, files };
}

/** 読む必要のあるパス（増えたものと SHA が変わったもの）。deck.json は DECK_FILE。 */
export function changedPaths(known       , listing       )           {
  const out = listing.deckSha !== known.deckSha && listing.deckSha !== "" ? [DECK_FILE] : [];
  for (const [path, sha] of Object.entries(listing.files)) if (known.files[path] !== sha) out.push(path);
  return out;
}

const sameKnown = (a       , b       )          =>
  a.deckSha === b.deckSha && changedPaths(a, b).length === 0 && Object.keys(a.files).length === Object.keys(b.files).length;

/**
 * エディタの今の版。saved は最後に読んだ・保存した deck、version はその deck.json の SHA。
 * busy は操作中（直接テキスト編集、ドラッグ、発表、保存中）、saving は保存の要求が進行中。
 */
                                                                                                              

/** コンフリクトの 1 件（知らせの行）。picked は選ばれた側。 */
                                                                                                                   
/** エディタに出す知らせ。conflict は単位ごとに側を選ばせる、error は理由だけを出す。 */
                        
                                                                        
                                        

/** 合流の結果の取り込み。deck は合流した deck、saved は外の版の deck（最後に同期した版）、version は外の deck.json の SHA。 */
                                                                                                

/** エディタの口（src/editor/app.ts の EditorHandle の一部）。 */
                          
                           
                               
                                                 
                                            
                  
  

/** 外の版の読みと取り込みの口（接続口 backend.ts と GitHub のクライアント）。 */
                          
                                                   
                               
                                             
                                             
                 
                                                                               
                                                 
                                                                             
                                                                                                  
                                              
                                   
                                                           
                                          
  

/** 外の版（読み終えて、まだ当てていないもの）。deck は外の deck.json（変わっていなければ undefined = base のまま）。 */
                                                                                                       

                    
                       
                         
                                             
                           
                               
               
                          
                                      
  

/** busy は、エディタの外の操作中（Ipe のパネルが開いている）。 */
export function createSync(src            , editor            , busy                = () => false)       {
  let etag                    ;
  let running = false;
  /** 走っている確認の間に来た recheck（終わってから 1 回走らせる）。 */
  let again = false;
  let held                  ;
  let picks                       = {};
  let shown                        ;
  let shownKey = "";
  /** 出している error の知らせが通信・GitHub の失敗によるものか（次に確認が通ったら消す）。壊れた外の版の知らせは新しい版まで残す。 */
  let network = false;

  function show(notice                        , fromNetwork = false)       {
    network = fromNetwork;
    const key = JSON.stringify(notice ?? null);
    shown = notice;
    if (key === shownKey) return;
    shownKey = key;
    editor.showSync(notice);
  }
  /** 確認が通った: 通信の失敗の知らせを消す。 */
  const recovered = () => {
    if (shown?.state === "error" && network) show(undefined);
  };
  /** 新しい外の版を読めた: どの error の知らせも消す。 */
  const clearError = () => {
    if (shown?.state === "error") show(undefined);
  };

  /** 持っている外の版を当てる（await を挟まない）。操作中、または読みの後に自分の保存が挟まったら当てない。 */
  function apply()       {
    if (held === undefined) return;
    const snap = editor.snapshot();
    if (snap.busy || busy()) return;
    const known = src.known();
    if (known !== held.base) {
      // 読んだ後に自分の保存が通った。外の版を捨て、次の確認で一覧から読み直す。
      held = undefined;
      etag = undefined;
      return;
    }
    const theirsDeck = held.deck ?? snap.saved;
    const result = mergeVersions(
      { deck: snap.saved, files: known.files },
      { deck: snap.deck, files: known.files },
      { deck: theirsDeck, files: held.listing.files },
      picks,
    );
    if (!result.ok) {
      // 表示は picks なしのコンフリクトの全部（選んだ行には印を付ける）。
      const all = mergeVersions({ deck: snap.saved, files: known.files }, { deck: snap.deck, files: known.files }, { deck: theirsDeck, files: held.listing.files });
      const rows = (all.ok ? result.conflicts : all.conflicts).map((c) => ({ key: c.key, label: c.label, reason: c.reason, picked: picks[c.key] }));
      show({ state: "conflict", message: `外の変更とコンフリクトが ${rows.length} 件ある。単位ごとに、自分の版か外の版かを選ぶ`, conflicts: rows });
      return;
    }
    const problem = src.deckProblem(result.deck);
    if (problem !== undefined) {
      held = undefined;
      show({ state: "error", message: `外の変更を合流できない（合流した deck が検証を通らない）: ${problem}` });
      return;
    }
    const { listing, blobs } = held;
    held = undefined;
    picks = {};
    src.adopt(listing, blobs, result.removed);
    show(undefined);
    editor.adopt({ deck: result.deck, saved: theirsDeck, version: listing.deckSha, assets: src.assets(listing) });
  }

  /** 一覧を読み、変わっていれば blob を読んで外の版にする。ETag はここを終えてから進める（next）。 */
  async function fetchListing(next                    , force         )                {
    const base = src.known();
    const listing = await src.listRemote();
    if (src.known() !== base) return;
    if (sameKnown(listing, base)) {
      etag = next;
      if (held !== undefined) {
        held = undefined;
        picks = {};
        if (shown?.state === "conflict") show(undefined);
      }
      clearError();
      return;
    }
    if (!force && held !== undefined && held.base === base && sameKnown(held.listing, listing)) {
      etag = next;
      recovered();
      return apply();
    }
    if (listing.deckSha === "") {
      etag = next;
      return show({ state: "error", message: `外の版に ${DECK_FILE} が無い。今の画面のまま続ける` });
    }
    const paths = changedPaths(base, listing);
    const blobs = new Map                    ();
    for (const path of paths) blobs.set(path, await src.readBlob(path === DECK_FILE ? listing.deckSha : listing.files[path]));
    if (src.known() !== base) return;
    let deck                     ;
    const deckBytes = blobs.get(DECK_FILE);
    if (deckBytes !== undefined) {
      let json         ;
      let problem                    ;
      try {
        json = JSON.parse(new TextDecoder().decode(deckBytes));
        problem = src.deckProblem(json);
      } catch {
        problem = `${DECK_FILE} が JSON として読めない`;
      }
      if (problem !== undefined) {
        etag = next;
        held = undefined;
        return show({ state: "error", message: `外の変更を当てない（${problem}）。今の画面のまま、次の新しい版を待つ` });
      }
      deck = json           ;
    }
    // 新しい外の版。前に選んだ側は捨てて合流し直す。
    if (held === undefined || !sameKnown(held.listing, listing)) picks = {};
    held = { base, listing, deck, blobs };
    etag = next;
    clearError();
    apply();
  }

  async function run(force         )                {
    if (running) {
      if (force) again = true;
      return;
    }
    if (editor.snapshot().saving) {
      editor.checked();
      return;
    }
    running = true;
    try {
      if (force) {
        await fetchListing(etag, true);
      } else {
        const state = await src.branchState(etag);
        if (!state.changed) {
          recovered();
          apply();
        } else {
          await fetchListing(state.etag, false);
        }
      }
    } catch (e) {
      const message = src.failure(e);
      if (message === undefined) throw e;
      // 失敗が続く間は、最初の知らせのまま書き直さない。
      if (!(shown?.state === "error" && network)) show({ state: "error", message: `外の変更を確かめられない: ${message}。今の画面のまま続ける` }, true);
    } finally {
      running = false;
      editor.checked();
    }
    if (again) {
      again = false;
      await run(true);
    }
  }

  return {
    check: () => run(false),
    recheck: () => run(true),
    idle: () => {
      if (!running) apply();
    },
    pick(key, side) {
      picks = { ...picks, [key]: side };
      apply();
    },
  };
}

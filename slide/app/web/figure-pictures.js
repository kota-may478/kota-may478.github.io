// 図の絵の置き場。デッキの図（デッキからの相対パス）ごとに、版と、絵の状態（PictureState）を持つ。DOM に依らない。
// 絵を作る関数（render）は外から受ける（ページは figure-render.ts の隠した Ipe、テストは偽の関数）。
// 状態の移り変わりは次の 3 つと、消えた図を外す remove だけ:
//   同じ版の setVersion     変化なし（pending に戻さない。render も呼ばない）
//   新しい版の setVersion   pending にして、render の待ち行列に積む。render は 1 つずつ順に走り、結果で ready か failed になる
//   古い版の遅い結果        捨てる（新しい版の状態を上書きしない）。走る前に新しい版が来た古い版は、render を呼ばずに飛ばす
// 状態が変わるたびに onChange の関数を呼ぶ（ページは舞台の再描画と、状態の一覧の更新をする）。聞き手の例外は console.error に出し、
// 置き場と待ち行列は止めない。
// 絵（Picture）は src/render/ipe.ts の型のまま持つので、舞台を描く共通の部分（renderForEditor の ipe の引数）にそのまま渡せる。
// あわせて、Ipeパネルの状態の 1 行（figureStatus。3 語のどれかと、ログの欄の字）を決める純関数を持つ（DOM に依らない）。
                                                

/**
 * 文字の組版の結果。typeset は文字を組めた、none は文字が無い（組版が要らない）、untypeset は組めなかった理由（絵は線と形だけ）。
 * 未組版として扱う（出力を断る、字形を外す）のは、理由を持つ untypeset の形だけ。
 */
                                                                   
/** 図の絵の状態。 */
                          
                       
                                                        
                                       
/** 絵を作った結果（pending を除く状態）。 */
                                                                  
/** 図のバイト列から絵を作る関数。path はデッキからの相対パス。例外は failed（理由は例外の文言）にする。 */
                                                                                  

                              
                                         
                                                                     
                                        
                                                
                                                                              
                             
                           
                                                                  
                                    
                                     
  

export function figurePictures(render              )                 {
  const entries = new Map                                                  ();
  const listeners                                                  = [];
  /** 待ち行列の末尾（render を 1 つずつ順に走らせる）。 */
  let queue                = Promise.resolve();

  function set(path        , version        , state              )       {
    entries.set(path, { version, state });
    for (const cb of listeners) {
      // 聞き手が投げても、ほかの聞き手と待ち行列は止めない。
      try {
        cb(path, state);
      } catch (e) {
        console.error("図の絵の状態の聞き手が例外を投げた", path, e);
      }
    }
  }

  const current = (path        , version        ) => entries.get(path)?.version === version;

  async function run(path        , version        , bytes            )                {
    if (!current(path, version)) return;
    let result          ;
    try {
      result = await render(path, bytes);
    } catch (e) {
      result = { kind: "failed", reason: (e         ).message };
    }
    if (current(path, version)) set(path, version, result);
  }

  return {
    setVersion(path, version, bytes) {
      if (current(path, version)) return;
      set(path, version, { kind: "pending" });
      // 鎖を reject で終わらせない（終わると以後の図がずっと pending のまま残る）。
      queue = queue.then(() => run(path, version, bytes)).catch((e) => console.error("図の絵の待ち行列で例外", path, e));
    },
    remove(path) {
      entries.delete(path);
    },
    state: (path) => entries.get(path)?.state,
    onChange(cb) {
      listeners.push(cb);
    },
    states: () => [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([path, e]) => [path, e.state]),
  };
}

/** Ipeパネルの状態の 1 行の語（この 3 つだけ）。 */
                                                   

/** 選択欄の図が、パネルの開いた枠で開いているときの印。 */
                         
                                  
                   
                                                  
                       
                     
                       
                     
                  
                                                                           
                                             
  

/** 組版サービスが無いときに、組めなかった理由へ添える字。 */
export const UNCONFIGURED_NOTE = "線と形の編集と保存はできる";

/**
 * 選択欄の図の状態の 1 行（3 語のどれか）と、ログの欄の字。上の行が先に効く:
 *   開いていて未保存（Ipe の中、または最後の保存の失敗）   組版未完了  保存していない変更がある旨。保存の失敗ではその理由
 *   開いていて、組版か保存の要求が飛んでいる              組版未完了  組版している旨、または保存している旨
 *   開いていて、直近の組版が失敗したまま                  組版未完了  その組版のログの抜き出し
 *   図ごとの状態が無い、または準備中                      組版未完了  空
 *   表示できない                                          組版未完了  その理由の全文
 *   文字を組めなかった                                    組版未完了  その理由（組版サービスが無いときは UNCONFIGURED_NOTE を添える）
 *   表示中で、文字が無い                                  組版不要    空
 *   表示中で、文字が組めた                                組版完了    開いた枠の直近の組版のログ（無ければ空）
 * state は選択欄の図の図ごとの状態（無ければ undefined）、open はその図が開いた枠で開いているときだけの印、
 * latexConfigured は組版サービスが設定されているか。
 */
export function figureStatus(state                          , open                       , latexConfigured         )                                    {
  if (open !== undefined) {
    if (open.saveFailure !== undefined) return { word: "組版未完了", log: open.saveFailure };
    if (open.unsaved) return { word: "組版未完了", log: "保存していない変更がある" };
    if (open.typesetting || open.saving) {
      const doing = [...(open.typesetting ? ["組版している…"] : []), ...(open.saving ? ["保存している…"] : [])];
      return { word: "組版未完了", log: doing.join("\n") };
    }
    if (open.lastTypeset !== undefined && !open.lastTypeset.ok) return { word: "組版未完了", log: open.lastTypeset.log };
  }
  if (state === undefined || state.kind === "pending") return { word: "組版未完了", log: "" };
  if (state.kind === "failed") return { word: "組版未完了", log: state.reason };
  if (typeof state.text === "object") return { word: "組版未完了", log: latexConfigured ? state.text.untypeset : `${state.text.untypeset}。${UNCONFIGURED_NOTE}` };
  if (state.text === "none") return { word: "組版不要", log: "" };
  return { word: "組版完了", log: open?.lastTypeset?.log ?? "" };
}

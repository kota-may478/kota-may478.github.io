// 図の絵の置き場。デッキの図（デッキからの相対パス）ごとに、版と、絵の状態（PictureState）を持つ。DOM に依らない。
// 絵を作る関数（render）は外から受ける（ページは figure-render.ts の隠した Ipe、テストは偽の関数）。
// 状態の移り変わりは次の 3 つと、消えた図を外す remove だけ:
//   同じ版の setVersion     変化なし（pending に戻さない。render も呼ばない）
//   新しい版の setVersion   pending にして、render の待ち行列に積む。render は 1 つずつ順に走り、結果で ready か failed になる
//   古い版の遅い結果        捨てる（新しい版の状態を上書きしない）。走る前に新しい版が来た古い版は、render を呼ばずに飛ばす
// 状態が変わるたびに onChange の関数を呼ぶ（ページは舞台の再描画と、状態の一覧の更新をする）。聞き手の例外は console.error に出し、
// 置き場と待ち行列は止めない。
// 絵（Picture）は src/render/ipe.ts の型のまま持つので、舞台を描く共通の部分（renderForEditor の ipe の引数）にそのまま渡せる。
                                                

/** 文字の組版の結果。typeset は組版した（文字の無い図を含む）、untypeset は組版できなかった理由（絵は線と形だけ）。 */
                                                          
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

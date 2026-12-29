// デッキとテーマのデータの形。
// RawDeck は deck.json をスキーマ（L1）に通した直後の形で、書かれた差分だけを持つ。
// ResolvedDeck は theme → スロット → 要素 の継承を解決した形で、全項目が確定している。
// 外部データの検査は読み込みの境界（L1）だけで行い、以降のコードはこの型を信頼する。
// 計算データ（JSON / CSV）は src/model/data.ts が正規形 DeckData に読み、問題は LoadedData.problems に持つ。
// 値は標準の 9 点の係数 STANDARD_FACTORS と anchoredRect だけを置く（ブラウザのエディタも値で読むので、型のほかは import しない）。
                                                                                    

export const STANDARD_ANCHORS = [
  "top-left", "top", "top-right",
  "left", "center", "right",
  "bottom-left", "bottom", "bottom-right",
]         ;
                                                               
                                                   

export const LAYOUT_NAMES = [
  "1段組み_なし", "1段組み_上_下", "1段組み_下",
  "2段組み_なし", "2段組み_上_下", "2段組み_下",
  "3段組み_なし", "3段組み_上_下", "3段組み_下",
  "白紙", "縦2分割",
]         ;
                                                       

                                                            
/** テーマの文字スタイルの名前。table は表のセルの文字（スロットの役割ではない）。 */
                                                          
                                                            
/** 表の列の揃え（両端揃えは無い）。 */
                                                     
/** 色トークン名（theme の colors のキー）。 */
                           

/** ステージ座標（中心が原点、右と下が正）の矩形。x, y は左上。 */
                                                                  

/** 標準の 9 点の、矩形の中での相対位置（0 = 左・上、1 = 右・下）。 */
export const STANDARD_FACTORS                                          = {
  "top-left": [0, 0], "top": [0.5, 0], "top-right": [1, 0],
  "left": [0, 0.5], "center": [0.5, 0.5], "right": [1, 0.5],
  "bottom-left": [0, 1], "bottom": [0.5, 1], "bottom-right": [1, 1],
};

/** アンカーで表した位置（舞台座標、中心原点）を、左上を表す矩形にする。 */
export function anchoredRect(anchor                , x        , y        , w        , h        )       {
  const [fx, fy] = STANDARD_FACTORS[anchor];
  return { x: x - fx * w, y: y - fy * h, w, h };
}

// ---- 計算データ ----

/** 正規形の 1 行（列名 → 値）。CSV の値は文字列のまま持ち、数値は使う場所で readNumber で読む。 */
                                
/** データ id → 系列名 → 行の列。単一系列のファイル（JSON の配列形、CSV）は、系列名がデータ id。 */
                                                                 
/** 読み込んだデータと、読めなかったデータ id ごとの問題（無い、フォルダの外、パースできない）。 */
                                                                                             
/**
 * path の系列への結びつけ。source はデータ id、name は系列名（省くとデータ id）。
 * x, y, status は列名。frame は写像先の枠（ステージ座標）、domain はデータの範囲の明示。
 */
                                                                                                                                         

// ---- theme.json ----

/** 文字の太さ。同梱した実体（vendor/fonts/static/）の太さだけ。 */
                                   
                                                                                                               
/** 箇条書き。markers のどれかで始まる行が箇条書きの行で、前に行がある箇条書きの行の上に gapPt の間を空ける。 */
                                                               
/** デッキの言語。描画の lang 属性になり、省略時は ja。 */
                                   
/** スロットの文字の内側余白（units）。x は左右、y は上下。 */
                                                 
/** スロットの文字の上下寄せ。 */
                                                     
/** 文字の置き方。省くと内側余白 0、上寄せ。枠の外形（Rect）は変えない。 */
                                                                               
/** スロットの矩形（舞台座標、中心原点）。 */
                                                                                 
/** 表の見た目（テーマの最上位の table。省くと TABLE_DEFAULTS）。headerWeight は見出しの行の太さ、cellPadding はセルの内側余白、ruleWidth は罫線の太さ（units）。 */
                                                                                                

                     
               
                                                               
                                                             
                    
                                             
                                           
                      
                                                        
                    
                                                        
                                                                                     
                                                                
                                             
                                                                   
               
                                                                               
                                
                           
                                      
                           
    
                                      
                            
  

// ---- theme.json の animation ----

/** プレイヤーが実装する動きの種類。 */
                                                                                                
/** cubic-bezier の 4 値 [x1, y1, x2, y2]。 */
                                                      
                                                                                 
                                                                                                      
                                                                 
/** プリセットの種類。deck の TransitionRef は種類ごとの presets の名前を指す。 */
                                                                    

                              
                                  
                         
                     
                                       
            
                                       
                                          
                                             
                                       
    
  

// ---- deck.json（差分だけ） ----

/** ステージ座標（中心が原点、右と下が正）の点。 */
                                     

/** プリセット名、または { preset, durationMs }（そのプリセットの長さの上書き）。 */
                                                                            

/** 経路移動。from と to は path の全長に対する位置の割合。 */
                                                                

/** キーフレーム。t はステップ開始からのミリ秒。x, y は舞台座標（中心原点）の要素の anchor の点。 */
                                                                                                                        

/** 位置・大きさ・不透明度とステップ内再生の項目。基本の層と state に共通。 */
                    
                                                 
                   
                  
                         
  

/**
 * 文字の一部の書式（text 要素だけ）。start と end は text の UTF-16 の位置（end は含まない）。
 * 範囲・順序・書式の有無の食い違いは L2 の text-runs が報告する（L1 は型だけを見る）。
 */
                                                                                                      

/** 色と文字の項目。どの種類が書けるかはスキーマ（L1）が決める。runs は同じ層の text の書式。 */
                                                                                                                    

/** 系列に結びついた path の表示上限（x 列のデータ値）。ステップの上限は、それまでに重ねた xMax の最大値。 */
                                    

/** 基本に重ねる差分。at のステップから効く。 */
                                                                              

                                
             
                                                                      
                     
                
                  
             
                    
                       
                         
                            
                        
                      
  

                                      
                                                                                                                                                        
                                                                                                                        
                                                      
                                  
                                                                   
                                                                                                                                                  
                                                                                                                     
                                                                                                             
                                                                                        
                                                                                                                   
  
                                             

                        
             
                     
                       
                                         
                       
                     
                             
                      
                                               
                         
  

                                                                                                                                    

// ---- 継承を解決した後 ----

/** 解決済みのプリセット。effect は morph には無い。distance は slide-* でだけ使う（units）。 */
                                                                                                        

/**
 * anchor の点の、要素の矩形の左上からの位置を (fx·w + cx, fy·h + cy) で表したもの。
 * 標準の 9 点は fx, fy だけ、ipe-origin は定数の cx, cy を使う。
 */
                                                                              

/** キーフレームを動かせる項目。x, y は anchor の点。 */
                                                           
/** 1 項目の軌道。最初のキーは t = 0 の開始値。easing はそのキーへ向かう区間の easing 名。 */
                                                                                             

/** ステップに入ったときのステップ内再生。 */
                  
                                          
                                                              
                       

/** 種類が使う色の欄のトークン（text と math は color、shape は fill と stroke、path は stroke、region は color、table は color・fill・stroke）。 */
                                                                          

/**
 * あるステップの静的な状態。draw は path だけが持つ描き進みの割合（見える先頭の折れ線の長さ ÷ 全長。省略は 1）。
 * runs は text の書式で、text を書いた層の runs（空なら持たない）。
 * motionAxes は、位置が motion で決まっている軸（折れ線上の点は一般に小数なので、L2 の規則 grid はその軸の位置を見ない）。
 * motion を重ねた層で両軸に立ち、後の層が x（y）を書くか、キーフレームがその軸の最終値を書くと、その軸だけ外れる。無ければ持たない。
 * 検証のための印で、プレイヤー用データ（render/html.ts の playerData）には写さない。
 * rect は舞台座標（中心原点）の左上の矩形。
 */
                                                                                                                                                           
/** 位置の軸。 */
                             

                       
             
                                
                           
            
                   
                                   
                      
                       
                         
                            
                        
                               
                  
  

/** 解決済みの文字の置き方。スロットを持つ text と math はスロットの値、持たないものは内側余白 0・上寄せ。 */
                                                                          
                                                                                                                                                                       
                                                                                                                                                
/** src はデッキのフォルダからの相対パスのまま、srcPath は絶対パス。 */
                                                                                         
                                                                                             
/** 動画。src はデッキのフォルダからの相対パスのまま、srcPath は絶対パス。loop と muted は省くと false。 */
                                                                                                                            
/**
 * 表。rows は書かれたまま（行の列数がそろわないのは L2 の table-shape）。columns は最も長い行の列数。
 * colWidths と align は長さ columns にそろえた値（書かれた長さが合わなければ等分・左揃え）。文字の大きさ・行間・太さは textStyles.table、
 * 見出しの太さ・内側余白・罫線の太さはテーマの table（省けば TABLE_DEFAULTS）。
 */
                                              
                                                                                                              
                                                                          
  
                                                                                                               
/**
 * 系列の引き当ての結果。
 *   ok: 系列がある。no-source: deck の data に source が無い。bad-file: データファイルが読めない（data-file）。
 *   no-series: ファイルに系列名が無い。
 */
                                                                        
/**
 * 系列に結びついた path の解決結果。rows は ok のときだけ。expansion は ok でなければ空。
 * limits と shown は、ステップごとの表示上限（xMax が無ければ undefined）と見える点の数。
 */
                              
                         
               
                     
                              
                             
                                 
                  
  
/** points は舞台座標（中心原点）。系列に結びついた path では、展開後の全点。 */
                                                                                                                                             
                                                                                                                            

                                                                                                                                                                        

                             
             
                     
                    
                                                    
                      
                    
                                       
                             
                                            
                          
                              
  

                                                                                                                                   

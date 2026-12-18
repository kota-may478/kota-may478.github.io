// デッキのページ（親）と、その中の iframe（ipe/frame.html、入口 ipe-frame.ts）の間の口の型。実行するコードは持たない。
// 親は window[HOST_KEY]（Map: 枠の ID → FrameSpec）に口を置き、iframe の src に ?figure=<図>&frame=<枠の ID> を付ける。
// iframe の入口は親の口を受け取ってから、無改造の Ipe（ipe/assets/index.js）を読む。親と iframe は同じ出どころ。
// 口には関数だけを置く。GitHub の鍵と組版サービスの合言葉は親のクライアントの中にあり、値として iframe へは渡さない。

/** 親の window に口を置く名前。 */
export const HOST_KEY = "absmIpeFrames";

/** Ipe の WASM の仮想ファイル（使う分だけ）。 */
                     
                                                             
                                     
                                                           
                            
  

/** 無改造の Ipe（IpeUi）のうち、親が使う部分。 */
                         
                     
                             
                                            
                                          
                                         
                                                    
                                                            
                                                                                      
                                                               
                                                    
                                                       
                                         
                                                     
                                                                     
  

/** 1 つの iframe への口。 */
                         
                                                                                     
                                                
                                                                                                                 
                 
                                                                                       
                                                  
     
                                                                   
                                                                   
     
                                    
  

                                               

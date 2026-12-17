// エディタのブラウザ側（DOM の処理）。編集の中身はすべて core.ts と ops.ts の純関数、画面の状態の決め方は view.ts の純関数で、
// ここは画面との受け渡しだけを持つ。
// 読み書きの相手は接続口（backend.ts の EditorBackend）で、startEditor に渡す。手元版は client.ts が httpBackend を、
// Web 版は src/web/main.ts が GitHub API の接続口を渡す。この module は読み込んだ時点で画面の部品を引き、キーとボタンを受け付けるので、
// 殻（page.ts）を置いたページで、エディタを起こす直前に読み込む。
// 描画はプレイヤーと同じもの: 接続口が renderStage で描いた舞台の HTML を置き、プレイヤー用データに expandPlayerSeries をかけ、
// runtime.ts の applyStaticStep で表示中のステップの静的な状態を当てはめる。選択枠・ハンドル・ガイド・枠ドラッグの枠は舞台の外側の層（.ed-overlay）に描く。
// サムネイル（thumbs.ts）も同じ舞台の HTML の section を複製して最終ステップを当てる（新しい描画経路は作らない）。選んでいるスライドに
// ステップが 2 つ以上あれば、そのサムネイルの下にステップごとの小さいサムネイル（同じ複製にそのステップを当てたもの）を出し、押すとそのステップへ移る。
// 選択は複数持てる（id の配列。Google スライド型）:
//   要素の上の 1 回目のクリックは選択、選択済みの要素の上のドラッグは移動、ダブルクリックで直接テキスト編集。Ctrl（Mac では Cmd も）のクリックは足し引き
//   （Shift を併用していても Ctrl か Cmd があれば足し引き。Shift だけのクリックと枠は修飾なしと同じ）。修飾キー付きのダブルクリックでは編集を開かない。
//   ただし文章（text）の描かれた字の行の塊の上（舞台の .text の文字の Range の矩形。要素の辺から画面上 4px より内側）を Ctrl・Cmd なしで押すと、
//   その要素だけを選んで、その時点から直接テキスト編集を開き、カーソルを押した字の位置に置く（押したまま動かせば文字の選択。要素は動かない）。
//   枠の空き部分と縁、編集できない文章、数式、2 つ以上の選択の一員は今までどおりオブジェクトとして扱う。数式はダブルクリックだけで開く。
//   空き場所からのドラッグは枠（ぶつかった要素を選ぶ。表示中のステップで見えている要素だけ。Ctrl・Cmd なら足し引き）。動きが 4px 未満ならクリックで、
//   選択を外す（Ctrl・Cmd なら保つ）。
//   複数の移動（ドラッグと矢印。スナップは外接矩形）・削除・複製・コピーと貼り付け・重ね順・位置整理・等間隔・文字の揃えは select.ts の純関数を通す。
//   位置と大きさは 1 pt グリッド（src/model/grid.ts）に乗せる: ドラッグは 1 pt 刻み（許容差の内では境界・中心線・他要素の基準点へ寄る）、
//   リサイズは矩形全体、数値入力の x, y, w, h はその項目だけをそろえて書く（core.ts）。吸着を切る口は無い。
//   動画（video）: 選んでいない動画の <video> は操作を受けない（1 回目の押下は選択と移動）。動画 1 つだけを選んでいるときだけ、その <video> が
//   操作部品を使える。そのときも要素の辺から画面上 12px の帯とリサイズのつまみは移動・リサイズで、帯より内側の押下は動画に渡す。
//   表（table）: 1 回目のクリックは選択と移動（字の上から編集を開く入口は表には広げない）。セルのダブルクリックでそのセルの文を直接編集する。
//   選んだ表で最後に押したセルが「対象のセル」で、重ねる層に枠（[data-table-cell]）を出し、書式パネルの行と列の追加・削除の基準にする。
//   動かせない要素が混ざる操作は、一部だけを動かさず、理由を出して全体を断る。リサイズとインスペクタの欄は 1 つだけ選んでいるときだけ。
// 位置整理の揃える相手は、複数選択なら「選択範囲」（既定）か「スライド」、1 つならいつも「スライド」（今までの舞台への整列）。
// deck を確定して変えるたびに（commit。どの編集もここを通り、履歴の 1 件になる）接続口の render で検証と描画を求め、古い応答は通し番号で捨てる。
// commit・Undo・Redo の後は、view.ts の settlePosition でスライド・ステップ・選択を範囲へ寄せる。
// 応答が舞台を返さなかったとき（L1 の違反、描画の例外）は、舞台が今の deck と合わないので、キャンバスの選択・移動・リサイズを止めて
// 理由を出す。インスペクタ・要素の一覧・Undo / Redo は使える。次に舞台が返ったら戻す。
// 保存の入口（ボタンと Ctrl+S）は、インスペクタの欄にフォーカスがあれば先に確定させ（blur で change）、core の saveGate にかける。
// 検証の応答を待っている間は保存待ちに入り、応答が届いたら同じ判定で保存するか取り消す。
// 最後に読んだ・保存した deck の参照と今の deck が違う間は「未保存」と出す（beforeunload の確認は出さない）。
// 保存状態（view.ts の saveStatus）は上部に文言で出す（未保存・保存中・保存済み HH:MM・自動保存済み HH:MM・失敗の理由・409）。
// 409 の競合中だけ「deck.json を書き出す」を出す（今の画面の deck を format.ts の固定の整形でダウンロードさせる。図は対象外。保存はしない）。
// 発表（present.ts）と発表用 HTML の出力（接続口に exportHtml があるときだけ）と PDF の出力（両方の版。ページの中で作る）は、画面の deck
// （未保存の編集を含む）と、最後の検証が返した舞台・プレイヤー用データ・図の状態を使い、保存しない。可否は core の outputGate で決め
// （PDF は発表用 HTML の出力と同じ門）、検証待ちなら保存と同じく待ちに入る。PDF は測る層（print.ts）を作り、見えている動画に静止画を置いて
// （pdf-video.ts）測り（pdf-measure.ts）、層を片付けてから PDFKit で描き（pdf-draw.ts）、<デッキの ID>.pdf をダウンロードさせる。
// 動画そのもの（Screen 注釈と添付）は、ファイルのメニューの「PDF を出力（動画を含む）」で出したその 1 回だけ含める（上部の PDF 出力のボタンと
// 「PDF を出力」は含めない。選んだことは保存しない）。エディタの状態（選択・スライド・ステップ・倍率・未保存）は変えない。
// 発表中・直接テキスト編集中・欄の入力中は、エディタのキー操作を処理しない（Ctrl+S は欄の入力中も保存する）。
// 文言（[data-message]）は種類（成功・失敗・その他）を data-message-kind に持ち、色は種類で決まる（page.ts。成功 my_b・失敗 my_r・その他 my_g）。
// 自動保存の口（EditorHandle.autosave）は core の autosaveGate で判定し、保存するときだけ保存の入口と同じ save() を通る。
// 文字の一部の書式（runs）: 書式パネルの文字揃えの下に、太字・斜体・色（テーマの色トークンの色見本。背景のトークンは除く）・色を外す
// の口を置く。直接編集中の text 要素でだけ押せ、押下でフォーカスを奪わない（blur で確定しない）。確定は文と runs を 1 回で置く（履歴の 1 件）。
// 素材のアップロード（接続口に uploadAsset があるとき = Web 版だけ）: 「挿入」の「素材をアップロード…」で画面（upload-dialog.ts）を開く。
// 上げている間は保存と自動保存と共同編集の合流を重ねない。上げた後は素材の一覧を進め、追加の口を作り直して上げたファイルを選んだ状態にする
// （要素は自動で足さない）。外の変更の取り込み（adopt）の後も、同じ setAssets で追加の口を作り直す。
// ipe の実寸: 描画の応答の ipeSizes（units）を持ち、ipe を足すときは実寸が分かれば実寸で置く（分からなければ今までどおり 640×360）。
// ipe を 1 つ選び、実寸が分かっていて w と h が合わないときだけ、インスペクタに「実寸に戻す」を出す（基本の層の w と h。履歴の 1 件）。
// ボタン [data-ipe-real-size-for="<要素の id>"] は基本の層の w と h を書けるときだけ置き、描画のたびに出すかどうかを合わせる
// （出ている間だけ data-ipe-real-size="<W>x<H>" を持つ）。
// ドラッグ中は DOM の矩形（要素の箱と選択枠）だけを動かし、離したときに core の操作で deck を変える（1 回のドラッグが履歴の 1 件）。
// 右の作業パネルは、レールのタブを押したときだけ開閉する（要素の選択、スライドの切り替え、違反の発生では開かない）。
// 狭い画面（幅 < 960px。判定は narrow.ts の NARROW_QUERY の媒体クエリだけ）では、サムネイルの列を既定で閉じ、レールの先頭の
// 「スライド」のボタンで重ねて開閉する。スライドかステップのサムネイルを選ぶ、Esc、パネルを開くと閉じる（並べ替えのドラッグでは閉じない）。
// サムネイルとパネルの開閉は 1 つの状態（narrow.ts の Shell）に持ち、変えるのは dispatchShell だけ（遷移は narrow.ts の shellStep）。
// 開閉の状態は deck.json に書かない。印刷のメディアの間は幅の変化で状態を変えず、印刷が終わった後に知らせ直す。
// 倍率は、倍率の入口を操作したときだけ変わる（スライド・ステップの切り替え、編集、Undo では保つ）。入口はメニュー（合わせると離散の百分率）と、
// キャンバスの上の Ctrl+ホイール（トラックパッドのピンチも同じ形で届く）と、キャンバスの上の 2 本の指（touch）。Ctrl+ホイールは Chrome 自体の
// 拡大を止めて、スライドだけを連続的に拡大縮小し、スクロールできる範囲でカーソルの下の舞台の点を動かさない。素のホイールとキャンバスの外は今までどおり。
// 自由倍率の範囲は、下限が合わせる倍率と 25% の小さい方（view.ts の zoomFloor。スマホ幅で合わせた状態から動かしても 25% へ跳ばない）、上限が 400%。
// 2 本指（キャンバス全体。スライドの上と灰色の部分。幅では切らない）: 指だけを数え（ペンとマウスは数えない）、間隔の比で自由倍率を連続に変え
// （view.ts の pinchZoom。始めた時点の倍率と間隔が基準）、2 本指の中心の下の舞台の点を保ち、中心が動いた分も送る。指の相は 1 つの状態
// （TouchPhase。idle / pinch / wait）に持つ。2 本目が来たら、直接テキスト編集を確定して閉じ、進行中のドラッグを確定せずに捨て（abortDrag。
// 履歴に入れず、選択は 1 本目を置いた時点のまま）、灰色の部分の「触って離すと選択を外す」も取り消す。3 本目以降は無視し、1 本に戻っても
// 全部離すまで何も始めない（wait）。未保存の確認の層・素材のアップロードの画面・メニューが開いている間と発表中は始めない（1 本目の押下の時点で
// 開いていたら、その押下でメニューが閉じても始めない。それでも 2 本目でドラッグと灰色の部分の記録は捨て、wait にする）。
// 拡大・縮小は見るための操作で、deck・履歴・保存の要否・選択・スライドとステップを変えない。
// 選択した Ipe の図を開く口は、startEditor の引数 openFigure があるとき（Web 版）だけ出す。手元版は figure コマンドの案内だけを出す。
// 共同編集の口（Web 版の src/web/sync.ts だけが使う。手元版は呼ばず、動きは今と同じ）:
//   EditorHandle の snapshot（今の deck、最後に読んだ・保存した deck、版、操作中か）、adopt（外の版と合流した deck を履歴の始めにし、
//   最後に同期した版を外の版へ進める。表示中のスライドは id で保ち、ステップと選択も保つ）、showSync（知らせ）、checked（確認が済んだ）。
//   EditorOptions の onIdle（直接テキスト編集・ドラッグ・発表・保存が終わった）と onSaveConflict（保存が 409。渡したときは手元版の
//   「読み込み直すまで保存できない」状態にせず、口を呼ぶ）と onPick（知らせでコンフリクトの側を選んだ）。
//   未解決のコンフリクトの間は、保存の門が断り、自動保存は conflict を答え、「deck.json を書き出す」を出す。
// deck の値を画面に出すときは textContent を使う（innerHTML に入れるのは、接続口が返した舞台の HTML と、icons.ts の定数だけ）。
//
// 場面のスクリプト（src/editor/e2e.ts、src/web/e2e.ts）が使う目印。body に出す名前と、部品に付ける名前は重ねない
// （例外は、body と一覧の層の両方にある data-deck-list〔src/web/deck-list.ts〕と、発表の層の data-step〔present.ts〕）:
//   body[data-loaded="1"]                    最初の検証と描画が済み、画面が操作できる（読み込み完了）
//   body[data-render-requested] と body[data-render-done]
//                                            求めた検証の通し番号と、反映した検証の通し番号。等しければ検証完了
//   body[data-save-count] と body[data-save-result]
//                                            済んだ保存の要求の数と、最後の応答の状態コード（200 / 409 / 422 / 0 = 通信の失敗）
//   body[data-save-refused]                  保存の入口が saveGate に断られた回数（保存待ちにも入らなかったもの）
//   body[data-save-pending="1"]              保存待ち（検証の応答が届いたら保存する）
//   body[data-unsaved="1" | "0"]             保存していない変更があるか。[data-unsaved-note] がその表示
//   body[data-save-kind="saved" | "unsaved" | "saving" | "failed" | "conflict"]
//                                            保存状態。[data-save-status] がその文言
//   body[data-stale="1" | "0"]               舞台が今の deck と合わない（キャンバスの操作は止まる）。[data-stale-note] が理由
//   body[data-panel-open="format" | "elements" | "figures" | "violations" | ""]
//                                            開いている作業パネルのタブ（空なら閉じている）
//   body[data-violation-count]               違反の件数（描けない理由も 1 件に数える）。[data-rail-badge] がレールの印
//   body[data-narrow="1" | "0"]              狭い画面か（幅 < 960px）
//   body[data-thumbs="open" | "closed"]      狭い画面でサムネイルの列を重ねて開いているか。[data-thumbs-toggle] がその開閉のボタン（aria-pressed）
//   body[data-zoom-mode="fit" | "50" | … | "custom"]
//                                            倍率の選び方（custom は Ctrl+ホイールか 2 本指の自由倍率）。[data-zoom-label] が実倍率の表示、[data-frame] の data-scale が実倍率
//   body[data-clipboard="1" | "0"]           ページ内のコピーがあるか
//   body[data-text-editing="1" | "0"]        直接テキスト編集中か
//   body[data-touch-phase="idle" | "pinch" | "wait"]
//                                            キャンバスの上の指の相（idle は 0〜1 本の通常、pinch は 2 本指の拡大・縮小中、wait は全部離すまで何もしない）
//   body[data-selected-count]                選んでいる要素の数
//   body[data-current-step] と body[data-step-count]
//                                            表示中のステップと、表示中のスライドのステップの数（ステップが 1 つのスライドでも 0 と 1）
//   body[data-arrange-to="selection" | "slide"]
//                                            配置のメニューの「揃える」の、今効いている揃える相手
//   body[data-leave-confirm="open" | "closed"]
//                                            デッキ一覧へ戻るときの未保存の確認の層（[data-leave-dialog]）が出ているか（Web 版。出したことが無ければ無い）
//   body[data-op-refused]                    操作が断られた回数（理由は [data-message]）
//   body[data-deck-export-count]             409 の後に deck.json を書き出した回数
//   [data-action="save" | "undo" | "redo"]   保存・元に戻す・やり直すのボタン（保存を断るときは disabled）
//   [data-action="present" | "export" | "pdf"]
//                                            発表と、発表用 HTML の出力と、PDF の出力のボタン（門が断るときは disabled。発表用 HTML は接続口に exportHtml が
//                                            あるときだけ見せる。PDF は両方の版で見せる。狭い画面では発表用 HTML と PDF のボタンを CSS で出さず、
//                                            ファイルのメニューの同じ命令から届く）。ファイルのメニューの「PDF を出力（動画を含む）」（data-menu-item="pdf-video"）は
//                                            同じ門で、動画を含める PDF をその 1 回だけ出す
//   [data-action="export-deck"]              409 の競合中と、共同編集の未解決のコンフリクトの間だけ見える「deck.json を書き出す」
//   [data-output-reason]                     発表・出力できない理由（出力が断られていれば出力の理由、そうでなければ発表の理由）
//   body[data-output-refused]                発表・出力の入口が outputGate に断られた回数
//   body[data-output-pending="1" | "0"]      発表・出力の待ち（検証の応答が届いたら判定し直す）
//   body[data-export-count] と body[data-export-result="ok" | "refused"]
//                                            出力の答えが出た回数と、最後の答え（ok ならダウンロードした）
//   body[data-pdf-count] と body[data-pdf-result="ok" | "refused" | "failed"]
//                                            PDF の出力の答えが出た回数と、最後の答え（ok ならダウンロードした）。測る層は body の直下の [data-print-layer]
//   body[data-pdf-busy="1"]                  PDF を作っている間だけ付く（その間は PDF の入口を押せない）
//   body[data-autosave-count] と body[data-autosave-result="saved" | "unchanged" | "blocked" | "conflict" | "failed"]
//                                            自動保存の口が呼ばれて答えが出た回数と、最後の答え
//   body[data-sync-state="idle" | "merged" | "conflict" | "error"]、body[data-sync-checks]、body[data-sync-merges]
//                                            Web 版の共同編集の状態、済んだ確認の数、反映した合流の数
//   [data-sync-notice]                       共同編集の知らせ（理由の文言。コンフリクトのときは 1 件 1 行の [data-sync-conflict="<単位のキー>"] と、
//                                            行ごとの [data-sync-pick="mine" | "theirs"] のボタン）
//   発表表示の目印は present.ts の冒頭コメントにある
//   [data-save-reason]                       保存できない理由。[data-message] は保存の結果や、断った操作の理由などの文言で、
//                                            data-message-kind="success" | "failure" | "other" がその種類
//   [data-deck-title]、[data-deck-name]       題名の欄（確定で履歴に積む）と、デッキの ID の表示
//   [data-menu="<名前>"]、[data-menu-item="<操作>"]、[data-layout="<レイアウト>"]、[data-zoom-choice="fit|50|75|100|150|200"]
//                                            メニューのボタンと、その項目（操作、スライドの追加のレイアウト、倍率）
//   [data-tool="<操作>"]                      ツールバーの要素の操作のボタン（操作の名前はメニューの項目と同じ）
//   [data-slide-index="<i>"]（data-thumb-rev に作り直した回数）、[data-thumb-picture]   サムネイルの枚と絵
//   [data-step-list] の [data-step="<s>"]     選んでいるスライドのサムネイルの下のステップの一覧（ステップが 2 つ以上のときだけ）のボタン
//   [data-element-id="<id>"]                 要素の一覧のボタン（選んでいる全部に aria-current="true"）
//   .ed-sel[data-sel-id="<id>"]、[data-selection-bounds]
//                                            選んでいる要素ごとの選択の枠と、2 つ以上のときの全体の外接矩形（直接テキスト編集中は出さない）
//   [data-marquee]、[data-marquee-hit="<id>"]  枠ドラッグの途中の枠と、今ぶつかっている要素の印
//   [data-submenu="order" | "align" | "distribute"]、[data-submenu-list="<名前>"]
//                                            メニュー「配置」の親の項目（重ね順・揃える・等間隔。aria-expanded）と、その子の入れ物（menus.ts）
//   [data-arrange-to="selection" | "slide"]  メニュー「配置」の「揃える」の揃える相手（効いている側に aria-checked="true"）
//   [data-back-to-decks]                     デッキ一覧へ戻るボタンを兼ねるいるかの印（Web 版だけ。role="button"。手元版は role="img" のまま無い）
//   [data-leave-dialog]、[data-leave="save" | "discard" | "cancel"]、[data-leave-reason]
//                                            未保存の確認の層、その 3 つのボタン（保存して戻る・保存せずに戻る・やめる）、保存できない理由（leave-dialog.ts）
//   [data-instant-note]                      文字と数式の書式パネルで、出現・消失・モーフの欄の代わりに出す 1 行
//   [data-text-align="left|center|right|justify"]、[data-text-valign="top|center|bottom"]
//                                            書式パネルの文字の揃えのボタン（効いている値に aria-pressed="true"）
//   [data-rail-tab="<タブ>"]、[data-work-panel]、[data-panel-body="<タブ>"]   レールのタブ、作業パネル、その中身
//   [data-frame]（data-scale に倍率）、[data-stage]、[data-overlay]、[data-handle="<方角>"]、[data-direct-edit="<id>"]
//                                            キャンバス（舞台の寸法の箱）、舞台、重ねる層、リサイズのハンドル、直接テキスト編集の欄
//                                            （文章は舞台の .text と同じクラス・形の contenteditable の div で、data-value に今の値。数式は textarea）
//   [data-direct-box="<id>"]                 直接テキスト編集の枠（要素の矩形とちょうど重なる）
//   [data-field="<項目>"]、[data-why="<項目>"]  インスペクタの欄（src と shape を含む）と、編集できない理由
//   [data-open-figure]、[data-figure-guide]   選んだ Ipe の図を開くボタン（Web 版）と、figure コマンドの案内（手元版）
//   [data-slide-field="transition" | "stepCount" | "pageNumber"]
//                                            スライドの設定の欄（下の帯）。pageNumber は白紙のスライドでだけ出るチェックボックス
//   [data-deck-field="lang"]                 デッキの設定の欄（言語。ja / en。ja を選ぶと deck.json の lang を消す）
//   [data-add-kind="<種類>"]、[data-add-src="ipe" | "image" | "video"]
//                                            要素追加のボタン（text・math・ipe・image・video・table）と、図・画像・動画のファイルの選択（ツールバー）
//   [data-table-op="add-row" | "add-column" | "delete-row" | "delete-column" | "header"]
//                                            書式パネルの表の操作のボタン（見出しは aria-pressed。最後の 1 行・1 列では削除が disabled）
//   [data-table-cell="<行>,<列>"]             重ねる層の、選んだ表の対象のセルの枠（0 始まり）
//   .video-box[data-ed-live]                 舞台の、操作部品を使える動画の箱（動画 1 つだけを選んでいるとき）
//   [data-violations] の li                   違反の 1 件 1 行（検証の CLI と同じ形）
// キー操作: Ctrl+S（Mac では Cmd+S）で保存、Ctrl+Z で元に戻す、Ctrl+Shift+Z と Ctrl+Y でやり直す、Ctrl+D で複製、
//   Ctrl+C / Ctrl+V でページ内のコピーと貼り付け、Delete / Backspace で要素の削除、矢印で 1 pt、Shift+矢印で 5 pt の微移動
//   （足した後の位置を最寄りの 1 pt へそろえる）、
//   Ctrl+A で表示中のステップで見えている要素を全部選ぶ、
//   Esc で開いているメニューを閉じ、無ければ（狭い画面でサムネイルを開いていれば）サムネイルを閉じ、無ければ選択を外す、
//   メニューが開いている間は Esc（閉じる）のほかのエディタのキー操作を扱わず、未保存の確認の層が出ている間は一切扱わない（Esc は層がやめるにする）、
//   PageUp / PageDown で前後のスライドのステップ 0 へ。
//   複製・コピーと貼り付け・削除・微移動は、選んでいる要素の全部に効く。
//   選択が無いときの下キーは次のステップ（最後のステップなら次のスライドのステップ 0）、上キーは前のステップ（ステップ 0 なら前のスライドの
//   最後のステップ）。デッキの両端では動かない。修飾キー付き、Ipe のパネルを開いている間（body[data-ipe-panel] が open か expanded）は移らない。
//   キャンバスの上の Ctrl+ホイールでスライドだけを拡大縮小する（キャンバスの上の 2 本指も同じ。キーではない）。
import { applyStaticStep, expandPlayerSeries, pauseVideos } from "../player/runtime.js";
import { startPresentation } from "./present.js";
                                                                             
                                                                                                                             
                                                                                                           
import {
  FIELD_SPECS, HANDLES, TOOLBAR_ADD_KINDS, addElement, assetChoices, autosaveGate, canAdd, canEdit, canEditSlide, frameRect, handlePoint,
  gridFieldValue, hitTest, inspectorFields, isAssetKind, moveElement, outputGate, presetName, record, redo, resizeElement, resizeSnap, saveGate, setDeckField,
  setElementField, setSlideField, snapMove, snapTargets, startHistory, undo,
} from "./core.js";
                                                                                                                              
import {
  addSlide, addTableColumn, addTableRow, alignElement, copyElement, deleteElement, deleteSlide, deleteTableColumn, deleteTableRow, duplicateElement,
  duplicateSlide, ipeRealSizeProblem, moveSlide, pasteElement, reorderElement, setDeckTitle, setElementSrc, setIpeRealSize, setShapeKind, setTableCell, setTextRuns,
  tableColumnCount, toggleTableHeader,
} from "./ops.js";
                                                           
import { buildPrintLayer, printReady, removePrintLayer } from "./print.js";
import { NUDGE_PT } from "../model/grid.js";
import { measurePdf } from "./pdf-measure.js";
import { drawPdf } from "./pdf-draw.js";
import { embedPlan, refusalsText } from "./pdf-list.js";
                                              
import { addPosters, readVideos } from "./pdf-video.js";
import {
  arrangeElements, boundsOf, copyElements, deleteElements, distributeElements, duplicateElements, effectiveTextAlign, itemRects, marqueeHits, moveElements,
  pasteElements, reorderElements, setTextAlign, snapMoveGroup, toggleIds,
} from "./select.js";
                                                                         
import {
  FIT_MARGIN, PANEL_TABS, ZOOM_CHOICES, anchoredScroll, hhmm, keepPosition, pinchZoom, saveStatus, settlePosition, stepNeighbor, togglePanel, wheelZoom,
  zoomFloor, zoomLabel, zoomModeName, zoomScale,
} from "./view.js";
                                                    
import { formatDeck } from "./format.js";
import { closeMenus, closeOnOutside, createMenu, menuOpen } from "./menus.js";
import { NARROW_QUERY, shellStep } from "./narrow.js";
                                                     
                                           
import { startThumbs } from "./thumbs.js";
                                          
import { glyphLines, offsetAtPoint, openDirectEdit } from "./text-edit.js";
                                                           
import { sameRuns } from "./text-runs.js";
import { openUploadDialog } from "./upload-dialog.js";
import { ICONS } from "./icons.js";
import { hasPageNumber } from "../render/pageNumber.js";
import { INSTANT_KINDS } from "../model/instant-kinds.js";
import { presetLabel } from "./preset-labels.js";
import { leaveGate } from "./leave.js";
import { openLeaveDialog } from "./leave-dialog.js";
                                                                  
                                                                             

const CONFLICT_MESSAGE = "deck.json が外で書き換わった。読み込み直すと、ここでの編集は失われる";
const SYNC_CONFLICT_MESSAGE = "deck.json が外で書き換わっていた。上書きせず、外の版を読んで合流する";
const ROLES = ["title", "main", "body", "figure"];
/** 矢印キーの微移動の量（units）。1 回が 1 pt、Shift ありが 5 pt（grid.ts の NUDGE_PT を unitsPerPt で units にする）。 */
const nudgeUnits = (shift         )         => (shift ? NUDGE_PT.large : NUDGE_PT.small) * S.theme.stage.unitsPerPt;
/** 画面でドラッグとみなす動きの下限（px）。これ未満はクリック。 */
const DRAG_MIN = 4;
/** 操作部品を使える動画の、移動に使う縁の帯の幅（画面の px）。帯より内側の押下は動画に渡す。 */
const VIDEO_BAND = 12;
/** 文字と数式の、出現・消失・モーフの欄の代わりに出す 1 行。 */
const INSTANT_NOTE = "出現・消失・モーフ: 即時（文字と数式は固定）";
const PANEL_TITLES                                     = { format: "書式", elements: "要素の一覧", figures: "Ipe の図", violations: "違反（L1・L2）" };
const ADD_LABELS                                        = {
  text: "テキスト", math: "数式", shape: "図形", path: "線", region: "領域", ipe: "Ipe の図", image: "画像", video: "動画", table: "表",
};
const ADD_ICONS                                        = {
  text: ICONS.text, math: ICONS.math, shape: ICONS.shape, path: ICONS.path, region: ICONS.region, ipe: ICONS.ipe, image: ICONS.image,
  video: ICONS.video, table: ICONS.table,
};
/** 書式パネルのファイルの選択の見出し。 */
const SRC_LABELS                                                      = { ipe: "図のファイル", image: "画像のファイル", video: "動画のファイル" };
/** 書式パネルの文字の揃えのボタン（値、ツールチップ、アイコン）。 */
const TEXT_ALIGNS                                         = [
  ["left", "左揃え", ICONS.textLeft], ["center", "中央揃え", ICONS.textCenter], ["right", "右揃え", ICONS.textRight], ["justify", "両端揃え", ICONS.textJustify],
];
const TEXT_VALIGNS                                          = [
  ["top", "上揃え", ICONS.valignTop], ["center", "上下中央揃え", ICONS.valignCenter], ["bottom", "下揃え", ICONS.valignBottom],
];

// ---- 画面の部品 ----

function part                                     (name        )    {
  const node = document.querySelector   (`[data-${name}]`);
  if (node === null) throw new Error(`画面に [data-${name}] が無い`);
  return node;
}

const body = document.body;
const frame = part("frame");
const stageEl = part("stage");
const overlay = part("overlay");
const canvas = part("canvas");
const sizer = frame.parentElement ;
const staleNote = part("stale-note");
const unsavedNote = part("unsaved-note");
const saveStatusEl = part("save-status");
const titleField = part                  ("deck-title");
const saveButton = part                   ('action="save"');
const undoButton = part                   ('action="undo"');
const redoButton = part                   ('action="redo"');
const presentButton = part                   ('action="present"');
const exportButton = part                   ('action="export"');
const pdfButton = part                   ('action="pdf"');
const exportDeckButton = part                   ('action="export-deck"');
const workPanel = part("work-panel");
const syncNotice = part("sync-notice");
const railBadge = part("rail-badge");

function make                                       (tag   , props                                    = {}, data                         = {})                           {
  const node = Object.assign(document.createElement(tag), props);
  Object.assign(node.dataset, data);
  return node;
}

/** body の目印を、値が変わるときだけ書く（MutationObserver で並びを記録する場面のため）。 */
function mark(key        , value        )       {
  if (body.dataset[key] !== value) body.dataset[key] = value;
}

// ---- 状態 ----

/**
 * キャンバスのドラッグ。
 *   move:    1 つの要素の移動（今までどおり。anchor の点でスナップ）
 *   group:   複数選択の移動（外接矩形でスナップ）。動かずに離したら、押した要素 1 つだけを選ぶ。blocked は動かせない理由
 *   resize:  1 つの要素のハンドルのリサイズ
 *   marquee: 空き場所からの枠ドラッグ。multi は Ctrl か Cmd を押して始めたか、base は始める前の選択（multi のときだけ）、hits は今ぶつかっている要素
 *   text:    文章の字の上から始めた文字の選択（直接テキスト編集の中。要素は動かさず、deck も変えない）
 * pointerId は押したポインタの番号。動きと離しは同じ番号のものだけを受ける（別のポインタが同じドラッグに流れ込まない）。
 * client は押した点の画面座標（DRAG_MIN の判定）、moved はその下限を超えたか。
 */
                                     
                                                                                                 
                                                                                                                                                                                                     
                                                                                                    
                                                                                                                                            
                    
  

/** 文言の種類（成功・失敗・その他）。[data-message] の data-message-kind に出し、色を決める。 */
                                                   
                                                   
const NO_MESSAGE          = { text: "", kind: "other" };

/** 読み書きの相手。startEditor で決まる。 */
let backend               ;
/** 起こすときの口（Web 版の図を開く口など）。 */
let editorOptions                = {};
let thumbs                    ;

/** 読み込み前の状態（startEditor の前と、closeDeck で戻す先）。 */
const freshState = () => ({
  history: startHistory         ({ title: "", theme: "", slides: [] })                    ,
  version: "",
  theme: undefined                    ,
  assets: []            ,
  slide: 0,
  step: 0,
  /** 選んでいる要素の id（選んだ順。複数選択）。 */
  selected: []                     ,
  /** 位置整理の揃える相手（複数選択のときだけ効く。1 つのときはいつもスライド）。 */
  arrangeTo: "selection"             ,
  player: undefined                          ,
  violations: []                  ,
  renderError: undefined                      ,
  requested: 0,
  done: 0,
  saving: false,
  conflict: false,
  saves: 0,
  /** 保存待ち: 検証の応答が届いたら saveGate にかけ直して保存する。 */
  pending: false,
  refused: 0,
  /** 最後に読んだ、または保存した deck（参照で比べる。Undo で同じ deck に戻れば未保存でなくなる）。 */
  saved: undefined                       ,
  /** 最後に保存できた時刻と、それが自動保存か（読み込み直後は undefined）。 */
  lastSaved: undefined                                               ,
  /** 最後の保存の失敗の理由（成功したら undefined）。 */
  failure: undefined                      ,
  /** 舞台が今の deck と合わない理由。合っていれば undefined。 */
  stale: "最初の検証を待っている"                      ,
  message: NO_MESSAGE,
  scale: 1,
  /** 舞台の寸法の箱の、スクロールする中身の中での置き位置（px。layout が決める）。 */
  offset: [0, 0]          ,
  zoom: "fit"            ,
  /** 殻の開閉（狭い画面か、サムネイルを重ねて開いているか、開いている作業パネルのタブ）。変えるのは dispatchShell だけ。 */
  shell: { narrow: matchMedia(NARROW_QUERY).matches, thumbs: false, panel: undefined }         ,
  /** ページ内のコピー（複数選択では複数）。 */
  clip: undefined                      ,
  textEdit: undefined                          ,
  /** 素材を上げている間（保存と同じく、保存・自動保存・共同編集の合流を重ねない）。 */
  uploading: false,
  /** 最後の描画の応答の、assets/ の .ipe の実寸（units）。 */
  ipeSizes: {}                                            ,
  opRefused: 0,
  deckExports: 0,
  drag: undefined                    ,
  inspectorKey: "",
  /** deck が変わるたびに増える番号（インスペクタを作り直すかの判定に使う）。 */
  revision: 0,
  /** 最後に反映した検証が返した舞台の HTML（発表の層に写す）。 */
  stageHtml: undefined                      ,
  /** 最後に反映した検証での、実物で描けなかった図。 */
  figures: []                 ,
  /** 発表中なら、その終わりの口。 */
  presentation: undefined                               ,
  /** 発表・出力の待ち（検証の応答が届いたら outputGate にかけ直す）。待ちは 1 件だけ。 */
  outputPending: undefined                          ,
  outputRefused: 0,
  exports: 0,
  pdfs: 0,
  /** PDF を作っている（二重に押せない）。デッキを閉じると freshState で戻る。 */
  pdfBusy: false,
  /** 次の PDF の出力で動画そのものを含めるか（PDF の入口を押すたびに上書きする。含めるのは「PDF を出力（動画を含む）」だけ）。 */
  pdfVideo: false,
  /** 読み込んだデッキの ID（PDF のファイル名 <ID>.pdf に使う）。 */
  deckId: "",
  /** 選んだ表の対象のセル（最後に押したセル。行と列は 0 始まり）。表を 1 つだけ選んでいる間だけ持つ。 */
  tableCell: undefined                                                        ,
  autosaves: 0,
  /** 自動保存が通信などで失敗し続けている（文言は最初の失敗のときだけ書く）。成功か手動の保存で戻す。 */
  autoFailing: false,
  /** Web 版の共同編集で、外の版との未解決のコンフリクトがある。 */
  unresolved: false,
  syncChecks: 0,
  syncMerges: 0,
  /** 未保存の確認の層（leave-dialog.ts）。出ている間だけ持ち、その間は文書全体のキー操作を扱わない。 */
  leave: undefined                           ,
  /** 「保存して戻る」で保存を求めた（保存が 200 で通り、未保存が無くなったら離れる）。 */
  leaveAfterSave: false,
});
const S = freshState();
/**
 * デッキの回の番号（closeDeck で増える）。閉じた回の EditorHandle の口と、遅れて届いた検証・保存・出力の応答は、
 * 番号が今と違えば何もしない（次のデッキの状態に書き込まない）。
 */
let round = 0;

const deck = ()          => S.history.present;
const rawSlide = () => deck().slides[S.slide];
const pslide = ()                     => S.player?.slides[S.slide];
const rawElement = (id                    )                         => rawSlide()?.elements.find((e) => e.id === id);
const playerElement = (id                    ) => pslide()?.elements.find((e) => e.id === id);
/** 1 つだけ選んでいるならその id（複数か無しなら undefined）。 */
const single = ()                     => (S.selected.length === 1 ? S.selected[0] : undefined);
/** 選んでいる要素の基本の層（要素の並びの順）。 */
const selectedElements = ()               => (rawSlide()?.elements ?? []).filter((e) => S.selected.includes(e.id));
/** 位置整理の、今効いている揃える相手。 */
const arrangeTarget = ()            => (S.selected.length >= 2 ? S.arrangeTo : "slide");
const saveState = () => ({ validating: S.requested !== S.done, violations: S.violations.length, saving: S.saving || S.uploading, conflict: S.conflict, unresolved: S.unresolved });
/** 操作が終わったことを共同編集へ知らせる（Web 版だけ）。 */
const idle = () => editorOptions.onIdle?.();
const outputState = () => ({ validating: S.requested !== S.done, stale: S.stale, violations: S.violations.length, figures: S.figures });

// ---- 検証と描画 ----

async function requestRender()                {
  const mine = round;
  const seq = ++S.requested;
  body.dataset.renderRequested = String(seq);
  refreshSave();
  let result                ;
  try {
    result = await backend.render(deck());
  } catch (e) {
    result = { violations: [], error: `検証を受け取れない: ${(e         ).message}` };
  }
  if (mine !== round || seq !== S.requested) return;
  S.violations = result.violations;
  S.renderError = result.error;
  S.figures = result.figures ?? [];
  if (result.ipeSizes !== undefined) S.ipeSizes = result.ipeSizes;
  if (result.stage !== undefined && result.data !== undefined) {
    // 接続口が描いた舞台の HTML だけは innerHTML に置く（プレイヤーと同じ描画）。
    stageEl.innerHTML = result.stage;
    S.stageHtml = result.stage;
    S.player = expandPlayerSeries(result.data);
    S.stale = undefined;
    thumbs?.paint(result.stage, S.player);
  } else {
    S.stale = result.error ?? "L1 の違反があるので舞台を描けない";
  }
  S.done = seq;
  body.dataset.renderDone = String(seq);
  showCanvas();
  refreshPanels();
  syncIpeRealSize();
  body.dataset.loaded = "1";
  mark("touchPhase", touchPhase.kind);
  if (S.pending) settlePending();
  if (S.outputPending !== undefined) settleOutput();
}

/** deck を確定して変える（履歴に 1 件積む）。 */
function commit(next         )       {
  if (next === deck()) return;
  S.history = record(S.history, next);
  S.revision++;
  S.message = NO_MESSAGE;
  afterDeckChange();
}

/** commit・Undo・Redo の共通の通り道。スライド・ステップ・選択を範囲へ寄せ、検証と描画を求める。 */
function afterDeckChange()       {
  const pos = settlePosition(deck(), { slide: S.slide, step: S.step, selected: S.selected });
  S.slide = pos.slide;
  S.step = pos.step;
  setSelected(pos.selected);
  showCanvas();
  refreshPanels();
  void requestRender();
}

function travel(to                  )       {
  if (to === S.history) return;
  S.history = to;
  S.revision++;
  S.message = NO_MESSAGE;
  afterDeckChange();
}

/** 文言（種類ごと）。 */
const success = (text        )          => ({ text, kind: "success" });
const failure = (text        )          => ({ text, kind: "failure" });
const other = (text        )          => ({ text, kind: "other" });

/** 操作を断る（理由を出し、断った回数を数える。deck は変えない）。 */
function refuse(reason        )       {
  S.message = failure(reason);
  S.opRefused++;
  body.dataset.opRefused = String(S.opRefused);
  refreshSave();
}

// ---- キャンバス ----

/** 倍率を決めて、舞台の寸法の箱を置く。合わせる（fit）以外の倍率で舞台がキャンバスより大きければ、キャンバスがスクロールする。 */
function layout()       {
  if (S.theme === undefined) return;
  // キャンバスが display:none で大きさ 0 のときは倍率を置き直さない（前の倍率のまま）。
  if (canvas.clientWidth === 0 && canvas.clientHeight === 0) return;
  const { width, height } = S.theme.stage;
  for (let pass = 0; pass < 2; pass++) {
    // スクロールバーが出ると clientWidth が変わるので、2 回置いて落ち着かせる。
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    S.scale = zoomScale(S.zoom, { w: cw, h: ch }, { w: width, h: height });
    const w = width * S.scale;
    const h = height * S.scale;
    const sw = Math.max(cw, w + 2 * FIT_MARGIN);
    const sh = Math.max(ch, h + 2 * FIT_MARGIN);
    sizer.style.width = `${sw}px`;
    sizer.style.height = `${sh}px`;
    frame.style.width = `${width}px`;
    frame.style.height = `${height}px`;
    S.offset = [(sw - w) / 2, (sh - h) / 2];
    frame.style.transform = `translate(${S.offset[0]}px, ${S.offset[1]}px) scale(${S.scale})`;
  }
  frame.style.setProperty("--ed-scale", String(S.scale));
  frame.dataset.scale = String(S.scale);
  mark("zoomMode", zoomModeName(S.zoom));
  for (const label of document.querySelectorAll("[data-zoom-label]")) label.textContent = zoomLabel(S.scale);
  for (const item of document.querySelectorAll             ("[data-zoom-choice]")) item.setAttribute("aria-checked", String(item.dataset.zoomChoice === String(S.zoom)));
}

/** メニューの倍率の入口（舞台を中央に置き直す）。自由倍率は zoomAround（Ctrl+ホイールと 2 本指）が変える。 */
function setZoom(mode          )       {
  S.zoom = mode;
  layout();
  canvas.scrollLeft = (canvas.scrollWidth - canvas.clientWidth) / 2;
  canvas.scrollTop = (canvas.scrollHeight - canvas.clientHeight) / 2;
  drawOverlay();
}

/**
 * 自由倍率の下限（view.ts の zoomFloor）。合わせる倍率は、スクロールバーが無いときのキャンバスの内側の寸法から出す
 * （clientWidth は拡大中にスクロールバーの分だけ小さくなり、下限が合わせる倍率より下がるので使わない。キャンバスの枠線は左右・上下で同じ）。
 */
function zoomFloorNow()         {
  const { width, height } = S.theme.stage;
  const inner = { w: canvas.offsetWidth - 2 * canvas.clientLeft, h: canvas.offsetHeight - 2 * canvas.clientTop };
  return zoomFloor(zoomScale("fit", inner, { w: width, h: height }));
}

/** 画面座標の点の、キャンバスの左上（枠線の内側）からの位置。 */
function canvasPoint(client        )         {
  const box = canvas.getBoundingClientRect();
  return [client[0] - box.left - canvas.clientLeft, client[1] - box.top - canvas.clientTop];
}

/**
 * 自由倍率の入口（Ctrl+ホイールと 2 本指）。倍率を after にし、キャンバスの点 from（キャンバスの左上から）の下にあった舞台の点を、点 to の下へ
 * 送る（anchoredScroll から to − from の分を引く。範囲の外への寄せはブラウザに任せる）。倍率が今と同じなら、選び方（S.zoom）を変えずに
 * スクロールだけを送る（合わせた状態のまま下限で縮めても fit のまま）。
 */
function zoomAround(after        , from        , to        )       {
  const before = S.scale;
  const scroll         = [canvas.scrollLeft, canvas.scrollTop];
  const offset = S.offset;
  if (after !== before) {
    S.zoom = { scale: after };
    layout();
  }
  canvas.scrollLeft = anchoredScroll(scroll[0], from[0], offset[0], S.offset[0], before, after) - (to[0] - from[0]);
  canvas.scrollTop = anchoredScroll(scroll[1], from[1], offset[1], S.offset[1], before, after) - (to[1] - from[1]);
  drawOverlay();
}

/**
 * キャンバスの上の Ctrl+ホイール（トラックパッドのピンチも Chrome では同じ形で届く）。Chrome 自体の拡大を止めて、スライドだけを自由倍率で
 * 拡大縮小し（下限は zoomFloorNow、上限は 400%）、スクロールできる範囲でカーソルの下の舞台の点を動かさない。素のホイールは何もせずスクロールに任せる。
 */
canvas.addEventListener("wheel", (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  if (S.theme === undefined) return;
  const px = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? canvas.clientHeight : 1;
  const before = S.scale;
  const after = wheelZoom(before, e.deltaY * px, zoomFloorNow());
  if (after === before) return;
  const cursor = canvasPoint([e.clientX, e.clientY]);
  zoomAround(after, cursor, cursor);
}, { passive: false });

function showCanvas()       {
  body.dataset.stale = S.stale === undefined ? "0" : "1";
  canvas.classList.toggle("ed-stale", S.stale !== undefined);
  staleNote.hidden = S.stale === undefined;
  staleNote.textContent = S.stale === undefined ? "" : `キャンバスは操作できない（インスペクタと元に戻すで直す）: ${S.stale}`;
  const slide = pslide();
  stageEl.querySelectorAll             (":scope > .slide").forEach((section, i) => {
    section.hidden = i !== S.slide;
    if (section.hidden) pauseVideos(section);
    if (i === S.slide && slide !== undefined) applyStaticStep(document, section, slide, Math.min(S.step, slide.stepCount - 1));
  });
  drawOverlay();
}

function stageNode(id        )                     {
  const section = stageEl.querySelectorAll             (":scope > .slide")[S.slide];
  return section?.querySelector             (`:scope > .el[id="${CSS.escape(id)}"]`) ?? null;
}

/**
 * 重ねる層を描き直す。preview はドラッグ中の仮の矩形（要素の id ごと）、guides はガイド、marquee は枠ドラッグの枠と当たり。
 * 選んでいる要素ごとに選択の枠（.ed-sel）を、2 つ以上なら全体の外接矩形も描く。ハンドルは 1 つだけ選んでいるときだけ。
 * 直接テキスト編集の間は、選択の枠とハンドルを描かない（見える枠は編集用の枠 1 つ）。
 */
function drawOverlay(preview                             , guides          = [], marquee                                           )       {
  const nodes                = [];
  const box = (className        , r       , data                         = {}) => {
    const node = make("div", { className }, data);
    Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    nodes.push(node);
  };
  markLiveVideo();
  if (S.stale === undefined && S.textEdit === undefined) {
    const cell = tableCellRect();
    if (cell !== undefined) box("ed-table-cell", cell.rect, { tableCell: `${cell.row},${cell.col}` });
    const rects          = [];
    for (const id of S.selected) {
      const el = rawElement(id);
      const pel = playerElement(id);
      if (el === undefined || pel === undefined) continue;
      const r = preview?.get(id) ?? frameRect(pel, S.step);
      rects.push(r);
      const visible = pel.appearAt <= S.step && S.step < pel.disappearAt;
      box(visible ? "ed-sel" : "ed-sel ed-hidden", r, { selId: id });
      if (S.selected.length === 1 && canEdit(el, S.step, "resize").ok) {
        for (const h of HANDLES) {
          const [x, y] = handlePoint(r, h);
          const handle = make("div", { className: "ed-handle" }, { handle: h });
          Object.assign(handle.style, { left: `${x}px`, top: `${y}px`, cursor: `${h}-resize` });
          nodes.push(handle);
        }
      }
    }
    if (rects.length >= 2) box("ed-sel-bounds", boundsOf(rects), { selectionBounds: "" });
  }
  if (marquee !== undefined) {
    const slide = pslide();
    for (const id of marquee.hits) {
      const pel = slide?.elements.find((e) => e.id === id);
      if (pel !== undefined) box("ed-marquee-hit", frameRect(pel, S.step), { marqueeHit: id });
    }
    box("ed-marquee", clipToSizer(marquee.rect), { marquee: "" });
  }
  for (const g of guides) {
    const line = make("div", { className: `ed-guide ed-${g.axis}`, title: g.label });
    if (g.axis === "x") line.style.left = `${g.at}px`;
    else line.style.top = `${g.at}px`;
    nodes.push(line);
  }
  overlay.replaceChildren(...nodes);
}

/**
 * 枠ドラッグの枠の、描く矩形（舞台座標）。キャンバスのスクロールする中身（.ed-sizer の箱）の中に切る（灰色の部分から引いた枠が
 * 舞台の外でも見え、スクロールできる範囲を広げない）。当たりの判定は切る前の矩形で行う。
 */
function clipToSizer(r       )        {
  const x0 = Math.max(r.x, -S.offset[0] / S.scale);
  const y0 = Math.max(r.y, -S.offset[1] / S.scale);
  const x1 = Math.min(r.x + r.w, (sizer.clientWidth - S.offset[0]) / S.scale);
  const y1 = Math.min(r.y + r.h, (sizer.clientHeight - S.offset[1]) / S.scale);
  return { x: x0, y: y0, w: Math.max(0, x1 - x0), h: Math.max(0, y1 - y0) };
}

/** 動画 1 つだけを選んでいるとき、その舞台の箱に data-ed-live を付ける（操作部品を使える。ほかの動画からは外す）。 */
function markLiveVideo()       {
  for (const node of stageEl.querySelectorAll("[data-ed-live]")) node.removeAttribute("data-ed-live");
  const one = single();
  if (one !== undefined && S.stale === undefined && rawElement(one)?.kind === "video") stageNode(one)?.setAttribute("data-ed-live", "");
}

/**
 * 操作部品を使える動画（data-ed-live）の上の、帯より内側の押下か。そうなら押下は動画に渡す（選択・移動を始めない）。
 * 帯（要素の辺から画面上 VIDEO_BAND px）とリサイズのつまみは移動とリサイズのまま。
 */
function liveVideoPress(id        , e              , p        )          {
  const node = stageNode(id);
  const pel = playerElement(id);
  if (node === null || !node.hasAttribute("data-ed-live") || pel === undefined || !(e.target instanceof Node) || !node.contains(e.target)) return false;
  const r = frameRect(pel, S.step);
  const band = VIDEO_BAND / S.scale;
  return p[0] > r.x + band && p[0] < r.x + r.w - band && p[1] > r.y + band && p[1] < r.y + r.h - band;
}

/** 舞台の節点の、舞台座標の矩形。 */
function stageRect(node         )        {
  const f = frame.getBoundingClientRect();
  const r = node.getBoundingClientRect();
  return { x: (r.left - f.left) / S.scale, y: (r.top - f.top) / S.scale, w: r.width / S.scale, h: r.height / S.scale };
}

/** 表 id の、row 行 col 列（0 始まり）のセルの節点（舞台の <td> か <th>）。 */
function tableCellNode(id        , row        , col        )                      {
  return stageNode(id)?.querySelectorAll(":scope > table > tbody > tr")[row]?.children[col];
}

/** 表 id の、画面の点 (x, y) にあるセルの位置（0 始まり）。無ければ undefined。 */
function tableCellAt(id        , x        , y        )                                           {
  const rows = [...(stageNode(id)?.querySelectorAll(":scope > table > tbody > tr") ?? [])];
  for (const [row, tr] of rows.entries()) {
    for (const [col, cell] of [...tr.children].entries()) {
      const r = cell.getBoundingClientRect();
      if (r.left <= x && x <= r.right && r.top <= y && y <= r.bottom) return { row, col };
    }
  }
  return undefined;
}

/** 選んだ表の対象のセルの、舞台座標の矩形（表を 1 つだけ選んでいて、そのセルが舞台にあるときだけ）。 */
function tableCellRect()                                                        {
  const t = S.tableCell;
  if (t === undefined || single() !== t.id) return undefined;
  const node = tableCellNode(t.id, t.row, t.col);
  return node === undefined ? undefined : { row: t.row, col: t.col, rect: stageRect(node) };
}

function toStage(e                           )         {
  const box = frame.getBoundingClientRect();
  return [(e.clientX - box.left) / S.scale, (e.clientY - box.top) / S.scale];
}

function previewRect(id        , r       )       {
  const node = stageNode(id);
  if (node !== null) Object.assign(node.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
}

/** 画面で DRAG_MIN 以上動いたか。 */
const beyond = (e              , client        ) => Math.hypot(e.clientX - client[0], e.clientY - client[1]) >= DRAG_MIN;

/** 2 点を対角にする矩形。 */
function spanRect(a        , b        )        {
  return { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) };
}

frame.addEventListener("pointerdown", (e) => {
  // 指の相が idle でない間（2 本指の拡大・縮小中と、全部離すまで）の指の押下は何もしない（新しいドラッグも選択も編集の確定も始めない）。
  if (e.pointerType === "touch" && touchPhase.kind !== "idle") return;
  // 別のポインタのドラッグが残っていたら、確定せずに捨ててから扱う（別のポインタが流れ込まず、離しの取りこぼしからも立ち直る）。
  if (S.drag !== undefined && S.drag.pointerId !== e.pointerId) abortDrag();
  S.textEdit?.close(true);
  const slide = pslide();
  if (slide === undefined || e.button !== 0 || S.stale !== undefined) return;
  const p = toStage(e);
  const client         = [e.clientX, e.clientY];
  const handle = (e.target               ).closest             ("[data-handle]")?.dataset.handle                      ;
  const one = single();
  // 操作部品を使える動画の内側の押下は、動画に渡す（押下の既定の動きとポインタの捕まえをしない）。
  // Ctrl・Cmd 付きの押下は動画に渡さず、複数選択の足し引きにする。
  if (handle === undefined && one !== undefined && !(e.ctrlKey || e.metaKey) && liveVideoPress(one, e, p)) return;
  if (handle !== undefined && one !== undefined) {
    const pel = playerElement(one);
    if (pel === undefined) return;
    const rect = frameRect(pel, S.step);
    S.drag = { pointerId: e.pointerId, type: "resize", id: one, handle, rect, targets: snapTargets(S.theme, rawSlide(), slide, S.step, one), result: rect };
  } else {
    const id = hitTest(rawSlide(), slide, S.step, p, 4 / S.scale);
    // 複数選択の修飾は Ctrl（Mac では Cmd も）。Shift だけは修飾なしと同じに扱う。
    const multi = e.ctrlKey || e.metaKey;
    const member = id !== undefined && S.selected.length >= 2 && S.selected.includes(id);
    const caret = id === undefined || multi || member ? undefined : glyphCaret(id, e, p);
    if (id === undefined) {
      // 空き場所: 枠ドラッグを始める（動きが小さければ、離したときにクリックとして扱う）。
      const base = multi ? S.selected : [];
      S.drag = { pointerId: e.pointerId, type: "marquee", start: p, client, multi, base, rect: spanRect(p, p), hits: [], moved: false };
    } else if (multi) {
      // Ctrl・Cmd のクリックは選択の足し引きだけ（ドラッグは始めない）。
      select(toggleIds(S.selected, [id]));
      return;
    } else if (caret !== undefined) {
      // 文章の字の上: その要素だけを選び、押した字の位置から直接テキスト編集を開く。押したまま動かせば文字の選択。
      select([id]);
      openDirect(id, caret);
      if (S.textEdit === undefined) return;
      S.drag = { pointerId: e.pointerId, type: "text" };
    } else if (member) {
      // 複数選択の中の要素: 全体の移動を始める（動かずに離したら、その 1 つだけを選ぶ）。
      const items = selectedItems(false);
      if (items === undefined) return;
      const check = moveElements(deck(), S.slide, items, S.step, [0, 0], S.theme);
      const rects = items.map((it) => frameRect(it.pel, S.step));
      S.drag = {
        pointerId: e.pointerId, type: "group", items, clicked: id, start: p, client, rects, bounds: boundsOf(itemRects(items, S.step)), delta: [0, 0], moved: false,
        targets: snapTargets(S.theme, rawSlide(), slide, S.step, S.selected), blocked: check.ok ? undefined : check.reason,
      };
    } else {
      // 表のセルの上なら、そのセルを対象のセルにする（選択の後も保つ）。
      const cell = rawElement(id)?.kind === "table" ? tableCellAt(id, e.clientX, e.clientY) : undefined;
      S.tableCell = cell === undefined ? (S.tableCell?.id === id ? S.tableCell : undefined) : { id, ...cell };
      select([id]);
      const el = rawElement(id);
      const pel = playerElement(id);
      if (el === undefined || pel === undefined || !canEdit(el, S.step, "move").ok) return;
      S.drag = { pointerId: e.pointerId, type: "move", id, start: p, rect: frameRect(pel, S.step), targets: snapTargets(S.theme, rawSlide(), slide, S.step, id), delta: [0, 0] };
    }
  }
  frame.setPointerCapture(e.pointerId);
  e.preventDefault();
});

// 字の上から開いた直接テキスト編集のフォーカスを、押下の既定の動き（フォーカスの移動）で外させない。
frame.addEventListener("mousedown", (e) => {
  if (S.drag?.type === "text") e.preventDefault();
});

frame.addEventListener("pointermove", (e) => {
  const drag = S.drag;
  if (drag === undefined || drag.pointerId !== e.pointerId) return;
  if (drag.type === "text") {
    S.textEdit?.selectTo?.(e.clientX, e.clientY);
    return;
  }
  const p = toStage(e);
  if (drag.type === "marquee") {
    if (!drag.moved && !beyond(e, drag.client)) return;
    drag.moved = true;
    drag.rect = spanRect(drag.start, p);
    const slide = pslide();
    drag.hits = slide === undefined ? [] : marqueeHits(slide, S.step, drag.rect);
    drawOverlay(undefined, [], drag);
    return;
  }
  if (drag.type === "group") {
    if (!drag.moved && !beyond(e, drag.client)) return;
    if (!drag.moved && drag.blocked !== undefined) refuse(drag.blocked);
    drag.moved = true;
    if (drag.blocked !== undefined) return;
    const snapped = snapMoveGroup(drag.bounds, [p[0] - drag.start[0], p[1] - drag.start[1]], drag.targets, S.theme);
    drag.delta = snapped.delta;
    const preview = new Map               ();
    drag.items.forEach((it, i) => {
      const r = { ...drag.rects[i], x: drag.rects[i].x + drag.delta[0], y: drag.rects[i].y + drag.delta[1] };
      preview.set(it.el.id, r);
      previewRect(it.el.id, r);
    });
    drawOverlay(preview, snapped.guides);
    return;
  }
  const pel = playerElement(drag.id);
  if (pel === undefined) return;
  if (drag.type === "move") {
    const snapped = snapMove(pel, S.step, [p[0] - drag.start[0], p[1] - drag.start[1]], drag.targets, S.theme);
    drag.delta = snapped.delta;
    const r = { ...drag.rect, x: drag.rect.x + drag.delta[0], y: drag.rect.y + drag.delta[1] };
    previewRect(drag.id, r);
    drawOverlay(new Map([[drag.id, r]]), snapped.guides);
  } else {
    const resized = resizeSnap(drag.rect, drag.handle, p, drag.targets, S.theme);
    drag.result = resized.rect;
    previewRect(drag.id, drag.result);
    drawOverlay(new Map([[drag.id, drag.result]]), resized.guides);
  }
});

/** ポインタ e の離しで、そのポインタのドラッグを確定する（番号が違う離しは何もしない）。 */
function endDrag(e              )       {
  const drag = S.drag;
  if (drag === undefined || drag.pointerId !== e.pointerId) return;
  S.drag = undefined;
  if (drag.type === "text") return;
  if (drag.type === "marquee") {
    // 動きが小さければクリック: 選択を外す（Ctrl・Cmd なら保つ）。
    if (!drag.moved) select(drag.multi ? S.selected : []);
    else select(drag.multi ? toggleIds(drag.base, drag.hits) : drag.hits);
  } else if (drag.type === "group") {
    if (S.stale !== undefined) showCanvas();
    else if (!drag.moved) select([drag.clicked]);
    else if (drag.blocked === undefined && (drag.delta[0] !== 0 || drag.delta[1] !== 0)) {
      const op = moveElements(deck(), S.slide, drag.items, S.step, drag.delta, S.theme);
      if (op.ok) commit(op.deck);
      else refuse(op.reason);
    } else {
      showCanvas();
    }
  } else {
    const pel = playerElement(drag.id);
    if (pel === undefined) return;
    if (S.stale !== undefined) showCanvas();
    else if (drag.type === "move" && (drag.delta[0] !== 0 || drag.delta[1] !== 0)) {
      commit(moveElement(deck(), S.slide, drag.id, pel, S.step, drag.delta, S.theme));
    } else if (drag.type === "resize" && JSON.stringify(drag.result) !== JSON.stringify(drag.rect)) {
      commit(resizeElement(deck(), S.slide, drag.id, pel, S.step, drag.result, S.theme));
    } else {
      showCanvas();
    }
  }
  idle();
}
/**
 * 進行中のドラッグを確定せずに捨てる（2 本目の指、指の pointercancel、別のポインタの押下）。捕まえを放し、仮置きと枠・ガイドを元へ戻す
 * （endDrag の「変わらなかった」枝と同じ showCanvas の経路）。deck・履歴・選択は変えない（commit・select・refuse を呼ばない）。
 * 操作が終わったことは共同編集へ知らせる（endDrag と同じく idle）。
 */
function abortDrag()       {
  const drag = S.drag;
  if (drag === undefined) return;
  S.drag = undefined;
  if (frame.hasPointerCapture(drag.pointerId)) frame.releasePointerCapture(drag.pointerId);
  showCanvas();
  idle();
}

frame.addEventListener("pointerup", endDrag);
// 取り消し（pointercancel）: 指はドラッグを確定せずに捨てる。マウスとペンは今までどおり離しと同じに確定する。
frame.addEventListener("pointercancel", (e) => {
  if (e.pointerType === "touch") {
    if (S.drag?.pointerId === e.pointerId) abortDrag();
  } else {
    endDrag(e);
  }
});

// ---- 灰色の部分（舞台の外のキャンバス） ----
// 入口は DOM で決める: 押した先が舞台の枠（.ed-frame。枠からはみ出した選択のつまみを含む）の中なら frame の聞き手が扱い、ここは何もしない。
// 座標で枠の外を判定しない。キャンバス自身のスクロールバーの上の押下も何もしない。どの入力でも、直接テキスト編集は確定して閉じる。
//   マウス: 空き場所と同じ枠ドラッグを押した点から始める（以後は frame の聞き手。4px 未満の動きはクリックで、選択を外す。Ctrl・Cmd は保つ・足し引き）。
//   指とペン: 押下の既定の動きもポインタの捕まえもしない（ドラッグはブラウザのスクロールに任せる。キャンバスは touch-action:pan-x pan-y で、
//   1 本指のスクロールはブラウザのまま、2 本指の拡大はブラウザに取られない。舞台は touch-action:none なので、拡大した舞台を指とペンで
//   送れる場所は灰色の部分だけ）。触って離す（4px 未満の動きで、pointercancel が無い）と選択を外す。2 本指になったら、その記録（grayPress）は
//   取り消し、指の相が idle に戻るまで、指の押下では新しい記録を作らない（下の「2 本指の拡大・縮小」）。

/** 灰色の部分の指・ペンの押下。 */
let grayPress                                                                   ;

canvas.addEventListener("pointerdown", (e) => {
  if (!(e.target instanceof Node) || frame.contains(e.target)) return;
  if (e.pointerType === "touch" && touchPhase.kind !== "idle") return;
  const box = canvas.getBoundingClientRect();
  if (e.clientX - box.left - canvas.clientLeft >= canvas.clientWidth || e.clientY - box.top - canvas.clientTop >= canvas.clientHeight) return;
  S.textEdit?.close(true);
  if (pslide() === undefined || S.stale !== undefined) return;
  if (e.pointerType !== "mouse") {
    grayPress = { pointerId: e.pointerId, client: [e.clientX, e.clientY], moved: false };
    return;
  }
  if (e.button !== 0) return;
  if (S.drag !== undefined && S.drag.pointerId !== e.pointerId) abortDrag();
  const p = toStage(e);
  const multi = e.ctrlKey || e.metaKey;
  S.drag = { pointerId: e.pointerId, type: "marquee", start: p, client: [e.clientX, e.clientY], multi, base: multi ? S.selected : [], rect: spanRect(p, p), hits: [], moved: false };
  frame.setPointerCapture(e.pointerId);
  e.preventDefault();
});
canvas.addEventListener("pointermove", (e) => {
  if (grayPress !== undefined && grayPress.pointerId === e.pointerId && beyond(e, grayPress.client)) grayPress.moved = true;
});
canvas.addEventListener("pointerup", (e) => {
  const press = grayPress;
  if (press === undefined || press.pointerId !== e.pointerId) return;
  grayPress = undefined;
  if (!press.moved && !beyond(e, press.client) && !(e.ctrlKey || e.metaKey)) select([]);
});
canvas.addEventListener("pointercancel", (e) => {
  if (grayPress?.pointerId === e.pointerId) grayPress = undefined;
});

// ---- 2 本指の拡大・縮小（キャンバス全体。スライドの上と灰色の部分） ----
// 数えるのは、キャンバスの中で押された指（pointerType が touch）だけ（ペンとマウスは数えない。幅では切らない）。聞き手は 4 つとも window の
// capture に置く: 押下は、メニューを閉じる聞き手（menus.ts の closeOnOutside。document の capture）より先に門（メニューが開いているか）を読み、
// 舞台の枠と灰色の部分の聞き手より先に相を進めるため。動き・離し・取り消しは、押した先が描き直しで DOM から外れても届くため。
// 相の遷移:
//   1 本目（idle）              押下の時点で門が立っていたか（blocked）を記録し、あとは通常の聞き手に任せる
//   2 本目（idle）              直接テキスト編集を確定して閉じ、進行中のドラッグを捨て（abortDrag）、灰色の部分の記録を消す。そのうえで、
//                               blocked か今の門が立っているか、読み込み前なら wait、そうでなければ pinch
//   pinch・wait の間の押下      数えるだけ（3 本目以降は倍率に使わない。舞台の枠と灰色の部分の聞き手も指の押下では何もしない）
//   pinch の 2 本の動き         始めた時点の倍率と間隔を基準に pinchZoom で倍率を決め、前の中心の下の点を今の中心の下へ送る（zoomAround）
//   pinch の 2 本の離し・取り消し  wait（残った指では何も始め直さない）
//   全部離した                  idle に戻し、blocked を下ろす
// 取り消された指（pointercancel）も離しと同じに数から外す。倍率はその時点の値のまま残す（見るための操作で、戻すものが無い）。

/** キャンバスの上の指の相。idle: 0〜1 本（通常の聞き手が扱う）。pinch: 2 本で拡大・縮小中。wait: 全部離すまで何もしない。 */
                 
                    
                                                                                                            
                     

/** キャンバスの中で押されて、まだ離されていない指の番号と、今の画面座標。 */
const fingers = new Map                ();
let touchPhase             = { kind: "idle" };
/** 1 本目の押下の時点で門（pinchGated）が立っていたか。全部離すと下ろす。 */
let blocked = false;

/** 2 本指の拡大・縮小を始めない間（未保存の確認の層、素材のアップロードの画面、メニュー、発表）。キー操作の扱いとそろえる。 */
const pinchGated = () => S.leave !== undefined || uploadDialogOpen() || menuOpen() || S.presentation !== undefined;

function setTouchPhase(next            )       {
  touchPhase = next;
  mark("touchPhase", next.kind);
}

const midpoint = (a        , b        )         => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const distance = (a        , b        ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

window.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch" || !(e.target instanceof Node) || !canvas.contains(e.target)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (touchPhase.kind !== "idle") return;
  if (fingers.size === 1) {
    blocked = pinchGated();
    return;
  }
  S.textEdit?.close(true);
  abortDrag();
  grayPress = undefined;
  if (blocked || pinchGated() || body.dataset.loaded !== "1") return setTouchPhase({ kind: "wait" });
  const [[ida, a], [idb, b]] = [...fingers];
  setTouchPhase({ kind: "pinch", ids: [ida, idb], startDist: distance(a, b), startScale: S.scale, center: midpoint(a, b) });
}, true);

window.addEventListener("pointermove", (e) => {
  if (!fingers.has(e.pointerId)) return;
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  const pinch = touchPhase;
  if (pinch.kind !== "pinch" || !pinch.ids.includes(e.pointerId)) return;
  const a = fingers.get(pinch.ids[0]) ;
  const b = fingers.get(pinch.ids[1]) ;
  const center = midpoint(a, b);
  zoomAround(pinchZoom(pinch.startScale, pinch.startDist, distance(a, b), zoomFloorNow()), canvasPoint(pinch.center), canvasPoint(center));
  pinch.center = center;
}, true);

/** 指の離しと取り消し。数から外し、pinch の 2 本のどちらかなら wait、全部離したら idle。 */
function liftFinger(e              )       {
  if (!fingers.delete(e.pointerId)) return;
  if (fingers.size === 0) {
    blocked = false;
    setTouchPhase({ kind: "idle" });
  } else if (touchPhase.kind === "pinch" && touchPhase.ids.includes(e.pointerId)) {
    setTouchPhase({ kind: "wait" });
  }
}
window.addEventListener("pointerup", liftFinger, true);
window.addEventListener("pointercancel", liftFinger, true);

// 残った 1 本のブラウザのスクロール（灰色の部分）は pointer の出来事を止めても止まらないので、touchmove を止める。止めるのは指が 2 本以上か、
// 相が idle でない間（拡大・縮小の途中か、全部離すまで）だけ。1 本指だけの通常のスクロールは止めない。
canvas.addEventListener("touchmove", (e) => {
  if ((fingers.size >= 2 || touchPhase.kind !== "idle") && e.cancelable) e.preventDefault();
}, { passive: false });

// ---- 直接テキスト編集 ----

/**
 * 押した点 p（舞台の座標。e は画面の座標）が、文章の要素 id の描かれた字の行の塊の上なら、その字の文字列の位置。
 * 文章でない、直接は編集できない、要素の辺から画面上 4px 以内（縁）、字の上でないときは undefined（オブジェクトとして扱う）。
 */
function glyphCaret(id        , e              , p        )                     {
  const el = rawElement(id);
  const pel = playerElement(id);
  if (el?.kind !== "text" || pel === undefined || !canEdit(el, S.step, "text").ok) return undefined;
  const r = frameRect(pel, S.step);
  const edge = 4 / S.scale;
  if (p[0] < r.x + edge || p[0] > r.x + r.w - edge || p[1] < r.y + edge || p[1] > r.y + r.h - edge) return undefined;
  const source = stageNode(id)?.querySelector             (".text");
  if (source === null || source === undefined) return undefined;
  const on = glyphLines(source).some((l) => l.left <= e.clientX && e.clientX <= l.right && l.top <= e.clientY && e.clientY <= l.bottom);
  return on ? offsetAtPoint(source, e.clientX, e.clientY) : undefined;
}

/**
 * text 要素（文章）と math 要素（TeX）を、矩形に重ねた編集要素で編集する（文章は舞台と同じ形の contenteditable、数式は textarea）。
 * caret は文章を開くときのカーソルの位置（字の上を押したとき）。無ければ全体を選ぶ。編集できない要素は理由を出して開かない。
 */
function openDirect(id        , caret         )       {
  const el = rawElement(id);
  const pel = playerElement(id);
  if (el === undefined || pel === undefined || S.stale !== undefined || (el.kind !== "text" && el.kind !== "math")) return;
  const field               = el.kind === "text" ? "text" : "tex";
  const verdict = canEdit(el, S.step, field);
  if (!verdict.ok) return refuse(`直接は編集できない: ${verdict.reason}`);
  const slideIndex = S.slide;
  const original = el.kind === "text" ? el.text ?? "" : el.tex;
  const originalRuns = el.kind === "text" ? el.runs : undefined;
  const colors = S.theme.colors;
  S.textEdit = openDirectEdit({
    host: frame, id, rect: frameRect(pel, S.step), value: original, stage: stageEl, tex: el.kind === "math", markers: S.theme.bullet.markers, caret,
    source: stageNode(id)?.querySelector             (el.kind === "text" ? ".text" : ".math") ?? null,
    ...(el.kind === "text" ? { runs: originalRuns ?? [], runColor: (t        ) => (Object.hasOwn(colors, t) ? colors[t].hex : undefined), onChange: syncRunButtons } : {}),
    done: (value, runs) => {
      S.textEdit = undefined;
      mark("textEditing", "0");
      if (value === undefined) drawOverlay();
      else if (el.kind === "text" && runs !== undefined && !sameRuns(runs, originalRuns)) commit(setTextRuns(deck(), slideIndex, id, value, runs));
      else if (value !== original) commit(setElementField(deck(), slideIndex, id, field, value));
      else drawOverlay();
      syncRunButtons();
      idle();
    },
  });
  mark("textEditing", "1");
  syncRunButtons();
  // 編集中は選択の枠とハンドルを出さない（編集用の枠 1 つだけ）。
  drawOverlay();
}

frame.addEventListener("dblclick", (e) => {
  const slide = pslide();
  if (slide === undefined || S.stale !== undefined || S.textEdit !== undefined) return;
  // 修飾キー（Ctrl・Cmd）付きのダブルクリックは足し引きのクリックの続きなので、編集を開かない。
  if (e.ctrlKey || e.metaKey) return;
  const id = hitTest(rawSlide(), slide, S.step, toStage(e), 4 / S.scale);
  if (id === undefined) return;
  // 複数選択の中の要素なら、その 1 つを選んでから開く。
  if (single() !== id) select([id]);
  if (rawElement(id)?.kind === "table") {
    // 表: ダブルクリックしたセルの文を直接編集する。
    const cell = tableCellAt(id, e.clientX, e.clientY);
    if (cell !== undefined) openCell(id, cell.row, cell.col);
    return;
  }
  openDirect(id);
});

/** 表 id の row 行 col 列（0 始まり）のセルの文を、セルに重ねた編集要素で直接編集する。確定は setTableCell の 1 件。 */
function openCell(id        , row        , col        )       {
  const el = rawElement(id);
  const node = tableCellNode(id, row, col);
  if (el?.kind !== "table" || node === undefined || S.stale !== undefined) return;
  const original = el.rows[row]?.[col];
  if (original === undefined) return;
  const slideIndex = S.slide;
  S.tableCell = { id, row, col };
  S.textEdit = openDirectEdit({
    host: frame, id, rect: stageRect(node), value: original, stage: stageEl, tex: false, markers: [], source: node               ,
    done: (value) => {
      S.textEdit = undefined;
      mark("textEditing", "0");
      if (value !== undefined && value !== original) commit(setTableCell(deck(), slideIndex, id, row, col, value));
      else drawOverlay();
      idle();
    },
  });
  mark("textEditing", "1");
  drawOverlay();
}

// ---- 一覧 ----

/** 選択を ids にする（空なら選択を外す）。 */
function select(ids                   )       {
  setSelected(ids);
  refreshPanels();
  drawOverlay();
}

/** 表示中のステップで見えている要素を全部選ぶ（Ctrl+A）。 */
function selectAll()       {
  const slide = pslide();
  if (slide === undefined) return;
  select(slide.elements.filter((pe) => pe.appearAt <= S.step && S.step < pe.disappearAt).map((pe) => pe.id));
}

/** ステップ s を表示する（ステップのサムネイル）。 */
function goStep(s        )       {
  S.step = s;
  showCanvas();
  refreshPanels();
}

/** 選択が無いときの上下キー: 次（dir 1）か前（-1）のステップへ。スライドの境目をまたぎ、デッキの両端では何もしない。 */
function stepBy(dir        )       {
  const to = stepNeighbor(deck(), { slide: S.slide, step: S.step }, dir);
  if (to.slide === S.slide && to.step === S.step) return;
  S.slide = to.slide;
  S.step = to.step;
  setSelected([]);
  showCanvas();
  refreshPanels();
}

/** スライド index のステップ 0 へ移り、要素の選択を外す（サムネイル、PageUp / PageDown）。 */
function goSlide(index        )       {
  if (index < 0 || index >= deck().slides.length) return;
  S.slide = index;
  S.step = 0;
  setSelected([]);
  showCanvas();
  refreshPanels();
}

function listButton(text        , current         , data                        , onClick                         , dim = false)                {
  const button = make("button", { type: "button", textContent: text, className: dim ? "ed-dim" : "" }, data);
  button.setAttribute("aria-current", String(current));
  button.addEventListener("click", onClick);
  const li = make("li");
  li.append(button);
  return li;
}

function refreshLists()       {
  const count = pslide()?.stepCount ?? 1;
  thumbs?.show(deck().slides, S.slide, S.stale !== undefined, { count, current: S.step });
  mark("currentStep", String(S.step));
  mark("stepCount", String(count));
  mark("selectedCount", String(S.selected.length));
  part("elements").replaceChildren(...(rawSlide()?.elements ?? []).map((el) => {
    const visible = (el.appearAt ?? 0) <= S.step && (el.disappearAt === undefined || S.step < el.disappearAt);
    const pick = (e            ) => select(e.ctrlKey || e.metaKey ? toggleIds(S.selected, [el.id]) : [el.id]);
    return listButton(`${el.id}（${el.kind}）`, S.selected.includes(el.id), { elementId: el.id }, pick, !visible);
  }));
  part("violations").replaceChildren(
    ...(S.renderError === undefined ? [] : [make("li", { textContent: S.renderError })]),
    ...(S.violations.length === 0 && S.renderError === undefined ? [make("li", { className: "ed-ok", textContent: "違反なし" }, { none: "" })] : []),
    ...S.violations.map((v) => make("li", { textContent: v.text }, { rule: v.rule })),
  );
  const problems = S.violations.length + (S.renderError === undefined ? 0 : 1);
  mark("violationCount", String(problems));
  railBadge.hidden = problems === 0;
  railBadge.textContent = problems === 0 ? "" : String(problems);
}

// ---- 右の作業パネル ----

/** 作業パネルを開く（tab）か閉じる（undefined）。開閉はレールのタブと、表示のメニューと、図を開く口からだけ呼ぶ。 */
function setPanel(tab                      )       {
  dispatchShell({ type: "panel", tab });
}

for (const b of document.querySelectorAll             ("[data-rail-tab]")) {
  b.addEventListener("click", () => setPanel(togglePanel(S.shell.panel, b.dataset.railTab            )));
}

// ---- 殻の開閉（狭い画面。narrow.ts） ----

const thumbsToggle = part                   ("thumbs-toggle");
const narrowQuery = matchMedia(NARROW_QUERY);
const printQuery = matchMedia("print");

/** 殻の開閉を出来事 e で進める。状態を変えるのはここだけで、変わったときだけ画面へ当てる。 */
function dispatchShell(e            )          {
  const next = shellStep(S.shell, e);
  if (next === S.shell) return false;
  const opened = next.thumbs && !S.shell.thumbs;
  S.shell = next;
  applyShell();
  if (opened) document.querySelector('[data-slide-index][aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  return true;
}

/** 殻の開閉を画面へ当てる（body の目印、開閉のボタン、作業パネル）。倍率と重ねる層を置き直す。 */
function applyShell()       {
  const { narrow, thumbs, panel } = S.shell;
  mark("narrow", narrow ? "1" : "0");
  mark("thumbs", thumbs ? "open" : "closed");
  thumbsToggle.setAttribute("aria-pressed", String(thumbs));
  workPanel.hidden = panel === undefined;
  for (const t of PANEL_TABS) part(`panel-body="${t}"`).hidden = t !== panel;
  for (const b of document.querySelectorAll             ("[data-rail-tab]")) b.setAttribute("aria-pressed", String(b.dataset.railTab === panel));
  workPanel.querySelector(".ed-panel-head") .textContent = panel === undefined ? "" : PANEL_TITLES[panel];
  mark("panelOpen", panel ?? "");
  layout();
  drawOverlay();
}

/** 今の画面幅を知らせる。印刷のメディアの間は printing。 */
function sendWidth()       {
  dispatchShell({ type: "width", narrow: narrowQuery.matches, printing: printQuery.matches });
}

thumbsToggle.addEventListener("click", () => dispatchShell({ type: "toggle-thumbs" }));
narrowQuery.addEventListener("change", sendWidth);
printQuery.addEventListener("change", () => {
  if (!printQuery.matches) sendWidth();
});
// 読み込んだ時点の印（Web 版では解錠の後にこの module を読む）。
mark("narrow", S.shell.narrow ? "1" : "0");
mark("thumbs", "closed");

// ---- インスペクタ ----

function why(verdict         , key        )                          {
  return verdict.ok ? undefined : make("div", { className: "ed-why", textContent: verdict.reason }, { why: key });
}

/** 選択肢を names にする。value は名前のまま、見える文言は label（プリセットは preset-labels.ts の文言。省けば名前そのまま）。 */
function options(select                   , empty                    , names                   , value                    , label                           = (n) => n)       {
  select.replaceChildren(...(empty === undefined ? [] : [make("option", { value: "", textContent: empty })]), ...names.map((n) => make("option", { value: n, textContent: label(n) })));
  select.value = value ?? "";
}

/** 欄 1 つ。編集できなければ欄を使えなくし、showWhy なら理由（[data-why]）を欄の後に出す（下の帯の段数は出さない）。 */
function fieldRow(key        , label        , control                                                            , verdict         , showWhy = true)              {
  control.disabled = !verdict.ok;
  const row = make("div", { className: "ed-field" });
  const caption = make("label", { textContent: label });
  caption.append(control);
  row.append(caption);
  const reason = showWhy ? why(verdict, key) : undefined;
  if (reason !== undefined) row.append(reason);
  return row;
}

function numberValue(text        )                            {
  if (text.trim() === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function presetKindOf(field              )             {
  return field === "appear" ? "appear" : field === "disappear" ? "disappear" : "morph";
}

function elementControl(el            , field              )                                                             {
  const spec = FIELD_SPECS[field];
  const raw = (el                           )[field];
  const set = (value                                       ) => commit(setElementField(deck(), S.slide, el.id, field, value));
  const data = { field };
  switch (spec.input) {
    case "text":
    case "tex": {
      const control = spec.input === "text" ? make("textarea", {}, data) : make("input", { type: "text" }, data);
      control.value = typeof raw === "string" ? raw : "";
      control.addEventListener("change", () => set(control.value));
      return control;
    }
    case "bool": {
      const control = make("input", { type: "checkbox", checked: raw === true }, data);
      control.addEventListener("change", () => set(control.checked));
      return control;
    }
    case "token":
    case "status":
    case "role":
    case "preset": {
      const control = make("select", {}, data);
      const names = spec.input === "token" ? Object.keys(S.theme.colors)
        : spec.input === "status" ? Object.keys(S.theme.statusColors)
          : spec.input === "role" ? ROLES
            : Object.keys(S.theme.animation.presets[presetKindOf(field)]);
      const value = spec.input === "preset" ? presetName(raw         ) : (raw                      );
      options(control, spec.input === "status" ? "なし" : "既定", names, value, spec.input === "preset" ? presetLabel : undefined);
      control.addEventListener("change", () => set(control.value === "" ? undefined : control.value));
      return control;
    }
    default: {
      const control = make("input", { type: "number", step: spec.input === "number" ? "any" : "1", min: spec.input === "number" ? "" : "0" }, data);
      control.value = typeof raw === "number" ? String(raw) : "";
      const pel = playerElement(el.id);
      if (raw === undefined && pel !== undefined && (field === "x" || field === "y" || field === "w" || field === "h")) {
        const r = frameRect(pel, S.step);
        control.placeholder = String({ x: r.x, y: r.y, w: r.w, h: r.h }[field]);
      }
      if (field === "disappearAt") control.placeholder = "最後まで";
      control.addEventListener("change", () => {
        const n = numberValue(control.value);
        if (n === null) return refreshPanels(true);
        // x, y, w, h は 1 pt グリッドへそろえて書く（空はキーを消す）。
        set(typeof n === "number" ? gridFieldValue(field, n, S.theme) : n);
      });
      return control;
    }
  }
}

/** 種類ごとの、基本の層を組み替える欄（ipe / image のファイル、shape の形）と、Ipe の図を開く口。 */
function kindRows(el            )                {
  const rows                = [];
  if (el.kind === "ipe" || el.kind === "image" || el.kind === "video") {
    const control = make("select", {}, { field: "src" });
    const choices = assetChoices(el.kind, S.assets);
    options(control, undefined, choices.includes(el.src) ? choices : [el.src, ...choices], el.src);
    control.addEventListener("change", () => commit(setElementSrc(deck(), S.slide, el.id, control.value, S.assets)));
    rows.push(fieldRow("src", SRC_LABELS[el.kind], control, { ok: true }));
  }
  if (el.kind === "table") rows.push(...tableRows(el));
  if (el.kind === "shape") {
    const control = make("select", {}, { field: "shape" });
    control.replaceChildren(make("option", { value: "rect", textContent: "四角（rect）" }), make("option", { value: "ellipse", textContent: "楕円（ellipse）" }));
    control.value = el.shape;
    control.addEventListener("change", () => commit(setShapeKind(deck(), S.slide, el.id, control.value === "ellipse" ? "ellipse" : "rect")));
    rows.push(fieldRow("shape", "形", control, { ok: true }));
  }
  if (el.kind === "ipe" && canEdit(el, S.step, "w").ok && canEdit(el, S.step, "h").ok) {
    // 「実寸に戻す」: 基本の層の w と h を書けるときだけ置き、出すかどうかと寸法は描画のたびに syncIpeRealSize が合わせる
    // （実寸が分かっていて、今の描画の w と h が実寸とちょうど合わないときだけ出す）。
    const box = make("div", { className: "ed-element-actions" });
    const button = make("button", { type: "button", hidden: true }, { ipeRealSizeFor: el.id });
    button.addEventListener("click", () => {
      const real = ipeRealSizeOf(el.id);
      if (real === undefined) return;
      const op = setIpeRealSize(deck(), S.slide, el.id, S.step, real, S.theme);
      if (!op.ok) return refuse(op.reason);
      commit(op.deck);
    });
    box.append(button);
    rows.push(box);
  }
  if (el.kind === "ipe") {
    const open = editorOptions.openFigure;
    if (open !== undefined) {
      const box = make("div", { className: "ed-element-actions" });
      const button = make("button", { type: "button", textContent: "Ipe で開く" }, { openFigure: el.src });
      button.addEventListener("click", () => {
        setPanel("figures");
        open(el.src);
      });
      box.append(button);
      rows.push(box);
    } else {
      rows.push(make("div", { className: "ed-reason", textContent: `図は Ipe で直す: node src/main.ts figure <デッキのフォルダ> ${el.src}` }, { figureGuide: "" }));
    }
  }
  return rows;
}

/**
 * 表の操作の口（書式パネル）。行と列の追加は対象のセルの行・列の直後（対象が無ければ末尾）、削除は対象の行・列（無ければ末尾）、
 * 見出しの切り替え。最後の 1 行・1 列では削除のボタンを使えなくする。
 */
function tableRows(el                                        )                {
  const target = S.tableCell?.id === el.id ? S.tableCell : undefined;
  const columns = tableColumnCount(el.rows);
  const box = make("div", { className: "ed-element-actions" });
  const op = (name        , label        , run            , disabled = false)                    => {
    const b = make("button", { type: "button", textContent: label, disabled }, { tableOp: name });
    b.addEventListener("click", run);
    box.append(b);
    return b;
  };
  const structural = (result        , deleted         ) => {
    if (!result.ok) return refuse(result.reason);
    if (deleted) S.tableCell = undefined;
    commit(result.deck);
  };
  op("add-row", "行を追加", () => structural(addTableRow(deck(), S.slide, el.id, target?.row), false));
  op("add-column", "列を追加", () => structural(addTableColumn(deck(), S.slide, el.id, target?.col), false));
  op("delete-row", "行を削除", () => structural(deleteTableRow(deck(), S.slide, el.id, target?.row), true), el.rows.length <= 1);
  op("delete-column", "列を削除", () => structural(deleteTableColumn(deck(), S.slide, el.id, target?.col), true), columns <= 1);
  op("header", "見出し", () => commit(toggleTableHeader(deck(), S.slide, el.id))).setAttribute("aria-pressed", String(el.header === true));
  const where = target === undefined ? "対象のセル: なし（行と列の追加・削除は末尾）" : `対象のセル: ${target.row + 1} 行 ${target.col + 1} 列`;
  return [box, make("div", { className: "ed-reason", textContent: `セルはダブルクリックで編集する。${where}` }, { tableTarget: "" })];
}

function refreshInspector(force         )       {
  const t = S.tableCell;
  const key = `${S.slide}/${S.step}/${S.selected.join(",")}/${S.revision}/${t === undefined ? "" : `${t.id}:${t.row},${t.col}`}`;
  const slide = rawSlide();
  if (!force && key === S.inspectorKey && body.dataset.loaded === "1") return;
  S.inspectorKey = key;
  if (slide === undefined) return;

  const transition = make("select", {}, { slideField: "transition" });
  options(transition, "既定", Object.keys(S.theme.animation.presets.slide), presetName(slide.transition), presetLabel);
  transition.addEventListener("change", () => commit(setSlideField(deck(), S.slide, "transition", transition.value === "" ? undefined : transition.value)));
  const stepCount = make("input", { type: "number", step: "1", min: "1", value: slide.stepCount === undefined ? "" : String(slide.stepCount) }, { slideField: "stepCount" });
  stepCount.placeholder = `自動（${pslide()?.stepCount ?? 1}）`;
  stepCount.addEventListener("change", () => {
    const n = numberValue(stepCount.value);
    if (typeof n !== "number") return refreshPanels(true);
    commit(setSlideField(deck(), S.slide, "stepCount", n));
  });
  const slideRows = [
    fieldRow("transition", "切り替え", transition, canEditSlide(slide, "transition")),
    // 段数を編集できない理由（明示されていない）は出さない。欄の placeholder の「自動（n）」で分かる。
    fieldRow("stepCount", "段数", stepCount, canEditSlide(slide, "stepCount"), false),
  ];
  // ページ番号の切り替えは白紙のスライドでだけ出す（白紙以外は常にページ番号あり）。表示は解決後の有無（省略ならテーマの既定）。
  const pageVerdict = canEditSlide(slide, "pageNumber");
  if (pageVerdict.ok) {
    const pageNumber = make("input", { type: "checkbox", checked: hasPageNumber(slide, S.theme) }, { slideField: "pageNumber" });
    pageNumber.addEventListener("change", () => commit(setSlideField(deck(), S.slide, "pageNumber", pageNumber.checked)));
    slideRows.push(fieldRow("pageNumber", "ページ番号", pageNumber, pageVerdict));
  }
  part("slide-inspector").replaceChildren(...slideRows);

  const inspector = part("inspector");
  const chosen = selectedElements();
  if (chosen.length >= 2) {
    // 複数選択: 選んだ数と、文字の揃えの口だけを出す。
    inspector.replaceChildren(make("div", { className: "ed-head", textContent: `${chosen.length} 個の要素を選択中` }), ...alignRows(chosen));
    return;
  }
  const el = chosen[0];
  if (el === undefined) {
    inspector.replaceChildren(make("div", { className: "ed-reason", textContent: "キャンバスか要素の一覧で要素を選ぶ" }));
    return;
  }
  const head = make("div", { className: "ed-head", textContent: `${el.id}（${el.kind}${el.objectTag === undefined ? "" : `、${el.objectTag}`}）` });
  const rows = inspectorFields(el.kind).map((field) => fieldRow(field, FIELD_SPECS[field].label, elementControl(el, field), canEdit(el, S.step, field)));
  // 文字と数式は出現・消失・モーフが即時に固定なので、その 3 欄の代わりに 1 行で知らせる（deck の値には触れない）。
  if (INSTANT_KINDS.has(el.kind)) rows.push(make("div", { className: "ed-reason", textContent: INSTANT_NOTE }, { instantNote: "" }));
  const notes                = [];
  for (const action of ["move", "resize"]         ) {
    const verdict = canEdit(el, S.step, action);
    if (!verdict.ok) notes.push(make("div", { className: "ed-why", textContent: `${action === "move" ? "移動" : "リサイズ"}: ${verdict.reason}` }, { why: action }));
  }
  if (el.states !== undefined || el.keyframes !== undefined || el.motion !== undefined) {
    notes.push(make("div", { className: "ed-reason", textContent: "states / keyframes / motion は読み取り専用（v1 では編集しない）" }));
  }
  inspector.replaceChildren(head, ...notes, ...kindRows(el), ...alignRows([el]), ...runRows(el), ...rows);
  syncRunButtons();
  syncIpeRealSize();
}

/**
 * ipe 要素 id の、戻す先の実寸（units。描画の応答の ipeSizes そのもの。図の点の外形で、整数 pt にそろっている）。
 * 実寸が分からないか、今の描画の w と h が実寸とちょうど合うなら undefined。表示と書く値は、この 1 つの値から作る。
 */
function ipeRealSizeOf(id        )                                       {
  const el = rawElement(id);
  const pel = playerElement(id);
  if (el?.kind !== "ipe" || pel === undefined || !Object.hasOwn(S.ipeSizes, el.src)) return undefined;
  const real = S.ipeSizes[el.src];
  const rect = frameRect(pel, S.step);
  return rect.w !== real.w || rect.h !== real.h ? real : undefined;
}

/** 「実寸に戻す」のボタンを、今の描画と実寸に合わせる（合わないときだけ出し、data-ipe-real-size に戻す先の WxH を持つ）。 */
function syncIpeRealSize()       {
  for (const b of document.querySelectorAll                   ("[data-ipe-real-size-for]")) {
    const real = ipeRealSizeOf(b.dataset.ipeRealSizeFor );
    b.hidden = real === undefined;
    if (real === undefined) {
      delete b.dataset.ipeRealSize;
      b.textContent = "";
    } else {
      b.dataset.ipeRealSize = `${real.w}x${real.h}`;
      b.textContent = `実寸に戻す（${real.w}×${real.h}）`;
    }
  }
}

/**
 * 文字の一部の書式の口（書式パネル。text 要素だけ）。太字・斜体・テーマの色トークンの色見本（背景のトークンは除く）・色を外す。
 * 直接編集中だけ押せる（syncRunButtons）。押下でフォーカスを奪わない（mousedown と pointerdown を取り消す。blur で確定しない）。
 * 色は select を使わない（フォーカスが移って確定してしまうため）。
 */
function runRows(el            )                {
  if (el.kind !== "text") return [];
  const keep = (b             ) => {
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("pointerdown", (e) => e.preventDefault());
    return b;
  };
  const apply = (op          ) => {
    S.textEdit?.format?.(op);
    syncRunButtons();
  };
  const flag = (name                   , label        , title        ) => {
    const b = keep(make("button", { type: "button", className: "ed-tool ed-run-flag", textContent: label, title }, { runFormat: name }));
    b.setAttribute("aria-label", title);
    b.addEventListener("click", () => apply({ type: "flag", flag: name }));
    return b;
  };
  const swatches = Object.entries(S.theme.colors).filter(([token]) => token !== S.theme.background).map(([token, c]) => {
    const b = keep(make("button", { type: "button", className: "ed-tool ed-run-color", title: `文字の色 ${token}` }, { runColor: token }));
    b.style.setProperty("--run-color", c.hex);
    b.setAttribute("aria-label", `文字の色 ${token}`);
    b.addEventListener("click", () => apply({ type: "color", color: token }));
    return b;
  });
  const clear = keep(make("button", { type: "button", className: "ed-tool", textContent: "色を外す", title: "選んだ範囲の色を外す" }, { runColorClear: "" }));
  clear.addEventListener("click", () => apply({ type: "color", color: undefined }));
  const box = make("div", { className: "ed-field" }, { runFormats: "" });
  const caption = make("label", { textContent: "文字の一部の書式（直接編集中に選んだ範囲。Ctrl+B・Ctrl+I）" });
  const line = make("div", { className: "ed-align-row ed-run-row" });
  line.append(flag("bold", "B", "太字（Ctrl+B）"), flag("italic", "I", "斜体（Ctrl+I）"), ...swatches, clear);
  box.append(caption, line);
  return [box];
}

/** 書式の口を、直接編集の今の選択範囲に合わせる（編集中でなければ押せない。押された表示は選択の全部がその書式のとき）。 */
function syncRunButtons()       {
  const st = S.textEdit?.formatState?.();
  for (const b of document.querySelectorAll                   ("[data-run-format], [data-run-color], [data-run-color-clear]")) {
    b.disabled = st === undefined;
    const pressed = st === undefined ? false
      : b.dataset.runFormat === "bold" ? st.bold
      : b.dataset.runFormat === "italic" ? st.italic
      : b.dataset.runColor !== undefined ? st.color === b.dataset.runColor
      : false;
    b.setAttribute("aria-pressed", String(pressed));
  }
}

/**
 * 文字の揃えの口（書式パネル）。選択に text があれば左右の 4 つ、text か math があれば上下の 3 つを出す。
 * 今効いている値に aria-pressed="true" を付ける（複数で値が割れていれば、どれも押されていない）。
 * 押すと選んだ要素の全部（持てない種類は除く）に setTextAlign を 1 回かける（履歴の 1 件）。
 */
function alignRows(els                       )                {
  const slide = rawSlide();
  if (slide === undefined) return [];
  const effective = els.map((el) => effectiveTextAlign(el, slide, S.theme));
  const row = (field                , label        , choices                                     ) => {
    const values = new Set(effective.map((v) => v[field]).filter((v) => v !== undefined));
    const buttons = choices.map(([value, title, icon]) => {
      const b = make("button", { type: "button", className: "ed-tool", title }, field === "align" ? { textAlign: value } : { textValign: value });
      b.innerHTML = icon;
      b.setAttribute("aria-label", title);
      b.setAttribute("aria-pressed", String(values.size === 1 && values.has(value         )));
      b.addEventListener("click", () => commit(setTextAlign(deck(), S.slide, S.selected, field, value                          , S.theme)));
      return b;
    });
    const box = make("div", { className: "ed-field" });
    const caption = make("label", { textContent: label });
    const line = make("div", { className: "ed-align-row" });
    line.append(...buttons);
    box.append(caption, line);
    return box;
  };
  const rows                = [];
  if (els.some((el) => el.kind === "text")) rows.push(row("align", "文字の左右の揃え", TEXT_ALIGNS));
  if (els.some((el) => el.kind === "text" || el.kind === "math")) rows.push(row("valign", "文字の上下の揃え", TEXT_VALIGNS));
  return rows;
}

// ---- 要素とスライドの操作 ----

/** 選んでいる要素と、そのプレイヤー用データ（1 つだけ選んでいるとき）。無ければ理由を出して undefined。 */
function selectedPair()                                                                                     {
  const el = rawElement(single());
  if (el === undefined) return undefined;
  const pel = playerElement(el.id);
  if (pel === undefined || S.stale !== undefined) {
    refuse("舞台がまだ今の deck を描いていない（検証の結果を待つ）");
    return undefined;
  }
  return { el, pel };
}

/** 選んでいる要素の全部と、そのプレイヤー用データ（要素の並びの順）。舞台が古いときは理由を出して（loud なら）undefined。 */
function selectedItems(loud = true)                     {
  const els = selectedElements();
  const items = els.flatMap((el) => {
    const pel = playerElement(el.id);
    return pel === undefined ? [] : [{ el, pel }];
  });
  if (items.length !== els.length || S.stale !== undefined) {
    if (loud) refuse("舞台がまだ今の deck を描いていない（検証の結果を待つ）");
    return undefined;
  }
  return items;
}

function slideOp(op                             )       {
  if (!op.ok) return refuse(op.reason);
  S.slide = op.slide;
  S.step = 0;
  setSelected([]);
  commit(op.deck);
}

function deleteSelected()       {
  const ids = selectedElements().map((e) => e.id);
  if (ids.length === 0) return;
  const op = ids.length === 1 ? deleteElement(deck(), S.slide, ids[0]) : deleteElements(deck(), S.slide, ids);
  if (!op.ok) return refuse(op.reason);
  setSelected([]);
  commit(op.deck);
}

function duplicateSelected()       {
  if (S.selected.length >= 2) {
    const items = selectedItems();
    if (items === undefined) return;
    const op = duplicateElements(deck(), S.slide, items, S.step, S.theme);
    if (!op.ok) return refuse(op.reason);
    setSelected(op.ids);
    return commit(op.deck);
  }
  const pair = selectedPair();
  if (pair === undefined) return;
  const op = duplicateElement(deck(), S.slide, pair.el.id, pair.pel, S.step, S.theme);
  if (!op.ok) return refuse(op.reason);
  setSelected([op.id]);
  commit(op.deck);
}

function copySelected()       {
  const items = selectedItems();
  if (items === undefined || items.length === 0) return;
  const clips = items.length === 1 ? [copyElement(deck(), S.slide, items[0].el.id, items[0].pel, S.step)].filter((c)            => c !== undefined)
    : copyElements(deck(), S.slide, items, S.step);
  S.clip = clips.length === 0 ? undefined : clips;
  mark("clipboard", S.clip === undefined ? "0" : "1");
  S.message = S.clip === undefined ? NO_MESSAGE : success(`コピーした: ${clips.map((c) => c.element.id).join("、")}`);
  refreshSave();
}

function paste()       {
  if (S.clip === undefined || rawSlide() === undefined) return;
  if (S.clip.length === 1) {
    const op = pasteElement(deck(), S.slide, S.clip[0], S.theme);
    if (!op.ok) return refuse(`貼り付けなかった: ${op.reason}`);
    setSelected([op.id]);
    return commit(op.deck);
  }
  const op = pasteElements(deck(), S.slide, S.clip, S.theme);
  if (!op.ok) return refuse(`貼り付けなかった: ${op.reason}`);
  setSelected(op.ids);
  commit(op.deck);
}

function reorder(where       )       {
  const one = rawElement(single());
  if (one !== undefined) return commit(reorderElement(deck(), S.slide, one.id, where));
  if (S.selected.length >= 2) commit(reorderElements(deck(), S.slide, S.selected, where));
}

/** 位置整理の揃え（揃える相手は arrangeTarget）。1 つだけのときは今までの舞台への整列。 */
function align(how       )       {
  if (S.selected.length === 1) {
    const pair = selectedPair();
    if (pair === undefined) return;
    const op = alignElement(deck(), S.slide, pair.el.id, pair.pel, S.step, S.theme, how);
    if (!op.ok) return refuse(`揃えられない: ${op.reason}`);
    return commit(op.deck);
  }
  const items = selectedItems();
  if (items === undefined) return;
  const op = arrangeElements(deck(), S.slide, items, S.step, S.theme, how, arrangeTarget());
  if (!op.ok) return refuse(`揃えられない: ${op.reason}`);
  commit(op.deck);
}

/** 等間隔（3 つ以上）。 */
function distribute(axis      )       {
  const items = selectedItems();
  if (items === undefined) return;
  const op = distributeElements(deck(), S.slide, items, S.step, axis, S.theme);
  if (!op.ok) return refuse(`等間隔にできない: ${op.reason}`);
  commit(op.deck);
}

/**
 * 選択を ids にする（選択を書き換えるのはここだけ）。選択が 1 つ以下から 2 つ以上へ変わったら、揃える相手を
 * 既定の選択範囲へ戻す（1 つのときはいつもスライド。arrangeTarget を見る）。
 */
function setSelected(ids                   )       {
  if (S.selected.length < 2 && ids.length >= 2) S.arrangeTo = "selection";
  S.selected = ids;
  // 対象のセルは、その表を 1 つだけ選んでいる間だけ持つ。
  if (S.tableCell !== undefined && !(ids.length === 1 && ids[0] === S.tableCell.id)) S.tableCell = undefined;
}

/** 揃える相手を選ぶ（複数選択のときだけ選択範囲を選べる）。 */
function setArrangeTo(to           )       {
  if (to === "selection" && S.selected.length < 2) return;
  S.arrangeTo = to;
  refreshCommands();
}

/** 矢印キーの微移動（1 回が履歴の 1 件）。キャンバスで動かせない要素は理由を出して動かさない（複数なら全体を断る）。 */
function nudge(dx        , dy        )       {
  if (S.selected.length >= 2) {
    const items = selectedItems();
    if (items === undefined) return;
    const op = moveElements(deck(), S.slide, items, S.step, [dx, dy], S.theme);
    if (!op.ok) return refuse(op.reason);
    return commit(op.deck);
  }
  const pair = selectedPair();
  if (pair === undefined) return;
  const verdict = canEdit(pair.el, S.step, "move");
  if (!verdict.ok) return refuse(`動かせない: ${verdict.reason}`);
  commit(moveElement(deck(), S.slide, pair.el.id, pair.pel, S.step, [dx, dy], S.theme));
}

const hasSelection = () => selectedElements().length > 0;
const ready = () => rawSlide() !== undefined;

/** 画面の操作の表。メニューの項目（data-menu-item）とツールバーのボタン（data-tool）は、同じ名前でここを引く。 */
const COMMANDS                                                                = {
  save: { run: () => requestSave(), enabled: () => !saveButton.disabled },
  undo: { run: () => travel(undo(S.history)), enabled: () => S.history.past.length > 0 },
  redo: { run: () => travel(redo(S.history)), enabled: () => S.history.future.length > 0 },
  present: { run: () => requestOutput("present"), enabled: () => !presentButton.disabled },
  export: { run: () => requestOutput("export"), enabled: () => !exportButton.hidden && !exportButton.disabled },
  pdf: { run: () => requestPdf(false), enabled: () => !pdfButton.disabled },
  "pdf-video": { run: () => requestPdf(true), enabled: () => !pdfButton.disabled },
  "select-all": { run: selectAll, enabled: ready },
  copy: { run: copySelected, enabled: hasSelection },
  paste: { run: paste, enabled: () => S.clip !== undefined && ready() },
  duplicate: { run: duplicateSelected, enabled: hasSelection },
  delete: { run: deleteSelected, enabled: hasSelection },
  deselect: { run: () => select([]), enabled: hasSelection },
  front: { run: () => reorder("front"), enabled: hasSelection },
  forward: { run: () => reorder("forward"), enabled: hasSelection },
  backward: { run: () => reorder("backward"), enabled: hasSelection },
  back: { run: () => reorder("back"), enabled: hasSelection },
  "align-left": { run: () => align("left"), enabled: hasSelection },
  "align-center": { run: () => align("center"), enabled: hasSelection },
  "align-right": { run: () => align("right"), enabled: hasSelection },
  "align-top": { run: () => align("top"), enabled: hasSelection },
  "align-middle": { run: () => align("middle"), enabled: hasSelection },
  "align-bottom": { run: () => align("bottom"), enabled: hasSelection },
  "distribute-h": { run: () => distribute("horizontal"), enabled: () => selectedElements().length >= 3 },
  "distribute-v": { run: () => distribute("vertical"), enabled: () => selectedElements().length >= 3 },
  "slide-duplicate": { run: () => slideOp(duplicateSlide(deck(), S.slide)), enabled: ready },
  "slide-delete": { run: () => slideOp(deleteSlide(deck(), S.slide)), enabled: () => deck().slides.length > 1 },
  "slide-up": { run: () => slideOp(moveSlide(deck(), S.slide, S.slide - 1)), enabled: () => S.slide > 0 },
  "slide-down": { run: () => slideOp(moveSlide(deck(), S.slide, S.slide + 1)), enabled: () => S.slide < deck().slides.length - 1 },
  ...Object.fromEntries(PANEL_TABS.map((t) => [`panel-${t}`, { run: () => setPanel(togglePanel(S.shell.panel, t)), enabled: () => t !== "figures" || editorOptions.openFigure !== undefined }])),
  ...Object.fromEntries(TOOLBAR_ADD_KINDS.map((k) => [`add-${k}`, { run: () => addKind(k, addSource(k)), enabled: () => canAdd(k, S.assets).ok && ready() }])),
  upload: { run: openUpload, enabled: () => backend.uploadAsset !== undefined && !S.uploading && !S.saving },
  "back-to-decks": { run: () => requestLeave(), enabled: () => editorOptions.onLeave !== undefined },
};

function runCommand(name                    )       {
  const command = name === undefined ? undefined : COMMANDS[name];
  if (command !== undefined && command.enabled()) command.run();
}

/** メニューの項目とツールバーのボタンの、使える・使えないを今の状態に合わせる。揃える相手の印もここで合わせる。 */
function refreshCommands()       {
  for (const node of document.querySelectorAll                   ("[data-menu-item], [data-tool]")) {
    const command = COMMANDS[node.dataset.menuItem ?? node.dataset.tool ?? ""];
    node.disabled = command === undefined || !command.enabled();
  }
  const to = arrangeTarget();
  mark("arrangeTo", to);
  for (const node of document.querySelectorAll                   ("[data-arrange-to]")) {
    node.setAttribute("aria-checked", String(node.dataset.arrangeTo === to));
    node.disabled = node.dataset.arrangeTo === "selection" && S.selected.length < 2;
  }
}

// ---- メニューとツールバー ----

function buildMenus()       {
  const bar = document.querySelector             (".ed-menubar") ;
  const cmd = (command        , label        , shortcut         )           => ({ label, data: { menuItem: command }, shortcut });
  const web = backend.exportHtml !== undefined;
  const menus                                                       = [
    { name: "file", label: "ファイル", items: [
      ...(editorOptions.onLeave !== undefined ? [cmd("back-to-decks", "デッキ一覧へ戻る")] : []),
      cmd("save", "保存", "Ctrl+S"), ...(web ? [cmd("export", "発表用 HTML を出力")] : []), cmd("pdf", "PDF を出力"), cmd("pdf-video", "PDF を出力（動画を含む）"), "sep", cmd("present", "スライドショー"),
    ] },
    { name: "edit", label: "編集", items: [
      cmd("undo", "元に戻す", "Ctrl+Z"), cmd("redo", "やり直す", "Ctrl+Shift+Z"), "sep",
      cmd("copy", "コピー", "Ctrl+C"), cmd("paste", "貼り付け", "Ctrl+V"), cmd("duplicate", "複製", "Ctrl+D"), cmd("delete", "削除", "Delete"), "sep",
      cmd("select-all", "すべて選択", "Ctrl+A"), cmd("deselect", "選択を解除", "Esc"),
    ] },
    { name: "view", label: "表示", items: PANEL_TABS.filter((t) => t !== "figures" || editorOptions.openFigure !== undefined).map((t) => cmd(`panel-${t}`, `${PANEL_TITLES[t]}のパネル`)) },
    { name: "insert", label: "挿入", items: [
      ...TOOLBAR_ADD_KINDS.map((k) => cmd(`add-${k}`, ADD_LABELS[k])),
      ...(backend.uploadAsset !== undefined ? ["sep"         , cmd("upload", "素材をアップロード…")] : []),
    ] },
    { name: "slide", label: "スライド", items: [
      { heading: "新しいスライド" },
      ...Object.keys(S.theme.layouts).map((name)           => ({ label: name, data: { layout: name } })),
      "sep", cmd("slide-duplicate", "スライドを複製"), cmd("slide-delete", "スライドを削除"), cmd("slide-up", "スライドを上へ"), cmd("slide-down", "スライドを下へ"),
    ] },
    { name: "arrange", label: "配置", items: [
      { label: "重ね順", submenu: "order", items: [cmd("front", "最前面へ"), cmd("forward", "前へ"), cmd("backward", "後ろへ"), cmd("back", "最背面へ")] },
      { label: "揃える", submenu: "align", items: [
        { label: "選択範囲", data: { arrangeTo: "selection" }, checked: false }, { label: "スライド", data: { arrangeTo: "slide" }, checked: true }, "sep",
        cmd("align-left", "左"), cmd("align-center", "左右中央"), cmd("align-right", "右"), cmd("align-top", "上"), cmd("align-middle", "上下中央"), cmd("align-bottom", "下"),
      ] },
      { label: "等間隔", submenu: "distribute", items: [cmd("distribute-h", "左右に等間隔"), cmd("distribute-v", "上下に等間隔")] },
    ] },
  ];
  // デッキを開き直したとき（Web 版の一覧から戻った後）は、前のデッキのメニューを消してから作る。
  bar.replaceChildren();
  document.querySelector             (".ed-zoom") .replaceChildren();
  for (const m of menus) {
    const host = make("span", { className: "ed-menu" });
    bar.append(host);
    createMenu(host, m, onMenuPick);
  }
  createMenu(document.querySelector             (".ed-zoom") , {
    name: "zoom", label: "倍率", className: "ed-tool ed-tool-wide",
    html: `<span data-zoom-label></span>${ICONS.caret}`,
    items: ZOOM_CHOICES.map((z)           => ({ label: z === "fit" ? "合わせる" : `${z}%`, data: { zoomChoice: String(z) } })),
  }, onMenuPick);
  if (!outsideBound) closeOnOutside(document);
  outsideBound = true;
}

/** 外を押すとメニューを閉じる聞き手を付けたか（文書に 1 回だけ）。 */
let outsideBound = false;

function onMenuPick(data              )       {
  if (data.layout !== undefined) slideOp(addSlide(deck(), S.slide, data.layout, S.theme));
  else if (data.arrangeTo === "selection" || data.arrangeTo === "slide") setArrangeTo(data.arrangeTo);
  else if (data.zoomChoice !== undefined) setZoom(data.zoomChoice === "fit" ? "fit" : (Number(data.zoomChoice)            ));
  else runCommand(data.menuItem);
}

for (const node of document.querySelectorAll                   ("[data-tool]")) node.addEventListener("click", () => runCommand(node.dataset.tool));

// ---- 要素追加 ----

/** ipe / image / video を足すときのファイル（ツールバーの選択の値）。 */
function addSource(kind             )                     {
  return document.querySelector                   (`[data-add-src="${kind}"]`)?.value;
}

function buildAddMenu()       {
  const items                = [];
  for (const kind of TOOLBAR_ADD_KINDS) {
    const verdict = canAdd(kind, S.assets);
    const button = make("button", { type: "button", className: "ed-tool", disabled: !verdict.ok, title: verdict.ok ? `${ADD_LABELS[kind]}（${kind}）を足す` : verdict.reason }, { addKind: kind });
    button.innerHTML = ADD_ICONS[kind];
    button.setAttribute("aria-label", `${ADD_LABELS[kind]}を足す`);
    let source                               ;
    if (isAssetKind(kind)) {
      source = make("select", { disabled: !verdict.ok, title: `${ADD_LABELS[kind]}のファイル` }, { addSrc: kind });
      source.replaceChildren(...assetChoices(kind, S.assets).map((a) => make("option", { value: a, textContent: a })));
    }
    button.addEventListener("click", () => addKind(kind, source?.value));
    items.push(button);
    if (source !== undefined) items.push(source);
  }
  part("add").replaceChildren(...items);
}

function addKind(kind             , src                    )       {
  if (!canAdd(kind, S.assets).ok || rawSlide() === undefined) return;
  if (isAssetKind(kind) && (src === undefined || src === "")) return;
  // ipe は実寸が分かれば実寸で置く（分からなければ addElement の既定の大きさ）。実寸が偶数 pt でない図は丸めずに断る（何も足さない）。
  const size = kind === "ipe" && src !== undefined && Object.hasOwn(S.ipeSizes, src) ? S.ipeSizes[src] : undefined;
  const problem = size === undefined || src === undefined ? undefined : ipeRealSizeProblem(src, size, S.theme);
  if (problem !== undefined) return refuse(`足せない: ${problem}`);
  const added = addElement(deck(), S.slide, kind, S.step, S.theme, src, size);
  setSelected([added.id]);
  commit(added.deck);
}

/** 素材の一覧を進め、追加の口（ツールバーの選択）を作り直す。選んでいたファイルは、まだあれば選んだまま。 */
function setAssets(assets                   )       {
  const picked = new Map([...document.querySelectorAll                   ("[data-add-src]")].map((sel) => [sel.dataset.addSrc , sel.value]));
  S.assets = [...assets];
  buildAddMenu();
  for (const sel of document.querySelectorAll                   ("[data-add-src]")) {
    const before = picked.get(sel.dataset.addSrc );
    if (before !== undefined && S.assets.includes(before)) sel.value = before;
  }
}

/** 素材のアップロードの画面が出ているか（目印は upload-dialog.ts の [data-upload-dialog]。画面はどの閉じ方でも自分で DOM から外れる）。 */
const uploadDialogOpen = () => document.querySelector("[data-upload-dialog]") !== null;

/** 素材のアップロードの画面を開く（接続口に uploadAsset があるときだけ）。 */
function openUpload()       {
  const upload = backend.uploadAsset;
  if (upload === undefined || uploadDialogOpen()) return;
  openUploadDialog({
    host: document.body,
    assets: () => S.assets,
    videoBytes: () => backend.videoBytes?.() ?? 0,
    upload: async (file) => {
      S.uploading = true;
      refreshSave();
      try {
        return await upload(file);
      } finally {
        S.uploading = false;
        refreshSave();
      }
    },
    uploaded: (path, assets) => {
      setAssets(assets);
      const kind = (["image", "video"]         ).find((k) => assetChoices(k, [path]).length > 0);
      const sel = kind === undefined ? null : document.querySelector                   (`[data-add-src="${kind}"]`);
      if (sel !== null) sel.value = path;
      S.message = success(`アップロード完了: ${path}`);
      refreshPanels(true);
      void requestRender();
      idle();
    },
    closed: () => idle(),
  });
}

// ---- 保存 ----

function refreshSave()       {
  const gate = saveGate(saveState());
  saveButton.disabled = gate.do === "refuse";
  part("save-reason").textContent = gate.do === "refuse" ? gate.reason : S.pending ? "検証が済んだら保存する" : "";
  const messageEl = part("message");
  messageEl.textContent = S.message.text;
  messageEl.dataset.messageKind = S.message.kind;
  const unsaved = deck() !== S.saved;
  body.dataset.unsaved = unsaved ? "1" : "0";
  unsavedNote.hidden = !unsaved;
  body.dataset.savePending = S.pending ? "1" : "0";
  const status = saveStatus({ conflict: S.conflict, unresolved: S.unresolved, saving: S.saving, unsaved, failure: S.failure, last: S.lastSaved });
  saveStatusEl.textContent = status.text;
  mark("saveKind", status.kind);
  exportDeckButton.hidden = !S.conflict && !S.unresolved;
  undoButton.disabled = S.history.past.length === 0;
  redoButton.disabled = S.history.future.length === 0;
  refreshOutput();
  refreshCommands();
}

/** 保存の入口（ボタンと Ctrl+S）。インスペクタの欄の入力を先に確定させてから判定する。 */
function requestSave()       {
  const focused = document.activeElement;
  if (editable(focused) && focused.closest("[data-inspector], [data-slide-inspector], [data-deck-title]") !== null) focused.blur();
  const gate = saveGate(saveState());
  if (gate.do === "refuse") {
    S.refused++;
    body.dataset.saveRefused = String(S.refused);
  }
  act(gate);
}

/** 保存待ちを、届いた検証の応答で決着させる（合格なら保存、違反なら取り消し、まだ待つならそのまま）。 */
function settlePending()       {
  const gate = saveGate(saveState());
  if (gate.do === "refuse") S.message = failure(`保存しなかった: ${gate.reason}`);
  act(gate);
}

function act(gate          )       {
  S.pending = gate.do === "wait";
  if (gate.do === "refuse") S.leaveAfterSave = false;
  if (gate.do === "save") void save();
  else refreshSave();
}

/** 保存の要求を送る。auto は自動保存から呼んだとき。答えの状態コード（0 は通信の失敗）を返す。 */
async function save(auto = false)                  {
  const mine = round;
  const sent = deck();
  S.saving = true;
  if (!auto) S.autoFailing = false;
  refreshSave();
  let status = 0;
  /** 失敗の文言と理由。自動保存の失敗が続く間は、最初の文言のまま書き直さない。 */
  const failed = (message        , reason        ) => {
    if (auto && S.autoFailing) return;
    S.message = failure(auto ? `自動${message}` : message);
    S.failure = reason;
    S.autoFailing = auto;
  };
  try {
    const out = await backend.save(sent, S.version);
    // 答えが届く前にデッキを閉じたら、次のデッキの状態に書き込まない。
    if (mine !== round) return out.status;
    status = out.status;
    const text = out.text;
    if (status === 200 && out.version !== undefined) {
      S.version = out.version;
      S.saved = sent;
      S.autoFailing = false;
      S.failure = undefined;
      S.lastSaved = { time: hhmm(new Date()), auto };
      // 保存の間に deck が変わったら「保存完了」は出さない（未保存の表示が残る）。
      S.message = deck() === sent ? success(auto ? "自動保存完了" : "保存完了") : NO_MESSAGE;
    } else if (status === 409 && editorOptions.onSaveConflict !== undefined) {
      S.message = failure(SYNC_CONFLICT_MESSAGE);
    } else if (status === 409) {
      S.conflict = true;
      S.message = failure(CONFLICT_MESSAGE);
    } else if (status === 422) {
      S.violations = out.violations ?? [];
      S.message = failure("保存しなかった: 違反がある");
      S.failure = "違反がある（422）";
    } else {
      failed(`保存できなかった（${status}）: ${text.trim()}`, `（${status}）${text.trim()}`);
    }
  } catch (e) {
    if (mine !== round) return 0;
    failed(`保存できなかった: ${(e         ).message}`, `通信の失敗: ${(e         ).message}`);
  } finally {
    if (mine === round) finishSave(status);
  }
  if (mine !== round) return status;
  if (status === 409) editorOptions.onSaveConflict?.();
  idle();
  // 「保存して戻る」: 保存が通ったら、離れる直前に判定表をかけ直す。離れるのは答えが leave のときだけで、保存の間に Ipe の図が
  // 開かれた（refuse）なら理由を出して留まり、保存の間に deck が変わった（confirm）なら層を出し直さずに留まる。
  const after = S.leaveAfterSave;
  S.leaveAfterSave = false;
  if (after && status === 200) {
    const verdict = leaveVerdict(editorOptions.figureOpen?.() ?? false);
    if (verdict.do === "leave") leave();
    else if (verdict.do === "refuse") refuse(verdict.reason);
  }
  return status;
}

/** 保存の要求に答えが出た（成功でも失敗でも）。 */
function finishSave(status        )       {
  S.saving = false;
  S.saves++;
  body.dataset.saveResult = String(status);
  body.dataset.saveCount = String(S.saves);
  refreshPanels();
}

/** 自動保存の 1 回。変更があり、保存の門が通るときだけ save() を通る。何もしないときは画面の文言も待ちも変えない。 */
async function autosave()                {
  const mine = round;
  const gate = autosaveGate({ ...saveState(), changed: deck() !== S.saved, pending: S.pending });
  let result         = gate.do === "skip" ? gate.result : "";
  // 未保存の確認の層が出ている間は保存しない（答えは leaving）。
  if (S.leave !== undefined) result = "leaving";
  else if (gate.do === "save") {
    const status = await save(true);
    if (mine !== round) return;
    result = status === 200 ? "saved" : status === 409 ? "conflict" : "failed";
  }
  S.autosaves++;
  body.dataset.autosaveResult = result;
  body.dataset.autosaveCount = String(S.autosaves);
}

/**
 * 409 の競合中と、共同編集の未解決のコンフリクトの間だけ: 今の画面の deck を固定の整形（format.ts）で deck.json としてダウンロードさせる。
 * 保存はしない（図は対象外）。
 */
function exportDeck()       {
  if (!S.conflict && !S.unresolved) return;
  download("deck.json", formatDeck(deck()), "application/json;charset=utf-8");
  S.deckExports++;
  body.dataset.deckExportCount = String(S.deckExports);
  S.message = success("deck.json を書き出した（GitHub には保存していない）");
  refreshSave();
}

// ---- 発表と出力 ----

function refreshOutput()       {
  const present = outputGate("present", outputState());
  const exported = outputGate("export", outputState());
  const pdf = outputGate("pdf", outputState());
  presentButton.disabled = present.do === "refuse" || S.presentation !== undefined;
  exportButton.disabled = exported.do === "refuse";
  pdfButton.disabled = pdf.do === "refuse" || S.pdfBusy;
  // 出力（発表用 HTML。無い版では PDF）が断られていれば出力の理由、そうでなければ発表の理由。
  const out = exportButton.hidden ? pdf : exported;
  const reason = out.do === "refuse" ? out.reason : present.do === "refuse" ? present.reason : "";
  part("output-reason").textContent = reason !== "" ? reason : S.outputPending !== undefined ? "検証が済んだら始める" : "";
  body.dataset.outputPending = S.outputPending === undefined ? "0" : "1";
}

const OUTPUT_NAMES                                       = { present: "発表", export: "出力", pdf: "PDF を出力" };

/** 発表・出力の入口（ボタン）。フォーカスのある欄を先に確定させてから判定する。 */
function requestOutput(kind            )       {
  if (S.presentation !== undefined) return;
  S.textEdit?.close(true);
  // 欄は blur で確定する（change）。ボタンのフォーカスも外す（発表中の Space でボタンを押し直さない）。
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== body) focused.blur();
  judgeOutput(kind);
}

/** PDF の出力の入口（video は動画そのものを含めるか。その 1 回だけに効き、検証待ちをまたいでも同じ値で走る）。門は requestOutput("pdf") のまま。 */
function requestPdf(video         )       {
  S.pdfVideo = video;
  requestOutput("pdf");
}

/** 発表・出力を outputGate にかける（入口と、待ちの決着の両方）。 */
function judgeOutput(kind            )       {
  const gate             = outputGate(kind, outputState());
  S.outputPending = gate.do === "wait" ? kind : undefined;
  if (gate.do === "refuse") {
    S.outputRefused++;
    body.dataset.outputRefused = String(S.outputRefused);
    S.message = failure(`${OUTPUT_NAMES[kind]}しなかった: ${gate.reason}`);
  }
  refreshSave();
  if (gate.do !== "run") return;
  if (kind === "present") present();
  else if (kind === "pdf") void runPdf();
  else void runExport();
}

/** 発表・出力の待ちを、届いた検証の応答で決着させる。 */
function settleOutput()       {
  if (S.outputPending !== undefined) judgeOutput(S.outputPending);
}

function present()       {
  if (S.presentation !== undefined || S.stageHtml === undefined || S.player === undefined) return;
  closeMenus();
  const count = pslide()?.stepCount ?? 1;
  S.presentation = startPresentation(document, {
    stage: S.stageHtml,
    data: S.player,
    start: { slide: S.slide, step: Math.min(S.step, count - 1) },
    ended: () => {
      S.presentation = undefined;
      refreshSave();
      idle();
    },
  });
  refreshSave();
}

async function runExport()                {
  if (backend.exportHtml === undefined) return;
  const mine = round;
  let result              ;
  try {
    result = await backend.exportHtml(deck());
  } catch (e) {
    result = { ok: false, reason: (e         ).message };
  }
  if (mine !== round) return;
  if (result.ok) {
    download(result.name, result.html, "text/html;charset=utf-8");
    S.message = success(`HTML を出力しました: ${result.name}`);
  } else {
    S.message = failure(`出力しなかった: ${result.reason}`);
  }
  refreshSave();
  S.exports++;
  body.dataset.exportResult = result.ok ? "ok" : "refused";
  body.dataset.exportCount = String(S.exports);
}

/**
 * PDF の出力: 押した時点の舞台・プレイヤー用データ・deck・ID・動画を含めるか（S.pdfVideo）を写し、測る層を作って見えている動画に静止画を置き
 * （pdf-video.ts）、書体と画像の準備を待ち、測って層を片付け、含めるときだけ動画のバイト列を読んで、接続口の材料で描いて <ID>.pdf を
 * ダウンロードさせる。保存はせず、エディタの状態は変えない。生成中は二重に押せない（S.pdfBusy）。
 * デッキを閉じた・開き直した（回の番号が変わった）ら、旗・目印・文言を触らずにやめる（層は自分の節点だけを消す）。
 */
async function runPdf()                {
  if (S.pdfBusy || S.stageHtml === undefined || S.player === undefined) return;
  const mine = round;
  const alive = () => mine === round;
  const stageHtml = S.stageHtml;
  const player = S.player;
  // deck() は履歴の present の参照だが、写しは要らない: 操作（core.ts の record・undo・redo、ops.ts、web/merge.ts）はどれも新しい値を作って
  // S.history を差し替えるだけで、present をその場で書き換えない。生成中の編集は、押した時点の snapshot に効かない。
  const snapshot = deck();
  const id = S.deckId;
  const source = backend.pdf;
  const video = S.pdfVideo;
  S.pdfBusy = true;
  body.dataset.pdfBusy = "1";
  S.message = other("PDF を作っている…");
  refreshSave();
  let result                             ;
  try {
    const layer = buildPrintLayer(document, stageHtml, player);
    let videos             = [];
    let urls = new Map                ();
    let measured;
    try {
      // 静止画の段も層の片付け（finally）の内側に置く（断り・上限超過・例外・やめたときも層を残さない）。
      const posters = await addPosters(layer, snapshot, alive);
      if (posters?.ok === true) {
        ({ videos, urls } = posters);
        await printReady(layer);
      }
      measured = !alive() || posters === undefined ? undefined : posters.ok ? await measurePdf(layer, snapshot) : posters;
    } finally {
      layer.remove();
    }
    if (!alive() || measured === undefined) return;
    const media = measured.ok && video ? await readVideos(videos, urls, alive) : undefined;
    if (!alive()) return;
    const drawn = !measured.ok ? measured : media?.ok === false ? media
      : await drawPdf(measured.list, source, snapshot.title, alive, embedPlan(videos, media?.ok === true ? media.media : undefined));
    if (!alive() || drawn === undefined) return;
    if (drawn.ok) {
      download(`${id}.pdf`, drawn.bytes, "application/pdf");
      S.message = success(`PDF を出力しました: ${id}.pdf`);
      result = "ok";
    } else {
      S.message = failure(`PDF を出力しなかった: ${refusalsText(drawn.refusals)}`);
      result = "refused";
    }
  } catch (e) {
    if (!alive()) return;
    S.message = failure(`PDF を出力しなかった: ${(e         ).message}`);
    result = "failed";
  }
  S.pdfBusy = false;
  delete body.dataset.pdfBusy;
  S.pdfs++;
  body.dataset.pdfCount = String(S.pdfs);
  body.dataset.pdfResult = result;
  refreshSave();
}

/** 文字列かバイト列を、name のファイルとしてダウンロードさせる（Blob と <a download>）。 */
function download(name        , content                     , type        )       {
  const url = URL.createObjectURL(new Blob([content            ], { type }));
  const link = make("a", { href: url, download: name, hidden: true });
  body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// ---- まとめ ----

/** デッキの設定の欄（言語）。殻（page.ts）に置いてあり、値だけを今の deck に合わせる。 */
const langField = part                   ("deck-field");
langField.addEventListener("change", () => commit(setDeckField(deck(), "lang", langField.value)));

/** 題名の欄。確定（change。blur と Enter）で履歴に積む。空白だけなら元の題名に戻す。 */
titleField.addEventListener("change", () => {
  const next = setDeckTitle(deck(), titleField.value);
  if (next === deck()) titleField.value = deck().title;
  else commit(next);
});
titleField.addEventListener("keydown", (e) => {
  if (e.key === "Enter") titleField.blur();
});

function refreshPanels(force = false)       {
  if (S.player !== undefined && S.step >= (pslide()?.stepCount ?? 1)) S.step = (pslide()?.stepCount ?? 1) - 1;
  langField.value = deck().lang ?? "ja";
  if (document.activeElement !== titleField) titleField.value = deck().title;
  refreshLists();
  refreshInspector(force);
  refreshSave();
}

function editable(target                    )                                                                       {
  return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
}

function textSelected()          {
  const sel = document.getSelection();
  return sel !== null && !sel.isCollapsed;
}

/** Web 版の Ipe のパネルを開いているか（src/web/ipe-panel.ts の body[data-ipe-panel]。手元版にはこの目印が無い）。 */
const ipePanelOpen = () => body.dataset.ipePanel === "open" || body.dataset.ipePanel === "expanded";

const ARROWS                                   = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

document.addEventListener("keydown", (e) => {
  // 未保存の確認の層が出ている間は、エディタのキー操作を一切扱わない（Esc の取り消しと Tab は層が扱う。leave-dialog.ts）。
  if (S.leave !== undefined) return;
  // 素材のアップロードの画面が出ている間も同じ。焦点が画面の外にあっても、裏の選択・履歴・deck・保存を変えない
  // （画面の中のキーは画面が受けて止める。Esc で閉じる。upload-dialog.ts）。
  if (uploadDialogOpen()) return;
  if (S.presentation !== undefined || S.textEdit !== undefined || body.dataset.loaded !== "1") return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key.toLowerCase();
  if (mod && !e.altKey && key === "s") {
    e.preventDefault();
    requestSave();
    return;
  }
  // 欄の入力中は、文字の入力と欄の中のコピー・貼り付けを奪わない。
  if (editable(e.target)) return;
  // メニューが開いている間は、Esc（開いたメニューを閉じる 1 回。選択は外さない）だけを扱い、選択・履歴・deck を変えるキー
  // （矢印、Delete、Backspace、PageUp、PageDown、Ctrl+Z / Y / D / C / V / A）は扱わない。
  if (menuOpen()) {
    if (e.key === "Escape" && closeMenus()) e.preventDefault();
    return;
  }
  if (e.key === "Escape") {
    // メニューを閉じる → 狭い画面で開いているサムネイルを閉じる → 選択を外す、の順に 1 つだけ。
    if (closeMenus() || dispatchShell({ type: "escape" })) e.preventDefault();
    else if (S.selected.length > 0) select([]);
    return;
  }
  if (mod) {
    if (e.altKey) return;
    if (key === "z" || key === "y") {
      e.preventDefault();
      travel(key === "y" || e.shiftKey ? redo(S.history) : undo(S.history));
    } else if (key === "d" && hasSelection()) {
      e.preventDefault();
      duplicateSelected();
    } else if (key === "c" && hasSelection() && !textSelected()) {
      // 文書の文字を選んでいる間は、ブラウザの文字のコピーに任せる。
      e.preventDefault();
      copySelected();
    } else if (key === "v" && S.clip !== undefined) {
      e.preventDefault();
      paste();
    } else if (key === "a" && !e.shiftKey && ready()) {
      e.preventDefault();
      selectAll();
    }
    return;
  }
  if (e.altKey) return;
  const arrow = ARROWS[e.key];
  if (arrow !== undefined && hasSelection()) {
    e.preventDefault();
    const n = nudgeUnits(e.shiftKey);
    nudge(arrow[0] * n, arrow[1] * n);
  } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.shiftKey && !ipePanelOpen()) {
    // 選択が無いとき: ステップとスライドを移る（Ipe のパネルを開いている間は移らない）。
    e.preventDefault();
    stepBy(e.key === "ArrowDown" ? 1 : -1);
  } else if ((e.key === "Delete" || e.key === "Backspace") && hasSelection()) {
    e.preventDefault();
    deleteSelected();
  } else if (e.key === "PageUp" || e.key === "PageDown") {
    e.preventDefault();
    goSlide(S.slide + (e.key === "PageUp" ? -1 : 1));
  }
});
saveButton.addEventListener("click", requestSave);
undoButton.addEventListener("click", () => travel(undo(S.history)));
redoButton.addEventListener("click", () => travel(redo(S.history)));
presentButton.addEventListener("click", () => requestOutput("present"));
exportButton.addEventListener("click", () => requestOutput("export"));
pdfButton.addEventListener("click", () => requestPdf(false));
exportDeckButton.addEventListener("click", exportDeck);

// ---- デッキ一覧へ戻る（Web 版） ----
// 口は requestLeave の 1 つで、ファイルのメニューの先頭の「デッキ一覧へ戻る」（COMMANDS の back-to-decks）と、いるかのボタンが通る。
// startEditor に onLeave を渡したとき（Web 版）だけ出す。離れてよいかは leave.ts の leaveGate で決め、未保存の変更があれば
// 確認の層（leave-dialog.ts）を出す。離れるときは closeDeck でこのデッキの画面と状態を読み込み前へ戻してから onLeave を呼ぶ。

/** いるかの印（題名の行の左端）。Web 版では同じ要素がデッキ一覧へ戻るボタンを兼ねる（要素は置き換えない）。 */
const logo = document.querySelector             (".ed-titlebar > .ed-logo");
logo?.addEventListener("click", () => {
  if (logo.hasAttribute("data-back-to-decks")) requestLeave();
});
logo?.addEventListener("keydown", (e) => {
  if (!logo.hasAttribute("data-back-to-decks") || (e.key !== "Enter" && e.key !== " ")) return;
  e.preventDefault();
  requestLeave();
});

/** いるかの印を、onLeave があるときだけ戻るボタンにする（無ければ今までどおりの絵）。 */
function setLogoButton(on         )       {
  if (logo === null) return;
  if (on) {
    logo.setAttribute("role", "button");
    logo.tabIndex = 0;
    logo.setAttribute("aria-label", "デッキ一覧へ戻る");
    logo.title = "デッキ一覧へ戻る";
    logo.dataset.backToDecks = "";
  } else {
    logo.setAttribute("role", "img");
    logo.removeAttribute("tabindex");
    logo.setAttribute("aria-label", "いるかの印");
    logo.removeAttribute("title");
    delete logo.dataset.backToDecks;
  }
}

/** デッキ一覧へ戻る口。断るときは理由を出す（refuse）。Ipe の図が開いている間は、直接テキスト編集にも触れずに断る。 */
function requestLeave()       {
  if (editorOptions.onLeave === undefined || S.leave !== undefined) return;
  const figureOpen = editorOptions.figureOpen?.() ?? false;
  if (!figureOpen) S.textEdit?.close(true);
  const verdict = leaveVerdict(figureOpen);
  if (verdict.do === "refuse") return refuse(verdict.reason);
  closeMenus();
  if (verdict.do === "leave") return leave();
  openLeave(verdict.save);
}

/** 今の状態での leaveGate の答え。 */
function leaveVerdict(figureOpen         ) {
  const gate = saveGate(saveState());
  return leaveGate({
    figureOpen, saving: S.saving || S.uploading, loaded: body.dataset.loaded === "1", unsaved: deck() !== S.saved,
    canSave: gate.do !== "refuse", saveReason: gate.do === "refuse" ? gate.reason : "",
  });
}

/** 未保存の確認の層を出す。答えは chooseLeave。 */
function openLeave(save                                              )       {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement && focused !== body) focused.blur();
  S.leave = openLeaveDialog({ host: body, save, choose: chooseLeave });
  mark("leaveConfirm", "open");
  refreshSave();
}

function closeLeave()       {
  S.leave?.close();
  S.leave = undefined;
  mark("leaveConfirm", "closed");
}

/**
 * 確認の層の答え。やめる（と Esc）は何も変えずに編集へ戻る。保存せずに戻るは離れる。保存して戻るは通常の保存の道を通り、
 * 200 で未保存が無くなったときだけ離れる（409・422・失敗・保存の間の変更では今のデッキに留まる。文言は通常どおり出る）。
 * 押した時点で判定表の 1・2 行目（Ipe の図が開いた、保存中）に当たれば離れない。
 */
function chooseLeave(choice             )       {
  if (S.leave === undefined) return;
  closeLeave();
  if (choice === "cancel") {
    refreshSave();
    idle();
    return;
  }
  const verdict = leaveVerdict(editorOptions.figureOpen?.() ?? false);
  if (verdict.do === "refuse") {
    refuse(verdict.reason);
    idle();
    return;
  }
  if (choice === "discard" || verdict.do === "leave") return leave();
  if (!verdict.save.ok) {
    refuse(`保存しなかった: ${verdict.save.reason}`);
    idle();
    return;
  }
  S.leaveAfterSave = true;
  requestSave();
}

/** デッキを閉じて onLeave を呼ぶ。 */
function leave()       {
  const onLeave = editorOptions.onLeave;
  closeDeck();
  onLeave?.();
}

/** エディタが body に書く目印（読み込み前の状態へ戻すときに消す。narrow と thumbs は applyShell が書き直す）。 */
const BODY_MARKS = [
  "loaded", "renderRequested", "renderDone", "saveCount", "saveResult", "saveRefused", "savePending", "unsaved", "saveKind", "stale", "panelOpen", "pdfBusy", "pdfResult",
  "violationCount", "zoomMode", "clipboard", "textEditing", "selectedCount", "currentStep", "stepCount", "arrangeTo", "opRefused", "deckExportCount",
  "outputRefused", "outputPending", "exportCount", "exportResult", "pdfCount", "autosaveCount", "autosaveResult", "syncState", "syncChecks", "syncMerges",
  "leaveConfirm", "touchPhase",
];

/**
 * 今のデッキを閉じる（Web 版の一覧へ戻る）。メニュー・発表・直接編集・確認の層・アップロードの画面・印刷層を閉じ、状態を読み込み前へ戻し
 * （選択・履歴・倍率・開閉・コピー・文言・数え・指の相）、舞台・サムネイル・パネルの中身と body の目印を読み込み前へ戻す。回の番号を進めるので、
 * 閉じた回の EditorHandle の口と遅れて届く応答は何もしない。
 */
function closeDeck()       {
  round++;
  closeMenus();
  S.presentation?.end();
  S.textEdit?.close(false);
  S.leave?.close();
  document.querySelector("[data-upload-dialog]")?.remove();
  removePrintLayer(document);
  thumbs?.dispose();
  thumbs = undefined;
  grayPress = undefined;
  fingers.clear();
  touchPhase = { kind: "idle" };
  blocked = false;
  editorOptions = {};
  Object.assign(S, freshState());
  for (const key of BODY_MARKS) delete body.dataset[key];
  for (const name of ["inspector", "slide-inspector", "elements", "violations", "add", "deck-name", "message", "save-reason", "output-reason"]) part(name).replaceChildren();
  delete part("message").dataset.messageKind;
  stageEl.replaceChildren();
  overlay.replaceChildren();
  syncNotice.replaceChildren();
  syncNotice.hidden = true;
  titleField.value = "";
  saveStatusEl.textContent = "";
  unsavedNote.hidden = true;
  staleNote.hidden = true;
  railBadge.hidden = true;
  document.querySelector(".ed-menubar") .replaceChildren();
  document.querySelector(".ed-zoom") .replaceChildren();
  canvas.scrollLeft = 0;
  canvas.scrollTop = 0;
  applyShell();
}

// ---- 共同編集（Web 版） ----

/** 今の版（src/web/sync.ts が合流の材料にする）。 */
function snapshot()               {
  return {
    deck: deck(),
    saved: S.saved ?? deck(),
    version: S.version,
    busy: S.textEdit !== undefined || S.drag !== undefined || S.presentation !== undefined || S.saving || S.uploading || S.leave !== undefined,
    saving: S.saving || S.uploading,
  };
}

/**
 * 外の版と合流した deck を取り込む。最後に同期した版（S.saved と S.version）を外の版へ進め、自分の変更は未保存のまま残す。
 * deck が変わったときだけ履歴を合流後の版から始め直し、表示中のスライドを id で保つ（ステップと選択も保ち、消えていたら範囲へ寄せる）。
 */
function adopt(a              )       {
  const changed = a.deck !== deck() || a.saved !== S.saved;
  setAssets(a.assets);
  S.version = a.version;
  S.saved = a.saved;
  S.unresolved = false;
  S.syncMerges++;
  mark("syncMerges", String(S.syncMerges));
  mark("syncState", "merged");
  if (changed) {
    const slideId = rawSlide()?.id;
    S.history = startHistory(a.deck);
    S.revision++;
    const pos = keepPosition(deck(), { slide: S.slide, step: S.step, selected: S.selected }, slideId);
    S.slide = pos.slide;
    S.step = pos.step;
    setSelected(pos.selected);
    S.message = deck() === S.saved ? success("外部からの変更を取り込みました。") : other("外部からの変更を取り込みました。ここでの変更は未保存のままです。");
  }
  showCanvas();
  refreshPanels(true);
  void requestRender();
}

/** 共同編集の知らせを出す（undefined で消す）。deck の値は textContent で出す。 */
function showSync(notice                        )       {
  S.unresolved = notice?.state === "conflict";
  mark("syncState", notice?.state ?? "idle");
  syncNotice.hidden = notice === undefined;
  if (notice === undefined) {
    syncNotice.replaceChildren();
  } else {
    const rows = notice.state !== "conflict" ? [] : notice.conflicts.map((c) => {
      const pick = (side                   , text        ) => {
        const b = make("button", { type: "button", textContent: text }, { syncPick: side });
        b.setAttribute("aria-pressed", String(c.picked === side));
        b.addEventListener("click", () => editorOptions.onPick?.(c.key, side));
        return b;
      };
      const why = c.reason === "delete-edit" ? "片方が消し、片方が変えた" : "両方が違う内容に変えた";
      const row = make("li", {}, { syncConflict: c.key });
      row.append(make("span", { textContent: `${c.label}（${why}）` }), pick("mine", "自分の版"), pick("theirs", "外の版"));
      return row;
    });
    const list = make("ul");
    list.append(...rows);
    syncNotice.replaceChildren(make("div", { textContent: notice.message }), ...(rows.length === 0 ? [] : [list]));
  }
  refreshSave();
}

/**
 * エディタを起こした後に、外から求められる口。rerender は今の deck の検証と描画を求め直す（接続口の外で、検証や描画の材料が変わったとき）。
 * autosave は自動保存の 1 回（Web 版の時計 src/web/autosave.ts が呼ぶ）。snapshot・adopt・showSync・checked は共同編集（Web 版の sync.ts）の口。
 */
                            
                   
                            
                           
                               
                                                 
                  
  

/**
 * 起こすときの口。openFigure は選んだ Ipe の図（デッキからの相対パス）を開く口で、渡したとき（Web 版）だけ図を開くボタンと「Ipe の図」のタブを出す。
 * onIdle・onSaveConflict・onPick は共同編集の口（冒頭コメント）。onLeave と figureOpen はデッキ一覧へ戻る口（Web 版）。
 */
                             
                                                                                                                                
                                                                            
                   
                                                  
                         
  

const checked = () => {
  S.syncChecks++;
  mark("syncChecks", String(S.syncChecks));
  if (body.dataset.syncState === undefined) mark("syncState", "idle");
};

/** エディタを起こす。読み書きの相手を決めて、デッキを読み込み、最初の検証と描画を求める。読み込めなければ rerender は何もしない。 */
export async function startEditor(to               , opts                = {})                        {
  const mine = round;
  const alive = () => mine === round;
  backend = to;
  editorOptions = opts;
  // 戻る口（いるか）はデッキを読む前に出す（読めなかったときも一覧へ戻れる）。
  setLogoButton(opts.onLeave !== undefined);
  mark("saveKind", "saved");
  mark("panelOpen", "");
  mark("clipboard", "0");
  mark("textEditing", "0");
  const dead               = {
    rerender: () => {}, autosave: async () => {}, snapshot: () => ({ ...snapshot(), busy: true, saving: true }), adopt: () => {}, showSync: () => {}, checked: () => {},
  };
  const init = await backend.load();
  if (!alive()) return dead;
  if (!init.ok) {
    part("message").textContent = `デッキを読めない: ${init.message}`;
    part("message").dataset.messageKind = "failure";
    return dead;
  }
  S.history = startHistory(init.deck);
  S.saved = deck();
  S.version = init.version;
  S.theme = init.theme;
  S.assets = init.assets;
  S.deckId = init.id;
  part("deck-name").textContent = init.id;
  exportButton.hidden = backend.exportHtml === undefined;
  part('rail-tab="figures"').hidden = opts.openFigure === undefined;
  thumbs = startThumbs(part                  ("slides"), S.theme.stage.width, {
    pick: (index) => {
      goSlide(index);
      dispatchShell({ type: "pick" });
    },
    move: (from, to) => {
      slideOp(moveSlide(deck(), from, to));
      dispatchShell({ type: "move" });
    },
    step: (s) => {
      goStep(s);
      dispatchShell({ type: "pick" });
    },
  });
  buildMenus();
  buildAddMenu();
  applyShell();
  if (!observed) {
    new ResizeObserver(() => {
      layout();
      drawOverlay();
    }).observe(canvas);
    observed = true;
  }
  refreshPanels(true);
  await requestRender();
  if (!alive()) return dead;
  // 閉じた回（closeDeck の後）の口は何もしない。snapshot は保存中と答える（共同編集の確認が閉じたデッキへ当てない）。
  return {
    rerender: () => void (alive() && requestRender()),
    autosave: async () => {
      if (alive()) await autosave();
    },
    snapshot: () => (alive() ? snapshot() : dead.snapshot()),
    adopt: (a) => void (alive() && adopt(a)),
    showSync: (n) => void (alive() && showSync(n)),
    checked: () => void (alive() && checked()),
  };
}

/** キャンバスの大きさの監視を付けたか（1 回だけ）。 */
let observed = false;

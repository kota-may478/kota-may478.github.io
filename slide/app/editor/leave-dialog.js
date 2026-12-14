// 未保存の変更があるときに、デッキ一覧へ戻る前に出す確認の層（Web 版だけ）。app.ts の requestLeave が開き、答えを choose で受ける。
// 層は画面全体を覆い（裏の舞台・メニュー・ツールバーを押させない）、中のカードに 3 つのボタンを置く:
//   「保存して戻る」（data-leave="save"。保存の門が通らないときは disabled で、理由を [data-leave-reason] に出す）
//   「保存せずに戻る」（data-leave="discard"）、「やめる」（data-leave="cancel"）
// 開いたら「やめる」にフォーカスを置く。層の keydown（開いている間だけ文書の捕捉の段に付け、フォーカスの位置によらず先に受ける）は、Esc を「やめる」として扱い、Tab と Shift+Tab は層の端でだけ反対の端へ回す。
// 処理したキーだけ preventDefault と stopPropagation で止め、Enter と Space はボタンの通常の作動に任せる。
// 層が出ている間、文書全体のキー操作（app.ts）は何も扱わない（app.ts が自分の状態 S.leave で知る）。
// 目印: [data-leave-dialog]（role="dialog"、aria-modal="true"）、[data-leave="save" | "discard" | "cancel"]、[data-leave-reason]。
// 中身は定数の文言と、呼ぶ側が渡す理由だけで、textContent で入れる。

                                                        

                                  
                              
                    
                                          
                                                     
                                            
                                    
  

                                            

const LABELS                                   = [["save", "保存して戻る"], ["discard", "保存せずに戻る"], ["cancel", "やめる"]];

export function openLeaveDialog(opts                    )              {
  const doc = opts.host.ownerDocument;
  const make =                                        (tag   , props                                    = {}) => Object.assign(doc.createElement(tag), props);
  const layer = make("div", { className: "ed-leave" });
  const card = make("section", { className: "ed-leave-card" });
  card.dataset.leaveDialog = "";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  const heading = make("h2", { textContent: "保存していない変更がある" });
  card.setAttribute("aria-label", "デッキ一覧へ戻る");
  const text = make("p", { textContent: "デッキ一覧へ戻る前に、変更をどうするか選ぶ。" });
  const reason = make("p", { className: "ed-leave-reason", textContent: opts.save.ok ? "" : `保存できない: ${opts.save.reason}` });
  reason.dataset.leaveReason = "";
  reason.hidden = opts.save.ok;
  const row = make("div", { className: "ed-leave-buttons" });
  const buttons = LABELS.map(([choice, label]) => {
    const b = make("button", { type: "button", textContent: label });
    b.dataset.leave = choice;
    if (choice === "save" && !opts.save.ok) b.disabled = true;
    b.addEventListener("click", () => opts.choose(choice));
    return b;
  });
  row.append(...buttons);
  card.append(heading, text, reason, row);
  layer.append(card);
  // 層の keydown は、フォーカスがどこにあっても層が先に受ける（文書の捕捉の段）。開いている間だけ付ける。
  const onKey = (e               ) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      opts.choose("cancel");
      return;
    }
    if (e.key !== "Tab") return;
    const usable = buttons.filter((b) => !b.disabled);
    const first = usable[0];
    const last = usable[usable.length - 1];
    const at = doc.activeElement;
    // 層の端でだけ反対の端へ回す（それ以外の Tab はブラウザの通常の移動）。フォーカスが層の外にあれば中へ戻す。
    const outside = !(at instanceof Node) || !card.contains(at);
    if (outside || (e.shiftKey && at === first) || (!e.shiftKey && at === last)) {
      e.preventDefault();
      e.stopPropagation();
      (e.shiftKey ? last : first).focus();
    }
  };
  doc.addEventListener("keydown", onKey, true);
  opts.host.append(layer);
  buttons[2].focus();
  return {
    close: () => {
      doc.removeEventListener("keydown", onKey, true);
      layer.remove();
    },
  };
}

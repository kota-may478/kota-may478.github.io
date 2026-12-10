// 検証の違反の型と表示。

                                       

                         
               
               
                 
                                 
                
                   
                  
  

export function formatViolation(v           )         {
  const step = v.level === "L3" ? ` step=${v.step ?? "-"}` : "";
  return `FAIL ${v.level} ${v.rule} slide=${v.slide ?? "-"}${step} element=${v.element ?? "-"}: ${v.message}`;
}

export function formatReport(deckDir        , violations                      )         {
  if (violations.length === 0) return `OK ${deckDir} (L1, L2)`;
  return [...violations.map(formatViolation), `NG ${deckDir}: 違反 ${violations.length} 件`].join("\n");
}

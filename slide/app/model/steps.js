// ステップのモデル（純関数）。
// スライドのステップは 0 .. stepCount-1。要素はステップ s で appearAt <= s < disappearAt のとき見える。

                                                                                                       

/**
 * 実効の stepCount。明示の値が常に勝つ。
 * 省略時は max(disappearAt ?? appearAt + 1, states[].at + 1)（appearAt の既定は 0）、最小 1。
 * スライドの steps[].at（ステップごとの長さ）は数えない。
 */
export function effectiveStepCount(stepCount                    , elements                     )         {
  if (stepCount !== undefined) return stepCount;
  return elements.reduce(
    (n, e) => Math.max(n, e.disappearAt ?? (e.appearAt ?? 0) + 1, ...(e.states ?? []).map((st) => st.at + 1)),
    1,
  );
}

export function isVisible(e                                           , step        )          {
  return e.appearAt <= step && step < e.disappearAt;
}

/**
 * 規則 step-range: 0 <= appearAt < stepCount かつ appearAt < disappearAt <= stepCount。
 * disappearAt == stepCount（最後まで見える）は合格、appearAt == stepCount は違反。
 * 合格なら undefined、違反なら日本語の説明を返す。
 */
export function stepRangeProblem(appearAt        , disappearAt        , stepCount        )                     {
  if (appearAt < 0 || appearAt >= stepCount) return `appearAt=${appearAt} が 0..${stepCount - 1} の外にある（stepCount=${stepCount}）`;
  if (disappearAt <= appearAt || disappearAt > stepCount) return `disappearAt=${disappearAt} が ${appearAt + 1}..${stepCount} の外にある（appearAt=${appearAt}, stepCount=${stepCount}）`;
  return undefined;
}

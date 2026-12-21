import type { Nutrition } from './nutrition'
// Only propose explicit nutrition fields, never infer missing macros or substitute kJ for kcal.
export function readLabel(text: string) {
  const src = text.toLocaleLowerCase().replace(/(\d)\s*[,\.]\s*(\d)/g, '$1.$2')
  const result: Nutrition = {}
  const matches = {
    p: /(?:белк[аиов]*|protein[s]?)\s*[:：–—=\-]?\s*(\d+(?:\.\d+)?)/,
    f: /(?:жир[ыаов]*|(?:total )?fat[s]?)\s*[:：–—=\-]?\s*(\d+(?:\.\d+)?)/,
    c: /(?:углевод[ыаов]*|(?:total )?carbohydrate[s]?|carbs)\s*[:：–—=\-]?\s*(\d+(?:\.\d+)?)/,
    kcal: /(\d+(?:\.\d+)?)\s*(?:ккал|kcal)/,
  }
  for (const k of Object.keys(matches) as (keyof Nutrition)[]) {
    const value =
      src.match(matches[k])?.[1] ??
      (k === 'kcal'
        ? src.match(/(?:калорийность|calories|ккал|kcal)\s*[:—-]?\s*(\d+(?:\.\d+)?)/)?.[1]
        : undefined)
    if (value != null && Number(value) <= (k === 'kcal' ? 1000 : 100)) result[k] = Number(value)
  }
  return {
    values: result,
    ml: /(?:^|[^\d])100\s*(мл|ml)/.test(src),
    basis: /(?:^|[^\d])100\s*(г|мл|ml|g)/.test(src),
  }
}

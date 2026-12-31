// 花札 48 枚の定義と、こいこいの役の計算。

export type Kind = 'hikari' | 'tane' | 'tan' | 'kasu'

export type Card = {
  id: number
  month: number // 1〜12
  kind: Kind
  /** 札の絵柄（鶴、赤短 など） */
  label: string
  tags: ReadonlyArray<'rain' | 'sakura' | 'tsuki' | 'sake' | 'ino' | 'shika' | 'cho' | 'akatan' | 'aotan'>
}

export const MONTH_NAMES = ['', '松', '梅', '桜', '藤', '菖蒲', '牡丹', '萩', '芒', '菊', '紅葉', '柳', '桐']

type Def = [Kind, string, Card['tags']?]

const DEFS: Def[][] = [
  [],
  [['hikari', '鶴'], ['tan', '赤短', ['akatan']], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '鶯'], ['tan', '赤短', ['akatan']], ['kasu', 'カス'], ['kasu', 'カス']],
  [['hikari', '幕', ['sakura']], ['tan', '赤短', ['akatan']], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '不如帰'], ['tan', '短冊'], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '八橋'], ['tan', '短冊'], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '蝶', ['cho']], ['tan', '青短', ['aotan']], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '猪', ['ino']], ['tan', '短冊'], ['kasu', 'カス'], ['kasu', 'カス']],
  [['hikari', '月', ['tsuki']], ['tane', '雁'], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '盃', ['sake']], ['tan', '青短', ['aotan']], ['kasu', 'カス'], ['kasu', 'カス']],
  [['tane', '鹿', ['shika']], ['tan', '青短', ['aotan']], ['kasu', 'カス'], ['kasu', 'カス']],
  [['hikari', '小野道風', ['rain']], ['tane', '燕'], ['tan', '短冊'], ['kasu', 'カス']],
  [['hikari', '鳳凰'], ['kasu', 'カス'], ['kasu', 'カス'], ['kasu', 'カス']],
]

export const CARDS: Card[] = []
for (let month = 1; month <= 12; month++) {
  DEFS[month].forEach(([kind, label, tags], i) => {
    CARDS.push({ id: (month - 1) * 4 + i, month, kind, label, tags: tags ?? [] })
  })
}

export const card = (id: number) => CARDS[id]
const has = (c: Card, tag: Card['tags'][number]) => c.tags.includes(tag)

export type Yaku = { name: string; points: number }

/** 取り札から成立している役の一覧 */
export function yakuOf(ids: readonly number[]): Yaku[] {
  const cs = ids.map(card)
  const lights = cs.filter((c) => c.kind === 'hikari')
  const hasRain = lights.some((c) => has(c, 'rain'))
  const tane = cs.filter((c) => c.kind === 'tane')
  const tan = cs.filter((c) => c.kind === 'tan')
  const sake = cs.some((c) => has(c, 'sake'))
  // 菊に盃はタネとしてもカスとしても数える
  const kasuCount = cs.filter((c) => c.kind === 'kasu').length + (sake ? 1 : 0)
  const result: Yaku[] = []

  if (lights.length === 5) result.push({ name: '五光', points: 10 })
  else if (lights.length === 4) result.push(hasRain ? { name: '雨四光', points: 7 } : { name: '四光', points: 8 })
  else if (lights.length === 3 && !hasRain) result.push({ name: '三光', points: 5 })

  if (sake && cs.some((c) => has(c, 'sakura'))) result.push({ name: '花見で一杯', points: 5 })
  if (sake && cs.some((c) => has(c, 'tsuki'))) result.push({ name: '月見で一杯', points: 5 })

  if (['ino', 'shika', 'cho'].every((t) => cs.some((c) => has(c, t as Card['tags'][number])))) {
    result.push({ name: '猪鹿蝶', points: 5 + (tane.length - 3) })
  }

  const aka = tan.filter((c) => has(c, 'akatan')).length === 3
  const ao = tan.filter((c) => has(c, 'aotan')).length === 3
  if (aka && ao) result.push({ name: '赤短・青短の重複', points: 10 + (tan.length - 6) })
  else if (aka) result.push({ name: '赤短', points: 5 + (tan.length - 3) })
  else if (ao) result.push({ name: '青短', points: 5 + (tan.length - 3) })

  if (tane.length >= 5) result.push({ name: 'タネ', points: 1 + (tane.length - 5) })
  if (tan.length >= 5) result.push({ name: 'タン', points: 1 + (tan.length - 5) })
  if (kasuCount >= 10) result.push({ name: 'カス', points: 1 + (kasuCount - 10) })
  return result
}

export const yakuPoints = (ids: readonly number[]) => yakuOf(ids).reduce((s, y) => s + y.points, 0)

/** 配られた手札の手役（手四・くっつき） */
export function teyakuOf(hand: readonly number[]): Yaku | null {
  const counts = new Array(13).fill(0)
  for (const id of hand) counts[card(id).month]++
  if (counts.some((n) => n === 4)) return { name: '手四', points: 6 }
  if (counts.filter((n) => n === 2).length === 4) return { name: 'くっつき', points: 6 }
  return null
}

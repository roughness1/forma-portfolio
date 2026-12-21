import type { Store } from './api'
type Usage = {
  owner: string
  invited: number | null
  opened: number | null
  saved: number | null
  name: string | null
  username: string | null
  member: number
  diary: number
  training: number
  food: number
  water: number
}
export async function stats(db: Store, page = 1) {
  const rows = await db.all<Usage>(
    `WITH users AS (SELECT owner FROM members UNION SELECT owner FROM diaries UNION SELECT owner FROM usage_log)
 SELECT u.owner,l.invited,l.opened,l.saved,l.name,l.username,
 EXISTS(SELECT 1 FROM members WHERE owner=u.owner) member,EXISTS(SELECT 1 FROM diaries WHERE owner=u.owner) diary,
 (SELECT count(*) FROM history WHERE owner=u.owner) training,
 (SELECT count(distinct day) FROM meals WHERE owner=u.owner) food,
 (SELECT count(distinct day) FROM water WHERE owner=u.owner) water
 FROM users u LEFT JOIN usage_log l ON u.owner=l.owner ORDER BY u.owner LIMIT 11 OFFSET ?`,
    10 * (page - 1),
  )
  const time = (ts: number | null) =>
    ts
      ? new Date(ts).toLocaleString('ru-RU', {
          timeZone: 'Europe/Moscow',
          dateStyle: 'short',
          timeStyle: 'short',
        })
      : 'нет данных'
  const text = rows.slice(0, 10).map((r) => {
    const name = [r.name, r.username ? '@' + r.username : '']
      .join(' ')
      .replace(/[\r\n]/g, ' ')
      .slice(0, 85)
    return [
      name + ' · ID ' + r.owner,
      'Приглашение — ' +
        (r.invited ? time(r.invited) : r.member ? 'доступ есть, дата неизвестна' : 'нет данных'),
      'Последний вход — ' +
        (r.opened ? time(r.opened) : r.diary ? 'дневник создан, дата неизвестна' : 'нет данных'),
      'Сохранение — ' + time(r.saved),
      'Тренировок ' + r.training + ' · дней с питанием ' + r.food + ' · с водой ' + r.water,
    ].join('\n')
  })
  return ['Форма · использование · МСК', ...text, rows.length > 10 ? '/stats ' + (page + 1) : '']
    .join('\n\n')
    .trim()
}

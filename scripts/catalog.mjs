import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const revision = '1932bd844ae839ec2d9bcdc95be43f49636ee0d4'
const url =
  'https://raw.githubusercontent.com/yuhonas/free-exercise-db/' + revision + '/dist/exercises.json'
const file = process.argv[2]
  ? readFileSync(process.argv[2])
  : Buffer.from(await (await fetch(url)).arrayBuffer())
if (
  createHash('sha256').update(file).digest('hex') !==
  '213242e1b38e1f4519e1b65824c8af1a188e19693477fdfced65e063c4fb1069'
)
  throw Error('Unexpected dataset')
const names = {
  Leg_Press: 'Жим ногами',
  Dumbbell_Bench_Press: 'Жим гантелей лёжа',
  'Wide-Grip_Lat_Pulldown': 'Тяга верхнего блока к груди|вертикальная тяга',
  Face_Pull: 'Тяга каната к лицу|фейс пул|фейспул|тяга к лицу|facepull',
  Plank: 'Планка на предплечьях',
  Seated_Leg_Curl: 'Сгибание ног сидя в тренажёре',
  Machine_Bench_Press: 'Жим в тренажёре от груди сидя',
  Seated_Cable_Rows: 'Горизонтальная тяга блока сидя|тяга нижнего блока',
  Reverse_Machine_Flyes: 'Обратная бабочка|разведение рук в тренажёре',
  Hyperextensions_Back_Extensions: 'Гиперэкстензия 45° без веса',
  Butterfly: 'Бабочка в тренажёре|сведение рук|пек дек',
  'Close-Grip_Front_Lat_Pulldown': 'Тяга верхнего блока узким или параллельным хватом',
  Leg_Extensions: 'Разгибание ног в тренажёре',
  'Barbell_Bench_Press_-_Medium_Grip': 'Жим штанги лёжа|жим лёжа',
  Barbell_Squat: 'Приседания со штангой|присед со штангой',
  Barbell_Deadlift: 'Становая тяга со штангой',
  Romanian_Deadlift: 'Румынская тяга',
  Sumo_Deadlift: 'Становая тяга сумо',
  Bodyweight_Squat: 'Приседания без веса',
  Dumbbell_Squat: 'Приседания с гантелями',
  Goblet_Squat: 'Кубковые приседания|гоблет',
  Front_Barbell_Squat: 'Фронтальные приседания',
  Barbell_Lunge: 'Выпады со штангой',
  Dumbbell_Lunges: 'Выпады с гантелями',
  Pullups: 'Подтягивания|турник',
  Pushups: 'Отжимания от пола',
  'Chin-Up': 'Подтягивания обратным хватом',
  'Dips_-_Triceps_Version': 'Отжимания на брусьях',
  Bench_Dips: 'Обратные отжимания',
  Dumbbell_Flyes: 'Разведение гантелей лёжа',
  Dumbbell_Shoulder_Press: 'Жим гантелей сидя',
  Barbell_Shoulder_Press: 'Жим штанги над головой',
  Standing_Military_Press: 'Армейский жим стоя',
  Side_Lateral_Raise: 'Подъём гантелей в стороны|махи в стороны',
  Barbell_Curl: 'Подъём штанги на бицепс',
  Dumbbell_Bicep_Curl: 'Подъём гантелей на бицепс',
  Hammer_Curls: 'Молотки с гантелями',
  Triceps_Pushdown: 'Разгибание рук на блоке|трицепс',
  Bent_Over_Barbell_Row: 'Тяга штанги в наклоне',
  'One-Arm_Dumbbell_Row': 'Тяга гантели одной рукой',
  Lying_Leg_Curls: 'Сгибание ног лёжа',
  Standing_Calf_Raises: 'Подъёмы на носки стоя',
  Seated_Calf_Raise: 'Подъёмы на носки сидя',
  Barbell_Hip_Thrust: 'Ягодичный мост со штангой на скамье',
  Butt_Lift_Bridge: 'Ягодичный мост',
  Glute_Kickback: 'Отведение ноги назад',
  Crunches: 'Скручивания на пресс',
  Cable_Crunch: 'Скручивания на блоке',
  Hanging_Leg_Raise: 'Подъём ног в висе',
  Side_Bridge: 'Боковая планка',
  Running_Treadmill: 'Бег на дорожке',
  Walking_Treadmill: 'Ходьба на дорожке',
  Bicycling_Stationary: 'Велотренажёр',
  Rowing_Stationary: 'Гребной тренажёр',
  Barbell_Shrug: 'Шраги со штангой',
  Dumbbell_Shrug: 'Шраги с гантелями',
  Smith_Machine_Squat: 'Приседания в Смите',
  Hack_Squat: 'Гакк-приседания',
}
const rows = JSON.parse(file).map(
  ({ id, name, equipment, primaryMuscles: primary, secondaryMuscles: secondary }) => {
    const [ru, ...syn] = (names[id] || name).split('|')
    return {
      id,
      name: ru,
      aliases: ru === name ? [] : [name, ...syn],
      equipment: equipment || 'other',
      primary,
      secondary,
    }
  },
)
for (const key of Object.keys(names)) if (!rows.some((r) => r.id === key)) throw Error(key)
function add(id, name, aliases, equipment, primary, secondary) {
  rows.push({ id, name, aliases, equipment, primary, secondary })
}
add(
  'chest_row',
  'Тяга в тренажёре с упором грудью',
  ['chest supported row'],
  'machine',
  ['middle back'],
  ['lats', 'biceps'],
)
add(
  'high_press',
  'Жим ногами с широкой и высокой постановкой стоп',
  ['широкий жим ногами'],
  'machine',
  ['glutes', 'quadriceps'],
  ['hamstrings', 'adductors'],
)
add('bird', 'Птица-собака', ['bird dog'], 'body only', ['abdominals', 'lower back'], ['glutes'])
add('belt', 'Belt squat', ['присед с поясом', 'белт скват'], 'machine', ['quadriceps'], ['glutes'])
add(
  'single_press',
  'Жим ногами одной ногой',
  ['жим одной ногой'],
  'machine',
  ['quadriceps'],
  ['glutes', 'hamstrings'],
)
add(
  'incline30',
  'Жим гантелей на наклонной скамье 30°',
  ['наклонный жим', 'incline dumbbell press'],
  'dumbbell',
  ['chest'],
  ['triceps', 'shoulders'],
)
const quote = (x) => "'" + x.replaceAll("'", "''") + "'"
writeFileSync(
  'migrations/0002_catalog.sql',
  '-- ' +
    url +
    ' (Unlicense) + local translations and variants\n' +
    rows
      .map((r) => 'INSERT INTO exercises VALUES(' + quote(r.id) + ',' + quote(JSON.stringify(r)) + ');')
      .join('\n') +
    '\n',
)
console.log(rows.length, 'exercises')

// Explicit relationships only. A matching muscle group alone is insufficient.
const pairs = JSON.parse(readFileSync('data/pairs.json', 'utf8'))
const byId = new Map(rows.map((e) => [e.id, e]))
const patch = new Set()
for (const [source, target, ru] of pairs) {
  const base = byId.get(source),
    variant = byId.get(target)
  if (!base || !variant || base.unilateral) throw Error('Invalid pair ' + source + ' / ' + target)
  base.unilateral = target
  variant.perSide = true
  if (variant.name !== ru) {
    variant.aliases.push(variant.name)
    variant.name = ru
  }
  patch.add(base)
  patch.add(variant)
}
writeFileSync(
  'migrations/0003_pairs.sql',
  Array.from(
    patch,
    (e) => 'UPDATE exercises SET payload=' + quote(JSON.stringify(e)) + ' WHERE id=' + quote(e.id) + ';',
  ).join('\n') + '\n',
)
console.log(pairs.length, 'unilateral pairs')
const ru = JSON.parse(readFileSync('data/ru.json', 'utf8'))
const movements = [
  ['stretch', /stretch|SMR|circles|mobility|rotation|massage/i],
  ['fly', /flye?s?|butterfly|crossover/i],
  ['rear', /face_pull|rear_delt|rear_lateral|rear-delt|reverse_machine_fly|reverse_fly/i],
  [
    'lateral',
    /lateral_raise|side_laterals?$|side_lateral_raise|low-pulley_deltoid_raise|power_partials/i,
  ],
  ['front', /front_.*raise|front_raise/i],
  [
    'horizontalPress',
    /bench_press|dumbbell_press|chest_press|push-?ups?|incline30|floor_press|board_press|pin_presses|hammer_grip_incline_db/i,
  ],
  [
    'shoulderPress',
    /shoulder_press|military_press|arnold_press|overhead_press|bradford|standing_dumbbell_press/i,
  ],
  ['horizontalRow', /row$|rows$|chest_row/i],
  ['verticalPull', /pull-?ups?|pulldown|chin-up|chins/i],
  ['legs', /leg_press|high_press|single_press|squat|^belt$/i],
  ['lunge', /lunge|split_squat/i],
  ['kneeExtension', /leg_extensions?$/i],
  ['kneeCurl', /leg_curls?|hamstring_curl/i],
  ['hinge', /deadlift|good_morning/i],
  ['backExtension', /hyperextension/i],
  ['bridge', /hip_thrust|glute_bridge|butt_lift_bridge/i],
  ['calf', /calf_raises?|calf_press/i],
  ['wrist', /wrist_curl/i],
  ['curl', /curl/i],
  ['triceps', /triceps?_.*(extension|pushdown)|tricep_extension|skullcrusher/i],
  ['crunch', /crunch|sit-up/i],
  ['hold', /plank|side_bridge/i],
  ['legRaise', /leg_raise|leg_pull-in/i],
  ['shrug', /shrug/i],
  ['jump', /jump|hop/i],
  ['running', /running|jogging|sprint/i],
  ['cycling', /bike|bicycling/i],
]
for (const row of rows) {
  const id = row.id
  const name = id === 'Machine_Bench_Press' ? 'Жим от груди в тренажёре' : ru[id] || row.name
  if (!/[а-яё]/i.test(name) || /[a-z]/i.test(name)) throw Error('Missing translation: ' + id)
  row.aliases = [...new Set([row.name, ...row.aliases])].filter((s) => s !== name)
  row.name = name
  if (id === 'Machine_Bench_Press')
    row.aliases.push('chest press', 'жим от груди', 'жим от груди в тренажере')
  if (id === 'Standing_Low-Pulley_Deltoid_Raise') {
    row.aliases.push(
      'One-Arm Cable Lateral Raise',
      'Cable One-Arm Lateral Raise',
      'Single Arm Cable Lateral Raise',
      'Cable Lateral Raise',
      'отведение руки в кроссовере',
      'махи в сторону на нижнем блоке',
    )
    row.perSide = true
    row.equipment = 'lowCable'
  }
  row.movement = movements.find(([, regex]) => regex.test(id))?.[0]
  if (/rear_delt|rear_lateral|rear-delt|reverse_machine_fly|reverse_fly|face_pull/i.test(id))
    row.movement = 'rear'
  if (row.movement === 'horizontalPress' && row.primary.includes('chest'))
    row.secondary = [...new Set([...row.secondary, 'triceps', 'shoulders'])]
  const delta = {
    lateral: 'middleDelt',
    front: 'frontDelt',
    rear: 'rearDelt',
    horizontalPress: 'frontDelt',
    shoulderPress: 'frontDelt',
    fly: 'frontDelt',
    horizontalRow: 'rearDelt',
  }[row.movement]
  if (delta)
    for (const key of ['primary', 'secondary'])
      row[key] = row[key].map((m) => (m === 'shoulders' ? delta : m))
  if (id === 'Machine_Bench_Press') {
    row.primary = ['chest']
    row.secondary = ['frontDelt', 'triceps']
  }
}
writeFileSync(
  'migrations/0004_russian.sql',
  rows
    .map(
      (r) =>
        'UPDATE exercises SET payload=' + quote(JSON.stringify(r)) + ' WHERE id=' + quote(r.id) + ';',
    )
    .join('\n') + '\n',
)

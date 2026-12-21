// Canonical Food-101 class order from torchvision.datasets.Food101.
export const dishes =
  `Яблочный пирог|Рёбрышки барбекю|Пахлава|Карпаччо из говядины|Тартар из говядины|Салат из свёклы|Бенье|Пибимпап|Хлебный пудинг|Буррито на завтрак|Брускетта|Салат «Цезарь»|Канноли|Салат капрезе|Морковный торт|Севиче|Сырная тарелка|Чизкейк|Курица карри|Кесадилья с курицей|Куриные крылья|Шоколадный торт|Шоколадный мусс|Чуррос|Клэм-чаудер|Клаб-сэндвич|Крабовые котлеты|Крем-брюле|Крок-мадам|Капкейк|Яйца с начинкой|Пончики|Пельмени|Эдамаме|Яйца Бенедикт|Эскарго|Фалафель|Филе-миньон|Рыба с картофелем фри|Фуа-гра|Картофель фри|Луковый суп|Французские тосты|Кальмары в кляре|Жареный рис|Замороженный йогурт|Чесночный хлеб|Ньокки|Греческий салат|Сэндвич с сыром|Лосось на гриле|Гуакамоле|Гёдза|Гамбургер|Кисло-острый суп|Хот-дог|Уэвос ранчерос|Хумус|Мороженое|Лазанья|Биск из омара|Ролл с омаром|Макароны с сыром|Пирожные макарон|Мисо-суп|Мидии|Начос|Омлет|Луковые кольца|Устрицы|Пад-тай|Паэлья|Панкейки|Панна-котта|Утка по-пекински|Фо|Пицца|Свиная отбивная|Картофель фри с сыром и соусом|Рёберный ростбиф|Сэндвич с рваной свининой|Рамен|Равиоли|Торт «Красный бархат»|Ризотто|Самоса|Сашими|Гребешки|Салат из водорослей|Креветки с крупой|Спагетти болоньезе|Спагетти карбонара|Спринг-роллы|Стейк|Клубничный торт|Суши|Тако|Такояки|Тирамису|Тартар из тунца|Вафли`.split(
    '|',
  )
export async function classify(c: HTMLCanvasElement) {
  const ort = await import('onnxruntime-web/wasm')
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = location.origin + '/runtime/'
  const input = document.createElement('canvas')
  input.width = input.height = 224
  const ctx = input.getContext('2d')!
  const edge = (Math.min(c.width, c.height) * 224) / 256
  ctx.drawImage(c, (c.width - edge) / 2, (c.height - edge) / 2, edge, edge, 0, 0, 224, 224)
  const pixels = ctx.getImageData(0, 0, 224, 224).data
  const size = 224 * 224
  const data = new Float32Array(size * 3)
  for (let channel = 0; channel < 3; channel++) {
    const mean = [0.485, 0.456, 0.406][channel],
      std = [0.229, 0.224, 0.225][channel]
    for (let i = 0; i < size; i++)
      data[channel * size + i] = (pixels[i * 4 + channel] / 255 - mean) / std
  }
  const session = await ort.InferenceSession.create('/food101.onnx', { executionProviders: ['wasm'] })
  try {
    const output = await session.run({
      [session.inputNames[0]]: new ort.Tensor('float32', data, [1, 3, 224, 224]),
    })
    const scores = output[session.outputNames[0]].data as Float32Array
    if (
      scores.length !== dishes.length ||
      !scores.every(Number.isFinite) ||
      Math.max(...scores) - Math.min(...scores) < 0.001
    )
      throw Error('Несовместимая модель')
    return dishes
      .map((name, i) => ({ name, score: scores[i] }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((x) => x.name)
  } finally {
    await session.release()
  }
}
export async function recognize(c: HTMLCanvasElement) {
  const { createWorker } = await import('tesseract.js')
  const base = location.origin + '/runtime'
  const worker = await createWorker(['rus', 'eng'], 1, {
    workerPath: base + '/worker.min.js',
    workerBlobURL: false,
    corePath: base,
    langPath: base,
  })
  try {
    return (await worker.recognize(c)).data.text
  } finally {
    await worker.terminate()
  }
}

import type { ParamGroup } from './types'

/** Условия заезда: характер трассы, сессия, погода, покрытие */
export const conditionGroups: ParamGroup[] = [
  {
    id: 'session',
    title: 'Сессия',
    params: [
      {
        id: 'sessionType',
        kind: 'choice',
        label: 'Заезд',
        options: [
          { value: 'practice', label: 'Практика' },
          { value: 'qualifying', label: 'Квалификация' },
          { value: 'race', label: 'Гонка' },
        ],
        base: 'race',
      },
      { id: 'distance', kind: 'choice', label: 'Дистанция', base: 'time', options: [{value: 'time', label: 'По времени'}, {value: 'laps', label: 'По кругам'}] },
      { id: 'laps', kind: 'scalar', label: 'Круги', range: {min: 1, max: 2000, base: 100}, step: 1, decimals: 0 },
      { id: 'tyreLife', kind: 'scalar', label: 'Ресурс шин в кругах', hint: 'Укажите по своему длинному отрезку. 0 — не учитывать износ.', range: {min: 0, max: 500, base: 0}, step: 1, decimals: 0 },
      {
        id: 'duration',
        kind: 'scalar',
        label: 'Длительность',
        unit: 'мин',
        range: { min: 10, max: 1440, base: 60 },
        step: 5,
        decimals: 0,
        presets: [
          { label: '20 минут', value: 20 },
          { label: 'Час', value: 60 },
          { label: '3 часа', value: 180 },
          { label: '6 часов', value: 360 },
          { label: '24 часа', value: 1440 },
        ],
      },
      {
        id: 'pitStops',
        kind: 'scalar',
        label: 'Обязательные пит-стопы',
        hint: 'Сколько раз по регламенту нужно заехать в боксы.',
        range: { min: 0, max: 10, base: 0 },
        step: 1,
        decimals: 0,
      },
    ],
  },
  {
    id: 'weather',
    title: 'Погода',
    description: 'Ассистент учитывает температуру, облака и дождь. Дождь в iRacing бывает только на дорожных трассах и у машин с дождевыми шинами.',
    params: [
      {
        id: 'airTemp',
        kind: 'scalar',
        label: 'Воздух',
        unit: '°C',
        range: { min: 0, max: 45, base: 22 },
        step: 1,
        decimals: 0,
      },
      {
        id: 'trackTemp',
        kind: 'scalar',
        label: 'Асфальт',
        hint: 'В iRacing асфальт нагревает солнце: в ясный день он заметно теплее воздуха, в пасмурный разница меньше. Здесь — ваша оценка для давления в шинах.',
        unit: '°C',
        range: { min: 0, max: 65, base: 30 },
        step: 1,
        decimals: 0,
      },
      {
        id: 'sky',
        kind: 'choice',
        label: 'Облачность',
        options: [
          { value: 'clear', label: 'Ясно' },
          { value: 'partly', label: 'Переменная' },
          { value: 'mostly', label: 'Облачно' },
          { value: 'overcast', label: 'Пасмурно' },
        ],
        base: 'partly',
      },
      {
        id: 'rain',
        kind: 'scalar',
        label: 'Шанс дождя',
        unit: '%',
        range: { min: 0, max: 100, base: 0 },
        step: 5,
        decimals: 0,
        format: 'percent-rain',
        requires: 'rain',
      },
    ],
  },
  {
    id: 'surface',
    title: 'Покрытие',
    params: [
      {
        id: 'rubber', kind: 'scalar', label: 'Начальный Track State', unit: '%',
        range: {min: 0, max: 100, base: 50}, step: 1, decimals: 0,
      },
      {
        id: 'wetness',
        kind: 'choice',
        label: 'Вода на трассе',
        hint: 'Сколько воды на трассе в начале сессии. Ассистент учитывает её вместе с шансом дождя.',
        options: [
          { value: 'dry', label: 'Сухо' },
          { value: 'damp', label: 'Влажно' },
          { value: 'wet', label: 'Мокро' },
        ],
        base: 'dry',
        requires: 'rain',
      },
    ],
  },
]


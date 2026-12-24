// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

import { tr, language, fullDate, weekday, weekdays, monthText, yearText, localError, resolveLanguage, type Language } from './i18n'
import { usePicker } from './picker'
import { expenseAmount } from './amount'
import { useTrend, defaultBounds, type AxisBounds } from './trend'
import { createApp, computed, ref, watch, onMounted, nextTick } from 'vue'
import { backdropEvents, message, useHelp, useCategories } from './interactions'

import {
  changeClass,
  tint,
  tagColor,
  nextNumber,
  ordered,
  useExpenseTip,
  useSorting
} from './controls'

type Item = {
  parentId?: string
  chartColor?: string
  customTagColor?: string
  isCreditCard?: boolean
  isIncome?: boolean
  isDining?: boolean
  color?: number
  account?: string
  category?: string
  id: string
  name: string
  hidden?: boolean
  amount?: number
}
type Group = 'accounts' | 'other' | 'tags' | 'notes' | 'adjustments' | 'categories' | 'presets'
type TableLayout = { widths: Record<string, number>; hidden: string[] }
type Settings = Record<Group, Item[]> & {
  language?: Language
  changeBounds?: AxisBounds
  balanceBounds?: AxisBounds
  autoChange?: boolean
  autoBalance?: boolean
  tableLayouts?: Record<number, TableLayout>
  columnOrder?: string[]
  accountOrder?: string[]
  otherColumnOrder?: string[]
  expenseColumnOrder?: string[]
}
type Cash = Record<string, number | string>
type Adjustment = { id: string; name: string; amount: number }
type Day = {
  adjustments: Adjustment[]
  balance: Record<string, any>
  other: Record<string, any>
  expenses: {
    color?: number | string
    confirmed?: boolean
    name: string
    category: string
    account: string
    amount: any
  }[]
  diary: { restDay?: boolean; content: string; tags: string[] }
}

const bridge = (window as any).chrome.webview

function request(op: string, key = '', date = '', data?: any): Promise<any> {
  return new Promise((resolve, reject) => {
    const listener = (event: any) => {
      bridge.removeEventListener('message', listener)
      event.data.error ? reject(Error(localError(event.data.error))) : resolve(event.data.result)
    }
    bridge.addEventListener('message', listener)
    bridge.postMessage({ op, key, date, raw: JSON.stringify(data, null, 2) || '' })
  })
}

const clone = (x: any) => JSON.parse(JSON.stringify(x))
const pad = (x: number) => String(x).padStart(2, '0')

function local(d = new Date()) {
  return [String(d.getFullYear()).padStart(4, '0'), pad(d.getMonth() + 1), pad(d.getDate())].join(
    '-'
  )
}

function prev(date: string, offset = -1) {
  const d = new Date(date + 'T12:00:00')
  d.setDate(d.getDate() + offset)
  return local(d)
}

const blank = (v: any) => v == null || v === ''
const num = (v: any) => Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
const money = (v: any) => (blank(v) ? '—' : '¥ ' + num(v))
const sum = (list: any[]) => list.reduce((n, v) => n + Math.round(Number(v || 0) * 100), 0) / 100
const totalCash = (c: Cash) =>
  c ? sum(Object.keys(c).map((k) => Number(k) * Number(c[k]))) : null
const value = (v: any) => (v && typeof v === 'object' ? totalCash(v) : v)

type Transaction = Day['expenses'][number]
// 明细按支出为正、收入为负保存。余额变动使用相反方向。
const net = (rows: Transaction[]) => sum(rows.map((x) => x.amount))

// Records store category names, including historical and custom categories.
const shareColors = new Map([
  ['饮食', '#79d4c5'],
  ['交通', '#ffd486'],
  ['杂项', '#a0b7f5'],
  ['大额', '#f4a7bc'],
  ['固定支出', '#c6a8ed'],
  ['其他', '#a8d994'],
  ['居家', '#ffa98b'],
  ['未分类', '#87cfeb']
])

function shareColor(name: string) {
  const preset = shareColors.get(name)
  if (preset) return preset
  let hash = 2166136261
  for (const char of name) hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619)
  const hue = (hash >>> 0) % 360
  const lightness = 44 + ((hash >>> 16) % 16)
  return `hsl(${hue} 55% ${lightness}%)`
}
// Store only the parent id. The flat order still determines sibling order.
function groupCategories(items: Item[]) {
  const children = new Map<string, Item[]>()
  const roots = items.filter((item) => !item.parentId)
  for (const root of roots) children.set(root.id, [])
  for (const item of items) {
    if (!item.parentId) continue
    const siblings = children.get(item.parentId)
    if (siblings) siblings.push(item)
    else roots.push(item)
  }
  return roots.flatMap((root) => [root, ...(children.get(root.id) ?? [])])
}

const newDay = (adjustments: Adjustment[] = []): Day => ({
  adjustments,
  balance: {},
  other: {},
  expenses: [],
  diary: { content: '', tags: [] }
})
const items = (entries: string[][]) => entries.map(([id, name]) => ({ id, name }))

const defaults: Settings = {
  categories: ['饮食', '交通', '购物', '娱乐', '居家', '其他'].map((name, i) => ({
    name,
    isDining: name === '饮食',
    id: 'cat' + i
  })),
  presets: [],
  adjustments: [],
  accounts: items([
    ['cash', '现金'],
    ['bank', '银行存款'],
    ['wallet', '电子钱包']
  ]),
  other: items([
    ['steps', '步数'],
    ['sleep', '睡眠（小时）'],
    ['read', '阅读（分钟）'],
    ['weight', '体重（kg）']
  ]),
  tags: items([
    ['walk', '散步'],
    ['book', '阅读'],
    ['work', '工作'],
    ['sport', '运动'],
    ['life', '生活']
  ]),
  notes: [10000, 5000, 2000, 1000, 500, 100, 50, 10, 5, 1].map((n) => ({
    id: String(n),
    name: n >= 1000 ? '纸币' : '硬币'
  }))
}

const groups: Record<Group, string> = {
  accounts: '存款账户',
  other: '其他记录',
  tags: '日记标签',
  notes: '现金面值',
  adjustments: '补正',
  categories: '收支类别',
  presets: '收支预设'
}

const tabs = ['首页', '余额总览', '收支明细', '日记', '其他记录', '设定', '记录']

function setup() {
  const settings = ref<Settings>(clone(defaults)),
    db = ref<Record<string, Day>>({}),
    ready = ref(false),
    error = ref(''),
    busy = ref(false)
  const tab = ref(0),
    today = ref(local()),
    date = ref(today.value),
    form = ref<Day>(newDay()),
    baseline = ref(''),
    dialog = ref(''),
    cash = ref<Cash>({}),
    color = ref(0),
    chartColor = ref(''),
    presetDraft = ref({ category: '' }),
    presetAccount = ref(''),
    filterTag = ref<string[]>([]),
    group = ref<Group>('accounts'),
    editId = ref(''),
    name = ref(''),
    face = ref('')
  const subpage = ref<'' | 'notes' | 'adjustments'>('')
  const sections: { title: string; pages: Group[]; summary: string }[] = [
    { title: '存款账户', pages: ['accounts'], summary: '自定义存款账户、现金面值、补正项目' },
    { title: '收支', pages: ['categories', 'presets'], summary: '自定义收支类别、收支预设' },
    { title: '日记', pages: ['tags'], summary: '自定义日记标签和颜色' },
    { title: '其他记录', pages: ['other'], summary: '自定义其他需要记录的项目' }
  ]
  const moreOptions: (typeof sections)[number] = { title: '更多选项', pages: [], summary: '界面语言、数据备份、初始化' }
  const section = ref<(typeof sections)[number] | null>(null)
  const settingsPages = computed<Group[]>(() =>
    subpage.value ? [subpage.value] : (section.value?.pages ?? [])
  )

  function openSetting(k: Group, x: Item) {
    if (k === 'accounts' && x.id === 'cash') subpage.value = 'notes'
    else if (k === 'accounts' && x.id === '@adjust') subpage.value = 'adjustments'
    else edit(k, x)
  }

  const amount = ref<number | string>('')
  const adjustments = computed(() => settings.value.adjustments.filter((x) => !x.hidden))
  const adjustmentDraft = ref<{ id: string; name: string; amount: number | string }[]>([])
  const adjustmentPreview = computed(() => sum(adjustmentDraft.value.map((x) => x.amount)))
  const dailyAdjustment = (day: Day) => sum(day.adjustments.map((item) => item.amount))

  function balance(d: Day) {
    const vals = Object.values(d.balance)
      .filter((v) => !blank(v))
      .map(value)
    if (d.adjustments.length) vals.push(dailyAdjustment(d))
    return vals.length ? sum(vals) : null
  }

  const periods = ref(tabs.map(() => ({ year: [] as string[], month: [] as string[] }))),
    period = computed(() => periods.value[tab.value])
  const dates = computed(() => Object.keys(db.value).sort().reverse())
  const years = computed(() =>
    Array.from(new Set([today.value.slice(0, 4), ...dates.value.map((d) => d.slice(0, 4))]))
      .sort()
      .reverse()
  )
  const matchesFilter = (selected: string[], value: string) =>
    !selected.length || selected.includes(value)
  const isRestDay = (date: string) =>
    db.value[date].diary.restDay || [0, 6].includes(new Date(date + 'T12:00').getDay())

  const filtered = computed(() =>
    dates.value.filter(
      (d) =>
        matchesFilter(period.value.year, d.slice(0, 4)) &&
        matchesFilter(period.value.month, d.slice(5, 7))
    )
  )
  // Every saved day has a diary, even when the text and tags are empty.
  const diaryDays = computed(() =>
    filtered.value.filter(
      (d) =>
        !filterTag.value.length ||
        db.value[d].diary.tags.some((id) => filterTag.value.includes(id))
    )
  )

  const active = (k: Group) => {
    const items = settings.value[k].filter((x) => !x.hidden)
    return k === 'categories' ? groupCategories(items) : items
  }
  const filterTags = computed(() => {
    const used = new Set(dates.value.flatMap((d) => db.value[d].diary.tags))
    return settings.value.tags.filter((t) => !t.hidden || used.has(t.id))
  })
  watch(filterTags, (tags) => {
    filterTag.value = filterTag.value.filter((id) => tags.some((t) => t.id === id))
  })

  // Empty selections match all. An empty string selects uncategorized entries.
  const filterCategory = ref<string[]>([])
  const filterAccount = ref<string[]>([])
  const history = computed(() => dates.value.flatMap((d) => db.value[d].expenses))
  const categoryChoices = computed(() =>
    Array.from(
      new Set([
        ...active('categories').map((x) => x.name),
        ...history.value.map((e) => e.category || '')
      ])
    )
  )
  const accountChoices = computed(() =>
    Array.from(
      new Set([
        ...active('accounts').map((x) => x.id),
        ...history.value.map((e) => e.account || '')
      ])
    )
  )
  watch(accountChoices, (options) => {
    filterAccount.value = filterAccount.value.filter((id) => options.includes(id))
  })
  const cardSetting = ref(false)
  const categoryKinds = [
    { id: 'ordinary', label: '普通', aria: '普通' },
    { id: 'dining', label: '饮食', aria: '是否为饮食类型' },
    { id: 'income', label: '收入', aria: '是否为收入类型' }
  ] as const
  function kindOf(item?: Item) {
    return item?.isIncome ? 'income' : item?.isDining ? 'dining' : 'ordinary'
  }
  const categoryType = ref<ReturnType<typeof kindOf>>('ordinary')
  const creditCards = computed(
    () =>
      new Set(
        settings.value.accounts.filter((a) => a.isCreditCard && a.id !== 'cash').map((a) => a.id)
      )
  )

  const expenses = computed(() => {
    let band = 0
    return filtered.value.flatMap((date) => {
      // Keep the original day index even when a filter hides earlier rows.
      const matches = db.value[date].expenses
        .map((e, index) => ({
          ...e,
          index,
          card: creditCards.value.has(e.account)
        }))
        .filter(
          (e) =>
            matchesFilter(filterCategory.value, e.category || '') &&
            matchesFilter(filterAccount.value, e.account || '')
        )
      if (!matches.length) return []
      const shade = band++ % 2
      return matches.map((e) => ({ ...e, date, band: shade }))
    })
  })
  const hasCards = computed(() => expenses.value.some((e) => e.card))

  async function confirmExpense(date: string, index: number, input: HTMLInputElement) {
    const day = db.value[date]
    const row = day.expenses[index]
    if (busy.value || !creditCards.value.has(row.account)) {
      input.checked = !!row.confirmed
      return
    }
    const updated: Day = clone(day)
    updated.expenses[index].confirmed = input.checked
    busy.value = true
    try {
      await request('save', date.slice(0, 7), date, updated)
      db.value[date] = updated
    } catch (err: any) {
      input.checked = !!row.confirmed
      message(err.message, '确认状态保存失败')
    } finally {
      busy.value = false
    }
  }

  const monthly = computed(() => dates.value.filter((d) => d.startsWith(today.value.slice(0, 7))))
  const latest = computed(() =>
    dates.value.find((d) => d <= today.value && balance(db.value[d]) != null)
  )
  const monthRows = computed(() => monthly.value.flatMap((d) => db.value[d].expenses))
  const diningCategories = computed(() => {
    const names = new Set<string>()
    for (const row of monthRows.value) {
      const name = row.category || ''
      if (isDining(name)) names.add(parentName(name) ?? name)
    }
    return [...names]
  })
  const monthDining = computed(() => net(monthRows.value.filter((e) => isDining(e.category))))
  const monthNet = computed(() => -net(monthRows.value) || 0)
  function reconcile(d: string, total: number | null, transactions: number | null) {
    const yesterday = db.value[prev(d)]
    const before = yesterday ? (balance(yesterday) ?? 0) : 0
    const change = total === null ? null : sum([total, -before])
    const gap = change === null || transactions === null ? null : sum([change, transactions])
    return { change, gap }
  }

  const reconciliation = computed(() => {
    const result: Record<string, ReturnType<typeof reconcile>> = {}
    for (const d of dates.value) {
      const day = db.value[d]
      result[d] = reconcile(d, balance(day), net(day.expenses))
    }
    return result
  })

  const showShare = ref(false)
  const selectedMonth = ref<string>()
  const shareMonth = computed({
    get: () => selectedMonth.value ?? today.value.slice(0, 7),
    set: (value: string) => {
      selectedMonth.value = value
    }
  })
  function shiftShareMonth(offset: number) {
    const [year, month] = shareMonth.value.split('-').map(Number)
    const index = year * 12 + month - 1 + offset
    if (index >= 2000 * 12 && index < 2100 * 12) {
      shareMonth.value =
        String(Math.floor(index / 12)).padStart(4, '0') + '-' + pad((index % 12) + 1)
    }
  }
  const chartPreview = computed(() => {
    if (chartColor.value) return chartColor.value
    if (group.value === 'tags') return tagColor(color.value).ink
    // Native color inputs require hex, including for generated HSL defaults.
    const context = document.createElement('canvas').getContext('2d')!
    context.fillStyle = shareColor(name.value.trim() || '未分类')
    return context.fillStyle
  })
  // Two arcs also cover the full circle when only one category is positive.
  function sectorPath(start: number, end: number) {
    function point(turn: number) {
      const angle = turn * Math.PI * 2
      return (50 + 42.5 * Math.sin(angle)) + ' ' + (50 - 42.5 * Math.cos(angle))
    }
    const arc = ' A42.5 42.5 0 0 1 '
    return 'M' + point(start) + arc + point((start + end) / 2) + arc + point(end)
  }

  const categoryParentId = ref('')
  const categoryRoots = computed(() => active('categories').filter((x) => !x.parentId))
  const parentOptions = computed(() => categoryRoots.value.filter((x) => x.id !== editId.value))
  const selectedParent = computed(() => parentOptions.value.find((x) => x.id === categoryParentId.value))
  const parentIds = computed(() => new Set(active('categories').map((x) => x.parentId).filter(Boolean)))

  function saveCategory(item: Item) {
    if (categoryParentId.value) {
      item.parentId = categoryParentId.value
      delete item.isIncome
      delete item.isDining
    } else {
      delete item.parentId
      item.isIncome = categoryType.value === 'income'
      item.isDining = categoryType.value === 'dining'
    }
    if (!item.parentId && chartColor.value) item.chartColor = chartColor.value
    else delete item.chartColor
  }

  function freezeCategory(item: Item) {
    if (!item.parentId) return
    item.isIncome = isIncome(item.name)
    item.isDining = isDining(item.name)
    item.chartColor = categoryStyles.value(item.name).backgroundColor
    delete item.parentId
  }

  const categoryMap = computed(() => {
    const categories = new Map<string, Item>()
    for (const item of settings.value.categories) {
      if (!item.hidden || !categories.has(item.name)) categories.set(item.name, item)
    }
    return categories
  })
  const rootsById = computed(() => new Map(categoryRoots.value.map((x) => [x.id, x])))
  function parentName(category: string) {
    const id = categoryMap.value.get(category)?.parentId
    return id ? rootsById.value.get(id)?.name : undefined
  }
  function categorySource(name: string) {
    const item = categoryMap.value.get(name)
    return item?.parentId ? rootsById.value.get(item.parentId) ?? item : item
  }
  // Expand only when picking a parent. Child checkboxes remain independently editable.
  function withChildren(names: string[]) {
    if (!names.length) return []
    const requested = new Set(names)
    return visibleCategories.value.filter((id) => {
      const parent = parentName(id)
      return requested.has(id) || (parent !== undefined && requested.has(parent))
    })
  }

  // Normalize generated HSL colors once per category for the contrast calculation.
  const categoryStyles = computed(() => {
    const categories = categoryMap.value
    const roots = rootsById.value
    const styles = new Map<string, { backgroundColor: string; color: string }>()
    const context = document.createElement('canvas').getContext('2d')!
    return (categoryName?: string) => {
      const name = categoryName?.trim() || '未分类'
      const cached = styles.get(name)
      if (cached) return cached
      const category = categories.get(name)
      const source = category?.parentId ? roots.get(category.parentId) ?? category : category
      const backgroundColor = source?.chartColor || shareColor(source?.name ?? name)
      context.fillStyle = backgroundColor
      const style = { backgroundColor, color: contrastInk(context.fillStyle) }
      styles.set(name, style)
      return style
    }
  })

  function isIncome(category?: string) {
    const key = category?.trim() || ''
    // Legacy records can still refer to the original income category after a rename.
    // An explicitly configured non-income category always takes precedence.
    const source = categorySource(key)
    return source ? !!source.isIncome : key === '收入'
  }
  function isDining(category?: string) {
    const key = category?.trim() || ''
    const source = categorySource(key)
    return source ? !source.isIncome && !!source.isDining : key === '饮食'
  }
  const shares = computed(() => {
    const totals = new Map<string, number>()
    const filters = new Map<string, Set<string>>()
    let cents = 0
    let netCents = 0
    let hasEntries = false
    for (const d of dates.value) {
      if (d.slice(0, 7) !== shareMonth.value) continue
      for (const e of db.value[d].expenses) {
        const name = e.category?.trim() || ''
        const key = parentName(name) ?? (name || '未分类')
        const amount = Math.round(+e.amount * 100)
        hasEntries = true
        netCents -= amount
        if (isIncome(name)) continue
        if (!filters.has(key)) filters.set(key, new Set())
        if (name) filters.get(key)!.add(key)
        filters.get(key)!.add(e.category || '')
        totals.set(key, (totals.get(key) || 0) + amount)
        cents += amount
      }
    }
    // Only positive category balances can occupy a sector. Keep all signed totals.
    const sectorTotal = Array.from(totals.values()).reduce((a, v) => a + Math.max(0, v), 0)
    let offset = 0
    const parts = Array.from(totals)
      .sort((a, b) => b[1] - a[1])
      .map(([name, value]) => {
        const start = offset
        offset += Math.max(0, value)
        const fill = categoryStyles.value(name).backgroundColor
        const percent = value > 0 ? (value / sectorTotal) * 100 : 0
        return {
          name,
          fill,
          amount: value / 100,
          percent: value <= 0 ? '—' : percent < 0.1 ? '<0.1%' : num(Math.round(percent * 10) / 10) + '%',
          filters: Array.from(filters.get(name)!),
          path: value > 0 ? sectorPath(start / sectorTotal, offset / sectorTotal) : ''
        }
      })
    return {
      parts,
      hasNegative: sectorTotal > cents,
      hasEntries,
      net: netCents / 100,
      total: cents / 100,
      sectors: parts.filter((part) => part.path),
      filters: parts.flatMap((part) => part.filters)
    }
  })

  function checkedBounds(bounds?: AxisBounds) {
    return bounds && Number.isFinite(bounds.min) && Number.isFinite(bounds.max) &&
      validAmount(bounds.min) && validAmount(bounds.max) && bounds.min < bounds.max
      ? bounds : undefined
  }

  const axisSpecs = [
    { id: 'balance', title: '合计余额' },
    { id: 'change', title: '本日收支' }
  ] as const
  const chartLimits = computed(() => ({
    balance: settings.value.autoBalance === false
      ? checkedBounds(settings.value.balanceBounds) ?? null : null,
    change: settings.value.autoChange === true
      ? null : checkedBounds(settings.value.changeBounds) ?? defaultBounds
  }))
  function axisSummary(bounds: AxisBounds | null) {
    return bounds ? money(bounds.min) + ' ～ ' + money(bounds.max) : tr('自动调整')
  }

  function axisFields(auto: boolean, bounds?: AxisBounds) {
    return { auto, min: String(bounds?.min ?? ''), max: String(bounds?.max ?? '') }
  }
  const axisDraft = ref({ balance: axisFields(true), change: axisFields(false, defaultBounds) })

  function fillAxis(reset = false) {
    const balance = checkedBounds(settings.value.balanceBounds)
    const change = checkedBounds(settings.value.changeBounds)
    axisDraft.value = {
      balance: axisFields(reset || !chartLimits.value.balance, balance),
      change: axisFields(!reset && !chartLimits.value.change, reset ? defaultBounds : change ?? defaultBounds)
    }
  }

  function openAxis() {
    clearNotice()
    fillAxis()
    dialog.value = 'axis'
  }

  async function saveAxis() {
    if (busy.value) return
    const { balance, change } = axisDraft.value
    const next = { ...settings.value, autoBalance: balance.auto, autoChange: change.auto }
    for (const { id, title } of axisSpecs) {
      const draft = axisDraft.value[id]
      if (draft.auto) continue
      const values = [draft.min.trim(), draft.max.trim()]
      if (!values.every((v) => /^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(v) && validAmount(v)))
        return message('请填写有效的上下限，最多保留两位小数。', title)
      const [min, max] = values.map(Number)
      if (max <= min) return message('上限必须大于下限。', title)
      if (id === 'balance') next.balanceBounds = { min, max }
      else next.changeBounds = { min, max }
    }
    busy.value = true
    try {
      await request('save', 'settings', '', next)
      settings.value = next
      dialog.value = ''
      showNotice(tr('保存成功'))
    } catch (err: any) {
      message(err.message, '保存失败')
    } finally {
      busy.value = false
    }
  }

  const chart = useTrend(
    () =>
      dates.value.map((date) => ({
        date,
        total: balance(db.value[date]),
        change: reconciliation.value[date].change
      })),
    () => today.value,
    (date) => navigate(6, date),
    (month) => {
      shareMonth.value = month
    },
    () => chartLimits.value
  )

  async function openMonth(categories: string[] = [], month = today.value.slice(0, 7)) {
    if (await navigate(2)) {
      filterAccount.value = []
      periods.value[2] = { year: [month.slice(0, 4)], month: [month.slice(5, 7)] }
      filterCategory.value = withChildren(categories)
    }
  }

  const label = (k: Group, id: string) => k === 'accounts' && id === 'cash' ? tr('现金') : settings.value[k].find((x) => x.id === id)?.name || id
  // Each menu ignores its own selection, so additional OR choices stay available.
  const availableFilters = computed(() => {
    const years = new Set<string>(), months = new Set<string>()
    const categories = new Set<string>(), accounts = new Set<string>(), tags = new Set<string>()
    const { year, month } = period.value
    for (const date of dates.value) {
      const y = date.slice(0, 4), m = date.slice(5, 7)
      const matchYear = matchesFilter(year, y), matchMonth = matchesFilter(month, m)
      if (!matchYear && !matchMonth) continue
      const inPeriod = matchYear && matchMonth
      if (tab.value === 2) {
        let matched = false
        for (const entry of db.value[date].expenses) {
          const category = entry.category || '', account = entry.account || ''
          const matchCategory = matchesFilter(filterCategory.value, category)
          const matchAccount = matchesFilter(filterAccount.value, account)
          if (inPeriod && matchAccount) {
            categories.add(category)
            const parent = parentName(category)
            if (parent) categories.add(parent)
          }
          if (inPeriod && matchCategory) accounts.add(account)
          if (matchCategory && matchAccount) matched = true
        }
        if (!matched) continue
      } else if (tab.value === 3) {
        const ids = db.value[date].diary.tags
        if (inPeriod) ids.forEach((id) => tags.add(id))
        if (filterTag.value.length && !ids.some((id) => filterTag.value.includes(id))) continue
      }
      if (matchMonth) years.add(y)
      if (matchYear) months.add(m)
    }
    return { years, months, categories, accounts, tags }
  })

  type FilterOption = { id: string; name: string }
  const visibleCategories = computed(() => {
    if (tab.value !== 2) return []
    const available = availableFilters.value.categories
    return categoryChoices.value.filter((name) => available.has(name))
  })
  watch(visibleCategories, (visible) => {
    if (tab.value !== 2) return
    const kept = filterCategory.value.filter((name) => visible.includes(name))
    if (kept.length !== filterCategory.value.length) filterCategory.value = kept
  })

  function filterMenu(title: string, all: string, selected: string[], choices: FilterOption[], available: Set<string>) {
    const options = choices.filter((item) => available.has(item.id))
    const caption =
      selected.length === 0
        ? tr(all)
        : selected.length === 1
          ? choices.find((x) => x.id === selected[0])?.name ?? selected[0]
          : tr(title) + ' · ' + selected.length
    return { title, all, selected, options, caption }
  }
  const filterMenus = computed(() => {
    const menus = []
    if (tab.value < 1 || tab.value > 4) return menus
    const available = availableFilters.value
    if (tab.value === 2) {
      menus.push(
        filterMenu(
          '类别',
          '全部类别',
          filterCategory.value,
          visibleCategories.value.map((id) => ({ id, name: id || tr('未分类') })),
          available.categories
        )
      )
      menus.push(
        filterMenu(
          '付款账户',
          '全部付款账户',
          filterAccount.value,
          accountChoices.value.map((id) => ({
            id,
            name: id ? label('accounts', id) : tr('未指定账户')
          })),
          available.accounts
        )
      )
    }
    if (tab.value === 3)
      menus.push(filterMenu('日记标签', '全部标签', filterTag.value, filterTags.value, available.tags))
    menus.push(
      filterMenu(
        '年份',
        '全部年份',
        period.value.year,
        years.value.map((id) => ({ id, name: yearText(id) })),
        available.years
      )
    )
    menus.push(
      filterMenu(
        '月份',
        '全部月份',
        period.value.month,
        Array.from({ length: 12 }, (_, i) => ({ id: pad(i + 1), name: monthText(i + 1) })),
        available.months
      )
    )
    return menus
  })
  function clearFilters() {
    closeFilters()
    for (const menu of filterMenus.value) menu.selected.splice(0)
  }

  function toggleFilter(selected: string[], id: string) {
    const i = selected.indexOf(id)
    if (i >= 0) selected.splice(i, 1)
    else if (selected === filterCategory.value) {
      for (const name of withChildren([id])) if (!selected.includes(name)) selected.push(name)
    } else selected.push(id)
  }
  function placeFilter() {
    const panel = document.querySelector<HTMLElement>('details[name="filters"][open] .filter-options')
    if (!panel) return
    // Shift long lists right when they would cross the left margin.
    const edge = panel.parentElement!.getBoundingClientRect().right
    panel.style.right = Math.min(0, edge - panel.offsetWidth - 32) + 'px'
  }
  watch(filterMenus, placeFilter, { flush: 'post' })
  function closeFilters() {
    document
      .querySelectorAll<HTMLDetailsElement>('.filter-menu[open], .column-menu[open]')
      .forEach((el) => (el.open = false))
  }
  onMounted(() => {
    window.addEventListener('resize', placeFilter)
    document.addEventListener(
      'click',
      (e) => {
        if (!(e.target as Element).closest('.filter-menu, .column-menu')) closeFilters()
      },
      true
    )
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeFilters()
      if (tab.value !== 6 || !e.ctrlKey || e.altKey || e.shiftKey || e.metaKey ||
          (e.code !== 'KeyS' && e.key.toLowerCase() !== 's')) return
      e.preventDefault()
      if (e.repeat || e.isComposing || busy.value || dialog.value ||
          document.querySelector('dialog[open], .calendar-panel:popover-open')) return
      void save()
    })
  })

  const entries = (k: Group) =>
    settings.value[k].filter(
      (x) =>
        !x.hidden ||
        (k === 'tags'
          ? form.value.diary.tags.includes(x.id)
          : k === 'accounts'
            ? x.id in form.value.balance || form.value.expenses.some((e) => e.account === x.id)
            : x.id in form.value.other)
    )
  const columns = computed(() => {
    const k = tab.value === 1 ? 'accounts' : 'other'
    return settings.value[k].filter(
      (x) =>
        !x.hidden ||
        filtered.value.some(
          (d) => x.id in (k === 'accounts' ? db.value[d].balance : db.value[d].other)
        )
    )
  })
  // Follow settings order, including archived tags, without reordering stored IDs.
  function selectedDiaryTags(ids: string[]) {
    const remaining = new Set(ids)
    const tags = settings.value.tags.filter(tag => remaining.delete(tag.id))
    for (const id of remaining) tags.push({ id, name: id })
    return tags
  }

  const diaryTagRows = computed(() => {
    const selected = new Set(form.value.diary.tags)
    const tags = entries('tags')
    return [
      { title: '已选标签', selected: true, items: selectedDiaryTags(form.value.diary.tags) },
      { title: '可选标签', selected: false, items: tags.filter(tag => !selected.has(tag.id)) }
    ]
  })

  function tagStyle(id: string) {
    const tag = settings.value.tags.find((x) => x.id === id)
    const hex = tag?.customTagColor
    if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return tint(tag?.color)
    const ink = contrastInk(hex)
    return { '--tag-ink': ink, '--tag-light': hex, '--selected-bg': hex, '--selected-text': ink }
  }

  function contrastInk(hex: string) {
    // Choose a readable foreground even for very pale custom colors.
    const [r, g, b] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
  }

  function expenseStyle(value: number | string) {
    if (typeof value === 'number') return tint(value)
    const ink = contrastInk(value)
    return {
      '--tag-ink': value,
      '--row-bg': value,
      '--row-text': ink,
      '--delete-color': ink === '#fff' ? '#ffbdbd' : '#80001c'
    }
  }

  function settingsItems(k: Group): Item[] {
    if (k !== 'accounts') return active(k)
    return ordered(
      [...active(k), { id: '@adjust', name: '补正' }],
      settings.value.accountOrder
    )
  }

  function accountColumns(items: Item[]) {
    return ordered([...items, { id: '@adjust', name: '补正' }], settings.value.accountOrder)
  }

  function makeColumns(items: Item[]) {
    const cols = [
      { id: '@date', name: '日期' },
      ...accountColumns(items),
      { id: '@total', name: '合计' },
      { id: '@change', name: '本日收支' },
      { id: '@gap', name: '收支差额' }
    ]
    return ordered(cols, settings.value.columnOrder)
  }

  const expenseFields = [
    { id: 'date', name: '日期' },
    { id: 'name', name: '收支项目' },
    { id: 'category', name: '类别' },
    { id: 'account', name: '付款账户' },
    { id: 'amount', name: '金额' },
    { id: '@confirmed', name: '是否确认' }
  ]
  function visibleColumns(all = false) {
    const s = settings.value
    if (tab.value === 2) {
      const fields = all || hasCards.value
        ? expenseFields : expenseFields.filter((a) => a.id !== '@confirmed')
      return ordered(fields, s.expenseColumnOrder)
    }
    if (tab.value === 4)
      return ordered(
        [{ id: '@date', name: '日期' }, ...(all ? s.other : columns.value)],
        s.otherColumnOrder
      )
    return makeColumns(all ? s.accounts : columns.value)
  }
  // Row keys are transient: dragging must not write UI metadata into the diary.
  const rowKeys = new WeakMap<Transaction, string>()
  const expenseRows = computed(() =>
    form.value.expenses.map((entry) => {
      if (!rowKeys.has(entry)) rowKeys.set(entry, crypto.randomUUID())
      return { id: rowKeys.get(entry)!, entry }
    })
  )
  const expenseSort = useSorting(
    () => expenseRows.value,
    async (_, ids) => {
      form.value.expenses = ordered(expenseRows.value, ids).map((row) => row.entry)
    }
  )
  const draftRows = computed(() => expenseSort.display('daily', expenseRows.value))
  const colorTarget = ref<Transaction>()
  const expenseColor = ref('')
  const hexDraft = ref<string | null>(null)
  const hexBlurred = ref(false)
  const invalidHex = computed(() => hexDraft.value !== null && !/^#?[0-9a-f]{6}$/i.test(hexDraft.value.trim()))

  function setPickerColor(value: string, draft: string | null = null) {
    hexDraft.value = draft
    if (dialog.value === 'expenseColor') expenseColor.value = value
    else chartColor.value = value
  }

  const hexInput = computed({
    get: () => hexDraft.value ??
      (dialog.value === 'expenseColor' ? expenseColor.value : chartPreview.value).toUpperCase(),
    set(text: string) {
      hexBlurred.value = false
      hexDraft.value = text
      if (invalidHex.value) return
      const value = '#' + text.trim().replace(/^#/, '').toLowerCase()
      setPickerColor(value, text)
    }
  })

  function finishHexInput() {
    const text = hexDraft.value?.trim()
    if (text) hexDraft.value = (text.startsWith('#') ? text : '#' + text).toUpperCase()
    hexBlurred.value = true
  }

  function editColor(entry: Transaction) {
    hexDraft.value = null
    expenseColor.value = typeof entry.color === 'string'
      ? entry.color
      : entry.color == null ? '#ffffff' : tagColor(entry.color).ink
    colorTarget.value = entry
    dialog.value = 'expenseColor'
  }
  function chooseColor(value?: string) {
    if (colorTarget.value) {
      if (value == null) delete colorTarget.value.color
      else colorTarget.value.color = value
    }
    dialog.value = ''
  }

  const layout = computed<TableLayout>(() =>
    settings.value.tableLayouts?.[tab.value] ?? { widths: {}, hidden: [] }
  )
  const columnOptions = computed(() => visibleColumns())
  const shownColumns = computed(() => {
    const fields = columnOptions.value
    const shown = fields.filter((a) => !layout.value.hidden.includes(a.id))
    return shown.length ? shown : fields.slice(0, 1)
  })
  const tableColumns = computed(() => sort.display('columns', shownColumns.value))
  const columnIds = computed(() => tableColumns.value.map((a) => a.id))
  // Keep one regular field visible even when filtering out all credit cards.
  const requiredColumn = computed(() => {
    const regular = columnIds.value.filter((id) => id !== '@confirmed')
    return regular.length === 1 ? regular[0] : undefined
  })

  async function saveLayout(next: TableLayout) {
    if (busy.value) return
    const s = clone(settings.value)
    s.tableLayouts = { ...s.tableLayouts, [tab.value]: next }
    busy.value = true
    try {
      await request('save', 'settings', '', s)
      settings.value = s
    } catch (err: any) {
      message(err.message, '列设置保存失败')
    } finally {
      busy.value = false
    }
  }

  function toggleColumn(id: string) {
    const hidden = new Set(layout.value.hidden)
    if (columnIds.value.includes(id)) hidden.add(id)
    else hidden.delete(id)
    saveLayout({ ...layout.value, hidden: [...hidden] })
  }

  const tableViewport = ref<HTMLElement | null>(null)
  const bottomScroll = ref<HTMLElement | null>(null)
  watch([tableViewport, bottomScroll], ([viewport, bar], _, cleanup) => {
    if (!viewport || !bar) return
    const table = viewport.querySelector('table')!
    // Horizontal overflow prevents CSS sticky from tracking the document.
    // Move the original header so column sizing, dragging and tooltips stay in sync.
    const head = table.tHead!
    const header = document.querySelector('header')!
    const pinHeader = () => {
      const bounds = table.getBoundingClientRect()
      const top = header.getBoundingClientRect().bottom
      const offset = Math.max(0, Math.min(top - bounds.top, bounds.height - head.offsetHeight))
      head.style.transform = offset ? 'translateY(' + offset + 'px)' : ''
    }
    const track = bar.firstElementChild as HTMLElement
    const syncBar = () => { bar.scrollLeft = viewport.scrollLeft }
    const syncTable = () => { viewport.scrollLeft = bar.scrollLeft }
    const measure = () => {
      bar.style.width = viewport.clientWidth + 'px'
      track.style.width = viewport.scrollWidth + 'px'
      bar.hidden = viewport.scrollWidth <= viewport.clientWidth
      syncBar()
      pinHeader()
    }
    const observer = new ResizeObserver(measure)
    observer.observe(header)
    observer.observe(head)
    observer.observe(document.body)
    window.addEventListener('scroll', pinHeader, { passive: true })
    observer.observe(table)
    observer.observe(viewport)
    viewport.addEventListener('scroll', syncBar)
    bar.addEventListener('scroll', syncTable)
    measure()
    cleanup(() => {
      observer.disconnect()
      window.removeEventListener('scroll', pinHeader)
      viewport.removeEventListener('scroll', syncBar)
      bar.removeEventListener('scroll', syncTable)
    })
  }, { flush: 'post' })

  const previewWidths = ref<Record<string, number> | null>(null)
  const columnWidths = computed(() => {
    const widths = previewWidths.value ?? layout.value.widths
    if (!Object.keys(widths).length) return []
    return columnIds.value.map((id) => widths[id] ?? (id === 'name' ? 260 : 150))
  })
  const tableStyle = computed(() => columnWidths.value.length
    ? { tableLayout: 'fixed', width: columnWidths.value.reduce((a, b) => a + b, 0) + 'px' }
    : {})

  function resizeColumn(event: PointerEvent, id: string) {
    if (busy.value || event.button !== 0 || previewWidths.value) return
    const grip = event.currentTarget as HTMLElement
    const head = grip.closest('th')!
    const row = head.parentElement!
    const widths = { ...layout.value.widths }
    Array.from(row.children).forEach((cell, index) => {
      widths[columnIds.value[index]] = Math.round(cell.getBoundingClientRect().width)
    })
    const start = widths[id]
    const otherWidth = columnIds.value.reduce((sum, key) => sum + widths[key], 0) - start
    const draggable = head.draggable
    head.draggable = false
    grip.setPointerCapture(event.pointerId)
    grip.onpointermove = (move) => {
      const minimum = Math.max(68, tableViewport.value!.clientWidth - otherWidth)
      widths[id] = Math.max(minimum, Math.round(start + move.clientX - event.clientX))
      previewWidths.value = { ...widths }
    }
    grip.onlostpointercapture = async () => {
      head.draggable = draggable
      grip.onpointermove = grip.onlostpointercapture = null
      if (previewWidths.value) await saveLayout({ ...layout.value, widths })
      previewWidths.value = null
    }
  }

  const sort = useSorting(
    (scope) => (scope === 'columns' ? shownColumns.value : settingsItems(scope as Group)),
    async (scope, ids) => {
      if (busy.value) return
      const k = scope as Group
      const s: Settings = clone(settings.value)
      if (scope === 'columns') {
        // Keep hidden historical columns in their original slots.
        let i = 0
        const key =
          tab.value === 2
            ? 'expenseColumnOrder'
            : tab.value === 4
              ? 'otherColumnOrder'
              : 'columnOrder'
        s[key] = visibleColumns(true).map((x) => (ids.includes(x.id) ? ids[i++] : x.id))
      } else {
        s[k] = ordered(s[k], ids)
        if (k === 'accounts') {
          s.accountOrder = ids
          // Keep custom positions of date and totals.
          if (s.columnOrder) {
            const slots = ids.filter((id) => s.columnOrder!.includes(id))
            s.columnOrder = s.columnOrder.map((id) => (ids.includes(id) ? slots.shift()! : id))
          }
        }
      }
      busy.value = true
      try {
        await request('save', 'settings', '', s)
        settings.value = s
      } catch (err: any) {
        message(err.message, '排序保存失败')
      } finally {
        busy.value = false
      }
    }
  )

  const previous = computed(() => db.value[prev(date.value)]?.balance || {})
  // Preview and save resolve empty fields against the same visible placeholders.
  const resolvedBalance = computed(() => {
    const amounts = { ...form.value.balance }
    for (const { id } of entries('accounts')) {
      if (blank(amounts[id])) amounts[id] = previous.value[id]
      if (blank(amounts[id])) delete amounts[id]
    }
    return amounts
  })
  const draftBalance = computed(() => {
    const amounts = resolvedBalance.value
    if (Object.values(amounts).some((v) => typeof v === 'string' && !Number.isFinite(+v))) return null
    return balance({ ...form.value, balance: amounts })
  })
  const previousOther = computed(() =>
    db.value[date.value] ? {} : (db.value[prev(date.value)]?.other ?? {})
  )

  const dirty = computed(() => tab.value === 6 && JSON.stringify(form.value) !== baseline.value)
  const unsaved = computed(() => dirty.value || !!dialog.value)
  watch(unsaved, (v) => bridge.postMessage({ op: 'dirty', value: v ? 'yes' : 'no' }))
  const faces = computed(() =>
    settings.value.notes.filter((x) => !x.hidden || x.id in cash.value)
  )

  const tips = useHelp()
  const cats = useCategories(computed(() => {
    const names = active('categories').map((x) => x.name)
    if (dialog.value === 'edit' && group.value === 'presets') {
      const saved = settings.value.presets.find((p) => p.id === editId.value)?.category
      if (saved && !names.includes(saved)) names.unshift(saved)
    }
    return names
  }))
  function shiftDay(offset: number) {
    const next = prev(date.value, offset)
    if (/^\d{4}-/.test(next) && next >= '2000-01-01' && next <= '2099-12-31') navigate(6, next)
  }
  function appendPreset(p: Item) {
    if (!active('accounts').some((a) => a.id === p.account))
      return message('此预设的付款账户已删除，请先在设定中修改预设。')
    form.value.expenses.push({
      name: p.name,
      category: p.category || '',
      account: p.account!,
      amount: p.amount ?? ''
    })
    dialog.value = ''
  }

  function currentPage() {
    return {
      tab: tab.value,
      section: section.value,
      subpage: subpage.value,
      scroll: window.scrollY
    }
  }
  let editorOrigin = currentPage()
  let lastSavedDate: string | undefined

  async function navigate(n: number, d = local()) {
    if (busy.value) return false
    if (dirty.value && !(await message('离开后将放弃未保存的修改。', '离开记录页？', '放弃修改')))
      return false
    tips.hideHint()
    cats.collapse()
    today.value = local()
    if (n === 6) {
      // Switching dates inside the editor must not replace its original destination.
      if (tab.value !== 6) editorOrigin = currentPage()
      lastSavedDate = undefined
      date.value = d
      const saved = db.value[d]
      const prior = db.value[prev(d)]?.adjustments ?? []
      form.value = saved ? clone(saved) : newDay(adjustmentRows(prior, false))
      baseline.value = JSON.stringify(form.value)
    }
    section.value = null
    subpage.value = ''
    clearNotice()
    tab.value = n
    dialog.value = ''
    window.scrollTo(0, 0)
    return true
  }

  async function switchDate(el: HTMLInputElement) {
    const next = el.value
    el.value = date.value
    if (next && next !== date.value && next >= '2000-01-01' && next <= '2099-12-31')
      await navigate(6, next)
  }

  function addExpense() {
    form.value.expenses.push({
      name: '',
      category: '',
      account: active('accounts')[0]?.id || '',
      amount: ''
    })
  }

  // Match by stable ID. Archived items belong only to their original date.
  function adjustmentRows(saved: Adjustment[], keepArchived: boolean): Adjustment[] {
    const amounts = new Map(saved.map((x) => [x.id, x.amount]))
    const rows = adjustments.value.map(({ id, name }) => ({ id, name, amount: amounts.get(id) ?? 0 }))
    if (keepArchived) {
      const ids = new Set(rows.map((x) => x.id))
      for (const item of saved) if (!ids.has(item.id)) rows.push({ ...item })
    }
    return rows
  }

  function openAdjustments() {
    adjustmentDraft.value = adjustmentRows(form.value.adjustments, true)
    dialog.value = 'adjustments'
  }

  function confirmAdjustments() {
    for (const row of adjustmentDraft.value) {
      if (!blank(row.amount) && !validAmount(row.amount))
        return message(tr('请检查【{0}】的补正金额，最多保留两位小数。', row.name))
    }
    form.value.adjustments = adjustmentDraft.value.map(({ id, name, amount }) => ({
      id, name, amount: Number(amount || 0)
    }))
    dialog.value = ''
  }

  function openCash() {
    cash.value = clone(form.value.balance.cash ?? previous.value.cash ?? {})
    dialog.value = 'cash'
  }

  function confirmCash() {
    const c: Cash = {}
    for (const x of faces.value) {
      const n = Number(cash.value[x.id] || 0)
      if (!Number.isSafeInteger(n) || n < 0 || !Number.isSafeInteger(n * Number(x.id))) {
        return message('数量须为非负整数，且金额不能超出安全范围。')
      }
      if (n) c[x.id] = n
    }
    form.value.balance.cash = c
    dialog.value = ''
  }

  function toggle(id: string) {
    const a = form.value.diary.tags
    const i = a.indexOf(id)
    if (i < 0) a.push(id)
    else a.splice(i, 1)
  }

  const draftTotal = computed(() => {
    try {
      return sum(form.value.expenses.map((e) => (blank(e.amount) ? 0 : expenseAmount(e.amount))))
    } catch {
      return null
    }
  })

  const draftReconciliation = computed(() =>
    reconcile(date.value, draftBalance.value, draftTotal.value)
  )

  function finishAmount(e: Transaction, event?: KeyboardEvent) {
    if (event?.isComposing || blank(e.amount)) return
    try {
      e.amount = expenseAmount(e.amount)
    } catch (err: any) {
      if (event) {
        event.preventDefault()
        event.stopPropagation()
        message(err.message, '请检查金额')
      }
    }
  }

  function balanceText(amount: unknown) {
    return String(amount ?? '').replace(/^[+-]?\d+/, (integer) =>
      integer.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    )
  }

  function beforeBalanceInput(event: InputEvent) {
    const el = event.target as HTMLInputElement
    const pos = el.selectionStart
    if (pos == null || pos !== el.selectionEnd) return
    // Skip the separator so deletion acts on the adjacent digit.
    if (event.inputType === 'deleteContentBackward' && el.value[pos - 1] === ',')
      el.setSelectionRange(pos - 1, pos - 1)
    if (event.inputType === 'deleteContentForward' && el.value[pos] === ',')
      el.setSelectionRange(pos + 1, pos + 1)
  }

  function editBalance(event: InputEvent, id: string) {
    if (event.isComposing) return
    const el = event.target as HTMLInputElement
    const pos = el.selectionStart ?? el.value.length
    const raw = el.value.normalize('NFKC').replaceAll(',', '')
    if (!/^[+-]?\d*\.?\d*$/.test(raw) || raw.length > 32) {
      el.value = balanceText(form.value.balance[id])
      return
    }
    const formatted = balanceText(raw)
    if (el.value !== formatted) {
      let remaining = el.value.slice(0, pos).replaceAll(',', '').length
      let caret = 0
      while (remaining && caret < formatted.length) {
        if (formatted[caret++] !== ',') remaining--
      }
      el.value = formatted
      el.setSelectionRange(caret, caret)
    }
    // Keep unfinished decimals and trailing zeros while typing.
    form.value.balance[id] = String(Number(raw)) === raw ? Number(raw) : raw
  }

  function validAmount(v: any) {
    return (
      !blank(v) &&
      Number.isFinite(+v) &&
      Math.abs(+v) < 1e13 &&
      Math.abs(Math.round(+v * 100) - +v * 100) < 0.0001
    )
  }

  async function save() {
    if (busy.value) return
    const d = date.value,
      r: Day = clone(form.value)
    r.balance = clone(resolvedBalance.value)
    for (const a of entries('accounts')) {
      const v = r.balance[a.id]
      if (blank(v)) continue
      if (a.id !== 'cash' && !validAmount(v)) return message('请检查余额，最多保留两位小数')
      if (a.id !== 'cash') r.balance[a.id] = Number(v)
    }
    for (const x of entries('other')) {
      const id = x.id
      if (blank(r.other[id])) r.other[id] = previousOther.value[id]
      if (blank(r.other[id])) delete r.other[id]
    }
    for (const [index, e] of r.expenses.entries()) {
      if (!e.name.trim() || blank(e.amount) || !e.account)
        return message('请填写收支项目、付款账户及有效金额')
      try {
        e.amount = expenseAmount(e.amount)
      } catch (err: any) {
        return message(tr('第 {0} 笔：{1}', index + 1, err.message), '请检查金额')
      }
    }
    busy.value = true
    try {
      await request('save', d.slice(0, 7), d, r)
      db.value[d] = r
      form.value = clone(r)
      baseline.value = JSON.stringify(r)
    } catch (err: any) {
      message(err.message, '保存失败')
      return
    } finally {
      busy.value = false
    }
    lastSavedDate = d
    showNotice(tr('{0} 的记录已保存', d))
  }

  async function returnFromEditor() {
    const savedDate = lastSavedDate
    const origin = editorOrigin
    if (savedDate && origin.tab === 1) {
      const d = savedDate
      const range = periods.value[1]
      if (!matchesFilter(range.year, d.slice(0, 4))) range.year = [d.slice(0, 4)]
      if (!matchesFilter(range.month, d.slice(5, 7))) range.month = [d.slice(5, 7)]
    }
    if (!(await navigate(origin.tab))) return
    section.value = origin.section
    subpage.value = origin.subpage
    await nextTick()
    if (savedDate && origin.tab === 1)
      document.getElementById('balance-' + savedDate)?.scrollIntoView({ block: 'center' })
    else window.scrollTo(0, origin.scroll)
  }

  let dataFolder = ''
  const noticePath = ref('')
  const noticeText = ref('')
  let noticeTimer: number | undefined
  function clearNotice() {
    window.clearTimeout(noticeTimer)
    noticeText.value = ''
  }
  function showNotice(text: string, path = '') {
    clearNotice()
    noticeText.value = text
    noticePath.value = path
    noticeTimer = window.setTimeout(clearNotice, path ? 4000 : 2000)
  }

  function removeItem(k: Group, item: Item) {
    clearNotice()
    group.value = k
    editId.value = item.id
    return update(true)
  }

  function edit(k: Group, item?: Item, parent?: Item) {
    clearNotice()
    if (k === 'accounts' && item?.id === 'cash') return
    cardSetting.value = !!item?.isCreditCard
    categoryParentId.value = k === 'categories' ? (item?.parentId ?? parent?.id ?? '') : ''
    const source = item ? categorySource(item.name) : parent
    categoryType.value = kindOf(source)
    hexDraft.value = null
    color.value = tagColor(item?.color).id
    chartColor.value = (k === 'tags' ? item?.customTagColor : item?.chartColor) ?? ''
    cats.collapse()
    presetDraft.value = { category: item?.category ?? '' }
    presetAccount.value = item?.account ?? active('accounts')[0]?.id ?? ''
    amount.value = item?.amount ?? ''
    group.value = k
    editId.value = item?.id || ''
    name.value = item?.name || (k === 'notes' ? '纸币' : '')
    face.value = item?.id || ''
    dialog.value = 'edit'
  }

  function saveTagColor(tag: Item) {
    tag.color = color.value
    if (chartColor.value) tag.customTagColor = chartColor.value
    else delete tag.customTagColor
  }

  async function update(remove = false) {
    if (busy.value) return
    let renamedFrom = ''
    const k = group.value,
      s: Settings = clone(settings.value),
      list = s[k],
      old = list.find((x) => x.id === editId.value)
    if (k === 'accounts' && old?.id === 'cash') return
    if (k === 'categories') {
      if (remove && old && parentIds.value.has(old.id))
        return message('请先移动或删除该类别下的子类别。')
      if (!remove && categoryParentId.value && (!selectedParent.value || parentIds.value.has(editId.value)))
        return message('仅支持一级子类别。')
    }
    if (k === 'categories' && old && (remove || categoryParentId.value)) {
      // Preserve classification if a former parent stops being a root.
      for (const item of list) {
        if (item.hidden && item.parentId === old.id) freezeCategory(item)
      }
    }
    if (remove && old) {
      if (
        !(await message(
          k === 'adjustments'
            ? '删除只影响新建记录，已保存的补正保持不变。'
            : '删除后已有记录将保留。',
          tr('删除{0}？', k === 'notes' ? money(old.id) : old.name),
          '确认删除'
        ))
      )
        return
      if (k === 'adjustments') list.splice(list.indexOf(old), 1)
      else {
        if (k === 'categories') freezeCategory(old)
        old.hidden = true
      }
    } else {
      const text = name.value.trim(),
        n = String(face.value)
      if (!text) return message('请输入名称')
      if (k === 'accounts' && ['现金', '补正'].includes(text))
        return message('该名称已用于固定项')
      if (k === 'notes' && !/^[1-9]\d{0,8}$/.test(n))
        return message('面值须为 1 到 999999999 的整数')
      if (
        k !== 'presets' &&
        list.some((x) => !x.hidden && x !== old && (k === 'notes' ? x.id === n : x.name === text))
      )
        return message('该项目已存在')
      if (k === 'presets') {
        if (!blank(amount.value) && !validAmount(amount.value))
          return message('预设金额最多保留两位小数。')
        if (!active('accounts').some((x) => x.id === presetAccount.value))
          return message('请选择有效的付款账户。')
        const preset = {
          id: old?.id ?? crypto.randomUUID(),
          name: text,
          category: presetDraft.value.category.trim(),
          account: presetAccount.value,
          amount: blank(amount.value) ? undefined : Number(amount.value)
        }
        if (old) Object.assign(old, preset)
        else list.push(preset)
      } else if (k === 'notes') {
        if (old) old.hidden = true
        const existing = list.find((x) => x.id === n)
        if (existing) {
          existing.hidden = false
          existing.name = text
        } else list.push({ id: n, name: text })
        if (old && !existing) list.splice(list.indexOf(old), 0, list.pop()!)
      } else if (old) {
        if (k === 'categories') {
          if (old.name !== text) renamedFrom = old.name
          saveCategory(old)
          for (const p of s.presets) if (p.category === old.name) p.category = text
        }
        old.name = text
        if (k === 'accounts') old.isCreditCard = cardSetting.value
        if (k === 'tags') saveTagColor(old)
      } else {
        const previous = list.find((x) => x.hidden && x.name === text)
        const entry: Item = previous ?? { id: crypto.randomUUID(), name: text }
        if (previous) entry.hidden = false
        else list.push(entry)
        if (k === 'tags') saveTagColor(entry)
        if (k === 'categories') saveCategory(entry)
        if (k === 'accounts') entry.isCreditCard = cardSetting.value
        if (k === 'accounts' && !previous) {
          for (const order of [s.accountOrder, s.columnOrder]) {
            if (order)
              order.splice(
                order.indexOf('@adjust') < 0 ? order.length : order.indexOf('@adjust'),
                0,
                entry.id
              )
          }
        }
      }
    }
    busy.value = true
    try {
      if (renamedFrom && old) {
        const next = old.name
        await request('renameCategory', renamedFrom, next, s)
        for (const row of history.value) {
          if (row.category?.trim() === renamedFrom) row.category = next
        }
        filterCategory.value = [...new Set(filterCategory.value.map(x => x === renamedFrom ? next : x))]
      } else {
        await request('save', 'settings', '', s)
      }
      settings.value = s
      dialog.value = ''
      if (tab.value === 5) showNotice(tr(remove ? '删除成功' : '保存成功'))
    } catch (err: any) {
      message(err.message, '保存失败')
    } finally {
      busy.value = false
    }
  }

  const showBackToTop = ref(false)
  function backToTop() {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' })
  }
  onMounted(() => {
    const update = () => { showBackToTop.value = window.scrollY > 0 }
    window.addEventListener('scroll', update, { passive: true })
    update()
  })

  onMounted(async () => {
    ;(window as any).requestDiaryExit = async () => {
      if (busy.value || document.querySelector('dialog[open]')) return
      if (!unsaved.value || (await message('未保存的记录将丢失。', '退出日记？', '放弃并退出')))
        bridge.postMessage({ op: 'exit' })
    }
    try {
      const data = await request('read')
      dataFolder = data.folder
      if (!data.settings) language.value = resolveLanguage(data.systemLanguage || navigator.language)
      settings.value.language = language.value
      if (!data.settings) await request('save', 'settings', '', settings.value)
      else {
        delete data.settings.theme
        settings.value = data.settings
        if (settings.value.language) language.value = resolveLanguage(settings.value.language)
        settings.value.language = language.value
        // Older settings did not have adjustments, and cash could be renamed or hidden.
        settings.value.adjustments ??= []
        settings.value.categories ??= clone(defaults.categories)
        // Initialize legacy settings only. An explicit false must survive reload.
        for (const category of settings.value.categories) {
          if (category.parentId) {
            delete category.isIncome
            delete category.isDining
          } else {
            category.isIncome ??= category.name === '收入'
            category.isDining = !category.isIncome && (category.isDining ?? category.name === '饮食')
          }
        }
        settings.value.presets ??= []
        if (Array.isArray(settings.value.accounts)) {
          const moneyAccount = settings.value.accounts.find((x) => x.id === 'cash')
          if (moneyAccount) Object.assign(moneyAccount, { name: '现金', hidden: false })
          else settings.value.accounts.unshift({ id: 'cash', name: '现金' })
        }
      }
      for (const k of Object.keys(groups) as Group[]) {
        const list = settings.value[k]
        if (
          !Array.isArray(list) ||
          list.some((x) => !x.id || typeof x.name !== 'string') ||
          new Set(list.map((x) => x.id)).size !== list.length
        )
          throw Error('settings.json 中的设置无效')
      }
      if (settings.value.adjustments.some((x) => x.amount != null && !validAmount(x.amount)))
        throw Error('补正金额无效，请检查 settings.json')
      for (const [d, r] of Object.entries(data.records) as [string, Day][]) {
        // Legacy imports lack a snapshot. An explicit empty list must stay empty.
        if (r.adjustments === undefined) {
          r.adjustments = adjustments.value
            .filter((x) => x.amount != null)
            .map(({ id, name, amount }) => ({ id, name, amount: Number(amount) }))
        }
        if (
          !Array.isArray(r.adjustments) ||
          r.adjustments.some((x) => !x || typeof x.id !== 'string' ||
            typeof x.name !== 'string' || !validAmount(x.amount)) ||
          !r.balance ||
          typeof r.balance !== 'object' ||
          Array.isArray(r.balance) ||
          !r.other ||
          typeof r.other !== 'object' ||
          Array.isArray(r.other) ||
          !Array.isArray(r.expenses) ||
          r.expenses.some((x) => !x || !validAmount(x.amount) || typeof x.name !== 'string') ||
          typeof r.diary?.content !== 'string' ||
          !Array.isArray(r.diary.tags)
        )
          throw Error(tr('{0} 记录格式不完整', d))
      }
      db.value = data.records
      ready.value = true
      setInterval(() => (today.value = local()), 60000)
    } catch (err: any) {
      error.value = tr(err.message)
      message(err.message, '无法读取本地数据')
    } finally {
      await nextTick()
      document.documentElement.classList.remove('booting')
      requestAnimationFrame(() => {
        requestAnimationFrame(() => bridge.postMessage({ op: 'painted' }))
      })
    }
  })
  function columnName(column: Item) {
    const fixed = tab.value === 2 || column.id.startsWith('@') ||
      (tab.value === 1 && column.id === 'cash')
    return fixed ? tr(column.name) : column.name
  }

  async function resetData() {
    if (busy.value) return
    busy.value = true
    try {
      const confirmed = await message(
        '将清空全部记录并恢复默认设定。已有备份会保留，未备份的数据将无法找回。',
        '初始化', '确认初始化'
      )
      if (!confirmed) return
      await request('resetData')
      window.location.reload()
    } catch (err: any) {
      await message(err.message, '初始化失败')
    } finally {
      busy.value = false
    }
  }

  const selectedBackups = ref<string[]>([])
  const backupVersions = ref<string[]>([])
  function backupTime(id: string) {
    return id.slice(0, 10) + ' ' + id.slice(11, 19).replaceAll('-', ':') + '.' + id.slice(20, 23)
  }
  async function manageBackup(op: 'backup' | 'versions' | 'restore' | 'deleteVersions' | 'deleteBackup', id = '') {
    if (busy.value) return
    busy.value = true
    try {
      if (op === 'deleteBackup') {
        const ids = backupVersions.value.filter(key => selectedBackups.value.includes(key))
        if (!ids.length) return
        const type = tr(ids[0].includes('_auto_') ? '恢复前自动备份' : '手动备份')
        const prompt = ids.length === 1
          ? tr('确定永久删除 {0} 的{1}吗？此操作无法撤销。', backupTime(ids[0]), type)
          : tr('确定永久删除选中的 {0} 个备份吗？此操作无法撤销。', ids.length)
        if (!await message(prompt, '删除备份', '确认删除')) return
        // The bridge handles one request at a time. Keep failed versions selected.
        const failed: string[] = []
        let reason = ''
        for (const key of ids) {
          try {
            await request('deleteBackup', key)
          } catch (err: any) {
            failed.push(key)
            reason ||= err.message
          }
        }
        selectedBackups.value = failed
        if (failed.length) {
          backupVersions.value = await request('versions')
          await message(tr('已删除 {0} 个备份，{1} 个删除失败。', ids.length - failed.length, failed.length) + ' ' + reason, '删除备份失败')
          return
        }
        dialog.value = ''
        showNotice(tr('已删除 {0} 个备份', ids.length))
      } else if (op === 'restore') {
        const confirmed = await message(
          tr('将用 {0} 的设定和全部记录替换当前数据。恢复前会自动备份当前版本。', backupTime(id)),
          '恢复备份', '确认恢复'
        )
        if (!confirmed) return
        await request('restore', id)
        window.location.reload()
      } else if (op === 'backup') {
        const saved = await request('backup')
        showNotice(tr('备份成功') + ' · ' + backupTime(saved), [dataFolder, 'backup', 'versions', saved].join('\\'))
      } else {
        selectedBackups.value = []
        backupVersions.value = await request('versions')
        dialog.value = op === 'deleteVersions' ? 'deleteVersions' : 'backups'
      }
    } catch (err: any) {
      await message(err.message, op === 'backup' ? '备份失败' : op.startsWith('delete') ? '删除备份失败' : '恢复备份失败')
    } finally {
      busy.value = false
    }
  }

  async function setLanguage(field: HTMLSelectElement) {
    if (busy.value) return
    busy.value = true
    try {
      const next = { ...settings.value, language: resolveLanguage(field.value) }
      await request('save', 'settings', '', next)
      settings.value = next
      language.value = next.language
    } catch (err: any) {
      field.value = language.value
      message(err.message, '语言设置保存失败')
    } finally {
      busy.value = false
    }
  }

  return {
    tr, language, fullDate, weekday, weekdays, monthText, yearText, setLanguage, columnName,
    resetData, selectedBackups, backupVersions, backupTime, manageBackup,
    previousOther,
    subpage,
    settingsPages,
    section,
    sections,
    moreOptions,
    openSetting,
    signed: (n: number) => (n > 0 ? '+' : n < 0 ? '-' : '') + '¥' + num(Math.abs(n)),
    amount,
    adjustmentDraft,
    adjustmentPreview,
    openAdjustments,
    confirmAdjustments,
    dailyAdjustment,
    ...tips,
    ...cats,
    shadeEvents: backdropEvents(() => {
      if (!busy.value) dialog.value = ''
    }),
    ...usePicker(),
    showBackToTop,
    backToTop,
    isIncome,
    removeItem,
    tabs,
    versionLabel: __VERSION_LABEL__,
    licenseText: __GPL_TEXT__,
    showBalanceOverview: false,
    settings,
    db,
    ready,
    error,
    busy,
    noticeText, noticePath,
    axisSpecs, chartLimits, axisSummary, axisDraft, fillAxis, openAxis, saveAxis,
    tab,
    today,
    date,
    form,
    dialog,
    cash,
    ...useExpenseTip(),
    ...sort,
    cardSetting,
    categoryType,
    categoryKinds,
    effectiveKind: computed(() => selectedParent.value ? kindOf(selectedParent.value) : categoryType.value),
    isDining,
    diningCategories,
    requiredColumn,
    confirmExpense,
    tableColumns,
    tableViewport,
    bottomScroll,
    columnOptions,
    columnIds,
    columnWidths,
    tableStyle,
    resizeColumn,
    toggleColumn,
    saveLayout,
    settingsRows(k: Group) {
      const rows = sort.display(k, settingsItems(k))
      return k === 'categories' ? groupCategories(rows) : rows
    },
    categoryParentId,
    parentOptions,
    parentIds,
    selectedParent,
    parentName,
    diaryTagRows,
    selectedDiaryTags,
    tagStyle,
    categoryStyles,
    changeClass,
    shiftDay,
    nextNumber,
    balanceText,
    beforeBalanceInput,
    editBalance,
    draftTotal,
    finishAmount,
    color,
    chartColor,
    chartPreview,
    hexInput,
    invalidHex,
    hexBlurred,
    finishHexInput,
    setPickerColor,
    shareColor,
    chartPalette: Array.from(shareColors.values()),
    expenseStyle,
    expenseColor,
    presetDraft,
    presetAccount,
    appendPreset,
    filterMenus,
    clearFilters,
    toggleFilter,
    placeFilter,
    isRestDay,
    group,
    editId,
    name,
    face,
    period,
    dates,
    years,
    filtered,
    diaryDays,
    expenses,
    latest,
    monthDining,
    monthNet,
    showShare,
    shareMonth,
    shiftShareMonth,
    shares,
    expenseSort,
    draftRows,
    colorTarget,
    editColor,
    chooseColor,
    ...chart,
    reconciliation,
    openMonth,
    active,
    label,
    entries,
    columns,
    previous,
    draftBalance,
    draftReconciliation,
    dirty,
    faces,
    navigate,
    returnFromEditor,
    switchDate,
    addExpense,
    openCash,
    confirmCash,
    toggle,
    save,
    edit,
    update,
    groups,
    pad,
    num,
    money,
    net,
    value,
    totalCash,
    balance,
    blank
  }
}

createApp({ setup, render }).mount('#app')

// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

import { language } from './i18n'
import { computed, ref, watch } from 'vue'

type Sample = { date: string; total: number | null; change: number | null }
const day = 86400000
const time = (date: string) => Date.parse(date + 'T00:00:00Z')
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)

function tickText(v: number) {
  if (language.value === 'en') return v.toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 2 })
  const unit = Math.abs(v) >= 1e8 ? 1e8 : Math.abs(v) >= 1e4 ? 1e4 : 1
  const text = (v / unit).toLocaleString('zh-CN', { maximumFractionDigits: 2 })
  return text + (unit === 1 ? '' : unit === 1e4 ? '万' : language.value === 'ja' ? '億' : '亿')
}

const axisSegments = 5

export type AxisBounds = { min: number; max: number }
export const defaultBounds: AxisBounds = { min: -10000, max: 2500 }

function manualScale({ min, max }: AxisBounds) {
  const span = max - min
  const labels = Array.from({ length: axisSegments + 1 }, (_, i) => {
    const value = i === axisSegments ? min : max - (span * i) / axisSegments
    return value.toLocaleString('zh-CN', { maximumFractionDigits: 4 })
  })
  return {
    labels,
    y: (v: number) => Math.max(0, Math.min(100, ((max - v) / span) * 100))
  }
}

// Balance starts at whole 10,000s. Daily changes can extend below zero.
function roundedBounds(low: number, high: number, padding: number, floor: number) {
  const bottom = Math.max(floor, low - padding)
  const top = high + padding
  let unit = 10000
  while (unit > 1 && top - bottom < axisSegments * unit * 0.6) unit /= 10
  if (floor === 0 && top - bottom < 3) return { bottom, top }
  // Keep sub-unit changes visible when even one unit per interval is too wide.
  if (floor < 0 && high - low < 1) unit = high - low < 0.1 ? 0.01 : 0.1

  // Center the range on the grid. Allow half the usual padding when rounding
  // would otherwise add a full unit to each of the five intervals.
  const first = Math.floor(Math.max(floor, low - padding / 2) / unit)
  const last = Math.ceil((high + padding / 2) / unit)
  const step = Math.max(Math.ceil((last - first) / axisSegments),
    Math.round((top - bottom) / (axisSegments * unit)))
  const width = step * axisSegments
  const start = Math.round(((low + high) / unit - width) / 2)
  const base = Math.max(floor / unit, last - width, Math.min(first, start))
  return { bottom: base * unit, top: (base + width) * unit }
}

export function scale(values: number[], floor = -Infinity) {
  let low = values[0]
  let high = low
  for (const value of values) {
    low = Math.min(low, value)
    high = Math.max(high, value)
  }
  low = Math.max(floor, low)
  high = Math.max(floor, high)
  if (low === high) {
    const pad = Math.max(1, Math.abs(low) * 0.02)
    low -= pad
    high += pad
  }
  const margin = 0.12
  const padding = (high - low) * margin / (1 - 2 * margin)
  const { bottom, top } = roundedBounds(low, high, padding, floor)
  const span = top - bottom
  const ticks = Array.from({ length: axisSegments + 1 }, (_, i) =>
    i === axisSegments ? bottom : top - span * i / axisSegments
  )
  const labels = ticks.map(v => {
    const compact = tickText(v)
    // Do not turn a whole amount such as 12,000 into a fractional 1.2万.
    return floor < 0 && Number.isInteger(v) && compact.includes('.')
      ? v.toLocaleString('zh-CN')
      : compact
  })
  const digits = Math.max(2, Math.ceil(-Math.log10(span / axisSegments)))
  return {
    labels:
      new Set(labels).size === ticks.length
        ? labels
        : ticks.map((v) => v.toLocaleString('zh-CN', { maximumFractionDigits: digits })),
    y: (v: number) => (top - Math.max(bottom, v)) / span * 100
  }
}

// Samples arrive newest first. Look beyond the visible range to find both
// ends of each gap, but never extend the series before or after known balances.
export function trendRows(samples: Sample[], start: string, end: string) {
  const rows: Sample[] = []
  let previous: Sample | undefined
  const first = time(start)
  const last = time(end)
  for (let i = samples.length - 1; i >= 0; i--) {
    const current = samples[i]
    if (current.total == null) continue
    const stamp = time(current.date)
    if (previous && stamp > first) {
      const begin = Math.max(first, time(previous.date) + day)
      const stop = Math.min(last, stamp - day)
      for (let ms = begin; ms <= stop; ms += day) {
        rows.push({ date: iso(ms), total: previous.total, change: null })
      }
    }
    if (stamp > last) break
    if (stamp >= first) rows.push(current)
    previous = current
  }
  return rows
}

// Keep the horizontal scale in calendar days for zoom, drag and click.
export function monthlyTrend(rows: Sample[], start: string, count: number, bounds: AxisBounds | null) {
  const months: {
    month: string; first: string; last: string
    open: number; close: number; high: number; low: number
  }[] = []
  let previous: number | undefined
  for (const { date, total } of rows) {
    if (total == null) continue
    if (date >= start) {
      const month = date.slice(0, 7)
      const last = months.at(-1)
      if (!last || last.month !== month) {
        const open = previous ?? total
        months.push({
          month, first: date, last: date, open, close: total,
          high: Math.max(open, total), low: Math.min(open, total)
        })
      } else {
        last.last = date
        last.close = total
        last.high = Math.max(last.high, total)
        last.low = Math.min(last.low, total)
      }
    }
    previous = total
  }
  if (!months.length) return null
  const left = bounds ? manualScale(bounds) : scale(months.flatMap((m) => [m.low, m.high]), 0)
  const index = (date: string) => (time(date) - time(start)) / day
  const candles = months.map((m) => {
    const first = index(m.first)
    const days = index(m.last) - first + 1
    const a = left.y(m.open)
    const b = left.y(m.close)
    const height = Math.max(0.9, Math.abs(a - b))
    return {
      ...m, x: (first + days / 2) * 100 / count, width: Math.min(6, days * 64 / count),
      highY: left.y(m.high), lowY: left.y(m.low),
      y: Math.max(0, Math.min(100 - height, (a + b - height) / 2)), height,
      change: (Math.round(m.close * 100) - Math.round(m.open * 100)) / 100
    }
  })
  const labels = Array.from({ length: 5 }, (_, i) => {
    const offset = Math.round(i * (count - 1) / 4)
    return { x: (offset + 0.5) * 100 / count, text: iso(time(start) + offset * day).slice(0, 7) }
  })
  return {
    points: undefined, candles, labels, left: left.labels, leftWidth: Math.max(...left.labels.map((s) => s.length)),
    firstIndex: index(months[0].first), lastIndex: index(months.at(-1)!.last)
  }
}

export function useTrend(
  source: () => Sample[],
  today: () => string,
  openDay: (date: string) => void,
  selectExpenseMonth: (month: string) => void,
  bounds: () => { balance: AxisBounds | null; change: AxisBounds | null }
) {
  const samples = computed(source)
  const preset = ref(30)
  const from = ref('')
  const to = ref('')
  const hover = ref('')
  const trendYear = ref('')
  // Count saved dates before missing balances are carried forward.
  const recordedYears = computed(() => {
    const years = new Map<string, { latest: string; days: number }>()
    for (const { date } of samples.value) {
      const year = date.slice(0, 4)
      const entry = years.get(year)
      if (entry) entry.days++
      else years.set(year, { latest: date, days: 1 })
    }
    return years
  })
  const trendYears = computed(() => [...recordedYears.value.keys()])
  const currentYear = computed(() => today().slice(0, 4))
  const range = computed(() => {
    const year = trendYear.value
    const entry = recordedYears.value.get(year)
    if (entry) return [year + '-01-01', year === currentYear.value ? entry.latest : year + '-12-31']
    const last = samples.value[0]?.date || today()
    const first = samples.value.at(-1)?.date || last
    const start =
      preset.value === 0
        ? first
        : iso(Math.max(time('0001-01-01'), time(last) - (preset.value - 1) * day))
    return preset.value < 0 ? [from.value, to.value] : [start, last]
  })
  let wheelBounds: [number, number] | undefined
  const candleOrigin = ref<{
    start: string
    end: string
    preset: number
    year: string
    wheelBounds?: [number, number]
  } | null>(null)

  function returnToCandles() {
    const origin = candleOrigin.value
    if (!origin) return
    from.value = origin.start
    to.value = origin.end
    trendYear.value = origin.year
    preset.value = origin.preset
    wheelBounds = origin.wheelBounds
    // A relative preset may have shifted if a new day was saved meanwhile.
    if (range.value[0] !== origin.start || range.value[1] !== origin.end) {
      trendYear.value = ''
      preset.value = -1
    }
    candleOrigin.value = null
    hover.value = ''
  }

  function selectRange(n: number) {
    // Custom dates keep the previous candle range available.
    if (n !== -1) candleOrigin.value = null
    wheelBounds = undefined
    if (n === -1) [from.value, to.value] = range.value
    trendYear.value = ''
    preset.value = n
  }
  function selectTrendYear(year: string) {
    if (!recordedYears.value.has(year)) return
    selectRange(-1)
    trendYear.value = year
  }
  function changeTrendDate(index: number, date: string) {
    selectRange(-1)
    if (index === 0) from.value = date
    else to.value = date
    if (date && from.value > to.value) from.value = to.value = date
  }
  const trend = computed(() => {
    const [start, end] = range.value
    if (!start || !end || start > end || end > '9999-12-31') return null
    const count = (time(end) - time(start)) / day + 1
    const shortYear = trendYear.value === currentYear.value &&
      (recordedYears.value.get(trendYear.value)?.days ?? 0) < 180
    if (count > 180 && !shortYear) {
      const before = start > '0001-01-01' ? iso(time(start) - day) : start
      return monthlyTrend(trendRows(samples.value, before, end), start, count, bounds().balance)
    }
    const rows = trendRows(samples.value, start, end)
    if (!rows.length) return null
    const limits = bounds()
    const left = limits.balance ? manualScale(limits.balance) : scale(rows.map((r) => r.total!), 0)
    // Include the bar baseline even when all daily changes have the same sign.
    const right = limits.change
      ? manualScale(limits.change)
      : scale([0, ...rows.map((r) => r.change ?? 0)])
    const x = (index: number) => (100 * (index + 0.5)) / count
    const points = rows.map((r) => {
      const index = (time(r.date) - time(start)) / day
      return { ...r, index, x: x(index), y: left.y(r.total!), bar: right.y(r.change ?? 0) }
    })
    const line = points
      .map((p, i) => (points[i - 1]?.index === p.index - 1 ? 'L' : 'M') + p.x + ' ' + p.y)
      .join(' ')
    const size = Math.min(count, 5)
    const labels = Array.from({ length: size }, (_, i) => {
      const index = Math.round((i * (count - 1)) / Math.max(1, size - 1))
      const date = iso(time(start) + index * day)
      return {
        x: x(index),
        text: date.slice(5).replace('-', '/')
      }
    })
    return {
      candles: undefined,
      firstIndex: points[0].index, lastIndex: points.at(-1)!.index,
      points,
      line,
      labels,
      left: left.labels,
      right: right.labels,
      leftWidth: Math.max(...left.labels.map((label) => label.length)),
      rightWidth: Math.max(...right.labels.map((label) => label.length)),
      zero: right.y(0),
      width: Math.min(6, 64 / count)
    }
  })
  watch(trend, () => (hover.value = ''), { flush: 'sync' })
  const focusPoint = computed(() => trend.value?.points?.find((p) => p.date === hover.value))
  function candleAt(date: string) {
    return trend.value?.candles?.find((m) => date >= m.first && date <= m.last)
  }
  const focusMonth = computed(() => candleAt(hover.value))
  function pointerRatio(e: MouseEvent) {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
  }

  const dragging = ref(false)
  let pan:
    | {
        id: number
        x: number
        y: number
        date: string
        width: number
        start: number
        end: number
        minShift: number
        maxShift: number
      }
    | undefined

  function moveRange(start: number, end: number) {
    trendYear.value = ''
    from.value = iso(start)
    to.value = iso(end)
    if (preset.value !== -1) preset.value = -2
  }

  function startPan(e: PointerEvent) {
    if (e.button !== 0 || pan || !trend.value) return
    const plot = e.currentTarget as HTMLElement
    const [start, end] = range.value.map(time)
    const balances = samples.value.filter((s) => s.total != null)
    const earliest = time(balances.at(-1)!.date)
    const latest = time(balances[0].date)
    plot.setPointerCapture(e.pointerId)
    pan = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      date: pointerDate(e),
      width: plot.getBoundingClientRect().width,
      start,
      end,
      minShift: Math.min(0, (earliest - start) / day),
      maxShift: Math.max(0, (latest - end) / day)
    }
    dragging.value = false
  }

  function endPan(e: PointerEvent) {
    if (pan?.id !== e.pointerId) return
    const click =
      e.type === 'pointerup' &&
      e.button === 0 &&
      !dragging.value &&
      Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 4
    const date = pan.date
    pan = undefined
    dragging.value = false
    if (click) {
      hover.value = ''
      if (trend.value?.candles) {
        const candle = candleAt(date)
        if (candle) {
          const [start, end] = range.value
          candleOrigin.value = { start, end, preset: preset.value, year: trendYear.value, wheelBounds }
          selectRange(-1)
          from.value = candle.first
          to.value = candle.last
          selectExpenseMonth(candle.month)
        }
      } else openDay(date)
    }
  }

  function movePointer(e: PointerEvent) {
    if (!pan) return inspect(e)
    if (e.pointerId !== pan.id) return
    if (!(e.buttons & 1)) return endPan(e)
    if (!dragging.value && Math.hypot(e.clientX - pan.x, e.clientY - pan.y) < 4) return
    dragging.value = true
    hover.value = ''
    // Measure from the initial window so reversing direction never accumulates rounding errors.
    const count = (pan.end - pan.start) / day + 1
    const days = Math.round(((pan.x - e.clientX) * count) / pan.width)
    const offset = Math.max(pan.minShift, Math.min(pan.maxShift, days)) * day
    if (time(range.value[0]) !== pan.start + offset) {
      moveRange(pan.start + offset, pan.end + offset)
    }
  }

  function zoom(e: WheelEvent) {
    if (!e.deltaY || !trend.value || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    if (pan) return
    const [start, end] = range.value.map(time)
    const count = (end - start) / day + 1
    const latest = time(samples.value[0].date)
    const earliest = time(samples.value.at(-1)!.date)
    // Allow zooming back to the original window, including its empty margins.
    if (!wheelBounds || preset.value === -1) {
      wheelBounds = [
        Math.max(time('0001-01-01'), Math.min(start, earliest, latest - 89 * day)),
        Math.max(end, latest)
      ]
    }
    const [min, max] = wheelBounds
    const limit = (max - min) / day + 1
    if (e.deltaY < 0 && count <= 7) return
    const next =
      e.deltaY < 0
        ? Math.max(7, Math.floor(count * 0.8))
        : Math.min(limit, Math.max(7, Math.ceil(count * 1.25)))
    if (next === count) return

    // Preserve the day under the pointer. In an empty margin use the nearest plotted date.
    const ratio = pointerRatio(e)
    const slot = (days: number) => Math.min(days - 1, Math.floor(ratio * days))
    const { firstIndex, lastIndex } = trend.value
    const index = Math.max(firstIndex, Math.min(lastIndex, slot(count)))
    const anchor = start + index * day
    const first = Math.max(min, Math.min(anchor - slot(next) * day, max - (next - 1) * day))
    moveRange(first, first + (next - 1) * day)
    hover.value = iso(anchor)
  }

  function pointerDate(e: PointerEvent) {
    const [start, end] = range.value.map(time)
    const count = (end - start) / day + 1
    const index = Math.min(count - 1, Math.floor(pointerRatio(e) * count))
    return iso(start + index * day)
  }

  function inspect(e: PointerEvent) {
    hover.value = pointerDate(e)
  }
  return {
    trend,
    range,
    preset,
    trendYear,
    trendYears,
    selectTrendYear,
    changeTrendDate,
    selectRange,
    candleOrigin,
    returnToCandles,
    hover,
    focusPoint,
    focusMonth,
    movePointer,
    startPan,
    endPan,
    dragging,
    zoom
  }
}

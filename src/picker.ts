// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

import { monthText } from './i18n'
import { computed, nextTick, onMounted, ref } from 'vue'

const pad = (n: number) => String(n).padStart(2, '0')
const yearOf = (index: number) => Math.floor(index / 12) + 1
const monthKey = (index: number) => String(yearOf(index)).padStart(4, '0') + '-' + pad(index % 12 + 1)
const indexOf = (value: string) => (Number(value.slice(0, 4)) - 1) * 12 + Number(value.slice(5, 7)) - 1

export function usePicker() {
  const panel = ref<HTMLElement>()
  const cursor = ref(0)
  const monthly = ref(false)
  const selected = ref('')
  const min = ref('')
  const max = ref('')
  let anchor: HTMLInputElement | null = null
  const year = computed(() => yearOf(cursor.value))
  const month = computed(() => cursor.value % 12 + 1)
  const first = computed(() => indexOf(min.value))
  const last = computed(() => indexOf(max.value))
  const today = ref('')
  const cells = computed(() => {
    if (monthly.value) {
      return Array.from({ length: 12 }, (_, i) => ({
        value: monthKey((year.value - 1) * 12 + i), label: monthText(i + 1, true), style: {}
      }))
    }
    const key = monthKey(cursor.value)
    const date = new Date(key + '-01T00:00:00Z')
    const offset = date.getUTCDay()
    date.setUTCMonth(date.getUTCMonth() + 1, 0)
    return Array.from({ length: date.getUTCDate() }, (_, i) => ({
      value: key + '-' + pad(i + 1), label: String(i + 1),
      style: i === 0 ? { gridColumnStart: offset + 1 } : {}
    }))
  })

  // Keep the requested month when a boundary year temporarily restricts it.
  let preferredMonth = 0
  function move(index: number, rememberMonth = true) {
    cursor.value = Math.min(last.value, Math.max(first.value, index))
    if (rememberMonth) preferredMonth = cursor.value % 12
  }
  const years = computed(() => {
    if (!min.value || !max.value) return []
    const start = yearOf(first.value)
    return Array.from({ length: yearOf(last.value) - start + 1 }, (_, i) => start + i)
  })
  type Part = 'year' | 'month'
  const expanded = ref<Part | null>(null)
  const highlight = ref(0)
  const months = Array.from({ length: 12 }, (_, i) => i + 1)
  const menus = computed(() => {
    const list = [{ key: 'year', label: '年份', value: year.value, options: years.value }]
    if (!monthly.value) list.push({ key: 'month', label: '月份', value: month.value, options: months })
    return list
  })
  function closeMenu() {
    expanded.value = null
  }
  async function revealOption() {
    await nextTick()
    const option = panel.value?.querySelector<HTMLElement>('.calendar-list .highlight')
    const list = option?.parentElement
    if (option && list) list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2
  }
  function toggleMenu(part: Part) {
    if (expanded.value === part) return closeMenu()
    highlight.value = part === 'year' ? year.value : month.value
    expanded.value = part
    revealOption()
  }
  function selectOption(value: number) {
    if (expanded.value === 'year') move((value - 1) * 12 + preferredMonth, false)
    else if (expanded.value === 'month') move((year.value - 1) * 12 + value - 1)
    closeMenu()
  }
  function menuKey(event: KeyboardEvent, part: Part) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (expanded.value !== part) toggleMenu(part)
      const options = part === 'year' ? years.value : months
      const next = highlight.value + (event.key === 'ArrowDown' ? 1 : -1)
      highlight.value = Math.max(options[0], Math.min(options[options.length - 1], next))
      revealOption()
    } else if (expanded.value === part && ['Escape', 'Enter', ' '].includes(event.key)) {
      event.preventDefault()
      if (event.key === 'Escape') closeMenu()
      else selectOption(highlight.value)
    }
  }
  function position() {
    const box = panel.value
    if (!box || !anchor || !box.matches(':popover-open')) return
    if (!anchor.isConnected) return box.hidePopover()
    const rect = (anchor.closest('.record-date') ?? anchor).getBoundingClientRect()
    const top = rect.bottom + 6
    const viewport = document.documentElement.getBoundingClientRect()
    const center = rect.left + rect.width / 2 - viewport.left
    // Leave room for the shadow and keep the field centered whenever possible.
    const available = viewport.width - box.offsetWidth
    const inset = Math.max(0, Math.min(26, available / 2))
    const left = Math.max(inset, Math.min(center - box.offsetWidth / 2, available - inset))
    box.classList.toggle('near-edge', Math.min(left, available - left) < 40)
    box.style.left = left + 'px'
    box.style.top = top + 'px'
    box.style.maxHeight = Math.max(0, innerHeight - top - 8) + 'px'
  }
  async function open(event: Event) {
    const target = event.currentTarget as HTMLElement
    const field = target instanceof HTMLInputElement ? target : target.querySelector('input')
    if (!field) return
    closeMenu()
    anchor = field
    monthly.value = field.type === 'month'
    min.value = field.min
    max.value = field.max
    selected.value = field.value
    const now = new Date()
    today.value = monthKey((now.getFullYear() - 1) * 12 + now.getMonth()) +
      (monthly.value ? '' : '-' + pad(now.getDate()))
    move(indexOf(selected.value || today.value))
    await nextTick()
    const box = panel.value!
    box.showPopover()
    position()
    box.scrollTop = 0
  }
  function choose(value: string) {
    if (!anchor || value < min.value || value > max.value) return
    const field = anchor
    panel.value?.hidePopover()
    field.value = value
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.dispatchEvent(new Event('change', { bubbles: true }))
  }
  onMounted(() => {
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position)
  })
  return { panel, picker: computed(() => ({
    year: year.value, month: month.value, monthly: monthly.value, cells: cells.value,
    selected: selected.value, today: today.value, min: min.value, max: max.value,
    back: monthly.value ? year.value > yearOf(first.value) : cursor.value > first.value,
    forward: monthly.value ? year.value < yearOf(last.value) : cursor.value < last.value,
    step: (dir: number) => move(cursor.value + dir * (monthly.value ? 12 : 1)),
    menus: menus.value, expanded: expanded.value, highlight: highlight.value,
    toggleMenu, closeMenu, menuKey, selectOption, choose, open
  })) }
}

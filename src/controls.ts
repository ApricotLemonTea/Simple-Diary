// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

import { ref, onMounted } from 'vue'

export function changeClass(n: number | null) {
  if (n == null) return ''
  if (n > 0) return 'gain'
  if (n <= -10000) return 'loss4'
  if (n <= -7500) return 'loss3'
  if (n <= -5000) return 'loss2'
  if (n <= -2500) return 'loss1'
  if (n < 0) return 'loss0'
  return ''
}

// Keep the persisted IDs of the surviving colors, including brown (13).
export const palette = [
  { id: 4, name: '红色', ink: '#b52232', light: '#ffdbdc' },
  { id: 5, name: '橙色', ink: '#aa4900', light: '#ffe3c4' },
  { id: 6, name: '金色', ink: '#806000', light: '#fff2ac' },
  { id: 7, name: '草绿', ink: '#427415', light: '#e1f5c6' },
  { id: 0, name: '青绿', ink: '#007567', light: '#ccf4eb' },
  { id: 1, name: '蓝色', ink: '#185aaa', light: '#daebff' },
  { id: 2, name: '紫色', ink: '#7041ad', light: '#ebdeff' },
  { id: 3, name: '粉色', ink: '#ab226e', light: '#ffdcf1' },
  { id: 13, name: '栗棕', ink: '#713f27', light: '#efdaca' },
  { id: 9, name: '灰色', ink: '#485460', light: '#e5e9ee' }
]

// Resolve old selections when reading, without rewriting the user's settings.
const mergedColors: Record<number, number> = {
  8: 1, 10: 0, 11: 1, 12: 7, 14: 3, 15: 2, 16: 1, 17: 13, 18: 0, 19: 9
}

export function tagColor(id = 0) {
  const current = mergedColors[id] ?? id
  return palette.find(c => c.id === current) ?? palette.find(c => c.id === 0)!
}

export function tint(id = 0) {
  const { ink, light } = tagColor(id)
  return { '--tag-ink': ink, '--tag-light': light }
}

export function nextNumber(event: KeyboardEvent) {
  const el = event.target
  if (
    event.isComposing ||
    !(el instanceof HTMLInputElement) ||
    !el.matches('input[type=number],input[inputmode=decimal]')
  )
    return
  const scope = el.closest('.editor,.modal')
  if (!scope) return
  event.preventDefault()
  const fields = Array.from(
    scope.querySelectorAll<HTMLInputElement>('input[type=number],input[inputmode=decimal]')
  ).filter((x) => !x.disabled && x.getClientRects().length)
  const next = fields[fields.indexOf(el) + 1]
  if (next) {
    next.focus()
    next.select()
  }
}

export function useExpenseTip() {
  const expenseTip = ref<HTMLElement | null>(null)

  function hideExpenseTip() {
    if (expenseTip.value) expenseTip.value.hidden = true
  }

  function showExpenseTip(event: MouseEvent, name: string) {
    const tip = expenseTip.value
    if (!tip || !name) return
    tip.textContent = name
    tip.hidden = false
    const row = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const viewport = document.documentElement.getBoundingClientRect()
    const x = event.clientX - viewport.left + 12
    const above = row.top - tip.offsetHeight - 6
    const y = above >= 8 || row.top > innerHeight - row.bottom ? above : row.bottom + 6
    tip.style.left = Math.max(8, Math.min(x, viewport.width - tip.offsetWidth - 8)) + 'px'
    tip.style.top = Math.max(8, Math.min(y, innerHeight - tip.offsetHeight - 8)) + 'px'
  }

  onMounted(() => {
    window.addEventListener('scroll', hideExpenseTip, true)
    window.addEventListener('resize', hideExpenseTip)
    window.addEventListener('blur', hideExpenseTip)
    document.addEventListener('pointerdown', hideExpenseTip, true)
    document.addEventListener('keydown', hideExpenseTip)
  })
  return { expenseTip, showExpenseTip, hideExpenseTip }
}

export function ordered<T extends { id: string }>(items: T[], order: string[] = []) {
  const rank = new Map(order.map((id, i) => [id, i]))
  return items.slice().sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity))
}

export function useSorting(
  items: (group: string) => { id: string }[],
  save: (group: string, ids: string[]) => Promise<void>
) {
  const scope = ref('')
  const source = ref('')
  const preview = ref<string[]>([])
  let original: string[] = []
  let saving = false

  function display<T extends { id: string }>(group: string, rows: T[]) {
    return scope.value === group ? ordered(rows, preview.value) : rows
  }

  function startDrag(e: DragEvent, group: string, id: string) {
    if (saving) return e.preventDefault()
    original = items(group).map((x) => x.id)
    preview.value = original
    source.value = id
    scope.value = group
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move'
      e.dataTransfer.setData('text/plain', id)
    }
  }

  function dragOver(e: DragEvent, group: string, id: string) {
    if (scope.value !== group || saving) return
    e.preventDefault()
    if (id === source.value) return
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const after =
      group === 'columns'
        ? e.clientX >= rect.left + rect.width / 2
        : e.clientY >= rect.top + rect.height / 2
    const ids = preview.value.filter((x) => x !== source.value)
    const at = ids.indexOf(id)
    if (at < 0) return
    ids.splice(at + Number(after), 0, source.value)
    if (preview.value.indexOf(source.value) !== at + Number(after)) preview.value = ids
  }

  function dragEnd() {
    if (saving) return
    source.value = scope.value = ''
    preview.value = []
  }

  async function drop(e: DragEvent, group: string) {
    e.preventDefault()
    if (scope.value !== group || saving) return
    // Commit the rendered order without recalculating from the displaced drop target.
    saving = true
    try {
      if (preview.value.some((id, i) => id !== original[i])) await save(group, preview.value)
    } finally {
      saving = false
      dragEnd()
    }
  }

  function dragClass(group: string, id: string) {
    return { dragging: scope.value === group && source.value === id }
  }
  return { startDrag, dragOver, dragEnd, drop, dragClass, display }
}

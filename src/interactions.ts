// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

import { tr } from './i18n'
import { computed, ref, nextTick, onMounted } from 'vue'

// Require both the press and the release outside, so text selection can end on the shade.
export function backdropEvents(cancel: () => void) {
  let pressedOutside = false
  function outside(event: MouseEvent) {
    const layer = event.currentTarget
    if (event.target !== layer) return false
    // Backdrop and padding clicks both target the native dialog. Keep padding clicks inside.
    if (!(layer instanceof HTMLDialogElement)) return true
    const { left, right, top, bottom } = layer.getBoundingClientRect()
    return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
  }
  return {
    pointerdown(event: PointerEvent) {
      pressedOutside = event.button === 0 && outside(event)
    },
    click(event: MouseEvent) {
      const dismiss = pressedOutside && outside(event)
      pressedOutside = false
      if (dismiss) cancel()
    }
  }
}

// A native modal blocks focus and pointer input outside the dialog, including
// when the user is already editing cash counts or a setting.

export function message(text: string, title = '请检查输入', action = ''): Promise<boolean> {
  const box = document.createElement('dialog')
  box.className = 'prompt'
  async function close(result: 'yes' | 'no') {
    if (!box.open || box.classList.contains('closing')) return
    box.classList.add('closing')
    await Promise.allSettled(box.getAnimations().map((animation) => animation.finished))
    box.close(result)
  }
  box.oncancel = (event) => {
    event.preventDefault()
    void close('no')
  }
  const backdrop = backdropEvents(() => close('no'))
  box.addEventListener('pointerdown', backdrop.pointerdown)
  box.addEventListener('click', backdrop.click)
  box.setAttribute('aria-labelledby', 'prompt-title')
  box.setAttribute('aria-describedby', 'prompt-body')
  const heading = document.createElement('h2')
  heading.id = 'prompt-title'
  heading.textContent = tr(title)
  const body = document.createElement('p')
  body.id = 'prompt-body'
  body.textContent = tr(text)
  const controls = document.createElement('div')
  const accept = document.createElement('button')
  accept.className = 'primary'
  if ((title === '删除备份' && action === '确认删除') || action === '确认初始化')
    accept.classList.add('backup-danger')
  accept.textContent = tr(action || '知道了')
  accept.onclick = () => close('yes')
  if (action) {
    const cancel = document.createElement('button')
    cancel.textContent = tr('取消')
    cancel.onclick = () => close('no')
    controls.append(cancel)
  }
  controls.append(accept)
  box.append(heading, body, controls)
  document.body.append(box)
  return new Promise((resolve) => {
    box.onclose = () => {
      box.remove()
      resolve(box.returnValue === 'yes')
    }
    box.showModal()
  })
}

export function useHelp() {
  const help = [
    {
      title: '本日收支',
      lines: ['本日总余额 − 前一自然日总余额。', '前一天没有余额时按 0 计算。']
    },
    {
      title: '收支差额',
      lines: [
        '本日收支 + 本日明细合计（支出为正，收入为负）。',
        '大于 0：余额高于预期，可能漏记收入或多记支出。',
        '小于 0：余额低于预期，可能漏记支出或多记收入。',
        '等于 0：余额变动与明细相符。'
      ]
    }
  ]
  const hint = ref(-1)
  const position = ref<Record<string, string>>({})
  let anchor: HTMLElement | null = null

  function hideHint() {
    hint.value = -1
    anchor = null
  }

  async function showHint(event: Event, id: number) {
    anchor = event.currentTarget as HTMLElement
    hint.value = id
    await nextTick()
    placeHint()
  }

  function placeHint() {
    const popup = document.getElementById('balance-tip')
    if (!popup || !anchor) return
    const viewport = document.documentElement.getBoundingClientRect()
    const a = anchor.getBoundingClientRect(),
      x = a.left + a.width / 2 - viewport.left
    const left = Math.max(
      10,
      Math.min(x - 18, viewport.width - popup.offsetWidth - 10)
    )
    const above = a.top > popup.offsetHeight + 16
    position.value = {
      left: left + 'px',
      top: (above ? a.top - popup.offsetHeight - 10 : a.bottom + 10) + 'px',
      '--arrow': Math.min(popup.offsetWidth - 16, Math.max(12, x - left)) + 'px',
      '--edge': above ? '100%' : '0%'
    }
  }

  onMounted(() => {
    window.addEventListener('resize', placeHint)
    window.addEventListener('scroll', placeHint, true)
  })
  return { help, hint, position, showHint, hideHint }
}

export function useCategories(choices: import('vue').ComputedRef<string[]>) {
  const categoryOptions = computed(() => [...choices.value, ''])
  const opened = ref(-1),
    cursor = ref(-1),
    above = ref(false)

  function positionChoices() {
    const list = document.querySelector<HTMLElement>('.category .choices')
    if (!list) return
    const rect = list.parentElement!.getBoundingClientRect()
    const anchor = rect.left
    const below = innerHeight - rect.bottom - 12
    const aboveSpace = rect.top - 12
    const fullHeight = list.scrollHeight + 2
    above.value = below < fullHeight && aboveSpace > below
    list.style.setProperty('--choice-space', Math.max(0, above.value ? aboveSpace : below) + 'px')
    const rightLimit = document.documentElement.clientWidth - 16
    list.style.left = Math.min(0, rightLimit - anchor - list.offsetWidth) + 'px'
    return list
  }
  onMounted(() => window.addEventListener('resize', positionChoices))

  function expand(i: number, el: HTMLInputElement) {
    above.value = false
    opened.value = i
    cursor.value = categoryOptions.value.indexOf(el.value)
    nextTick(() => {
      const list = positionChoices()
      const option = list?.querySelector<HTMLElement>('.highlight')
      if (list && option && el.value) {
        // Scroll only the menu, leaving the page and any enclosing modal in place.
        list.scrollTop = option.offsetTop - (list.clientHeight - option.offsetHeight) / 2
      }
    })
  }

  function collapse() {
    opened.value = -1
    cursor.value = -1
  }

  function choose(row: { category: string }, v: string) {
    row.category = v
    collapse()
  }

  function keys(e: KeyboardEvent, i: number, row: { category: string }) {
    if (e.isComposing) return
    if (e.key === 'Escape') {
      collapse()
      return
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (opened.value !== i) return expand(i, e.target as HTMLInputElement)
      if (cursor.value >= 0) choose(row, categoryOptions.value[cursor.value])
      else collapse()
      return
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    if (opened.value !== i) expand(i, e.target as HTMLInputElement)
    const n = categoryOptions.value.length
    cursor.value =
      e.key === 'ArrowDown'
        ? (cursor.value + 1) % n
        : cursor.value < 0
          ? n - 1
          : (cursor.value + n - 1) % n
    nextTick(() =>
      document.querySelector('.choices .highlight')?.scrollIntoView({ block: 'nearest' })
    )
  }

  return { choices, opened, cursor, above, categoryOptions, expand, collapse, choose, keys }
}

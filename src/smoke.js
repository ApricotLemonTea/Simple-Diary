// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

// 固定测试时钟，确保跨年及本月统计用例可重复。
const RealDate = Date
window.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : ['2026-01-01T12:00:00']))
  }
}
;(async () => {
  const delay = async () => {
    await new Promise((r) => setTimeout(r, 80))
    const closing = document.querySelector('.modal-fade-leave-active, .prompt.closing')
    if (closing) {
      await Promise.allSettled(closing.getAnimations().map(a => a.finished))
      await new Promise((r) => setTimeout(r, 35))
    }
  }
  const modalMotion = new Set()
  document.addEventListener('animationstart', e => {
    if (e.animationName.startsWith('dialog-')) {
      modalMotion.add((e.target.matches('.prompt') ? 'prompt' : 'modal') + e.animationName)
    }
  })
  const q = (s) => document.querySelector(s),
    all = (s) => Array.from(document.querySelectorAll(s))

  async function wait(fn) {
    for (let i = 0; i < 80; i++) {
      if (fn()) return
      await delay()
    }
    throw Error(document.body.innerText.slice(0, 160))
  }

  function assert(ok, key) {
    if (!ok) throw Error(key)
  }

  function checkModalScroll(selector) {
    const modal = q('.list-modal')
    const list = modal.querySelector('.modal-list')
    const extras = Array.from({ length: 30 }, () => list.querySelector(selector).cloneNode(true))
    list.append(...extras)
    const bounds = modal.getBoundingClientRect()
    const header = modal.querySelector('h2')
    const footer = modal.querySelector('footer')
    const top = header.getBoundingClientRect().top
    const bottom = footer.getBoundingClientRect().bottom
    list.scrollTop = list.scrollHeight
    const area = list.getBoundingClientRect()
    assert(list.scrollTop > 0 && area.right < bounds.right &&
      area.top > bounds.top + 13 && area.bottom < bounds.bottom - 13 &&
      header.getBoundingClientRect().top === top && footer.getBoundingClientRect().bottom === bottom &&
      bottom <= bounds.bottom, 'scroll inside rounded modal: ' + selector)
    extras.forEach(el => el.remove())
    list.scrollTop = 0
  }

  async function checkPicker(selector) {
    const field = q(selector)
    const rect = (field.closest('.record-date') ?? field).getBoundingClientRect()
    const hitRect = field.getBoundingClientRect()
    assert(field.title === (field.type === 'month' ? '选择月份' : '选择日期'), 'picker title')
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    field.dispatchEvent(press)
    assert(press.defaultPrevented, 'picker suppresses year selection')
    field.click()
    await delay()
    const panel = q('.calendar-panel:popover-open')
    const bounds = panel.getBoundingClientRect()
    const viewport = document.documentElement.getBoundingClientRect()
    const inset = Math.min(26, (viewport.width - bounds.width) / 2)
    const left = Math.max(viewport.left + inset,
      Math.min(rect.left + (rect.width - bounds.width) / 2, viewport.right - bounds.width - inset))
    assert(Math.abs(bounds.top - rect.bottom - 6) < 2 && Math.abs(bounds.left - left) < 2,
      'picker below and centered ' + selector + JSON.stringify([bounds.left,left,bounds.top,rect.bottom,document.documentElement.getBoundingClientRect().left,panel.style.cssText]))
    assert(!!panel.querySelector('.months') === (field.type === 'month'), 'picker mode')
    const current = Number(field.value.slice(0, 4))
    const first = Number(field.min.slice(0, 4)), last = Number(field.max.slice(0, 4))
    assert(first === 2000 && last === 2099, 'year bounds')
    for (const year of [current > first ? first : last, current]) {
      panel.querySelector('.year-trigger').click()
      await delay()
      const list = panel.querySelector('.year-list')
      const options = list.querySelectorAll('[role=option]')
      assert(options.length === last - first + 1 && getComputedStyle(list).scrollbarWidth === 'none',
        'scrollable year list without scrollbar')
      const option = options[year - first]
      assert(Number(option.innerText) === year, 'year option')
      option.click()
      await delay()
      assert(!panel.querySelector('.year-list') &&
        panel.querySelector('.calendar-grid button').getAttribute('aria-label').startsWith(year + '-'),
        'year selection updates calendar')
    }
    if (field.type === 'date') {
      const month = Number(field.value.slice(5, 7))
      for (const target of [month === 1 ? 12 : 1, month]) {
        panel.querySelector('.month-trigger').click()
        await delay()
        const list = panel.querySelector('.month-list')
        assert(list.children.length === 12 && list.scrollHeight > list.clientHeight &&
          getComputedStyle(list).scrollbarWidth === 'none', 'scrollable month dropdown')
        list.children[target - 1].click()
        await delay()
        const firstDay = panel.querySelector('.calendar-grid button').getAttribute('aria-label')
        assert(firstDay === current + '-' + String(target).padStart(2,'0') + '-01', 'month changes within year')
      }
    }
    panel.querySelector('.calendar-grid button[aria-pressed=true]').click()
    await delay()
    assert(!panel.matches(':popover-open'), 'picker dismissed')
    assert(
      getComputedStyle(field).cursor === 'pointer' &&
        [0.05, 0.5, 0.95].every(
          (fraction) =>
            document.elementFromPoint(
              hitRect.left + hitRect.width * fraction,
              rect.top + rect.height / 2
            ) === field
        ),
      'picker hit area ' + selector
    )
  }

  async function input(el, val) {
    el.value = val
    el.dispatchEvent(
      new Event(el.type === 'date' || el.tagName === 'SELECT' ? 'change' : 'input', {
        bubbles: true
      })
    )
    await delay()
  }

  const longCategory = '跨地区交通出行及住宿费用'.repeat(3)
  function checkChoiceWidth() {
    const list = q('.choices')
    const long = all('.choices .category-badge').find(el => el.innerText === longCategory)
    const box = list.getBoundingClientRect()
    assert(long && long.scrollWidth <= long.clientWidth && long.offsetHeight < 30 &&
      box.left >= 0 && box.right <= innerWidth && list.scrollWidth <= list.clientWidth + 1,
      'long category fits in one line without clipping')
  }
  async function selectCategory(field, name) {
    assert(field.readOnly && getComputedStyle(field).cursor === 'pointer', 'selection-only category')
    field.click()
    await delay()
    const badge = all('.choices .category-badge').find(el => el.innerText === name)
    assert(badge, 'category available: ' + name)
    if (name === '医疗') checkChoiceWidth()
    const optionWidth = badge.getBoundingClientRect().width
    badge.click()
    await delay()
    const selected = field.parentElement.querySelector('.category-badge')
    assert(selected.innerText === name && selected.getBoundingClientRect().width === optionWidth,
      'category badge width after selection: ' + name)
  }

  const menu = (title) => q('[data-filter="' + title + '"]')
  const selected = (title) =>
    Array.from(menu(title).querySelectorAll('input:checked'))
      .map((el) => el.value)
      .join(',')
  async function choose(title, ...values) {
    const panel = menu(title)
    if (!panel.open) panel.querySelector('summary').click()
    panel.querySelector('button').click()
    await delay()
    const list = panel.querySelector('.filter-options')
    assert(list.scrollWidth <= list.clientWidth, 'no horizontal scrolling: ' + title)
    for (const value of values) {
      Array.from(panel.querySelectorAll('input'))
        .find((el) => el.value === value)
        .click()
      await delay()
    }
    panel.querySelector('summary').click()
  }

  async function click(t) {
    let b = all('button').find((b) => b.innerText.includes(t))
    assert(b, t)
    b.click()
    await delay()
  }

  const noticeMotion = new Set()
  document.addEventListener('transitionrun', (event) => {
    if (event.propertyName !== 'transform' || !event.target.matches('.bottom-notice span')) return
    for (const phase of ['enter', 'leave']) {
      if (event.target.classList.contains('notice-slide-' + phase + '-active')) noticeMotion.add(phase)
    }
  })

  function pressSave(target, repeat = false) {
    const key = new KeyboardEvent('keydown', {
      key: 's', code: 'KeyS', ctrlKey: true, repeat, bubbles: true, cancelable: true
    })
    target.dispatchEvent(key)
    return key.defaultPrevented
  }

  let checkedRepeatedSave = false
  async function saveAndReturn() {
    const date = q('.record-date input').value
    if (!checkedRepeatedSave) {
      const main = q('main')
      main.style.minHeight = '180vh'
      scrollTo(0, 240)
      await wait(() => q('.floating-actions .save-record'))
      const y = scrollY
      q('.floating-actions .save-record').click()
      await checkNotice(date + ' 的记录已保存')
      assert(scrollY === y, 'floating save preserves scroll position')
      main.style.minHeight = ''
    } else await click('保存记录')
    await checkNotice(date + ' 的记录已保存')
    if (!checkedRepeatedSave) {
      await wait(() => !q('.bottom-notice span'))
      const diary = q('.editor .diary-content')
      diary.focus()
      pressSave(diary, true)
      await delay()
      assert(!q('.bottom-notice span'), 'ignore repeated shortcut')
      assert(pressSave(diary), 'Ctrl+S handled in diary')
      await checkNotice(date + ' 的记录已保存')
      checkedRepeatedSave = true
    }
    assert(q('h1').innerText === '记录' && q('.record-date input').value === date,
      'save keeps editor and date')
    await click('返回')
  }

  async function checkNotice(text) {
    await wait(() => q('.bottom-notice span')?.innerText === text)
    const box = q('.bottom-notice span').getBoundingClientRect()
    assert(!q('dialog[open]') && box.bottom > innerHeight - 60 &&
      Math.abs(box.left + box.width / 2 - innerWidth / 2) < 2, 'bottom notice ' + text)
  }

  async function clickBackdrop(layer, start = layer) {
    const point = { bubbles: true, clientX: 4, clientY: 4, button: 0 }
    start.dispatchEvent(new PointerEvent('pointerdown', point))
    layer.dispatchEvent(new MouseEvent('click', point))
    await delay()
  }

  async function dismiss(t, choice = '知道了') {
    await wait(() => q('dialog[open]'))
    const box = q('dialog[open]'),
      r = box.getBoundingClientRect()
    assert(
      box.matches(':modal') && box.innerText.includes(t),
      'modal ' + t + ' / ' + box.innerText
    )
    assert(
      Math.abs(r.top + r.height / 2 - innerHeight / 2) < 3 &&
        Math.abs(r.left + r.width / 2 - innerWidth / 2) < 3,
      'center'
    )
    const button = Array.from(box.querySelectorAll('button')).find((x) => x.innerText === choice)
    assert(button, 'modal button')
    button.click()
    await delay()
  }

  async function openSection(index) {
    all('.menu button')[index].click()
    await delay()
    assert(!q('.folder'), 'no version inside settings sections')
  }

  async function checkLayout() {
    const count = all('th').length
    const grip = q('.column-grip')
    const initial = q('th').offsetWidth
    // Synthetic pointer events have no active hardware pointer to capture.
    grip.setPointerCapture = () => {}
    for (const type of ['pointerdown', 'pointermove', 'lostpointercapture']) {
      grip.dispatchEvent(new PointerEvent(type, { clientX: type === 'pointerdown' ? 0 : 1600 }))
      await delay()
    }
    delete grip.setPointerCapture
    const scroller = q('.table-viewport')
    assert(scroller.scrollWidth > scroller.clientWidth && q('th').offsetWidth >= initial + 1599, 'resize')
    const bar = q('.bottom-scroll')
    assert(bar.offsetHeight > 1 && getComputedStyle(bar).position === 'fixed', 'fixed scrollbar')
    bar.scrollLeft = 180
    await wait(() => scroller.scrollLeft === 180)
    const before = scrollY
    // The fixture has only a few rows. Leave space for the table to scroll past the nav.
    const spacer = document.createElement('div')
    spacer.style.height = '100vh'
    document.body.append(spacer)
    const navBottom = q('header').getBoundingClientRect().bottom
    scrollBy(0, scroller.getBoundingClientRect().top - navBottom + 32)
    await delay()
    const pinned = q('th').getBoundingClientRect()
    assert(Math.abs(pinned.top - navBottom) < 2 && Math.abs(pinned.left - q('td').getBoundingClientRect().left) < 2,
      'header pinned and horizontally aligned')
    spacer.remove()
    assert(Math.abs(bar.getBoundingClientRect().bottom - innerHeight) < 2, 'bottom alignment')
    scrollTo(0, before)
    scroller.scrollLeft = 0
    await wait(() => bar.scrollLeft === 0)
    q('.column-menu summary').click()
    await delay()
    const options = q('.column-menu .filter-options')
    const action = options.querySelector('button')
    const original = action.textContent
    action.textContent = 'LongFilterOption'.repeat(30)
    window.dispatchEvent(new Event('resize'))
    assert(options.offsetWidth > 210 && options.scrollWidth <= options.clientWidth &&
      options.getBoundingClientRect().left >= 0 && options.getBoundingClientRect().right <= innerWidth,
      'wide options fit viewport')
    action.textContent = original
    window.dispatchEvent(new Event('resize'))
    q('.column-menu input').click()
    await wait(() => all('th').length === count - 1)
    assert(q('tbody tr').cells.length === count - 1, 'hidden column')
    assert(q('table').offsetWidth >= scroller.clientWidth, 'minimum table width')
    q('.column-menu button').click()
    await wait(() => all('th').length === count && !q('colgroup'))
    q('.column-menu summary').click()
  }

  async function drag(a, b) {
    if (a.matches('th')) {
      const from = a.cellIndex, to = b.cellIndex
      await checkLayout()
      a = all('th')[from]
      b = all('th')[to]
    }
    const parent = a.parentElement
    const before = Array.from(parent.children)
    const index = before.indexOf(b)
    const expected = a.matches('th') ? 'rgb(6, 106, 99)' : 'rgb(255, 255, 255)'
    assert(getComputedStyle(a).backgroundColor === expected, 'initial background')
    const rect = b.getBoundingClientRect()
    const fraction = before.indexOf(a) < index ? 0.8 : 0.2
    const clientX = rect.left + rect.width * fraction
    const clientY = rect.top + rect.height * fraction
    for (const type of ['dragstart', 'dragover', 'dragend']) {
      const el = type === 'dragover' ? b : a
      el.dispatchEvent(new DragEvent(type, { clientX, clientY, bubbles: true, cancelable: true }))
      await delay()
      if (type === 'dragover')
        assert(
          getComputedStyle(a).backgroundColor === expected &&
            getComputedStyle(a).outlineStyle === 'dashed',
          'stable preview background'
        )
      if (type === 'dragover') assert(parent.children[index] === a, 'live preview')
    }
    assert(
      before.every((el, i) => parent.children[i] === el),
      'cancel restores order'
    )
    const transfer = new DataTransfer()
    for (const [el, type] of [
      [a, 'dragstart'],
      [b, 'dragover'],
      [b, 'drop'],
      [a, 'dragend']
    ]) {
      el.dispatchEvent(
        new DragEvent(type, {
          dataTransfer: transfer,
          clientX,
          clientY,
          bubbles: true,
          cancelable: true
        })
      )
    }
    await delay()
  }
  const send = (msg) => chrome.webview.postMessage({ op: 'test', value: msg })
  try {
    await wait(() => q('nav'))
    const navigation = all('nav button')
    assert(navigation.length === 7 && navigation.every((button, index) =>
      (button.offsetWidth > 0) === (index !== 1)), 'only balance overview hidden')
    // Programmatic clicks below still exercise the retained overview logic.
    if (sessionStorage.getItem('resetRestored')) {
      sessionStorage.removeItem('resetRestored')
      assert(document.title === 'Diary' && !q('.trend .empty'), 'restored records after reset')
      send('PASS reload and restore and delete and reset')
      return
    }
    if (sessionStorage.getItem('testReset')) {
      sessionStorage.removeItem('testReset')
      assert(q('.trend .empty'), 'empty chart after reset')
      all('nav button')[5].click()
      await delay()
      await openSection(5)
      all('.language-setting button')[1].click()
      await wait(() => q('.modal-list .preset-option'))
      assert(all('.modal-list .preset-option').length === 1, 'reset preserves versions')
      q('.modal-list .preset-option').click()
      await wait(() => q('dialog[open] .primary'))
      sessionStorage.setItem('resetRestored','yes')
      q('dialog[open] .primary').click()
      return
    }
    if (sessionStorage.getItem('testRestore')) {
      sessionStorage.removeItem('testRestore')
      assert(document.title === '日记', 'restored language on reload')
      await click('设定')
      await openSection(5)
      await click('选择版本')
      assert(all('.modal-list .preset-option').length === 2 &&
        q('.modal-list .preset-option').innerText.includes('恢复前自动备份'), 'recovery version listed first')
      await click('取消')
      await click('创建备份')
      await wait(() => q('.bottom-notice span')?.innerText.includes('备份成功'))
      q('.delete-backup button').click()
      await wait(() => all('.backup-choice').length === 3)
      const deleteColor = selector => getComputedStyle(q(selector)).backgroundColor
      const red = 'rgb(196, 61, 61)'
      await wait(() => deleteColor('.delete-backup button') === 'rgb(255, 250, 250)' &&
        getComputedStyle(q('.delete-backup button')).color === 'rgb(181, 40, 40)')
      assert(q('.delete-selected').disabled && deleteColor('.delete-selected') === 'rgb(237, 240, 243)', 'disabled deletion stays grey')
      q('.backup-choice').click()
      await wait(() => deleteColor('.delete-selected') === red)
      q('.delete-selected').click()
      await wait(() => q('dialog[open] .primary'))
      assert(deleteColor('dialog[open] .primary') === red, 'matching backup deletion buttons')
      await dismiss('手动备份', '取消')
      all('.backup-choice')[2].click()
      await delay()
      q('.delete-selected').click()
      await dismiss('选中的 2 个备份', '取消')
      assert(all('.backup-choice input:checked').length === 2, 'preserve selections on cancel')
      q('.delete-selected').click()
      await dismiss('无法撤销', '确认删除')
      await checkNotice('已删除 2 个备份')
      await delay()
      await click('选择版本')
      assert(all('.modal-list .preset-option').length === 1 &&
        q('.modal-list .preset-option').innerText.includes('恢复前自动备份'), 'only selected backup removed')
      await click('取消')
      await click('清空数据')
      await dismiss('已有备份会保留', '取消')
      await click('清空数据')
      await wait(() => q('dialog[open] .primary'))
      sessionStorage.setItem('testReset', 'yes')
      q('dialog[open] .primary').click()
      return
    }
    assert(!pressSave(document), 'shortcut limited to record page')
    async function switchLanguage(code, title) {
      assert(!q('.language-setting select'), 'language only in more options')
      await openSection(5)
      await input(q('.language-setting select'), code)
      await wait(() => document.title === title && !q('.language-setting select').disabled)
      assert(q('.trail').innerText.includes({zh:'更多选项',ja:'その他のオプション',en:'More options'}[code]), 'localized more options')
      const optionHeights = all('.settings.sub .language-setting').map(row => row.offsetHeight)
      q('.trail button').click()
      await delay()
      assert(optionHeights.length === 5 && optionHeights.every(h => h === q('.menu button').offsetHeight),
        'more options match settings row height ' + code)
      assert(q('.folder button').innerText === 'About', 'About in ' + code)
      const card = q('.menu button:last-child').getBoundingClientRect()
      const group = q('.menu button').getBoundingClientRect()
      assert(all('.settings.menu button').every(el =>
        el.offsetHeight === q('.menu button:last-child').offsetHeight &&
        el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth
      ), 'equal settings heights without clipping ' + code)
      if (innerHeight >= 650) {
        assert(document.documentElement.scrollHeight <= innerHeight,
          'settings fits ' + code + ' ' + document.documentElement.scrollHeight + '/' + innerHeight)
      }
      assert(card.left === group.left && card.width === group.width, 'language card aligned')
    }
    if (q('.stats button small')) {
      assert(q('.grid-line span').innerText === '30,000' && q('.grid-line span:last-child').innerText === '8,000', 'chart limits persisted')
      assert(document.title === 'Diary' && window.diaryLanguage === 'en', 'language persisted')
      all('nav button')[5].click()
      await delay()
      await switchLanguage('zh', '日记')
      await click('首页')
    }
    assert(getComputedStyle(document.body).backgroundColor === 'rgb(243, 246, 249)' &&
      !document.documentElement.classList.contains('dark'), 'legacy theme ignored')
    if (q('.stats button small')) {
      await click('余额总览')
      assert(q('table').innerText.includes('2026-01-01'), 'reload')
      assert(all('th')[2].innerText.includes('现金'), 'saved header order')
      assert(
        q('tbody tr').cells[4].innerText === '¥ 0' &&
          q('tbody tr').cells[5].innerText === '¥ 21,234',
        'persisted adjustment'
      )
      assert(q('tbody tr').cells[6].innerText === '¥ -555', 'adjacent changes')
      await click('日记')
      const blank = all('.journal')[1]
      assert(
        blank.querySelector('p').textContent === '' && !blank.querySelector('em'),
        'empty diary persisted'
      )
      blank.click()
      await delay()
      assert(
        q('[type=date]').value === '2025-12-31' && q('.diary-content').value === '',
        'open blank diary'
      )
      await click('日记')
      assert(q('.journal').innerText.includes('测试日记'), 'journal')
      assert(all('.journal em').map(el => el.innerText).join('/') === '散步/旅行',
        'journal retains archived tag order after reload')
      assert(
        getComputedStyle(q('.journal .rest b')).color === 'rgb(190, 52, 52)' &&
          getComputedStyle(q('.journal .rest small')).color === 'rgb(190, 52, 52)',
        'weekday marked red'
      )
      q('.journal p').click()
      await delay()
      assert(q('.rest-toggle input').checked, 'rest day persisted')
      assert(q('.diary-content').value.includes('测试日记'), 'journal opens editor')
      assert(all('.selected-tags button').map(el => el.innerText).join('/') === '散步/旅行',
        'editor retains archived tag order after reload')
      await click('日记')
      assert(
        q('input[value=walk]') && !q('input[value=life]'),
        'historical vs unused deleted tag'
      )
      assert(!q('input[value=book]'), 'unused active tag omitted')
      await choose('日记标签', 'walk')
      assert(q('.journal'), 'tag filter')
      assert(menu('月份').querySelectorAll('input').length === 1, 'months follow diary tag')
      await click('收支明细')
      assert(
        q('th').innerText.includes('金额') && q('td').innerText.includes('-¥850'),
        'saved expense order'
      )
      assert(
        q('tbody tr.marked')?.style.getPropertyValue('--tag-ink') === '#123abc',
        'saved row color'
      )
      const amountStyle = getComputedStyle(q('tbody tr.marked td b'))
      assert(amountStyle.backgroundColor === 'rgba(0, 0, 0, 0)' && amountStyle.boxShadow === 'none',
        'amount uses row background')
      assert(q('.table h2 b').innerText.includes('+¥410.25'), 'net')
      assert(
        q('th.card-check').cellIndex === 1 && all('tbody tr')[1].cells[1].querySelector('input:checked'),
        'saved confirmation'
      )
      q('.card-check input').click()
      await delay()
      await wait(() => q('.card-check input:enabled:not(:checked)'))
      assert(q('h1').innerText === '收支明细', 'uncheck stays on table')
      assert(
        q('tbody .profit').innerText.includes('+¥1,500.25') &&
          q('tbody .loss').innerText.includes('-¥'),
        'negative restored'
      )
      assert(
        getComputedStyle(q('tbody .profit')).color === 'rgb(8, 118, 66)' &&
          getComputedStyle(q('tbody .loss')).color === 'rgb(190, 52, 52)',
        'income and spending colors'
      )
      q('tbody tr td').click()
      await delay()
      const input1 = q('[aria-label=类别]')
      assert(input1.value === '饮食', 'category persisted')
      const selectedCategory = () => input1.parentElement.querySelector('.category-badge')
      assert(selectedCategory()?.innerText === '饮食', 'saved category shown as badge')
      const categoryInk = selectedCategory().style.backgroundColor
      input1.click()
      await delay()
      assert(
        all('.choices button').length === 10 && q('.choices button .income-badge')?.innerText === '收入' && q('.choices button').innerText.includes('医疗'),
        'category ordering persisted'
      )
      assert(all('.choices .category-badge').length === 10 &&
        q('.choices [aria-selected=true] .category-badge').style.backgroundColor === categoryInk,
        'option badges match selected color')
      checkChoiceWidth()
      assert(q('.choices').clientHeight <= 348 && q('.choices').clientHeight > 235, 'longer category menu')
      const childOption = q('.choices .child-option .category-badge')
      assert(childOption.innerText === '早餐' && childOption.style.backgroundColor === categoryInk,
        'subcategories inherit parent color after reload')
      childOption.click()
      await delay()
      assert(input1.value === '早餐', 'select subcategory directly')
      input1.click()
      await delay()
      await click('交通')
      assert(input1.value === '交通' && selectedCategory()?.innerText === '交通', 'category replace')
      await selectCategory(all('[aria-label=类别]')[1], '未分类')
      assert(all('[aria-label=类别]')[1].value === '', 'clear category')
      await selectCategory(all('[aria-label=类别]')[1], '购物')
      const compactMenu = document.createElement('style')
      compactMenu.textContent = '.choices { max-height: 78px !important }'
      document.head.append(compactMenu)
      const scrollBefore = window.scrollY
      all('[aria-label=类别]')[1].click()
      await delay()
      const options = q('.choices')
      const current = options.querySelector('[aria-selected=true]')
      assert(options.scrollTop > 0 && current.offsetTop >= options.scrollTop &&
        current.offsetTop + current.offsetHeight <= options.scrollTop + options.clientHeight &&
        window.scrollY === scrollBefore, 'reopen at selected category without moving page')
      current.click()
      compactMenu.remove()
      await delay()
      await click('返回')
      await dismiss('未保存', '取消')
      assert(q('.diary-content'), 'navigation canceled')
      chrome.webview.postMessage({ op: 'testClose' })
      await dismiss('退出日记', '取消')
      await input(all('[aria-label=金额]')[2], '-535')
      await saveAndReturn()
      assert(q('h1').innerText === '收支明细', 'return to transactions')
      await click('余额总览')
      assert(all('tbody tr')[0].cells[7].innerText === '¥ 0', 'reconciled after edit')
      await click('首页')
      assert(q('.stats b.loss')?.innerText === '-¥555', 'deficit')
      await click('收支明细')
      q('tbody tr').click()
      await delay()
      assert(
        q('[aria-label=类别]').value === '交通' &&
          all('[aria-label=类别]')[1].value === '购物',
        'edited categories saved'
      )
      await click('其他记录')
      assert(q('table').innerText.includes('3500'), 'steps')
      assert(
        q('tbody tr').cells[1].innerText === '7.5' &&
          q('tbody tr').cells[2].innerText === '3500' &&
          q('tbody tr').cells[3].innerText === '0' &&
          q('tbody tr').cells[4].innerText === '—',
        'inherited other and zero'
      )
      await click('设定')
      await openSection(0)
      await click('管理补正')
      q('.settings .row').click()
      await delay()
      assert(!q('form input[type=number]'), 'settings only edit adjustment names')
      await input(q('form input'), '补正一')
      await click('保存')
      await checkNotice('保存成功')
      assert(q('.settings .row').innerText.includes('补正一'), 'edit adjustment')
      await click('删除')
      await dismiss('确认删除', '确认删除')
      await checkNotice('删除成功')
      assert(all('.settings .row').length === 2, 'delete adjustment')
      await click('余额总览')
      assert(q('tbody tr').cells[5].innerText === '¥ 21,234', 'settings cannot change saved balance')
      await click('设定')
      await openSection(0)
      await click('新增')
      await input(q('form input'), '备用金')
      await click('保存')
      await checkNotice('保存成功')
      await wait(() => !q('form'))
      assert(q('main').innerText.includes('备用金'), 'settings')
      await click('删除')
      await clickBackdrop(q('dialog[open]'))
      assert(!q('dialog[open]') && q('main').innerText.includes('备用金'), 'backdrop cancels deletion')
      await click('新增')
      await click('保存')
      const warning = q('dialog[open]')
      assert(warning.innerText.includes('请输入名称'), 'validation warning')
      await clickBackdrop(warning)
      assert(!q('dialog[open]') && q('.shade form'), 'only topmost dialog closes')
      await clickBackdrop(q('.shade'), q('.modal input'))
      assert(q('.shade form'), 'dragging from inside does not close editor')
      await clickBackdrop(q('.shade'))
      assert(!q('.shade'), 'shade cancels editor')
      await click('余额总览')
      q('tbody tr td').click()
      await delay()
      assert(q('[type=date]').value === '2026-01-01', 'row opens day')
      assert(q('output[aria-label=补正]').innerText === '¥ 0', 'preserve empty snapshot')
      const multi = all('.expense-name').find(el => el.value === '午餐\n饮料')
      assert(multi && multi.offsetHeight > multi.closest('.expense-line').querySelector('input').offsetHeight,
        'multiline name restored after reload')
      await click('添加预设')
      assert(q('.preset-option .income-badge') && q('.preset-option .category-badge').innerText === '医疗' &&
        getComputedStyle(q('.preset-option')).cursor === 'pointer', 'preset category and income badges')
      checkModalScroll('.preset-option')
      q('.preset-option').click()
      await delay()
      assert(
        all('[aria-label=金额]').length === 4 &&
          all('[aria-label=金额]')[3].value === '200' &&
          all('[aria-label=类别]')[3].value === '医疗' && q('.category > .income-badge'),
        'append preset'
      )
      await click('添加预设')
      await click('金额待填')
      assert(all('[aria-label=金额]')[4].value === '', 'empty preset amount stays blank after reload')
      await click('保存记录')
      await dismiss('请填写收支项目')
      q('main').style.minHeight = '180vh'
      scrollTo(0, 240)
      await wait(() => q('.floating-actions .return-record'))
      q('.floating-actions .return-record').click()
      await dismiss('未保存', '取消')
      assert(q('h1').innerText === '记录', 'cancel floating return stays in editor')
      q('.floating-actions .return-record').click()
      await dismiss('未保存', '放弃修改')
      q('main').style.minHeight = ''
      assert(q('h1').innerText === '余额总览', 'back after discard')
      await click('其他记录')
      q('tbody tr td').click()
      await delay()
      assert(q('[type=date]').value === '2026-01-01', 'other opens day')
      await input(q('[type=date]'), '2026-01-03')
      assert(q('output[aria-label=现金]').innerText === '¥ 0' &&
        q('output[aria-label=补正]').innerText === '¥ 0', 'missing amounts both show zero')
      const editAdjustments = async () => {
        q('[aria-label=编辑补正]').click()
        await delay()
      }
      await editAdjustments()
      checkModalScroll('.field')
      assert(all('.modal input').length === 2, 'two current adjustment names')
      await input(q('.modal input'), '-2100.25')
      await input(all('.modal input')[1], '100')
      assert(q('.modal h2 b').innerText === '¥ -2,000.25', 'live adjustment sum')
      await click('确认')
      await editAdjustments()
      pressSave(q('.modal input'))
      await delay()
      assert(!q('.bottom-notice span') && q('.modal'), 'no save inside adjustments modal')
      await click('全部清零')
      assert(q('.modal h2 b').innerText === '¥ 0', 'clear adjustments')
      await click('取消')
      assert(q('output[aria-label=补正]').innerText === '¥ -2,000.25', 'cancel keeps values')
      assert(q('output[aria-label=余额合计]').innerText === '¥ -2,000.25', 'count adjustment once')
      assert(!q('.rest-toggle input').checked, 'weekend checkbox is independent')
      await input(q('.diary-content'), '周六日记')
      await saveAndReturn()
      assert(q('h1').innerText === '其他记录', 'return to other records')
      await click('日记')
      await click('清除筛选')
      assert(all('.journal .rest').length === 2, 'weekend and manual rest')
      q('.journal').click()
      await delay()
      await saveAndReturn()
      assert(q('h1').innerText === '日记', 'return to journal')
      q('.journal').click()
      await delay()
      await input(q('[type=date]'), '2026-01-04')
      await editAdjustments()
      assert(all('.modal input').map(x => x.value).join(',') === '-2100.25,100', 'carry each item by id')
      await click('取消')
      await click('返回')
      await click('设定')
      await openSection(0)
      await click('现金面值')
      assert(!q('.folder'), 'no version inside nested settings')
      await click('＋ 记录')
      await saveAndReturn()
      assert(q('.settings.sub')?.innerText.includes('现金面值'), 'return to settings subpage')
      await click('＋ 记录')
      await click('返回')
      assert(q('.settings.sub')?.innerText.includes('现金面值'), 'back to settings subpage')
      await click('设定')
      await openSection(1)
      q('.settings section h2 button').click()
      await delay()
      await input(q('form input'), '收入')
      q('[aria-label=是否为收入类型]').click()
      await click('保存')
      await checkNotice('保存成功')
      await click('＋ 记录')
      for (const category of ['收入', '医疗']) {
        await click('添加明细')
        await input(all('[aria-label=收支项目]').at(-1), '测试收入')
        await selectCategory(all('[aria-label=类别]').at(-1), category)
        await input(all('[aria-label=金额]').at(-1), '-100')
      }
      await saveAndReturn()
      async function checkIncomeHistory() {
        await click('首页')
        await click('月度支出')
        assert(q('.donut b').innerText === '¥ 555' &&
          q('.share-net .loss')?.innerText === '-¥355', 'income excluded only from monthly expenses')
      }
      await checkIncomeHistory()
      await click('设定')
      await openSection(1)
      q('.settings .row').click()
      await delay()
      await input(q('form input'), '新收入类别')
      await click('保存')
      await checkNotice('保存成功')
      await checkIncomeHistory()
      await click('设定')
      await openSection(1)
      await click('删除')
      await dismiss('确认删除', '确认删除')
      await checkIncomeHistory()
      // The parent has no direct entries. Its child should still provide a drill-down.
      await click('＋ 记录')
      for (const amount of ['120', '-20']) {
        await click('添加明细')
        await input(all('[aria-label=收支项目]').at(-1), '早餐测试')
        await selectCategory(all('[aria-label=类别]').at(-1), '早餐')
        await input(all('[aria-label=金额]').at(-1), amount)
      }
      await saveAndReturn()
      await click('首页')
      await click('月度支出')
      const food = all('.share-item').find(item => item.innerText.includes('饮食'))
      assert(food?.querySelector('b').innerText === '¥ 100' &&
        !all('.share-item').some(el => el.innerText.includes('早餐')), 'signed child totals grouped under parent')
      assert(all('.stats b')[1].innerText === '¥ 100', 'dining includes child refunds')
      food.click()
      await delay()
      assert(selected('类别') === '饮食,早餐' && all('tbody tr').length === 2, 'child-only chart drilldown')
      await choose('类别','饮食')
      assert(selected('类别') === '饮食,早餐' && menu('类别').querySelector('.child-option'), 'select child by default')
      await choose('类别','饮食','早餐')
      assert(selected('类别') === '饮食' && !q('tbody tr'), 'independent child exclusion')
      await click('设定')
      await openSection(1)
      q('.child-row').click()
      await delay()
      await input(q('form input'), '早饭')
      await click('保存')
      await checkNotice('保存成功')
      await click('收支明细')
      assert(menu('类别').querySelector('input[value="早饭"]') &&
        !menu('类别').querySelector('input[value="早餐"]'), 'rename historical category')
      await click('首页')
      await click('月度支出')
      assert(all('.share-item').some(el => el.innerText.includes('饮食')) &&
        !all('.share-item').some(el => el.innerText.includes('早餐')), 'renamed child stays grouped')
      await click('设定')
      await openSection(1)
      const parentRow = q('.child-row').previousElementSibling
      parentRow.click()
      await delay()
      assert(q('[aria-label=是否为饮食类型]').checked, 'legacy dining default')
      q('[aria-label=是否为收入类型]').click()
      await delay()
      assert(!q('[aria-label=是否为饮食类型]').checked, 'income and dining are exclusive')
      await click('保存')
      await checkNotice('保存成功')
      q('.child-row').click()
      await delay()
      assert(q('[aria-label=是否为收入类型]').checked && all('.category-types input').every(el => el.disabled),
        'child type follows parent and is read only')
      await click('取消')
      await click('首页')
      await click('月度支出')
      assert(all('.stats b')[1].innerText === '¥ 0' && q('.donut b').innerText === '¥ 555',
        'inherited income excluded from spending')
      await click('设定')
      await switchLanguage('en', 'Diary')
      await openSection(5)
      await click('Select version')
      q('.modal-list .preset-option').click()
      await wait(() => q('dialog[open] .primary'))
      sessionStorage.setItem('testRestore', 'yes')
      q('dialog[open] .primary').click()
      return
    }
    {
      const fades = []
      q('.floating-actions').addEventListener('transitionrun', e => {
        if (e.target.matches('.back-to-top')) fades.push(e.propertyName)
      })
      q('main').style.minHeight = '180vh'
      window.scrollTo(0, 240)
      await wait(() => q('.back-to-top') && !q('.action-slide-enter-active'))
      q('.back-to-top').click()
      await wait(() => scrollY === 0 && !q('.back-to-top'))
      if (matchMedia('(prefers-reduced-motion: no-preference)').matches)
        assert(fades.filter(x => x === 'opacity').length === 2 && fades.filter(x => x === 'transform').length === 2,
          'home back to top slides and fades both ways')
      q('main').style.minHeight = ''
    }
    assert(q('.home .row b').innerText === '—', 'missing daily balance')
    assert(q('.trend .empty'), 'no balance data')
    assert(all('.stats b')[2].innerText === '¥0', 'break even')
    await click('当前余额')
    assert(q('.today-badge') && q('.record-weekday').innerText === '星期四', 'today and weekday')
    assert(q('.record-date input').scrollWidth <= q('.record-date input').clientWidth, 'date fits')
    {
      assert(getComputedStyle(q('.date-icon')).stroke === getComputedStyle(q('.record-date input')).color,
        'calendar icon matches date')
    }
    const dateBox = q('.record-date').getBoundingClientRect()
    assert(all('.day-picker button').every((button) =>
      Math.abs(button.getBoundingClientRect().height - dateBox.height) < 1
    ), 'date arrows match date height')
    const topVisible = () => !!q('.back-to-top')
    const fixedPositions = () => ['.return-record', '.save-record'].map(name => {
      const button = q('.floating-actions ' + name)
      const rect = button.getBoundingClientRect()
      assert(rect.width && rect.bottom <= innerHeight && getComputedStyle(button).visibility === 'visible',
        'visible floating action ' + name)
      return [rect.left, rect.top]
    }).flat().join()
    const initialPositions = fixedPositions()
    const actionSlides = []
    q('.floating-actions').addEventListener('transitionrun', event => {
      if (event.propertyName === 'transform' && event.target.matches('.return-record, .save-record'))
        actionSlides.push(event.target)
    })
    const rightEdge = q('.floating-actions .save-record').getBoundingClientRect().right
    assert(!topVisible(), 'back to top initially hidden')
    const main = q('main')
    main.style.minHeight = '180vh'
    window.scrollTo(0, 240)
    await wait(() => topVisible() && !q('.action-slide-move, .action-slide-enter-active'))
    const topButton = q('.back-to-top').getBoundingClientRect()
    const saveButton = q('.floating-actions .save-record').getBoundingClientRect()
    const returnButton = q('.floating-actions .return-record').getBoundingClientRect()
    assert(topButton.right === rightEdge && saveButton.right < rightEdge, 'no reserved space at top')
    assert(returnButton.right < saveButton.left && returnButton.top === saveButton.top &&
      returnButton.height === saveButton.height, 'floating return aligned left of save')
    assert(saveButton.right < topButton.left && saveButton.top === topButton.top &&
      saveButton.height === topButton.height, 'floating save aligned left of back to top')
    assert(topButton.right > innerWidth * 0.8 && topButton.bottom <= innerHeight - 20,
      'back to top lower right above scrollbar')
    q('.back-to-top').click()
    await wait(() => scrollY === 0 && !topVisible())
    await wait(() => fixedPositions() === initialPositions)
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      for (const button of all('.floating-actions button'))
        assert(actionSlides.filter(el => el === button).length >= 2, 'record actions slide both ways')
    }
    main.style.minHeight = ''
    await checkPicker('.day-picker input')
    assert(getComputedStyle(q('.record-date')).borderRadius ===
      getComputedStyle(q('.day-picker button')).borderRadius, 'date corner radius')
    for (const target of [q('.record-weekday'), q('.record-date')]) {
      target.click()
      await delay()
      const panel = q('.calendar-panel:popover-open')
      assert(panel, 'weekday and date padding open picker')
      panel.hidePopover()
    }
    const nextDayLeft = () => q('[aria-label=后一天]').getBoundingClientRect().left
    const todayArrow = nextDayLeft()
    q('[aria-label=前一天]').click()
    await delay()
    assert(q('[type=date]').value === '2025-12-31', 'previous year')
    assert(nextDayLeft() === todayArrow, 'stable date arrows')
    assert(!q('.today-badge') && q('.record-weekday').innerText === '星期三', 'weekday follows date')
    q('[aria-label=后一天]').click()
    await delay()
    assert(q('[type=date]').value === '2026-01-01', 'next year')
    await input(q('[type=date]'), '2025-12-31')
    const fields = all('.field input')
    fields[0].dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }))
    await delay()
    assert(document.activeElement === fields[1], 'enter advances focus')
    await input(fields[0], '-1234567.50')
    assert(fields[0].value === '-1,234,567.50', 'group signed decimal')
    fields[0].value = '12345'
    fields[0].setSelectionRange(3, 3)
    fields[0].dispatchEvent(new Event('input', { bubbles: true }))
    await delay()
    assert(fields[0].value === '12,345' && fields[0].selectionStart === 4, 'balance caret')
    await input(q('.field input'), '1234')
    assert(fields[0].value === '1,234', 'group balance')
    await input(all('.field input')[1], '555')
    await input(all('.field input')[3], '7.5')
    await input(all('.field input')[4], '60')
    q('[aria-label=清点现金]').click()
    await delay()
    checkModalScroll('.row')
    await input(q('.modal input'), '-1')
    await click('确认')
    await dismiss('非负整数')
    await clickBackdrop(q('.shade'))
    assert(!q('.shade'), 'cash backdrop closes')
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches)
      assert(modalMotion.size === 4, 'modal and prompt enter/leave: ' + [...modalMotion])
    q('[aria-label=清点现金]').click()
    await delay()
    assert(q('.modal input').value !== '-1', 'backdrop discards cash draft')
    await input(q('.modal input'), '2')
    await click('确认')
    await saveAndReturn()
    assert(q('h1').innerText === '首页', 'return home after changing dates')
    await click('当前余额')
    assert(q('.record-date input').value === '2025-12-31', 'balance card opens displayed day, not today')
    await click('返回')
    assert(q('h1').innerText === '首页', 'return from balance card')
    await click('余额总览')
    assert(q('#balance-2025-12-31'), 'first save visible')
    await choose('年份', '2025')
    await choose('月份', '12')
    await click('＋ 记录')
    await input(q('[type=date]'), '2026-01-01')
    assert(
      all('.field input')[3].placeholder === '7.5' && all('.field input')[3].value === '',
      'previous other placeholder'
    )
    const paired = all('.editor .field .soft')
    const buttonStyle = el => {
      const text = getComputedStyle(el.querySelector('output'))
      return [el.offsetWidth, el.offsetHeight, getComputedStyle(el).backgroundColor,
        text.color, text.fontSize, text.fontWeight, el.lastElementChild.getBoundingClientRect().right].join('/')
    }
    assert(paired.length === 2 && buttonStyle(paired[0]) === buttonStyle(paired[1]),
      'inherited cash and adjustments share the same amount and arrow styling')
    assert(all('.field input')[5].placeholder === '', 'missing value blank')
    await input(all('.field input')[4], '0')
    assert(q('.field input').placeholder === '1,234', 'prev')
    const balancePreview = () => q('.balance-preview output').innerText
    assert(balancePreview() === '¥ 21,789', 'cash and previous balance placeholders')
    await input(q('.field input'), '10.25')
    assert(balancePreview() === '¥ 20,565.25', 'live decimal balance')
    await input(q('.field input'), '')
    assert(balancePreview() === '¥ 21,789', 'clear restores placeholder')
    await input(all('.field input')[1], '0')
    assert(balancePreview() === '¥ 21,234', 'zero overrides previous balance')
    await input(all('.field input')[2], '3500')
    const actions = q('.expense-actions').getBoundingClientRect()
    assert(Math.abs(q('.expense-actions small').getBoundingClientRect().left - actions.left) < 1 &&
      Math.abs(q('.preset-add').getBoundingClientRect().right - actions.right) < 1 &&
      all('.expense-buttons button').every(el => el.offsetTop === q('.preset-add').offsetTop),
      'expense hint stays left and both buttons align right')
    const dailyTotal = q('.daily-total')
    assert(dailyTotal.className === 'daily-total', 'zero total keeps default color')
    for (const v of [850, 240, -1500.25]) {
      await click('添加明细')
      const itemName = all('[aria-label=收支项目]').at(-1)
      const oneLine = itemName.offsetHeight
      if (v === 240) {
        assert(itemName instanceof HTMLTextAreaElement && itemName.rows === 1 &&
          oneLine <= itemName.closest('.expense-line').querySelector('input').offsetHeight + 1,
          'single line expense name')
        const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
        assert(itemName.dispatchEvent(enter), 'Enter allows newline in expense name')
        await input(itemName, '午餐\n饮料\n点心')
        assert(itemName.offsetHeight > oneLine + 30 && itemName.scrollHeight <= itemName.clientHeight + 1,
          'expense name grows without scrolling')
        await input(itemName, '午餐')
        assert(itemName.offsetHeight === oneLine, 'expense name shrinks after deleting breaks')
      }
      await input(itemName, v === 240 ? '午餐\n饮料' : '午餐')
      await input(all('[aria-label=金额]').at(-1), String(v))
      assert(dailyTotal.classList.contains(v > 0 ? 'loss0' : 'gain'), 'daily net sign')
      if (v === 850) {
        const amount = all('[aria-label=金额]').at(-1)
        for (const [value, tier] of [[2499,0], [2500,1], [5000,2], [7500,3], [10000,4]]) {
          await input(amount, String(value))
          assert(dailyTotal.classList.contains('loss' + tier), 'daily expense tier ' + value)
        }
        await input(amount, String(v))
      }
    }
    const changePreview = q('output[aria-label=本日收支]')
    const gapPreview = q('output[aria-label=收支差额]')
    assert(changePreview.innerText === '¥ -555' && gapPreview.innerText === '¥ -965.25', 'live reconciliation')
    for (const title of ['本日收支', '收支差额']) {
      const icon = q('.balance-preview .info[aria-label="' + title + '说明"]')
      icon.dispatchEvent(new MouseEvent('mouseenter'))
      await delay()
      assert(q('#balance-tip strong').innerText === title, 'preview tooltip ' + title)
      icon.dispatchEvent(new MouseEvent('mouseleave'))
      await delay()
      assert(!document.getElementById('balance-tip'), 'preview tooltip closed')
    }
    const note = q('.balance-note')
    if (note) assert(getComputedStyle(note).whiteSpace === 'nowrap' && note.scrollWidth <= note.clientWidth,
      'balance hint fits on one line')
    const inputRight = q('.editor .field input').getBoundingClientRect().right
    const previewRows = all('.balance-preview output')
    assert(previewRows.length === 3 && previewRows.every(el =>
      Math.abs(el.getBoundingClientRect().right - inputRight) < 1 && getComputedStyle(el).textAlign === 'right'
    ), 'preview amounts align with balance inputs')
    const labelLeft = q('.editor .field').getBoundingClientRect().left
    assert(all('.balance-preview span').every(el => Math.abs(el.getBoundingClientRect().left - labelLeft) < 1),
      'aligned preview labels')
    const amounts = all('[aria-label=金额]')
    amounts[0].focus()
    await input(amounts[0], '=500+(200-25)*2')
    amounts[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    await delay()
    assert(
      amounts[0].value === '850' && document.activeElement === amounts[1],
      'calculate and advance'
    )
    await input(amounts[1], '=480/0')
    assert(gapPreview.innerText === '—' && changePreview.innerText === '¥ -555', 'invalid formula hides gap')
    await click('保存记录')
    await dismiss('除数不能为 0')
    assert(amounts[1].value === '=480/0', 'invalid formula retained')
    amounts[1].focus()
    await input(amounts[1], '=480/2')
    assert(gapPreview.innerText === '¥ -965.25', 'live formula gap')
    // A hidden WebView may not dispatch blur when the window itself lacks focus.
    let blurred = false
    amounts[1].addEventListener(
      'blur',
      () => {
        blurred = true
      },
      { once: true }
    )
    amounts[1].blur()
    if (!blurred) amounts[1].dispatchEvent(new FocusEvent('blur'))
    await delay()
    assert(amounts[1].value === '240', 'calculate on blur')
    await input(all('[aria-label=付款账户]')[1], 'bank')
    await selectCategory(q('[aria-label=类别]'), '饮食')
    const widths = () =>
      ['nav', 'main', '.editor', '.expense-line']
        .map((selector) => q(selector).getBoundingClientRect().width)
        .join(',')
    const beforeDialog = widths()
    q('.color-dot').click()
    await delay()
    const shade = q('.shade').getBoundingClientRect()
    assert(
      shade.left === 0 &&
        shade.right === innerWidth &&
        shade.top === 0 &&
        shade.bottom === innerHeight,
      'full viewport overlay ' + JSON.stringify(shade)
    )
    assert(
      widths() === beforeDialog,
      'stable layout with color picker open ' + widths() + ' / ' + beforeDialog
    )
    assert(all('.color-picker .swatches button').length === 8, 'expense palette')
    q('.color-picker .swatches button').click()
    await delay()
    q('.color-dot').click()
    await delay()
    const backgroundHex = q('.color-picker .hex-color')
    await input(backgroundHex, '123ABG')
    assert(!q('.hex-error') && backgroundHex.getAttribute('aria-invalid') !== 'true' &&
      q('.color-picker .primary').disabled, 'no warning while typing an invalid color')
    backgroundHex.dispatchEvent(new FocusEvent('blur'))
    await delay()
    assert(q('.color-picker .primary').disabled && q('.hex-error'), 'reject invalid background hex')
    backgroundHex.dispatchEvent(new FocusEvent('focus'))
    await delay()
    assert(!q('.hex-error') && backgroundHex.getAttribute('aria-invalid') !== 'true', 'hide warning on refocus')
    await input(backgroundHex, '123aBc')
    assert(backgroundHex.value === '123aBc', 'keep typed hex until blur')
    backgroundHex.dispatchEvent(new FocusEvent('blur'))
    await delay()
    assert(backgroundHex.value === '#123ABC' && !q('.hex-error'), 'normalize background hex on blur')
    assert(q('.color-picker input').value === '#123abc', 'background hex without hash')
    q('.color-picker .primary').click()
    await delay()
    assert(widths() === beforeDialog, 'stable layout after closing color picker')
    assert(q('.expense-line').classList.contains('marked'), 'color draft')
    const markedFields = all('.expense-line.marked :is(input, textarea, select)')
    assert(markedFields.length === 4 && markedFields.every((field) => {
      const style = getComputedStyle(field)
      return style.backgroundColor === 'rgba(0, 0, 0, 0)' &&
        style.color === getComputedStyle(q('.expense-line.marked')).color
    }), 'all four expense fields use the row background and text color')
    const dragEntry = async () => {
      const [a, b] = all('.expense-line')
      const rect = b.getBoundingClientRect()
      const transfer = new DataTransfer()
      for (const [el, type] of [
        [a.querySelector('.expense-grip'), 'dragstart'],
        [b, 'dragover'],
        [b, 'drop'],
        [a.querySelector('.expense-grip'), 'dragend']
      ]) {
        el.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer: transfer,
            clientY: rect.bottom - 2
          })
        )
        await delay()
      }
    }
    await dragEntry()
    assert(
      all('[aria-label=金额]')[1].value === '850' &&
        all('.expense-line')[1].classList.contains('marked'),
      'reordered color'
    )
    await dragEntry()
    assert(all('.spend small')[4].textContent === '', 'empty operations heading')
    q('.rest-toggle input').click()
    await input(all('[aria-label=金额]')[2], '=-(1500+0.25)')
    await input(q('.diary-content'), '测试日记')
    let diaryTag = q('.tags button.tag-color')
    const availableTop = () => q('.tags:not(.selected-tags) button').getBoundingClientRect().top
    const initialTop = availableTop()
    assert(q('.selected-tags small').innerText === '已选标签' && !q('.selected-tags button'), 'empty selected row')
    const tagWidth = diaryTag.offsetWidth
    await click('散步')
    diaryTag = q('.selected-tags button')
    assert(availableTop() === initialTop, 'first selection keeps available row in place')
    assert(diaryTag.innerText === '散步' && all('.tags').length === 2 &&
      diaryTag.getBoundingClientRect().bottom < q('.tags:not(.selected-tags) button').getBoundingClientRect().top &&
      all('.tags button').filter(el => el.innerText === '散步').length === 1, 'selected tag moves to own row')
    const captions = all('.tags small')
    assert(captions[1].innerText === '可选标签', 'available tags caption')
    for (const [selected, available] of [['選択中のタグ','選択可能なタグ'], ['Selected tags','Available tags'], ['已选标签','可选标签']]) {
      captions[0].textContent = selected
      captions[1].textContent = available
      assert(diaryTag.getBoundingClientRect().left === q('.tags:not(.selected-tags) button').getBoundingClientRect().left,
        'aligned tags ' + available)
    }
    assert(diaryTag.getAttribute('aria-pressed') === 'true' &&
      getComputedStyle(diaryTag, '::after').content === 'none' &&
      getComputedStyle(diaryTag).boxShadow === 'none' && diaryTag.offsetWidth === tagWidth,
      'selected tag has no ring and keeps its width')
    await click('散步')
    diaryTag = q('.tags button.tag-color')
    assert(q('.selected-tags') && !q('.selected-tags button') && diaryTag.innerText === '散步' &&
      availableTop() === initialTop, 'last deselection keeps available row in place')
    assert(getComputedStyle(diaryTag, '::after').content === 'none', 'unselected tag hides check')
    const availableRow = () => q('.tags:not(.selected-tags)')
    const emptyHeight = q('.selected-tags .tag-buttons').offsetHeight
    for (const tag of all('.tags:not(.selected-tags) button')) tag.click()
    await delay()
    assert(availableRow()?.querySelector('small').innerText === '可选标签' &&
      !availableRow().querySelector('button') &&
      availableRow().querySelector('.tag-buttons').offsetHeight === emptyHeight,
      'all selected keeps an empty available row')
    for (const tag of all('.selected-tags button')) {
      if (tag.innerText !== '散步') tag.click()
    }
    await delay()
    assert(availableTop() === initialTop, 'available row restored after deselection')
    await click('散步')
    await click('旅行')
    await click('散步')
    assert(all('.selected-tags button').map(el => el.innerText).join('/') === '散步/旅行',
      'editor uses settings order despite reversed selection')
    await saveAndReturn()
    assert(q('h1').innerText === '余额总览', 'manual return after save')
    assert(
      q('#balance-2026-01-01') && selected('年份') === '2026' && selected('月份') === '01',
      'date filters follow saved record'
    )
    const totalColor = getComputedStyle(q('#balance-2026-01-01 td b')).color
    const dailyChange = q('#balance-2026-01-01').cells[6].innerText
    await click('首页')
    assert(all('.stats b')[1].innerText === '¥ 850', 'monthly dining spending')
    assert(q('.stats b.profit')?.innerText === '+¥410.25', 'month signed')
    assert(
      q('.home .row span').innerText === '今日收支' &&
        q('.home .row b').innerText === dailyChange &&
        dailyChange === '¥ -555',
      'daily change matches balance overview'
    )
    await click('本月饮食支出')
    assert(selected('类别') === '饮食' && selected('月份') === '01', 'monthly dining filter')
    await click('首页')
    await click('本月收支')
    assert(selected('年份') === '2026' && selected('月份') === '01', 'period')
    await click('余额总览')
    assert(q('table').innerText.includes('21,234'), 'cash total')
    await choose('年份')
    await choose('月份')
    assert(all('tbody tr')[1].cells[6].innerText === '¥ 21,789', 'missing prior balance')
    await choose('年份', '2026', '2025')
    assert(
      all('tbody tr').length === 2 && all('tbody tr')[1].classList.contains('band1'),
      'two years and bands'
    )
    await choose('月份', '12')
    assert(
      q('tbody tr').classList.contains('band0') && all('tbody tr').length === 1,
      'filtered band restarts'
    )
    await choose('月份', '12', '01')
    assert(all('tbody tr').length === 2, 'two months')
    await choose('月份')
    await choose('年份', '2026')
    assert(!menu('月份').querySelector('input[value="12"]'), 'months follow year')
    assert(all('tbody tr').length === 1, 'year')
    assert(q('tbody tr').cells[6].innerText === '¥ -555', 'cross-year change')
    assert(q('tbody tr').cells[7].innerText === '¥ -965.25', 'gap')
    const first = all('.info')[0]
    first.dispatchEvent(new FocusEvent('focus'))
    await delay()
    assert(q('[role=tooltip]')?.textContent.includes('前一自然日'), 'keyboard tooltip')
    first.dispatchEvent(new FocusEvent('blur'))
    await delay()
    const icon = all('.info')[1]
    icon.dispatchEvent(new MouseEvent('mouseenter'))
    await delay()
    const tip = q('[role=tooltip]')
    assert(
      tip &&
        tip.innerText.includes('漏记收入') &&
        tip.innerText.includes('多记收入') &&
        tip.innerText.includes('等于 0'),
      'tooltip details ' + tip?.innerText + ' ' + document.activeElement?.outerHTML.slice(0, 120)
    )
    const pos = tip.getBoundingClientRect()
    assert(pos.left >= 0 && pos.right <= innerWidth && pos.top >= 0, 'tooltip placement')
    icon.dispatchEvent(new MouseEvent('mouseleave'))
    await delay()
    assert(!q('[role=tooltip]'), 'tooltip hide')
    const cashCell = q('tbody tr').cells[1]
    const cashAmount = cashCell.innerText
    cashCell.dispatchEvent(new MouseEvent('mouseenter'))
    await delay()
    assert(cashAmount.startsWith('¥') && !cashCell.querySelector('button') && !q('#cash-bubble'), 'plain cash amount')
    await drag(all('th')[1], all('th')[2])
    assert(
      all('th')[2].innerText.includes('现金') &&
        q('tbody tr').cells[2].innerText === cashAmount,
      'column order'
    )
    await click('设定')
    assert(q('.folder button').innerText === 'About', 'settings About')
    const originalPage = q('h1').innerText
    assert(getComputedStyle(q('.folder button')).fontSize === getComputedStyle(q('.folder')).fontSize, 'about font size')
    q('.folder button').click()
    await delay()
    assert(q('.about-app small').innerText === __VERSION_LABEL__, 'about version')
    const authorLink = q('.about-app a')
    assert(authorLink.innerText === 'ApricotLemonTea', 'copyright author')
    assert(authorLink.href === 'https://github.com/ApricotLemonTea' && authorLink.target === '_blank', 'author link')
    const copyright = q('.about-app p span').getBoundingClientRect()
    const author = authorLink.getBoundingClientRect()
    assert(Math.abs(copyright.top + copyright.bottom - author.top - author.bottom) < 2, 'copyright alignment')
    q('.license-link').click()
    await delay()
    const license = q('.license-view pre')
    assert(license.textContent.includes('GNU GENERAL PUBLIC LICENSE') &&
      license.textContent.includes('END OF TERMS AND CONDITIONS') &&
      license.scrollHeight > license.clientHeight, 'scrollable GPL text')
    q('.license-view .push').click()
    await delay()
    q('.about-app .primary').click()
    await delay(300)
    assert(!q('.about-app') && q('h1').innerText === originalPage, 'about preserves page')
    const groups = all('.menu button').map(el => el.getBoundingClientRect())
    assert(groups.length === 6 && groups.every((r,i) => !i || r.top >= groups[i-1].bottom),
      'settings groups use separate rows')
    await openSection(5)
    await click('选择版本')
    assert(q('.modal-list').innerText.includes('暂无'), 'no backups')
    await click('取消')
    await click('创建备份')
    await wait(() => q('.bottom-notice span')?.innerText.includes('备份成功'))
    const backupPath = q('.bottom-notice small')
    assert(backupPath.innerText.includes('\\data\\backup\\versions\\') && backupPath.innerText.includes('_manual_') &&
      backupPath.scrollWidth <= backupPath.clientWidth && getComputedStyle(backupPath).display === 'block',
      'manual backup notice shows version folder without overflow')
    await click('选择版本')
    await wait(() => q('.modal-list .preset-option'))
    q('.modal-list .preset-option').click()
    await dismiss('自动备份', '取消')
    await click('取消')
    await click('返回设定')
    await openSection(3)
    assert(q('.settings h2').innerText.includes('其他记录'), 'other settings')
    await click('返回设定')
    await openSection(0)
    assert(
      all('.settings section:first-child .row').filter(
        (x) => x.innerText.includes('固定项') && x.querySelectorAll('button').length === 1
      ).length === 2,
      'locked items'
    )
    all('.settings .row')
      .find((el) => el.innerText.includes('银行存款'))
      .click()
    await delay()
    assert(!q('.card-setting input').checked, 'old account defaults to non-card')
    q('.card-setting input').click()
    await click('保存')
    await checkNotice('保存成功')
    assert(q('.settings').innerText.includes('信用卡'), 'card flag saved')
    const trailPosition = () => {
      const [back, slash, current] = all('.trail > *').map(el => el.getBoundingClientRect())
      assert(Math.abs(back.top - current.top) < 1 && Math.abs(slash.top - current.top) < 1,
        'settings navigation labels align')
      return [back.left, slash.left - back.right, current.left - slash.right].join('/')
    }
    const parentTrail = trailPosition()
    assert(parentTrail.endsWith('/10/10'), 'compact settings navigation gaps')
    await click('现金面值')
    assert(trailPosition() === parentTrail, 'cash navigation matches parent')
    assert(q('.settings.sub').innerText.includes('10,000'), 'cash subpage')
    const faceRows = all('.settings.sub .row')
    const extraFaces = Array.from({length: 9 - faceRows.length}, () => faceRows[0].cloneNode(true))
    faceRows[0].parentElement.append(...extraFaces)
    assert(document.documentElement.scrollHeight <= innerHeight &&
      all('.settings.sub .row').at(-1).getBoundingClientRect().bottom <= innerHeight,
      'nine cash denominations fit without scrolling')
    extraFaces.forEach(el => el.remove())
    await click('新增')
    await input(q('form input'), '250')
    await click('保存')
    await checkNotice('保存成功')
    assert(q('.settings.sub').innerText.includes('250'), 'face saved')
    await click('返回存款账户')
    await click('管理补正')
    assert(trailPosition() === parentTrail, 'adjustments navigation matches parent')
    for (const name of ['加款', '扣款', '无变化']) {
      await click('新增')
      await input(q('form input'), name)
      assert(!q('form input[type=number]'), 'no setting amount')
      await click('保存')
      await checkNotice('保存成功')
    }
    assert(all('.settings .row').length === 3, 'adjustment names')
    await click('设定')
    assert(all('.menu button').length === 6, 'settings tab returns from nested section')
    assert(q('.folder button').innerText === 'About', 'About restored on settings home')
    const version = q('.folder').getBoundingClientRect()
    assert(version.right > innerWidth * .8 && version.bottom >= innerHeight - 24, 'About position')
    await openSection(2)
    q('.settings .row').click()
    await delay()
    await clickColor()
    async function clickColor() {
      assert(all('.swatches button').length === 8, '8 colors')
      assert(q('.chart-color input').value === '#485460', 'legacy charcoal')
      await input(q('.hex-color'), '#fff123')
      q('.hex-color').dispatchEvent(new FocusEvent('blur'))
      await delay()
      assert(q('.hex-color').value === '#FFF123', 'uppercase tag hex without duplicating hash')
      assert(q('.chart-color input').value === '#fff123', 'tag hex preview')
      await click('保存')
      await checkNotice('保存成功')
      const tag = q('.settings .tag-color')
      assert(tag.style.getPropertyValue('--tag-light') === '#fff123' &&
        getComputedStyle(tag).color === 'rgb(0, 0, 0)', 'custom tag contrast')
      tag.click()
      await delay()
      assert(q('.chart-color input').value === '#fff123', 'reopen custom tag')
      q('.chart-color button').click()
      await delay()
      assert(q('.chart-color input').value === '#485460', 'restore tag preset')
      q('.swatches button:last-child').click()
      await click('保存')
      await checkNotice('保存成功')
    }
    await click('返回设定')
    await openSection(1)
    const sections = all('.settings section')
    const categories = sections[0]
    {
      assert(getComputedStyle(q('.chart-dot'), '::after').content === 'none', 'plain category dot')
      const logo = q('nav strong > img')
      await logo.decode()
      assert(logo.getAttribute('src') === 'diary.ico' && logo.width === 36 && logo.height === 36,
        'desktop icon loaded at navigation size')
    }
    const foodRow = categories.querySelector('.row')
    foodRow.querySelector('.add-child').click()
    await delay()
    assert(q('.inherited-color .category-badge').innerText === '饮食' && !q('.chart-color'), 'parent color preview')
    await input(q('form input'), '早餐')
    await click('保存')
    await checkNotice('保存成功')
    assert(!q('.child-row .add-child') && q('.child-row .category-name').innerText === '早餐', 'one child level')
    foodRow.querySelector('.red').click()
    await dismiss('请先移动或删除')
    foodRow.click()
    await delay()
    const picker = q('.chart-color input')
    assert(q('.category-parent').disabled, 'parent with children cannot become a child')
    const originalColor = picker.value
    q('.swatches button:last-child').click()
    await delay()
    q('.chart-color button').click()
    await delay()
    assert(picker.value === originalColor, 'restore category color')
    await input(q('.hex-color'), '#abcd')
    assert(!q('.hex-error') && q('form .primary').disabled, 'partial hex waits for blur')
    q('.hex-color').dispatchEvent(new FocusEvent('blur'))
    await delay()
    assert(q('form .primary').disabled && q('.hex-error'), 'reject incomplete category hex')
    await input(picker, '#abcdef')
    assert(q('.hex-color').value === '#ABCDEF' && !q('.hex-error'), 'native picker sync')
    await input(q('.hex-color'), '123456')
    assert(picker.value === '#123456', 'category hex preview')
    await click('保存')
    await checkNotice('保存成功')
    categories.querySelector('h2 button').click()
    await delay()
    await input(q('form input'), '医疗')
    q('[aria-label=是否为收入类型]').click()
    await click('保存')
    await checkNotice('保存成功')
    const list = categories.querySelectorAll('.row')
    assert(q('.child-row .chart-dot').style.backgroundColor === 'rgb(18, 52, 86)', 'child follows color edit')
    assert(list[7].querySelector('small')?.innerText === '收入', 'income category saved')
    await drag(list[7], list[0])
    assert(categories.querySelector('.row').innerText.includes('医疗'), 'setting sort')
    categories.querySelector('h2 button').click()
    await delay()
    await input(q('form input'), longCategory)
    await click('保存')
    await checkNotice('保存成功')
    sections[1].querySelector('h2 button').click()
    await delay()
    await input(q('form input'), '药品')
    await selectCategory(q('form .category input'), '早餐')
    await selectCategory(q('form .category input'), '医疗')
    assert(q('form .category > .income-badge'), 'preset income label')
    await input(q('form input[type=number]'), '200')
    await click('保存')
    await checkNotice('保存成功')
    const savedPreset = q('.preset-name .category-badge')
    assert(savedPreset.innerText === '医疗', 'preset list category badge')
    savedPreset.click()
    await delay()
    assert(q('form .category-badge').style.backgroundColor === savedPreset.style.backgroundColor,
      'preset edit badge matches list')
    await click('取消')
    sections[1].querySelector('h2 button').click()
    await delay()
    await input(q('form input'), '金额待填')
    await click('保存')
    await checkNotice('保存成功')
    await click('首页')
    assert(
      q('.trend-period').innerText.includes('2025-12-03') && all('.plot rect').length === 2,
      '30 calendar days'
    )
    const plot = q('.plot')
    const box = plot.getBoundingClientRect()
    // Synthetic pointer events have no native pointer capture.
    plot.setPointerCapture = () => {}
    function point(type, x) {
      plot.dispatchEvent(
        new PointerEvent(type, {
          pointerId: 9,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
          clientX: box.right - (x * box.width) / 30,
          clientY: box.top + 20
        })
      )
    }
    point('pointerdown', 1.5)
    point('pointermove', 5)
    point('pointermove', 1.5)
    point('pointerup', 1.5)
    await delay()
    assert(q('.plot'), 'drag back to start does not open record')
    point('pointerdown', 1.5)
    point('pointerup', 1.5)
    await delay()
    assert(q('[type=date]').value === '2025-12-31', 'chart opens exact date')
    await click('返回')
    assert(q('.plot'), 'back to chart')
    const chartHeight = q('.trend').offsetHeight
    const todayHeight = q('.home > section:last-child').offsetHeight
    assert(todayHeight === chartHeight, 'today matches default chart height')
    await click('月度支出')
    assert(q('.share-item span').style.background === 'rgb(18, 52, 86)' &&
      getComputedStyle(q('.donut path')).stroke === 'rgb(18, 52, 86)', 'category color on legend and ring')
    assert(
      q('.donut b').innerText === '¥ -410.25' && all('.share-item').length === 2,
      'signed non-income entries'
    )
    assert(q('.share-net .profit')?.innerText === '+¥410.25', 'selected month net')
    assert(q('.donut small').innerText === '本月支出合计', 'monthly spending label')
    assert(q('.donut > button .share-period').innerText === '2026-01', 'month in ring')
    const center = q('.donut > button')
    assert(center.scrollHeight <= center.clientHeight && center.scrollWidth <= center.clientWidth,
      'month and total fit in ring')
    assert(q('.trend').offsetHeight === chartHeight, 'same chart height on tab switch')
    const shareList = q('.share-list')
    const extras = Array.from({length: 24}, () => q('.share-item').cloneNode(true))
    shareList.append(...extras)
    assert(q('.trend').offsetHeight > chartHeight && shareList.scrollHeight <= shareList.clientHeight + 1 &&
      q('.home > section:last-child').offsetHeight === todayHeight, 'only monthly card grows for many categories')
    extras.forEach(el => el.remove())
    const ring = q('.donut').getBoundingClientRect()
    const chart = q('.breakdown').getBoundingClientRect()
    const listBox = q('.share-list').getBoundingClientRect()
    const contentTop = Math.min(ring.top, listBox.top)
    const contentBottom = Math.max(ring.bottom, listBox.bottom)
    const topGap = contentTop - q('.trend-head').getBoundingClientRect().bottom
    const bottomGap = q('.trend').getBoundingClientRect().bottom - contentBottom
    assert(Math.abs(topGap - bottomGap) < 2, 'equal monthly overview vertical gaps')
    const stacked = listBox.top >= ring.bottom
    const rightGap = chart.right - (stacked ? ring.right : listBox.right)
    assert(Math.abs(ring.left - chart.left - rightGap) < 1, 'centered overview')
    if (!stacked) {
      assert(Math.abs(ring.width - Math.min(chart.width * 0.4, 260)) < 1, 'unchanged ring size')
      assert(
        Math.abs(listBox.width - Math.min(chart.width * 0.48, 242)) < 1,
        'unchanged list size'
      )
    }
    q('.donut path').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await delay()
    assert(selected('年份') === '2026' && selected('月份') === '01' &&
      selected('类别') === '饮食' && all('tbody tr').length === 1, 'ring category filter')
    assert(menu('类别').querySelector('summary').innerText.trim() === '饮食' &&
      !menu('类别').querySelector('input[value="早餐"]'), 'chart excludes child without entries')
    const badge = q('tbody .category-badge')
    {
      const style = getComputedStyle(badge)
      const categories = menu('类别')
      categories.querySelector('summary').click()
      await delay()
      const chip = categories.querySelector('input:checked + .category-badge')
      assert(chip?.innerText === '饮食' && getComputedStyle(chip).backgroundColor === style.backgroundColor &&
        getComputedStyle(chip).color === style.color, 'filter badge matches transaction category')
      assert(categories.querySelector('input[value=""] + .category-badge')?.innerText === '未分类',
        'uncategorized filter badge')
      categories.querySelector('summary').click()
      assert(badge.innerText === '饮食' && style.backgroundColor === 'rgb(18, 52, 86)' &&
        style.color === 'rgb(255, 255, 255)', 'category matches ring')
    }
    await click('首页')
    all('.share-item')[1].click()
    await delay()
    assert(menu('类别').querySelector('input:checked').value === '' &&
      all('tbody tr').length === 2, 'uncategorized filter')
    await click('首页')
    q('.share-net').click()
    await delay()
    assert(!menu('类别').querySelector('input:checked') && all('tbody tr').length === 3, 'monthly net filter')
    await click('首页')
    await checkPicker('.share-month input')
    q('[aria-label=上个月]').click()
    await delay()
    assert(q('.share-period').innerText === q('.share-month input').value, 'empty month caption follows selection')
    assert(q('.trend .empty') && q('.trend').offsetHeight === chartHeight, 'empty month keeps chart height')
    await input(q('.share-month input'), '2025-11')
    await click('余额图表')
    const wheel = async (deltaY) => {
      const plot = q('.plot')
      const rect = plot.getBoundingClientRect()
      const event = new WheelEvent('wheel', {
        clientX: rect.right - 1,
        deltaY,
        bubbles: true,
        cancelable: true
      })
      plot.dispatchEvent(event)
      assert(event.defaultPrevented, 'wheel stays inside chart')
      await delay()
      assert(
        q('.trend-ranges button[aria-pressed=true]')?.innerText === '7天' ||
          q('.point-info b').innerText === '2026-01-01　星期四',
        'wheel keeps date'
      )
    }
    await wheel(-100)
    assert(q('.trend-period').innerText.includes('2025-12-09'), 'zoom in to 24 days')
    await wheel(100)
    assert(q('.trend-period').innerText.includes('2025-12-03'), 'zoom out across year')
    await click('30天')
    await click('7天')
    await wheel(-100)
    assert(q('.trend-period').innerText.includes('2025-12-26'), 'seven day minimum')
    await click('30天')
    const axis = () => all('.grid-line span:last-child').map((el) => el.innerText).join('/')
    const fixedAxis = axis()
    const grid = all('.grid-line')
    assert(grid.length === 6 && grid.every((line, i) =>
      line.style.top === i * 20 + '%' && line.children.length === 2),
      'both axes have five equal intervals')
    await click('自定义')
    await checkPicker('[aria-label=图表开始日期]')
    await checkPicker('[aria-label=图表结束日期]')
    const startDate = q('[aria-label=图表开始日期]')
    const endDate = q('[aria-label=图表结束日期]')
    await input(startDate, '2099-12-31')
    assert(endDate.value === '2099-12-31', 'later start moves end')
    await input(endDate, '2000-01-01')
    assert(startDate.value === '2000-01-01', 'earlier end moves start')
    await input(startDate, '2026-01-01')
    assert(
      all('.plot rect').length === 1 && axis() === fixedAxis &&
        fixedAxis.startsWith('2,500/') && fixedAxis.endsWith('/-10,000'),
      'single day keeps fixed income axis'
    )
    q('.plot').dispatchEvent(new PointerEvent('pointermove', { clientX: 350 }))
    await delay()
    assert(
      q('.point-info b').innerText === '2026-01-01　星期四' &&
      q('.point-info').innerText.includes('21,234') &&
        q('.point-info').innerText.includes('-¥555'),
      'hover values'
    )
    await input(startDate, '2025-07-06')
    assert(q('.plot path') && all('.grid-line span').length === 12, '180 days keeps both axes')
    const dailySize = getComputedStyle(q('.trend-key span')).fontSize
    const dailyColors = all('.plot rect').map(el => getComputedStyle(el).fill)
    await input(startDate, '2025-07-05')
    assert(q('.month-key span').innerText === '月度余额' &&
      getComputedStyle(q('.month-key span')).fontSize === dailySize, 'monthly heading')
    const legendItems = all('.month-key span + span')
    assert(legendItems.map(item => item.innerText).join('/') === '增加/减少' && legendItems.every(item => {
      const style = getComputedStyle(item)
      return getComputedStyle(item, '::before').height === '12px' &&
        style.display === 'flex' && style.alignItems === 'center' && style.columnGap === '5px'
    }), 'monthly legend aligns markers and labels')
    assert(dailyColors[0] === 'rgb(128, 203, 179)' && dailyColors[1] === 'rgb(237, 146, 130)',
      'daily bar colors unchanged')
    assert(getComputedStyle(q('.month-key .trend-up')).color === totalColor &&
      getComputedStyle(all('.candles rect')[1]).fill === 'rgb(197, 32, 48)', 'monthly increase matches total and preserves custom red')
    assert(all('.candles rect').length === 2 && all('.candles line').length === 2 &&
      !q('.zero-line,.plot-dot,.plot path') && all('.grid-line span').length === 6,
      '181 days shows cross-year monthly candles on one axis')
    const candleBox = q('.plot').getBoundingClientRect()
    q('.plot').dispatchEvent(new PointerEvent('pointermove', { clientX: candleBox.right - 1 }))
    await delay()
    assert(q('.month-info')?.innerText.includes('21,234') &&
      q('.month-info').innerText.includes('-¥555'), 'monthly close and change')
    assert(all('.month-info div').map(el => el.innerText.slice(0, 4)).join('/') ===
      '月初余额/月末余额/最低余额/最高余额/余额变化', 'monthly tooltip labels')
    const monthlyPlot = q('.plot')
    monthlyPlot.setPointerCapture = () => {}
    const monthPointer = (type, x) => monthlyPlot.dispatchEvent(new PointerEvent(type, {
      pointerId: 9, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x
    }))
    const december = all('.candles rect')[0].getBoundingClientRect()
    const decemberCenter = december.left + december.width / 2
    monthPointer('pointerdown', decemberCenter)
    monthPointer('pointermove', decemberCenter - 15)
    monthPointer('pointerup', decemberCenter - 15)
    await delay()
    assert(q('.candles') && !q('.trend-back'), 'monthly drag does not navigate')
    const chartDates = () => all('.trend-dates input').map(el => el.value).join('/')
    const originalDates = chartDates()
    monthPointer('pointerdown', decemberCenter)
    monthPointer('pointerup', decemberCenter)
    await delay()
    assert(!q('.share-month') && q('.plot path') && q('.zero-line') &&
      q('[aria-label=图表开始日期]').value === '2025-12-31' &&
      q('[aria-label=图表结束日期]').value === '2025-12-31',
      'click candle to inspect its exact partial month on the balance chart')
    await click('月度支出')
    assert(q('.share-month input').value === '2025-12' && q('.share-period').innerText === '2025-12',
      'candle updates spending month without switching tabs')
    await click('余额图表')
    assert(q('[aria-label=图表开始日期]').value === '2025-12-31' &&
      q('[aria-label=图表结束日期]').value === '2025-12-31', 'keep candle range after switching back')
    assert(q('.trend-back'), 'return survives spending tab')
    const plotAfterSwitch = q('.plot')
    plotAfterSwitch.setPointerCapture = () => {}
    const switchedPointer = (type, x) => plotAfterSwitch.dispatchEvent(new PointerEvent(type, {
      pointerId: 11, clientX: x, button: 0, buttons: type === 'pointerup' ? 0 : 1
    }))
    const boxAfterSwitch = plotAfterSwitch.getBoundingClientRect()
    switchedPointer('pointerdown', boxAfterSwitch.right - 10)
    switchedPointer('pointermove', boxAfterSwitch.left + 10)
    switchedPointer('pointerup', boxAfterSwitch.left + 10)
    await delay()
    assert(q('.trend-back') && chartDates() === '2026-01-01/2026-01-01', 'return survives drag')
    plotAfterSwitch.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, clientX: boxAfterSwitch.right - 10 }))
    await delay()
    assert(q('.trend-back') && chartDates() !== '2026-01-01/2026-01-01', 'return survives zoom')
    await click('自定义')
    await input(q('[aria-label=图表开始日期]'), '2025-12-20')
    assert(q('.trend-back'), 'custom range and date edits preserve return')
    q('.trend-back').click()
    await delay()
    assert(!q('.trend-back') && q('.candles') && chartDates() === originalDates, 'restore exact candle dates')
    switchedPointer('pointerdown', decemberCenter)
    switchedPointer('pointerup', decemberCenter)
    await delay()
    assert(q('.trend-back'), 'second candle click')
    await input(q('[aria-label=图表结束日期]'), '2026-01-01')
    await input(q('[aria-label=图表开始日期]'), '2025-07-06')
    assert(!q('.candles') && q('.zero-line'), 'restore daily view')
    assert(all('.trend-ranges button').map(el => el.innerText).join('/') ===
      '7天/30天/90天/365天/全部/自定义', 'balance preset order')
    await click('365天')
    assert(!q('.trend-back'), 'explicit preset clears return')
    assert(q('.trend-ranges button[aria-pressed=true]').innerText === '365天' &&
      q('[aria-label=图表开始日期]').value === '2025-01-02' &&
      q('[aria-label=图表结束日期]').value === '2026-01-01' && q('.candles'),
      '365 calendar days with editable dates')
    const yearSelect = q('.trend-dates select')
    assert(all('.trend-dates input').every(el => el.offsetHeight === yearSelect.offsetHeight),
      'year selector matches date input height')
    assert(all('.trend-dates option:enabled').map(el => el.value).join() === '2026,2025',
      'only years with saved records')
    await input(yearSelect, '2025')
    assert(q('[aria-label=图表开始日期]').value === '2025-01-01' &&
      q('[aria-label=图表结束日期]').value === '2025-12-31' && q('.candles'), 'past calendar year')
    await input(yearSelect, '2026')
    assert(q('.zero-line') && !q('.candles') && q('.trend-dates select').value === '2026' &&
      q('[aria-label=图表开始日期]').value === '2026-01-01' &&
      q('[aria-label=图表结束日期]').value === '2026-01-01', 'short current year uses daily chart')
    await click('365天')
    await input(q('[aria-label=图表开始日期]'), '2025-12-31')
    assert(q('.zero-line') && !q('.candles') && !q('.trend-dates select'), 'edit dates from candle preset')
    await click('90天')
    assert(all('.plot rect').length === 2, 'range preset')
    await click('日记')
    {
      const original = q('.journal em').closest('.journal')
      const week = Array.from({ length: 7 }, () => {
        const card = original.cloneNode(true)
        card.querySelector('p').textContent = '第一行日记\n第二行日记'
        return card
      })
      original.before(...week)
      const bottom = week[6].getBoundingClientRect().bottom
      if (innerHeight >= 700) assert(bottom <= innerHeight, 'seven diaries fit ' + bottom + '/' + innerHeight)
      const height = week[0].offsetHeight
      week[1].querySelector('p').textContent = '一行日记'
      week[2].lastElementChild.replaceChildren()
      assert(week.every(card => card.offsetHeight === height && card.scrollHeight <= card.clientHeight),
        'empty, one-line and two-line entries share the same height')
      week[0].querySelector('p').textContent = '多行日记\n'.repeat(10)
      assert(week[0].offsetHeight > height && week[0].scrollHeight <= week[0].clientHeight, 'long diary expands')
      week.forEach(card => card.remove())
    }
    assert(all('.journal em').map(el => el.innerText).join('/') === '散步/旅行', 'journal matches editor tag order')
    assert(q('.journal em').style.getPropertyValue('--tag-light') === '#87cfeb', 'tag color')
    await click('首页')
    assert(q('main .title small').innerText.includes('　星期'), 'date spacing')
    assert(q('.stats b').innerText === '¥ 21,234', 'home corrected')
    await click('收支明细')
    const cat = '类别',
      account = '付款账户'
    const beforeCategory = all('.filter-menu input:checked').map(el => el.value).join(',')
    const beforeRows = all('tbody tr').length
    await choose(cat, '饮食')
    assert(menu(cat).querySelector('summary').innerText.trim() === '饮食' &&
      !menu(cat).querySelector('input[value="早餐"]'), 'only visible children selected')
    menu(cat).querySelector('input[value="饮食"]').click()
    await delay()
    assert(!menu(cat).querySelector('input:checked') && menu(cat).querySelector('summary').innerText.trim() === '全部类别' &&
      all('.filter-menu input:checked').map(el => el.value).join(',') === beforeCategory &&
      all('tbody tr').length === beforeRows, 'unchecking last visible category clears filter')
    await choose(cat, '饮食')
    assert(
      all('tbody tr').length === 1 && q('.table h2 b').innerText.includes('-¥850'),
      'category filter net'
    )
    assert(!menu(account).querySelector('input[value=bank]') && menu(account).querySelector('input[value=cash]'), 'account choices follow category')
    await click('清除筛选')
    assert(!q('.filter-menu input:checked') && q('.clear-filters').disabled, 'clear all filters')
    assert(
      all('tbody tr').length === 3 && q('.table h2 b').innerText.includes('+¥410.25'),
      'restored total'
    )
    await choose(cat, '饮食')
    await choose(account, 'cash')
    assert(all('tbody tr').length === 1, 'combined filter')
    await choose(cat, '饮食', '')
    assert(all('tbody tr').length === 2, 'two categories within cash')
    await choose(account, 'cash', 'bank')
    assert(all('tbody tr').length === 3, 'two accounts and two categories')
    await choose(account, 'cash')
    await choose(cat)
    assert(all('tbody tr').length === 2 && !q('.card-check'), 'cash has no confirmation')
    await choose(account, 'bank')
    assert(all('tbody tr').length === 1 && !q('.card-check input').checked, 'card filter')
    const cardRow = q('tbody tr')
    const fullName = q('#expense-tip')
    cardRow.dispatchEvent(new MouseEvent('mouseenter'))
    cardRow.cells[0].dispatchEvent(new MouseEvent('mouseenter'))
    assert(fullName.hidden, 'no tooltip over date')
    cardRow.cells[1].dispatchEvent(new MouseEvent('mouseenter', { clientX: innerWidth - 2 }))
    assert(!fullName.hidden && fullName.textContent === cardRow.cells[1].textContent.trim(), 'expense name')
    assert(fullName.getBoundingClientRect().right <= innerWidth, 'expense tooltip placement')
    cardRow.cells[1].dispatchEvent(new MouseEvent('mouseleave'))
    cardRow.cells[2].dispatchEvent(new MouseEvent('mouseenter'))
    assert(fullName.hidden, 'dismiss expense tooltip')
    q('.card-check input').click()
    await delay()
    await wait(() => q('.card-check input:checked:enabled'))
    await choose(account)
    assert(
      all('.card-check input').length === 1 && all('tbody tr')[1].querySelector('input:checked'),
      'filtered confirmation maps to original row'
    )
    await drag(all('th')[4], all('th')[0])
    assert(q('td').innerText.includes('-¥850'), 'expense order')
    await drag(q('th.card-check'), all('th')[1])
    assert(q('th.card-check').cellIndex === 1 && all('tbody tr')[1].cells[1].querySelector('input:checked'),
      'confirmation moves with its header')
    await choose(account, 'cash')
    assert(!q('.card-check'), 'moved confirmation hidden for cash')
    await choose(account)
    assert(q('th.card-check').cellIndex === 1, 'confirmation position restored')
    await click('其他记录')
    await drag(all('th')[2], all('th')[1])
    q('td').click()
    await delay()
    assert(all('.field input')[2].value === '3500', 'entry order unchanged')
    await click('设定')
    await openSection(2)
    await click('删除')
    await dismiss('确认删除', '确认删除')
    await checkNotice('删除成功')
    await wait(() => !q('.bottom-notice span'))
    if (matchMedia('(prefers-reduced-motion: no-preference)').matches)
      assert(noticeMotion.size === 2, 'notice enter and leave transitions')
    await click('返回设定')
    assert(!q('.theme-setting') && !q('main').innerText.includes('主题颜色'), 'no theme selector')
    q('.axis-setting').click()
    await delay()
    const [lower, upper] = all('[data-axis=change] .axis-limits input')
    assert(q('[data-axis=balance] .axis-limits input').disabled && !upper.disabled, 'default modes')
    assert(upper.value === '2500' && lower.value === '-10000', 'default limits')
    await input(upper, '-10000')
    await click('保存')
    await dismiss('上限必须大于下限')
    await click('恢复默认')
    assert(upper.value === '2500', 'reset limits')
    await input(upper, '8000')
    await input(lower, '-12000')
    await click('保存')
    await checkNotice('保存成功')
    await click('首页')
    const limits = all('.grid-line span:last-child').map((el) => el.innerText)
    assert(limits.join('/') === '8,000/4,000/0/-4,000/-8,000/-12,000', 'custom axis')
    assert(q('.zero-line').style.top === '40%', 'custom zero position')
    await click('设定')
    q('.axis-setting').click()
    await delay()
    all('[data-axis=balance] input')[1].click()
    all('[data-axis=change] input')[0].click()
    await delay()
    const [low, high] = all('[data-axis=balance] .axis-limits input')
    assert(!low.disabled && q('[data-axis=change] .axis-limits input').disabled, 'independent modes')
    await input(low, '10000')
    await input(high, '30000')
    await click('保存')
    await checkNotice('保存成功')
    await click('首页')
    assert(q('.grid-line span').innerText === '30,000' &&
      q('.grid-line span:last-child').innerText !== '8,000', 'manual balance and automatic net')
    assert(all('.grid-line span:last-child').every(el => !el.innerText.includes('.')),
      'automatic daily changes use whole labels')
    await click('设定')
    q('.axis-setting').click()
    await delay()
    all('[data-axis=change] input')[1].click()
    await delay()
    assert(q('[data-axis=change] .axis-limits input').value === '-12000', 'remember manual range')
    await click('保存')
    await checkNotice('保存成功')
    await switchLanguage('ja', '日記')
    assert(q('h1').innerText === '設定', 'Japanese settings')
    await switchLanguage('en', 'Diary')
    for (const index of [0, 1, 2, 3, 4, 6, 5]) {
      const pageButton = all('nav button')[index]
      pageButton.click()
      await delay()
      if (index === 6) {
        const width = q('.record-date').offsetWidth
        const days = ['Mon.', 'Tue.', 'Wed.', 'Thu.', 'Fri.', 'Sat.', 'Sun.']
        for (const [i, day] of days.entries()) {
          await input(q('.record-date input'), '2026-01-' + String(5 + i).padStart(2, '0'))
          assert(q('.record-weekday').innerText === day && q('.record-date').offsetWidth === width,
            'fixed English date width ' + day)
        }
      }
      assert(q('h1').innerText === pageButton.innerText.replace('＋','').trim(), 'English page ' + index)
    }
    await openSection(0)
    assert(q('main').innerText.includes('Cash') && q('main').innerText.includes('银行存款'), 'localized cash and original account')
    send('PASS write')
  } catch (e) {
    send(String(e) + ' ' + e.stack)
  }
})()

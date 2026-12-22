// Focus Streak page: history grid, freezes, mending, rest days and away periods.
// Rules are computed in streaks.py. This file only displays them and saves settings.
const streakPage = get('streakPage')
const statusNames = {focused:'Focused', freeze:'Freeze', mended:'Mended', rest:'Rest day', away:'Away', missed:'Missed'}
let lastStreak = ''

function openStreak() {
  if (!current) return
  lastStreak = ''
  get('streakBody').replaceChildren(element('p','Loading…'))
  get('streakMessage').textContent = ''
  if (!streakPage.open) streakPage.showModal()
  streakPage.scrollTop = 0
  update()
}

function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's') }

function streakSummary(info) {
  const flame = element('span','🔥')
  flame.setAttribute('aria-hidden','true')
  const big = block('streakBig', flame, element('b', info.streak), element('small', info.streak === 1 ? 'day streak' : 'day streak'))
  const hint = info.atRisk ? 'You missed yesterday. Finish ' + info.limits.mend + ' focus sessions today to mend your streak' +
      (info.todaySessions ? ' (' + info.todaySessions + ' done).' : '.') :
    info.todayDone ? 'Today counts. Nice work.' :
    info.streak ? 'Focus today to keep it going.' : 'Finish a focus session to start a streak.'
  const stats = block('streakStats',
    block('streakStat', element('b', plural(info.best, 'day')), element('small','Best')),
    block('streakStat', element('b', info.rules.protect ? info.freezesLeft + ' left' : 'Off'), element('small','Freezes this month')),
    block('streakStat', element('b', info.rules.protect ? (info.mendsLeft ? 'Available' : 'Used') : 'Off'), element('small','Mending this month')))
  const card = block('streakCard', big, element('p', hint), stats)
  if (info.atRisk) card.classList.add('atRisk')
  return card
}

function streakGrid(info) {
  // 53 columns of weeks, Monday at the top, ending with the current week.
  const today = info.today
  const end = offsetDate(today, 6 - mondayIndex(today))
  const start = offsetDate(end, -53 * 7 + 1)
  const grid = block('streakGrid')
  grid.setAttribute('role','img')
  const counts = {}
  for (const status of Object.values(info.days)) counts[status] = (counts[status] || 0) + 1
  grid.setAttribute('aria-label', 'Past year: ' + Object.entries(counts).map(([s,n]) => n + ' ' + statusNames[s].toLowerCase()).join(', '))
  const months = block('streakMonths')
  for (let week = 0; week < 53; week++) {
    const column = block('streakWeek')
    const first = offsetDate(start, week * 7)
    const label = element('span', '')
    for (let d = 0; d < 7; d++) {
      const key = offsetDate(first, d)
      if (key.endsWith('-01')) label.textContent = labelDate(key, {month:'short'})
      const cell = element('i', '')
      const status = key > today ? 'future' : info.days[key] || 'none'
      cell.dataset.status = status
      if (key === today) cell.classList.add('today')
      cell.title = labelDate(key, {weekday:'short', month:'short', day:'numeric', year:'numeric'}) +
        (statusNames[status] ? ' · ' + statusNames[status] : '')
      column.append(cell)
    }
    grid.append(column)
    months.append(label)
  }
  const legend = block('streakLegend', ...['focused','freeze','mended','rest','away'].map(s => {
    const mark = element('i','')
    mark.dataset.status = s
    return block('legendItem', mark, element('span', statusNames[s]))
  }))
  const scroller = block('streakScroll', grid, months)
  const section = block('streakCard', block('cardTitle', element('h3','History'),
    element('small','The days you focused, and what kept your streak going')), scroller, legend)
  requestAnimationFrame(() => { scroller.scrollLeft = scroller.scrollWidth })
  return section
}

async function saveStreak(change, message) {
  const rules = {...current.streakInfo.rules, ...change}
  get('streakMessage').textContent = ''
  if (await update('streak', rules)) {
    get('streakMessage').textContent = message
  } else {
    get('streakMessage').textContent = 'Could not save. Check the dates and limits, then try again.'
  }
}

function restDays(info) {
  const chosen = new Set(info.rules.restDays)
  const row = block('restRow', ...weekNames.map((day, i) => {
    const node = button(day, () => {
      if (chosen.has(i)) chosen.delete(i)
      else if (chosen.size >= info.limits.rest) {
        get('streakMessage').textContent = 'Choose up to ' + info.limits.rest + ' rest days. Remove one first.'
        return
      } else chosen.add(i)
      saveStreak({restDays:[...chosen]}, chosen.size ? 'Rest days saved.' : 'Rest days cleared.')
    })
    node.setAttribute('aria-pressed', String(chosen.has(i)))
    return node
  }))
  row.setAttribute('role','group')
  row.setAttribute('aria-label','Rest days')
  return block('streakOption', block('optionText', element('strong','Rest days'),
    element('small','Pick up to ' + info.limits.rest + ' days a week to take off. They never break your streak, and a session on one still counts.')), row)
}

function awayPeriods(info) {
  const list = block('awayList')
  for (const [from, to] of info.rules.away) {
    const days = Math.round((asDay(to) - asDay(from)) / 86400000) + 1
    const remove = button('Remove', async () => {
      if (!await ask('Remove this away period?', fmtRange(from, to) + ' will count normally again.', 'Remove')) return
      saveStreak({away: info.rules.away.filter(p => p[0] !== from)}, 'Away period removed.')
    })
    remove.setAttribute('aria-label', 'Remove away period ' + fmtRange(from, to))
    list.append(block('awayItem', element('span', fmtRange(from, to)), element('small', plural(days, 'day')), remove))
  }
  if (!info.rules.away.length) list.append(element('small','No away periods yet.'))
  const from = element('input',''), to = element('input','')
  for (const [field, label] of [[from,'Away from'],[to,'Away until']]) {
    field.type = 'date'
    field.required = true
    field.value = info.today
    field.setAttribute('aria-label', label)
  }
  const form = element('form','')
  form.className = 'awayForm'
  form.append(from, element('span','to'), to, element('button','Add'))
  form.lastChild.className = 'accent'
  form.onsubmit = e => {
    e.preventDefault()
    if (to.value < from.value) return get('streakMessage').textContent = 'The end date must be on or after the start date.'
    const length = Math.round((asDay(to.value) - asDay(from.value)) / 86400000) + 1
    if (length > info.limits.awayRun)
      return get('streakMessage').textContent = 'That is ' + length + ' days. Away periods last up to ' + info.limits.awayRun + ' days. Add a second period after it if you need more.'
    if (info.rules.away.some(([s, e]) => from.value <= e && to.value >= s))
      return get('streakMessage').textContent = 'These dates overlap an away period you already have.'
    saveStreak({away: [...info.rules.away, [from.value, to.value]]}, 'Away period saved.')
  }
  return block('streakOption', block('optionText', element('strong','Away'),
    element('small','For holidays, illness and exam weeks: up to ' + info.limits.awayRun + ' days at a time and ' +
      info.limits.awayYear + ' days a year. Sessions you finish still count.')), list, form)
}

function fmtRange(from, to) {
  const f = {month:'short', day:'numeric', year:'numeric'}
  return from === to ? labelDate(from, f) : labelDate(from, {month:'short', day:'numeric'}) + ' – ' + labelDate(to, f)
}

function protection(info) {
  const field = element('input','')
  field.type = 'checkbox'
  field.checked = info.rules.protect
  field.onchange = () => saveStreak({protect: field.checked}, field.checked ? 'Freezes and mending are on.' : 'Freezes and mending are off.')
  const label = element('label','')
  label.className = 'streakOption toggleRow'
  label.append(block('optionText', element('strong','Freezes and mending'),
    element('small','One freeze a month covers a missed day automatically. With no freeze left, ' + info.limits.mend +
      ' focus sessions the next day mend the gap, once a month.')), field)
  return label
}

function renderStreak(info) {
  const snapshot = JSON.stringify(info)
  if (snapshot === lastStreak) return
  lastStreak = snapshot
  get('streakTitle').textContent = practice ? 'Practice streak' : 'Focus Streak'
  get('streakBody').replaceChildren(streakSummary(info), streakGrid(info),
    element('h3','Days off'), element('p','Days you plan to skip never count against your streak.'),
    restDays(info), awayPeriods(info), element('h3','Protection'), protection(info))
}

get('streakInfo').onclick = () => get('streakAbout').showModal()
get('streakAbout').querySelector('[data-close]').onclick = () => get('streakAbout').close()

// UTC here is only for calendar arithmetic. Python supplies local date keys.
const dateKey = date => date.toISOString().slice(0, 10)
const asDay = key => new Date(key + 'T00:00:00Z')
function offsetDate(key, distance) {
  const day = asDay(key)
  day.setUTCDate(day.getUTCDate() + distance)
  return dateKey(day)
}
function monthStart(key, shift = 0) {
  const day = asDay(key)
  day.setUTCMonth(day.getUTCMonth() + shift, 1)
  return dateKey(day)
}
const mondayIndex = key => (asDay(key).getUTCDay() + 6) % 7
const labelDate = (key, format) => asDay(key).toLocaleDateString('en-US', {timeZone:'UTC', ...format})
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const calendar = get('calendar')
let range = '1', monthly, selected, historyData, previousHistory

function shortTime(seconds) {
  if (!seconds) return '0m'
  if (seconds < 60) return seconds + 's'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + 'm'
  return Math.floor(minutes / 60) + 'h' + (minutes % 60 ? String(minutes % 60).padStart(2, '0') : '')
}

function showCalendar(data) {
  const snapshot = JSON.stringify(data)
  if (snapshot === previousHistory) return
  previousHistory = snapshot
  historyData = data
  if (!monthly) monthly = monthStart(data.today)
  drawCalendar()
}

function openCalendar() {
  get('statsTitle').textContent = practice ? 'Practice statistics' : 'Statistics'
  previousHistory = null
  monthly = selected = null
  range = '1'
  historyData = null
  calendar.showModal()
  get('statsBody').scrollTop = 0
  update()
}

function describeDay(key) {
  selected = key
  const [seconds, count] = historyData.history[key] || [0,0]
  const date = labelDate(key, {month:'short', day:'numeric', year:'numeric'})
  get('detail').textContent = date + '  ·  ' + amount(seconds) + '  ·  ' + count + (count === 1 ? ' session' : ' sessions')
  for (const button of get('dates').children) {
    button.setAttribute('aria-pressed', button.dataset.date === key)
  }
}

function drawCalendar() {
  if (!historyData) return
  const {today, history, streak, best} = historyData
  const byMonth = range === 'month'
  const first = byMonth ? monthly : offsetDate(today, 1 - Number(range))
  const last = byMonth ? offsetDate(monthStart(monthly, 1), -1) : today
  const daily = range === '1'
  const weekly = range === '7'
  const keys = []
  for (let day = first; day <= last; day = offsetDate(day,1)) keys.push(day)

  // A rolling week starts on its own weekday. Longer grids align to Monday.
  const weekdays = get('weekdays')
  weekdays.hidden = get('dates').hidden = daily
  weekdays.replaceChildren(...Array.from({length:7}, (_,i) =>
    element('span',labelDate(offsetDate(first, i - (weekly ? 0 : mondayIndex(first))), {weekday:'short'}))))

  let total = 0, count = 0
  const peak = Math.max(1,...keys.map(key => history[key]?.[0] || 0))
  const focused = document.activeElement?.dataset.date
  const fragment = document.createDocumentFragment()
  for (const key of keys) {
    const [seconds, sessions] = history[key] || [0,0]
    const included = key >= first && key <= last && key <= today
    if (included) {
      total += seconds
      count += sessions
    }
    if (daily) continue
    const cell = element('button','')
    if (key === first && !weekly) cell.style.gridColumnStart = mondayIndex(first) + 1
    cell.dataset.date = key
    cell.classList.toggle('inRange', included)
    if (key === today) cell.setAttribute('aria-current','date')
    const future = key > today
    cell.disabled = future
    const label = key === today ? 'Today' : labelDate(key,
      key.endsWith('-01') || key === first ? {month:'short',day:'numeric'} : {day:'numeric'})
    cell.setAttribute('aria-label', key + ', ' + (future ? 'future' : amount(seconds)))
    cell.append(element('span',label), element('b',future ? '—' : shortTime(seconds)))
    cell.style.setProperty('--fill', (seconds / peak * 100) + '%')
    cell.onclick = () => describeDay(key)
    fragment.append(cell)
  }
  get('dates').replaceChildren(fragment)
  if (focused) get('dates').querySelector('[data-date="' + focused + '"]')?.focus({preventScroll:true})
  const brief = key => labelDate(key,{month:'short',day:'numeric'})
  const period = daily ? labelDate(today,{weekday:'long',month:'short',day:'numeric',year:'numeric'}) :
    byMonth ? labelDate(first,{month:'long',year:'numeric'}) :
    brief(first)+' – '+brief(last)+', '+last.slice(0,4)
  get('periodTime').textContent = amount(total)
  get('periodLabel').textContent = 'Focus time · '+period
  get('streakNote').textContent = !history[today] && streak
    ? 'Your streak runs through yesterday. Finish a focus session today to keep it going.'
    : 'Streaks count days with a completed focus session. Freezes, mending, rest days and away days keep them going. Select Current streak for details.'
  get('months').hidden = !byMonth
  get('monthName').textContent = labelDate(first, {month:'short', year:'numeric'})
  get('later').disabled = monthly >= monthStart(today)
  get('earlier').disabled = monthly <= '1970-01-01'
  get('rangeCount').textContent = count
  get('streak').textContent = streak + (streak === 1 ? ' day' : ' days')
  get('best').textContent = best + (best === 1 ? ' day' : ' days')
  const tabs = document.querySelectorAll('[data-range]')
  tabs.forEach((tab, i) => {
    tab.setAttribute('aria-pressed', tab.dataset.range === range)
    if (tab.dataset.range === range) tab.parentNode.style.setProperty('--index',i)
  })
  if (daily) {
    get('detail').textContent = count
      ? 'Average session · '+amount(Math.round(total / count))
      : 'No completed sessions today. Focus time is added when a session ends successfully.'
  } else {
    describeDay(selected && keys.includes(selected) ? selected : last < today ? last : today)
  }
  if (!reduced.matches) get('dates').animate([
    {opacity:0.55,transform:'translateY(5px)'}, {opacity:1,transform:'none'}
  ], {duration:220,easing:'ease-out'})
}

document.querySelectorAll('[data-range]').forEach(button => {
  button.onclick = () => {
    if (!historyData || range === button.dataset.range) return
    range = button.dataset.range
    selected = null
    drawCalendar()
  }
})
for (const id of ['earlier','later']) {
  get(id).onclick = () => {
    monthly = monthStart(monthly, id === 'earlier' ? -1 : 1)
    selected = null
    drawCalendar()
  }
}

get('streakOpen').onclick = () => typeof openStreak === 'function' ? openStreak() : notify('Restart Fieldwork to open the streak page.')

// Give short clicks and keyboard activations the same release feedback as taps.
document.addEventListener('click', event => {
  const target = event.target.closest('button:not(:disabled), a')
  if (!target || reduced.matches) return
  target.animate([{scale:'.955'}, {scale:'1.015',offset:.68}, {scale:'1'}],
    {duration:205, easing:'ease-out'})
}, true)


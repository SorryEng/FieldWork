// The server owns time. A revision prevents duplicate actions across tabs.
const get = id => document.getElementById(id)
const practice = new URLSearchParams(location.search).has('practice')
const mode = practice ? 'practice' : 'study'
let current, pollBusy = false, sending = false, serial = 0, toastTimeout
let chimes

function notify(message) {
  get('toast').textContent = message
  clearTimeout(toastTimeout)
  toastTimeout = setTimeout(() => get('toast').textContent = '', 4500)
}

function unlock() {
  try {
    chimes ??= new AudioContext()
    if (chimes.state === 'suspended') chimes.resume().catch(() => {})
  } catch {}
}
document.addEventListener('click', unlock, true)

function ring(level) {
  if (!chimes || chimes.state === 'closed') return notify('Sound unavailable in this browser.')
  for (const [i, pitch] of [523, 784].entries()) {
    const tone = chimes.createOscillator()
    const envelope = chimes.createGain()
    const at = chimes.currentTime + i * 0.18
    tone.frequency.value = pitch
    envelope.gain.setValueAtTime(level / 400, at)
    envelope.gain.linearRampToValueAtTime(0, at + 0.75)
    tone.connect(envelope).connect(chimes.destination)
    tone.start(at)
    tone.stop(at + 0.8)
  }
}

function clock(value) {
  const s = Math.max(0, Math.floor(value))
  const parts = [Math.floor(s / 60) % 60, s % 60]
  if (s >= 3600) parts.unshift(Math.floor(s / 3600))
  return parts.map(n => String(n).padStart(2, '0')).join(':')
}

function amount(seconds) {
  if (practice) return seconds + ' sec'
  return Math.floor(seconds / 60) + ' min' + (seconds % 60 ? ' ' + seconds % 60 + ' sec' : '')
}

function display(timer) {
  const changed = !current || timer.revision !== current.revision
  const config = timer.settings
  if (current && current.eventId !== timer.eventId) {
    notify(timer.event)
    const isBreak = timer.event === 'Break finished' || timer.event === 'Cycle complete'
    const level = isBreak ? config.breakVolume : config.volume
    if (config.sound && level) ring(level)
    sessionAlert(timer)
  }
  current = timer
  if (timer.calendar && get('calendar').open) showCalendar(timer.calendar)
  const done = timer.status === 'Complete'
  const watch = config.watch && timer.phase === 'Focus' && !done
  const seconds = done ? 0 : watch ? timer.elapsed : Math.ceil(timer.remaining)
  const text = clock(seconds)
  const [focus, short, long, rounds] = config.values
  get('mode').textContent = practice ? 'Practice · separate history' : config.preset
  get('details').textContent = practice ? '10 sec focus · 5 sec break · 8 sec long break' :
    focus + (config.watch ? ' min goal' : ' min focus') + ' · ' + short + ' min break · ' + long + ' min long break'
  get('editTime').setAttribute('aria-label','Customize timer, '+text)
  document.title = text + ' · Fieldwork'
  get('time').textContent = text
  get('time').classList.toggle('wide', text.length > 5)
  const heading = done ? 'Cycle complete' : timer.phase
  if (get('phase').textContent !== heading) get('phase').textContent = heading
  get('round').textContent = done ? timer.cycleSessions + ' saved' :
    '· ' + timer.round + '/' + rounds + (timer.status==='Paused'?' · Paused':'')
  get('total').textContent = amount(timer.total)
  get('count').textContent = timer.sessions
  const progress = done ? 100 : Math.min(100, 100 * timer.elapsed / timer.duration)
  document.querySelector('.dial').style.setProperty('--progress', progress + '%')
  get('toggle').textContent = {Running:'Pause', Paused:'Resume', Ready:'Start', Complete:'New cycle'}[timer.status]
  get('toggle').disabled = false
  get('reset').disabled = timer.status === 'Ready' && timer.round === 1 && timer.phase === 'Focus'
  get('restart').disabled = timer.status === 'Ready'
  get('finish').hidden = !watch || timer.status === 'Ready'
  document.querySelector('.secondary').hidden = done
  const links = timer.items.filter(x => x.id === timer.task || x.id === timer.habit)
  get('links').textContent = links.map(x => x.title).join(' · ')
  refreshPlanner(timer, changed)
  refreshHub(timer)
  refreshFocus(timer,changed)
  if(changed) syncBreakMusic()
}

async function update(action = 'read', options) {
  const reading = action === 'read'
  if (sending || (reading && pollBusy)) return false
  if (reading) pollBusy = true
  else sending = true
  const token = ++serial
  try {
    const response = await fetch('/timer', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({mode, action, options, revision:current?.revision, calendar:get('calendar').open, dashboard:get('dashboard').open && (action!=='read'||reportNeeded),
        visible:!document.hidden && document.hasFocus()}),
      signal: AbortSignal.timeout(5000)
    })
    if (response.status === 400) return false
    if (!response.ok) throw Error()
    const data = await response.json()
    if (token !== serial) return false
    display(data)
    get('error').textContent = ''
    return reading || data.applied
  } catch {
    if (token === serial) {
      get('error').textContent = 'Connection lost. Check that Python is running. Retrying…'
      get('toggle').disabled = true
    }
    return false
  } finally {
    if (reading) pollBusy = false
    else sending = false
  }
}

if (practice) {
  get('switch').href = '/'
  get('switch').textContent = 'Back to study'
}
get('toggle').onclick = () => update(current.status === 'Running' ? 'pause' :
  current.status === 'Complete' ? 'reset' : 'start')
function ask(title, message, label) {
  const panel = get('confirmPanel')
  const revision = current.revision
  get('question').textContent = title
  get('consequence').textContent = message
  get('proceed').textContent = label
  panel.returnValue = ''
  return new Promise(resolve => {
    panel.addEventListener('close', () => {
      if (panel.returnValue !== 'confirm') return resolve(false)
      if (revision !== current.revision) {
        notify('The timer changed. Check the current interval and try again.')
        return resolve(false)
      }
      resolve(true)
    }, {once:true})
    panel.showModal()
  })
}
for (const action of ['restart', 'skip', 'reset']) {
  get(action).onclick = async () => {
    if (!current) return
    const label = get(action).textContent
    const title = {skip:'Skip session',restart:'Restart interval',reset:'Reset all'}[action]
    const message = action==='skip' ? 'This ends the current session and jumps to the next one in the cycle. Continue?' :
      'Unfinished time will be discarded. Your saved sessions will stay.'
    if (await ask(title,message,label)) update(action)
  }
}
get('finish').onclick = async () => {
  if (current.elapsed < (practice ? 3 : 300)) return notify(practice ? 'Practice for at least 3 seconds.' : 'Focus for at least 5 minutes.')
  if (await ask('Finish this session?', 'Elapsed time is ' + clock(current.elapsed) + '. Your session ends when you confirm.', 'Finish')) update('finish')
}
document.addEventListener('visibilitychange', () => update())
window.addEventListener('DOMContentLoaded', () => {
  update()
  setInterval(() => update(), 1000)
})

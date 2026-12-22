// The server owns time. A revision prevents duplicate actions across tabs.
const get = id => document.getElementById(id)
const practice = new URLSearchParams(location.search).has('practice')
const mode = practice ? 'practice' : 'study'
let current, pollBusy = false, sending = false, serial = 0, toastTimeout
let chimes
// Must match VERSION in app.py. Python loads its code once, so updated files need a restart.
const PAGE_VERSION = '2026-12-20.2'

// Keep the same customized cat beside its messages, even over modal dialogs.
const catChat = get('catChat')
const speech = catChat.querySelector('.speech')
const openPanels = []
function placeCat() {
  const panel = !speech.hidden && openPanels.at(-1)
  const home = panel || document.body
  if (catChat.parentNode !== home) {
    catChat.removeAttribute('popover')
    home.append(catChat)
    if (panel) {
      catChat.popover = 'manual'
      catChat.showPopover()
    }
  }
}
const panelChanges = new MutationObserver(records => {
  for (const {target} of records) {
    const index = openPanels.indexOf(target)
    if (index !== -1) openPanels.splice(index, 1)
    if (target.open) openPanels.push(target)
  }
  placeCat()
})
document.querySelectorAll('dialog').forEach(panel => panelChanges.observe(panel,{attributeFilter:['open']}))

function refreshSpeech(talk = false) {
  speech.hidden = !get('toast').textContent && !get('alerts').childElementCount
  placeCat()
  if (speech.hidden || !talk || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  get('friend').animate([{transform:'translateY(0)'},{transform:'translateY(-6px) rotate(-6deg)'},{transform:'translateY(0)'}],{duration:420})
  catChat.querySelector('.chatMouth').animate([{opacity:0},{opacity:1},{opacity:0}],{duration:220,iterations:5})
  speech.animate([{opacity:0,transform:'scale(.94)'},{opacity:1,transform:'scale(1)'}],{duration:180})
}
function clearMessage() {
  clearTimeout(toastTimeout)
  get('toast').textContent = ''
  refreshSpeech()
}
get('quietCat').onclick = () => {
  if (get('toast').textContent) clearMessage()
  else get('alerts').firstElementChild?.click()
}
function notify(message) {
  const lines = {
    'Focus saved':'Nice work! I saved your focus session.',
    'Break finished':'Break finished. Ready for another round?',
    'Cycle complete':'You finished the whole cycle! Well done.',
    'Timer settings saved':'I saved your timer settings.'
  }
  get('toast').textContent = lines[message] || message
  clearTimeout(toastTimeout)
  refreshSpeech(true)
  toastTimeout = setTimeout(clearMessage, 5500)
}

function unlock() {
  try {
    chimes ??= new AudioContext()
    if (chimes.state === 'suspended') chimes.resume().catch(() => {})
  } catch {}
}
document.addEventListener('click', unlock, true)

// Browsers allow sound only after the first click. Automatic chimes before that stay silent
// instead of reporting an error; the Test buttons report a real failure.
function ring(level, preview = false) {
  if (preview) unlock()
  if (!chimes || chimes.state === 'closed') {
    if (preview) notify('Sound unavailable in this browser.')
    return
  }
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
  if (timer.streakInfo && get('streakPage').open) renderStreak(timer.streakInfo)
  const done = timer.status === 'Complete'
  const watch = config.watch && timer.phase === 'Focus' && !done
  const seconds = done ? 0 : watch ? timer.elapsed : Math.ceil(timer.remaining)
  const text = clock(seconds)
  const [presetFocus, short, long, rounds] = config.values
  const focus = (timer.focusDuration ?? (practice ? 10 : presetFocus * 60)) / (practice ? 1 : 60)
  get('mode').textContent = practice ? 'Practice · separate history' : config.preset
  get('details').textContent = practice ? focus + ' sec focus · 5 sec break · 8 sec long break' :
    amount(Math.round(focus * 60)) + (config.watch ? ' goal' : ' focus') + ' · ' + short + ' min break · ' + long + ' min long break'
  get('editTime').setAttribute('aria-label','Customize timer, '+text)
  // The tab shows the state at a glance when Fieldwork is in the background.
  document.title = (timer.status === 'Paused' ? '⏸ ' : '') + text + ' · ' +
    (done ? 'Cycle complete' : timer.phase) + ' · Fieldwork'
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
      body: JSON.stringify({mode, action, options, revision:current?.revision, calendar:get('calendar').open, streak:get('streakPage').open, dashboard:get('dashboard').open && (action!=='read'||reportNeeded),
        visible:!document.hidden && document.hasFocus()}),
      signal: AbortSignal.timeout(5000)
    })
    if (response.status === 400) return false
    if (!response.ok) throw Error()
    const data = await response.json()
    if (token !== serial) return false
    try {
      display(data)
      get('error').textContent = data.version === PAGE_VERSION ? '' :
        'Fieldwork was updated. Close the Fieldwork window, or press Ctrl+C in its terminal, then start it again.'
    } catch (error) {
      // A drawing problem is not a lost connection. Keep the timer usable and report it.
      console.error(error)
      get('error').textContent = data.version === PAGE_VERSION ? 'Part of the page could not be shown. Refresh to try again.' :
        'Fieldwork was updated. Close the Fieldwork window, or press Ctrl+C in its terminal, then start it again.'
    }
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
// Space starts or pauses the timer when no panel is open and focus is not on a control.
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
  if (!current || get('toggle').disabled || document.querySelector('dialog[open]')) return
  if (event.target.closest?.('input,textarea,select,button,a,[contenteditable],[role=slider]')) return
  event.preventDefault()
  get('toggle').click()
})
document.addEventListener('visibilitychange', () => update())
window.addEventListener('DOMContentLoaded', () => {
  update()
  setInterval(() => update(), 1000)
})

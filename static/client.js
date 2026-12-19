// Python owns the timer. This page only displays the latest server response.
const get = id => document.getElementById(id)
const practice = new URLSearchParams(location.search).has('practice')
const mode = practice ? 'practice' : 'study'
let revision = null
let busy = false
let action = 'start'

if (practice) {
  get('mode').textContent = 'Practice · separate history'
  get('details').textContent = '10 sec focus · 5 sec break · 8 sec long break'
  get('switch').href = '/'
  get('switch').textContent = 'Back to Classic'
}

function display(timer) {
  revision = timer.revision
  const done = timer.status === 'Complete'
  const seconds = done ? 0 : Math.ceil(timer.remaining)
  const text = [Math.floor(seconds / 60), seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
  document.title = text + ' · Fieldwork'
  get('time').textContent = text
  const heading = done ? 'Cycle complete' : timer.phase
  if (get('phase').textContent !== heading) get('phase').textContent = heading
  get('round').textContent = 'Round ' + timer.round + ' of 4 · ' + timer.status
  get('total').textContent = practice ? timer.total + ' sec' : timer.total / 60 + ' min'
  get('count').textContent = timer.sessions
  const progress = done ? 100 : 100 * (1 - timer.remaining / timer.duration)
  document.querySelector('.dial').style.setProperty('--progress', progress + '%')
  action = done ? 'reset' : timer.status === 'Running' ? 'pause' : 'start'
  get('toggle').textContent = {Running:'Pause', Paused:'Resume', Ready:'Start', Complete:'New cycle'}[timer.status]
  get('toggle').disabled = false
  get('reset').hidden = done
  get('reset').disabled = timer.status === 'Ready' && timer.round === 1 && timer.phase === 'Focus'
}

async function update(command = 'read') {
  if (busy && command === 'read') return
  const token = ++requestNumber
  busy = true
  try {
    const response = await fetch('/timer', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({mode, action:command, revision}),
      signal: AbortSignal.timeout(5000)
    })
    if (!response.ok) throw Error()
    const data = await response.json()
    if (token !== requestNumber) return
    display(data)
    get('error').textContent = ''
  } catch {
    if (token !== requestNumber) return
    get('error').textContent = 'Connection lost. Check that Python is running. Retrying…'
    get('toggle').disabled = get('reset').disabled = true
  } finally {
    if (token === requestNumber) busy = false
  }
}

let requestNumber = 0
get('toggle').onclick = () => update(action)
get('reset').onclick = () => {
  if (confirm('Reset this cycle? Finished sessions will stay in your history.')) update('reset')
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) update() })
update()
setInterval(() => { if (!document.hidden) update() }, 1000)

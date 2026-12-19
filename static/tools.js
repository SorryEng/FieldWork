// Drawer, timer preferences and study lists.
const drawer = get('drawer')
get('menu').onclick = () => {
  drawer.showModal()
  get('menu').setAttribute('aria-expanded', 'true')
}
drawer.onclose = () => get('menu').setAttribute('aria-expanded', 'false')
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => button.closest('dialog').close()
})
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close()
  })
}

// Reuse the same destinations and icons on the compact desktop rail.
const rail = element('nav','')
rail.id = 'quick'
rail.setAttribute('aria-label','Quick access')
for (const button of drawer.querySelectorAll('[data-page]')) {
  const name = button.dataset.page
  button.onclick = () => {
    if (drawer.open) drawer.close()
    if (name === 'timer') return get('toggle').focus()
    if (name === 'music') return openMusic()
    if (name === 'theme') return openThemes()
    if (!current) return notify('Waiting for the timer server.')
    if (name === 'prefs') return openHub()
    if (name === 'dashboard') return openDashboard()
    if (name === 'stats') return openCalendar()
    openList(name)
  }
  const icon = element('button','')
  icon.title = button.textContent
  icon.setAttribute('aria-label', button.textContent)
  icon.append(button.querySelector('svg').cloneNode(true))
  icon.onclick = button.onclick
  if (name === 'timer') icon.setAttribute('aria-current','page')
  rail.append(icon)
}
document.querySelector('main').prepend(rail)
get('quickStats').onclick = openCalendarFromTimer
function openCalendarFromTimer() {
  if (current) openCalendar()
}

function exitFocus() {
  document.body.classList.remove('immersive')
  get('exit').hidden = true
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
  get('full').focus()
}
get('full').onclick = async () => {
  document.body.classList.add('immersive')
  get('exit').hidden = false
  get('exit').focus()
  try { await document.documentElement.requestFullscreen() }
  catch { notify('Using distraction-free view. Press Escape to exit.') }
}
get('exit').onclick = exitFocus
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) exitFocus() })
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && document.body.classList.contains('immersive')) exitFocus()
})

function element(tag, text) {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

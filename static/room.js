// Preferences are local to this browser. The Python timer is independent.
const room = id => document.getElementById(id)
const preferences = ['fur', 'ribbon', 'song', 'volume']
let audio, volume, loop, beat = 0
const songs = [
  [60, 64, 67, 71, 69, 67, 64, 62, 57, 60, 64, 67, 65, 64, 60, 55],
  [62, 65, 69, 72, 76, 72, 69, 65, 58, 62, 65, 69, 67, 65, 62, 57]
]

function applyPreferences() {
  const style = document.documentElement.style
  style.setProperty('--fur', room('fur').value)
  style.setProperty('--ribbon', room('ribbon').value)
  room('bow').style.display = room('ribbon').value === 'none' ? 'none' : ''
  if (volume) volume.gain.setTargetAtTime(room('volume').value / 100, audio.currentTime, 0.05)
}

for (const name of preferences) {
  const field = room(name)
  try {
    const value = localStorage.getItem('fieldwork.' + name)
    if (value !== null) field.value = value
    if (field.selectedIndex === -1) field.selectedIndex = 0
  } catch {}
  field.oninput = () => {
    applyPreferences()
    if (name === 'song') beat = 0
    try { localStorage.setItem('fieldwork.' + name, field.value) } catch {}
  }
}
applyPreferences()
room('friend').onclick = room('customize').onclick = () => room('options').showModal()

// Original arpeggios with a gentle attack and fading harmonics.
function note(pitch, level) {
  const start = audio.currentTime
  const oscillator = audio.createOscillator()
  const gain = audio.createGain()
  oscillator.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(level, start + 0.055)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 2.9)
  oscillator.connect(gain).connect(volume)
  oscillator.start()
  oscillator.stop(start + 3)
}

function playBeat() {
  const melody = songs[room('song').selectedIndex]
  const pitch = melody[beat % melody.length]
  note(pitch, 0.22)
  note(pitch + 12, 0.035)
  if (beat % 8 === 0) note(pitch - 12, 0.18)
  beat++
}

room('play').onclick = async () => {
  const button = room('play')
  button.disabled = true
  try {
    if (loop) {
      clearInterval(loop)
      loop = null
      await audio.suspend()
      button.textContent = '▶'
      button.setAttribute('aria-label', 'Play music')
    } else {
      if (!audio) {
        audio = new AudioContext()
        volume = audio.createGain()
        volume.connect(audio.destination)
        volume.gain.value = room('volume').value / 100
      }
      await audio.resume()
      playBeat()
      loop = setInterval(playBeat, 660)
      button.textContent = 'Ⅱ'
      button.setAttribute('aria-label', 'Pause music')
    }
  } catch {
    button.textContent = '—'
    button.title = 'Music unavailable in this browser'
  } finally {
    button.disabled = false
  }
}

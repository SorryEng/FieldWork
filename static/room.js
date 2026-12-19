// Preferences are local to this browser. The Python timer is independent.
const room = id => document.getElementById(id)
const preferences = ['fur', 'ribbon', 'song']
let audio, volume, loop, beat = 0
const customSong = new Audio()
customSong.loop = true
function stopTrack() {
  customSong.pause()
  if (loop) {
    clearInterval(loop)
    loop = null
    audio.suspend()
  }
  room('play').textContent = '▶'
  room('play').setAttribute('aria-label','Play music')
}
const songs = [
  [60, 64, 67, 71, 69, 67, 64, 62, 57, 60, 64, 67, 65, 64, 60, 55],
  [62, 65, 69, 72, 76, 72, 69, 65, 58, 62, 65, 69, 67, 65, 62, 57]
]

function applyPreferences() {
  const style = document.documentElement.style
  style.setProperty('--fur', room('fur').value)
  style.setProperty('--ribbon', room('ribbon').value)
  room('bow').style.display = room('ribbon').value === 'none' ? 'none' : ''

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
    if (name === 'song') { stopTrack(); beat = 0 }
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
    if (loop || !customSong.paused) {
      stopTrack()
    } else if (room('song').selectedIndex >= songs.length) {
      await customSong.play()
      button.textContent = 'Ⅱ'
      button.setAttribute('aria-label','Pause music')
    } else {
      if (!audio) {
        audio = new AudioContext()
        volume = audio.createGain()
        volume.connect(audio.destination)
        syncBreakMusic()
      }
      await audio.resume()
      playBeat()
      loop = setInterval(playBeat, 660)
      button.textContent = 'Ⅱ'
      button.setAttribute('aria-label', 'Pause music')
    }
  } catch {
    button.textContent = '—'
    room('musicStatus').textContent = 'Music unavailable. Choose another track.'
  } finally {
    button.disabled = false
    updatePlaying()
  }
}

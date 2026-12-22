// Timer values are saved to SQLite. Display choices belong to this browser.
Object.assign(plannerIcons,{
  coffee:'M3 5h14v8a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6zM17 6h2a3 3 0 0 1 0 6h-2M3 22h15',
  moon:'M20 15A9 9 0 0 1 9 3a9.5 9.5 0 1 0 11 12Z',
  target:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M12 1v3M12 20v3M1 12h3m16 0h3',
  bolt:'M13 2 4 14h7l-1 8 10-13h-8z'
})
const timerFields = [
  ['Work session','backFocus',5,180,'#ef8577'],
  ['Short break','coffee',1,60,'#66e4d3'],
  ['Long break','moon',5,120,'#ac94ff'],
  ['Sessions until long break','target',2,8,'#ffca4d']
].map(([title,icon,min,max,tone],index)=>{
  const number=element('input','')
  const range=element('input','')
  number.type='number'
  number.id='v'+index
  number.required=true
  number.inputMode='numeric'
  range.type='range'
  range.id='duration'+index
  const label=element('label',title)
  label.htmlFor=number.id
  label.id=index===0?'focusLabel':'durationLabel'+index
  for(const input of [number,range]){
    input.min=min
    input.max=max
    input.step=1
    input.setAttribute('aria-labelledby',label.id)
  }
  const unit=index===3?'':' min'
  const badge=block('durationValue',number,unit)
  const heading=block('durationHeading',plannerIcon(icon),label,badge)
  const change=step=>{
    number.value=Math.max(min,Math.min(max,(number.valueAsNumber||min)+step))
    number.dispatchEvent(new Event('input'))
  }
  const minus=button('−',()=>change(-1))
  const plus=button('+',()=>change(1))
  minus.setAttribute('aria-label','Decrease '+title)
  plus.setAttribute('aria-label','Increase '+title)
  range.oninput=()=>{
    number.value=range.value
    number.dispatchEvent(new Event('input'))
  }
  const row=block('durationRow',heading,block('durationTrack',minus,range,plus))
  row.style.setProperty('--tone',tone)
  get('durationRows').append(row)
  number.sync=()=>{
    if(!number.validity.valid)return
    range.value=number.value
    range.setAttribute('aria-valuetext',number.value+unit)
    range.style.setProperty('--fill',100*(number.valueAsNumber-min)/(max-min)+'%')
    minus.disabled=number.valueAsNumber===min
    plus.disabled=number.valueAsNumber===max
  }
  number.addEventListener('input',number.sync)
  return number
})
const timerFlags = ['autoBreak','autoFocus','sound']
const timerFaces = ['Ring','Line','Digital','Pie']
let selectedPreset, selectedFace, watchMode, customValues, initialTimer

function setNavigationHidden(hidden) {
  document.body.classList.toggle('compactRail',hidden)
  storePref('hideNav',hidden?'on':'off')
}
function restoreDisplay() {
  document.body.dataset.face=pref('timerFace')||'Ring'
  document.body.classList.toggle('quietTop',pref('hideTop')==='on')
  document.body.classList.toggle('compactRail',pref('hideNav')==='on')
}
restoreDisplay()

function sessionAlert(data) {
  if (!document.hidden||pref('sessionAlerts')!=='on'||window.Notification?.permission!=='granted') return
  const key='lastAlert.'+mode
  if(pref(key)===String(data.eventId))return
  storePref(key,String(data.eventId))
  try { new Notification('Fieldwork',{body:data.event,tag:'fieldwork-'+mode+'-'+data.eventId}) } catch {}
}

function volumeControl(id,title) {
  const range=element('input','')
  range.type='range'
  range.id=id
  range.min=0
  range.max=100
  range.setAttribute('aria-label',title)
  const value=element('output','')
  value.htmlFor.add(id)
  const preview=()=>{ if (+range.value) ring(+range.value,true) }
  const step=delta=>{
    range.value=Number(range.value)+delta
    range.oninput()
  }
  range.oninput=()=>{value.value=range.value+'%'}
  const minus=button('−',()=>step(-5))
  const plus=button('+',()=>step(5))
  minus.setAttribute('aria-label','Lower '+title)
  plus.setAttribute('aria-label','Raise '+title)
  const test=button('Test',preview)
  test.setAttribute('aria-label','Test '+title)
  const heading=block('volumeHeading',element('strong',title),test,value)
  get('volumes').append(block('volumeBox',heading,block('volumeBar',minus,range,plus)))
}
volumeControl('alertVolume','Work sound')
volumeControl('breakVolume','Break sound')

function markCards(id,choice) {
  for(const node of get(id).children) node.setAttribute('aria-pressed',String(node.dataset.value===choice))
}
function setMethod(watch) {
  watchMode=watch
  get('watch').setAttribute('aria-pressed',String(watch))
  get('pomodoro').setAttribute('aria-pressed',String(!watch))
  get('focusLabel').textContent=watch?'Focus goal':'Work session'
  get('modeHint').textContent=watch?
    (practice?'Count up. Finish after 3 seconds, up to 60 seconds.':'Count up to your goal. Finish after 5 minutes, up to 3 hours.'):
    'Count down from your chosen focus time.'
}
get('watch').onclick=()=>setMethod(true)
get('pomodoro').onclick=()=>setMethod(false)
function setDurations(name,values) {
  selectedPreset=name
  timerFields.forEach((field,i)=>{
    field.value=values[i]
    field.sync()
  })
  get('durationPanel').hidden=!practice&&name!=='Custom'
  markCards('extraPreset',name)
  markCards('presetCards',name)
}
function makePreset(name,icon,values) {
  const node=button('',()=>{
    setDurations(name,name==='Custom'?customValues:values)
    if(name==='Custom') {
      const panel=get('durationPanel')
      if(panel.getBoundingClientRect().bottom>get('prefs').getBoundingClientRect().bottom)
        panel.scrollIntoView({block:'nearest',behavior:reduced.matches?'instant':'smooth'})
    }
  })
  node.dataset.value=name
  if(name==='Long focus'){
    node.textContent='Long focus · '+values[0]+' min'
    get('extraPreset').append(node)
    return
  }
  node.append(plannerIcon(icon),element('strong',name),element('small',values.slice(0,3).join('/')))
  get('presetCards').append(node)
}
for(const field of timerFields) field.oninput=()=>{
  selectedPreset='Custom'
  markCards('presetCards',selectedPreset)
  if(timerFields.every(input=>input.validity.valid)) {
    customValues=timerFields.map(input=>input.valueAsNumber)
    if(!practice)get('presetCards').firstChild.lastChild.textContent=customValues.slice(0,3).join('/')
  }
}
for(const face of timerFaces) {
  const node=button('',()=>{
    selectedFace=face
    markCards('faceCards',face)
  })
  node.dataset.value=face
  node.append(element('span','15:00'),element('strong',face))
  get('faceCards').append(node)
}

function populateTimer(config,reset=false) {
  setMethod(config.watch)
  const cards=get('presetCards')
  cards.replaceChildren()
  get('extraPreset').replaceChildren()
  cards.hidden=practice
  get('hint').textContent=practice?'Practice uses 10, 5 and 8 seconds. Switch to study to edit minutes.':
    'Focus 5–180 min · Short break 1–60 min · Long break 5–120 min · 2–8 rounds'
  for(const field of timerFields.slice(0,3)) {
    field.disabled=practice
    field.closest('.durationRow').hidden=practice
  }
  customValues=config.values.slice()
  if(!reset && config.preset!=='Custom' && !practice) {
    try {
      const saved=JSON.parse(pref('customMinutes')||'null')
      if(Array.isArray(saved)&&saved.length===4&&saved.every((v,i)=>Number.isInteger(v)&&v>=+timerFields[i].min&&v<=+timerFields[i].max))customValues=saved
    } catch {}
  }
  if(!practice) {
    makePreset('Custom','configPage',customValues)
    const icons=['backFocus','bolt','brand','read']
    Object.entries(current.presets).forEach(([name,values],i)=>makePreset(name,icons[i],values))
  }
  setDurations(config.preset,config.values)
  for(const key of timerFlags)get(key).checked=config[key]
  get('alertVolume').value=config.volume
  get('breakVolume').value=config.breakVolume
  get('alertVolume').oninput()
  get('breakVolume').oninput()
  selectedFace=reset?'Ring':document.body.dataset.face
  markCards('faceCards',selectedFace)
  get('hideTop').checked=!reset&&document.body.classList.contains('quietTop')
  get('hideNav').checked=!reset&&document.body.classList.contains('compactRail')
  get('screenMode').checked=!reset&&document.body.classList.contains('immersive')
  get('sessionAlerts').checked=!reset&&pref('sessionAlerts')==='on'&&window.Notification?.permission==='granted'
  get('sessionPermission').textContent=window.Notification?.permission==='denied'?
    'Browser notifications are blocked for this site.':'Browser alerts while Fieldwork is open'
  get('prefError').textContent=''
}

function openSettings() {
  if(!current||get('prefs').open)return
  initialTimer=JSON.stringify(current.settings)
  populateTimer(current.settings)
  get('prefs').showModal()
  get('prefs').scrollTop=0
}
get('settings').onclick=openSettings
get('editTime').onclick=openSettings
get('timerDefaults').onclick=()=>{
  populateTimer(current.defaults,true)
  get('prefs').scrollTop=0
  get('prefError').textContent='Defaults selected. Press Save to apply them.'
}

get('config').onsubmit=async event=>{
  event.preventDefault()
  const error=get('prefError')
  const old=current.settings
  if(JSON.stringify(old)!==initialTimer) {
    error.textContent='Settings changed in another tab. Close and reopen to refresh.'
    return
  }
  const next={...old,watch:watchMode,preset:selectedPreset,values:timerFields.map(f=>f.valueAsNumber),
    volume:+get('alertVolume').value,breakVolume:+get('breakVolume').value}
  for(const key of timerFlags) next[key]=get(key).checked
  const reset=next.watch!==old.watch||String(next.values)!==String(old.values)
  const active=current.status!=='Ready'||current.round>1||current.phase!=='Focus'
  if(reset&&active&&!await ask('Reset the cycle?','Changing the mode or timing discards unfinished time. Saved sessions will stay.','Apply'))return
  const save=get('saveTimer')
  save.disabled=true
  try {
    const alerts=get('sessionAlerts').checked
    if(alerts&&window.Notification?.permission!=='granted') {
      let granted=false
      try { granted=(await Notification.requestPermission())==='granted' } catch {}
      if(!granted){
        get('sessionAlerts').checked=false
        error.textContent='Browser alerts are unavailable. Press Save again to keep the other changes.'
        return
      }
    }
    if(JSON.stringify(current.settings)!==initialTimer||!get('prefs').open||!await update('configure',next)) {
      error.textContent='Could not save. Check the timer and try again.'
      return
    }
    storePref('timerFace',selectedFace)
    storePref('hideTop',get('hideTop').checked?'on':'off')
    storePref('hideNav',get('hideNav').checked?'on':'off')
    storePref('sessionAlerts',alerts?'on':'off')
    if(!practice)storePref('customMinutes',JSON.stringify(customValues))
    restoreDisplay()
    get('prefs').close()
    notify('Timer settings saved')
    if(get('screenMode').checked!==document.body.classList.contains('immersive')){
      if(get('screenMode').checked)get('full').click()
      else exitFocus()
    }
  } finally {save.disabled=false}
}

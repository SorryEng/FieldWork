// Personal settings stay in this browser. Reports use the active SQLite timer mode.
let reportNeeded = true, reportRows = [], lastReport = ''
const pref = key => loadPref(key) || ''
const filipino = () => pref('language')==='fil' || (!pref('language') && /^(fil|tl)/i.test(navigator.language))
const tr = (en, fil) => filipino() ? fil : en
const locale = () => filipino() ? 'fil-PH' : 'en-US'
function block(cls, ...children) {
  const box = element('div','')
  box.className=cls
  box.append(...children)
  return box
}
function choices(labels, value, onChange, title) {
  const select = element('select','')
  select.setAttribute('aria-label',title)
  for (const [key,label] of Object.entries(labels)) select.add(new Option(label,key))
  select.value=value
  select.onchange=()=>onChange(select.value)
  return select
}
function identity() {
  const name=pref('name')||'Student'
  // "Juan Dela Cruz" becomes JC; a single word keeps its first two letters.
  const words=name.trim().split(/\s+/).filter(Boolean)
  const initials=(words.length>1?[words[0],words.at(-1)].map(w=>Array.from(w)[0]).join(''):
    Array.from(name.trim()).slice(0,2).join('')).toUpperCase()
  const joined=pref('joined')||current.today
  if (!pref('joined')) storePref('joined',joined)
  return {name,handle:'@'+(pref('handle')||'student'),tint:pref('tint')||'#ffc68e',
    avatar:(pref('avatar')||initials)+(pref('flair')==='on'?'✦':''),
    since:asDay(joined).toLocaleDateString(locale(),{month:'short',year:'numeric',timeZone:'UTC'})}
}
function avatarBadge(user) {
  const badge=block('avatarBadge',user.avatar)
  badge.style.backgroundColor=user.tint
  badge.style.color=ink(user.tint)
  return badge
}
function ink(hex) {
  const [r,g,b]=hex.slice(1).match(/../g).map(v=>parseInt(v,16))
  return r*.3+g*.59+b*.11>150?'#201c23':'white'
}
function editProfile() {
  for (const id of ['handle','contact','avatar','tint','nickname']) {
    get(id).value=id==='tint'?identity().tint:pref(id==='nickname'?'name':id)
  }
  get('flair').checked=pref('flair')==='on'
  get('personal').showModal()
}
get('avatar').add(new Option('Initials',''))
for (const icon of ['🐱','🌱','🚀','🌙','🦊','🎧','🚗','📚','🐼','🌸']) get('avatar').add(new Option(icon,icon))
get('personalForm').onsubmit=e=>{
  e.preventDefault()
  for (const id of ['handle','contact','avatar','tint','nickname']) storePref(id==='nickname'?'name':id,get(id).value.trim())
  storePref('flair',get('flair').checked?'on':'off')
  applyProfile()
  get('personal').close()
  if (get('hub').open) renderHub()
  if (get('dashboard').open) renderBanner()
}

const systemDark=matchMedia('(prefers-color-scheme:dark)')
function appearance() {
  if (pref('automatic')==='on') storePref('palette',systemDark.matches?'blue':'gold')
  applyProfile()
}
systemDark.addEventListener('change',appearance)
appearance()

// A cache for user-selected files only. Never clear unrelated site data.
const mediaFiles = {}, mediaURLs = {}
async function mediaStore(kind, file) {
  const db=await new Promise((resolve,reject)=>{
    const req=indexedDB.open('fieldwork-media',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('assets')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('assets',file===undefined?'readonly':'readwrite')
      const table=tx.objectStore('assets')
      const req=file===undefined?table.get(kind):file?table.put(file,kind):table.delete(kind)
      tx.oncomplete=()=>resolve(file===undefined?req.result:file)
      tx.onabort=()=>reject(tx.error)
    })
  } finally { db.close() }
}
function applyMedia(kind,file,select=false) {
  if (mediaURLs[kind]) URL.revokeObjectURL(mediaURLs[kind])
  mediaFiles[kind]=file
  mediaURLs[kind]=file?URL.createObjectURL(file):''
  if (kind==='art') {
    if (select || (file&&!pref('scene'))) storePref('scene','imported')
    if (!file && pref('scene')==='imported') storePref('scene','sunset')
    applyScene()
    renderThemes()
  } else {
    const song=get('song')
    const wasImported=song.value==='imported'
    song.querySelector('[value="imported"]')?.remove()
    if(file)song.add(new Option(file.name,'imported'))
    if(select||wasImported||pref('song')==='imported') selectTrack(file?'imported':'Sunset notes',false)
    renderTracks()
  }
}
window.addEventListener('DOMContentLoaded',()=>{
for (const kind of ['art','track']) {
  mediaStore(kind).then(file=>{
    if (file) applyMedia(kind,file)
    if (get('hub').open) renderHub()
  }).catch(()=>get('hubMessage').textContent='Media storage is unavailable in this browser.')
}
})
function mediaPicker(kind) {
  const art=kind==='art'
  const input=element('input','')
  input.type='file'
  input.accept=art?'image/jpeg,image/png,image/webp,video/mp4,video/webm':'audio/*'
  input.onchange=async()=>{
    const file=input.files[0]
    if (!file) return
    try {
      let layout='Landscape'
      if (file.size>50*1024*1024) throw Error('Choose a file under 50 MB.')
      if (art&&!file.type.startsWith('video/')) {
        if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Use a PNG, JPG or WebP image.')
        const bitmap=await createImageBitmap(file)
        if (bitmap.height>bitmap.width) layout='Portrait'
        bitmap.close()
      } else {
        const probe=document.createElement(art?'video':'audio')
        if (!probe.canPlayType(file.type)) throw Error('Choose a supported media file.')
        const url=URL.createObjectURL(file)
        try {
          await new Promise((resolve,reject)=>{
            probe.onloadedmetadata=()=>art&&!probe.videoWidth?reject(Error('Select a video with a picture.')):resolve()
            probe.onerror=()=>reject(Error('This track cannot be played.'))
            probe.src=url
          })
          if (art && probe.videoHeight>probe.videoWidth) layout='Portrait'
        } finally { URL.revokeObjectURL(url) }
      }
      await mediaStore(kind,file)
      if (art) storePref('artLayout',layout)
      applyMedia(kind,file,true)
      renderHub()
      mediaMessage(art,art?'Background applied.':'Track selected. Use Play in Music.')
    } catch (error) {mediaMessage(art,error.message)}
  }
  input.click()
}
function cacheRow(kind) {
  const file=mediaFiles[kind]
  const title=kind==='art'?tr('Clear theme cache','Alisin ang larawan'):tr('Clear music cache','Alisin ang musika')
  const row=setting(kind==='art'?'themePage':'soundsPage',title,file?file.name+' · '+(file.size/1048576).toFixed(2)+' MB':tr('No saved file','Walang naka-save'),async()=>{
    if (!await ask(title+'?',file.name+' will be removed from this browser. Your original file stays on disk.','Remove')) return
    try {
      await mediaStore(kind,null)
      applyMedia(kind,null)
      renderHub()
      get('hubMessage').textContent='Saved copy removed.'
    } catch {get('hubMessage').textContent='Could not clear the saved copy.'}
  })
  row.disabled=!file
  return row
}
function setting(icon,title,description,control) {
  const action=typeof control==='function'
  const row=action?button('',control,'setting'):element('label','')
  row.className='setting'
  row.append(block('glyph',plannerIcon(icon)),block('settingText',element('strong',title),element('small',description)),action?element('b','›'):control)
  return row
}
function toggle(key,defaultOn=true) {
  const field=element('input','')
  field.type='checkbox'
  field.checked=pref(key)?pref(key)==='on':defaultOn
  field.onchange=()=>storePref(key,field.checked?'on':'off')
  return field
}
function openHub(scroll=false) {
  get('hubMessage').textContent=''
  renderHub()
  if (!get('hub').open) get('hub').showModal()
  get('hub').scrollTop=scroll?get('appearanceGroup').offsetTop-20:0
}
function renderHub() {
  const user=identity()
  const info=button('',openDashboard,'profileLink')
  info.append(avatarBadge(user),block('settingText',element('strong',user.name),element('small',user.handle),element('small',user.since)),element('b','›'))
  const perks=block('perks',element('h3',tr('Included with Fieldwork','Kasama sa Fieldwork')),
    block('chips',...['All-time statistics','Unlimited habits','Unlimited tasks','Custom background','Focus tracks','Avatar flair'].map(x=>element('span',x))),
    button(tr('View my progress','Tingnan ang progreso'),openDashboard,'accent'))
  const appearanceSelect=choices({auto:tr('Automatic','Awtomatiko'),gold:'Sunset gold',rose:'Sakura',blue:'Moonlight'},pref('automatic')==='on'?'auto':pref('palette')||'gold',v=>{
    storePref('automatic',v==='auto'?'on':'off')
    if (v!=='auto') storePref('palette',v)
    appearance()
  },'Appearance')
  const lang=choices({'':tr('System default','Ayon sa device'),en:'English',fil:'Filipino'},pref('language'),v=>{
    storePref('language',v)
    renderHub()
  },'Language')
  const prefs=block('group',
    setting('backFocus',tr('Timer settings','Orasan'),tr('Durations, rounds and chimes','Tagal, mga ikot at tunog'),openSettings),
    setting('themePage',tr('Appearance','Hitsura'),tr('Automatic follows your device color scheme','Sumusunod sa tema ng device'),appearanceSelect),
    setting('brand',tr('Custom background','Sariling larawan'),'PNG, JPG, WebP, MP4, WebM',()=>mediaPicker('art')),
    setting('soundsPage',tr('Import music','Magdagdag ng musika'),tr('One local track, up to 50 MB','Isang kanta, hanggang 50 MB'),()=>mediaPicker('track')),
    setting('manage',tr('Language','Wika'),tr('Settings and profile dashboard','Mga setting at profile'),lang))
  prefs.id='appearanceGroup'
  const time=button('',()=>openClock(time))
  setClock(time,pref('streakTime')||'20:00')
  time.onchange=()=>storePref('streakTime',time.value)
  const browser=toggle('browserAlerts',window.Notification?.permission==='granted')
  browser.onchange=async()=>{
    try {if (browser.checked) browser.checked=(await Notification.requestPermission())==='granted'}
    catch {browser.checked=false}
    storePref('browserAlerts',browser.checked?'on':'off')
    renderHub()
    if (!browser.checked) get('hubMessage').textContent='Browser alerts off. In-app alerts still work.'
  }
  const mask=toggle('hideProfile',false)
  mask.addEventListener('change',()=>{renderHub();applyProfile()})
  const privacy=toggle('diagnostics',false)
  privacy.onchange=()=>{
    storePref('diagnostics',privacy.checked?'on':'off')
    if (!privacy.checked) storePref('errors','')
    renderHub()
  }
  get('hubTitle').textContent=tr('Settings','Mga setting')
  get('preferences').replaceChildren(info,perks,
    block('group',setting('profilePage',tr('Local account','Lokal na profile'),tr('Name, username, email and avatar','Pangalan, email at avatar'),editProfile)),
    element('h3',tr('Preferences','Mga kagustuhan')),prefs,
    element('h3',tr('Notifications','Mga abiso')),
    block('group',setting('backFocus',tr('Focus reminders','Paalala sa pag-aaral'),'Keep Fieldwork open for reminders.',toggle('focusAlerts')),
      setting('habitPage',tr('Habit reminders','Paalala sa gawain'),'',toggle('habitAlerts')),
      setting('today',tr('Streak reminder','Paalala sa streak'),'Only if you focused yesterday and have not focused today.',toggle('streakAlerts',false)),
      setting('backFocus',tr('Reminder time','Oras ng paalala'),'Local time',time),
      setting('inbox',tr('Browser alerts','Abiso sa browser'),window.Notification?.permission||'Unavailable',browser)),
    element('h3',tr('Privacy','Pagkapribado')),
    block('group',setting('profilePage',tr('Local privacy','Pribadong profile'),'No online sharing. Hide personal details on the profile and settings screens.',mask),
    setting('statsPage',tr('Local diagnostics','Lokal na pagsusuri'),'Count browser errors on this device only. No reports sent. Errors recorded · '+(pref('errors')||0),privacy)),
    element('h3',tr('Storage','Imbakan')),block('group',cacheRow('track'),cacheRow('art')))
  if (pref('hideProfile')==='on') info.replaceChildren(plannerIcon('profilePage'),element('strong','Private profile'),element('b','›'))
}
window.addEventListener('error',()=>{if(pref('diagnostics')==='on') storePref('errors',String(Number(pref('errors'))+1))})


// Load the timeline only when the profile opens or the timer changes.
function refreshHub(data) {
  if (!pref('joined')) storePref('joined',data.today)
  document.querySelectorAll('.sideStreak').forEach(node=>node.textContent=data.focusStreak==null?'':'🔥 '+data.focusStreak)
  if (pref('streakAlerts')==='on' && !data.total && data.days[offsetDate(data.today,-1)] &&
      data.local>=(pref('streakTime')||'20:00')) alertOnce('streak'+data.today,'Keep your streak going with a focus session today.')
  if (!get('dashboard').open) return
  const revision=mode+data.revision+data.today
  if (data.report) {
    reportRows=data.report
    reportNeeded=false
    lastReport=revision
    renderBanner()
    renderCharts()
  } else if (revision!==lastReport) reportNeeded=true
}
function openDashboard() {
  if (get('dashboard').open) return
  get('dashTitle').textContent=tr('My profile','Aking profile')+(practice?' · Practice':'')
  get('banner').replaceChildren()
  get('charts').replaceChildren(element('p','Loading…'))
  get('dashboard').showModal()
  get('profileContent').scrollTop=0
  reportNeeded=true
  update()
}
function renderBanner() {
  const user=identity()
  const banner=get('banner')
  const streak=current.focusStreak??0
  banner.style.backgroundColor=user.tint
  banner.style.color=ink(user.tint)
  const hidden=pref('hideProfile')==='on'
  banner.replaceChildren(block('bigAvatar',hidden?'✦':user.avatar),
    block('bio',element('h2',hidden?'Private profile':user.name),element('p',hidden?'':user.handle+'  ·  '+user.since),
    button('🔥 '+streak+' '+tr(streak===1?'day':'days','araw')+'  ›',()=>typeof openStreak==='function'?openStreak():openCalendar())),
    button(tr('Edit avatar','Baguhin ang avatar'),editProfile,'editAvatar'))
}
const periods={trend:'7',weekday:'7'}
const ranges=()=>({'1':tr('Today','Ngayon'),'7':tr('7 days','7 araw'),'30':tr('30 days','30 araw'),'365':tr('Year','Taon'),all:tr('All time','Lahat')})
function chartCard(id,title,draw,wide=false) {
  const period=periods[id]||'1'
  const host=block('chartBody')
  function paint(range) {
    periods[id]=range
    const from=range==='all'?'':offsetDate(current.today,1-Number(range))
    const rows=reportRows.filter(r=>r.day>=from)
    host.replaceChildren()
    draw(host,rows,range)
  }
  const select=choices(ranges(),period,paint,title)
  paint(period)
  const header=block('chartHead',element('h3',title),select)
  header.firstChild.prepend(plannerIcon(({summary:'statsPage',trend:'trend',hour:'backFocus',weekday:'today',mix:'mix',tags:'tag',log:'log'})[id]))
  return block('chartCard'+(wide?' wide':''),header,host)
}
const sumTime=rows=>rows.reduce((sum,r)=>sum+r.seconds,0)
const focusRows=rows=>rows.filter(r=>r.phase==='Focus'&&r.done)
// Compare today with yesterday up to the same time of day.
function versusYesterday() {
  const yesterday=offsetDate(current.today,-1)
  const today=sumTime(focusRows(reportRows.filter(r=>r.day===current.today)))
  const before=sumTime(focusRows(reportRows.filter(r=>r.day===yesterday&&(r.end||'00:00')<=current.local)))
  const gap=Math.abs(today-before)
  if (!today&&!before) return ''
  if (gap<60) return '= '+tr('Same as yesterday at this time','Kapareho kahapon sa oras na ito')
  return (today>before?'↑ ':'↓ ')+shortTime(gap)+' '+(today>before?tr('more','higit'):tr('less','kulang'))+' '+tr('than yesterday at this time','kaysa kahapon sa oras na ito')
}
function summaryChart(host,rows,range) {
  const focus=focusRows(rows)
  const attempts=rows.filter(r=>r.phase==='Focus')
  const total=sumTime(focus)
  const pauses=attempts.filter(r=>r.pauses!==null)
  const icons=['','completed','backFocus','pause','habitPage']
  const stat=(label,value)=>{
    const measure=block('measure',element('b',value),element('small',label))
    const icon=icons.shift()
    if(icon)measure.prepend(plannerIcon(icon))
    return measure
  }
  const first=stat(tr('Focus time','Oras ng pag-aaral'),shortTime(total))
  const compare=range==='1'&&versusYesterday()
  if (compare) {
    const line=element('small',compare)
    line.className='compare '+(compare[0]==='↑'?'up':compare[0]==='↓'?'down':'')
    first.append(line)
  }
  host.append(block('metrics',first,
    stat(tr('Completed sessions','Natapos na sesyon'),focus.length+' / '+attempts.length),
    stat(tr('Average session','Karaniwang tagal'),shortTime(Math.round(total/(focus.length||1)))),
    stat(tr('Pauses recorded','Mga paghinto'),!pauses.length&&attempts.length?'—':pauses.reduce((n,r)=>n+r.pauses,0)),
    stat(tr('Break time','Oras ng pahinga'),shortTime(sumTime(rows.filter(r=>r.done&&r.phase!=='Focus'))))))
}
function graph(host,points,line) {
  const peak=Math.max(1,...points.map(p=>p.value))
  const plot=block('plot')
  const width=960, height=160
  const x=i=>width*(i+.5)/points.length
  const y=v=>height*(1-v/peak)
  if (line) {
    const ns='http://www.w3.org/2000/svg'
    const svg=document.createElementNS(ns,'svg')
    svg.setAttribute('viewBox','0 0 960 160')
    svg.setAttribute('preserveAspectRatio','none')
    const path=document.createElementNS(ns,'path')
    const curve=points.map((p,i)=>{
      if(!i)return 'M'+x(i)+' '+y(p.value)
      const middle=(x(i-1)+x(i))/2
      return 'C'+middle+' '+y(points[i-1].value)+' '+middle+' '+y(p.value)+' '+x(i)+' '+y(p.value)
    }).join(' ')
    path.setAttribute('d',curve)
    const area=document.createElementNS(ns,'path')
    area.setAttribute('d',curve+' L'+x(points.length-1)+' 160 L'+x(0)+' 160 Z')
    area.setAttribute('fill','#e67f7017')
    area.setAttribute('stroke','none')
    svg.append(area)
    path.setAttribute('vector-effect','non-scaling-stroke')
    svg.append(path)
    plot.append(svg)
  }
  const output=element('small','')
  const peakPoint=points.find(p=>p.value===peak)||points[0]
  const inspect=p=>output.textContent=p.label+' · '+amount(p.value)
  inspect(peakPoint)
  const step=Math.ceil(points.length/6)
  points.forEach((point,i)=>{
    const bar=button('',()=>inspect(point),'datum')
    bar.onmouseenter=bar.onfocus=()=>inspect(point)
    bar.setAttribute('aria-label',point.label+' '+amount(point.value))
    const shape=element('i','')
    shape.style.height=100*point.value/peak+'%'
    if (line) shape.className='dotPoint'
    bar.append(shape)
    if (!(i%step)||points.length<=7) bar.append(element('small',point.tick))
    plot.append(bar)
  })
  host.append(output,plot)
}
function trend(host,rows,range) {
  const first=range==='all'?rows.at(-1)?.day||current.today:offsetDate(current.today,1-Number(range))
  const count=Math.round((asDay(current.today)-asDay(first))/86400000)+1
  const size=Math.ceil(count/31)
  const points=[]
  for(let i=0;i<count;i+=size) {
    const day=offsetDate(first,i)
    const end=offsetDate(first,Math.min(count-1,i+size-1))
    points.push({label:day+(size>1?' – '+end:''),tick:labelDate(day,{month:'numeric',day:'numeric'}),value:0})
  }
  for(const row of focusRows(rows)) points[Math.floor((asDay(row.day)-asDay(first))/86400000/size)].value+=row.seconds
  graph(host,points,true)
}
function distribution(host,rows,hourly) {
  const points=Array.from({length:hourly?24:7},(_,i)=>{
    const label=hourly?String(i).padStart(2,'0')+':00':weekNames[i]
    return {label,tick:label,value:0}
  })
  for(const row of focusRows(rows)) points[hourly?Number(row.start.slice(11,13)):mondayIndex(row.day)].value+=row.seconds
  graph(host,points,false)
}
function mix(host,rows) {
  const completed=rows.filter(r=>r.done)
  const total=sumTime(completed)
  const legend=block('legend')
  const colors=['var(--gold)','#65dec9','#a39bec']
  const slices=['Focus','Short break','Long break'].map((phase,i)=>{
    const value=sumTime(completed.filter(r=>r.phase===phase))
    return {phase,value,percentage:total?value/total*100:0,color:colors[i]}
  })
  const center=element('strong',''), caption=element('small','')
  const ring=block('mixRing',center,caption)
  // Pointing at a row highlights its slice and shows its share in the middle.
  function paint(active=0) {
    let stop=0
    const parts=slices.map((slice,i)=>{
      const start=stop
      stop+=slice.percentage
      const color=i===active?slice.color:'color-mix(in srgb,'+slice.color+' 28%,#1d1d25)'
      return color+' '+start+'% '+stop+'%'
    })
    if (total) ring.style.background='conic-gradient('+parts.join(',')+')'
    center.textContent=total?Math.round(slices[active].percentage)+'%':'—'
    caption.textContent=total?slices[active].phase:''
    legend.querySelectorAll('.legendLine[data-index]').forEach(line=>line.classList.toggle('active',+line.dataset.index===active))
  }
  slices.forEach((slice,i)=>{
    const mark=element('i','')
    mark.style.background=slice.color
    const line=block('legendLine',mark,element('span',slice.phase),element('b',shortTime(slice.value)),element('small',Math.round(slice.percentage)+'%'))
    line.dataset.index=i
    line.tabIndex=0
    line.onmouseenter=line.onfocus=()=>paint(i)
    line.onmouseleave=line.onblur=()=>paint(0)
    legend.append(line)
  })
  legend.append(block('legendLine',element('span',tr('Total','Kabuuan')),element('b',shortTime(total))))
  host.append(block('mixBox',ring,legend))
  paint(0)
}
function byTag(host,rows) {
  const focus=focusRows(rows)
  const tags=block('tagGrid')
  for (const tag of current.tags) {
    const time=sumTime(focus.filter(r=>r.tag===tag))
    tags.append(block('tagMetric',block('chartHead',element('span',tag),element('small',shortTime(time))),progress(time,Math.max(1,sumTime(focus)))))
  }
  host.append(tags)
}
function sessions(host,rows) {
  if (!rows.length) return host.append(element('p',tr('No sessions in this period.','Wala pang sesyon.')))
  if (rows.some(r=>r.pauses===null)) host.append(element('p','Earlier records have estimated start times (≈). Pause counts and breaks were not recorded.'))
  let index=0, lastDay=''
  const more=button('Show more',appendRows)
  function appendRows() {
    more.remove()
    for (const row of rows.slice(index,index+30)) {
      if (row.day!==lastDay) {
        lastDay=row.day
        const label=row.day===current.today?tr('Today','Ngayon'):row.day===offsetDate(current.today,-1)?tr('Yesterday','Kahapon'):
          labelDate(row.day,{weekday:'long',month:'short',day:'numeric',...(row.day.slice(0,4)!==current.today.slice(0,4)?{year:'numeric'}:{})})
        host.append(element('h4',label))
        host.lastChild.className='logDay'
      }
      const status=element('small',row.done?tr('Completed','Tapos'):tr('Ended early','Natapos nang maaga'))
      status.className='badge '+(row.done?'done':'early')
      const entry=block('logEntry',element('strong',row.phase),element('small',(row.pauses===null?'≈ ':'')+row.start.slice(11)),
        element('span',shortTime(row.seconds)+' / '+shortTime(row.target)),status)
      entry.dataset.phase=row.phase
      if(row.phase==='Focus') entry.append(choices(Object.fromEntries(current.tags.map(t=>[t,t])),row.tag,async tag=>{
        if (!await update('tag',{tag,id:row.id})) {reportNeeded=true;notify('Could not save tag.')}
      },'Session tag'))
      host.append(entry)
    }
    index+=30
    if (index<rows.length) host.append(more)
  }
  appendRows()
}
function renderCharts() {
  get('charts').replaceChildren(
    chartCard('summary',tr('Summary','Buod'),summaryChart,true),
    chartCard('trend',tr('Focus trend','Takbo ng pag-aaral'),trend,true),
    chartCard('hour',tr('Focus by start hour','Oras ng pagsisimula'),(h,r)=>distribution(h,r,true)),
    chartCard('weekday',tr('Focus by weekday','Pag-aaral bawat araw'),(h,r)=>distribution(h,r,false)),
    chartCard('mix',tr('Session mix','Mga uri ng sesyon'),mix),
    chartCard('tags',tr('Focus by tag','Pag-aaral ayon sa tag'),byTag),
    chartCard('log',tr('Sessions','Mga sesyon'),sessions,true))
}


// Planner navigation and record selection. SQLite remains the source of truth.
const symbols = ['↻','🏃','🚶','🏋','🚲','🧘','🧠','☾','♥','🌱','🔥','🍽','☕','🩹','📖','✎','🎓','🌎','♫','🎨','💻','☀','₱','👥','🐾','⌂','📵','⊘']
const weekNames = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const views = {inbox:'Inbox', todo:'To Do', completed:'Completed', log:'Logbook', today:'Today', manage:'Manage'}
let page, section, selectedId, selectedDate, lastRender, editingId, draft, recapId
const list = get('list')
const isHabit = () => page === 'habit'
const unit = () => practice ? 'seconds' : 'minutes'
const targetSeconds = item => item.target * (practice ? 1 : 60)
const eligible = (item,key) => key >= item.since && (item.schedule !== 'days' || item.weekdays.includes(mondayIndex(key)))
const timeLabel = value => {
  const [h,m] = value.split(':')
  return (+h % 12 || 12) + ':' + m + (+h < 12 ? ' AM' : ' PM')
}
function button(text, handler, cls = '') {
  const node = element('button',text)
  node.type = 'button'
  node.className = cls
  node.onclick = handler
  return node
}
function progress(value, maximum) {
  const bar = document.createElement('progress')
  bar.max = maximum
  bar.value = Math.min(value,maximum)
  bar.setAttribute('aria-label',value + ' of ' + maximum)
  return bar
}
const plannerIcons = {
  brand:'M12 21V11M12 16Q3 16 3 6Q12 6 12 16M12 12Q12 3 21 3Q21 12 12 12',
  backFocus:'M9 2h6M12 2v3M18 7l2-2M12 9v5M20 13a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  taskPage:'M3 6l2 2 4-5M3 16l2 2 4-5M12 6h9M12 16h9',
  habitPage:'M4 10V6h16l-3-3M20 6l-3 3M20 14v4H4l3 3M4 18l3-3',
  statsPage:'M4 20V10M12 20V4M20 20v-7',
  inbox:'M3 12l3-8h12l3 8v8H3zM3 12h5l2 3h4l2-3h5',
  todo:'M3 6h1M3 12h1M3 18h1M8 6h13M8 12h13M8 18h13',
  completed:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6',
  log:'M3 4h18v4H3zM5 8v12h14V8M12 11v6m-3-3 3 3 3-3',
  today:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4',
  manage:'M3 8l9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5',
  themePage:'M9 13L19 3q3-1 2 2L11 15M10 16q0 6-8 5c3-2 0-8 6-7z',
  soundsPage:'M9 17V6l11-3v12M9 17a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 15a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  configPage:'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  profilePage:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0z'
}
function plannerIcon(name) {
  const ns='http://www.w3.org/2000/svg'
  const icon=document.createElementNS(ns,'svg')
  icon.setAttribute('viewBox','0 0 24 24')
  icon.setAttribute('aria-hidden','true')
  const path=document.createElementNS(ns,'path')
  path.setAttribute('d',plannerIcons[name])
  icon.append(path)
  return icon
}
list.querySelector('.side h2').prepend(plannerIcon('brand'))
for (const id of ['backFocus','taskPage','habitPage','statsPage','configPage','soundsPage']) {
  get(id).prepend(plannerIcon(id))
}
function openList(kind) {
  page = kind
  selectedDate = current.today
  selectSection(isHabit() ? 'today' : 'todo')
  if (!list.open) list.showModal()
}
function selectSection(name) {
  section = name
  selectedId = lastRender = null
  get('listError').textContent = ''
  get('instructions').hidden = true
  list.classList.remove('showDetails')
  renderEntries()
}
function matches(item, view, date = selectedDate) {
  if (item.kind !== page) return false
  if (page === 'task') return view === (item.archived ? 'log' : item.done ? 'completed' : item.inbox ? 'inbox' : 'todo')
  return view === 'manage' || (!item.done && eligible(item, date))
}
function weekly(item, day) {
  const start = offsetDate(day,-mondayIndex(day))
  const row = element('div','')
  row.className = 'weekRow'
  for (let i=0;i<7;i++) {
    const key = offsetDate(start,i)
    const cell = element('span',weekNames[i])
    cell.dataset.state = !eligible(item,key) ? 'off' : item.hits.includes(key) ? 'hit' :
      item.skipped.includes(key) ? 'skip' : 'open'
    cell.title = key + ' · ' + cell.dataset.state
    if (key === current.today) cell.classList.add('now')
    row.append(cell)
  }
  return row
}
function renderEntries() {
  if (!page) return
  const signature = JSON.stringify([current.items,current.task,current.habit,current.today,selectedDate,selectedId,section])
  if (signature === lastRender) return
  lastRender = signature
  const habit = isHabit()
  const items = current.items.filter(x=>matches(x, section))
  const dayCount = date => {
    const scheduled = current.items.filter(x=>matches(x,'today',date))
    return scheduled.filter(x=>x.hits.includes(date)).length + ' of ' + scheduled.length
  }
  get('taskPage').classList.toggle('chosen',!habit)
  get('habitPage').classList.toggle('chosen',habit)
  get('listTitle').textContent = habit ? section === 'today' ? 'Habits' : 'Manage habits' : views[section]
  get('score').textContent = section === 'today' ? dayCount(selectedDate) : items.length
  get('newItem').hidden = ['log','completed'].includes(section)
  get('newItem').textContent = habit ? '+ New habit' : section === 'inbox' ? '+ Idea' : '+ Task'
  get('instructions').textContent = habit ?
    'Select a date to review it. Mark a routine done, skip it, or pin a focus goal. Weekly goals count different days.' :
    'Capture ideas in Inbox. Move them to To Do, pin one to Focus, then archive finished work in Logbook.'
  const filters = get('filters')
  filters.replaceChildren()
  for (const view of habit ? ['today','manage'] : ['inbox','todo','completed','log']) {
    const node = button(views[view],()=>{if(view==='today')selectedDate=current.today;selectSection(view)})
    node.classList.toggle('chosen',view === section)
    node.append(element('span', view==='today' ? dayCount(current.today) : current.items.filter(x=>matches(x,view)).length))
    node.prepend(plannerIcon(view))
    filters.append(node)
  }
  const strip = get('dayStrip')
  strip.replaceChildren()
  strip.hidden = section !== 'today'
  if (!strip.hidden) {
    for (let i=-6;i<=6;i++) {
      const key = offsetDate(current.today,i)
      const cell = button(weekNames[mondayIndex(key)],()=>{selectedDate=key;selectSection('today')})
      cell.append(element('b',Number(key.slice(-2))))
      cell.setAttribute('aria-label',key)
      cell.classList.toggle('chosen',key===selectedDate)
      if (key===current.today) cell.classList.add('now')
      strip.append(cell)
    }
    strip.scrollLeft = Math.max(0,(strip.scrollWidth-strip.clientWidth)/2)
  }
  const entries = get('entries')
  entries.replaceChildren()
  if (!items.length) {
    const empty = element('div','')
    empty.className = 'empty'
    const emptyTitles = {log:'No archived tasks',completed:'No completed tasks',inbox:'Your inbox is clear',todo:'No planned tasks',today:'No habits scheduled',manage:'No habits yet'}
    empty.append(element('b',''),element('h3',emptyTitles[section]),
      element('p',section==='log'?'Archived work keeps its subtasks and study time.':get('instructions').textContent))
    if (!['log','completed'].includes(section)) empty.append(button(get('newItem').textContent,()=>openEditor(),'accent'))
    empty.querySelector('b').replaceChildren(plannerIcon(habit?'habitPage':section))
    entries.append(empty)
  }
  for (const item of items) {
    const row = element('article','')
    row.classList.toggle('selected',item.id===selectedId)
    const heading = element('div','')
    heading.className = 'itemHeading'
    const hit = habit ? item.hits.includes(selectedDate) : item.done
    const skipped = habit && item.skipped.includes(selectedDate)
    if (!item.archived && (!habit || (section==='today' && selectedDate <= current.today))) {
      const check = button(hit?'✓':skipped?'–':'',()=>habit ?
        changeItem('mark',item,{date:selectedDate,mark:hit||skipped?'undo':'done'}) : changeItem('toggle',item),'tick')
      check.setAttribute('aria-label',(hit?'Undo ':'Complete ')+item.title)
      check.classList.toggle('hit',hit)
      check.disabled = habit && !item.manual && !skipped && !item.marks[selectedDate]
      if (check.disabled) check.title = hit ? 'Focus goal reached' : 'Pin this habit to earn focus time'
      heading.append(check)
    }
    const title = button((habit ? symbols[item.icon]+'  ':'')+item.title,()=>{
      selectedId = item.id
      list.classList.add('showDetails')
      renderEntries()
    },'itemName')
    heading.append(title,element('span',current[page]===item.id?'Pinned':item.done?(habit?'Archived':'Done'):'›'))
    row.append(heading)
    if (habit) {
      if (item.cue) row.append(element('p',item.cue))
      if (!item.manual) row.append(element('p',amount(item.history[selectedDate]||0)+' of '+amount(targetSeconds(item))))
      if (item.schedule==='weekly') row.append(element('p',item.weekCount+' of '+item.times+' days this week'))
      row.append(weekly(item,selectedDate))
    } else if (!item.inbox) {
      row.append(element('p',amount(item.seconds)+' of '+amount(targetSeconds(item))+' · '+item.subs.filter(x=>x.done).length+'/'+item.subs.length+' subtasks'),
        progress(item.seconds,targetSeconds(item)))
    }
    entries.append(row)
  }
  renderInspector(items.find(x=>x.id===selectedId))
}

async function changeItem(operation,item,extra={}) {
  const ok = await update('item',{operation,kind:page,id:item?.id||'',...extra})
  const message = ok ? '' : 'Could not save. Check the fields and try again.'
  get('listError').textContent = message
  if (!ok) notify(message)
  if (ok && operation==='pin') list.close()
  if (ok && !current.items.some(x=>x.id===selectedId && matches(x,section))) {
    selectedId = null
    list.classList.remove('showDetails')
  }
  return ok
}

function renderInspector(item) {
  const panel = get('inspector')
  panel.replaceChildren()
  if (!item) {
    const empty = element('div','')
    empty.className='empty'
    empty.append(element('b',''),element('p',isHabit()?'Choose a habit to see its history and streak.':'Choose a task to see its subtasks and focus time.'))
    empty.querySelector('b').replaceChildren(plannerIcon(isHabit()?'habitPage':'taskPage'))
    panel.append(empty)
    return
  }
  panel.append(button('← Back',()=>list.classList.remove('showDetails'),'detailBack'))
  panel.append(element('h2', (isHabit()?symbols[item.icon]+' ':'')+item.title))
  const controls = element('div','')
  controls.className='itemActions'
  if (!item.archived && !item.done && !item.manual && eligible(item,current.today)) {
    const pinned = current[page]===item.id
    controls.append(button(pinned?'Unpin':'Pin to timer',()=>changeItem('pin',item,{id:pinned?'':item.id}),'accent'))
  }
  controls.append(button('Edit',()=>openEditor(item)))
  if (!isHabit()) {
    if (item.inbox && !item.archived && !item.done) controls.append(button('Move to To Do',()=>changeItem('plan',item)))
    if (!item.archived) controls.append(button(item.done?'Reopen':'Complete',()=>changeItem('toggle',item)))
    controls.append(button(item.archived?'Restore':'Archive',()=>changeItem('archive',item)))
    panel.append(element('p',item.notes),element('p',amount(item.seconds)+' focused · '+amount(targetSeconds(item))+' estimated'),
      progress(item.seconds,targetSeconds(item)),controls,element('h3','Subtasks'))
    for (const sub of item.subs) {
      const row = element('div','')
      row.className='subRow'
      const toggle = button((sub.done?'✓ ':'○ ')+sub.title,()=>changeItem('checkSub',item,{sub:sub.id}))
      row.append(toggle,button('↑',()=>changeItem('up',item,{sub:sub.id})),
        button('Edit',()=>{const text=prompt('Edit subtask',sub.title)?.trim();if(text)changeItem('editSub',item,{sub:sub.id,text})}),
        button('×',async()=>{if(await ask('Remove subtask?',sub.title,'Remove'))changeItem('removeSub',item,{sub:sub.id})}))
      row.children[1].ariaLabel='Move up'
      row.children[3].ariaLabel='Remove subtask'
      panel.append(row)
    }
    const form = element('form','')
    const field = element('input','')
    field.placeholder = 'New subtask'
    field.maxLength=100
    field.required=true
    form.className='subRow'
    form.append(field,element('button','Add'))
    form.onsubmit = e=>{e.preventDefault();if(field.value.trim())changeItem('sub',item,{text:field.value})}
    panel.append(form)
    return
  }
  const weeklyGoal = item.schedule==='weekly'
  const schedule = weeklyGoal?item.times+' days per week':item.schedule==='daily'?'Daily':item.weekdays.map(i=>weekNames[i]).join(', ')
  panel.append(element('p',schedule+' · '+(item.manual?'Check-off':amount(targetSeconds(item)))),
    element('p',item.cue),element('p',item.reminder?'Reminder · '+timeLabel(item.reminder):'No reminder'))
  if (!item.done && eligible(item,selectedDate) && selectedDate <= current.today) {
    controls.append(button(item.marks[selectedDate]?(item.marks[selectedDate]==='skip'?'Undo skip':'Undo check-off'):'Skip day',()=>changeItem('mark',item,
      {date:selectedDate,mark:item.marks[selectedDate]?'undo':'skip'})))
  }
  controls.append(button(item.done?'Restore':'Archive',()=>changeItem('toggle',item)))
  panel.append(controls,element('h3','Current streak · '+item.streak+(weeklyGoal?' week':' day')+(item.streak===1?'':'s')),
    weekly(item,selectedDate),element('h3','History'))
  const dates = [...new Set([...item.hits,...item.skipped,...Object.keys(item.history)])].sort().reverse()
  if (!dates.length) panel.append(element('p','Your first check-off or linked session will appear here.'))
  for (const key of dates) {
    const status = item.skipped.includes(key)?'Skipped':item.hits.includes(key)?'Done':'Partial'
    panel.append(element('p',key+' · '+status+(item.history[key]?' · '+amount(item.history[key]):'')))
  }
}

function openEditor(item=null) {
  editingId=item
  const habit=isHabit()
  draft={manual:item?.manual??true,icon:item?.icon??0,schedule:item?.schedule||'daily',
    weekdays:new Set(item?.weekdays??[0,1,2,3,4])}
  get('editorTitle').textContent=(item?'Edit ':'New ')+(habit?'habit':'task')
  get('title').maxLength=habit?50:80
  get('title').placeholder=habit?'Read for 30 minutes':'Review circuits'
  get('title').value=item?.title||''
  get('taskFields').hidden=habit
  get('habitFields').hidden=get('scheduleFields').hidden=!habit
  get('targetLabel').textContent=(habit?'Daily goal':'Estimate')+' · '+unit()
  get('target').value=item?.target??(practice?10:habit?30:60)
  get('bucket').value=(item?item.inbox:section==='inbox')?'inbox':'todo'
  get('notes').value=item?.notes||''
  get('times').value=item?.times??3
  get('cue').value=item?.cue||''
  get('alarm').value=item?.reminder||''
  get('editorError').textContent=''
  get('add').textContent=item?'Save':'Create'
  get('icons').replaceChildren(...symbols.map((icon,i)=>button(icon,()=>{draft.icon=i;syncEditor()})))
  get('dayChoices').replaceChildren(...weekNames.map((day,i)=>button(day,()=>{
    if (draft.weekdays.has(i)) draft.weekdays.delete(i)
    else draft.weekdays.add(i)
    syncEditor()
  })))
  get('alarms').replaceChildren(...['08:00','12:00','18:00','21:00'].map(time=>button(timeLabel(time),()=>{
    get('alarm').value=get('alarm').value===time?'':time
    syncEditor()
  })))
  syncEditor()
  get('editor').showModal()
  get('editor').scrollTop=0
  get('title').focus()
}
function syncEditor() {
  const title = get('title')
  const habit = isHabit()
  const days = draft.schedule==='days'
  get('counter').textContent=title.value.length+'/'+title.maxLength
  get('add').disabled=!title.value.trim() || (habit && days && !draft.weekdays.size)
  get('typeHelp').textContent=draft.manual?'Tap the circle to check off the day.':'Pin this habit to the timer to earn focus time.'
  get('targetWrap').hidden=get('target').disabled=habit?draft.manual:get('bucket').value==='inbox'
  get('timesWrap').hidden=get('times').disabled=!habit||draft.schedule!=='weekly'
  get('dayChoices').hidden=!days
  for (const [id,active] of Object.entries({
    icons:(_,i)=>draft.icon===i, types:b=>b.dataset.key===(draft.manual?'check':'focus'),
    schedules:b=>b.dataset.key===draft.schedule, dayChoices:(_,i)=>draft.weekdays.has(i),
    alarms:b=>!!get('alarm').value&&timeLabel(get('alarm').value)===b.textContent
  })) Array.from(get(id).children).forEach((b,i)=>b.setAttribute('aria-pressed',active(b,i)))
}
for (const id of ['title','alarm','bucket']) get(id).oninput=syncEditor
for (const id of ['types','schedules']) {
  get(id).onclick=e=>{
    if (!e.target.dataset.key) return
    if (id==='types') draft.manual=e.target.dataset.key==='check'
    else draft.schedule=e.target.dataset.key
    syncEditor()
  }
}
get('create').onsubmit=async e=>{
  e.preventDefault()
  const options={title:get('title').value.trim(),target:+get('target').value||1}
  if (isHabit()) Object.assign(options,{...draft,weekdays:[...draft.weekdays],times:+get('times').value||3,
    cue:get('cue').value.trim(),reminder:get('alarm').value})
  else Object.assign(options,{inbox:get('bucket').value==='inbox',notes:get('notes').value.trim()})
  if (!await changeItem(editingId?'save':'add',editingId,options)) {
    get('editorError').textContent='Could not save. Check your entries and try again.'
    return
  }
  get('editor').close()
  if (!editingId) {
    selectedDate=current.today
    selectSection(isHabit()?'manage':options.inbox?'inbox':'todo')
  }
}
get('newItem').onclick=()=>openEditor()
get('taskPage').onclick=()=>openList('task')
get('habitPage').onclick=()=>openList('habit')
get('guide').onclick=()=>get('instructions').hidden=!get('instructions').hidden
get('backFocus').onclick=()=>list.close()
get('statsPage').onclick=openCalendar
get('configPage').onclick=()=>openHub()
get('soundsPage').onclick=()=>openMusic()
get('fold').onclick=()=>{list.classList.add('folded');get('unfold').hidden=false}
get('unfold').onclick=()=>{list.classList.remove('folded');get('unfold').hidden=true}

function loadPref(key) {
  try { return localStorage.getItem('fieldwork.'+key) } catch { return null }
}
function storePref(key,value) {
  try { localStorage.setItem('fieldwork.'+key,value) } catch {}
}
function applyProfile() {
  const name=loadPref('hideProfile')==='on'?'My profile':loadPref('name')||'My profile'
  const theme=loadPref('palette')||'gold'
  document.body.dataset.palette=theme
  get('profilePage').replaceChildren(plannerIcon('profilePage'),name)
  get('themePage').replaceChildren(plannerIcon('themePage'),'Theme',element('span',document.body.dataset.sceneName||'Sunset study'))
}
applyProfile()
get('themePage').onclick=()=>openThemes()
get('profilePage').onclick=()=>openDashboard()

function showRecap(data) {
  const panel=get('recap')
  if (panel.open && recapId===data.id) return
  recapId=data.id
  get('recapTitle').textContent=data.first?'First session done':'Session complete'
  get('savedTime').textContent=amount(data.seconds)
  get('activity').textContent=data.title
  get('savedStreak').textContent='Day '+data.streak
  get('same').textContent=timeLabel(data.same)
  get('planNext').reset()
  get('recapError').textContent=''
  syncTime()
  if (!panel.open) panel.showModal()
}
function syncTime() {
  const when=get('planNext').elements.when.value
  get('customTime').hidden=when!=='other'
  const choice=when==='other'?get('customTime').value:when==='same'?current.recap?.same:when
  get('scheduleNext').disabled=!choice
  get('scheduleNext').textContent=choice?'Remind me at '+timeLabel(choice):'Pick a time'
  return choice
}
get('planNext').oninput=syncTime
async function finishRecap(time) {
  if (await update('reminder',{id:recapId,time})) {
    if (get('recap').open) get('recap').close()
    if (time) notify('Tomorrow at '+timeLabel(time)+' · keep Fieldwork open for alerts')
  } else get('recapError').textContent='Could not save. Please try again.'
}
get('planNext').onsubmit=e=>{e.preventDefault();const time=syncTime();if(time)finishRecap(time)}
get('dismissRecap').onclick=()=>finishRecap('')
get('recap').onclose=()=>{if (current.recap?.id===recapId) finishRecap('')}

const delivered = new Set()
function alertOnce(key,text) {
  key=mode+'.'+key
  if (delivered.has(key) || loadPref('notice.'+key)) return
  delivered.add(key)
  storePref('notice.'+key,'1')
  const card=button(text+'   ×',()=>card.remove())
  const host=Array.from(document.querySelectorAll('dialog[open]')).at(-1)||document.body
  host.append(get('alerts'))
  get('alerts').append(card)
  if (current.settings.sound) ring(current.settings.volume)
  try {
    if (loadPref('browserAlerts')!=='off' && Notification.permission==='granted') new Notification('Fieldwork',{body:text,tag:key})
  } catch {}
}
document.querySelectorAll('dialog').forEach(dialog=>dialog.addEventListener('close',()=>{
  if (dialog.contains(get('alerts'))) document.body.append(get('alerts'))
}))
const planBadge=button('',async()=>{
  if (await ask('Cancel focus reminder?',planBadge.textContent,'Cancel reminder')) update('reminder',{cancel:true})
},'planBadge')
get('links').after(planBadge)
function refreshPlanner(data) {
  get('miniClock').textContent=get('time').textContent
  if (list.open) renderEntries()
  if (data.recap) showRecap(data.recap)
  else if (get('recap').open) get('recap').close()
  planBadge.hidden=!data.reminder
  if (data.reminder) {
    const [date,time]=data.reminder.split('T')
    const due=date===data.today
    planBadge.textContent=(due?'Today':'Tomorrow')+' · '+timeLabel(time)+'  ×'
    if (loadPref('focusAlerts')!=='off' && due && time<=data.local) alertOnce(data.reminder,'Time for your focus session')
  }
  if (loadPref('habitAlerts')==='off') return
  for (const habit of data.items) {
    if (habit.kind!=='habit'||habit.done||!habit.reminder||habit.reminder>data.local||
        !eligible(habit,data.today)||habit.hits.includes(data.today)||habit.skipped.includes(data.today)||
        (habit.schedule==='weekly'&&habit.weekCount>=habit.times)) continue
    alertOnce(habit.id+data.today+habit.reminder,habit.title+(habit.cue?' · '+habit.cue:''))
  }
}


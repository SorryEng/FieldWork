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
  get('taskSearch').value=''
  get('quickFilter').value=''
  quickEntry(false)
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
const taskUndo = []
const priorityWeight = {High:0, Medium:1, Low:2}
function isPastDue(item){
  return item.deadline && (item.deadline<current.today ||
    (item.deadline===current.today && item.dueTime && item.dueTime<current.local))
}
function dueLabel(item){
  const label=dueDay(item)
  if(!item.dueTime)return label
  return (isPastDue(item)&&item.deadline===current.today?'Overdue today':label)+' at '+timeLabel(item.dueTime)
}
function dueDay(item) {
  const date=item.deadline
  if (!date) return 'No deadline'
  if (date===current.today) return 'Due today'
  if (date===offsetDate(current.today,1)) return 'Due tomorrow'
  const format={month:'short',day:'numeric'}
  if (date.slice(0,4)!==current.today.slice(0,4)) format.year='numeric'
  return (date<current.today?'Overdue · ':'Due ')+labelDate(date,format)
}
function taskBadges(item) {
  const labels=element('div','')
  labels.className='taskBadges'
  const priority=element('span',item.priority)
  priority.dataset.priority=item.priority
  const due=element('span',dueLabel(item))
  if (item.deadline && item.deadline<=current.today) due.className=isPastDue(item)?'overdue':'dueToday'
  labels.append(priority,due,element('strong',item.remaining?amount(item.remaining)+' left':'Estimate reached'))
  if(item.studyAt)labels.append(element("strong",studyLabel(item.studyAt)))
  return labels
}
function focusButton(item) {
  const ready=current.phase==='Focus' && current.status==='Ready'
  const start=button(ready?(current.settings.watch?'Start stopwatch':'Start Focus'):'View timer',async()=>{
    if (!ready) {list.close();return}
    if (await update('item',{operation:'focus',kind:'task',id:item.id,version:item.version})) list.close()
    else get('listError').textContent='The timer or task changed. Check it and try again.'
  },'accent')
  return start
}
function prioritySign(item) {
  const sign=element('i','')
  sign.className='prioritySign'
  sign.dataset.level=item.priority
  sign.title=item.priority+' priority'
  sign.setAttribute('role','img')
  sign.setAttribute('aria-label',sign.title)
  for(let n=0;n<3;n++) sign.append(element('i',''))
  return sign
}
const labelsOf=item=>(item.labels||'').split(',').map(x=>x.trim()).filter(Boolean)
function stageOf(item) {
  if(item.done)return 'Done'
  if(current.focusTask===item.id)return 'In progress'
  return item.stage||'To Do'
}
function quickEntry(open) {
  get('fastAdd').hidden=open
  get('quickOpen').setAttribute('aria-expanded',open)
  get('quickTask').hidden=!open
  if(open) {
    setClock(get('quickStudy'),'')
    get('quickLength').value=practice?10:current.settings.values[0]
    get('quickUnit').textContent=practice?'sec':'min'
    get('quickName').focus()
  } else get('quickTask').reset()
}
const fastName=get('fastAdd').querySelector('input')
get('quickOpen').onclick=()=>{quickEntry(true);get('quickName').value=fastName.value;fastName.value=''}
get('fastAdd').onsubmit=async e=>{
  e.preventDefault()
  const title=fastName.value.trim()
  if(!title)return fastName.focus()
  const previous=new Set(current.items.map(i=>i.id))
  if(await changeItem('add',null,{title})){
    fastName.value=''
    get('taskSearch').value=get('quickFilter').value=''
    selectedId=current.items.find(i=>matches(i,'todo')&&!previous.has(i.id)&&i.title===title)?.id
    lastRender=null
    renderEntries()
    fastName.focus()
  }
}
get('taskOptions').append(plannerIcon('configPage'))
get('taskOptions').onclick=()=>{
  const open=list.classList.toggle('toolsOpen')
  get('taskOptions').setAttribute('aria-expanded',open)
  if(open)get('taskSearch').focus()
}
get('quickClose').onclick=()=>quickEntry(false)
get('quickTask').onsubmit=async e=>{
  e.preventDefault()
  const title=get('quickName').value.trim()
  if(!title){get('quickName').focus();return}
  const repeat=get('quickRepeat').checked
  get('quickSave').disabled=true
  const ok=await changeItem('add',null,{title,target:+get('quickLength').value,
    priority:get('quickPriority').value,stage:get('quickStage').value,
    studyAt:get('quickStudy').value,labels:get('quickLabels').value.trim(),deadline:get('quickDue').value})
  get('quickSave').disabled=false
  if(!ok)return
  get('taskSearch').value=get('quickFilter').value=''
  lastRender=null
  renderEntries()
  if(repeat){get('quickName').value='';get('quickName').focus()}
  else quickEntry(false)
}
function taskMatches(item,filter) {
  if(!filter)return true
  if(filter==='High priority')return !item.done&&item.priority==='High'
  if(filter==='Scheduled today')return !item.done&&item.studyAt?.startsWith(current.today)
  if(filter==='Unscheduled')return !item.done&&!item.studyAt
  if(filter==='Open only')return !item.done
  if(filter==='Overdue')return !item.done && isPastDue(item)
  if(filter.startsWith('#'))return labelsOf(item).includes(filter.slice(1))
  return item.priority===filter||stageOf(item)===filter
}
function closedHeading(count,canDelete) {
  const line=element('div','')
  line.className='closedHeading'
  line.append(element('strong','Closed · '+count))
  if(canDelete)line.append(button('Delete all',async()=>{
    if(!await ask('Delete all closed tasks?', 'Permanently delete '+count+' closed tasks and their notes and subtasks? Focus history and archived tasks will stay. This cannot be undone.', 'Delete all'))return
    if(await changeItem('deleteClosed',null,{count})) {
      const ids=new Set(current.items.map(i=>i.id))
      for(let i=taskUndo.length-1;i>=0;i--)if(!ids.has(taskUndo[i].id))taskUndo.splice(i,1)
      showUndo()
    } else get('listError').textContent='Check for changes or finish the active task before deleting.'
  }))
  return line
}
function prepareTasks(items) {
  const query=get('taskSearch').value.trim().toLowerCase()
  const order=get('taskSort').value
  const dueKey=i=>(i.deadline||'9999-12-31')+'T'+(i.dueTime||'24:00')
  const byDue=(a,b)=>dueKey(a).localeCompare(dueKey(b))
  const compare={
    rank:(a,b)=>a.rank-b.rank,
    deadline:byDue,
    study:(a,b)=>Number(!a.studyAt)-Number(!b.studyAt)||(a.studyAt||'').localeCompare(b.studyAt||''),
    priority:(a,b)=>priorityWeight[a.priority]-priorityWeight[b.priority],
    remaining:(a,b)=>a.remaining-b.remaining
  }
  const filter=get('quickFilter')
  const previous=filter.value
  const labels=[...new Set(items.flatMap(labelsOf))].sort()
  get('labelFilters').replaceChildren(...labels.map(label=>new Option(label,'#'+label)))
  filter.value=previous
  if(filter.selectedIndex<0)filter.value=''
  for(const select of taskMenus)syncTaskMenu(select)
  const results=items.filter(i=>taskMatches(i,filter.value) &&
    [i.title,i.notes,i.labels||'',...i.subs.map(s=>s.title)].some(s=>s.toLowerCase().includes(query)))
  const rank=i=>i.rank??Number.MAX_SAFE_INTEGER
  results.sort((a,b)=>Number(a.done)-Number(b.done) ||
    (order==='new'?0:order==='rank'?rank(a)-rank(b):compare[order](a,b)||rank(a)-rank(b)))
  const next=results.reduce((best,i)=>i.rank!=null && i.remaining && (!best||i.rank<best.rank)?i:best,null)
  const card=get('suggestion')
  card.hidden=!next
  if (next) {
    const info=element('div','')
    const overdue=results.filter(i=>!i.done && isPastDue(i)).length
    info.append(element('small','Focus next'+(overdue?'  ·  '+overdue+' overdue':'')),element('h3',next.title),taskBadges(next))
    card.replaceChildren(info,focusButton(next))
  }
  return results
}
get('taskSearch').oninput=get('quickFilter').onchange=get('taskSort').onchange=()=>{
  selectedId=null
  lastRender=null
  renderEntries()
}
function showUndo() {
  const bar=get('undoBar')
  const last=taskUndo.at(-1)
  bar.hidden=isHabit()||!last
  bar.firstElementChild.textContent=last?.message||''
}
get('undoTask').onclick=async()=>{
  const last=taskUndo.at(-1)
  if (!last) return
  if (await update('item',{kind:'task',operation:last.operation,id:last.id,version:last.version})) {
    taskUndo.pop()
    const previous=taskUndo.slice().reverse().find(entry=>entry.id===last.id)
    if (previous && previous.version===last.version-1) previous.version=last.version+1
    selectSection(last.section)
  } else {
    get('listError').textContent='Could not undo. Check the latest task details.'
    if (current.items.find(i=>i.id===last.id)?.version!==last.version) taskUndo.pop()
  }
  showUndo()
}
function renderEntries() {
  if (!page) return
  const signature=()=>JSON.stringify([current.items,current.items.filter(isPastDue).map(i=>i.id),current.task,current.habit,current.today,current.phase,current.status,selectedDate,section,selectedId])
  if (signature() === lastRender) return
  const habit = isHabit()
  const todo=section==='todo'
  const all = current.items.filter(x=>matches(x, section)||todo && matches(x,'completed'))
  const closed=all.filter(i=>i.done).length
  get('taskOptions').hidden=!todo
  get('taskOptions').classList.toggle('isFiltered',!!(get('taskSearch').value||get('quickFilter').value||get('taskSort').value!=='rank'))
  get('taskMeter').hidden=!todo
  get('taskMeter').max=all.length||1
  get('taskMeter').value=closed
  get('taskMeter').title=closed+' of '+all.length+' tasks completed'
  list.classList.toggle('compactTasks',todo)
  get('taskTools').hidden=!todo
  const items=section==='todo'?prepareTasks(all):all
  showUndo()
  const dayCount = date => {
    const scheduled = current.items.filter(x=>matches(x,'today',date))
    return scheduled.filter(x=>x.hits.includes(date)).length + ' of ' + scheduled.length
  }
  get('taskPage').classList.toggle('chosen',!habit)
  get('habitPage').classList.toggle('chosen',habit)
  get('listTitle').textContent = habit ? section === 'today' ? 'Habits' : 'Manage habits' : views[section]
  get('score').textContent = todo ? closed+' of '+all.length : section === 'today' ? dayCount(selectedDate) : items.length
  get('newItem').hidden = ['log','completed'].includes(section)
  get('newItem').textContent = habit ? '+ New habit' : section === 'inbox' ? '+ Idea' : '+ Full editor'
  get('instructions').textContent = habit ?
    'Select a date to review it. Mark a routine done, skip it, or pin a focus goal. Weekly goals count different days.' :
    'Focus next suggests overdue tasks first, then tasks due today, then other tasks. Higher priority wins within each group, followed by the earliest deadline. Finished sessions reduce the time left. Use Undo to reverse recent completion or archive changes.'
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
  if(todo && !items.some(i=>i.id===selectedId)){
    selectedId=items.find(i=>!i.done)?.id||null
    list.classList.remove('showDetails')
  }
  lastRender=signature()
  const closedCount=items.filter(i=>i.done).length
  let divider=false
  if (todo && closed && closed===all.length && items.length) entries.append(element('p','All caught up! Every task is complete.'))
  if (!items.length && all.length) {
    entries.append(element('p','No matching tasks. Try a different search.'))
  } else if (!items.length) {
    const empty = element('div','')
    empty.className = 'empty'
    const emptyTitles = {log:'No archived tasks',completed:'No completed tasks',inbox:'Your inbox is clear',todo:'All done',today:'No habits scheduled',manage:'No habits yet'}
    empty.append(element('b',''),element('h3',emptyTitles[section]),
      element('p',todo?'Add a task above when you are ready.':section==='log'?'Archived work keeps its subtasks and study time.':get('instructions').textContent))
    if (!todo && !['log','completed'].includes(section)) empty.append(button(get('newItem').textContent,()=>openEditor(),'accent'))
    empty.querySelector('b').replaceChildren(plannerIcon(todo?'completed':habit?'habitPage':section))
    entries.append(empty)
  }
  for (const item of items) {
    if(todo && item.done && !divider){
      divider=true
      entries.append(closedHeading(closedCount,closed===closedCount))
    }
    const row = element('article','')
    if(todo)row.dataset.stage=stageOf(item)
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
    if(todo){
      heading.append(title,taskMore(item))
      row.onclick=e=>{if(!e.target.closest('button,input,form,[popover]'))title.click()}
    }else heading.append(title,element('span',current[page]===item.id?'Pinned':item.done?(habit?'Archived':'Done'):'>'))
    row.append(heading)
    if (habit) {
      if (item.cue) row.append(element('p',item.cue))
      if (!item.manual) row.append(element('p',amount(item.history[selectedDate]||0)+' of '+amount(targetSeconds(item))))
      if (item.schedule==='weekly') row.append(element('p',item.weekCount+' of '+item.times+' days this week'))
      row.append(weekly(item,selectedDate))
    } else if(todo) {
      if(!item.done) {
        const meta=element('div','')
        meta.className='taskMeta'
        meta.append(priorityChip(item))
        if(stageOf(item)!=='To Do')meta.append(element('span',stageOf(item)))
        if(item.studyAt)meta.append(element('strong',studyLabel(item.studyAt)))
        if(item.deadline){
          const due=element('span',dueLabel(item))
          if(isPastDue(item))due.className='late'
          else if(item.deadline===current.today)due.className='dueToday'
          due.prepend(plannerIcon('today'))
          meta.append(due)
        }
        if(item.focusTag&&item.focusTag!=='No tag'){
          const tag=element('span',item.focusTag)
          tag.className='tagChip'
          tag.prepend(tagIcon(item.focusTag))
          meta.append(tag)
        }
        // Time worked against the estimate, as in "4m / 25m".
        const worked=element('span',shortTime(item.seconds)+' / '+shortTime(targetSeconds(item)))
        worked.title=item.remaining?amount(item.remaining)+' left':'Estimate reached'
        meta.append(worked)
        if(item.repeat)meta.append(element('span','\u21bb '+item.repeat))
        if(item.subs.length)meta.append(element('span','\u2630 '+item.subs.filter(x=>x.done).length+'/'+item.subs.length))
        for(const name of labelsOf(item))meta.append(element('span','#'+name))
        row.append(meta)
        const next=item.subs.find(sub=>!sub.done)
        if(next){
          const step=element('p','')
          step.className='nextStep'
          step.append(element('small','Next step \u00b7 '+item.subs.filter(x=>x.done).length+'/'+item.subs.length),element('span',next.title))
          row.append(step)
        }
        row.classList.add('withProgress')
        row.style.setProperty('--done',Math.min(100,100*item.seconds/targetSeconds(item))+'%')
        const start=focusButton(item)
        if(start.textContent==='Start Focus')start.textContent='Start'
        start.classList.add('startTask')
        row.append(start)
      }
    } else if (!item.inbox) {
      const subtasks=item.subs.length?' · '+item.subs.filter(x=>x.done).length+'/'+item.subs.length+' subtasks':''
      row.append(element('p',amount(item.seconds)+' of '+amount(targetSeconds(item))+' focused'+subtasks),
        progress(item.seconds,targetSeconds(item)))
    }
    entries.append(row)
  }
  const chosen=items.find(x=>x.id===selectedId)
  renderInspector(chosen)
}

function confirmPin(kind) {
  if (current.focusTask == null) return true
  return ask('Change next focus session?',
    'This session keeps its original time, task and habit. The new '+kind+' selection applies to the next session.',
    'Apply to next')
}
async function changeItem(operation,item,extra={}) {
  if (operation==='pin' && !await confirmPin(page)) return false
  const reversible=page==='task' && ['toggle','archive'].includes(operation)
  const originalSection=section
  const ok = await update('item',{operation,kind:page,id:item?.id||'',version:item?.version,...extra})
  if (ok && reversible) {
    const verb=operation==='toggle'?(item.done?'Reopened':'Completed'):(item.archived?'Restored':'Archived')
    taskUndo.push({id:item.id,operation,version:item.version+1,section:originalSection,message:verb+' · '+item.title})
    if (taskUndo.length>20) taskUndo.shift()
    showUndo()
  }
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
  if(section==='todo'&&!item.done){
    taskDetails(panel,item)
    renderSubtasks(panel,item)
    return
  }
  panel.append(element('h2', (isHabit()?symbols[item.icon]+' ':'')+item.title))
  const controls = element('div','')
  controls.className='itemActions'
  if (!item.inbox && !item.archived && !item.done && !item.manual && eligible(item,current.today)) {
    const pinned = current[page]===item.id
    controls.append(button(pinned?'Unpin':'Pin to timer',()=>changeItem('pin',item,{id:pinned?'':item.id}),'accent'))
  }
  controls.append(button('Edit',()=>openEditor(item)))
  if (!isHabit()) {
    if (!item.done && !item.archived && !item.inbox) {
      panel.append(taskBadges(item))
      if(item.labels)panel.append(element('p',labelsOf(item).map(x=>'#'+x).join('  ')))
      if (item.remaining) controls.prepend(focusButton(item))
      else panel.append(element('p','Mark this task complete or raise its estimate to plan more time.'))
    }
    if (item.inbox && !item.archived && !item.done) controls.append(button('Move to To Do',()=>changeItem('plan',item)))
    if (!item.archived) controls.append(button(item.done?'Reopen':'Complete',()=>changeItem('toggle',item)))
    controls.append(button(item.archived?'Restore':'Archive',()=>changeItem('archive',item)))
    panel.append(element('p',item.notes),element('p',amount(item.seconds)+' focused · '+amount(targetSeconds(item))+' estimated'),
      progress(item.seconds,targetSeconds(item)),controls,element('h3','Subtasks'))
    renderSubtasks(panel,item)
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

// Presets and the stepper share one numeric field so typing stays exact.
const timeChoices=practice?[5,10,15,30,60]:[15,25,45,60,90]
function setEstimate(value) {
  get('target').value=Math.max(1,Math.min(1440,Math.round(value)))
  syncEstimate()
}
function syncEstimate() {
  const input=get('target')
  const value=input.valueAsNumber
  for (const option of get('quickTimes').children)
    option.setAttribute('aria-pressed',Number(option.dataset.value)===value)
  get('lessTime').disabled=value<=1
  get('moreTime').disabled=value>=1440
  let hint=''
  if (!input.validity.valid) hint='Enter a whole number from 1 to 1440.'
  else if (!isHabit() && editingId?.seconds) {
    const left=Math.max(0,value*(practice?1:60)-editingId.seconds)
    hint=amount(editingId.seconds)+' already focused · '+amount(left)+' left'
  } else if (!practice && value>=60) {
    hint=Math.floor(value/60)+' hr'+(value%60?' '+value%60+' min':'')
  }
  get('estimateHint').textContent=hint
  get('estimateHint').hidden=!hint
}
get('quickTimes').replaceChildren(...timeChoices.map(value=>{
  const option=button(value+(practice?' sec':' min'),()=>setEstimate(value))
  option.dataset.value=value
  return option
}))
get('target').oninput=syncEstimate
for (const [id,sign] of [['lessTime',-1],['moreTime',1]]) {
  const step=practice?1:5
  get(id).ariaLabel=(sign<0?'Subtract ':'Add ')+step+' '+unit()
  get(id).onclick=()=>setEstimate((get('target').valueAsNumber||0)+sign*step)
}
function syncDeadline() {
  const date=get('taskDeadline').value
  for (const [id,value] of [['noDue',''],['dueToday',current.today],['dueTomorrow',offsetDate(current.today,1)]]) {
    get(id).setAttribute('aria-pressed',date===value)
    get(id).onclick=()=>{get('taskDeadline').value=value;syncDeadline()}
  }
}
get('taskDeadline').oninput=syncDeadline
function canStartTask() {
  return !editingId && !isHabit() && get('taskStage').value!=='Backlog' && get('bucket').value==='todo' &&
    current.phase==='Focus' && current.status==='Ready' && !current.settings.watch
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
  get('nameLabel').textContent=habit?'Name':'Task name'
  get('extraTask').open=!habit && !!(item?.inbox||item?.notes||(!item && section==='inbox'))
  get('targetLabel').textContent=habit?'Daily goal':'Focus time'
  get('timeUnit').textContent=unit()
  get('target').value=item?.target??(practice?10:habit?30:current.settings.values[0])
  syncEstimate()
  get('bucket').value=(item?item.inbox:section==='inbox')?'inbox':'todo'
  get('notes').value=item?.notes||''
  get('taskPriority').value=item?.priority||'Medium'
  get('taskStage').value=item?.stage||'To Do'
  get('taskLabels').value=item?.labels||''
  get('taskDeadline').value=item?.deadline||''
  get('taskDeadline').disabled=habit
  syncDeadline()
  get('times').value=item?.times??3
  get('cue').value=item?.cue||''
  setClock(get('alarm'),item?.reminder||'')
  setClock(get('taskStudy'),item?.studyAt||'')
  get('editorError').textContent=''
  get('reloadItem').hidden=true
  get('add').textContent=item?'Save':'Create'
  get('icons').replaceChildren(...symbols.map((icon,i)=>button(icon,()=>{draft.icon=i;syncEditor()})))
  get('dayChoices').replaceChildren(...weekNames.map((day,i)=>button(day,()=>{
    if (draft.weekdays.has(i)) draft.weekdays.delete(i)
    else draft.weekdays.add(i)
    syncEditor()
  })))
  get('alarms').replaceChildren(...['08:00','12:00','18:00','21:00'].map(time=>button(timeLabel(time),()=>{
    setClock(get('alarm'),get('alarm').value===time?'':time)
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
  get('addFocus').hidden=!canStartTask()
  get('addFocus').disabled=get('add').disabled
  get('planSummary').textContent=get('taskPriority').value+' priority · '+get('bucket').selectedOptions[0].textContent+(get('notes').value.trim()?' · Notes':'')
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
for (const id of ['title','alarm','bucket','taskPriority','notes','taskStage']) get(id).oninput=syncEditor
for (const id of ['types','schedules']) {
  get(id).onclick=e=>{
    if (!e.target.dataset.key) return
    if (id==='types') draft.manual=e.target.dataset.key==='check'
    else draft.schedule=e.target.dataset.key
    syncEditor()
  }
}
function editConflict() {
  if (!editingId || current.items.find(i=>i.id===editingId.id)?.version===editingId.version) return false
  get('editorError').textContent='This item changed in another tab. Your draft is still here. Copy any changes you want to keep before reloading.'
  get('reloadItem').hidden=false
  get('reloadItem').scrollIntoView({block:'nearest'})
  return true
}
get('reloadItem').onclick=async()=>{
  if (!await ask('Reload saved version?', 'This replaces your unsaved draft with the latest saved version.', 'Reload')) return
  const latest=current.items.find(i=>i.id===editingId.id)
  if (latest) openEditor(latest)
}
get('create').onsubmit=async e=>{
  e.preventDefault()
  if (editConflict()) return
  const startNow=e.submitter===get('addFocus')
  if (startNow && !canStartTask()) {
    syncEditor()
    get('editorError').textContent='The timer changed. Save this task for later with Create.'
    return
  }
  const options={version:editingId?.version,title:get('title').value.trim(),target:+get('target').value||1}
  if (isHabit()) Object.assign(options,{...draft,weekdays:[...draft.weekdays],times:+get('times').value||3,
    cue:get('cue').value.trim(),reminder:get('alarm').value})
  else Object.assign(options,{inbox:get('bucket').value==='inbox',notes:get('notes').value.trim(),
    studyAt:get('taskStudy').value,stage:get('taskStage').value,labels:get('taskLabels').value.trim(),priority:get('taskPriority').value,deadline:get('taskDeadline').value})
  if (!await changeItem(editingId?'save':'add',editingId,options)) {
    await update()
    if (editConflict()) return
    get('editorError').textContent='Could not save. Check your entries and try again.'
    return
  }
  get('editor').close()
  if (startNow) {
    const task=current.items.find(i=>i.id===current.task)
    if (task && await update('item',{operation:'focus',kind:'task',id:task.id,version:task.version})) {
      list.close()
      return
    }
    notify('Task saved. Open To Do to start it when the timer is ready.')
  }
  if (editingId && !isHabit() && editingId.inbox!==options.inbox && !editingId.done && !editingId.archived) {
    selectSection(options.inbox?'inbox':'todo')
  }
  if (!editingId) {
    selectedDate=current.today
    selectSection(isHabit()?'manage':options.inbox?'inbox':'todo')
  }
}
get('newItem').onclick=()=>openEditor()
get('taskPage').onclick=()=>openList('task')
get('habitPage').onclick=()=>openList('habit')
// A drawn icon stays centred, unlike the ⓘ character, which sits on the text baseline.
plannerIcons.info='M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18M12 11v6M12 7.5v.01'
get('guide').replaceChildren(plannerIcon('info'))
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
  setClock(get('customTime'),'')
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
  const card=button(text,()=>{card.remove();refreshSpeech()})
  card.title='Dismiss reminder'
  card.setAttribute('aria-label','Dismiss reminder: '+text)
  get('alerts').append(card)
  refreshSpeech(true)
  if (current.settings.sound) ring(current.settings.volume)
  try {
    if (document.hidden && loadPref('browserAlerts')!=='off' && Notification.permission==='granted') new Notification('Fieldwork',{body:text,tag:key})
  } catch {}
}
// Each delivered reminder leaves a small marker. Forget dated markers after two weeks.
try {
  const cutoff=new Date(Date.now()-14*86400000).toISOString().slice(0,10)
  for (const key of Object.keys(localStorage)) {
    const day=key.startsWith('fieldwork.notice.') && key.match(/\d{4}-\d{2}-\d{2}/)?.[0]
    if (day && day<cutoff) localStorage.removeItem(key)
  }
} catch {}
const planBadge=button('',async()=>{
  if (await ask('Cancel focus reminder?',planBadge.textContent,'Cancel reminder')) update('reminder',{cancel:true})
},'planBadge')
get('links').after(planBadge)
// Compare local wall-clock minutes, including leads crossing midnight.
function dueAlert(item,data){
  if(!item.deadline || !item.dueTime || item.remindBefore==null)return
  const due=item.deadline+'T'+item.dueTime
  const now=data.today+'T'+data.local
  const left=(Date.parse(due+'Z')-Date.parse(now+'Z'))/60000
  if(left>=0 && left<=item.remindBefore){
    alertOnce(item.id+'.due.'+due,item.title+' - '+(left?dueLabel(item):'Due now'))
  }
}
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
  if(loadPref('focusAlerts')!=='off'){
    for(const item of data.items){
      if(item.kind!=='task'||item.done||item.archived||item.inbox||item.stage==='Backlog')continue
      dueAlert(item,data)
      if(item.studyAt?.startsWith(data.today) && item.studyAt.slice(11)<=data.local){
        alertOnce(item.id+item.studyAt,'Time to study! '+item.title)
      }
    }
  }
  if (loadPref('habitAlerts')==='off') return
  for (const habit of data.items) {
    if (habit.kind!=='habit'||habit.done||!habit.reminder||habit.reminder>data.local||
        !eligible(habit,data.today)||habit.hits.includes(data.today)||habit.skipped.includes(data.today)||
        (habit.schedule==='weekly'&&habit.weekCount>=habit.times)) continue
    alertOnce(habit.id+data.today+habit.reminder,habit.title+(habit.cue?' · '+habit.cue:''))
  }
}


// Keep native options as the source of truth, including user-defined labels.
const taskMenus=[get('quickFilter'),get('taskSort')]
function syncTaskMenu(select){
  const trigger=get(select.id+'Button')
  trigger.textContent=select.selectedOptions[0].textContent
  trigger.title=select.getAttribute('aria-label')+' - '+trigger.textContent
  trigger.setAttribute('aria-label',trigger.title)
}
for(const select of taskMenus){
  const trigger=button('',()=>showTaskMenu(select),'menuTrigger')
  trigger.id=select.id+'Button'
  trigger.setAttribute('aria-haspopup','dialog')
  select.after(trigger)
  select.hidden=true
  syncTaskMenu(select)
}
function showTaskMenu(select){
  const dialog=get('taskChoices'),rows=get('choiceRows')
  const sorting=select.id==='taskSort'
  const hints={rank:'Overdue, due today, then priority',deadline:'Earliest deadline first',
    priority:'High to low',remaining:'Shortest time first',new:'Most recently added first',
    study:'Earliest start first, anytime last'}
  get('choiceTitle').textContent=select.getAttribute('aria-label')
  rows.replaceChildren()
  let group=''
  for(const option of select.options){
    const heading=option.parentNode===select?(sorting?'Order by':'Quick filters'):option.parentNode.label
    if(group!==heading){
      rows.append(element('h3',heading))
      group=heading
    }
    const row=button('',()=>{
      select.value=option.value
      dialog.close()
      select.dispatchEvent(new Event('change'))
    })
    row.setAttribute('aria-pressed',option.selected)
    const name=element('span',option.textContent)
    if(option.index===0)name.append(element('small','Default'))
    if(sorting)name.append(element('small',hints[option.value]))
    if(group==='Priority'||option.value==='High priority')row.append(prioritySign({priority:option.value.split(' ')[0]}))
    else if(!sorting)row.append(element('i',({'Overdue':'\u23f0','Done':'\u2713','In progress':'\u25c9','Scheduled today':'\u25f7','Backlog':'\u25cc'})[option.value]||(group==='Labels'?'#':'\u25cb')))
    row.append(name)
    rows.append(row)
  }
  dialog.querySelector('header button').onclick=()=>dialog.close()
  dialog.showModal()
  rows.querySelector('[aria-pressed=true]').focus()
}

function studyLabel(value){
  const [date,time]=value.split('T')
  const day=date===current.today?'Today':date===offsetDate(current.today,1)?'Tomorrow':
    labelDate(date,{month:'short',day:'numeric',...(date.slice(0,4)!==current.today.slice(0,4)?{year:'numeric'}:{})})
  return day+' at '+timeLabel(time)
}
function setClock(trigger,value){
  trigger.value=value
  if(trigger.classList.contains('studyPick')){
    trigger.replaceChildren(element('span','Study time'),element('strong',value?studyLabel(value):'Anytime'))
  }else trigger.textContent=value?timeLabel(value):trigger.id==='alarm'?'No reminder':'Choose time'
}
const clockDialog=get('clockChoice')
const hourField=get('clockHour'),minuteField=get('clockMinute'),periodField=get('clockPeriod')
const face=get('clockFace')
let dialField=hourField
const dialLabels=Array.from({length:12},(_,i)=>{
  const label=element('span','')
  label.setAttribute('aria-hidden','true')
  const angle=i*Math.PI/6
  label.style.left=(50+40*Math.sin(angle))+'%'
  label.style.top=(50-40*Math.cos(angle))+'%'
  face.append(label)
  return label
})
function drawDial(){
  const hours=dialField===hourField
  const value=Number(dialField.value)
  for(const field of [hourField,minuteField]){
    field.textContent=field.value
    field.setAttribute('aria-label',(field===hourField?'Hour ':'Minute ')+field.value)
    field.setAttribute('aria-pressed',field===dialField)
  }
  for(const b of periodField.children)b.setAttribute('aria-pressed',b.textContent===periodField.value)
  face.setAttribute('aria-label',hours?'Hour':'Minute')
  face.setAttribute('aria-valuemin',hours?1:0)
  face.setAttribute('aria-valuemax',hours?12:59)
  face.setAttribute('aria-valuenow',value)
  face.setAttribute('aria-valuetext',timeLabel(clockValue()))
  face.style.setProperty('--angle',value*(hours?30:6)+'deg')
  face.classList.toggle('fine',!hours&&value%5!==0)
  dialLabels.forEach((label,i)=>{
    label.textContent=hours?(i||12):String(i*5).padStart(2,'0')
    label.classList.toggle('active',Number(label.textContent)===value)
  })
}
for(const field of [hourField,minuteField])field.onclick=()=>{dialField=field;drawDial();face.focus({preventScroll:true})}
for(const b of periodField.children)b.onclick=()=>{periodField.value=b.textContent;refreshClock()}
function setDial(value){
  dialField.value=dialField===hourField?((value+12)%12||12):String((value+60)%60).padStart(2,'0')
  refreshClock()
}
face.onkeydown=e=>{
  const delta={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1,PageUp:5,PageDown:-5}[e.key]
  if(delta)setDial(Number(dialField.value)+delta)
  else if(e.key==='Home')setDial(dialField===hourField?1:0)
  else if(e.key==='End')setDial(dialField===hourField?12:59)
  else if(e.key==='Enter'||e.key===' '){
    if(dialField===hourField)minuteField.click()
    else get('clockForm').requestSubmit()
  }else return
  e.preventDefault()
}
function pointDial(e){
  const box=face.getBoundingClientRect()
  const x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2
  if(Math.hypot(x,y)<box.width*.08)return false
  const turn=Math.atan2(x,-y)/(2*Math.PI)
  setDial(Math.round(turn*(dialField===hourField?12:60)))
  return true
}
let dialTap
face.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||!pointDial(e))return
  dialTap={x:e.clientX,y:e.clientY,label:e.target.closest('span')}
  face.setPointerCapture(e.pointerId)
}
face.onpointermove=e=>{if(face.hasPointerCapture(e.pointerId))pointDial(e)}
face.onpointerup=e=>{
  if(!face.hasPointerCapture(e.pointerId))return
  // A tap on a printed number selects it even near the edge of the digit.
  if(dialTap.label && Math.hypot(e.clientX-dialTap.x,e.clientY-dialTap.y)<6)
    setDial(Number(dialTap.label.textContent))
  else pointDial(e)
  face.releasePointerCapture(e.pointerId)
  if(dialField===hourField)minuteField.click()
}
function clockValue(){
  const hour=Number(hourField.value)%12+(periodField.value==='PM'?12:0)
  return String(hour).padStart(2,'0')+':'+minuteField.value
}
function refreshClock(){
  drawDial()
  for(const b of get('clockPicks').children)b.setAttribute('aria-pressed',b.value===clockValue())
  for(const b of get('clockDay').querySelectorAll('button'))b.setAttribute('aria-pressed',b.value===get('studyDay').value)
}
function chooseClock(time){
  const [h,m]=time.split(':')
  hourField.value=Number(h)%12||12
  periodField.value=Number(h)<12?'AM':'PM'
  minuteField.value=m
  refreshClock()
}
for(const time of ['08:00','12:00','14:00','17:00','19:00','21:00']){
  const pick=button(timeLabel(time),()=>chooseClock(time))
  pick.value=time
  get('clockPicks').append(pick)
}
function openClock(trigger){
  const deadline=trigger.classList.contains('dueClock')
  const study=deadline||trigger.classList.contains('studyPick')||trigger.classList.contains('remindChip')
  const day=get('studyDay')
  const [date,time]=study?trigger.value.split('T'):['',trigger.value]
  get('clockTitle').textContent=deadline?'Due date & time':study?'Study time':'Reminder time'
  get('clockDay').hidden=day.disabled=!study
  const defaultTime=time||['08:00','12:00','14:00','17:00','19:00','21:00'].find(t=>t>current.local)||'08:00'
  day.value=date||trigger.dataset.day||offsetDate(current.today,defaultTime<=current.local?1:0)
  get('clockDay').querySelectorAll('button').forEach((b,i)=>{
    b.value=offsetDate(current.today,i)
    b.onclick=()=>{day.value=b.value;refreshClock()}
  })
  function save(value){
    if(deadline||trigger.classList.contains('remindChip'))trigger.value=value
    else setClock(trigger,value)
    clockDialog.close()
    trigger.dispatchEvent(new Event('input',{bubbles:true}))
    trigger.dispatchEvent(new Event('change',{bubbles:true}))
  }
  const deferred=trigger.classList.contains('remindChip')?trigger.dataset.backlog==='true':trigger.id==='quickStudy'?get('quickStage').value==='Backlog':
    get('taskStage').value==='Backlog'||get('bucket').value==='inbox'
  get('clockNote').textContent=deadline?'Set a deadline, then choose how early to be reminded.':!study?'Uses your local time.':deferred?
    'Move this task to To Do or In progress for reminders.':
    'Keep Fieldwork open for focus reminders. Start the timer when ready.'
  get('clearClock').textContent=deadline?'Clear due time':study?'Anytime':trigger.id==='alarm'?'No reminder':'Cancel'
  get('clearClock').onclick=()=>study||trigger.id==='alarm'?save(''):clockDialog.close()
  get('clockForm').oninput=refreshClock
  get('clockForm').onsubmit=e=>{
    e.preventDefault()
    save((study?day.value+'T':'')+clockValue())
  }
  clockDialog.querySelector('header button').onclick=()=>clockDialog.close()
  dialField=hourField
  get("clockShortcuts").open=false
  chooseClock(defaultTime)
  clockDialog.showModal()
  clockDialog.scrollTop=0
}
for(const id of ['quickStudy','taskStudy','alarm','customTime'])get(id).onclick=()=>openClock(get(id))

function renderSubtasks(panel,item){
    const heading=panel.lastElementChild
    if(heading?.tagName==='H3'&&item.subs.length){
      heading.classList.add('subCount')
      heading.append(element('small',item.subs.filter(x=>x.done).length+'/'+item.subs.length))
    }
    for (const [index,sub] of item.subs.entries()) {
      const row = element('div','')
      row.className='subRow'
      row.dataset.done=sub.done
      const grip=element('span','\u2807')
      grip.className='grip'
      grip.title='Drag to reorder'
      grip.setAttribute('aria-hidden','true')
      const toggle = button(sub.title,()=>changeItem('checkSub',item,{sub:sub.id}))
      const mark=element('span',sub.done?'\u2713':'')
      mark.className='subMark'
      mark.setAttribute('aria-hidden','true')
      toggle.prepend(mark)
      toggle.setAttribute('aria-pressed',String(sub.done))
      row.append(grip,toggle,button('↑',()=>changeItem('up',item,{sub:sub.id})),
        button('Edit',()=>{const text=prompt('Edit subtask',sub.title)?.trim();if(text)changeItem('editSub',item,{sub:sub.id,text})}),
        button('×',async()=>{if(await ask('Remove subtask?',sub.title,'Remove'))changeItem('removeSub',item,{sub:sub.id})}))
      row.children[2].ariaLabel='Move up'
      row.children[4].ariaLabel='Remove subtask'
      // Drag a subtask onto another to put it in that place. The ↑ button still works from the keyboard.
      if(!item.archived){
        row.draggable=true
        row.ondragstart=e=>{e.dataTransfer.setData('text/plain',sub.id);e.dataTransfer.effectAllowed='move';row.classList.add('dragging')}
        row.ondragend=()=>row.classList.remove('dragging')
        row.ondragover=e=>{e.preventDefault();row.classList.add('dropTarget')}
        row.ondragleave=()=>row.classList.remove('dropTarget')
        row.ondrop=e=>{
          e.preventDefault()
          row.classList.remove('dropTarget')
          const moved=e.dataTransfer.getData('text/plain')
          if(moved&&moved!==sub.id)changeItem('moveSub',item,{sub:moved,index})
        }
      }
      panel.append(row)
    }
    const form = element('form','')
    const field = element('input','')
    field.placeholder = 'Add a subtask...'
    field.maxLength=100
    field.required=true
    form.className='subRow'
    form.append(element('button','+'),field)
    form.firstChild.ariaLabel='Add subtask'
    form.classList.add('subAdd')
    // Keep the cursor in the field so several subtasks can be typed in a row.
    form.onsubmit = async e=>{e.preventDefault();if(field.value.trim()&&await changeItem('sub',item,{text:field.value}))get('inspector').querySelector('.subAdd input')?.focus()}
    panel.append(form)
}

function saveTask(item,changes){
  const {title,target,notes,inbox}=item
  return changeItem('save',item,{title,target,notes,inbox,...changes})
}
function taskMenu(anchor,choices,extra){
  const menu=element('div','')
  menu.className='taskPopup'
  menu.popover='auto'
  for(const [label,action,chosen,icon] of choices){
    const pick=button(label,()=>{menu.hidePopover();action()})
    if(icon)pick.prepend(icon)
    if(chosen)pick.setAttribute('aria-pressed','true')
    menu.append(pick)
  }
  if(extra)extra(menu)
  list.append(menu)
  menu.ontoggle=e=>{if(e.newState==='closed')menu.remove()}
  menu.showPopover({source:anchor})
  const box=anchor.getBoundingClientRect()
  menu.style.left=Math.max(8,Math.min(box.left,innerWidth-menu.offsetWidth-12))+'px'
  menu.style.top=Math.max(8,Math.min(innerHeight-menu.offsetHeight-10,
    box.bottom+menu.offsetHeight+10>innerHeight?box.top-menu.offsetHeight-5:box.bottom+5))+'px'
  menu.querySelector('button,input')?.focus({preventScroll:true})
}
function taskMore(item){
  const more=button('\u22ee',()=>{
    const pinned=current.task===item.id
    const options=[['Edit task',()=>openEditor(item)]]
    if(!item.done)options.push([pinned?'Unpin':'Pin to timer',()=>changeItem('pin',item,{id:pinned?'':item.id})])
    options.push([item.done?'Reopen':'Complete',()=>changeItem('toggle',item)],['Archive',()=>changeItem('archive',item)])
    taskMenu(more,options)
  },'moreTask')
  more.ariaLabel='Actions for '+item.title
  return more
}
function priorityDot(level){
  const icon=element('i',({High:'!',Medium:'\u2212',Low:'\u2193'})[level])
  icon.className='levelDot '+level
  return icon
}
function priorityChip(item){
  const chip=button(item.priority,()=>taskMenu(chip,['High','Medium','Low'].map(priority=>
    [priority,()=>changeItem('priority',item,{priority}),priority===item.priority,priorityDot(priority)])),'priorityChange filled')
  chip.prepend(priorityDot(item.priority))
  chip.setAttribute('aria-label','Change priority for '+item.title+', currently '+item.priority)
  return chip
}
const descriptionDrafts=new Map()
function taskDetails(panel,item){
  const header=element('div','')
  header.className='taskLine'
  const created=item.since?' \u00b7 created '+labelDate(item.since,{weekday:'short',month:'short',day:'numeric'}):''
  header.append(element('span','Focus task \u00b7 '+stageOf(item)+created),taskMore(item))
  const heading=element('div','')
  heading.className='itemHeading detailTitle'
  const check=button('',()=>changeItem('toggle',item),'tick')
  check.ariaLabel='Mark task complete'
  const name=button(item.title,()=>openEditor(item),'itemName')
  name.title='Edit task'
  heading.append(check,name)
  const notes=element('textarea','')
  const savedDraft=descriptionDrafts.get(item.id)
  if(savedDraft?.original!==item.notes)descriptionDrafts.delete(item.id)
  notes.value=descriptionDrafts.get(item.id)?.text??item.notes
  notes.maxLength=500
  notes.rows=1
  notes.placeholder='Add a description'
  notes.ariaLabel='Description'
  const save=button('Save description',()=>saveTask(item,{notes:notes.value}))
  save.hidden=notes.value===item.notes
  notes.oninput=()=>{
    save.hidden=notes.value===item.notes
    if(save.hidden)descriptionDrafts.delete(item.id)
    else descriptionDrafts.set(item.id,{original:item.notes,text:notes.value})
  }
  const chips=element('div','')
  chips.className='taskChips'
  function setDueTime(){
    const clock=button('',null,'dueClock')
    clock.value=item.dueTime?item.deadline+'T'+item.dueTime:''
    clock.dataset.day=item.deadline
    clock.onchange=()=>{
      const [deadline,dueTime]=clock.value.split('T')
      saveTask(item,{deadline:deadline||item.deadline,dueTime:dueTime||''})
    }
    openClock(clock)
  }
  const due=button(item.deadline?dueLabel(item).replace(/^Due /,'').replace(/^today/,'Today').replace(/^tomorrow/,'Tomorrow'):'Due date',()=>{
    taskMenu(due,[['No date',''],['Today',current.today],['Tomorrow',offsetDate(current.today,1)],['Next week',offsetDate(current.today,7)]]
      .map(([label,deadline])=>[label,()=>saveTask(item,{deadline}),deadline===item.deadline,plannerIcon('today')]),menu=>{
        const field=element('input','')
        field.type='date'
        field.value=item.deadline
        field.ariaLabel='Pick a date'
        field.onchange=()=>{if(field.value){menu.hidePopover();saveTask(item,{deadline:field.value})}}
        field.min='0001-01-01'
        field.max='9999-12-31'
        menu.append(field,button(item.dueTime?'Change due time':'Set due time',()=>{menu.hidePopover();setDueTime()}))
      })
  },item.deadline?'filled':'')
  due.prepend(plannerIcon('today'))
  const study=button(item.studyAt?'Study '+studyLabel(item.studyAt):'Study time',()=>openClock(study),'remindChip'+(item.studyAt?' filled':''))
  study.value=item.studyAt
  study.dataset.backlog=item.stage==='Backlog'
  study.onchange=()=>saveTask(item,{studyAt:study.value})
  study.prepend(plannerIcon('backFocus'))
  const leads=new Map([[null,'No reminder'],[0,'At due time'],[5,'5 min before'],[10,'10 min before'],[15,'15 min before'],[30,'30 min before'],[60,'1 hour before'],[1440,'1 day before']])
  const reminder=button(item.remindBefore==null?'Reminder':leads.get(item.remindBefore),()=>{
    if(!item.dueTime){
      taskMenu(reminder,[],menu=>{
        menu.append(element('p','Set a due time first so Fieldwork knows when to remind you.'),
          button('Set due time',()=>{menu.hidePopover();setDueTime()},'setDue'))
      })
      return
    }
    taskMenu(reminder,Array.from(leads,([lead,label])=>
      [label,()=>saveTask(item,{remindBefore:lead}),lead===item.remindBefore]),
      menu=>menu.append(element('p','Keep Fieldwork open with focus alerts on.')))
  },'dueReminder'+(item.remindBefore==null?'':' filled'))
  reminder.prepend(plannerIcon('bell'))
  const repeat=button(item.repeat||'Repeat',()=>taskMenu(repeat,['','Daily','Weekdays','Weekly','Monthly'].map(value=>
    [value||'No repeat',()=>saveTask(item,{repeat:value}),item.repeat===value])),item.repeat?'filled':'')
  repeat.prepend(plannerIcon('habitPage'))
  const tag=button(item.focusTag||'Focus tag',()=>taskMenu(tag,['',...current.tags].map(value=>
    [value||'Use timer tag',()=>saveTask(item,{focusTag:value}),item.focusTag===value,tagIcon(value||'No tag')])),item.focusTag?'filled':'')
  tag.prepend(plannerIcon('tag'))
  const estimate=button('Estimate '+shortTime(targetSeconds(item)),()=>{
    taskMenu(estimate,(practice?[10,20,30]:[15,25,45,60,120]).map(target=>
      [shortTime(target*(practice?1:60)),()=>saveTask(item,{target}),item.target===target]),menu=>{
        const form=element('form','')
        const field=element('input','')
        Object.assign(field,{type:'number',min:1,max:1440,required:true,value:item.target,ariaLabel:'Custom '+unit()})
        form.append(field,element('button','Set '+unit()))
        form.onsubmit=e=>{e.preventDefault();menu.hidePopover();saveTask(item,{target:+field.value})}
        menu.append(form)
      })
  })
  estimate.prepend(plannerIcon('backFocus'))
  estimate.className='filled'
  if(item.focusTag)tag.replaceChildren(tagIcon(item.focusTag),document.createTextNode(item.focusTag))
  chips.append(priorityChip(item),due,...(item.focusTag?[tag]:[]),estimate,reminder,repeat,...(item.focusTag?[]:[tag]),study)
  const worked=element('div','')
  worked.className='taskWorked'
  const start=focusButton(item)
  start.classList.add('startTask')
  const summary=element('div','')
  const total=targetSeconds(item)
  summary.append(element('strong',shortTime(item.seconds)+' of '+shortTime(total)),progress(item.seconds,total))
  start.textContent=start.textContent.replace('Start Focus','Start focus')
  worked.append(summary,start)
  panel.append(header,heading,notes,save,chips)
  if(item.labels)panel.append(element('p',labelsOf(item).map(x=>'#'+x).join('  ')))
  panel.append(worked,element('h3','Subtasks'))
}
plannerIcons.bell='M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM10 20h4'

// The timer and profile share navigation with the planner.
Object.assign(plannerIcons,{
  trend:'M2 18l7-8 5 4 8-10',mix:'M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8',
  tag:'M10 3 6 21M18 3l-4 18M3 9h18M2 15h18',none:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
  work:'M3 7h18v13H3zM8 7V4h8v3M3 12h18',study:'M2 9l10-5 10 5-10 5zM6 12v5l6 3 6-3v-5M22 9v8',
  read:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',home:'M2 12l10-9 10 9M5 10v11h5v-7h4v7h5V10',
  run:'M17 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0M6 11l2-4h5l4 5h4M13 7l-3 7 5 2-2 6M10 14l-3 4H2',
  more:'M12 5v.1M12 12v.1M12 19v.1',play:'M7 4v16l13-8z',pause:'M7 5v14M17 5v14',
  restart:'M3 4v6h6M3 10a9 9 0 1 1 1 7',skip:'M5 5v14l10-7zM19 5v14'
})
const tagStyle={
  'No tag':['none','#b7b7bf'],Work:['work','#72b3ff'],Study:['study','#c098ff'],Personal:['profilePage','#ff91c8'],
  Writing:['themePage','#70debd'],Exercise:['run','#ffa160'],Reading:['read','#ffd469'],Chores:['home','#66dccc'],Other:['more','#d5cedf']
}
function tagIcon(tag) {
  const [name,color]=tagStyle[tag]||tagStyle.Other
  const svg=plannerIcon(name)
  svg.style.color=color
  return svg
}
function makeSide(profile) {
  const side=block('side roomSide')
  const fold=button('◫',()=>setNavigationHidden(true),'collapse')
  fold.setAttribute('aria-label','Collapse sidebar')
  const brand=element('h2','Fieldwork')
  brand.prepend(plannerIcon('brand'))
  side.append(block('row',brand,fold))
  function link(id,title,action,active=false) {
    const node=button(title,action,active?'chosen':'')
    node.prepend(plannerIcon(id))
    if(active) node.setAttribute('aria-current','page')
    return node
  }
  function leave() {
    for(const id of ['dashboard','hub','list']) if(get(id).open) get(id).close()
  }
  const focus=link('backFocus','Focus',()=>{leave();get('toggle').focus()},!profile)
  focus.append(block('sideClock'))
  side.append(focus,link('taskPage','Tasks',()=>{leave();openList('task')}),
    link('habitPage','Habits',()=>{leave();openList('habit')}),link('statsPage','Statistics',openCalendar))
  const settings=scroll=>{
    if(get('hub').open&&profile)get('dashboard').close()
    openHub(scroll)
  }
  const theme=link('themePage','Theme',()=>openThemes())
  theme.append(element('small',''))
  const music=link('soundsPage','Music',get('soundsPage').onclick)
  music.append(element('small',''))
  const account=link('profilePage','Profile',()=>{if(!profile)openDashboard();else get('profileContent').scrollTop=0},profile)
  account.append(block('sideStreak'))
  side.append(block('utilities',theme,music,link('configPage','Settings',()=>settings(false)),account))
  return {side,theme:theme.lastChild,music:music.lastChild,clock:focus.lastChild}
}
const homeSide=makeSide(false), profileSide=makeSide(true)
document.body.prepend(homeSide.side)
get('dashboard').prepend(profileSide.side)
const expand=()=>setNavigationHidden(false)
const expandProfile=button('◫',expand,'expandProfile')
expandProfile.setAttribute('aria-label','Expand sidebar')
get('profileContent').prepend(expandProfile)
const openDrawer=get('menu').onclick
get('menu').onclick=()=>document.body.classList.contains('compactRail')&&innerWidth>800?expand():openDrawer()
const picker=get('pickMenu')
const triggers={tag:get('pickTag'),task:get('pickTask'),habit:get('pickHabit')}
let picking=''
function hidePicker() {
  if (picking) triggers[picking].setAttribute('aria-expanded','false')
  picker.hidden=true
  picking=''
}
function positionPicker() {
  if (!picking) return
  const target=triggers[picking].getBoundingClientRect()
  picker.style.left=Math.max(10,Math.min(target.left,innerWidth-picker.offsetWidth-12))+'px'
  picker.style.top=target.bottom+7+'px'
  picker.style.maxHeight=Math.max(110,innerHeight-target.bottom-20)+'px'
}
function showPicker(kind) {
  const close=picking===kind
  hidePicker()
  if (close||!current) return
  picking=kind
  triggers[kind].setAttribute('aria-expanded','true')
  picker.dataset.kind=kind
  picker.replaceChildren()
  const tags=kind==='tag'
  const items=tags?current.tags.map(tag=>({id:tag,title:tag})):current.items.filter(item=>
    item.kind===kind&&!item.done&&!item.archived&&!item.manual&&!item.inbox&&eligible(item,current.today))
  for(const item of items) {
    const chosen=current[kind]===item.id
    const option=button('',async()=>{
      hidePicker()
      if (!tags && !await confirmPin(kind)) return
      const ok=tags?await update('tag',{tag:item.id}):await update('item',{kind,operation:'pin',id:chosen?'':item.id})
      if (!ok) notify('The timer changed. Please try again.')
      triggers[kind].focus()
    })
    option.setAttribute('aria-pressed',String(chosen))
    option.append(tags?tagIcon(item.id):kind==='task'?prioritySign(item):plannerIcon(kind+'Page'),element('span',kind==='task'?item.title+' · '+(item.remaining?amount(item.remaining)+' left':'Estimate reached'):item.title))
    if(chosen) option.append(plannerIcon('completed'))
    picker.append(option)
  }
  if (!tags) {
    if (!items.length) picker.append(block('noPins',plannerIcon(kind+'Page'),element('p',kind==='task'?'Your To Do tasks appear here.':'Your focus time habits appear here.')))
    picker.append(button(kind==='task'?'New task':'Manage habits',()=>{
      hidePicker()
      openList(kind)
      if(kind==='task') openEditor()
      else selectSection('manage')
    },'managePins'))
  }
  picker.hidden=false
  positionPicker()
  picker.querySelector('button').focus({preventScroll:true})
}
for(const [kind,trigger] of Object.entries(triggers)) {
  trigger.onclick=()=>showPicker(kind)
  trigger.setAttribute('aria-controls','pickMenu')
  trigger.setAttribute('aria-expanded','false')
}
document.addEventListener('pointerdown',event=>{if(!get('pinBar').contains(event.target))hidePicker()})
document.addEventListener('focusin',event=>{if(!get('pinBar').contains(event.target))hidePicker()})
document.addEventListener('keydown',event=>{
  if(!picking)return
  if(event.key==='Escape'){const trigger=triggers[picking];hidePicker();trigger.focus();return}
  if(event.key==='ArrowDown'||event.key==='ArrowUp'){
    event.preventDefault()
    const nodes=[...picker.querySelectorAll('button')]
    nodes[(nodes.indexOf(document.activeElement)+(event.key==='ArrowDown'?1:-1)+nodes.length)%nodes.length].focus()
  }
})
window.addEventListener('resize',positionPicker)
window.addEventListener('scroll',positionPicker)
const phases=[...get('phasePicker').children]
for(const node of phases) node.onclick=async()=>{
  if (!current||current.phase===node.textContent&&current.status!=='Complete')return
  if (['Running','Paused'].includes(current.status)&&!await ask('Switch interval?','Unfinished time will be discarded. Saved sessions will stay.','Switch'))return
  await update('phase',{phase:node.textContent})
}
for(const id of ['restart','skip']) get(id).append(plannerIcon(id))
get('reset').prepend(plannerIcon('restart'))
function refreshFocus(data,changed) {
  const resting=data.phase!=='Focus'
  document.body.classList.toggle('resting',resting)
  for(const nav of [homeSide,profileSide]) {
    nav.theme.textContent=activeScene().name
    nav.music.textContent=get('song').selectedOptions[0]?.textContent||'Music'
    nav.clock.textContent=data.status==='Running'||data.status==='Paused'?get('time').textContent:''
  }
  const label=get('toggle').textContent
  get('toggle').setAttribute('aria-label',label)
  get('toggle').title=label+' (Space)'
  const symbol=plannerIcon(data.status==='Running'?'pause':data.status==='Complete'?'restart':'play')
  if(data.status==='Complete')symbol.dataset.restart=''
  get('toggle').append(symbol)
  if(!changed)return
  hidePicker()
  phases.forEach(node=>node.setAttribute('aria-pressed',String(node.textContent===data.phase&&data.status!=='Complete')))
  triggers.tag.replaceChildren(tagIcon(data.tag),data.tag)
  for(const kind of ['task','habit']){
    const assignment=kind==='task'?data.focusTask:data.focusHabit
    const item=data.items.find(i=>i.id===(assignment??data[kind]))
    triggers[kind].replaceChildren(item?plannerIcon(kind+'Page'):'＋',element('span',item?.title||'Add '+kind))
    triggers[kind].title=item?'Change or unpin '+item.title:'Add '+kind
    if (assignment!=null && assignment!==data[kind]) {
      const next=data.items.find(i=>i.id===data[kind])?.title||'No '+kind
      const now=item?.title||'No '+kind
      triggers[kind].querySelector('span').textContent=now+' → '+next
      triggers[kind].title='Now: '+now+'. Next: '+next
    }
  }
}


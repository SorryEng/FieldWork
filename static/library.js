// Packaged assets live on the local server. Imports stay in browser storage.
const scenes=[
  ['sunset','Sunset study','Cozy','/sunset.png'],
  ['clouds','Moonlit window','City','/media/clouds.mp4'],
  ['scene1','Meadow shade','Nature','/media/scene1.jpg'],
  ['light','Morning light','Cozy','/media/light.mp4'],
  ['cat','Catnap','Cozy','/media/cat.jpg'],
  ['scene2','Willow lake','Nature','/media/scene2.jpg'],
  ['study','Quiet pages','Cozy','/media/study.mp4'],
  ['scene3','Window shadows','Minimal','/media/scene3.jpg']
].map(([id,name,group,url])=>({id,name,group,url,video:url.endsWith('.mp4'),layout:'Landscape'}))
const tracks=[
  ['evening.webm','An Evening In','Ambient',4519],
  ['nature.mp3','Nature music','Nature',2080],
  ['nature.webm','Nature music II','Nature',2153],
  ['Sunset notes','Sunset notes','Instrumental',0],
  ['Moonlit keys','Moonlit keys','Instrumental',0]
].map(([id,name,group,duration])=>({id,name,group,duration}))
let themeGroup='All', musicGroup='All', lastScene='', breakMuted=false
const wallpaper=get('wallpaper')
const songSelect=get('song')
function allScenes(){
  const file=mediaFiles.art
  if(!file)return scenes
  return [{id:'imported',name:file.name,group:'Imported',url:mediaURLs.art,
    video:file.type.startsWith('video/'),layout:pref('artLayout')||'Landscape'},...scenes]
}
function activeScene(){
  return allScenes().find(s=>s.id===pref('scene'))||scenes[0]
}
function allTracks(){
  return mediaFiles.track?[{id:'imported',name:mediaFiles.track.name,group:'Imported',duration:null},...tracks]:tracks
}
function mediaMessage(art,text){
  const name=art?'theme':'music'
  get(get(name+'Panel').open?name+'Status':'hubMessage').textContent=text
}
function counter(host,id,label,initial,callback) {
  const input=element('input','')
  input.id=id
  input.type='range'
  input.min=0
  input.max=100
  input.value=initial
  input.setAttribute('aria-label',label)
  const value=element('output','')
  const step=delta=>{input.value=Number(input.value)+delta;input.oninput()}
  const minus=button('−',()=>step(-5)),plus=button('+',()=>step(5))
  minus.setAttribute('aria-label','Decrease '+label)
  plus.setAttribute('aria-label','Increase '+label)
  input.oninput=()=>{
    value.value=input.value+'%'
    input.style.setProperty('--level',value.value)
    minus.disabled=+input.value===0
    plus.disabled=+input.value===100
    callback(+input.value)
  }
  get(host).append(block('mediaLabel',plannerIcon(id==='volume'?'soundsPage':'moon'),element('strong',label),value),
    block('mediaRange',minus,input,plus))
  input.oninput()
}
function categories(host,items,selected,choose){
  const groups=['All',...new Set(items.map(item=>item.group))]
  get(host).replaceChildren(...groups.map(group=>{
    const node=button(group,()=>choose(group))
    node.append(element('small',group==='All'?items.length:items.filter(i=>i.group===group).length))
    node.setAttribute('aria-pressed',String(selected===group))
    return node
  }))
}
function applyScene(){
  const scene=activeScene()
  const style=document.documentElement.style
  if(lastScene!==scene.url){
    lastScene=scene.url
    wallpaper.pause()
    wallpaper.hidden=!scene.video
    if(scene.video){
      wallpaper.muted=true
      wallpaper.src=scene.url
      style.setProperty('--room-art','none')
      wallpaper.play().catch(()=>{
        if(scene.url===lastScene) mediaMessage(true,'Video paused by your browser. Select it again to resume.')
      })
    } else {
      wallpaper.removeAttribute('src')
      wallpaper.load()
      style.setProperty('--room-art','url("'+scene.url+'")')
    }
  } else if(scene.video&&wallpaper.paused) wallpaper.play().catch(()=>{})
  for(const nav of [homeSide,profileSide])nav.theme.textContent=scene.name
  document.body.dataset.sceneName=scene.name
  get('themePage').lastChild.textContent=scene.name
}
function sceneImage(scene,preview=false){
  const picture=element(scene.video?'video':'img','')
  if(scene.video){
    picture.muted=true
    picture.playsInline=true
    picture.preload='metadata'
    if(preview){picture.loop=true;picture.autoplay=true}
  } else picture.alt=''
  picture.src=scene.url+(scene.video&&!preview?'#t=0.1':'')
  return picture
}
function sceneTile(scene,preview=false){
  const tile=preview?block('sceneTile'):button('',()=>{
    storePref('scene',scene.id)
    get('themeStatus').textContent=''
    applyScene()
    renderThemes()
  },'sceneTile')
  tile.append(sceneImage(scene,preview),element('strong',scene.name),
    block('sceneBadges',element('small',scene.layout),element('small',scene.video?'Video':'Image')))
  if(!preview){
    const active=scene.id===activeScene().id
    tile.setAttribute('aria-pressed',String(active))
    if(active)tile.append(element('b','✓'))
  }
  return tile
}
function renderThemes(){
  if(!get('themePanel').open)return
  const items=allScenes()
  if(!items.some(i=>i.group===themeGroup))themeGroup='All'
  get('scenePreview').replaceChildren(sceneTile(activeScene(),true))
  categories('themeCats',items,themeGroup,g=>{themeGroup=g;renderThemes()})
  const filter=get('sceneFilter').value
  const visible=items.filter(s=>(themeGroup==='All'||themeGroup===s.group)&&
    ['All formats',s.video?'Video':'Image',s.layout].includes(filter))
  get('sceneCount').textContent=visible.length+(visible.length===1?' theme':' themes')
  get('sceneGrid').replaceChildren(...visible.map(s=>sceneTile(s)))
  if(!visible.length)get('sceneGrid').append(element('p','No matches. Try All formats.'))
}
function openThemes(){
  get('themeStatus').textContent=''
  get('themePanel').showModal()
  renderThemes()
  get('themePanel').scrollTop=0
}
get('themePanel').onclose=()=>{
  get('scenePreview').replaceChildren()
  get('sceneGrid').replaceChildren()
}
get('sceneFilter').onchange=renderThemes
get('uploadScene').onclick=()=>mediaPicker('art')
get('uploadTrack').onclick=()=>mediaPicker('track')
counter('dimControl','darkness','Overlay darkness',pref('darkness')||40,value=>{
  document.documentElement.style.setProperty('--shade',value/100)
  storePref('darkness',value)
})
applyScene()

function minutesLabel(seconds){
  if(!Number.isFinite(seconds))return '—'
  const n=Math.floor(seconds)
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')
}
function updateSeek(){
  const seek=get('seekSong')
  const duration=customSong.duration
  get('seekRow').hidden=songSelect.selectedIndex<2||!Number.isFinite(duration)
  if(get('seekRow').hidden)return
  seek.max=duration
  seek.value=customSong.currentTime
  get('elapsedSong').textContent=minutesLabel(customSong.currentTime)
  get('songLength').textContent=minutesLabel(duration)
}
get('seekSong').oninput=e=>{customSong.currentTime=Number(e.target.value)}
customSong.ontimeupdate=updateSeek
customSong.onloadedmetadata=updateSeek
function syncBreakMusic(){
  breakMuted=get('muteBreaks').checked&&!!current&&current.phase!=='Focus'
  const level=breakMuted?0:+get('volume').value/100
  customSong.muted=breakMuted
  customSong.volume=level
  if(volume)volume.gain.setTargetAtTime(level,audio.currentTime,0.04)
  updatePlaying()
}
function updatePlaying(){
  const track=allTracks().find(t=>t.id===songSelect.value)||tracks[3]
  const playing=!!loop||!customSong.paused
  get('playState').textContent=playing?(breakMuted?'MUTED DURING BREAK':'NOW PLAYING'):'SELECTED TRACK'
  get('trackName').textContent=track.name
  get('trackInfo').textContent=track.group+' · '+(track.duration===0?'Continuous loop':minutesLabel(track.duration||customSong.duration))
  get('play').textContent=playing?'Ⅱ':'▶'
  get('play').setAttribute('aria-label',playing?'Pause music':'Play music')
  for(const nav of [homeSide,profileSide])nav.music.textContent=track.name
  get('soundsPage').replaceChildren(plannerIcon('soundsPage'),'Music',element('span',track.name))
  updateSeek()
}
function selectTrack(id,playNow){
  stopTrack()
  songSelect.value=id
  storePref('song',id)
  beat=0
  get('musicStatus').textContent=''
  if(songSelect.selectedIndex>=2) customSong.src=id==='imported'?mediaURLs.track:'/media/'+id
  else customSong.removeAttribute('src')
  customSong.load()
  syncBreakMusic()
  renderTracks()
  if(playNow)get('play').click()
}
function renderTracks(){
  if(!get('musicPanel').open)return
  const items=allTracks()
  if(!items.some(t=>t.group===musicGroup))musicGroup='All'
  categories('musicCats',items,musicGroup,g=>{musicGroup=g;renderTracks()})
  const filtered=items.filter(t=>musicGroup==='All'||t.group===musicGroup)
  get('trackCount').textContent=filtered.length+(filtered.length===1?' track':' tracks')
  get('trackList').replaceChildren(...filtered.map(track=>{
    const node=button('',()=>{
      if(songSelect.value===track.id)get('play').click()
      else selectTrack(track.id,true)
    },'songRow')
    const chosen=track.id===songSelect.value
    node.setAttribute('aria-pressed',String(chosen))
    node.append(element('i',chosen?'✓':''),block('trackCopy',element('strong',track.name),element('small',track.group)),
      element('small',track.duration===0?'Loop':minutesLabel(track.duration)))
    return node
  }))
}
function openMusic(){
  get('musicPanel').showModal()
  get('musicPanel').scrollTop=0
  updatePlaying()
  renderTracks()
}
get('muteBreaks').checked=pref('muteBreaks')==='on'
get('muteBreaks').onchange=e=>{
  storePref('muteBreaks',e.target.checked?'on':'off')
  syncBreakMusic()
}
counter('volumeControl','volume','Volume',pref('volume')||30,value=>{
  storePref('volume',value)
  syncBreakMusic()
})
customSong.preload='metadata'
if(songSelect.selectedIndex>=2)selectTrack(songSelect.value,false)
customSong.addEventListener('loadedmetadata',updatePlaying)


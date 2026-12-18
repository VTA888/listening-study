const $=s=>document.querySelector(s)
const view=$('#view'), statusBox=$('#status'), notice=$('#alert')
const group=Boolean(config.invitation)
const deviceKey='modify-listener-v1'
let ticket=group?'':location.hash.slice(1)
const trial=ticket==='trial'
const dims=['属性转换','时间与节奏','音频质量']
const hints=['变成要求的声音了吗？','和原音的时间、节奏一致吗？','听起来清晰、自然吗？']
const criteria=[
 ['对照题目，只判断目标特征。比如小型犬变大型犬，要听起来像大狗叫，仅仅变响不算。','没变或变错了','有些像目标','很像目标'],
 ['对照原音，听每次声音何时开始、持续多久、间隔多长。留意漏掉或多出的声响。','明显错位或漏拍','部分时间有偏差','几乎完全一致'],
 ['单独听编辑结果，留意新增的杂音、破音、断裂或不自然的声音。即使没改对，音质也可以打高分。','失真严重','有明显瑕疵','清晰自然']
]
const rules='<ul class="rubric">'+criteria.map(([desc,low,mid,high],i)=>'<li><b>'+dims[i]+'</b><strong>'+hints[i]+'</strong><div>'+desc+'</div><div class="anchors"><span>1 分 · '+low+'</span><span>3 分 · '+mid+'</span><span>5 分 · '+high+'</span></div></li>').join('')+'</ul>'
const scale='1 分最低，5 分最高。介于相邻示例之间时，选 2 或 4 分。'
let key=trial?'listening-trial-v3':'listening-v2-'+ticket
const minimumSeconds=4
let study,answers,heard,index=0,player=new Audio(),playing=-1,auto=false,loading=false
let playingTime=Array.from({length:4},()=>Array(7).fill(0))
let measure=()=>{}
const save=()=>{try{localStorage.setItem(key,JSON.stringify({rev:study.rev,answers,heard,index,playingTime}))}catch{}}
const initial=()=>Array.from({length:4},()=>Array.from({length:6},()=>[0,0,0]))
async function request(extra={},enrolling=false){
 if(trial){
  if(!extra.answers)return {id:'试评',questions:await (await fetch('trial.json?v=3')).json(),scores:[],rev:0}
  return {done:extra.answers.length===4,id:'试评',rev:0}
 }
 const endpoint=enrolling?config.endpoint.replace(/listen_v1$/,'listen_join_v1'):config.endpoint
 const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(config.publish?{Authorization:'Bearer '+config.publish}:{})},body:JSON.stringify({ticket,...extra}),signal:AbortSignal.timeout(22000)})
 if(!response.ok)throw Error()
 const obj=await response.json()
 if(obj.error)throw Error(obj.error)
 return obj
}
function finished(id){
 try{localStorage.removeItem(key)}catch{}
 statusBox.textContent=id
 if(trial){
  view.innerHTML='<div class="card intro"><div class="tint">4 / 4 · 已完成</div><h1>试评结束</h1><p>本次没有上传任何评分。</p><button class="primary" onclick="location.reload()">重新试评</button></div>'
  return
 }
 view.innerHTML='<div class="card intro"><div class="tint">4 / 4 · 已完成</div><h1>谢谢你的参与</h1><p>全部评分已提交，编号为 '+id+'。现在可以关闭此页。</p></div>'
}
function unavailable(msg){
 view.innerHTML='<div class="card intro"><h2>'+msg+'</h2><p class="muted">请使用组织者发给你的完整链接。</p><button class="primary" id="retry">重新加载</button></div>'
 $('#retry').onclick=()=>location.reload()
}
function groupIntro(){
 let returning=false
 try{ returning=!!localStorage.getItem(deviceKey) }catch{}
 statusBox.textContent='匿名听评'
 view.innerHTML='<div class="card intro"><div class="tint">4 题　·　预计 5–10 分钟</div><h1>请戴好耳机，在安静处作答</h1><p>每题先听原音，再听 A–F 六段结果。原音和每段结果各播放超过 4 秒，看到 ✓ 即可切换。请给 A–F 分别打三项分，允许同分，可以回听。每题顺序都会变化。</p>'+rules+'<p class="tint">'+scale+'</p><p class="muted">本次听评自愿参加，评分仅用于研究。系统自动分配匿名编号，记录评分和提交时间。请每人只参加一次，中途退出后用同一设备和浏览器打开原链接即可继续。</p><button class="primary" id="start">'+(returning?'查看进度或继续听评':'开始听评')+'</button></div>'
 $('#start').onclick=async()=>{
  $('#start').disabled=true
  $('#start').textContent='正在载入…'
  notice.textContent=''
  const start=async()=>{
   try{
    ticket=localStorage.getItem(deviceKey)
    if(!ticket){
     ticket=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
     localStorage.setItem(deviceKey,ticket)
    }
    key='listening-v2-'+ticket
   }catch{
    groupIntro()
    notice.textContent='请允许浏览器保存听评进度，再重新开始。'
    return
   }
   await load(true)
  }
  if(navigator.locks)await navigator.locks.request(deviceKey,start)
  else await start()
 }
}
async function load(joining=false){
 if(group&&!joining)return groupIntro()
 if(!trial&&!/^[0-9a-f]{32}$/.test(ticket))return unavailable('需要个人听评链接')
 if(!trial&&!config.endpoint)return unavailable('正式听评尚未开放')
 try{
  study=await request(joining?{invitation:config.invitation}:{},joining)
  if(study.done)return finished(study.id)
  statusBox.textContent=(config.test?'本机试评 · ':'')+study.id
  answers=initial()
  heard=Array.from({length:4},()=>Array(7).fill(false))
  study.scores.forEach((r,i)=>{answers[i]=r;heard[i].fill(true)})
  index=study.scores.length
  try{
   const cached=JSON.parse(localStorage.getItem(key))
   if(cached?.rev===study.rev){
    answers=cached.answers;heard=cached.heard;index=cached.index
    if(cached.playingTime)playingTime=cached.playingTime
   }
  }catch{}
  if(group)return render()
  view.innerHTML='<div class="card intro"><div class="tint">4 题　·　预计 5–10 分钟</div><h1>请戴好耳机，在安静处作答</h1><p>每题先听原音，再听 A–F 六段结果。原音和每段结果各播放超过 4 秒，看到 ✓ 即可切换。请给 A–F 分别打三项分，允许同分，可以回听。每题顺序都会变化。</p>'+rules+'<p class="tint">'+scale+'</p><p class="muted">本次听评自愿参加，评分仅用于研究。系统按编号记录各题的分数和提交时间。请勿转发个人链接。点击下一题会保存本题。</p><button class="primary" id="start">'+(study.rev?'继续听评':'开始听评')+'</button></div>'
  if(trial){
   statusBox.textContent='试评 · 不上传分数'
   view.querySelector('.muted').textContent='这是试评页面。分数仅临时保存在当前浏览器中，完成后清除，不计入实验。'
  }
  $('#start').onclick=render
 }catch(e){unavailable(e.message==='ticket'?'链接无效或已停用':'暂时无法连接评分服务')}
}
function stop(){
 measure()
 measure=()=>{}
 auto=false;playing=-1
 player.onended=player.ontimeupdate=player.onerror=null
 player.pause();player.removeAttribute('src');player.load()
}
function track(i){
 return '<button class="play" data-track="'+i+'"><span class="icon">▶</span>'+(i?'音频 '+String.fromCharCode(64+i):'原音')+'<span class="cue"></span></button>'
}
function update(){
 document.querySelectorAll('.play').forEach((b,i)=>{
  const on=playing===i
  b.classList.toggle('playing',on)
  b.classList.toggle('heard',heard[index][i])
  b.querySelector('.icon').textContent=on?'Ⅱ':heard[index][i]?'✓':'▶'
  b.querySelector('.cue').textContent=on?(heard[index][i]?'✓':Math.floor(playingTime[index][i])+'s'):''
 })
 $('#all').textContent=auto?'停止连播':'按顺序连播'
 const count=answers[index].flat().filter(Boolean).length
 $('#msg').textContent='已评 '+count+' / 18'
}
function play(i,chain=false){
 if(loading)return
 stop();notice.textContent=''
 auto=chain;playing=i
 const a=player
 a.src='clips/'+study.questions[index].clips[i]+'.wav'
 if(i<6){
  const nextClip=$('#prefetch')||document.createElement('link')
  nextClip.id='prefetch';nextClip.rel='prefetch'
  nextClip.href='clips/'+study.questions[index].clips[i+1]+'.wav'
  document.head.append(nextClip)
 }
 const current=index,previous=playingTime[current][i]
 // Count only media actually played, never elapsed loading time or a seek.
 measure=()=>{
  if(playing!==i||heard[current][i])return
  let seconds=previous
  const ranges=a.played
  for(let j=0;j<ranges.length;j++)seconds+=ranges.end(j)-ranges.start(j)
  if(seconds<=playingTime[current][i])return
  playingTime[current][i]=seconds
  if(seconds>minimumSeconds)heard[current][i]=true
  save()
 }
 a.ontimeupdate=()=>{if(playing===i&&current===index){measure();update()}}
 a.onended=()=>{
  if(a!==player||current!==index)return
  measure();playing=-1
  if(auto&&i<6)play(i+1,true)
  else{auto=false;update()}
 }
 function fail(){
  if(a!==player||playing!==i)return
  measure();auto=false;playing=-1;update()
  notice.textContent='播放未能继续，请检查网络并点击对应音频重试。'
 }
 a.onerror=fail
 update();a.play().catch(e=>{if(e.name!=='AbortError')fail()})
}
function render(){
 stop();notice.textContent=''
 const q=study.questions[index]
 const bars=[0,1,2,3].map(i=>'<i class="'+(i<=index?'on':'')+'"></i>').join('')
 let html='<div class="card"><div class="line"><span class="tint">第 '+(index+1)+' / 4 题</span><small>每段播放超过 4 秒即可 ✓</small></div><div class="progress">'+bars+'</div><div id="head"><h2>'+q.text+'</h2><div class="actions">'+track(0)+'<button class="tint" id="all">按顺序连播</button></div><small>'+scale+'</small></div><details><summary>查看三项评分标准</summary>'+rules+'</details><div class="scoregrid labels"><div>试听</div>'+dims.map((d,i)=>'<div>'+d+'<small>'+hints[i]+'</small></div>').join('')+'</div>'
 for(let r=0;r<6;r++){
  html+='<div class="scoregrid"><div class="track">'+track(r+1)+'</div>'
  for(let d=0;d<3;d++){
   html+='<div role="group" class="scale" aria-label="'+dims[d]+'">'
   for(let v=1;v<=5;v++)html+='<button data-r="'+r+'" data-d="'+d+'" aria-pressed="'+(answers[index][r][d]===v)+'" aria-label="音频 '+String.fromCharCode(65+r)+' '+dims[d]+' '+v+' 分" title="'+(v%2?criteria[d][(v+1)/2]:v+' 分')+'">'+v+'</button>'
   html+='</div>'
  }
  html+='</div>'
 }
 view.innerHTML=html+'</div><footer>'+(index?'<button id="back">上一题</button>':'')+'<div id="msg"></div><button id="next" class="primary">'+(index===3?'提交全部评分':'下一题 →')+'</button></footer>'
 document.querySelectorAll('.play').forEach((b,i)=>b.onclick=()=>{if(i===playing){stop();update()}else play(i)})
 $('#all').onclick=()=>{if(auto){stop();update()}else play(0,true)}
 document.querySelectorAll('.scale button').forEach(b=>b.onclick=()=>{
  if(loading)return
  const {r,d}=b.dataset
  answers[index][r][d]=Number(b.textContent)
  b.parentElement.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)))
  notice.textContent='';save();update()
 })
 if($('#back'))$('#back').onclick=()=>{if(!loading){index--;render()}}
 $('#next').onclick=advance
 window.scrollTo(0,0);update();save()
}
async function advance(){
 if(loading)return
 measure()
 const missing=heard[index].findIndex(h=>!h)
 if(missing>=0){notice.textContent='请继续播放'+(missing?'音频 '+String.fromCharCode(64+missing):'原音')+'，累计超过 4 秒即可。';return}
 if(answers[index].flat().includes(0)){notice.textContent='还有未评分的项目，请检查后继续。';return}
 if(index===3&&!confirm(trial?'结束试评并清除本次分数？':'提交后无法修改，确认提交全部评分？'))return
 stop();update();notice.textContent=''
 loading=true;$('#next').disabled=true;$('#msg').textContent='保存中…'
 try{
  const n=Math.max(index+1,study.scores.length)
  const saved=await request({answers:answers.slice(0,n),previous:study.rev})
  if(saved.done)return finished(saved.id)
  study.rev=saved.rev;study.scores=answers.slice(0,n)
  index++;render()
 }catch(e){
  $('#next').disabled=false;update()
  notice.textContent=e.message==='stale'?'此链接已在其他页面保存，请刷新后继续。':'保存未确认。请保留此页面，网络恢复后再试。'
 }finally{loading=false}
}
window.addEventListener('hashchange',()=>location.reload())
load()

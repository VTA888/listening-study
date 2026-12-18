const $=s=>document.querySelector(s)
const view=$('#view'), statusBox=$('#status'), notice=$('#alert')
const ticket=location.hash.slice(1)
const trial=ticket==='trial'
const dims=['指令符合','声音质量','内容保留']
const rules='<ul><li><b>指令符合</b>是否听到了要求的变化？只看目标属性。</li><li><b>声音质量</b>声音是否自然、清晰，少杂音、少失真？</li><li><b>内容保留</b>原有的背景、节奏和其他无需改变的声音保留得怎样？</li></ul>'
const scale='1 很差　2 较差　3 一般　4 较好　5 很好'
const key='listening-v1-'+ticket
let study,answers,heard,index=0,player=new Audio(),playing=-1,auto=false,loading=false
const save=()=>{try{localStorage.setItem(key,JSON.stringify({rev:study.rev,answers,heard,index}))}catch{}}
const initial=()=>Array.from({length:4},()=>Array.from({length:6},()=>[0,0,0]))
async function request(extra={}){
 if(trial){
  if(!extra.answers)return {id:'试评',questions:await (await fetch('trial.json')).json(),scores:[],rev:0}
  return {done:extra.answers.length===4,id:'试评',rev:0}
 }
 const response=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'application/json',...(config.publish?{Authorization:'Bearer '+config.publish}:{})},body:JSON.stringify({ticket,...extra}),signal:AbortSignal.timeout(22000)})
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
async function load(){
 if(!trial&&!/^[0-9a-f]{32}$/.test(ticket))return unavailable('需要个人听评链接')
 if(!trial&&!config.endpoint)return unavailable('正式听评尚未开放')
 try{
  study=await request()
  if(study.done)return finished(study.id)
  statusBox.textContent=(config.test?'本机试评 · ':'')+study.id
  answers=initial()
  heard=Array.from({length:4},()=>Array(7).fill(false))
  study.scores.forEach((r,i)=>{answers[i]=r;heard[i].fill(true)})
  index=study.scores.length
  try{
   const cached=JSON.parse(localStorage.getItem(key))
   if(cached?.rev===study.rev)({answers,heard,index}=cached)
  }catch{}
  view.innerHTML='<div class="card intro"><div class="tint">4 题　·　预计 5–10 分钟</div><h1>请戴好耳机，在安静处作答</h1><p>每题先听原音，再听六段编辑结果。按自己的听感独立打分，允许同分，也可以回听。每题的字母顺序都会变化。</p>'+rules+'<p class="tint">'+scale+'</p><p class="muted">本次听评自愿参加，评分仅用于研究。系统按编号记录各题的分数和提交时间。请勿转发个人链接。点击下一题会保存本题。</p><button class="primary" id="start">'+(study.rev?'继续听评':'开始听评')+'</button></div>'
  if(trial){
   statusBox.textContent='试评 · 不上传分数'
   view.querySelector('.muted').textContent='这是试评页面。分数仅临时保存在当前浏览器中，完成后清除，不计入实验。'
  }
  $('#start').onclick=render
 }catch(e){unavailable(e.message==='ticket'?'链接无效或已停用':'暂时无法连接评分服务')}
}
function stop(){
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
  b.classList.toggle('heard',!on&&heard[index][i])
  b.querySelector('.icon').textContent=on?'Ⅱ':heard[index][i]?'✓':'▶'
  b.querySelector('.cue').textContent=on?Math.floor(player.currentTime)+'s':''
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
 const current=index
 a.ontimeupdate=()=>{if(a===player&&current===index)update()}
 a.onended=()=>{
  if(a!==player||current!==index)return
  heard[index][i]=true;playing=-1;save()
  if(auto&&i<6)play(i+1,true)
  else{auto=false;update()}
 }
 function fail(){
  if(a!==player||playing!==i)return
  auto=false;playing=-1;update()
  notice.textContent='播放未能继续，请检查网络并点击对应音频重试。'
 }
 a.onerror=fail
 update();a.play().catch(e=>{if(e.name!=='AbortError')fail()})
}
function render(){
 stop();notice.textContent=''
 const q=study.questions[index]
 const bars=[0,1,2,3].map(i=>'<i class="'+(i<=index?'on':'')+'"></i>').join('')
 let html='<div class="card"><div class="line"><span class="tint">第 '+(index+1)+' / 4 题</span><small>每段都请听完一次</small></div><div class="progress">'+bars+'</div><div id="head"><h2>'+q.text+'</h2><div class="actions">'+track(0)+'<button class="tint" id="all">按顺序连播</button></div><small>'+scale+'</small></div><details><summary>查看评分说明</summary>'+rules+'</details><div class="scoregrid labels"><div>试听</div><div>指令符合<small>变化准确</small></div><div>声音质量<small>清晰自然</small></div><div>内容保留<small>其他声音不变</small></div></div>'
 for(let r=0;r<6;r++){
  html+='<div class="scoregrid"><div class="track">'+track(r+1)+'</div>'
  for(let d=0;d<3;d++){
   html+='<div role="group" class="scale" aria-label="'+dims[d]+'">'
   for(let v=1;v<=5;v++)html+='<button data-r="'+r+'" data-d="'+d+'" aria-pressed="'+(answers[index][r][d]===v)+'" aria-label="音频 '+String.fromCharCode(65+r)+' '+dims[d]+' '+v+' 分">'+v+'</button>'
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
 const missing=heard[index].findIndex(h=>!h)
 if(missing>=0){notice.textContent='请先完整播放'+(missing?'音频 '+String.fromCharCode(64+missing):'原音')+'。';return}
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

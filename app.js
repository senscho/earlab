"use strict";
const $=id=>document.getElementById(id), F=[125,250,500,1000,2000,3000,4000,6000,8000,12000,16000], LOW=-100,HIGH=-35, INITIAL=-65;
const modes=[['scan','Adaptive Sweep','관심 구간 탐색 · 정밀 스윕','∿'],['compare','L/R Compare','좌우 교대 비프','↔'],['sweep','Frequency Sweep','좌우 주파수 순회','∿'],['manual','Manual Threshold','슬라이더로 임계값 기록','≋'],['blind','Blind Adaptive','연속 랜덤 비프 · 자동 적응','◉'],['2afc','2AFC','두 구간 중 소리 선택','Ⅱ']];
let mode='scan',freq=1000,ear='L',level=INITIAL,selected=new Set([1000]),ctx=null,bus=null,playing=false,run=0,timers=[],nodes=new Set(),session=[],trials=[],test=null,currentChartMode='all',history=[];
try{history=JSON.parse(localStorage.getItem('earlab-v1')||'[]');if(!Array.isArray(history))history=[]}catch{}
const random=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.floor(Math.random()*a.length)],clamp=x=>Math.max(LOW,Math.min(HIGH,x)),fmt=f=>f>=1000?(f/1000)+'k':String(f),avg=a=>a.reduce((s,x)=>s+x,0)/a.length,sd=a=>a.length>1?Math.sqrt(a.reduce((s,x)=>s+(x-avg(a))**2,0)/(a.length-1)):null,round=x=>x==null?'—':Number(x).toFixed(1);
function after(ms,fn,token=run){const t=setTimeout(()=>{timers=timers.filter(x=>x!==t);if(token===run)fn()},ms);timers.push(t)}
async function audio(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio를 지원하지 않는 브라우저입니다.');if(!ctx){ctx=new AC();bus=ctx.createGain();bus.gain.value=0;bus.connect(ctx.destination)}await ctx.resume();if(ctx.state!=='running')throw Error('오디오 활성화 실패. Safari에서 다시 시도하세요.');if(ctx.sampleRate<=32000)throw Error('이 오디오 경로는 16 kHz 테스트를 지원하지 않습니다.');bus.gain.cancelScheduledValues(ctx.currentTime);bus.gain.setValueAtTime(1,ctx.currentTime)}
function tone(f,e,db,delay=.06,dur=.28){if(!ctx||ctx.state!=='running'||!playing)return;const t=ctx.currentTime+delay,osc=ctx.createOscillator(),gain=ctx.createGain(),merge=ctx.createChannelMerger(2),peak=10**(clamp(db)/20);osc.type='sine';osc.frequency.setValueAtTime(f,t);gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(peak,t+.025);gain.gain.setValueAtTime(peak,t+dur-.025);gain.gain.linearRampToValueAtTime(0,t+dur);osc.connect(gain);gain.connect(merge,0,e==='L'?0:1);merge.connect(bus);nodes.add(osc);osc.onended=()=>{nodes.delete(osc);osc.disconnect();gain.disconnect();merge.disconnect()};osc.start(t);osc.stop(t+dur+.01)}
function stop(reason='',silent=false){if(scan)captureScan();run++;playing=false;timers.forEach(clearTimeout);timers=[];if(bus&&ctx){bus.gain.cancelScheduledValues(ctx.currentTime);bus.gain.setValueAtTime(0,ctx.currentTime)}for(const n of nodes){try{n.stop()}catch{}}nodes.clear();test=null;$('stop').disabled=true;if(!silent){renderControl();if(reason)$('live').innerHTML='<div class="livepanel small">'+reason+'</div>'}}
window.addEventListener('pagehide',()=>stop('',true));document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop('화면 전환으로 중단했습니다.')});window.addEventListener('blur',()=>{if(playing)stop('화면 전환으로 중단했습니다.')});$('stop').onclick=()=>stop('중단했습니다. 완료된 측정값은 결과에 남아 있습니다.');
$('ready').onchange=()=>{if(!$('ready').checked)stop('준비 상태를 다시 확인하세요.');else renderControl()};
function tab(id){if(playing)stop('',true);document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==id);document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));if(id==='test')renderControl();if(id==='results')renderResults();if(id==='history')renderHistory()}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
function renderModes(){$('modes').innerHTML=modes.map(([id,name,desc,mark])=>'<button class="mode '+(mode===id?'active':'')+'" data-mode="'+id+'"><span class="mark">'+mark+'</span><span><b>'+name+'</b><small>'+desc+'</small></span></button>').join('');document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{if(playing)stop('',true);mode=b.dataset.mode;renderModes();renderControl();$('work').scrollIntoView({block:'nearest',behavior:'smooth'})})}
const desc={scan:'한쪽 귀에 같은 음량의 연속 순음을 천천히 스윕합니다. 들림 상태가 바뀔 때마다 탭하고 관심 구간을 다시 측정하세요.',compare:'같은 레벨의 순음을 왼쪽과 오른쪽에 번갈아 재생합니다.',sweep:'125 Hz부터 16 kHz까지 각 주파수에서 왼쪽·오른쪽 순서로 비프를 재생합니다.',manual:'한쪽 귀에서 반복되는 비프를 듣고 레벨을 낮춰, 더 이상 들리지 않는 경계값을 기록하세요.',blind:'비프가 계속 자동으로 재생됩니다. 들릴 때마다 해당 귀를 누르세요. 소리가 안 들리면 아무것도 누르지 마세요. 주파수·귀·음량·시점은 숨겨집니다.', '2afc':'두 구간 중 소리가 있었던 구간을 고르세요. 어느 귀에도 날 수 있으며 음량은 숨겨집니다.'};
function levelHTML(){return '<div class="field"><div class="val"><label for="level">디지털 신호 레벨</label><span class="value" id="levelText">'+level+' dBFS</span></div><input class="range" id="level" type="range" min="-100" max="-35" step="1" value="'+level+'"><div class="ends"><span>−100 · 작음</span><span>−35 · 상한</span></div></div>'}
function freqHTML(){
 const index=F.indexOf(freq);
 return '<div class="field frequency-field"><div class="val"><label for="freq">주파수</label><output class="value" id="freqText" for="freq">'+freq.toLocaleString()+' Hz</output></div><input class="range frequency-range" id="freq" type="range" min="0" max="'+(F.length-1)+'" step="1" value="'+index+'" aria-valuetext="'+freq+' Hz" list="freqStops"><datalist id="freqStops">'+F.map((f,i)=>'<option value="'+i+'" label="'+fmt(f)+'"></option>').join('')+'</datalist><div class="frequency-ticks" aria-hidden="true">'+F.map((f,i)=>'<span class="'+(i===index?'selected':'')+'" data-tick="'+i+'"><i></i><small>'+fmt(f)+'</small></span>').join('')+'</div></div>'
}
function renderControl(){if(mode==='scan'){renderScanControl();return}const advanced=mode==='blind'||mode==='2afc';$('workHead').innerHTML='<h2>'+modes.find(m=>m[0]===mode)[1]+'</h2><div class="sub">'+desc[mode]+'</div>';$('live').innerHTML='';let html='';
if(advanced){html='<div class="field"><div class="fieldtitle">측정 주파수 (좌우 모두)</div><div class="chips">'+F.map(f=>'<button class="chip '+(selected.has(f)?'on':'')+'" data-f="'+f+'">'+fmt(f)+' Hz</button>').join('')+'</div></div><div class="field"><div class="row"><button id="quick" class="secondary">1 kHz</button><button id="standard" class="secondary">250–8 kHz</button><button id="all" class="secondary">전체</button></div></div><p class="note">주파수당 두 독립 측정 × 두 귀. 정확도에 따라 소요 시간이 달라집니다. 현재 '+selected.size+'개 선택.</p>'}
else{if(mode!=='sweep')html+=freqHTML();if(mode==='manual')html+='<div class="field"><div class="fieldtitle">귀 선택</div><div class="seg"><button data-ear="L" class="'+(ear==='L'?'on':'')+'">왼쪽 L</button><button data-ear="R" class="'+(ear==='R'?'on':'')+'">오른쪽 R</button></div></div>';html+=levelHTML()}
html+='<button id="start" class="primary" '+(!$('ready').checked||playing||(advanced&&!selected.size)?'disabled':'')+'>'+ (advanced?'블라인드 측정 시작':'재생 시작')+'</button>';if(mode==='manual')html+='<button id="record" class="secondary" style="margin-top:10px" '+(!playing?'disabled':'')+'>안 들리는 경계 기록</button>';$('controls').innerHTML=html;
if($('freq'))$('freq').oninput=e=>{const i=+e.target.value;freq=F[i];$('freqText').textContent=freq.toLocaleString()+' Hz';e.target.setAttribute('aria-valuetext',freq+' Hz');document.querySelectorAll('[data-tick]').forEach(t=>t.classList.toggle('selected',+t.dataset.tick===i));if(playing&&$('record'))$('record').disabled=true};
if($('level'))$('level').oninput=e=>{level=+e.target.value;$('levelText').textContent=level+' dBFS'};
document.querySelectorAll('[data-ear]').forEach(b=>b.onclick=()=>{if(playing)stop('',true);ear=b.dataset.ear;renderControl()});
document.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>{if(playing)return;const f=+b.dataset.f;selected.has(f)?selected.delete(f):selected.add(f);renderControl()});
for(const [id,list] of [['quick',[1000]],['standard',[250,500,1000,2000,4000,8000]],['all',F]])if($(id))$(id).onclick=()=>{if(!playing){selected=new Set(list);renderControl()}};
$('start').onclick=start;if($('record'))$('record').onclick=()=>{if(!playing)return;session.push({mode:'manual',freq,ear,value:level,quality:'manual',time:new Date().toISOString()});updateCount();stop('기록했습니다: '+fmt(freq)+' Hz · '+ear+' · '+level+' dBFS.');}
}
// Continuous one-ear, fixed-level logarithmic sweep; no automatic gain increase.
let scan=null,scanRange=[125,16000],scanEar='L',scanDirection='up',scanDetail=false;
function fLabel(f){return Math.round(f).toLocaleString()+' Hz'}
function scanFreqAt(s,t){return s.from*Math.pow(s.to/s.from,Math.max(0,Math.min(1,t/s.duration)))}
function scanElapsed(){return Math.max(0,Math.min(scan.duration,ctx.currentTime-scan.audioStart))}
function scanDuration(){return Math.max(8,Math.min(75,Math.log2(scanRange[1]/scanRange[0])*(scanDetail?24:9)))}
function latestScan(){return session.filter(x=>x.mode==='scan').at(-1)}
function renderScanControl(){
 $('workHead').innerHTML='<h2>Adaptive Sweep</h2><div class="sub">'+desc.scan+'</div>';
 const last=latestScan(),duration=scanDuration();
 $('controls').innerHTML='<div class="field"><div class="fieldtitle">측정할 귀</div><div class="seg"><button data-scan-ear="L" class="'+(scanEar==='L'?'on':'')+'">왼쪽 L</button><button data-scan-ear="R" class="'+(scanEar==='R'?'on':'')+'">오른쪽 R</button></div></div>'+levelHTML()+
 '<div class="field"><div class="val"><label>주파수 범위</label><b>'+fLabel(scanRange[0])+' – '+fLabel(scanRange[1])+'</b></div><div class="row"><button class="secondary" id="scanFull">전체 범위</button><button class="secondary" id="scanReverse">방향: '+(scanDirection==='up'?'저 → 고':'고 → 저')+'</button></div><div class="note" style="margin-top:9px">'+(scanDetail?'정밀 스윕':'탐색 스윕')+' · 약 '+Math.round(duration)+'초 · 음량 고정</div></div>'+
 '<button class="primary" id="scanStart" '+(!$('ready').checked||playing?'disabled':'')+'>스윕 시작</button>'+
 '<p class="note">편안한 낮은 음량으로 시작하세요. 소리가 바뀌거나 사라지는 지점을 탭합니다. 최대 레벨 −35 dBFS. 실제 음압은 미보정입니다.</p>'+
 (last?'<div class="scan-latest">'+scanCard(last,true)+'</div>':'');
 $('live').innerHTML='';
 $('level').oninput=e=>{level=+e.target.value;$('levelText').textContent=level+' dBFS'};
 document.querySelectorAll('[data-scan-ear]').forEach(b=>b.onclick=()=>{scanEar=b.dataset.scanEar;renderScanControl()});
 $('scanFull').onclick=()=>{scanRange=[125,16000];scanDetail=false;renderScanControl()};
 $('scanReverse').onclick=()=>{scanDirection=scanDirection==='up'?'down':'up';renderScanControl()};
 $('scanStart').onclick=startScan;
 document.querySelectorAll('[data-refine]').forEach(b=>b.onclick=()=>{
  const r=last.interests[+b.dataset.refine];scanRange=[r.lo,r.hi];scanDetail=true;scanEar=last.ear;level=last.level;scanDirection=last.direction==='up'?'down':'up';renderScanControl();$('work').scrollIntoView({block:'start',behavior:'smooth'})
 });
 if($('repeatScan'))$('repeatScan').onclick=()=>{scanRange=[last.lo,last.hi];scanDetail=last.detail;scanEar=last.ear;level=last.level;scanDirection=last.direction==='up'?'down':'up';renderScanControl()}
}
async function startScan(){
 if(playing||!$('ready').checked)return;const token=++run;playing=true;
 try{await audio();if(token!==run||!playing){if(!playing&&bus)bus.gain.value=0;return}}
 catch(e){stop();$('live').textContent=e.message;return}
 $('stop').disabled=false;
 const duration=scanDuration(),from=scanDirection==='up'?scanRange[0]:scanRange[1],to=scanDirection==='up'?scanRange[1]:scanRange[0],t=ctx.currentTime+.1;
 const osc=ctx.createOscillator(),gain=ctx.createGain(),merge=ctx.createChannelMerger(2),peak=10**(clamp(level)/20);
 osc.type='sine';osc.frequency.setValueAtTime(from,t);osc.frequency.exponentialRampToValueAtTime(to,t+duration);
 gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(peak,t+.08);gain.gain.setValueAtTime(peak,t+duration-.08);gain.gain.linearRampToValueAtTime(0,t+duration);
 osc.connect(gain);gain.connect(merge,0,scanEar==='L'?0:1);merge.connect(bus);nodes.add(osc);
 osc.onended=()=>{nodes.delete(osc);osc.disconnect();gain.disconnect();merge.disconnect()};
 scan={id:Date.now()+'-scan',from,to,lo:scanRange[0],hi:scanRange[1],ear:scanEar,level:clamp(level),direction:scanDirection,detail:scanDetail,duration,audioStart:t,changes:[],state:'unknown',complete:false,time:new Date().toISOString()};
 osc.start(t);osc.stop(t+duration+.01);
 $('controls').innerHTML='<div class="livepanel scan-live"><div class="small">'+(scanEar==='L'?'왼쪽 귀':'오른쪽 귀')+' · '+level+' dBFS</div><div class="progress"><i id="scanBar" style="width:0%"></i></div><div class="big" id="scanHz">준비</div><p class="note">처음 상태를 선택하고, 들림 상태가 변할 때만 다시 탭하세요.</p><div class="response blind-response"><button class="secondary" data-hearing="heard">들림</button><button class="secondary" data-hearing="miss">안 들림</button></div><p class="note" id="scanState">응답 대기 중</p></div>';
 $('live').innerHTML='';
 document.querySelectorAll('[data-hearing]').forEach(b=>b.onclick=()=>setScanState(b.dataset.hearing));
 function tick(){
  if(!scan||!playing)return;
  if(ctx.state!=='running'){stop('오디오가 중단되었습니다.');return}
  const elapsed=scanElapsed();$('scanBar').style.width=100*elapsed/scan.duration+'%';$('scanHz').textContent=fLabel(scanFreqAt(scan,elapsed));
  if(elapsed>=scan.duration){scan.complete=true;stop('스윕 완료. 관심 구간을 선택해 더 자세히 측정하세요.');return}
  after(100,tick)
 }tick()
}
function setScanState(state){
 if(!scan||!playing||scan.state===state||ctx.currentTime<scan.audioStart)return;
 const elapsed=scanElapsed(),freq=scanFreqAt(scan,elapsed);
 scan.state=state;scan.changes.push({elapsed,freq,state,time:new Date().toISOString()});
 document.querySelectorAll('[data-hearing]').forEach(b=>b.classList.toggle('chosen',b.dataset.hearing===state));
 $('scanState').textContent=(state==='heard'?'들림':'안 들림')+' · 상태 기록됨'
}
function scanSegments(s,elapsed){
 const events=[{elapsed:0,state:'unknown'},...s.changes],segments=[];
 for(let i=0;i<events.length;i++){
  const a=events[i],b=i+1<events.length?events[i+1].elapsed:elapsed;
  if(b<=a.elapsed)continue;
  const f1=scanFreqAt(s,a.elapsed),f2=scanFreqAt(s,b);
  segments.push({state:a.state,from:f1,to:f2,lo:Math.min(f1,f2),hi:Math.max(f1,f2),start:a.elapsed,end:b})
 }
 return segments
}
function interestRanges(segments){
 const list=[];
 for(const x of segments.filter(x=>x.state==='miss')){
  const low=Math.max(125,x.lo/2**.2),high=Math.min(16000,x.hi*2**.2);
  // Broad gaps are split; keep the detailed pass bounded.
  for(let lo=low;lo<high;){const hi=Math.min(high,lo*4);list.push({lo,hi});lo=hi}
 }
 // If a transition is present, include a narrow range about its boundary.
 for(let i=1;i<segments.length;i++){
  const a=segments[i-1],b=segments[i];if(a.state==='unknown'||a.state===b.state)continue;
  const f=b.from;list.push({lo:Math.max(125,f/2**.25),hi:Math.min(16000,f*2**.25)})
 }
 return list.filter((x,i,a)=>x.hi>x.lo&&a.findIndex(y=>Math.abs(Math.log2(x.lo/y.lo))<.05&&Math.abs(Math.log2(x.hi/y.hi))<.05)===i).slice(0,18)
}
function captureScan(){
 const s=scan,elapsed=scanElapsed(),segments=scanSegments(s,elapsed),interests=interestRanges(segments);
 scan=null;
 if(elapsed<.15)return;
 const record={mode:'scan',id:s.id,ear:s.ear,level:s.level,lo:s.lo,hi:s.hi,direction:s.direction,detail:s.detail,complete:s.complete,elapsed,duration:s.duration,segments,interests,time:s.time};
 session.push(record);
 for(const x of segments)trials.push({event:'scan_segment',mode:'scan',ear:s.ear,level:s.level,response:x.state,testId:s.id,fromHz:x.from,toHz:x.to,onsetMs:Math.round(x.start*1000),endMs:Math.round(x.end*1000),time:s.time,direction:s.direction});
 for(const x of s.changes)trials.push({event:'scan_state',mode:'scan',freq:x.freq,ear:s.ear,level:s.level,response:x.state,testId:s.id,tapMs:Math.round(x.elapsed*1000),time:x.time,direction:s.direction});
 updateCount()
}
function scanCard(r,actions=false){
 const pos=f=>Math.max(0,Math.min(100,100*Math.log2(f/r.lo)/Math.log2(r.hi/r.lo)));
 return '<div class="card"><h2>'+(r.ear==='L'?'왼쪽':'오른쪽')+' · '+r.level+' dBFS</h2><p class="note">'+fLabel(r.lo)+' – '+fLabel(r.hi)+' · '+(r.direction==='up'?'저 → 고':'고 → 저')+' · '+(r.complete?'완료':'중단')+'</p><div class="scan-track" role="img" aria-label="스윕 가청 구간">'+r.segments.map(x=>'<span class="'+x.state+'" style="left:'+pos(x.lo)+'%;width:'+(pos(x.hi)-pos(x.lo))+'%"></span>').join('')+'</div><div class="row scan-legend"><span>● 들림</span><span>● 안 들림</span><span>● 미응답</span></div>'+
 (r.interests.length?'<div class="field"><div class="fieldtitle">관심 구간</div>'+r.interests.map((x,i)=>actions?'<button class="secondary refine" data-refine="'+i+'">'+fLabel(x.lo)+' – '+fLabel(x.hi)+' 정밀 스윕</button>':'<p class="note">'+fLabel(x.lo)+' – '+fLabel(x.hi)+'</p>').join('')+'</div>':'<p class="note">표시된 미청취 영역이 없습니다. 응답하지 않은 구간은 판정하지 않습니다.</p>')+
 (actions?'<button class="secondary" id="repeatScan">같은 범위 역방향 재측정</button>':'')+'<p class="note">고정 음량의 가청 영역 기록이며, 청력 임계값 자체는 아닙니다.</p></div>'
}
async function start(){if(playing||!$('ready').checked)return;const token=++run;playing=true;try{await audio();if(token!==run||!playing){if(!playing&&bus)bus.gain.value=0;return}}catch(e){stop();$('live').innerHTML='<p class="error"></p>';$('live').firstChild.textContent=e.message;return}$('stop').disabled=false;renderControl();if(mode==='blind'||mode==='2afc'){startAdaptive();return}let index=0;const seq=mode==='sweep'?F.flatMap(f=>[[f,'L'],[f,'R']]):mode==='compare'?[[freq,'L'],[freq,'R']]:[[freq,ear]];function tick(){if(!playing)return;const [f,e]=mode==='sweep'?seq[index%seq.length]:[freq,mode==='compare'?(index%2?'R':'L'):ear];if(mode==='manual'&&index===0&&$('record'))$('record').disabled=true;tone(f,e,level,.06,.3);if(mode==='manual')after(420,()=>{if($('record')&&freq===f)$('record').disabled=false});$('live').innerHTML='<div class="livepanel"><div class="small">재생 중</div><div class="big '+(e==='L'?'left':'right')+'">'+(e==='L'?'왼쪽 L':'오른쪽 R')+' · '+fmt(f)+' Hz</div><div class="note">비프 간격 0.85초</div></div>';index++;if(mode==='sweep'&&index===seq.length){after(850,()=>stop('주파수 순회 완료.'));return}if(index>=120){after(850,()=>stop('안전을 위해 재생을 자동 중단했습니다.'));return}after(850,tick)}tick()}
const BLIND_WINDOW_MS=1500, BLIND_MIN_MS=100;
function startAdaptive(){
 const tracks=[];
 for(const f of selected)for(const e of ['L','R'])for(let rep=1;rep<=2;rep++)tracks.push({f,e,rep,level:clamp(INITIAL+pick([-3,0,3])),n:0,dir:0,rev:[],streak:0,limit:0,done:false,value:null,quality:'pending'});
 test={tracks,n:0,catchN:0,falseN:0,wrong:0,heard:0,active:null,waiting:false,mode,id:Date.now()+'-'+Math.random().toString(36).slice(2,8),origin:performance.now(),bag:[],tapCount:0};
 if(mode==='blind'){renderContinuous();after(Math.round(random(650,1550)),nextContinuous)}else nextTrial()
}
function relativeTime(){return Math.round(performance.now()-test.origin)}
function renderContinuous(){
 $('controls').innerHTML='<div class="livepanel continuous"><div class="small" id="blindProgress">연속 측정 진행 중</div><div class="progress"><i id="blindBar" style="width:0%"></i></div><div class="big">들리면 누르세요</div><div class="note">아주 작은 비프라도 들리면 해당 귀를 누르세요. 안 들리면 그냥 기다리세요.</div><div class="response blind-response"><button class="secondary left" data-tap="L">왼쪽<br><small>LEFT</small></button><button class="secondary right" data-tap="R">오른쪽<br><small>RIGHT</small></button></div><p class="note" id="tapCount">응답 0회</p></div><p class="note">재생 시점이나 정답은 표시하지 않습니다. 다음 비프는 응답과 무관하게 자동 재생됩니다. 안전을 위한 디지털 레벨 상한 −35 dBFS가 적용됩니다.</p>';
 document.querySelectorAll('[data-tap]').forEach(b=>{b.onclick=()=>blindTap(b.dataset.tap)});
 $('live').innerHTML=''
}
function updateBlindProgress(){
 if(!test)return;const done=test.tracks.filter(t=>t.done).length;
 $('blindProgress').textContent='독립 측정 '+done+' / '+test.tracks.length+' 완료';
 $('blindBar').style.width=100*done/test.tracks.length+'%'
}
function nextContinuous(){
 if(!test||!playing||test.mode!=='blind')return;
 if(ctx.state!=='running'){stop('오디오가 중단되었습니다. 다시 시작하세요.');return}
 const remaining=test.tracks.filter(t=>!t.done);
 if(!remaining.length){finishAdaptive();return}
 if(test.n>=test.tracks.length*45){stop('안전을 위해 최대 자극 수에 도달했습니다. 완료된 측정값을 확인하세요.');return}
 // Interleave shuffled independent staircases; each active track gets one draw per round.
 test.bag=test.bag.filter(t=>!t.done);
 if(!test.bag.length){test.bag=remaining.slice();for(let i=test.bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[test.bag[i],test.bag[j]]=[test.bag[j],test.bag[i]]}}
 const blank=Math.random()<.15,t=blank?pick(remaining):test.bag.pop(),db=clamp(t.level+pick([-3,-2,-1,0,1,2,3]));
 const onset=relativeTime()+60;
 const stimulus={t,blank,db,onset,trialId:++test.n,response:'none',responseMs:null,time:new Date().toISOString()};
 test.active=stimulus;
 if(!blank)tone(t.f,t.e,db,.06,.3);
 // Fixed response window, independent of a click. Unanswered trials are misses.
 after(BLIND_WINDOW_MS+60,()=>{
   if(!test||test.active!==stimulus)return;
   if(ctx.state!=='running'){stop('오디오가 중단되었습니다. 다시 시작하세요.');return}
   test.active=null;
   recordAndAdapt(stimulus,stimulus.response);
   updateBlindProgress();
 });
 // Random, non-overlapping onset spacing. A tap never accelerates the next stimulus.
 after(Math.round(random(BLIND_WINDOW_MS+260,BLIND_WINDOW_MS+980)),nextContinuous)
}
function blindTap(a){
 if(!test||test.mode!=='blind'||!playing)return;
 const now=relativeTime(),s=test.active,latency=s?now-s.onset:null;
 const inWindow=!!s&&latency>=BLIND_MIN_MS&&latency<=BLIND_WINDOW_MS;
 const assigned=inWindow&&s.response==='none';
 if(assigned){s.response=a;s.responseMs=latency}
 trials.push({event:'tap',mode:'blind',testId:test.id,trialId:s?.trialId??'',tapMs:now,onsetMs:s?.onset??'',responseMs:latency??'',response:a,assigned,time:new Date().toISOString()});
 test.tapCount++;
 $('tapCount').textContent='응답 '+test.tapCount+'회';
}
function nextTrial(){
 if(!test||!playing)return;
 const remaining=test.tracks.filter(t=>!t.done);if(!remaining.length){finishAdaptive();return}
 const t=pick(remaining),db=clamp(t.level+pick([-2,-1,0,1,2])),slot=pick([1,2]);
 test.active={t,blank:false,db,slot};test.waiting=false;test.n++;
 renderTrial('준비','곧 소리가 재생됩니다.');
 const delay=Math.round(random(450,1150));
 after(delay,()=>{renderTrial('구간 1','두 구간에 집중하세요.',1);if(slot===1)tone(t.f,t.e,db,.1,.3);
 after(850,()=>{renderTrial('구간 2','두 구간에 집중하세요.',2);if(slot===2)tone(t.f,t.e,db,.1,.3);
 after(625,()=>{test.waiting=true;renderTrial('어느 구간에서 들렸나요?','확신이 없어도 하나를 고르세요.')})})})
}
function renderTrial(title,subtitle,slot=0){
 const n=test.tracks.filter(x=>x.done).length,total=test.tracks.length;
 $('controls').innerHTML='<div class="livepanel"><div class="small">Trial '+test.n+' · '+n+'/'+total+' 독립 측정 완료</div><div class="progress"><i style="width:'+100*n/total+'%"></i></div><div class="big">'+title+'</div><div class="note">'+subtitle+'</div><div class="interval" style="margin-top:15px"><span class="'+(slot===1?'current':'')+'">1</span><span class="'+(slot===2?'current':'')+'">2</span></div><div class="response"><button class="primary" data-answer="1">구간 1</button><button class="primary" data-answer="2">구간 2</button></div></div><p class="note">음량, 주파수 및 좌우는 숨겨져 있습니다. 중단 버튼으로 언제든 종료할 수 있습니다.</p>';
 $('live').innerHTML='';document.querySelectorAll('[data-answer]').forEach(b=>{b.disabled=!test.waiting;b.onclick=()=>answer(b.dataset.answer)})
}
function recordAndAdapt(stim,a){
 const {t,blank,db,slot}=stim,blind=test.mode==='blind',correct=blank?a==='none':blind?a===t.e:+a===slot;
 trials.push({event:'trial',mode:test.mode,freq:blank?'':t.f,ear:blank?'':t.e,rep:blank?'':t.rep,level:blank?'':db,catch:blank,slot:blind?'':slot,response:a,correct,time:stim.time||new Date().toISOString(),testId:test.id,trialId:stim.trialId??test.n,onsetMs:stim.onset??'',responseMs:stim.responseMs??'',nominalDb:blank?'':t.level});
 if(blank){test.catchN++;if(a!=='none')test.falseN++;return}
 t.n++;if(blind&&a!=='none'){test.heard++;if(a!==t.e)test.wrong++}
 let dir=0;if(correct){t.streak++;if(blind||t.streak>=2){dir=-1;t.streak=0}}else{dir=1;t.streak=0}
 if(dir){
  const step=t.rev.length<2?6:t.rev.length<4?3:2,proposed=clamp(t.level+dir*step);
  if(proposed===t.level)t.limit++;
  else{t.limit=0;if(t.dir&&dir!==t.dir)t.rev.push(db);t.dir=dir;t.level=proposed}
 }
 if(t.rev.length>=6){t.done=true;t.value=avg(t.rev.slice(-4));t.quality='ok'}
 else if(t.limit>=3||t.n>=30){t.done=true;t.quality=t.limit>=3?'range limit':'insufficient reversals'}
 if(t.done){session.push({mode:test.mode,freq:t.f,ear:t.e,rep:t.rep,value:t.value,quality:t.quality,rev:t.rev.slice(),n:t.n,time:new Date().toISOString(),testId:test.id});updateCount()}
}
function answer(a){
 if(!test||!test.waiting)return;test.waiting=false;
 recordAndAdapt(test.active,a);
 renderTrial('다음 자극 준비','');after(Math.round(random(250,550)),nextTrial)
}
function finishAdaptive(){const stats={mode:test.mode,catchN:test.catchN,falseN:test.falseN,wrong:test.wrong,heard:test.heard,n:test.n};session.push({mode:test.mode,stats,time:new Date().toISOString()});stop('',true);renderControl();$('live').innerHTML='<div class="livepanel"><div class="big">측정 완료</div><button class="primary" id="showResults">결과 보기</button></div>';$('showResults').onclick=()=>tab('results')}
function updateCount(){$('count').textContent=session.filter(x=>x.freq||x.mode==='scan').length?'· '+session.filter(x=>x.freq||x.mode==='scan').length:''}
function aggregates(data,filter){const out=[];for(const m of ['manual','blind','2afc']){if(filter!=='all'&&filter!==m)continue;for(const f of F){const row={m,f};let found=false;for(const e of ['L','R']){const records=data.filter(x=>x.mode===m&&x.freq===f&&x.ear===e);if(!records.length)continue;found=true;const vals=records.filter(x=>Number.isFinite(x.value)).map(x=>x.value);row[e]=vals.length?avg(vals):null;row[e+'sd']=sd(vals);row[e+'n']=vals.length;row[e+'limit']=records.length-vals.length}if(found)out.push(row)}}return out}
function esc(s){return String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))}
function chart(rows){const xs=f=>40+F.indexOf(f)*28,ys=v=>20+(HIGH-v)*2.15;let g='<svg class="plot" viewBox="0 0 340 195" role="img" aria-label="주파수별 좌우 임계값 그래프">';for(const d of [-35,-50,-65,-80,-100])g+='<line x1="40" x2="320" y1="'+ys(d)+'" y2="'+ys(d)+'" stroke="#dce4ee"/><text x="34" y="'+(ys(d)+3)+'" text-anchor="end" font-size="10" fill="#66768a">'+d+'</text>';F.forEach((f,i)=>{g+='<text x="'+xs(f)+'" y="180" text-anchor="middle" font-size="9" fill="#66768a">'+fmt(f)+'</text>'});for(const e of ['L','R']){const p=rows.filter(r=>Number.isFinite(r[e])),color=e==='L'?'#176bb3':'#d06543';if(p.length>1)g+='<polyline points="'+p.map(r=>xs(r.f)+','+ys(r[e])).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2"/>';p.forEach(r=>g+='<circle cx="'+xs(r.f)+'" cy="'+ys(r[e])+'" r="3.5" fill="'+color+'"/>')}return g+'</svg>'}
function deltaChart(rows){const x0=170,max=Math.max(5,...rows.filter(r=>Number.isFinite(r.L)&&Number.isFinite(r.R)).map(r=>Math.abs(r.R-r.L))),scale=125/max;let g='<svg class="plot" viewBox="0 0 340 '+(35+rows.length*27)+'" role="img" aria-label="좌우 감도 차이 그래프"><text x="42" y="15" font-size="10" fill="#d06543">오른쪽 더 민감</text><text x="226" y="15" font-size="10" fill="#176bb3">왼쪽 더 민감</text><line x1="170" x2="170" y1="20" y2="'+(25+rows.length*27)+'" stroke="#a9b6c6"/>';rows.forEach((r,i)=>{const y=34+i*27;g+='<text x="5" y="'+(y+4)+'" font-size="11" fill="#66768a">'+fmt(r.f)+'</text>';if(Number.isFinite(r.L)&&Number.isFinite(r.R)){const d=r.R-r.L,w=Math.abs(d)*scale;g+='<rect x="'+(d<0?x0-w:x0)+'" y="'+(y-7)+'" width="'+Math.max(1,w)+'" height="14" rx="3" fill="'+(d<0?'#d06543':'#176bb3')+'"/><text x="'+(d<0?x0-w-4:x0+w+4)+'" y="'+(y+4)+'" font-size="10" fill="#152338" text-anchor="'+(d<0?'end':'start')+'">'+(d>0?'+':'')+d.toFixed(1)+'</text>'}else g+='<text x="178" y="'+(y+4)+'" font-size="11" fill="#66768a">—</text>'});return g+'</svg>'}
function renderResults(){const all=aggregates(session,currentChartMode);let h='<div class="card"><div class="field" style="margin:0"><label for="resultMode">측정 방식</label><select id="resultMode">'+[['all','모든 방식'],['scan','Adaptive Sweep'],['manual','Manual'],['blind','Blind Adaptive'],['2afc','2AFC']].map(([v,l])=>'<option value="'+v+'" '+(v===currentChartMode?'selected':'')+'>'+l+'</option>').join('')+'</select></div></div>';const scans=session.filter(x=>x.mode==='scan');if(currentChartMode==='all'||currentChartMode==='scan')h+=scans.map(r=>scanCard(r,false)).join('');if(!all.length&&!scans.length)h+='<div class="card empty">아직 임계값 측정이 없습니다. Manual, Blind 또는 2AFC로 측정해 보세요.</div>';for(const m of ['manual','blind','2afc']){const rows=all.filter(r=>r.m===m);if(!rows.length)continue;h+='<div class="card"><h2>'+modes.find(x=>x[0]===m)[1]+'</h2><p class="note">더 낮은 dBFS에서 감지할수록 해당 조건에서 더 민감합니다.</p>'+chart(rows)+'<div class="earlegend"><span class="left">● 왼쪽</span><span class="right">● 오른쪽</span></div><h2 style="margin-top:22px">좌우 차이 (R − L, dB)</h2>'+deltaChart(rows)+'<div class="tablewrap"><table><thead><tr><th>Hz</th><th class="left">L dBFS</th><th class="right">R dBFS</th><th>Δ dB</th><th>L/R SD</th><th>L/R n</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+fmt(r.f)+'</td><td>'+round(r.L)+(r.Llimit?' *':'')+'</td><td>'+round(r.R)+(r.Rlimit?' *':'')+'</td><td>'+round(Number.isFinite(r.L)&&Number.isFinite(r.R)?r.R-r.L:null)+'</td><td>'+round(r.Lsd)+' / '+round(r.Rsd)+'</td><td>'+(r.Ln||0)+' / '+(r.Rn||0)+'</td></tr>').join('')+'</tbody></table></div><p class="note">SD: 독립 측정값의 표준편차. n은 유효 측정 횟수. * 범위 제한 또는 reversal 부족 포함. — 추정 불가 또는 데이터 부족.</p></div>'}
const blindTrials=trials.filter(t=>t.mode==='blind'&&t.event!=='tap'),catchN=blindTrials.filter(t=>t.catch).length,falseN=blindTrials.filter(t=>t.catch&&t.response!=='none').length,heard=blindTrials.filter(t=>!t.catch&&t.response!=='none').length,wrong=blindTrials.filter(t=>!t.catch&&t.response!=='none'&&!t.correct).length;if(blindTrials.length)h+='<div class="card"><h2>Blind 응답 신뢰도</h2><div class="row"><div><div class="note">무음 오응답률</div><div class="value">'+(catchN?Math.round(100*falseN/catchN)+'%':'—')+'</div><div class="note">'+falseN+'/'+catchN+' 무음 자극</div></div><div><div class="note">좌우 혼동률</div><div class="value">'+(heard?Math.round(100*wrong/heard)+'%':'—')+'</div><div class="note">'+wrong+'/'+heard+' 감지 응답</div></div></div></div>';$('resultBody').innerHTML=h;$('resultMode').onchange=e=>{currentChartMode=e.target.value;renderResults()};$('save').disabled=!session.some(x=>x.freq)&&!trials.length;$('export').disabled=!session.length&&!trials.length}
function saveHistory(){try{localStorage.setItem('earlab-v1',JSON.stringify(history));return true}catch{return false}}
$('save').onclick=()=>{if(!session.some(x=>x.freq)&&!trials.length)return;const entry={id:Date.now(),date:new Date().toISOString(),records:structuredCloneSafe(session),trials:structuredCloneSafe(trials)};history.unshift(entry);if(saveHistory()){$('save').textContent='저장 완료';setTimeout(()=>{$('save').textContent='이력에 저장'},1400)}else{history.shift();alert('브라우저 저장에 실패했습니다. CSV로 내보내세요.')}};function structuredCloneSafe(x){return JSON.parse(JSON.stringify(x))}
function csvExport(data,t){const cols=['type','timestamp','mode','freq_hz','ear','repeat','threshold_dbfs','quality','reversals','trial_level_dbfs','catch','slot','response','correct','test_id','trial_id','onset_ms','response_ms','tap_ms','assigned','nominal_dbfs','from_hz','to_hz','end_ms','direction'];const rows=data.filter(x=>x.freq).map(x=>['threshold',x.time,x.mode,x.freq,x.ear,x.rep??'',x.value??'',x.quality,x.rev?.join(';')??'','','','','','',x.testId??'','','','','','','']);t.forEach(x=>rows.push([x.event||'trial',x.time,x.mode,x.freq,x.ear,x.rep,'','','',x.level,x.catch,x.slot,x.response,x.correct,x.testId,x.trialId,x.onsetMs,x.responseMs,x.tapMs,x.assigned,x.nominalDb,x.fromHz,x.toHz,x.endMs,x.direction]));const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"';const csv=[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='earlab-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('export').onclick=()=>csvExport(session,trials);
function renderHistory(){$('historyBody').innerHTML=history.length?history.map((x,i)=>'<div class="card historyitem"><div><b>'+esc(new Date(x.date).toLocaleString('ko-KR'))+'</b><p>'+x.records.filter(r=>r.freq||r.mode==='scan').length+' 측정 · '+x.trials.filter(t=>t.event!=='tap').length+' 자극</p></div><div class="row"><button class="secondary" data-open="'+i+'">보기</button><button class="secondary" data-csv="'+i+'">CSV</button><button class="secondary" data-del="'+i+'" aria-label="이력 삭제">삭제</button></div></div>').join(''):'<div class="card empty">저장된 측정 이력이 없습니다.</div>';document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{const x=history[+b.dataset.open];if(session.length&&!confirm('현재 측정 세션을 저장된 이력으로 바꿀까요?'))return;session=structuredCloneSafe(x.records);trials=structuredCloneSafe(x.trials);updateCount();tab('results')});document.querySelectorAll('[data-csv]').forEach(b=>b.onclick=()=>{const x=history[+b.dataset.csv];csvExport(x.records,x.trials)});document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{if(confirm('이 측정 이력을 삭제할까요?')){const i=+b.dataset.del,old=history.splice(i,1)[0];if(!saveHistory()){history.splice(i,0,old);alert('삭제 저장 실패')}renderHistory()}})}
renderModes();renderControl();updateCount();

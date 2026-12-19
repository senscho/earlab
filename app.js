"use strict";
const BUILD_NUMBER=18,BUILD_TIME="12/18 22:59 PT";
function renderBuild(){const label=document.getElementById("buildVersion");if(!label)return;const colors=["#a5f3fc","#fde68a","#c4b5fd","#fca5a5","#86efac","#f9a8d4"];label.textContent="Build "+BUILD_NUMBER+" · "+BUILD_TIME;label.style.color=colors[BUILD_NUMBER%colors.length];label.style.borderColor=colors[BUILD_NUMBER%colors.length]}
const $=id=>document.getElementById(id), F=[125,250,500,1000,2000,3000,4000,6000,8000,12000,16000], LOW=-100,HIGH=-35, INITIAL=-65;
const modes=[['scan','Adaptive Threshold Trace','주파수별 음량 경계 자동 추적','∿'],['compare','L/R Compare','좌우 교대 비프','↔'],['sweep','Frequency Sweep','좌우 주파수 순회','∿'],['manual','Manual Threshold','슬라이더로 임계값 기록','≋'],['blind','Blind Adaptive','연속 랜덤 비프 · 자동 적응','◉'],['2afc','2AFC','두 구간 중 소리 선택','Ⅱ']];
let mode='scan',freq=1000,ear='L',level=INITIAL,selected=new Set([1000]),ctx=null,bus=null,playing=false,run=0,timers=[],nodes=new Set(),session=[],trials=[],test=null,currentChartMode='all',history=[],sessionSettings=null;
try{history=JSON.parse(localStorage.getItem('earlab-v1')||'[]');if(!Array.isArray(history))history=[]}catch{}
const random=(a,b)=>a+Math.random()*(b-a),pick=a=>a[Math.floor(Math.random()*a.length)],clamp=x=>Math.max(LOW,Math.min(HIGH,x)),fmt=f=>f>=1000?(f/1000)+'k':String(f),avg=a=>a.reduce((s,x)=>s+x,0)/a.length,sd=a=>a.length>1?Math.sqrt(a.reduce((s,x)=>s+(x-avg(a))**2,0)/(a.length-1)):null,round=x=>x==null?'—':Number(x).toFixed(1);
function after(ms,fn,token=run){const t=setTimeout(()=>{timers=timers.filter(x=>x!==t);if(token===run)fn()},ms);timers.push(t)}
async function audio(){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio를 지원하지 않는 브라우저입니다.');if(!ctx){ctx=new AC();bus=ctx.createGain();bus.gain.value=0;bus.connect(ctx.destination)}await ctx.resume();if(ctx.state!=='running')throw Error('오디오 활성화 실패. Safari에서 다시 시도하세요.');if(ctx.sampleRate<=32000)throw Error('이 오디오 경로는 16 kHz 테스트를 지원하지 않습니다.');bus.gain.cancelScheduledValues(ctx.currentTime);bus.gain.setValueAtTime(1,ctx.currentTime)}
function tone(f,e,db,delay=.06,dur=.28){if(!ctx||ctx.state!=='running'||!playing)return;const t=ctx.currentTime+delay,osc=ctx.createOscillator(),gain=ctx.createGain(),merge=ctx.createChannelMerger(2),peak=10**(clamp(db)/20);osc.type='sine';osc.frequency.setValueAtTime(f,t);gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(peak,t+.025);gain.gain.setValueAtTime(peak,t+dur-.025);gain.gain.linearRampToValueAtTime(0,t+dur);osc.connect(gain);gain.connect(merge,0,e==='L'?0:1);merge.connect(bus);nodes.add(osc);osc.onended=()=>{nodes.delete(osc);osc.disconnect();gain.disconnect();merge.disconnect()};osc.start(t);osc.stop(t+dur+.01)}
function stop(reason='',silent=false){document.body?.classList.remove('trace-running');if(hunt)captureScan();run++;playing=false;timers.forEach(clearTimeout);timers=[];if(bus&&ctx){bus.gain.cancelScheduledValues(ctx.currentTime);bus.gain.setValueAtTime(0,ctx.currentTime)}for(const n of nodes){try{n.stop()}catch{}}nodes.clear();test=null;$('stop').disabled=true;if(!silent){renderControl();if(reason)$('live').innerHTML='<div class="livepanel small">'+reason+'</div>'}}
window.addEventListener('pagehide',()=>stop('',true));document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing)stop('화면 전환으로 중단했습니다.')});window.addEventListener('blur',()=>{if(playing)stop('화면 전환으로 중단했습니다.')});$('stop').onclick=()=>stop('중단했습니다. 완료된 측정값은 결과에 남아 있습니다.');
$('ready').onchange=()=>{if(!$('ready').checked)stop('준비 상태를 다시 확인하세요.');else renderControl()};
function tab(id){if(playing)stop('',true);if(id==='home'||id==='test')$(id==='home'?'homeConditions':'advancedConditions').appendChild?.($('conditionsForm'));$('appNav').hidden=id==='home';$('stop').hidden=id==='home';document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==id);document.querySelectorAll('nav button').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));if(id==='test')renderControl();if(id==='results'){$('resultNotice').hidden=true;renderResults()}if(id==='history')renderHistory()}
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
const modeGroup=m=>m==='manual'||m==='scan'?'threshold':m==='compare'||m==='sweep'?'comparison':m;
const GROUPS=[['threshold','임계값 측정','자동 경계 추적 / 수동 측정','∿','scan'],['comparison','좌우 비교','자동 주파수 순회 / 수동 교대 비프','↔','sweep'],['blind','Blind Adaptive','연속 랜덤 비프 · 자동 적응','◉','blind'],['2afc','2AFC','두 구간 중 소리 선택','Ⅱ','2afc']];
function setMode(next){if(playing)stop('',true);mode=next;renderModes();renderControl()}
function renderModes(){
 $('modes').innerHTML=GROUPS.map(([id,name,description,mark,next])=>'<button class="mode '+(modeGroup(mode)===id?'active':'')+'" data-mode="'+next+'"><span class="mark">'+mark+'</span><span><b>'+name+'</b><small>'+description+'</small></span></button>').join('');
 document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{setMode(b.dataset.mode);$('work').scrollIntoView({block:'nearest',behavior:'smooth'})})
}
function modeHeader(){
 const g=modeGroup(mode);if(g!=='threshold'&&g!=='comparison')return '<h2>'+modes.find(m=>m[0]===mode)[1]+'</h2><div class="sub">'+desc[mode]+'</div>';
 const title=g==='threshold'?'임계값 측정':'좌우 비교',opts=g==='threshold'?[['scan','자동 · Adaptive'],['manual','수동 · Threshold']]:[['sweep','자동 · 주파수 순회'],['compare','수동 · 교대 비프']];
 return '<h2>'+title+'</h2><div class="seg mode-toggle">'+opts.map(([id,label])=>'<button data-submode="'+id+'" class="'+(mode===id?'on':'')+'">'+label+'</button>').join('')+'</div><div class="sub">'+desc[mode]+'</div>'
}
function bindModeHeader(){document.querySelectorAll('[data-submode]').forEach(b=>b.onclick=()=>{if(mode!==b.dataset.submode)setMode(b.dataset.submode)})}
const desc={scan:'주파수를 고정한 채 비프 음량을 스윕합니다. 들리던 비프가 안 들리기 시작하는 순간만 탭하세요. 이전 측정값을 이용해 다음 주파수의 탐색 범위를 자동 조정합니다.',compare:'같은 레벨의 순음을 왼쪽과 오른쪽에 번갈아 재생합니다.',sweep:'125 Hz부터 16 kHz까지 각 주파수에서 왼쪽·오른쪽 순서로 비프를 재생합니다.',manual:'그래프의 좌표를 터치하거나 드래그해 주파수와 음량을 선택하고 가청 경계를 기록하세요.',blind:'비프가 계속 자동으로 재생됩니다. 들릴 때마다 해당 귀를 누르세요. 소리가 안 들리면 아무것도 누르지 마세요. 주파수·귀·음량·시점은 숨겨집니다.', '2afc':'두 구간 중 소리가 있었던 구간을 고르세요. 어느 귀에도 날 수 있으며 음량은 숨겨집니다.'};
function levelHTML(){return '<div class="field"><div class="val"><label for="level">디지털 신호 레벨</label><span class="value" id="levelText">'+level+' dBFS</span></div><input class="range" id="level" type="range" min="-100" max="-35" step="1" value="'+level+'"><div class="ends"><span>−100 · 작음</span><span>−35 · 상한</span></div></div>'}
function freqHTML(){
 const index=F.indexOf(freq);
 return '<div class="field frequency-field"><div class="val"><label for="freq">주파수</label><output class="value" id="freqText" for="freq">'+freq.toLocaleString()+' Hz</output></div><input class="range frequency-range" id="freq" type="range" min="0" max="'+(F.length-1)+'" step="1" value="'+index+'" aria-valuetext="'+freq+' Hz" list="freqStops"><datalist id="freqStops">'+F.map((f,i)=>'<option value="'+i+'" label="'+fmt(f)+'"></option>').join('')+'</datalist><div class="frequency-ticks" aria-hidden="true">'+F.map((f,i)=>'<span class="'+(i===index?'selected':'')+'" data-tick="'+i+'"><i></i><small>'+fmt(f)+'</small></span>').join('')+'</div></div>'
}
function renderControl(){if(mode==='scan'){renderScanControl();return}if(mode==='manual'||mode==='compare'){renderManualControl();return}const advanced=mode==='blind'||mode==='2afc';$('workHead').innerHTML=modeHeader();bindModeHeader();$('live').innerHTML='';let html='';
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
// Direct manipulation: log-frequency grid, 1 dB digital amplitude steps.
const graphX=f=>43+275*Math.log2(f/125)/7,graphY=db=>20+136*(db-LOW)/(HIGH-LOW);
let manualRevision=0;
function graphSelection(x,y){
 const f=125*2**(7*Math.max(0,Math.min(1,(x-43)/275)));
 const snapped=F.reduce((a,b)=>Math.abs(Math.log2(a/f))<=Math.abs(Math.log2(b/f))?a:b);
 return {freq:snapped,level:Math.round(clamp(LOW+(y-20)/136*(HIGH-LOW)))}
}
function renderManualControl(){
 $('workHead').innerHTML=modeHeader();bindModeHeader();$('live').innerHTML='';
 const threshold=mode==='manual';
 $('controls').innerHTML=(threshold?'<div class="seg manual-ears"><button data-ear="L" class="'+(ear==='L'?'on':'')+'">왼쪽 L</button><button data-ear="R" class="'+(ear==='R'?'on':'')+'">오른쪽 R</button></div>':'')+
 '<div class="manual-coordinate"><strong id="manualCoordinate">'+fLabel(freq)+' · '+level+' dBFS</strong><span id="manualPlaying" class="note">'+(playing?'재생 중':'재생 전')+'</span></div><div id="manualGraph">'+scanGraph(null,true)+'</div>'+
 '<p class="note manual-hint">그래프 터치/드래그 · 주파수 스냅 · 음량 1 dB. 위쪽은 작은 소리.</p>'+
 '<div class="row"><button id="start" class="primary" '+(!$('ready').checked||playing?'disabled':'')+'>재생 시작</button>'+(threshold?'<button id="record" class="secondary" disabled>경계값 기록</button>':'')+'</div><div id="manualRecorded" class="note" role="status"></div>';
 document.querySelectorAll('[data-ear]').forEach(b=>b.onclick=()=>{if(ear===b.dataset.ear)return;ear=b.dataset.ear;manualRevision++;if($('record'))$('record').disabled=true;document.querySelectorAll('[data-ear]').forEach(c=>c.classList.toggle('on',c.dataset.ear===ear))});
 $('start').onclick=start;
 if(threshold)$('record').onclick=recordManual;
 bindManualGraph()
}
function updateManualCursor(){
 const x=graphX(freq),y=graphY(level),g=$('manualCursor');if(g)g.setAttribute('transform','translate('+x+' '+y+')');
 const plot=$('manualPlot');if(plot)plot.setAttribute('aria-label','주파수 '+fLabel(freq)+' 음량 '+level+' dBFS. 화살표 키로 조절.');
 if($('manualCoordinate'))$('manualCoordinate').textContent=fLabel(freq)+' · '+level+' dBFS';
}
function setManualCoordinate(f,v){
 v=Math.round(clamp(v));if(freq===f&&level===v)return;freq=f;level=v;manualRevision++;
 if($('record'))$('record').disabled=true;if(playing&&$('manualPlaying'))$('manualPlaying').textContent='다음 비프에서 반영';updateManualCursor()
}
function bindManualGraph(){
 const plot=$('manualPlot');if(!plot)return;let pointer=null,inverse=null;
 const change=e=>{
  if(!inverse)return;
  const p=plot.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(inverse);
  const v=graphSelection(q.x,q.y);setManualCoordinate(v.freq,v.level)
 };
 plot.onpointerdown=e=>{if(pointer!==null||e.button>0)return;const matrix=plot.getScreenCTM();if(!matrix)return;try{inverse=matrix.inverse()}catch{return}e.preventDefault();pointer=e.pointerId;plot.setPointerCapture?.(pointer);change(e)};
 plot.onpointermove=e=>{if(pointer===e.pointerId){e.preventDefault();change(e)}};
 const reset=()=>{pointer=null;inverse=null};
 plot.onpointerup=e=>{if(pointer===e.pointerId){change(e);reset()}};
 plot.onpointercancel=reset;plot.onlostpointercapture=reset;
 plot.onkeydown=e=>{let i=F.indexOf(freq),v=level;if(e.key==='ArrowLeft')i--;else if(e.key==='ArrowRight')i++;else if(e.key==='ArrowUp')v--;else if(e.key==='ArrowDown')v++;else return;e.preventDefault();setManualCoordinate(F[Math.max(0,Math.min(F.length-1,i))],v)};
 updateManualCursor()
}
function recordManual(){
 if(mode!=='manual'||!playing||$('record').disabled)return;
 session.push({mode:'manual',freq,ear,value:level,quality:'manual',time:new Date().toISOString()});updateCount();
 $('record').disabled=true;$('manualGraph').innerHTML=scanGraph(null,true);bindManualGraph();
 $('manualRecorded').textContent='기록 완료 · '+(ear==='L'?'왼쪽':'오른쪽')+' '+fLabel(freq)+' · '+level+' dBFS'
}
// Transition-driven coarse search, local frequency zoom, then amplitude bracketing.
// Adaptive amplitude sweeps at fixed frequencies; trace the relative detection boundary.
const TRACE_ORDER=[1000,2000,500,3000,4000,6000,8000,12000,16000,250,125],SEEDS=new Set([1000,2000,500]);
let hunt=null,scanEar='both',scanSelected=new Set(F),scanPace=700;
const fLabel=f=>Math.round(f).toLocaleString()+' Hz';
function tracePoints(){return session.filter(r=>r.mode==='scan'&&r.protocol==='trace-v1'&&r.quality==='confirmed'&&Number.isFinite(r.value))}
function predictRange(f,records){
 if(SEEDS.has(f)||!records.length)return {lo:-65,hi:HIGH,source:'초기 탐색'};
 const nearest=records.slice().sort((a,b)=>Math.abs(Math.log2(a.freq/f))-Math.abs(Math.log2(b.freq/f)))[0];
 if(nearest?.quality==='below range'&&Number.isFinite(nearest.boundDb)){return {lo:clamp(nearest.boundDb-12),hi:clamp(nearest.boundDb+3),source:'이전 측정의 상한 기반'}}
 if(nearest?.quality==='above range'&&Number.isFinite(nearest.boundDb)){return {lo:clamp(nearest.boundDb-12),hi:clamp(nearest.boundDb+6),source:'이전 측정의 하한 기반'}}
 records=records.filter(r=>Number.isFinite(r.value));if(!records.length)return {lo:-65,hi:HIGH,source:'초기 탐색'};
 const nearby=records.slice().sort((a,b)=>Math.abs(Math.log2(a.freq/f))-Math.abs(Math.log2(b.freq/f)));
 const low=records.filter(x=>x.freq<f).sort((a,b)=>b.freq-a.freq)[0],high=records.filter(x=>x.freq>f).sort((a,b)=>a.freq-b.freq)[0];
 let guess=nearby[0].value;
 if(low&&high){const ratio=Math.log2(f/low.freq)/Math.log2(high.freq/low.freq);guess=low.value+(high.value-low.value)*ratio}
 else if(nearby.length>1){const a=nearby[0],b=nearby.find(x=>x.freq!==a.freq);if(b){const slope=Math.max(-5,Math.min(5,(a.value-b.value)/Math.log2(a.freq/b.freq)));guess=a.value+slope*Math.log2(f/a.freq)}}
 const center=Math.round(clamp(guess)),lo=clamp(center-6),hi=clamp(center+6);
 return {lo,hi,source:'이전 경계 기반'}
}
function renderScanControl(){
 $('workHead').innerHTML=modeHeader();bindModeHeader();
 $('controls').innerHTML='<div class="field"><div class="fieldtitle">측정할 귀</div><div class="seg"><button data-scan-ear="both" class="'+(scanEar==='both'?'on':'')+'">양쪽</button><button data-scan-ear="L" class="'+(scanEar==='L'?'on':'')+'">왼쪽 L</button><button data-scan-ear="R" class="'+(scanEar==='R'?'on':'')+'">오른쪽 R</button></div></div>'+
 '<div class="field"><div class="fieldtitle">측정 주파수 · '+scanSelected.size+'개</div><div class="chips">'+F.map(f=>'<button class="chip '+(scanSelected.has(f)?'on':'')+'" data-trace-f="'+f+'">'+fmt(f)+' Hz</button>').join('')+'</div><div class="row" style="margin-top:10px"><button class="secondary" data-trace-preset="quick">3개</button><button class="secondary" data-trace-preset="std">6개</button><button class="secondary" data-trace-preset="all">전체</button></div></div>'+
 '<div class="field"><div class="fieldtitle">비프 간격</div><div class="seg">'+[[450,'빠름'],[700,'기본'],[1200,'천천히']].map(([n,l])=>'<button data-trace-pace="'+n+'" class="'+(scanPace===n?'on':'')+'">'+l+'</button>').join('')+'</div></div>'+
 '<button class="primary" id="scanStart" '+(!$('ready').checked||playing||!scanSelected.size?'disabled':'')+'>자동 경계 추적 시작</button><p class="note">중간 주파수부터 시작합니다. 첫 음량 범위 −65 ~ −35 dBFS. 다음 범위는 이전 결과에 따라 조정되며, 디지털 상한 −35 dBFS를 넘지 않습니다.</p>'+scanGraph();
 $('live').innerHTML='';
 document.querySelectorAll('[data-scan-ear]').forEach(b=>b.onclick=()=>{scanEar=b.dataset.scanEar;renderScanControl()});
 document.querySelectorAll('[data-trace-f]').forEach(b=>b.onclick=()=>{const f=+b.dataset.traceF;scanSelected.has(f)?scanSelected.delete(f):scanSelected.add(f);renderScanControl()});
 document.querySelectorAll('[data-trace-preset]').forEach(b=>b.onclick=()=>{scanSelected=new Set(b.dataset.tracePreset==='quick'?[500,1000,2000]:b.dataset.tracePreset==='std'?[250,500,1000,2000,4000,8000]:F);renderScanControl()});
 document.querySelectorAll('[data-trace-pace]').forEach(b=>b.onclick=()=>{scanPace=+b.dataset.tracePace;renderScanControl()});
 $('scanStart').onclick=startScan
}
async function startScan(){
 if(playing||!$('ready').checked||!scanSelected.size)return;if(!prepareSessionSettings(true))return;const token=++run;playing=true;document.body?.classList.add('trace-running');$('controls').innerHTML='<p class="note">오디오 준비 중…</p>';window.scrollTo?.(0,0);
 try{await audio();if(token!==run||!playing){if(!playing&&bus)bus.gain.value=0;return}}
 catch(e){stop();$('live').textContent=e.message;return}
 $('stop').disabled=false;
 const ears=scanEar==='both'?['L','R']:[scanEar];
 hunt={id:Date.now()+'-trace',ear:ears[0],ears,earIndex:0,queue:TRACE_ORDER.filter(f=>scanSelected.has(f)),index:0,records:[],pace:scanPace,point:null,pass:null,liveDb:null,time:new Date().toISOString()};
 nextTraceFrequency()
}
function nextTraceFrequency(){
 if(!hunt||!playing)return;
 if(hunt.index>=hunt.queue.length){
  if(hunt.ears&&hunt.earIndex+1<hunt.ears.length){
   hunt.earIndex++;hunt.ear=hunt.ears[hunt.earIndex];hunt.index=0;
   $('traceStatus').textContent='왼쪽 완료 · 오른쪽 준비';$('traceFreq').textContent='오른쪽 R';$('traceRange').textContent='잠시 후 오른쪽 귀 측정 시작';
   after(1500,nextTraceFrequency);return
  }
  const status=hunt.ears?.length===2?'bilateral':'single-ear';hunt=null;stop('',true);const saved=storeSession(status);tab('results');$('resultNotice').hidden=false;$('resultNotice').textContent=(status==='bilateral'?'좌우 측정 완료':'한쪽 귀 측정 완료')+(saved?' · 이 기기에 자동 저장됨':' · 자동 저장 실패. CSV로 내보내세요.');return
 }
 const f=hunt.queue[hunt.index],range=predictRange(f,hunt.records.filter(r=>r.ear===hunt.ear&&['confirmed','below range','above range'].includes(r.quality)));
 hunt.point={freq:f,lo:range.lo,hi:range.hi,source:range.source,passN:0,taps:[],beeps:0,missPasses:0,fullMisses:0,direction:'down',step:3};
 hunt.liveDb=null;renderTraceLive();after(300,()=>runTracePass('down',range.lo,range.hi,hunt.point.step))
}
function renderTraceLive(){
 const p=hunt.point;
 $('controls').innerHTML='<div class="livepanel scan-live"><div class="trace-head"><div class="small" id="traceStatus">'+(hunt.ear==='L'?'왼쪽':'오른쪽')+' · '+(hunt.index+1)+'/'+hunt.queue.length+' 주파수</div><div class="big" id="traceFreq">'+fLabel(p.freq)+'</div></div><div class="note" id="traceRange">'+p.source+'</div><button class="primary transition-tap" id="transitionTap">변화 순간 탭</button><p class="note trace-instruction">들리던 비프가 사라지는 순간 탭</p><div class="row"><button class="secondary" id="heardAll" disabled>다 들렸어요</button><button class="secondary" id="heardNone" disabled>다 안 들렸어요</button></div><div class="row" style="margin-top:8px"><button class="secondary" id="traceRepeat" disabled>다시 스윕</button><button class="secondary" id="traceSkip">건너뛰기</button></div><div class="trace-tempo"><label for="traceTempo">템포</label><span class="tempo-end">빠르게</span><input id="traceTempo" type="range" min="450" max="1500" step="50" value="'+hunt.pace+'" aria-label="비프 간격"><span class="tempo-end">느리게</span><output id="traceTempoValue">'+hunt.pace+'ms</output></div></div><div id="traceGraph">'+scanGraph(hunt)+'</div>';
 $('transitionTap').onclick=traceTap;
 $('traceTempo').oninput=e=>{if(!hunt)return;scanPace=hunt.pace=Math.min(1500,Math.max(450,+e.target.value));$('traceTempoValue').textContent=hunt.pace+'ms'};
 $('heardAll').onclick=()=>traceSweepAnswer('all');
 $('heardNone').onclick=()=>traceSweepAnswer('none');
 $('traceRepeat').onclick=()=>traceSweepAnswer('repeat');
 $('traceSkip').onclick=()=>{if(!hunt||!playing)return;cancelTracePass();finishTracePoint(null,'skipped')};$('live').innerHTML=''
}
function traceLevels(lo,hi,direction,step){
 lo=Math.round(clamp(lo));hi=Math.round(clamp(hi));if(hi<lo)[lo,hi]=[hi,lo];
 const a=[];if(direction==='up'){for(let v=lo;v<hi;v+=step)a.push(v);a.push(hi)}else{for(let v=hi;v>lo;v-=step)a.push(v);a.push(lo)}return a
}
function runTracePass(direction,lo,hi,step){
 direction='down';
 if(!hunt?.point||!playing)return;
 if(ctx.state!=='running'){stop('오디오가 중단되었습니다.');return}
 const p=hunt.point;
 if(p.passN>=10||p.beeps>=160){showTraceWarning('반복해도 안정적인 경계가 확인되지 않았습니다.');return}
 p.passN++;p.direction=direction;p.lo=Math.round(clamp(lo));p.hi=Math.round(clamp(hi));p.step=step;
 const levels=traceLevels(lo,hi,direction,step);
 // One beep per amplitude level. Keep a silent response window after the last beep.
 const pass={id:p.passN,direction,levels,i:0,active:null,recent:[]};
 hunt.pass=pass;setSweepAnswers(false);$('transitionTap').disabled=false;
 $('traceRange').textContent=(step===1?'Fine 1 dB':'Coarse '+step+' dB')+' · '+p.hi+' → '+p.lo+' dBFS · '+p.passN+'회차';
 function pulse(){
  if(!hunt||hunt.pass!==pass||!playing)return;
  if(ctx.state!=='running'){stop('오디오가 중단되었습니다.');return}
  if(pass.i>=pass.levels.length){hunt.liveDb=null;$('traceGraph').innerHTML=scanGraph(hunt);traceMiss(pass);return}
  if(p.beeps>=160){hunt.pass=null;showTraceWarning('충분히 반복했지만 경계가 확인되지 않았습니다.');return}
  const db=pass.levels[pass.i++],onset=performance.now()+60;
  pass.active={db,onset};pass.recent.push(pass.active);if(pass.recent.length>16)pass.recent.shift();p.beeps++;hunt.liveDb=db;hunt.liveFreq=p.freq;
  tone(p.freq,hunt.ear,db,.06,.22);
  trials.push({event:'trace_beep',mode:'scan',ear:hunt.ear,freq:p.freq,level:db,testId:hunt.id,trialId:p.passN,onsetMs:Math.round(onset-(hunt.origin??(hunt.origin=onset))),direction,time:new Date().toISOString()});
  $('traceGraph').innerHTML=scanGraph(hunt);
  if(pass.i===pass.levels.length){$('traceRange').textContent='최저 레벨 · 응답 대기';after(Math.max(1250,hunt.pace),pulse)}else after(hunt.pace,pulse)
 }pulse()
}
function cancelTracePass(){
 if(!hunt)return;
 hunt.pass=null;hunt.liveDb=null;setSweepAnswers(false);
 // Stop the current pulse before the next pass; no two stimuli overlap.
 for(const n of nodes){try{n.stop()}catch{}}nodes.clear()
}
// A tap is delayed by the listener and Bluetooth path: treat recent played levels as a candidate interval.
function tapCandidate(recent,now){
 const played=recent.filter(x=>x.onset<=now);
 if(!played.length)return null;
 // Keep distinct preceding amplitudes when a level is repeated at the bottom.
 const matched=played.at(-1),levels=[];
 for(let i=played.length-1;i>=0&&levels.length<3;i--)if(!levels.includes(played[i].db))levels.push(played[i].db);
 return {db:matched.db,lo:Math.min(...levels),hi:Math.max(...levels),onset:matched.onset}
}
function overlappingCandidates(taps){
 // Coarse locates the region; require at least two independent fine descending sweeps.
 const fine=taps.filter(t=>t.step===1).slice(-2);
 if(taps.length<3||fine.length<2||fine[0].pass===fine[1].pass)return null;
 const lo=Math.max(...fine.map(t=>t.lo)),hi=Math.min(...fine.map(t=>t.hi));
 return lo<=hi&&hi-lo<=2?{lo,hi,value:(lo+hi)/2}:null
}
function traceTap(){
 if(!hunt||!hunt.pass?.active||hunt.pass.completed||!playing)return;
 const p=hunt.point,pass=hunt.pass,now=performance.now(),candidate=tapCandidate(pass.recent,now);
 if(!candidate)return;
 const tap={db:candidate.db,lo:candidate.lo,hi:candidate.hi,dir:pass.direction,pass:p.passN,step:p.step};
 p.taps.push(tap);p.missPasses=0;p.fullMisses=0;
 trials.push({event:'trace_transition',mode:'scan',ear:hunt.ear,freq:p.freq,level:tap.db,testId:hunt.id,trialId:p.passN,response:'transition',tapMs:Math.round(now-(hunt.origin??now)),responseMs:Math.round(now-candidate.onset),direction:pass.direction,candidateLo:tap.lo,candidateHi:tap.hi,time:new Date().toISOString()});
 cancelTracePass();
 // Repeat descending fine sweeps and intersect their lag-aware candidate ranges.
 const confirmed=overlappingCandidates(p.taps);
 if(confirmed){p.boundaryLo=confirmed.lo;p.boundaryHi=confirmed.hi;finishTracePoint(confirmed.value,'confirmed');return}
 const recent=p.taps.slice(-3),lo=clamp(Math.min(...recent.map(t=>t.lo))-2),hi=clamp(Math.max(...recent.map(t=>t.hi))+2),direction='down';
 $('traceRange').textContent='반응 지연 고려 후보 '+tap.lo+' ~ '+tap.hi+' dBFS · 1 dB 정밀 재스윕';$('traceGraph').innerHTML=scanGraph(hunt);
 after(500,()=>runTracePass(direction,lo,hi,1))
}
function setSweepAnswers(enabled){
 for(const id of ['heardAll','heardNone','traceRepeat'])if($(id))$(id).disabled=!enabled
}
function traceMiss(pass){
 const p=hunt.point;if(hunt.pass!==pass)return;
 pass.completed=true;p.lastCompletedLo=p.lo;p.lastCompletedHi=p.hi;
 trials.push({event:'trace_pass',mode:'scan',ear:hunt.ear,freq:p.freq,testId:hunt.id,trialId:p.passN,response:'awaiting sweep answer',direction:'down',nominalDb:p.lo+'..'+p.hi,time:new Date().toISOString()});
 $('transitionTap').disabled=true;setSweepAnswers(true);
 $('traceRange').textContent='스윕 완료 · 모두 들렸나요? 전혀 안 들렸나요? 놓쳤다면 다시 스윕하세요.'
}
function nextDirectionalRange(lo,hi,answer){
 if(answer==='all')return lo<=LOW?null:{lo:clamp(lo-12),hi:clamp(lo+3)};
 if(answer==='none')return hi>=HIGH?null:{lo:clamp(hi-3),hi:clamp(hi+12)};
 return {lo,hi}
}
function traceSweepAnswer(answer){
 if(!hunt?.point||!hunt.pass?.completed||!playing)return;
 const p=hunt.point,lo=p.lo,hi=p.hi,step=p.step;
 const next=nextDirectionalRange(lo,hi,answer);
 trials.push({event:'trace_sweep_answer',mode:'scan',ear:hunt.ear,freq:p.freq,testId:hunt.id,trialId:p.passN,response:answer,direction:'down',nominalDb:lo+'..'+hi,time:new Date().toISOString()});
 cancelTracePass();
 if(!next){finishTracePoint(null,answer==='all'?'below range':'above range',answer==='all'?lo:hi);return}
 if(answer!=='repeat')p.taps=[];
 $('traceRange').textContent=answer==='all'?'모두 들림 · 더 작은 음량 범위로 이동':answer==='none'?'모두 안 들림 · 더 큰 음량 범위로 이동':'같은 범위를 다시 스윕';
 after(450,()=>runTracePass('down',next.lo,next.hi,answer==='repeat'?step:3))
}
function showTraceWarning(message){
 if(!hunt||!hunt.point)return;const p=hunt.point;cancelTracePass();$('transitionTap').disabled=true;
 $('traceGraph').innerHTML=scanGraph(hunt);
 $('traceRange').innerHTML='<div class="trace-warning"><h3>가청 경계 확인 필요</h3><p>'+message+'</p><p>AirPods 연결과 낮은 시스템 볼륨, 좌우 설정을 확인하세요. 음압이 보정되지 않은 검사이므로 청력 이상으로 판정하지 않습니다.</p><button class="primary" id="retryTrace">재시도</button></div>';
 $('retryTrace').onclick=()=>{p.passN=0;p.beeps=0;p.taps=[];trials.push({event:'trace_retry',mode:'scan',ear:hunt.ear,freq:p.freq,testId:hunt.id,time:new Date().toISOString()});runTracePass('down',p.lo,p.hi,3)}
}
function finishTracePoint(value,quality,boundDb=null){
 if(!hunt||!hunt.point)return;const p=hunt.point;cancelTracePass();
 const r={mode:'scan',protocol:'trace-v1',id:hunt.id+'-'+hunt.ear+'-'+p.freq,testId:hunt.id,ear:hunt.ear,freq:p.freq,pointHz:p.freq,level:value,value,quality,boundDb,boundaryLo:p.boundaryLo??null,boundaryHi:p.boundaryHi??null,taps:p.taps.slice(),sd:sd(p.taps.slice(-3).map(t=>t.db)),passes:p.passN,beeps:p.beeps,time:new Date().toISOString(),complete:['confirmed','below range','above range'].includes(quality)};
 session.push(r);hunt.records.push(r);updateCount();
 hunt.liveDb=null;hunt.liveFreq=null;$('traceGraph').innerHTML=scanGraph(hunt);
 $('traceRange').textContent=quality==='confirmed'?'경계 기록: '+value.toFixed(1)+' dBFS':quality==='below range'?'경계 '+boundDb+' dBFS 이하로 기록 · 다음으로 이동':quality==='above range'?'디지털 상한 '+boundDb+' dBFS에서도 미감지 · 다음으로 이동':quality==='heard throughout'?'사용자 응답: 계속 들렸음 · 다음으로 이동':quality==='not heard throughout'?'사용자 응답: 전혀 안 들렸음 · 다음으로 이동':'이 주파수는 추정 불가 · 다음으로 이동';
 $('transitionTap').disabled=true;setSweepAnswers(false);$('traceSkip').disabled=true;hunt.index++;hunt.point=null;
 after(900,nextTraceFrequency)
}
function captureScan(){
 if(!hunt)return;
 if(hunt.point){const p=hunt.point;trials.push({event:'trace_interrupted',mode:'scan',ear:hunt.ear,freq:p.freq,testId:hunt.id,response:'interrupted',time:new Date().toISOString()})}
 hunt.pass=null;hunt=null
}
function scanGraph(active=null,interactive=false){
 const records=tracePoints(),data=[],bounds=[],manualData=[];
 const bounded=session.filter(r=>r.mode==='scan'&&r.protocol==='trace-v1'&&['below range','above range'].includes(r.quality)&&Number.isFinite(r.boundDb));
 for(const ear of ['L','R'])for(const f of F){
  const manual=session.filter(t=>t.mode==='manual'&&t.ear===ear&&t.freq===f&&Number.isFinite(t.value));if(manual.length)manualData.push({ear,freq:f,value:avg(manual.map(t=>t.value))});const r=records.filter(t=>t.ear===ear&&t.freq===f);if(r.length)data.push({ear,freq:f,value:avg(r.map(t=>t.value)),n:r.length});for(const q of ['below range','above range']){const b=bounded.filter(t=>t.ear===ear&&t.freq===f&&t.quality===q);if(b.length)bounds.push({ear,freq:f,quality:q,boundDb:(q==='below range'?Math.min:Math.max)(...b.map(t=>t.boundDb))})}
 }
 const x=graphX,y=graphY;
 let svg='<svg class="plot trace-plot'+(interactive?' interactive-plot':'')+'" '+(interactive?'id="manualPlot" tabindex="0" role="group"':'role="img"')+' viewBox="0 0 340 192" aria-label="주파수별 가청 경계와 현재 재생 좌표">';
 for(const db of [-35,-45,-55,-65,-75,-85,-95,-100])svg+='<line x1="43" x2="318" y1="'+y(db)+'" y2="'+y(db)+'" stroke="#dce4ee"/><text x="37" y="'+(y(db)+3)+'" font-size="10" text-anchor="end" fill="#66768a">'+db+'</text>';
 for(const f of [125,250,500,1000,2000,4000,8000,16000])svg+='<line x1="'+x(f)+'" x2="'+x(f)+'" y1="20" y2="156" stroke="#e7ebf0"/><text x="'+x(f)+'" y="176" font-size="9" text-anchor="middle" fill="#66768a">'+fmt(f)+'</text>';
 for(const ear of ['L','R']){
  const color=ear==='L'?'#176bb3':'#d06543',points=data.filter(r=>r.ear===ear).sort((a,b)=>a.freq-b.freq);
  if(points.length>1)svg+='<polyline points="'+points.map(r=>x(r.freq)+','+y(r.value)).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="1.7" stroke-dasharray="4 3"/>';
  for(const r of bounds.filter(b=>b.ear===ear)){const xx=x(r.freq),yy=y(r.boundDb);svg+='<path d="M '+(xx-4)+' '+yy+' L '+(xx+4)+' '+yy+' L '+xx+' '+(yy+(r.quality==='below range'?-7:7))+' Z" fill="'+color+'"><title>'+fLabel(r.freq)+' · '+(r.quality==='below range'?'≤':'>')+' '+r.boundDb+' dBFS</title></path>'}
  for(const r of manualData.filter(t=>t.ear===ear))svg+='<rect x="'+(x(r.freq)-4)+'" y="'+(y(r.value)-4)+'" width="8" height="8" rx="1" fill="'+color+'"><title>수동 · '+fLabel(r.freq)+' · '+r.value.toFixed(1)+' dBFS</title></rect>';
  for(const r of points)svg+='<circle cx="'+x(r.freq)+'" cy="'+y(r.value)+'" r="4" fill="'+color+'"><title>'+fLabel(r.freq)+' · '+r.value.toFixed(1)+' dBFS</title></circle>'
 }
 if(active?.point&&Number.isFinite(active.liveDb)){
  const xx=x(active.point.freq),yy=y(active.liveDb);
  svg+='<line x1="'+xx+'" x2="'+xx+'" y1="20" y2="156" stroke="#007c78" stroke-width="1" stroke-dasharray="3 3"/><line x1="43" x2="318" y1="'+yy+'" y2="'+yy+'" stroke="#007c78" opacity=".5" stroke-dasharray="3 3"/><circle cx="'+xx+'" cy="'+yy+'" r="6" fill="#fff" stroke="#007c78" stroke-width="2.4"/>'
 }
 if(interactive)svg+='<g id="manualCursor" transform="translate('+x(freq)+' '+y(level)+')" pointer-events="none"><circle r="9" fill="white" stroke="#007c78" stroke-width="2.5"/><path d="M -15 0 H 15 M 0 -15 V 15" stroke="#007c78" stroke-width="1.2"/><circle r="2.5" fill="#007c78"/></g>';
 svg+='</svg>';
 const position=active?.point&&Number.isFinite(active.liveDb)?'<div class="val"><span class="note">현재 재생 좌표</span><b>'+fLabel(active.point.freq)+' · '+active.liveDb+' dBFS</b></div>':'';
 return '<div class="card scan-graph"><h2>주파수별 가청 경계 · dBFS</h2>'+position+svg+'<div class="earlegend"><span class="left">● 왼쪽</span><span class="right">● 오른쪽</span><span style="color:#007c78">'+(interactive?'⊕ 선택 좌표':'○ 재생 중')+'</span></div><p class="note">'+(manualData.length?'■ 수동 '+manualData.length+'점 · ':'')+data.length+'개 확인된 주파수 · ▲ '+bounds.filter(b=>b.quality==='below range').length+'개 이하 경계 · ▼ '+bounds.filter(b=>b.quality==='above range').length+'개 초과 경계 · 위쪽일수록 작은 소리 감지. 디지털 신호 dBFS, 임상 음압 아님.</p></div>'
}
function scanCard(r,actions=false){
 if(r.protocol==='trace-v1')return '<div class="card"><h2>'+(r.ear==='L'?'왼쪽':'오른쪽')+' · '+fLabel(r.freq)+'</h2><div class="value">'+(Number.isFinite(r.value)?r.value.toFixed(1)+' dBFS':r.quality==='below range'?'≤ '+r.boundDb+' dBFS':r.quality==='above range'?'> '+r.boundDb+' dBFS':'추정 불가')+'</div><p class="note">'+r.passes+' 스윕 · '+r.taps.length+' 전환점 · '+(r.quality==='confirmed'?'하향 정밀 반복 확인'+(r.boundaryLo!=null?' · 후보 '+r.boundaryLo+' ~ '+r.boundaryHi+' dBFS':''):r.quality==='below range'?'최저 레벨까지 모두 들림 (상한만 확인)':r.quality==='above range'?'최고 디지털 레벨에서도 미감지 (하한만 확인)':r.quality==='skipped'?'건너뜀':r.quality==='heard throughout'?'계속 들렸다고 응답 (임계점 미측정)':r.quality==='not heard throughout'?'안 들렸다고 응답 (임계점 미측정)':'미확정 (청력 부재로 판정하지 않음)')+'</p></div>';
 if(r.protocol==='pinpoint-v2'||r.protocol==='pinpoint-v3'){
  const q={'frequency transition':'주파수 경계 기록','unconfirmed transition':'미확정 경계','bracketed':'음량 경계 추정','no transition':'전환점 탭 없음','interrupted':'측정 중단','inconsistent':'응답 불일치','above digital cap':'레벨 상한 도달','below digital floor':'레벨 하한 도달','insufficient':'추정 불가'}[r.quality]||r.quality;
  return '<div class="card"><h2>'+(r.ear==='L'?'왼쪽':'오른쪽')+' · '+(r.pointHz?fLabel(r.pointHz):'경계 없음')+'</h2><p class="note">'+q+' · 탐색 '+r.level+' dBFS · '+(r.direction==='up'?'저 → 고':'고 → 저')+'</p>'+(Number.isFinite(r.value)?'<div class="value">'+r.value+' dBFS</div><p class="note">고정 디지털 레벨의 가청 경계점 (음압 미보정)</p>':'')+(r.taps.length?'<p class="note">전환점 '+r.taps.map(t=>fLabel(t.freq)).join(' → ')+'</p>':'')+(actions&&r.resumeHz&&r.resumeHz>r.lo&&r.resumeHz<r.hi?'<button class="primary" id="nextBoundary">다음 경계 계속 탐색</button>':'')+(actions&&r.pointHz&&r.quality==='frequency transition'?'<div class="row" style="margin-top:8px"><button class="secondary" data-follow-db="-3" '+(r.level<=LOW?'disabled':'')+'>−3 dB 주변 탐색</button><button class="secondary" data-follow-db="3" '+(r.level>=HIGH?'disabled':'')+'>+3 dB 주변 탐색</button></div>':'')+(actions?'<button class="secondary" id="repeatScan" style="margin-top:8px">반대 방향 탐색</button>':'')+'</div>'
 }
 const pos=f=>Math.max(0,Math.min(100,100*Math.log2(f/r.lo)/Math.log2(r.hi/r.lo)));
 return '<div class="card"><h2>'+(r.ear==='L'?'왼쪽':'오른쪽')+' · '+r.level+' dBFS</h2><p class="note">'+fLabel(r.lo)+' – '+fLabel(r.hi)+' · '+(r.direction==='up'?'저 → 고':'고 → 저')+' · '+(r.complete?'완료':'중단')+'</p><div class="scan-track" role="img" aria-label="스윕 가청 구간">'+r.segments.map(x=>'<span class="'+x.state+'" style="left:'+pos(x.lo)+'%;width:'+(pos(x.hi)-pos(x.lo))+'%"></span>').join('')+'</div><div class="row scan-legend"><span>● 들림</span><span>● 안 들림</span><span>● 미응답</span></div>'+
 (r.interests.length?'<div class="field"><div class="fieldtitle">관심 구간</div>'+r.interests.map((x,i)=>actions?'<button class="secondary refine" data-refine="'+i+'">'+fLabel(x.lo)+' – '+fLabel(x.hi)+' 정밀 스윕</button>':'<p class="note">'+fLabel(x.lo)+' – '+fLabel(x.hi)+'</p>').join('')+'</div>':'<p class="note">표시된 미청취 영역이 없습니다. 응답하지 않은 구간은 판정하지 않습니다.</p>')+
 (actions?'<button class="secondary" id="repeatScan">같은 범위 역방향 재측정</button>':'')+'<p class="note">고정 음량의 가청 영역 기록이며, 청력 임계값 자체는 아닙니다.</p></div>'
}
async function start(){if(playing||!$('ready').checked)return;if(!prepareSessionSettings(false))return;const token=++run;playing=true;try{await audio();if(token!==run||!playing){if(!playing&&bus)bus.gain.value=0;return}}catch(e){stop();$('live').innerHTML='<p class="error"></p>';$('live').firstChild.textContent=e.message;return}$('stop').disabled=false;renderControl();if(mode==='blind'||mode==='2afc'){startAdaptive();return}let index=0;const seq=mode==='sweep'?F.flatMap(f=>[[f,'L'],[f,'R']]):null;
 function tick(){
  if(!playing)return;
  if(ctx.state!=='running'){stop('오디오가 중단되었습니다.');return}
  const [f,e]=mode==='sweep'?seq[index%seq.length]:[freq,mode==='compare'?(index%2?'R':'L'):ear],db=level,revision=manualRevision;
  tone(f,e,db,.06,.3);
  if(mode==='manual'){
   after(420,()=>{if(playing&&mode==='manual'&&$('record')&&manualRevision===revision&&freq===f&&ear===e&&level===db)$('record').disabled=false})
  }
  if(mode==='manual'||mode==='compare'){
   if($('manualPlaying'))$('manualPlaying').textContent=(e==='L'?'왼쪽':'오른쪽')+' · '+fmt(f)+' Hz · '+db+' dBFS 재생';
  }else $('live').innerHTML='<div class="livepanel"><div class="small">재생 중</div><div class="big '+(e==='L'?'left':'right')+'">'+(e==='L'?'왼쪽 L':'오른쪽 R')+' · '+fmt(f)+' Hz</div><div class="note">비프 간격 0.85초</div></div>';
  index++;if(mode==='sweep'&&index===seq.length){after(850,()=>stop('주파수 순회 완료.'));return}
  if(index>=120){after(850,()=>stop('안전을 위해 재생을 자동 중단했습니다.'));return}after(850,tick)
 }tick()}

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
function chart(rows){const xs=f=>40+F.indexOf(f)*28,ys=v=>20+(v-LOW)*2.15;let g='<svg class="plot" viewBox="0 0 340 195" role="img" aria-label="주파수별 좌우 임계값 그래프">';for(const d of [-35,-50,-65,-80,-100])g+='<line x1="40" x2="320" y1="'+ys(d)+'" y2="'+ys(d)+'" stroke="#dce4ee"/><text x="34" y="'+(ys(d)+3)+'" text-anchor="end" font-size="10" fill="#66768a">'+d+'</text>';F.forEach((f,i)=>{g+='<text x="'+xs(f)+'" y="180" text-anchor="middle" font-size="9" fill="#66768a">'+fmt(f)+'</text>'});for(const e of ['L','R']){const p=rows.filter(r=>Number.isFinite(r[e])),color=e==='L'?'#176bb3':'#d06543';if(p.length>1)g+='<polyline points="'+p.map(r=>xs(r.f)+','+ys(r[e])).join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2"/>';p.forEach(r=>g+='<circle cx="'+xs(r.f)+'" cy="'+ys(r[e])+'" r="3.5" fill="'+color+'"/>')}return g+'</svg>'}
function deltaChart(rows){const x0=170,max=Math.max(5,...rows.filter(r=>Number.isFinite(r.L)&&Number.isFinite(r.R)).map(r=>Math.abs(r.R-r.L))),scale=125/max;let g='<svg class="plot" viewBox="0 0 340 '+(35+rows.length*27)+'" role="img" aria-label="좌우 감도 차이 그래프"><text x="42" y="15" font-size="10" fill="#d06543">오른쪽 더 민감</text><text x="226" y="15" font-size="10" fill="#176bb3">왼쪽 더 민감</text><line x1="170" x2="170" y1="20" y2="'+(25+rows.length*27)+'" stroke="#a9b6c6"/>';rows.forEach((r,i)=>{const y=34+i*27;g+='<text x="5" y="'+(y+4)+'" font-size="11" fill="#66768a">'+fmt(r.f)+'</text>';if(Number.isFinite(r.L)&&Number.isFinite(r.R)){const d=r.R-r.L,w=Math.abs(d)*scale;g+='<rect x="'+(d<0?x0-w:x0)+'" y="'+(y-7)+'" width="'+Math.max(1,w)+'" height="14" rx="3" fill="'+(d<0?'#d06543':'#176bb3')+'"/><text x="'+(d<0?x0-w-4:x0+w+4)+'" y="'+(y+4)+'" font-size="10" fill="#152338" text-anchor="'+(d<0?'end':'start')+'">'+(d>0?'+':'')+d.toFixed(1)+'</text>'}else g+='<text x="178" y="'+(y+4)+'" font-size="11" fill="#66768a">—</text>'});return g+'</svg>'}
function renderResults(){const all=aggregates(session,currentChartMode);let h='<div class="card session-settings"><h2>측정 환경</h2><p>'+esc(settingsLabel(sessionSettings))+'</p><p class="note">사용자 기록 · 음압 미보정</p></div>'+'<div class="card"><div class="field" style="margin:0"><label for="resultMode">측정 방식</label><select id="resultMode">'+[['all','모든 방식'],['scan','Adaptive Sweep'],['manual','Manual'],['blind','Blind Adaptive'],['2afc','2AFC']].map(([v,l])=>'<option value="'+v+'" '+(v===currentChartMode?'selected':'')+'>'+l+'</option>').join('')+'</select></div></div>';const scans=session.filter(x=>x.mode==='scan');if(currentChartMode==='all'||currentChartMode==='scan')h+=scanGraph()+scans.map(r=>scanCard(r,false)).join('');if(!all.length&&!scans.length)h+='<div class="card empty">아직 임계값 측정이 없습니다. Manual, Blind 또는 2AFC로 측정해 보세요.</div>';for(const m of ['manual','blind','2afc']){const rows=all.filter(r=>r.m===m);if(!rows.length)continue;h+='<div class="card"><h2>'+modes.find(x=>x[0]===m)[1]+'</h2><p class="note">더 낮은 dBFS에서 감지할수록 해당 조건에서 더 민감합니다.</p>'+chart(rows)+'<div class="earlegend"><span class="left">● 왼쪽</span><span class="right">● 오른쪽</span></div><h2 style="margin-top:22px">좌우 차이 (R − L, dB)</h2>'+deltaChart(rows)+'<div class="tablewrap"><table><thead><tr><th>Hz</th><th class="left">L dBFS</th><th class="right">R dBFS</th><th>Δ dB</th><th>L/R SD</th><th>L/R n</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+fmt(r.f)+'</td><td>'+round(r.L)+(r.Llimit?' *':'')+'</td><td>'+round(r.R)+(r.Rlimit?' *':'')+'</td><td>'+round(Number.isFinite(r.L)&&Number.isFinite(r.R)?r.R-r.L:null)+'</td><td>'+round(r.Lsd)+' / '+round(r.Rsd)+'</td><td>'+(r.Ln||0)+' / '+(r.Rn||0)+'</td></tr>').join('')+'</tbody></table></div><p class="note">SD: 독립 측정값의 표준편차. n은 유효 측정 횟수. * 범위 제한 또는 reversal 부족 포함. — 추정 불가 또는 데이터 부족.</p></div>'}
const blindTrials=trials.filter(t=>t.mode==='blind'&&t.event!=='tap'),catchN=blindTrials.filter(t=>t.catch).length,falseN=blindTrials.filter(t=>t.catch&&t.response!=='none').length,heard=blindTrials.filter(t=>!t.catch&&t.response!=='none').length,wrong=blindTrials.filter(t=>!t.catch&&t.response!=='none'&&!t.correct).length;if(blindTrials.length)h+='<div class="card"><h2>Blind 응답 신뢰도</h2><div class="row"><div><div class="note">무음 오응답률</div><div class="value">'+(catchN?Math.round(100*falseN/catchN)+'%':'—')+'</div><div class="note">'+falseN+'/'+catchN+' 무음 자극</div></div><div><div class="note">좌우 혼동률</div><div class="value">'+(heard?Math.round(100*wrong/heard)+'%':'—')+'</div><div class="note">'+wrong+'/'+heard+' 감지 응답</div></div></div></div>';$('resultBody').innerHTML=h;$('resultMode').onchange=e=>{currentChartMode=e.target.value;renderResults()};$('save').disabled=isSessionSaved()||(!session.some(x=>x.freq)&&!trials.length);$('save').textContent=isSessionSaved()?'저장 완료':'이력에 저장';$('export').disabled=!session.length&&!trials.length}
let savedSnapshot=null;
function isSessionSaved(){return savedSnapshot?.session===session&&savedSnapshot?.trials===trials&&savedSnapshot.recordsN===session.length&&savedSnapshot.trialsN===trials.length}
function markSessionSaved(){savedSnapshot={session,trials,recordsN:session.length,trialsN:trials.length}}
function storeSession(status='manual'){
 if(isSessionSaved())return true;
 if(!session.length&&!trials.length)return false;
 const entry={id:Date.now(),date:new Date().toISOString(),status,settings:structuredCloneSafe(sessionSettings),records:structuredCloneSafe(session),trials:structuredCloneSafe(trials)};
 history.unshift(entry);if(!saveHistory()){history.shift();return false}markSessionSaved();return true
}
function saveHistory(){try{localStorage.setItem('earlab-v1',JSON.stringify(history));return true}catch{return false}}
$('save').onclick=()=>{if(storeSession()){$('save').textContent='저장 완료';$('save').disabled=true}else alert('브라우저 저장에 실패했습니다. CSV로 내보내세요.')};function structuredCloneSafe(x){return JSON.parse(JSON.stringify(x))}
function csvExport(data,t,settings=sessionSettings){const cols=['type','timestamp','mode','freq_hz','ear','repeat','threshold_dbfs','quality','reversals','trial_level_dbfs','catch','slot','response','correct','test_id','trial_id','onset_ms','response_ms','tap_ms','assigned','nominal_dbfs','from_hz','to_hz','end_ms','direction','candidate_lo_dbfs','candidate_hi_dbfs','bound_dbfs','bound_relation'];const rows=data.filter(x=>x.freq).map(x=>{const r=Array(cols.length).fill('');Object.assign(r,{0:'threshold',1:x.time,2:x.mode,3:x.freq,4:x.ear,5:x.rep??'',6:x.value??'',7:x.quality,8:x.rev?.join(';')??'',14:x.testId??'',25:x.boundaryLo??'',26:x.boundaryHi??'',27:x.boundDb??'',28:x.quality==='below range'?'<=':x.quality==='above range'?'>':''});return r});t.forEach(x=>rows.push([x.event||'trial',x.time,x.mode,x.freq,x.ear,x.rep,'','','',x.level,x.catch,x.slot,x.response,x.correct,x.testId,x.trialId,x.onsetMs,x.responseMs,x.tapMs,x.assigned,x.nominalDb,x.fromHz,x.toHz,x.endMs,x.direction,x.candidateLo,x.candidateHi,'','']));const metadata=[settings?.volumePercent??'',settings?.headphoneModel??'',settings?.noiseControl??'',settings?.source??'',settings?.shortcutRoundTripMs??''];cols.push('iphone_volume_percent','headphone_model','noise_control','settings_source','shortcut_round_trip_ms');for(const r of rows)r.push(...metadata);const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"';const csv=[cols,...rows].map(r=>r.map(cell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='earlab-'+new Date().toISOString().slice(0,10)+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('export').onclick=()=>csvExport(session,trials);
function renderHistory(){$('historyBody').innerHTML=history.length?history.map((x,i)=>'<div class="card historyitem"><div><b>'+esc(new Date(x.date).toLocaleString('ko-KR'))+'</b><p>'+x.records.filter(r=>r.freq||r.mode==='scan').length+' 측정 · '+x.trials.filter(t=>t.event!=='tap').length+' 자극</p><p class="history-settings">'+esc(settingsLabel(x.settings))+'</p></div><div class="row"><button class="secondary" data-open="'+i+'">보기</button><button class="secondary" data-csv="'+i+'">CSV</button><button class="secondary" data-del="'+i+'" aria-label="이력 삭제">삭제</button></div></div>').join(''):'<div class="card empty">저장된 측정 이력이 없습니다.</div>';document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{const x=history[+b.dataset.open];if(session.length&&!confirm('현재 측정 세션을 저장된 이력으로 바꿀까요?'))return;session=structuredCloneSafe(x.records);trials=structuredCloneSafe(x.trials);sessionSettings=structuredCloneSafe(x.settings??null);markSessionSaved();$('resultNotice').hidden=true;updateCount();tab('results')});document.querySelectorAll('[data-csv]').forEach(b=>b.onclick=()=>{const x=history[+b.dataset.csv];csvExport(x.records,x.trials,x.settings??null)});document.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>{if(confirm('이 측정 이력을 삭제할까요?')){const i=+b.dataset.del,old=history.splice(i,1)[0];if(!saveHistory()){history.splice(i,0,old);alert('삭제 저장 실패')}renderHistory()}})}
const NOISE_LABELS={ANC:'노이즈 캔슬링',Off:'끔',Transparency:'주변음 허용',Adaptive:'적응형',Unknown:'모름'};
function settingsLabel(v){return v?(v.source==='shortcut user confirmed'?'단축어 확인 ':'약 ')+v.volumePercent+'% · '+v.headphoneModel+' · '+(NOISE_LABELS[v.noiseControl]||v.noiseControl):'측정 환경 기록 없음'}
function readSettings(){
 if(shortcutEvidence&&!shortcutEvidence.confirmed){alert('단축어 실행 후 실제 볼륨을 확인하거나 슬라이더로 수동 기록하세요.');return null}
 const volume=Number($('phoneVolume').value),headphoneModel=$('headphoneModel').value,noiseControl=$('noiseControl').value;
 if(!Number.isInteger(volume)||volume<1||volume>100||!headphoneModel||!noiseControl){alert('제어센터에서 볼륨을 확인하고 AirPods 모델과 소음 제어를 선택하세요.');return null}
 return {volumePercent:volume,headphoneModel,noiseControl,source:shortcutEvidence?.confirmed&&volume===50?'shortcut user confirmed':'manual estimate',...(shortcutEvidence?.confirmed&&volume===50?{shortcutRoundTripMs:shortcutEvidence.roundTripMs}:{})}
}
function prepareSessionSettings(fresh){
 const next=readSettings();if(!next)return false;
 if(fresh||JSON.stringify(next)!==JSON.stringify(sessionSettings)){
  if((session.length||trials.length)&&!isSessionSaved()){if(!confirm('이전 미저장 측정을 이력에 저장하고 새 측정을 시작할까요?'))return false;if(!storeSession('partial')){alert('이력 저장에 실패했습니다. 결과에서 CSV로 내보내세요.');return false}}
  session=[];trials=[];savedSnapshot=null;updateCount()
 }
 sessionSettings=next;try{localStorage.setItem('earlab-settings-v1',JSON.stringify(next))}catch{}return true
}
function initSettings(){
 try{const v=JSON.parse(localStorage.getItem('earlab-settings-v1')||'null');if(v&&Number.isInteger(v.volumePercent)){$('phoneVolume').value=Math.max(0,Math.min(100,v.volumePercent));$('headphoneModel').value=v.headphoneModel;$('noiseControl').value=v.noiseControl}}catch{}
 $('phoneVolumeValue').textContent=$('phoneVolume').value+'%';
 $('phoneVolume').oninput=()=>{$('phoneVolumeValue').textContent=$('phoneVolume').value+'%';shortcutEvidence=null;$('confirmShortcutVolume').hidden=true;$('shortcutStatus').hidden=true}
}
// iOS Shortcuts bridge. A callback records duration, not actual hardware volume.
const SHORTCUT_PENDING='earlab-volume-pending-v1';
let shortcutEvidence=null;
function shortcutMessage(text){$('shortcutStatus').hidden=false;$('shortcutStatus').textContent=text}
function volumeCallbackURL(base,state,nonce){const u=new URL(base);u.search='';u.hash='';u.searchParams.set('earlabVolume',state);u.searchParams.set('nonce',nonce);return u.href}
function volumeShortcutURL(base,nonce){
 const p=new URLSearchParams({name:'EarLabVolume','x-success':volumeCallbackURL(base,'success',nonce),'x-cancel':volumeCallbackURL(base,'cancel',nonce),'x-error':volumeCallbackURL(base,'error',nonce)});
 return 'shortcuts://x-callback-url/run-shortcut?'+p.toString()
}
function launchVolumeShortcut(){
 if(playing)return;
 if((session.length||trials.length)&&!isSessionSaved()){
  if(!confirm('측정값을 먼저 이력에 저장하고 볼륨 설정을 진행할까요?'))return;
  if(!storeSession('partial')){shortcutMessage('이력 저장 실패. CSV를 먼저 내보내세요.');return}
 }
 const now=Date.now(),nonce=window.crypto?.randomUUID?.()||now+'-'+Math.random().toString(36).slice(2);
 const pending={nonce,startedAt:now,headphoneModel:$('headphoneModel').value,noiseControl:$('noiseControl').value};
 try{localStorage.setItem(SHORTCUT_PENDING,JSON.stringify(pending))}catch{shortcutMessage('브라우저 저장소를 사용할 수 없어 수동 기록이 필요합니다.');return}
 shortcutEvidence=null;$('confirmShortcutVolume').hidden=true;
 shortcutMessage('단축어 실행 중… 설치되어 있지 않으면 먼저 설치하세요.');
 window.location.href=volumeShortcutURL(window.location.href,nonce)
}
function handleVolumeCallback(){
 if(!window.location?.href)return;
 const u=new URL(window.location.href),state=u.searchParams.get('earlabVolume');if(!state)return;
 const nonce=u.searchParams.get('nonce');let p=null;
 try{p=JSON.parse(localStorage.getItem(SHORTCUT_PENDING)||'null')}catch{}
 u.searchParams.delete('earlabVolume');u.searchParams.delete('nonce');u.searchParams.delete('result');u.searchParams.delete('errorMessage');window.history?.replaceState(null,'',u.href);
 const elapsed=p?Date.now()-p.startedAt:NaN;
 if(!p||p.nonce!==nonce||!Number.isFinite(elapsed)||elapsed<0||elapsed>120000){shortcutMessage('단축어 복귀를 확인할 수 없습니다. 다시 실행하거나 볼륨을 수동 기록하세요.');return}
 try{localStorage.removeItem(SHORTCUT_PENDING)}catch{}
 if(p.headphoneModel)$('headphoneModel').value=p.headphoneModel;if(p.noiseControl)$('noiseControl').value=p.noiseControl;
 if(state!=='success'){shortcutMessage('단축어 실행이 완료되지 않았습니다. 볼륨을 직접 확인하세요.');return}
 shortcutEvidence={roundTripMs:elapsed,confirmed:false};
 $('phoneVolume').value=50;$('phoneVolumeValue').textContent='50%';
 $('confirmShortcutVolume').hidden=false;
 shortcutMessage('단축어 왕복 '+(elapsed/1000).toFixed(2)+'초 · 제어센터에서 실제 볼륨 50%를 확인하세요.')
}
$('setVolumeShortcut').onclick=launchVolumeShortcut;
$('confirmShortcutVolume').onclick=()=>{if(!shortcutEvidence||Number($('phoneVolume').value)!==50)return;shortcutEvidence.confirmed=true;$('confirmShortcutVolume').hidden=true;shortcutMessage('50% 사용자 확인 · 왕복 '+(shortcutEvidence.roundTripMs/1000).toFixed(2)+'초. 측정 중에는 볼륨을 변경하지 마세요.')};
$('homeStart').onclick=()=>{if(playing||!readSettings())return;mode='scan';scanEar='both';scanSelected=new Set(F);$('ready').checked=true;$('advancedSettings').open=false;renderModes();tab('test');startScan()};
$('homeAdvanced').onclick=()=>{tab('test');$('advancedSettings').open=true};
initSettings();handleVolumeCallback();renderBuild();renderModes();renderControl();updateCount();

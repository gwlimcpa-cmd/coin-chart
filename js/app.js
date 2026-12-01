/* app.js: 상태, 시세 연결, 화면 분할, 패널(관심종목, 지표, 알림, 백테스트, 설정) */

const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const store={get(k,d){try{const v=localStorage.getItem('cc_'+k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem('cc_'+k,JSON.stringify(v))}catch(e){}}};
const IND_DEF={bb:{on:false,n:20,k:2},vol:{on:true},rsi:{on:false,n:14},macd:{on:false,f:12,s:26,g:9}};
const MA_COL=['#E0A63A','#9A6BD8','#3FA66B','#E0679B','#8C6A4F','#E07B39','#6C7FA8','#9AA33A','#B04FB8','#4FA8B0'],MA_MAX=10,MA_SUG=[5,10,20,60,120,200,240,365];
const MA_DEF=[{n:5,t:'sma',on:true,c:MA_COL[0]},{n:20,t:'sma',on:true,c:MA_COL[1]},{n:60,t:'sma',on:true,c:MA_COL[2]},{n:120,t:'sma',on:true,c:MA_COL[3]}];
const IND_META=[['bb','볼린저밴드','#1C9AA5',['n','k']],['vol','거래량','#8A9692',[]],['rsi','RSI','#9A6BD8',['n']],['macd','MACD','#1C9AA5',['f','s','g']]];
const PANE_DEF=[{sym:'BTC',tf:'1h'},{sym:'ETH',tf:'1h'},{sym:'BTC',tf:'1d'},{sym:'SOL',tf:'1h'}];

/* ---------- 저장된 설정 불러오기 (이전 버전의 단일 차트 설정도 이어받음) ---------- */
let paneCfg=store.get('panes',null);
if(!Array.isArray(paneCfg)||paneCfg.length!==4){paneCfg=PANE_DEF.map(x=>Object.assign({},x));const os=store.get('sym',null),ot=store.get('tf',null);
  if(os&&validSym(os)&&os!=='CSV')paneCfg[0].sym=os;if(ot&&TF[ot])paneCfg[0].tf=ot}
paneCfg=paneCfg.map((c,i)=>({sym:c&&validSym(c.sym)&&c.sym!=='CSV'?c.sym:PANE_DEF[i].sym,tf:c&&TF[c.tf]?c.tf:PANE_DEF[i].tf}));
const S={layout:[1,2,4].includes(store.get('layout',1))?store.get('layout',1):1,act:0,panes:[],mode:'wait',
  type:store.get('type','candle'),kr:store.get('kr',true),ind:Object.assign({},IND_DEF,store.get('ind',{})),mas:store.get('mas',MA_DEF),
  uni:null,uniSet:null,funi:null,funiSet:null,futOK:null,kname:{},watch:store.get('watch',['BTC','ETH','XRP','SOL','DOGE']),
  alerts:store.get('alerts',[]),draws:store.get('draws',{}),tool:'cursor',px:{},ref:{},chg:{},csv:null,tab:null,mkt:'spot',aType:'price'};
S.act=Math.min(S.layout-1,Math.max(0,store.get('act',0)|0));
S.watch=S.watch.filter(s=>validSym(s)&&s!=='CSV');if(!Array.isArray(S.mas))S.mas=MA_DEF;
S.alerts=(Array.isArray(S.alerts)?S.alerts:[]).filter(a=>a&&validSym(a.sym)).map(a=>Object.assign({type:'price'},a));
SYMS.forEach(x=>{S.kname[x.s]=x.n;const r=rng(hash(x.s+'px'));S.px[x.s]=x.p*(1+(r()-.5)*.03);S.ref[x.s]=S.px[x.s]/(1+(r()-.5)*.09);S.chg[x.s]=S.px[x.s]/S.ref[x.s]-1});
const A=()=>S.panes[S.act];
const visible=()=>S.panes.slice(0,S.layout);

/* ---------- 표시용 이름 ---------- */
function symLabel(s){return s==='CSV'?(S.csv?S.csv.name:'CSV'):isFut(s)?pairOf(s)+'.P':s+'/USDT'}
function nameOf(s){if(s==='CSV')return'불러온 파일';const kn=S.kname[baseOf(s)]||'';return isFut(s)?(kn?kn+' ':'')+'무기한 선물':kn}
function toast(msg,warn){const el=document.createElement('div');el.className='toast'+(warn?' warn':'');el.textContent=msg;$('#toasts').appendChild(el);setTimeout(()=>el.remove(),warn?9000:3200)}
function applyColorMode(){const r=document.documentElement.style;r.setProperty('--up',S.kr?'var(--red)':'var(--green)');r.setProperty('--down',S.kr?'var(--blue)':'var(--red)');readColors()}
function redrawAll(dirty){visible().forEach(p=>dirty?p.dirty():p.req())}
function saveDraws(){store.set('draws',S.draws);redrawAll()}
function savePanes(){store.set('panes',S.panes.map(p=>({sym:p.sym==='CSV'?PANE_DEF[p.idx].sym:p.sym,tf:p.tf})));store.set('act',S.act);store.set('layout',S.layout)}

/* ---------- 그리기 도구 (선택된 칸에 붙음) ---------- */
function setTool(t){S.tool=t;S.panes.forEach(p=>p.pending=null);$$('#tools [data-tool]').forEach(b=>b.classList.toggle('on',b.dataset.tool===t));setHint();redrawAll()}
function setHint(){const h=$('#hint');if(S.tool==='cursor'){h.style.display='none';return}
  h.textContent=TOOLNAME[S.tool]+(NEED[S.tool]===1?': 차트에서 위치를 누르세요':A().pending?': 끝점을 누르세요':': 시작점을 누르세요');h.style.display='block'}
$$('#tools [data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
function delSel(){const P=A(),list=S.draws[P.sym]||[];if(P.sel<0||!list[P.sel]){toast('지울 도형을 먼저 눌러서 선택하세요');return}list.splice(P.sel,1);P.sel=-1;saveDraws()}
$('#delBtn').onclick=delSel;
document.addEventListener('keydown',e=>{if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;if(e.key==='Escape')setTool('cursor');if((e.key==='Delete'||e.key==='Backspace')&&A().sel>=0)delSel()});

/* ---------- 화면 분할과 선택된 칸 ---------- */
function setActive(i){if(i>=S.layout)i=0;const prev=A();S.act=i;const P=A();
  if(prev&&prev!==P){prev.pending=null;prev.cross=null;prev.req()}
  S.panes.forEach(p=>p.el.classList.toggle('act',p===P));P.el.appendChild($('#tools'));P.el.appendChild($('#hint'));setHint();
  savePanes();refreshUI();P.req()}
function setLayout(n,boot){S.layout=n;$('#charts').className='l'+n;
  S.panes.forEach((P,i)=>{const show=i<n,was=P.shown;P.el.hidden=!show;
    if(!show){if(was)stopPane(P)}else{P.shown=true;if(!boot&&S.mode!=='wait'&&(!was||!P.bars.length))loadPane(P)}});
  if(S.act>=n)S.act=0;setActive(S.act);renderSeg()}

/* ---------- 시세 연결: 현물(spot), USDT 무기한 선물(fut) ---------- */
const MKT={spot:{rest:['https://data-api.binance.vision','https://api.binance.com'],ws:['wss://data-stream.binance.vision/ws/','wss://stream.binance.com:9443/ws/'],kl:'/api/v3/klines'},
  fut:{rest:['https://fapi.binance.com'],ws:['wss://fstream.binance.com/ws/'],kl:'/fapi/v1/klines'}};
const restI={spot:0,fut:0};
const mktOf=s=>isFut(s)?'fut':'spot';
async function bget(path,ms,m){m=m||'spot';const hosts=MKT[m].rest;let err;
  for(let k=0;k<hosts.length;k++){const i=(restI[m]+k)%hosts.length;try{const ac=new AbortController(),to=setTimeout(()=>ac.abort(),ms||8000);const r=await fetch(hosts[i]+path,{signal:ac.signal});clearTimeout(to);
    if(r.ok){restI[m]=i;return await r.json()}err=new Error('http '+r.status)}catch(e){err=e}}throw err}
async function fetchKlines(sym,tf,limit){const m=mktOf(sym);return(await bget(`${MKT[m].kl}?symbol=${pairOf(sym)}&interval=${tf}&limit=${limit||1000}`,10000,m)).map(k=>({t:k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5]}))}
async function tryLive(){try{await bget('/api/v3/time',4000);return true}catch(e){return false}}

function paneWS(P,on){clearTimeout(P.wsTimer);try{if(P.ws){P.ws.onclose=null;P.ws.onmessage=null;P.ws.close()}}catch(e){}P.ws=null;
  if(!on||!P.shown)return;const sym=P.sym,tf=P.tf,hosts=MKT[mktOf(sym)].ws;let got=false;P.wsAt=Date.now();
  try{P.ws=new WebSocket(hosts[P.wsI%hosts.length]+`${pairOf(sym).toLowerCase()}@kline_${tf}`)}catch(e){P.wsI++;P.wsTimer=setTimeout(()=>paneWS(P,true),3000);return}
  P.ws.onmessage=ev=>{if(P.sym!==sym||P.tf!==tf)return;let k;try{k=JSON.parse(ev.data).k}catch(e){return}if(!k)return;got=true;P.wsAt=Date.now();
    P.pushBar({t:k.t,o:+k.o,h:+k.h,l:+k.l,c:+k.c,v:+k.v});S.px[sym]=+k.c;if(P===A())renderHead()};
  P.ws.onclose=()=>{if(!got)P.wsI++;if(P.sym===sym&&P.tf===tf&&P.shown)P.wsTimer=setTimeout(()=>paneWS(P,true),3000)}}
function stopPane(P){P.shown=false;P.loadTok++;paneWS(P,false)}

async function loadPane(P){const tok=++P.loadTok;P.bt=null;P.sel=-1;P.pending=null;P.shown=true;let bars,src;
  if(P.sym==='CSV'){if(!S.csv){P.sym=PANE_DEF[P.idx].sym;savePanes();return loadPane(P)}bars=S.csv.bars;src='csv';paneWS(P,false)}
  else if(isFut(P.sym)){try{bars=await fetchKlines(P.sym,P.tf);if(tok!==P.loadTok)return;S.futOK=true;src='live'}
    catch(e){if(tok!==P.loadTok)return;if(S.futOK!==true)S.futOK=false;toast(`${symLabel(P.sym)} 시세를 불러오지 못해 현물 ${baseOf(P.sym)}/USDT로 표시함`,true);P.sym=baseOf(P.sym);savePanes();if(P===A())refreshUI();return loadPane(P)}}
  else if(S.mode==='live'){try{bars=await fetchKlines(P.sym,P.tf);if(tok!==P.loadTok)return;src='live'}
    catch(e){if(tok!==P.loadTok)return;
      if(P.sym!=='BTC'&&await tryLive()){if(tok!==P.loadTok)return;toast(symLabel(P.sym)+' 캔들을 불러오지 못해 BTC로 이동함');P.sym='BTC';savePanes();if(P===A())refreshUI();return loadPane(P)}
      toast('Binance에서 캔들을 받지 못해 가상 시세로 전환함',true);S.mode='sim';return loadPane(P)}}
  else{if(!S.px[P.sym]||isFut(P.sym)){P.sym='BTC';savePanes()}bars=genBars(P.sym,P.tf,SIMN[P.tf]||1500,S.px[P.sym],Date.now());src='sim';paneWS(P,false)}
  if(tok!==P.loadTok)return;P.src=src;if(src==='live'){S.px[P.sym]=bars[bars.length-1].c;paneWS(P,true)}
  P.setBars(bars);if(P===A())refreshUI()}
async function refreshPane(P){if(!P.shown||P.src!=='live')return;const sym=P.sym,tf=P.tf;
  try{const bars=await fetchKlines(sym,tf);if(P.sym!==sym||P.tf!==tf)return;P.setBars(bars,true);S.px[sym]=bars[bars.length-1].c;P.bt=null;if(P===A())renderBt();paneWS(P,true)}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){visible().forEach(refreshPane);liveTickers();futTickers()}});

/* 관심종목, 열린 차트, 대기 중 알림의 시세(24시간 등락) */
function symsOfInterest(){return[...new Set([...S.watch,...visible().map(p=>p.sym),...S.alerts.filter(a=>!a.done).map(a=>a.sym)])].filter(s=>s!=='CSV')}
function applyTicker(s,t){S.chg[s]=+t.priceChangePercent/100;const live=S.panes.some(p=>p.shown&&p.sym===s&&p.ws&&Date.now()-p.wsAt<10000);if(!live)S.px[s]=+t.lastPrice}
async function liveTickers(){if(S.mode!=='live')return;const sp=symsOfInterest().filter(s=>!isFut(s)&&(!S.uniSet||S.uniSet.has(s)));if(!sp.length)return;
  try{const q=encodeURIComponent(JSON.stringify(sp.slice(0,100).map(pairOf)));(await bget('/api/v3/ticker/24hr?symbols='+q)).forEach(t=>applyTicker(t.symbol.replace(/USDT$/,''),t));afterTick()}catch(e){}}
async function futTickers(){if(S.futOK===false)return;const fs=symsOfInterest().filter(s=>isFut(s)&&(!S.funiSet||S.funiSet.has(s)));if(!fs.length)return;
  await Promise.all(fs.slice(0,30).map(async s=>{try{applyTicker(s,await bget('/fapi/v1/ticker/24hr?symbol='+pairOf(s),8000,'fut'))}catch(e){}}));afterTick()}

/* 종목 목록: 현물은 Binance 24시간 시세 + 업비트 한글명, 선물은 Binance 선물 24시간 시세 (하루 보관) */
async function loadUniverse(){if(S.mode!=='live')return;const c=store.get('uni',null);
  if(c&&c.list&&Date.now()-c.at<864e5){S.uni=c.list;Object.assign(S.kname,c.kn||{})}
  else{try{const now=Date.now(),t=await bget('/api/v3/ticker/24hr?type=MINI',20000);
      const list=t.filter(x=>/USDT$/.test(x.symbol)&&x.symbol.length>4&&+x.count>0&&+x.closeTime>now-2*864e5).map(x=>({s:x.symbol.slice(0,-4),qv:Math.round(+x.quoteVolume)})).sort((a,b)=>b.qv-a.qv);
      let kn={};try{const r=await fetch('https://api.upbit.com/v1/market/all');if(r.ok)(await r.json()).forEach(m=>{const b=m.market.split('-')[1];if(m.korean_name&&(!kn[b]||m.market.startsWith('KRW-')))kn[b]=m.korean_name})}catch(e){}
      S.uni=list;Object.assign(S.kname,kn);store.set('uni',{at:now,list,kn})}catch(e){return}}
  S.uniSet=new Set(S.uni.map(x=>x.s));renderWatch();renderHead();redrawAll();liveTickers()}
async function loadFutUniverse(){const c=store.get('funi',null);
  if(c&&c.list&&Date.now()-c.at<864e5)S.funi=c.list;
  else{try{const now=Date.now(),t=await bget('/fapi/v1/ticker/24hr',20000,'fut');
      S.funi=t.filter(x=>/^[A-Z0-9]+USDT$/.test(x.symbol)&&+x.count>0&&+x.closeTime>now-2*864e5).map(x=>({s:x.symbol.slice(0,-4)+'.P',qv:Math.round(+x.quoteVolume)})).sort((a,b)=>b.qv-a.qv);
      store.set('funi',{at:now,list:S.funi});S.futOK=true}catch(e){if(S.futOK!==true)S.futOK=false;renderSearch();updateSrc();return}}
  S.funiSet=new Set(S.funi.map(x=>x.s));renderSearch();futTickers()}

/* ---------- 가상 시세 (Binance 연결 실패 시) ---------- */
function simTick(){const now=Date.now();SYMS.forEach(x=>{S.px[x.s]*=Math.exp(x.v*Math.sqrt(1/86400)*1.6*gauss(Math.random));S.chg[x.s]=S.px[x.s]/S.ref[x.s]-1});
  visible().forEach(P=>{if(P.src!=='sim'||!P.bars.length)return;const ms=TF[P.tf],px=S.px[P.sym];let last=P.bars[P.bars.length-1];
    while(now>=last.t+ms){const nb={t:last.t+ms,o:last.c,h:last.c,l:last.c,c:last.c,v:0};P.bars.push(nb);if(P.V.off>=P.bars.length-2)P.V.off++;last=nb}
    last.c=px;last.h=Math.max(last.h,px);last.l=Math.min(last.l,px);last.v+=2e8/864e5/px*(.3+Math.random()*1.4);P.dirty()})}
let tickN=0;
function tick(){tickN++;if(S.mode==='wait')return;if(S.mode==='sim')simTick();else if(tickN%5===0){liveTickers();futTickers()}
  if(tickN%5===0)updateSrc();if(tickN%30===3)checkCondAlerts();afterTick()}
function afterTick(){checkAlerts();renderHead();updateWatch()}
function curPx(sym){if(sym==='CSV')return S.csv?S.csv.bars[S.csv.bars.length-1].c:null;if(S.mode==='wait')return null;return S.px[sym]}

/* ---------- 헤더, 주기 버튼 ---------- */
function refreshUI(){renderHead();renderTf();renderWatch();renderBt();updateSrc();if(S.tab==='alert')renderAForm()}
function renderHead(){const P=A(),s=P.sym,px=curPx(s);$('#symBtn').innerHTML=symLabel(s)+(nameOf(s)&&s!=='CSV'?'<small>'+nameOf(s)+'</small>':'');
  $('#px').textContent=fmtP(px);const el=$('#chg');
  if(px==null){el.textContent='';return}
  const c=s==='CSV'?(P.bars.length>1?P.bars[P.bars.length-1].c/P.bars[P.bars.length-2].c-1:0):S.chg[s];
  if(c==null){el.textContent='';$('#px').className='num';return}
  el.textContent=fmtPct(c)+(s==='CSV'?' 전봉 대비':' 24시간');el.className='num '+(c>=0?'up':'down');$('#px').className='num '+(c>=0?'up':'down')}
function renderTf(){const P=A(),row=$('#tfRow');row.innerHTML=Object.keys(TF).map(k=>`<button type="button" class="pill${k===P.tf?' on':''}" data-tf="${k}"${P.sym==='CSV'?' disabled':''}>${TFLABEL[k]}</button>`).join('')+
  `<span class="sep"></span><button type="button" class="pill" id="layBtn" title="화면 분할 바꾸기">${S.layout}화면</button><button type="button" class="pill" id="typeBtn">${S.type==='candle'?'캔들':'라인'}</button><button type="button" class="pill" id="fitBtn">최근으로</button>`;
  $$('#tfRow [data-tf]').forEach(b=>b.onclick=()=>{const P=A();P.tf=b.dataset.tf;savePanes();renderTf();loadPane(P)});
  $('#layBtn').onclick=()=>setLayout(S.layout===1?2:S.layout===2?4:1);
  $('#typeBtn').onclick=()=>setType(S.type==='candle'?'line':'candle');$('#fitBtn').onclick=()=>{A().resetView();A().req()}}
function setType(t){S.type=t;store.set('type',t);renderTf();renderSeg();redrawAll()}
function updateSrc(){const P=A(),el=$('#src'),fut=isFut(P.sym),csv=P.sym==='CSV';let t,live=false,note;
  if(csv){t='불러온 파일';note='불러온 CSV 파일의 캔들을 표시 중임.'}
  else if(S.mode==='wait'){t='Binance 연결 중';note='Binance에 연결하는 중임.'}
  else if(P.src==='sim'){t='가상 시세';note='Binance에 연결하지 못해 연습용 가상 시세를 표시 중이며 실제 시장 가격이 아님. 네트워크를 확인한 뒤 새로고침하거나 CSV 파일을 불러오면 됨.'}
  else{const stale=!P.ws||Date.now()-P.wsAt>15000;live=!stale;t=(fut?'Binance 선물':'Binance')+(stale?' 재연결 중':' 실시간');
    note='Binance 공개 시세(현물은 USDT 마켓, 선물은 USDT 무기한)에 실시간 연결되어 있음. 앱을 다른 화면으로 넘겼다가 돌아오면 최신 캔들로 다시 불러옴.'}
  if(S.futOK===false)note+=' 선물 시세 서버(fapi.binance.com)에는 연결하지 못해 선물 종목은 쓸 수 없음.';
  el.textContent=t;el.classList.toggle('live',live);$('#srcNote').textContent=note}

/* ---------- 패널 ---------- */
const TABNAME={watch:'관심종목',ind:'지표',alert:'알림',bt:'백테스트',set:'설정'};
const wide=()=>window.matchMedia('(min-width:900px)').matches;
function openTab(t){if(!wide()&&S.tab===t&&$('#panel').classList.contains('open')){closePanel();return}S.tab=t;$('#panel').classList.add('open');$('#pTitle').textContent=TABNAME[t];
  $$('#tabs button').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));$$('.sec').forEach(s=>s.classList.toggle('on',s.id==='sec-'+t));
  if(t==='alert'){renderAForm();renderAlerts()}if(t==='bt')renderBt()}
function closePanel(){$('#panel').classList.remove('open');$$('#tabs button').forEach(b=>b.classList.remove('on'))}
$$('#tabs button').forEach(b=>b.onclick=()=>openTab(b.dataset.tab));$('#pClose').onclick=closePanel;$('#symBtn').onclick=()=>openTab('watch');
function setSym(s){const P=A();P.sym=s;savePanes();renderTf();renderWatch();loadPane(P);if(!wide())closePanel()}

/* 관심종목과 검색 */
function watchList(){return S.csv?[...S.watch,'CSV']:S.watch}
const domId=s=>s.replace(/\./g,'_');
function renderWatch(){const cur=A().sym;$('#wlist').innerHTML=watchList().map(s=>`<div class="wrow${s===cur?' on':''}" data-s="${s}" role="button" tabindex="0"><span class="s">${symLabel(s)}<small>${nameOf(s)||'&nbsp;'}</small></span><span class="num" id="wp-${domId(s)}"></span><span class="num" id="wc-${domId(s)}"></span><span class="x" data-x="${s}" title="목록에서 제거">×</span></div>`).join('')||'<p class="note">관심종목이 없음. 위에서 검색해 추가하세요.</p>';
  $$('#wlist .wrow').forEach(r=>{const go=e=>{const x=e.target.dataset.x;if(x){if(x==='CSV'){S.csv=null;S.panes.forEach(p=>{if(p.sym==='CSV'){p.sym=PANE_DEF[p.idx].sym;if(p.shown)loadPane(p)}});savePanes()}else{S.watch=S.watch.filter(v=>v!==x);store.set('watch',S.watch)}renderWatch()}else setSym(r.dataset.s)};r.onclick=go;r.onkeydown=e=>{if(e.key==='Enter')go(e)}});
  renderSearch();updateWatch()}
function updateWatch(){watchList().forEach(s=>{const a=document.getElementById('wp-'+domId(s)),b=document.getElementById('wc-'+domId(s));if(!a)return;a.textContent=fmtP(curPx(s));
  if(s==='CSV'||S.chg[s]==null||curPx(s)==null){b.textContent='';return}const c=S.chg[s];b.textContent=fmtPct(c);b.className='num '+(c>=0?'up':'down')})}
function universe(){if(S.mkt==='fut')return S.funi||[];return S.mode==='live'&&S.uni?S.uni:SYMS.map(x=>({s:x.s,qv:0}))}
function searchSyms(q){const list=universe();q=q.trim();if(!q)return{title:'',items:[]};
  const Q=q.toUpperCase().replace(/(\.P|PERP)$/,'').replace(/[\/\-]?USDT$/,'');const hits=[];
  list.forEach((x,i)=>{const b=baseOf(x.s),kn=(S.kname[b]||'').toUpperCase();let r=-1;if(b===Q)r=0;else if(b.startsWith(Q)||(kn&&kn.startsWith(Q)))r=1;else if(b.includes(Q)||(kn&&kn.includes(Q)))r=2;if(r>=0)hits.push([r,i,x])});
  hits.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);return{title:hits.length?'검색 결과':'"'+q+'"에 해당하는 '+(S.mkt==='fut'?'선물':'USDT')+' 종목이 없음',items:hits.slice(0,30).map(h=>h[2])}}
function searchNote(){if(S.mkt==='fut'){if(S.futOK===false)return'선물 시세 서버(fapi.binance.com)에 연결하지 못해 선물 종목을 불러올 수 없음.';if(!S.funi)return'선물 종목 목록을 불러오는 중임.';return'Binance USDT 무기한 선물 '+S.funi.length+'개 종목에서 검색함. 기호나 한글 이름 일부만 입력해도 됨.'}
  return S.mode==='live'&&S.uni?'Binance USDT 마켓 '+S.uni.length+'개 종목에서 검색함. 기호나 한글 이름 일부만 입력해도 됨.':'가상 시세에서는 기본 10개 종목만 검색됨.'}
function renderSearch(){const r=searchSyms($('#wSearch').value);$$('#mSeg button').forEach(b=>b.classList.toggle('on',b.dataset.v===S.mkt));
  $('#wRes').innerHTML=(r.title?`<div class="ihead">${r.title}</div>`:`<p class="note">${searchNote()}</p>`)+r.items.map(x=>{const has=S.watch.includes(x.s);return`<div class="srow"><button type="button" class="s" data-v="${x.s}">${symLabel(x.s)}<small>${nameOf(x.s)||'&nbsp;'}</small></button><button type="button" class="add" data-a="${x.s}"${has?' disabled':''}>${has?'추가됨':'추가'}</button></div>`}).join('');
  $$('#wRes [data-v]').forEach(b=>b.onclick=()=>setSym(b.dataset.v));
  $$('#wRes [data-a]').forEach(b=>b.onclick=()=>{const v=b.dataset.a;if(!S.watch.includes(v)){S.watch.push(v);store.set('watch',S.watch);renderWatch();isFut(v)?futTickers():liveTickers()}})}
$('#wSearch').addEventListener('input',renderSearch);
$$('#mSeg button').forEach(b=>b.onclick=()=>{S.mkt=b.dataset.v;renderSearch();$('#wSearch').focus()});

/* 지표 */
const PNAME={n:'기간',k:'배수',f:'단기',s:'장기',g:'시그널'};
function renderInd(){$('#ilist').innerHTML=IND_META.map(([k,name,col,ps])=>`<div class="irow"><input type="checkbox" id="ic-${k}"${S.ind[k].on?' checked':''}><label for="ic-${k}"><span class="dot" style="background:${col}"></span>${name}</label><span class="ps">${ps.map(p=>`<input type="number" id="ip-${k}-${p}" value="${S.ind[k][p]}" min="1" step="${p==='k'?'0.1':'1'}" title="${PNAME[p]}" aria-label="${name} ${PNAME[p]}" inputmode="decimal">`).join('')}</span></div>`).join('');
  IND_META.forEach(([k,,,ps])=>{$('#ic-'+k).onchange=e=>{S.ind[k].on=e.target.checked;saveInd()};ps.forEach(p=>{$('#ip-'+k+'-'+p).onchange=e=>{const v=parseFloat(e.target.value);if(v>0){S.ind[k][p]=p==='k'?v:Math.max(1,Math.round(v));saveInd()}}})})}
function saveInd(){store.set('ind',S.ind);store.set('mas',S.mas);redrawAll(true)}
function renderMas(){$('#mlist').innerHTML=S.mas.map((m,j)=>`<div class="mrow"><input type="checkbox" id="mc-${j}"${m.on?' checked':''} aria-label="${m.t==='ema'?'지수':'단순'} 이동평균 ${m.n} 표시"><span class="dot" style="background:${m.c}"></span>
    <select id="mt-${j}" aria-label="이동평균 ${j+1} 종류"><option value="sma"${m.t==='sma'?' selected':''}>단순 이동평균</option><option value="ema"${m.t==='ema'?' selected':''}>지수 이동평균</option></select>
    <input type="number" id="mn-${j}" value="${m.n}" min="1" max="1000" step="1" inputmode="numeric" aria-label="이동평균 ${j+1} 기간"><button type="button" class="xbtn" data-j="${j}" aria-label="이동평균 ${m.n} 삭제">×</button></div>`).join('')||'<p class="note">이동평균이 없음.</p>';
  S.mas.forEach((m,j)=>{$('#mc-'+j).onchange=e=>{m.on=e.target.checked;saveInd()};$('#mt-'+j).onchange=e=>{m.t=e.target.value;saveInd()};
    $('#mn-'+j).onchange=e=>{const v=Math.round(parseFloat(e.target.value));if(v>=1&&v<=1000){m.n=v;saveInd()}else{e.target.value=m.n;toast('기간은 1에서 1000 사이로 입력하세요')}}});
  $$('#mlist .xbtn').forEach(b=>b.onclick=()=>{S.mas.splice(+b.dataset.j,1);saveInd();renderMas()});
  $('#maAdd').disabled=S.mas.length>=MA_MAX;$('#maAdd').textContent=S.mas.length>=MA_MAX?'이동평균은 최대 '+MA_MAX+'개':'이동평균 추가'}
$('#maAdd').onclick=()=>{if(S.mas.length>=MA_MAX)return;const used=S.mas.map(m=>m.n),n=MA_SUG.find(x=>!used.includes(x))||Math.max(...used,0)+10;
  const c=MA_COL.find(x=>!S.mas.some(m=>m.c===x))||MA_COL[S.mas.length%MA_COL.length];S.mas.push({n,t:'sma',on:true,c});S.mas.sort((a,b)=>a.n-b.n);saveInd();renderMas()};

/* ---------- 알림: 가격 돌파, RSI 기준 도달, 거래량 급증 (페이지가 열려 있을 때) ---------- */
const A_NOTE={price:'입력한 가격이 현재가보다 높으면 상향 돌파, 낮으면 하향 돌파 시 알림.',
  rsi:'선택한 주기의 진행 중인 봉 기준 RSI가 기준값에 도달하면 알림. 등록할 때 이미 도달해 있으면, 한 번 벗어났다가 다시 도달할 때 알림.',
  vol:'선택한 주기의 진행 중인 봉 거래량이 직전 봉들 평균의 지정 배수 이상이 되면 알림. 봉 초반에는 거래량이 적게 잡히므로 큰 배수일수록 늦게 울림.'};
const tfOpts=sel=>Object.keys(TF).map(k=>`<option value="${k}"${k===sel?' selected':''}>${TFLABEL[k]}봉</option>`).join('');
function renderAForm(){const P=A(),s=P.sym;$('#aLabel').textContent=symLabel(s)+' 알림';$$('#aType button').forEach(b=>b.classList.toggle('on',b.dataset.v===S.aType));
  const tf=P.sym==='CSV'?'1h':P.tf,f=$('#aForm');
  if(S.aType==='price'){const cp=curPx(s);f.innerHTML=`<label class="fld" for="aPrice">알림 가격<input type="number" id="aPrice" step="any" inputmode="decimal" value="${cp==null?'':+cp.toPrecision(6)}"></label>`}
  else if(S.aType==='rsi')f.innerHTML=`<label class="fld" for="aTf">주기<select id="aTf">${tfOpts(tf)}</select></label>
    <label class="fld" for="aOp">조건<select id="aOp"><option value="ge">이상 (과매수)</option><option value="le">이하 (과매도)</option></select></label>
    <label class="fld" for="aVal">기준값<input type="number" id="aVal" value="70" min="1" max="99" step="any" inputmode="decimal"></label>
    <label class="fld" for="aN">RSI 기간<input type="number" id="aN" value="${S.ind.rsi.n||14}" min="2" max="100" step="1" inputmode="numeric"></label>`;
  else f.innerHTML=`<label class="fld" for="aTf">주기<select id="aTf">${tfOpts(tf)}</select></label>
    <label class="fld" for="aK">평균 대비 배수<input type="number" id="aK" value="3" min="1.1" step="any" inputmode="decimal"></label>
    <label class="fld" for="aLen">평균 낼 직전 봉 수<input type="number" id="aLen" value="20" min="2" max="500" step="1" inputmode="numeric"></label>`;
  if(S.aType==='rsi')$('#aOp').onchange=e=>{const v=$('#aVal');if(e.target.value==='le'&&v.value==='70')v.value='30';if(e.target.value==='ge'&&v.value==='30')v.value='70'};
  $('#aNote').textContent=A_NOTE[S.aType]+' 이 페이지가 열려 있는 동안에만 작동하며, 화면 상단에 표시됨.'}
$$('#aType button').forEach(b=>b.onclick=()=>{S.aType=b.dataset.v;renderAForm()});
function alertText(a){const L=symLabel(a.sym);
  if(a.type==='rsi')return{t:`${L} RSI(${a.n}) ${a.v} ${a.op==='ge'?'이상':'이하'}`,d:`${TFLABEL[a.tf]}봉`+(a.last!=null?`, 현재 ${a.last.toFixed(1)}`:'')};
  if(a.type==='vol')return{t:`${L} 거래량 ${a.k}배 이상`,d:`${TFLABEL[a.tf]}봉, 직전 ${a.len}봉 평균 대비`+(a.last!=null?`, 현재 ${a.last.toFixed(2)}배`:'')};
  return{t:`${L} ${fmtP(a.p)}`,d:a.dir==='up'?'상향 돌파 시':'하향 돌파 시'}}
function renderAlerts(){const el=$('#alist');if(!S.alerts.length){el.innerHTML='<p class="note">등록된 알림이 없음.</p>';return}
  el.innerHTML=S.alerts.map((a,i)=>{const x=alertText(a);return`<div class="arow"><span><b>${x.t}</b><small>${x.d}${a.done?', '+new Date(a.done).toLocaleTimeString('ko-KR')+' 도달':''}</small></span><span class="chip${a.done?' hit':''}">${a.done?'도달':'대기'}</span><button type="button" class="xbtn" data-i="${i}" aria-label="알림 삭제">×</button></div>`}).join('');
  $$('#alist .xbtn').forEach(b=>b.onclick=()=>{S.alerts.splice(+b.dataset.i,1);store.set('alerts',S.alerts);renderAlerts();redrawAll()})}
function saveAlerts(){store.set('alerts',S.alerts);renderAlerts();redrawAll()}
/* 조건 알림 계산용 캔들: 같은 종목, 주기를 띄운 칸이 있으면 그 캔들, 없으면 새로 받음 */
async function barsFor(sym,tf){const P=visible().find(p=>p.sym===sym&&p.tf===tf&&p.src==='live'&&p.bars.length>50);if(P)return P.bars;return fetchKlines(sym,tf,300)}
$('#aAdd').onclick=async()=>{const P=A(),sym=P.sym;
  if(sym==='CSV'){toast('불러온 파일은 시세가 움직이지 않아 알림을 걸 수 없음');return}
  if(S.aType==='price'){const p=parseFloat($('#aPrice').value),cur=curPx(sym);if(cur==null){toast('시세를 불러온 뒤 다시 시도하세요');return}if(!(p>0)){toast('알림 가격을 입력하세요');return}
    if(p===cur){toast('현재가와 다른 가격을 입력하세요');return}S.alerts.unshift({id:Date.now(),type:'price',sym,p,dir:p>cur?'up':'down',done:null});saveAlerts();return}
  if(P.src!=='live'){toast('조건 알림은 Binance 실시간 시세에서만 쓸 수 있음');return}
  const tf=$('#aTf').value;let a;
  if(S.aType==='rsi'){const v=parseFloat($('#aVal').value),n=Math.round(parseFloat($('#aN').value));if(!(v>0&&v<100)){toast('RSI 기준값은 0과 100 사이로 입력하세요');return}if(!(n>=2&&n<=100)){toast('RSI 기간은 2에서 100 사이로 입력하세요');return}
    a={id:Date.now(),type:'rsi',sym,tf,op:$('#aOp').value,v,n,done:null}}
  else{const k=parseFloat($('#aK').value),len=Math.round(parseFloat($('#aLen').value));if(!(k>1)){toast('배수는 1보다 크게 입력하세요');return}if(!(len>=2&&len<=500)){toast('직전 봉 수는 2에서 500 사이로 입력하세요');return}
    a={id:Date.now(),type:'vol',sym,tf,k,len,done:null}}
  let res={val:null,hit:false};try{res=evalAlert(a,await barsFor(sym,tf))}catch(e){}
  a.last=res.val;a.armed=!res.hit;S.alerts.unshift(a);saveAlerts();
  if(res.val==null)toast('알림을 등록했음. 현재 값은 다음 확인(약 30초 간격) 때 표시됨');
  else if(res.hit)toast(`이미 조건을 충족한 상태(현재 ${a.type==='rsi'?res.val.toFixed(1):res.val.toFixed(2)+'배'})라, 한 번 벗어났다가 다시 충족될 때 알림`,true)};
function checkAlerts(){let ch=false;S.alerts.forEach(a=>{if(a.done||a.type!=='price')return;const px=S.px[a.sym];if(px==null||S.mode==='wait')return;
  if((a.dir==='up'&&px>=a.p)||(a.dir==='down'&&px<=a.p)){a.done=Date.now();ch=true;toast(`${symLabel(a.sym)} ${fmtP(a.p)} ${a.dir==='up'?'상향':'하향'} 돌파 (현재 ${fmtP(px)})`,true)}});if(ch)saveAlerts()}
let condBusy=false;
async function checkCondAlerts(){if(condBusy||S.mode!=='live')return;const list=S.alerts.filter(a=>!a.done&&a.type!=='price'&&!(isFut(a.sym)&&S.futOK===false));if(!list.length)return;condBusy=true;
  try{const groups={};list.forEach(a=>(groups[a.sym+'|'+a.tf]=groups[a.sym+'|'+a.tf]||[]).push(a));let ch=false;
    for(const key in groups){const[sym,tf]=key.split('|');let bars;try{bars=await barsFor(sym,tf)}catch(e){continue}
      groups[key].forEach(a=>{const res=evalAlert(a,bars);ch=true;if(stepAlert(a,res)){a.done=Date.now();
        toast(a.type==='rsi'?`${symLabel(sym)} ${TFLABEL[tf]}봉 RSI(${a.n}) ${res.val.toFixed(1)}, 기준 ${a.v} ${a.op==='ge'?'이상':'이하'} 도달`:`${symLabel(sym)} ${TFLABEL[tf]}봉 거래량이 직전 ${a.len}봉 평균의 ${res.val.toFixed(1)}배`,true)}})}
    if(ch){store.set('alerts',S.alerts);if(S.tab==='alert')renderAlerts()}}finally{condBusy=false}}

/* ---------- 백테스트 (선택된 칸 기준) ---------- */
const BT_P={ma:[['fast','단기 기간',20],['slow','장기 기간',60]],rsi:[['n','기간',14],['lo','매수 기준',30],['hi','매도 기준',70]],bb:[['n','기간',20],['k','배수',2]],macd:[['f','단기',12],['s','장기',26],['g','시그널',9]]};
const BT_DESC={ma:'단기선이 장기선 위에 있는 동안 보유.',rsi:'RSI가 매수 기준 아래로 내려가면 매수, 매도 기준 위로 올라가면 매도.',bb:'종가가 하단 밴드 아래로 내려가면 매수, 중심선 위로 올라오면 매도.',macd:'MACD가 시그널 위에 있는 동안 보유.'};
function renderBtParams(){const st=$('#bStrat').value;$('#bParams').innerHTML=BT_P[st].map(([k,l,v])=>`<label class="fld" for="bp-${k}">${l}<input type="number" id="bp-${k}" value="${v}" step="any" inputmode="decimal"></label>`).join('')}
$('#bStrat').onchange=()=>{renderBtParams();A().bt=null;renderBt();A().req()};
function renderBt(){const P=A(),ms=P.tfMs();$('#bScope').textContent=`${symLabel(P.sym)} ${P.sym==='CSV'?'':TFLABEL[P.tf]+'봉'} ${P.bars.length.toLocaleString()}개 기준`;const out=$('#bOut'),r=P.bt;
  if(!r){out.innerHTML=`<p class="note">${BT_DESC[$('#bStrat').value]} 신호는 봉 마감 기준으로 판단하고 다음 봉 시가에 체결하는 것으로 계산함. 매수만 하는 현물 방식이며 선물 종목도 레버리지와 펀딩비 없이 계산함.</p>`;return}
  const c=v=>v>=0?'up':'down';
  out.innerHTML=`<div class="stats"><div><small>전략 수익률</small><b class="${c(r.total)}">${fmtPct(r.total)}</b></div><div><small>단순 보유 수익률</small><b class="${c(r.bhRet)}">${fmtPct(r.bhRet)}</b></div>
   <div><small>최대 낙폭</small><b>-${(r.mdd*100).toFixed(2)}%</b></div><div><small>매매 횟수</small><b>${r.trades.length}회${r.open?' (보유 중 1)':''}</b></div>
   <div><small>승률</small><b>${r.win==null?'-':(r.win*100).toFixed(1)+'%'}</b></div><div><small>손익비 (총이익/총손실)</small><b>${r.pf==null?'-':r.pf===Infinity?'손실 없음':r.pf.toFixed(2)}</b></div></div>
   <canvas id="eq"></canvas><p class="note"><span class="dot" style="background:var(--accent)"></span>전략 자산  <span class="dot" style="background:var(--muted)"></span>단순 보유. 차트의 삼각형은 매수(아래)와 매도(위) 시점. 과거 성과이며 미래 수익을 보장하지 않음.</p>
   <div>${r.trades.slice(-30).reverse().map(t=>`<div class="trow"><span class="num">${fmtFull(P.bars[t.ei].t,ms)} → ${fmtFull(P.bars[t.xi].t,ms)}<br><small>${fmtP(t.ep)} → ${fmtP(t.xp)}</small></span><span class="num ${c(t.ret)}">${fmtPct(t.ret)}</span></div>`).join('')}</div>`;
  drawEq(r)}
function drawEq(r){const el=$('#eq');if(!el)return;const w=el.clientWidth||300,h=130,d=window.devicePixelRatio||1;el.width=w*d;el.height=h*d;const x=el.getContext('2d');x.scale(d,d);
  const n=r.eq.length;let lo=Infinity,hi=-Infinity;for(let i=0;i<n;i++){lo=Math.min(lo,r.eq[i],r.bh[i]);hi=Math.max(hi,r.eq[i],r.bh[i])}if(hi===lo)hi=lo+1;
  const X=i=>i/(n-1)*(w-62),Y=v=>8+(hi-v)/(hi-lo)*(h-16);x.font='10px '+NUMF;x.fillStyle=C.muted;x.textBaseline='middle';
  [hi,(hi+lo)/2,lo].forEach(v=>{x.strokeStyle=C.line;x.beginPath();x.moveTo(0,Y(v));x.lineTo(w-62,Y(v));x.stroke();x.fillText(Math.round(v).toLocaleString(),w-58,Y(v))});
  const ln=(a,col,lw)=>{x.beginPath();for(let i=0;i<n;i++)i?x.lineTo(X(i),Y(a[i])):x.moveTo(X(i),Y(a[i]));x.strokeStyle=col;x.lineWidth=lw;x.stroke()};ln(r.bh,C.muted,1);ln(r.eq,C.accent,1.8);
  x.fillStyle=C.accent;x.beginPath();x.arc(X(n-1),Y(r.eq[n-1]),3,0,7);x.fill()}
$('#bRun').onclick=()=>{const P=A(),st=$('#bStrat').value,p={};for(const[k,l]of BT_P[st]){const v=parseFloat($('#bp-'+k).value);if(!(v>0)){toast(l+' 값을 확인하세요');return}p[k]=k==='k'?v:Math.round(v)}
  if(st==='ma'&&p.fast>=p.slow){toast('단기 기간은 장기 기간보다 작아야 함');return}if(st==='macd'&&p.f>=p.s){toast('단기는 장기보다 작아야 함');return}if(st==='rsi'&&p.lo>=p.hi){toast('매수 기준은 매도 기준보다 낮아야 함');return}
  const cap=parseFloat($('#bCap').value),fee=parseFloat($('#bFee').value);if(!(cap>0)||!(fee>=0)){toast('초기 자금과 수수료를 확인하세요');return}
  if(P.bars.length<10){toast('캔들을 불러온 뒤 다시 실행하세요');return}
  P.bt=backtest(P.bars,st,p,fee,cap);renderBt();P.req()};

/* ---------- 설정 ---------- */
function renderSeg(){$$('#segColor button').forEach(b=>b.classList.toggle('on',(b.dataset.v==='kr')===S.kr));$$('#segType button').forEach(b=>b.classList.toggle('on',b.dataset.v===S.type));
  $$('#segLayout button').forEach(b=>b.classList.toggle('on',+b.dataset.v===S.layout));const lb=$('#layBtn');if(lb)lb.textContent=S.layout+'화면'}
$$('#segColor button').forEach(b=>b.onclick=()=>{S.kr=b.dataset.v==='kr';store.set('kr',S.kr);applyColorMode();renderSeg();redrawAll()});
$$('#segType button').forEach(b=>b.onclick=()=>setType(b.dataset.v));
$$('#segLayout button').forEach(b=>b.onclick=()=>setLayout(+b.dataset.v));
$('#clrDraw').onclick=()=>{S.draws[A().sym]=[];A().sel=-1;saveDraws();toast(symLabel(A().sym)+' 도형을 모두 지웠음')};
$('#csvFile').onchange=e=>{const f=e.target.files[0];if(!f)return;const rd=new FileReader();rd.onload=()=>{try{const r=parseCSV(String(rd.result));S.csv={name:f.name.replace(/\.[^.]+$/,'').slice(0,18),bars:r.bars,ms:r.ms};toast(r.bars.length.toLocaleString()+'개 봉을 불러왔음');setSym('CSV')}catch(err){toast('파일을 읽지 못함: '+err.message)}};rd.onerror=()=>toast('파일을 읽지 못함');rd.readAsText(f);e.target.value=''};

/* ---------- 시작 ---------- */
applyColorMode();
for(let i=0;i<4;i++){const P=Pane(i,paneCfg[i]);S.panes.push(P);$('#charts').appendChild(P.el)}
const ro=new ResizeObserver(es=>es.forEach(en=>{const P=S.panes.find(p=>p.el===en.target);if(P)P.resize()}));S.panes.forEach(p=>ro.observe(p.el));
setLayout(S.layout,true);renderInd();renderMas();renderAlerts();renderBtParams();renderSeg();
if(wide())openTab('watch');
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{readColors();redrawAll()});
new MutationObserver(()=>{readColors();redrawAll()}).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>redrawAll());
setInterval(tick,1000);
tryLive().then(async ok=>{S.mode=ok?'live':'sim';if(ok)await liveTickers();else toast('Binance에 연결하지 못해 가상 시세를 표시함',true);
  visible().forEach(loadPane);loadUniverse();loadFutUniverse()});

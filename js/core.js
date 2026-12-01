/* core.js: 화면과 무관한 계산 모듈 (지표, 백테스트, 조건 알림, CSV, 표시 형식)
   브라우저에서는 전역 함수로, Node에서는 module.exports로 사용함 */

var TF={'1m':6e4,'5m':3e5,'15m':9e5,'1h':36e5,'4h':144e5,'1d':864e5,'1w':6048e5,'1M':26298e5};
var TFLABEL={'1m':'1분','5m':'5분','15m':'15분','1h':'1시간','4h':'4시간','1d':'1일','1w':'1주','1M':'1달'};
var SIMN={'1w':500,'1M':150};
var SYMS=[
 {s:'BTC',n:'비트코인',p:95000,v:.028},{s:'ETH',n:'이더리움',p:3300,v:.036},{s:'XRP',n:'리플',p:2.2,v:.045},
 {s:'SOL',n:'솔라나',p:180,v:.048},{s:'BNB',n:'비앤비',p:650,v:.03},{s:'DOGE',n:'도지코인',p:.21,v:.055},
 {s:'ADA',n:'에이다',p:.75,v:.05},{s:'AVAX',n:'아발란체',p:32,v:.052},{s:'LINK',n:'체인링크',p:17,v:.05},{s:'SUI',n:'수이',p:3.1,v:.06}];

/* ---------- 종목 키: 현물 'BTC', USDT 무기한 선물 'BTC.P' ---------- */
function isFut(s){return /\.P$/.test(s)}
function baseOf(s){return String(s).replace(/\.P$/,'')}
function pairOf(s){return baseOf(s)+'USDT'}
function validSym(s){return s==='CSV'||/^[A-Z0-9]{1,24}(\.P)?$/.test(s)}

/* ---------- 가상 시세 (Binance 연결 실패 시) ---------- */
function hash(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let a=seed>>>0;return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function gauss(r){let u=0;while(!u)u=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r())}
function genBars(sym,tf,n,endPrice,now){
  const info=SYMS.find(x=>x.s===sym)||{v:.04};const ms=TF[tf];const r=rng(hash(sym+tf));
  const sig=info.v*Math.sqrt(ms/864e5);const rets=new Array(n);let m=1,drift=0;
  for(let i=0;i<n;i++){if(i%90===0)drift=(r()-.5)*sig*.25;m=.94*m+.06*(.4+r()*1.6);if(r()<.01)m*=2.2;m=Math.min(m,3.5);rets[i]=drift+sig*m*gauss(r)}
  const cl=new Array(n);let c=endPrice;cl[n-1]=c;for(let i=n-1;i>0;i--){c=c/Math.exp(rets[i]);cl[i-1]=c}
  const last=Math.floor(now/ms)*ms;const q=2e8*(ms/864e5)/endPrice;const bars=[];
  for(let i=0;i<n;i++){const o=i?cl[i-1]:cl[0]/Math.exp(rets[0]);const cc=cl[i];
    const h=Math.max(o,cc)*Math.exp(Math.abs(gauss(r))*sig*.35),l=Math.min(o,cc)*Math.exp(-Math.abs(gauss(r))*sig*.35);
    bars.push({t:last-(n-1-i)*ms,o,h,l,c:cc,v:q*(.5+r())*(1+3*Math.abs(rets[i])/sig)})}
  return bars}

/* ---------- 지표 ---------- */
function sma(a,n){const o=new Array(a.length).fill(null);let s=0;for(let i=0;i<a.length;i++){s+=a[i];if(i>=n)s-=a[i-n];if(i>=n-1)o[i]=s/n}return o}
function ema(a,n){const o=new Array(a.length).fill(null);if(a.length<n)return o;let s=0;for(let i=0;i<n;i++)s+=a[i];let e=s/n;o[n-1]=e;const k=2/(n+1);for(let i=n;i<a.length;i++){e=a[i]*k+e*(1-k);o[i]=e}return o}
function rsi(a,n){const o=new Array(a.length).fill(null);if(a.length<=n)return o;let g=0,l=0;
  for(let i=1;i<=n;i++){const d=a[i]-a[i-1];if(d>0)g+=d;else l-=d}g/=n;l/=n;o[n]=l===0?100:100-100/(1+g/l);
  for(let i=n+1;i<a.length;i++){const d=a[i]-a[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;o[i]=l===0?100:100-100/(1+g/l)}return o}
function boll(a,n,k){const m=sma(a,n),u=new Array(a.length).fill(null),l=new Array(a.length).fill(null);
  for(let i=n-1;i<a.length;i++){let s=0;for(let j=i-n+1;j<=i;j++)s+=(a[j]-m[i])**2;const sd=Math.sqrt(s/n);u[i]=m[i]+k*sd;l[i]=m[i]-k*sd}return{m,u,l}}
function macd(a,f,s,g){const ef=ema(a,f),es=ema(a,s),m=new Array(a.length).fill(null);let st=-1;
  for(let i=0;i<a.length;i++)if(ef[i]!=null&&es[i]!=null){m[i]=ef[i]-es[i];if(st<0)st=i}
  const sg=new Array(a.length).fill(null),h=new Array(a.length).fill(null);
  if(st>=0){const e=ema(m.slice(st),g);for(let i=0;i<e.length;i++)if(e[i]!=null){sg[st+i]=e[i];h[st+i]=m[st+i]-e[i]}}
  return{m,s:sg,h}}

/* ---------- 백테스트: 봉 마감 신호, 다음 봉 시가 체결, 매수만 ---------- */
function backtest(bars,st,p,feePct,cap){
  const c=bars.map(b=>b.c),n=bars.length,want=new Array(n).fill(null);
  if(st==='ma'){const f=sma(c,p.fast),s=sma(c,p.slow);for(let i=0;i<n;i++)if(f[i]!=null&&s[i]!=null)want[i]=f[i]>s[i]?1:0}
  else if(st==='macd'){const k=macd(c,p.f,p.s,p.g);for(let i=0;i<n;i++)if(k.s[i]!=null)want[i]=k.m[i]>k.s[i]?1:0}
  else if(st==='rsi'){const r=rsi(c,p.n);let pos=0;for(let i=0;i<n;i++){if(r[i]==null)continue;if(!pos&&r[i]<p.lo)pos=1;else if(pos&&r[i]>p.hi)pos=0;want[i]=pos}}
  else if(st==='bb'){const b=boll(c,p.n,p.k);let pos=0;for(let i=0;i<n;i++){if(b.m[i]==null)continue;if(!pos&&c[i]<b.l[i])pos=1;else if(pos&&c[i]>b.m[i])pos=0;want[i]=pos}}
  const fee=feePct/100;let cash=cap,qty=0,entry=null,start=-1,bh0=null;const eq=new Array(n),bh=new Array(n),trades=[];
  for(let i=0;i<n;i++){const w=i>0?want[i-1]:null,o=bars[i].o;
    if(w!=null&&start<0){start=i;bh0=o}
    if(w===1&&qty===0){qty=cash*(1-fee)/o;entry={i,price:o,cost:cash};cash=0}
    else if(w===0&&qty>0){cash=qty*o*(1-fee);trades.push({ei:entry.i,xi:i,ep:entry.price,xp:o,ret:cash/entry.cost-1,pnl:cash-entry.cost});qty=0;entry=null}
    eq[i]=cash+qty*bars[i].c;bh[i]=bh0==null?cap:cap*bars[i].c/bh0}
  let peak=-Infinity,mdd=0;for(let i=0;i<n;i++){peak=Math.max(peak,eq[i]);mdd=Math.max(mdd,1-eq[i]/peak)}
  let gw=0,gl=0,wins=0;trades.forEach(t=>{if(t.pnl>0){gw+=t.pnl;wins++}else gl-=t.pnl});
  return{eq,bh,trades,open:entry,start,total:n?eq[n-1]/cap-1:0,bhRet:n?bh[n-1]/cap-1:0,mdd,
    win:trades.length?wins/trades.length:null,pf:gl>0?gw/gl:(gw>0?Infinity:null)}}

/* ---------- 조건 알림 ----------
   rsi: 마지막(진행 중) 봉의 RSI(n)가 기준값 이상(ge) 또는 이하(le)
   vol: 마지막 봉 거래량이 직전 len개 봉 평균의 k배 이상
   반환: {val: 현재 값, hit: 조건 충족 여부} */
function evalAlert(a,bars){
  const n=bars?bars.length:0;
  if(a.type==='rsi'){if(n<=a.n)return{val:null,hit:false};const r=rsi(bars.map(b=>b.c),a.n),v=r[n-1];
    return{val:v,hit:v!=null&&(a.op==='ge'?v>=a.v:v<=a.v)}}
  if(a.type==='vol'){if(n<a.len+1)return{val:null,hit:false};let s=0;for(let i=n-1-a.len;i<n-1;i++)s+=bars[i].v;const avg=s/a.len,ratio=avg>0?bars[n-1].v/avg:0;
    return{val:ratio,hit:ratio>=a.k}}
  return{val:null,hit:false}}
/* 조건이 거짓에서 참으로 바뀔 때만 울림(이미 충족된 상태로 등록하면 한 번 풀렸다가 다시 충족될 때 울림) */
function stepAlert(a,res){if(res.val==null)return false;a.last=res.val;if(!res.hit){a.armed=true;return false}if(a.armed){a.armed=false;return true}return false}

/* ---------- CSV ---------- */
function splitCSV(line,d){const out=[];let cur='',q=false;for(const ch of line){if(ch==='"')q=!q;else if(ch===d&&!q){out.push(cur);cur=''}else cur+=ch}out.push(cur);return out.map(x=>x.trim())}
function parseTime(x){if(/^\d+(\.\d+)?$/.test(x)){const v=+x;return v<1e11?v*1000:v}
  let s=x.replace(/^(\d{4})[.\/](\d{1,2})[.\/](\d{1,2})/,(m,y,mo,d)=>y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0'));
  if(/^\d{8}$/.test(s))s=s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6);
  s=s.replace(/^(\d{4}-\d{2}-\d{2}) /,'$1T');const t=Date.parse(s);return isNaN(t)?null:t}
function parseCSV(text){
  const lines=text.replace(/^﻿/,'').split(/\r?\n/).filter(l=>l.trim());if(lines.length<2)throw new Error('데이터 행이 없음');
  const d=[',','\t',';'].map(x=>[x,lines[0].split(x).length]).sort((a,b)=>b[1]-a[1])[0][0];
  const head=splitCSV(lines[0],d);const num=x=>parseFloat(String(x).replace(/,/g,''));
  let col={t:0,o:1,h:2,l:3,c:4,v:5},startRow=0;
  if(head.some(x=>/[a-zA-Z가-힣]/.test(x))){startRow=1;const find=re=>head.findIndex(x=>re.test(x));
    col={t:find(/time|date|일자|날짜|시간|일시/i),o:find(/open|시가/i),h:find(/high|고가/i),l:find(/low|저가/i),c:find(/close|종가|trade_price/i),v:find(/vol|거래량/i)};
    if(col.t<0||col.c<0)throw new Error('시간 또는 종가 열을 찾지 못함')}
  const bars=[];for(let i=startRow;i<lines.length;i++){const f=splitCSV(lines[i],d);const t=parseTime(f[col.t]||'');const c=num(f[col.c]);if(t==null||!isFinite(c))continue;
    const o=col.o>=0&&isFinite(num(f[col.o]))?num(f[col.o]):c,h=col.h>=0&&isFinite(num(f[col.h]))?num(f[col.h]):Math.max(o,c),l=col.l>=0&&isFinite(num(f[col.l]))?num(f[col.l]):Math.min(o,c);
    bars.push({t,o,h,l,c,v:col.v>=0&&isFinite(num(f[col.v]))?num(f[col.v]):0})}
  if(bars.length<2)throw new Error('읽을 수 있는 행이 2개 미만임');
  bars.sort((a,b)=>a.t-b.t);const diffs=[];for(let i=1;i<bars.length;i++)diffs.push(bars[i].t-bars[i-1].t);diffs.sort((a,b)=>a-b);
  return{bars,ms:diffs[diffs.length>>1]||864e5}}

/* ---------- 표시 형식 ---------- */
function fmtP(p){if(p==null||!isFinite(p))return'-';const a=Math.abs(p);const d=a>=100?2:a>=1?3:a===0?2:Math.min(10,Math.max(4,3-Math.floor(Math.log10(a))));return p.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d})}
function fmtPct(x){return x==null||!isFinite(x)?'-':(x>=0?'+':'')+(x*100).toFixed(2)+'%'}
function fmtV(v){return v>=1e9?(v/1e9).toFixed(2)+'B':v>=1e6?(v/1e6).toFixed(2)+'M':v>=1e3?(v/1e3).toFixed(2)+'K':v.toFixed(2)}
function p2(n){return String(n).padStart(2,'0')}
function fmtFull(t,ms){const d=new Date(t);return d.getFullYear()+'-'+p2(d.getMonth()+1)+(ms>=28*864e5?'':'-'+p2(d.getDate()))+(ms<864e5?' '+p2(d.getHours())+':'+p2(d.getMinutes()):'')}

if(typeof module!=='undefined')module.exports={TF,TFLABEL,SIMN,SYMS,isFut,baseOf,pairOf,validSym,hash,rng,gauss,genBars,sma,ema,rsi,boll,macd,backtest,evalAlert,stepAlert,parseCSV,fmtP,fmtPct,fmtV,fmtFull};

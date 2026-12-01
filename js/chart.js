/* chart.js: 차트 한 칸(Pane)의 그리기와 조작
   한 화면에 여러 칸을 띄우므로 칸마다 종목, 주기, 캔들, 화면 위치를 따로 가짐.
   전역 상태 S와 app.js의 함수(setActive, setTool, setHint, saveDraws, symLabel, toast)를 사용함 */

const NUMF='"IBM Plex Mono",ui-monospace,Menlo,monospace';
const FIB=[0,.236,.382,.5,.618,.786,1];
const NEED={hline:1,vline:1,trend:2,rect:2,fib:2};
const TOOLNAME={trend:'추세선',hline:'수평선',vline:'수직선',rect:'사각형',fib:'피보나치'};
let C={};
function readColors(){const cs=getComputedStyle(document.documentElement),g=k=>cs.getPropertyValue(k).trim();
  C={bg:g('--panel'),ink:g('--ink'),muted:g('--muted'),line:g('--line'),accent:g('--accent'),warn:g('--warn'),up:g(S.kr?'--red':'--green'),down:g(S.kr?'--blue':'--red')}}
function niceStep(raw){const e=Math.pow(10,Math.floor(Math.log10(raw))),f=raw/e;return(f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*e}
function segDist(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;let t=l?((p.x-a.x)*dx+(p.y-a.y)*dy)/l:0;t=Math.max(0,Math.min(1,t));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)}

function Pane(idx,cfg){
  const P={idx,sym:cfg.sym,tf:cfg.tf,bars:[],bt:null,sel:-1,pending:null,cross:null,shown:false,
    V:{off:0,bw:8},L:{pw:240,mh:200,ph:200,pmin:0,pmax:1,axW:70,sh:0,subs:[]},I:{mas:[]},W:300,H:300,dpr:1,calcDirty:true,raf:0,
    loadTok:0,ws:null,wsTimer:0,wsAt:0,wsI:0,src:'wait'};
  const el=document.createElement('div');el.className='pane';el.hidden=true;
  el.innerHTML='<canvas></canvas><div class="legend num">시세 불러오는 중</div>';
  const cv=el.querySelector('canvas'),ctx=cv.getContext('2d'),legendEl=el.querySelector('.legend');
  const V=P.V,L=P.L;P.el=el;P.cv=cv;
  P.tfMs=()=>P.sym==='CSV'&&S.csv?S.csv.ms:TF[P.tf];

  /* ---------- 좌표 ---------- */
  function layout(){let axW=P.W<520?68:74;if(P.bars.length){ctx.font='11px '+NUMF;axW=Math.max(axW,Math.ceil(ctx.measureText(fmtP(P.bars[P.bars.length-1].c)).width)+14)}
    const axH=22,subs=[];if(S.ind.rsi.on)subs.push('rsi');if(S.ind.macd.on)subs.push('macd');
    const ph=P.H-axH,sh=subs.length?Math.max(48,Math.round(ph*.2)):0;L.pw=P.W-axW;L.axW=axW;L.ph=ph;L.sh=sh;L.subs=subs;L.mh=ph-sh*subs.length}
  const xOf=i=>L.pw-(V.off-i)*V.bw-V.bw/2, iOf=x=>V.off-(L.pw-x-V.bw/2)/V.bw;
  const yOf=p=>(L.pmax-p)/(L.pmax-L.pmin)*L.mh, pOf=y=>L.pmax-y/L.mh*(L.pmax-L.pmin);
  function tToI(t){const b=P.bars,n=b.length,ms=P.tfMs();if(!n)return 0;if(t>=b[n-1].t)return n-1+(t-b[n-1].t)/ms;if(t<=b[0].t)return(t-b[0].t)/ms;
    let lo=0,hi=n-1;while(hi-lo>1){const m=(lo+hi)>>1;if(b[m].t<=t)lo=m;else hi=m}return lo+(t-b[lo].t)/(b[hi].t-b[lo].t)}
  function iToT(i){const b=P.bars,n=b.length,ms=P.tfMs();if(!n)return Date.now();if(i>=n-1)return b[n-1].t+(i-(n-1))*ms;if(i<=0)return b[0].t+i*ms;const f=Math.floor(i);return b[f].t+(i-f)*(b[f+1].t-b[f].t)}
  function clampV(){const n=P.bars.length;V.bw=Math.min(48,Math.max(1.5,V.bw));const vis=L.pw/V.bw;V.off=Math.min(n-1+vis*.8,Math.max(Math.min(n-1,8),V.off))}
  function setBw(bw,x,i){V.bw=Math.min(48,Math.max(1.5,bw));V.off=i+(L.pw-x-V.bw/2)/V.bw;clampV()}
  P.resetView=()=>{V.bw=P.W<600?6:8;V.off=P.bars.length-1+6;clampV()};
  P.clampV=clampV;

  /* ---------- 데이터 교체 ---------- */
  P.setBars=(bars,keepView)=>{const fromEnd=P.bars.length-1-V.off;P.bars=bars;if(keepView){V.off=bars.length-1-fromEnd;clampV()}else P.resetView();P.dirty()};
  /* 실시간 봉 반영: 같은 시각이면 교체, 새 시각이면 추가 */
  P.pushBar=nb=>{const n=P.bars.length,last=P.bars[n-1];if(last&&last.t===nb.t)P.bars[n-1]=nb;else if(!last||nb.t>last.t){P.bars.push(nb);if(V.off>=n-1)V.off++}P.dirty()};

  P.resize=()=>{const r=el.getBoundingClientRect();if(!r.width||!r.height)return;P.W=Math.max(120,r.width);P.H=Math.max(120,r.height);P.dpr=window.devicePixelRatio||1;
    cv.width=Math.round(P.W*P.dpr);cv.height=Math.round(P.H*P.dpr);layout();clampV();P.req()};
  P.req=()=>{if(!P.raf&&P.shown)P.raf=requestAnimationFrame(()=>{P.raf=0;draw()})};
  P.dirty=()=>{P.calcDirty=true;P.req()};
  function calc(){const c=P.bars.map(b=>b.c),d=S.ind;P.I={};
    P.I.mas=S.mas.map(m=>m.on?(m.t==='ema'?ema(c,m.n):sma(c,m.n)):null);if(d.bb.on)P.I.bb=boll(c,d.bb.n,d.bb.k);
    if(d.rsi.on)P.I.rsi=rsi(c,d.rsi.n);if(d.macd.on)P.I.macd=macd(c,d.macd.f,d.macd.s,d.macd.g);P.calcDirty=false}

  /* ---------- 그리기 ---------- */
  function lineSeries(arr,i0,i1,yf,color,w){ctx.beginPath();let on=false;for(let i=i0;i<=i1;i++){const v=arr[i];if(v==null){on=false;continue}const x=xOf(i),y=yf(v);if(on)ctx.lineTo(x,y);else{ctx.moveTo(x,y);on=true}}ctx.strokeStyle=color;ctx.lineWidth=w||1.2;ctx.stroke()}
  function tag(y,text,bg,fg){ctx.fillStyle=bg;ctx.fillRect(L.pw,y-8,L.axW,16);ctx.fillStyle=fg;ctx.textAlign='left';ctx.fillText(text,L.pw+5,y+.5)}
  function shapePx(d){return d.pts.map(p=>({x:xOf(tToI(p.t)),y:yOf(p.p),p:p.p}))}
  function drawShape(d,sel){const q=shapePx(d);if(!q.length)return;ctx.strokeStyle=C.accent;ctx.fillStyle=C.accent;ctx.lineWidth=sel?2.2:1.4;ctx.setLineDash([]);
    if(d.type==='hline'){ctx.beginPath();ctx.moveTo(0,q[0].y);ctx.lineTo(L.pw,q[0].y);ctx.stroke();tag(q[0].y,fmtP(q[0].p),C.accent,C.bg)}
    else if(d.type==='vline'){ctx.beginPath();ctx.moveTo(q[0].x,0);ctx.lineTo(q[0].x,L.mh);ctx.stroke()}
    else if(q.length>=2){const a=q[0],b=q[1];
      if(d.type==='trend'){ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke()}
      else if(d.type==='rect'){ctx.globalAlpha=.12;ctx.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);ctx.globalAlpha=1;ctx.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y)}
      else if(d.type==='fib'){const x0=Math.min(a.x,b.x);ctx.font='10px '+NUMF;ctx.textAlign='left';
        FIB.forEach(f=>{const p=b.p+(a.p-b.p)*f,y=yOf(p);ctx.globalAlpha=f===0||f===1?1:.75;ctx.beginPath();ctx.moveTo(x0,y);ctx.lineTo(L.pw,y);ctx.stroke();ctx.fillText(f.toFixed(3)+'  '+fmtP(p),x0+4,y-4)});ctx.globalAlpha=1;
        ctx.setLineDash([3,3]);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.setLineDash([])}}
    if(sel)q.forEach(p=>{ctx.beginPath();ctx.arc(d.type==='hline'?L.pw/2:p.x,d.type==='vline'?L.mh/2:p.y,4,0,7);ctx.fillStyle=C.bg;ctx.fill();ctx.stroke()})}
  function hitTest(p){const list=S.draws[P.sym]||[],T=10;for(let k=list.length-1;k>=0;k--){const d=list[k],q=shapePx(d);
    if(d.type==='hline'&&Math.abs(p.y-q[0].y)<T)return k;if(d.type==='vline'&&Math.abs(p.x-q[0].x)<T)return k;
    if(d.type==='trend'&&segDist(p,q[0],q[1])<T)return k;
    if(d.type==='rect'){const x0=Math.min(q[0].x,q[1].x),x1=Math.max(q[0].x,q[1].x),y0=Math.min(q[0].y,q[1].y),y1=Math.max(q[0].y,q[1].y);if(p.x>x0-T&&p.x<x1+T&&p.y>y0-T&&p.y<y1+T)return k}
    if(d.type==='fib'){const x0=Math.min(q[0].x,q[1].x);if(p.x>x0-T&&FIB.some(f=>Math.abs(p.y-yOf(q[1].p+(q[0].p-q[1].p)*f))<T))return k}}return-1}

  function draw(){
    if(P.calcDirty)calc();layout();const b=P.bars,n=b.length,I=P.I,ms=P.tfMs();
    ctx.setTransform(P.dpr,0,0,P.dpr,0,0);ctx.fillStyle=C.bg;ctx.fillRect(0,0,P.W,P.H);if(!n)return;
    const i0=Math.max(0,Math.floor(iOf(0))),i1=Math.min(n-1,Math.ceil(iOf(L.pw)));
    let lo=Infinity,hi=-Infinity;const line=S.type==='line';
    for(let i=i0;i<=i1;i++){lo=Math.min(lo,line?b[i].c:b[i].l);hi=Math.max(hi,line?b[i].c:b[i].h)}
    const ext=a=>{if(a)for(let i=i0;i<=i1;i++)if(a[i]!=null){lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i])}};
    I.mas.forEach(a=>ext(a));if(I.bb){ext(I.bb.u);ext(I.bb.l)}
    if(!isFinite(lo)){lo=b[n-1].l;hi=b[n-1].h}if(hi===lo){hi*=1.01;lo*=.99}
    const rg=hi-lo;L.pmax=hi+rg*.08;L.pmin=lo-rg*(S.ind.vol.on?.2:.08);
    ctx.font='11px '+NUMF;ctx.textBaseline='middle';
    // 격자와 가격축
    const step=niceStep((L.pmax-L.pmin)/Math.max(2,L.mh/52));ctx.strokeStyle=C.line;ctx.lineWidth=1;ctx.fillStyle=C.muted;ctx.textAlign='left';
    for(let p=Math.max(0,Math.ceil(L.pmin/step))*step;p<L.pmax;p+=step){const y=Math.round(yOf(p))+.5;ctx.globalAlpha=.6;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(L.pw,y);ctx.stroke();ctx.globalAlpha=1;ctx.fillText(step>=1?Math.round(p).toLocaleString('en-US'):fmtP(p),L.pw+5,y)}
    // 시간축
    const tstep=Math.max(1,Math.ceil(84/V.bw)),intr=ms<864e5,mon=ms>=28*864e5;let prevDay='',prevYear=null;ctx.textAlign='center';
    for(let i=Math.ceil(i0/tstep)*tstep;i<=i1;i+=tstep){const x=Math.round(xOf(i))+.5,d=new Date(b[i].t),day=(d.getMonth()+1)+'/'+d.getDate();
      ctx.globalAlpha=.6;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,L.ph);ctx.stroke();ctx.globalAlpha=1;
      const lab=intr?(day!==prevDay?day:p2(d.getHours())+':'+p2(d.getMinutes())):(d.getFullYear()!==prevYear?String(d.getFullYear()):mon?(d.getMonth()+1)+'월':day);prevDay=day;if(!intr)prevYear=d.getFullYear();
      if(x>20&&x<L.pw-20)ctx.fillText(lab,x,L.ph+11)}
    ctx.save();ctx.beginPath();ctx.rect(0,0,L.pw,L.mh);ctx.clip();
    // 거래량
    if(S.ind.vol.on){let vm=0;for(let i=i0;i<=i1;i++)vm=Math.max(vm,b[i].v);const vh=L.mh*.16,w=Math.max(1,V.bw*.7);ctx.globalAlpha=.35;
      if(vm>0)for(let i=i0;i<=i1;i++){ctx.fillStyle=b[i].c>=b[i].o?C.up:C.down;const h=b[i].v/vm*vh;ctx.fillRect(xOf(i)-w/2,L.mh-h,w,h)}ctx.globalAlpha=1}
    // 가격
    if(line){ctx.beginPath();for(let i=i0;i<=i1;i++){const x=xOf(i),y=yOf(b[i].c);i===i0?ctx.moveTo(x,y):ctx.lineTo(x,y)}ctx.strokeStyle=C.accent;ctx.lineWidth=1.6;ctx.stroke();
      ctx.lineTo(xOf(i1),L.mh);ctx.lineTo(xOf(i0),L.mh);ctx.closePath();ctx.globalAlpha=.1;ctx.fillStyle=C.accent;ctx.fill();ctx.globalAlpha=1}
    else{const w=Math.max(1,Math.floor(V.bw*.72));for(let i=i0;i<=i1;i++){const k=b[i],x=Math.round(xOf(i));ctx.fillStyle=k.c>=k.o?C.up:C.down;
      const yh=yOf(k.h),yl=yOf(k.l),yo=yOf(k.o),yc=yOf(k.c);ctx.fillRect(x,yh,1,Math.max(1,yl-yh));ctx.fillRect(x-Math.floor(w/2),Math.min(yo,yc),w,Math.max(1,Math.abs(yc-yo)))}}
    // 보조지표(가격 영역)
    S.mas.forEach((m,j)=>{if(I.mas[j])lineSeries(I.mas[j],i0,i1,yOf,m.c)});
    if(I.bb){lineSeries(I.bb.u,i0,i1,yOf,'#1C9AA5');lineSeries(I.bb.l,i0,i1,yOf,'#1C9AA5');ctx.globalAlpha=.6;lineSeries(I.bb.m,i0,i1,yOf,'#1C9AA5',1);ctx.globalAlpha=1}
    // 백테스트 매매 표시
    if(P.bt){const mark=(i,buy)=>{if(i<i0||i>i1)return;const x=xOf(i),y=buy?yOf(b[i].l)+8:yOf(b[i].h)-8,s=buy?1:-1;ctx.fillStyle=buy?C.up:C.down;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-5,y+8*s);ctx.lineTo(x+5,y+8*s);ctx.closePath();ctx.fill()};
      P.bt.trades.forEach(t=>{mark(t.ei,true);mark(t.xi,false)});if(P.bt.open)mark(P.bt.open.i,true)}
    ctx.restore();
    // 가격 알림선, 도형
    S.alerts.filter(a=>a.sym===P.sym&&(a.type||'price')==='price'&&!a.done).forEach(a=>{const y=yOf(a.p);if(y<0||y>L.mh)return;ctx.setLineDash([2,4]);ctx.strokeStyle=C.warn;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(L.pw,y);ctx.stroke();ctx.setLineDash([]);tag(y,fmtP(a.p),C.warn,'#1b1300')});
    ctx.save();ctx.beginPath();ctx.rect(0,0,P.W,L.mh);ctx.clip();
    (S.draws[P.sym]||[]).forEach((d,k)=>drawShape(d,k===P.sel));
    if(P.pending){const pv={type:P.pending.type,pts:P.pending.pts.slice()};if(P.cross&&pv.pts.length===1&&P.cross.y<L.mh)pv.pts.push({t:iToT(iOf(P.cross.x)),p:pOf(P.cross.y)});drawShape(pv,true)}
    ctx.restore();ctx.font='11px '+NUMF;
    // 현재가
    const last=b[n-1],ly=yOf(last.c),lc=last.c>=last.o?C.up:C.down;
    if(ly>0&&ly<L.mh){ctx.setLineDash([1,3]);ctx.strokeStyle=lc;ctx.beginPath();ctx.moveTo(0,ly);ctx.lineTo(L.pw,ly);ctx.stroke();ctx.setLineDash([]);tag(ly,fmtP(last.c),lc,'#fff')}
    // 하단 지표 영역
    L.subs.forEach((k,si)=>{const top=L.mh+si*L.sh,h=L.sh;ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(0,top+.5);ctx.lineTo(P.W,top+.5);ctx.stroke();
      ctx.save();ctx.beginPath();ctx.rect(0,top,L.pw,h);ctx.clip();
      if(k==='rsi'){const yf=v=>top+4+(100-v)/100*(h-8);[30,70].forEach(v=>{ctx.setLineDash([3,3]);ctx.strokeStyle=C.muted;ctx.globalAlpha=.5;ctx.beginPath();ctx.moveTo(0,yf(v));ctx.lineTo(L.pw,yf(v));ctx.stroke();ctx.globalAlpha=1;ctx.setLineDash([])});
        lineSeries(I.rsi,i0,i1,yf,'#9A6BD8',1.4);ctx.restore();ctx.fillStyle=C.muted;ctx.textAlign='left';ctx.fillText('70',L.pw+5,yf(70));ctx.fillText('30',L.pw+5,yf(30))}
      else{let m=0;for(let i=i0;i<=i1;i++)[I.macd.m[i],I.macd.s[i],I.macd.h[i]].forEach(v=>{if(v!=null)m=Math.max(m,Math.abs(v))});m=m||1;const yf=v=>top+h/2-v/m*(h/2-5),w=Math.max(1,V.bw*.6);
        for(let i=i0;i<=i1;i++){const v=I.macd.h[i];if(v==null)continue;ctx.fillStyle=v>=0?C.up:C.down;ctx.globalAlpha=.55;const y=yf(v),y0=yf(0);ctx.fillRect(xOf(i)-w/2,Math.min(y,y0),w,Math.max(1,Math.abs(y-y0)))}ctx.globalAlpha=1;
        lineSeries(I.macd.m,i0,i1,yf,'#1C9AA5',1.3);lineSeries(I.macd.s,i0,i1,yf,'#E0A63A',1.3);ctx.restore();ctx.fillStyle=C.muted;ctx.textAlign='left';ctx.fillText('0',L.pw+5,yf(0))}
      ctx.fillStyle=C.muted;ctx.textAlign='left';ctx.fillText(k==='rsi'?'RSI '+S.ind.rsi.n:'MACD '+S.ind.macd.f+', '+S.ind.macd.s+', '+S.ind.macd.g,P===A()?46:8,top+10)});
    ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(L.pw+.5,0);ctx.lineTo(L.pw+.5,L.ph);ctx.moveTo(0,L.ph+.5);ctx.lineTo(P.W,L.ph+.5);ctx.stroke();
    // 십자선
    let ci=n-1;
    if(P.cross&&P.cross.x<L.pw&&P.cross.y<L.ph){ci=Math.max(0,Math.min(n-1,Math.round(iOf(P.cross.x))));const x=Math.round(xOf(ci))+.5,y=Math.round(P.cross.y)+.5;
      ctx.setLineDash([4,4]);ctx.strokeStyle=C.muted;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,L.ph);ctx.moveTo(0,y);ctx.lineTo(L.pw,y);ctx.stroke();ctx.setLineDash([]);
      if(y<L.mh)tag(y,fmtP(pOf(y)),C.ink,C.bg);const tl=fmtFull(b[ci].t,ms),tw=ctx.measureText(tl).width+12,tx=Math.max(tw/2,Math.min(L.pw-tw/2,x));
      ctx.fillStyle=C.ink;ctx.fillRect(tx-tw/2,L.ph+1,tw,20);ctx.fillStyle=C.bg;ctx.textAlign='center';ctx.fillText(tl,tx,L.ph+11)}
    // 범례: 좁은 칸에서는 종목, 주기, 종가, 등락만
    const k=b[ci],pc=ci>0?b[ci-1].c:k.o,cls=k.c>=pc?'up':'down',narrow=P.W<420;
    const nw=s=>`<span style="white-space:nowrap">${s}</span>`;
    let lg=nw(`<b>${symLabel(P.sym)}</b> ${P.sym==='CSV'?'':TFLABEL[P.tf]}`)+(narrow?'<br>'+nw(`<b class="${cls}">${fmtP(k.c)}</b> <span class="${cls}">${fmtPct(k.c/pc-1)}</span>`):
      ` 시 <b>${fmtP(k.o)}</b> 고 <b>${fmtP(k.h)}</b> 저 <b>${fmtP(k.l)}</b> 종 <b class="${cls}">${fmtP(k.c)}</b> <span class="${cls}">${fmtPct(k.c/pc-1)}</span> 거래량 <b>${fmtV(k.v)}</b>`);
    if(!narrow||S.layout===1){lg+='<br>';S.mas.forEach((m,j)=>{if(I.mas[j])lg+=`<span style="color:${m.c}">${m.t==='ema'?'EMA':'MA'} ${m.n} ${fmtP(I.mas[j][ci])}</span>  `});
      if(I.bb)lg+=`<span style="color:#1C9AA5">BB ${fmtP(I.bb.u[ci])} / ${fmtP(I.bb.l[ci])}</span>  `;
      if(I.rsi)lg+=`<span style="color:#9A6BD8">RSI ${I.rsi[ci]==null?'-':I.rsi[ci].toFixed(1)}</span>`}
    legendEl.innerHTML=lg}

  /* ---------- 조작: 끌어서 이동, 두 손가락이나 휠로 확대, 눌러서 십자선 또는 도형 ---------- */
  const ptrs=new Map();let g=null;
  const pos=e=>{const r=cv.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}};
  cv.addEventListener('pointerdown',e=>{if(P!==A())setActive(P.idx);try{cv.setPointerCapture(e.pointerId)}catch(_){}const p=pos(e);ptrs.set(e.pointerId,p);
    if(ptrs.size===1)g={x:p.x,y:p.y,off:V.off,moved:false,type:e.pointerType};
    else if(ptrs.size===2){const[a,b]=[...ptrs.values()],mx=(a.x+b.x)/2;g={pinch:true,d:Math.hypot(a.x-b.x,a.y-b.y)||1,bw:V.bw,mx,mi:iOf(mx),moved:true}}});
  cv.addEventListener('pointermove',e=>{const p=pos(e);if(ptrs.has(e.pointerId))ptrs.set(e.pointerId,p);
    if(g&&g.pinch&&ptrs.size>=2){const[a,b]=[...ptrs.values()];setBw(g.bw*(Math.hypot(a.x-b.x,a.y-b.y)||1)/g.d,g.mx,g.mi);P.req();return}
    if(g&&!g.pinch&&ptrs.size===1){const dx=p.x-g.x;if(!g.moved&&Math.hypot(dx,p.y-g.y)>5)g.moved=true;if(g.moved){V.off=g.off-dx/V.bw;clampV();if(g.type!=='mouse')P.cross=null}}
    if(e.pointerType==='mouse')P.cross=p;P.req()});
  function endPtr(e,cancel){const p=pos(e),was=g;ptrs.delete(e.pointerId);
    if(ptrs.size===0){if(was&&!was.moved&&!was.pinch&&!cancel)tap(p,e.pointerType);g=null}
    else if(ptrs.size===1){const q=[...ptrs.values()][0];g={x:q.x,y:q.y,off:V.off,moved:true,type:'touch'}}P.req()}
  cv.addEventListener('pointerup',e=>endPtr(e,false));cv.addEventListener('pointercancel',e=>endPtr(e,true));
  cv.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'&&!ptrs.size){P.cross=null;P.req()}});
  cv.addEventListener('wheel',e=>{e.preventDefault();const p=pos(e);if(Math.abs(e.deltaX)>Math.abs(e.deltaY)){V.off+=e.deltaX/V.bw;clampV()}else setBw(V.bw*Math.exp(-e.deltaY*.0015),p.x,iOf(p.x));P.req()},{passive:false});
  cv.addEventListener('dblclick',()=>{P.resetView();P.req()});
  function tap(p,type){
    if(S.tool!=='cursor'&&p.x<L.pw&&p.y<L.mh){const pt={t:iToT(iOf(p.x)),p:pOf(p.y)};P.pending=P.pending||{type:S.tool,pts:[]};P.pending.pts.push(pt);
      if(P.pending.pts.length>=NEED[S.tool]){const list=S.draws[P.sym]=S.draws[P.sym]||[];list.push(P.pending);P.sel=list.length-1;P.pending=null;saveDraws();setTool('cursor')}else setHint();return}
    const hit=p.x<L.pw&&p.y<L.mh?hitTest(p):-1;P.sel=hit;if(hit<0&&type!=='mouse')P.cross=P.cross?null:p}
  return P}

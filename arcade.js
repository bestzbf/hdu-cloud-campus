'use strict';
const screenGame=$('arcade'),ctx=screenGame.getContext('2d'),menu=$('menu'),result=$('result');
let sounds,session=0,saved=null,state=null,peer=null,wire=null,guest=false,startClock=0,delay=0,loadNet=null,waiting=false;
const sw=()=>screenGame.width/(screenGame.width/innerWidth),now=()=>performance.now()/1000;
function sound(f=450,len=.14,volume=.045,tail=1.7){
 if(!sounds||sounds.state!=='running')return;
 const src=sounds.createOscillator(),g=sounds.createGain(),t=sounds.currentTime;src.type='sine';src.frequency.setValueAtTime(f,t);src.frequency.exponentialRampToValueAtTime(f*tail,t+len);g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.001,t+len);
 src.connect(g).connect(sounds.destination);src.start(t);src.stop(t+len)
}
function enableSound(){try{sounds=sounds||new AudioContext();sounds.resume()}catch(e){}}
function fit(){const r=Math.min(2,devicePixelRatio);screenGame.width=Math.round(innerWidth*r);screenGame.height=Math.round(innerHeight*r);ctx.setTransform(r,0,0,r,0,0)}
addEventListener('resize',fit);fit();
function msg(t){$('net').textContent=t}
function send(m){try{if(wire?.open)wire.send(m)}catch(e){}}
function stopnet(){session++;let prev=peer;peer=null;wire=null;guest=waiting=false;prev?.close();$('host').disabled=false;$('join').querySelector('button').disabled=false}
function left(){if(!playing)return;guest=false;state.coop=false;state.notice='队友已离线 · 继续单人挑战';state.until=now()+3.4;wire=null}
const encode=new TextEncoder(),decode=new TextDecoder();
function bytes(...list){let out=new Uint8Array(list.reduce((s,x)=>s+x.length,0)),i=0;for(let x of list){out.set(x,i);i+=x.length}return out}
function textField(tx){let t=encode.encode(tx);return bytes([t.length>>8,t.length&255],t)}
function packet(cmd,body){let k=body.length,h=[cmd];while(k>=128){h.push((k&127)|128);k>>=7}h.push(k);return bytes(h,body)}
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
async function room(join){
 enableSound();const code=join?$('code').value.toUpperCase().replace(/\s/g,''):Array.from(crypto.getRandomValues(new Uint8Array(12)),x=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x%32]).join('');
 if(!/^[A-HJ-NP-Z2-9]{12}$/.test(code))return msg('请输入 12 位房间码');
 if(!crypto.subtle)return msg('请使用 HTTPS 页面联机');
 stopnet();guest=join;const nonce=session;msg('正在连接协作服务…');
 const uid=hex(crypto.getRandomValues(new Uint8Array(8)));let other='',last=0,seq=0,ping,watchdog,rx=Promise.resolve(),tx=Promise.resolve(),ws;
 function fail(why){if(nonce!==session)return;stopnet();if(playing)left();else msg(why)}
 let timeout=setTimeout(()=>fail('连接超时，请检查网络和房间码。'),21000);
 try{
 const secret=await crypto.subtle.importKey('raw',encode.encode(code),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encode.encode('hdu-sky-arcade-v1'),iterations:110000,hash:'SHA-256'},secret,384);
 const key=await crypto.subtle.importKey('raw',bits.slice(16),{name:'AES-GCM'},false,['encrypt','decrypt']);
 const topic='hdu-v6/'+hex(bits.slice(0,16))+'/',incoming=topic+(join?'a':'b'),outgoing=topic+(join?'b':'a');
 if(nonce!==session)return;
 ws=new WebSocket('wss://broker.emqx.io:8084/mqtt','mqtt');ws.binaryType='arraybuffer';
 peer={close(){clearInterval(ping);clearInterval(watchdog);clearTimeout(timeout);if(ws.readyState===1)ws.send(new Uint8Array([224,0]));ws.close()}};
 function post(d){
  let pl=encode.encode(JSON.stringify([uid,++seq,d]));
  tx=tx.then(async()=>{let iv=crypto.getRandomValues(new Uint8Array(12));let encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode.encode(outgoing)},key,pl);
   if(nonce===session&&ws.readyState===1)ws.send(packet(48,bytes(textField(outgoing),iv,new Uint8Array(encrypted))))}).catch(()=>fail('网络连接中断'))
 }
 function check(){if(nonce!==session)return;const diff=now()-last;
 if(other&&diff>12)return fail('队友已退出。');
 if(join&&!other)post({type:'hello'});else if(other)post({type:'ping'})
 }
 ws.onerror=ws.onclose=()=>fail('联机服务暂时不可用，请重试或选择单人。');
 ws.onopen=()=>{ws.send(packet(16,bytes(textField('MQTT'),[4,2,0,45],textField('hd'+uid))))};
 async function event(payload){
  const txt=await crypto.subtle.decrypt({name:'AES-GCM',iv:payload.slice(0,12),additionalData:encode.encode(incoming)},key,payload.slice(12));
  let [who,n,d]=JSON.parse(decode.decode(txt));
  if(nonce!==session||typeof who!=='string'||who===uid||!d||!Number.isSafeInteger(n)||!d.type||who!==other&&other)return;
  if(!other&&d.type!==(join?'ready':'hello'))return;
  if(!other){other=who;last=now();wire={open:true,send:post};msg('队友已加入，正在加载…');if(!join)post({type:'ready'});await picture('dusk-xs').catch(()=>{});if(nonce!==session)return;if(join)post({type:'loaded'});return}
  last=now();
  if(!join&&d.type==='loaded'&&!playing){clearTimeout(timeout);post({type:'start'});begin(true);return}
  if(join&&d.type==='start'&&!playing){clearTimeout(timeout);begin(true);return}
  if(!playing||!state?.coop)return;
  if(d.type==='hit'&&Number.isInteger(d.id)&&d.id>=0&&d.id<145){
   if(!guest){if(kill(d.id,1,true))post({type:'award',id:d.id,side:1})}
   else if(d.side===0)kill(d.id,0,true)
  }
  if(guest&&d.type==='award'&&d.side===1&&Number.isInteger(d.id))kill(d.id,1,false);
  if(guest&&d.type==='sync'&&Number.isFinite(d.t)&&Math.abs(d.t-state.clock)<2&&[d.life,d.s,d.n].every(x=>Number.isInteger(x)&&x>=0&&x<1e6)){
   startClock+=(state.clock-d.t-.1)*.19;state.life=d.life;state.score=d.s;state.count=d.n
  }
 }
 let buf=new Uint8Array(0);
 ws.onmessage=e=>{
  if(nonce!==session||!(e.data instanceof ArrayBuffer)||e.data.byteLength>8192)return;
  buf=bytes(buf,new Uint8Array(e.data));if(buf.length>8192){buf=new Uint8Array(0);return}
  while(buf.length>1){
   let n=0,p=1,s=1,k;
   do{if(p>=buf.length||p>4)return;k=buf[p++];n+=(k&127)*s;s*=128}while(k&128);
   if(n+p>buf.length)return;
   let type=buf[0]>>4,m=buf.slice(p,p+n);buf=buf.slice(p+n);
   if(type===2&&m[1]===0)ws.send(packet(130,bytes([0,1],textField(incoming),[0])));
   if(type===9&&m[2]===0&&!ping){
    if(join)msg('正在加入房间…');else{clearTimeout(timeout);msg('房间码　'+code+'　·　等待队友加入');$('host').disabled=true}
    watchdog=setInterval(check,2600);ping=setInterval(()=>{if(ws.readyState===1)ws.send(new Uint8Array([192,0]))},18000);check()
   }
   if(type===3&&m.length<640){const z=(m[0]<<8)+m[1];if(decode.decode(m.slice(2,z+2))===incoming)rx=rx.then(()=>event(m.slice(z+2))).catch(()=>{})}
  }
 }
 }catch(e){fail('当前网络暂不支持联机，请选择单人模式。')}
}
function waveHash(n){let a=Math.sin(n*431.773+.614)*5123.281;return a-Math.floor(a)}
const config={duration:45};
function begin(coop=false){
 if(playing)return;
 if(!saved)saved=[index,chosen,yaw,pitch,fov,spin];playing=true;menu.close();result.close();
 $('campus').classList.add('gaming');$('exit').hidden=screenGame.hidden=false;fit();spinning(false);
 state={targets:[],particles:[],sparks:[],life:6,score:0,count:0,combo:0,prior:-99,notice:'',until:0,coop,clock:-1.85,nextSync:0,wave:0};
 let tm=.04;
 for(let i=0;tm<43.8;i++){
  state.targets.push({id:i,t:tm,x:waveHash(i+1),y:waveHash(i+304),p:waveHash(i+731)*TAU,age:0,life:4.8-.038*tm+waveHash(i+44)*.4,active:true,purple:waveHash(i+922)>.64});
  tm+=(coop?.70:.94)*(.97-tm*.0095)*(.85+waveHash(i+2)*.29)
 }
 startClock=now()+1.85;go(4,true);sound(240,.4,.09,2.6);requestAnimationFrame(loop)
}
function returnTour(){
 playing=false;stopnet();state=null;screenGame.hidden=$('exit').hidden=true;$('campus').classList.remove('gaming');menu.close();result.close();
 if(saved){let [i,alt,a,b,z,q]=saved;saved=null;yaw=targetYaw=a;pitch=targetPitch=b;targetZoom=fov=z;go(i,alt,true).then(()=>spinning(q))}
}
function finish(){
 playing=false;stopnet();$('exit').hidden=true;
 $('score').textContent=state.score.toLocaleString()+' 分';
 $('detail').textContent=(state.life>0?'夜航成功':'护盾已耗尽')+'　·　'+(state.coop?'双人共同净化 ':'净化 ')+state.count+' 个像素僵尸';
 sound(state.life?520:220,.5,.065,state.life?2:.33);result.showModal()
}
function pos(e,t){
 const w=innerWidth,h=innerHeight,u=clamp((t-e.t)/e.life,0,1);
 const r=clamp(Math.min(w,h)*.073,23,76)*(.47+.79*u);
 const margin=Math.min(.27,1.5*r/w);
 const x=clamp((.13+e.x*.74+.066*Math.sin(u*6.7+e.p))*w,margin*w,(1-margin)*w),y=clamp((.36+e.y*.28+.17*u+.021*Math.sin(u*10.8+e.p))*h,80+r,h-44-r);
 return [x,y,r]
}
function spark(x,y,color,n){for(let k=0;k<n;k++){let a=TAU*Math.random(),speed=40+Math.random()*205;state.particles.push({x,y,vx:speed*Math.cos(a),vy:speed*Math.sin(a),t:state.clock,color})}}
function kill(id,side,remote){
 if(!playing)return false;const e=state.targets[id],t=state.clock;
 if(!e||!e.active||t<e.t-.22||t>e.t+e.life+.28)return false;
 const [x,y]=pos(e,t);e.active=false;state.combo=t-state.prior<1.61?state.combo+1:1;state.prior=t;const gain=100+Math.min(10,state.combo-1)*15;
 state.score+=gain;state.count++;spark(x,y,side?'#ffcf89':'#61fff4',26);state.sparks.push({x,y,t,gain,side,remote});
 sound(480+Math.min(10,state.combo)*28,.17,.041,2.1);return true
}
function shoot(x,y){
 if(!playing||state.clock<0)return;
 let best=Infinity,pick;
 for(const e of state.targets){const t=state.clock;if(!e.active||t<e.t||t>e.t+e.life)continue;const [a,b,r]=pos(e,t),d=Math.hypot(a-x,b-y);
 if(d<r*1.22+10&&d<best){best=d;pick=e}}
 if(pick){
  if(guest){send({type:'hit',id:pick.id});spark(x,y,'#ffc195',5)}
  else if(kill(pick.id,0,false))send({type:'hit',side:0,id:pick.id})
 }else{state.combo=0;spark(x,y,'#fff',4);state.sparks.push({x,y,t:state.clock,gain:0});sound(215,.09,.027,.37)}
}
screenGame.onpointerdown=e=>{e.preventDefault();shoot(e.clientX,e.clientY)};
function label(txt,x,y,z,col='#fff',align='center',weight=600){
 ctx.font=weight+' '+z+'px system-ui,"PingFang SC",sans-serif';ctx.fillStyle=col;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(txt,x,y)
}
function enemy(e,t){
 const [x,y,r]=pos(e,t),f=(t-e.t)/e.life,g=e.purple?'#d9a9ff':'#60ffdf',c=e.purple?'#a267fa':'#17ceb5',u=t*4+e.p;
 ctx.save();ctx.translate(x,y);ctx.rotate(Math.sin(u)*.11);ctx.scale(r/10,r/10);ctx.globalAlpha=clamp((t-e.t)*5,.1,1);
 ctx.strokeStyle=f>.78?'#ff7f70':g;ctx.lineWidth=.48;
 ctx.beginPath();ctx.ellipse(0,7.3,10.6,2.36,0,0,TAU);ctx.stroke();ctx.beginPath();ctx.arc(0,0,12,-1.57,-1.57+TAU*(1-f));ctx.stroke();
 const box=(x,y,w,h,col)=>{ctx.fillStyle=col;ctx.fillRect(x,y,w,h)};
 box(-5,-2,10,10,'#10192e');box(-4,0,8,6,c);box(-2,1,4,4,'#193457');
 for(let k of [-1,1]){box(k*7-1,-.6+Math.sin(u)*k,3,5,'#142737');box(k*7-2,-1+Math.sin(u)*k,3.4,3.4,g);box(k*3-1.5,6+Math.cos(u)*k,3,2.8,g)}
 box(-7,-8,14,10,'#142036');box(-6,-9,12,9,c);box(-5,-9,10,1,g);box(-6,-7,1,6,g);box(-5,-6,10,4,'#101936');
 for(let k of [-1,1]){box(k*3-1,-5,2,2,'#fff9cb');box(k*1.5-.65,-.6,1.3,1.6,'#ebfded')}
 box(-2,-11,5,2,'#172034');box(1,-10,2,1,'#ff7798');box(-1,-11,2,2,'#ffb5c3');box(-3,.6,6,.8,'#142036');
 ctx.restore()
}
function loop(){
 if(!playing)return;let w=innerWidth,h=innerHeight,s=state,ct=now()-startClock;s.clock=ct;
 const small=w<650;ctx.clearRect(0,0,w,h);
 let shade=ctx.createLinearGradient(0,0,0,h);shade.addColorStop(0,'rgba(2,9,25,.9)');shade.addColorStop(.38,'rgba(14,15,52,.17)');shade.addColorStop(.64,'rgba(4,19,47,.16)');shade.addColorStop(1,'rgba(2,11,26,.91)');ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
 for(let i=0;i<52;i++){ctx.fillStyle=i%2?'#7affe6a1':'#ffdc91b0';ctx.fillRect((waveHash(i)*w+Math.sin(ct*.52+i)*28+w)%w,(waveHash(i+72)*h-ct*(5+waveHash(i)*10)+h*3)%h,2,2)}
 for(let e of s.targets){if(!e.active||ct<e.t)continue;
  if(ct>e.t+e.life){e.active=false;s.life=Math.max(0,s.life-1);s.combo=0;s.red=ct;sound(132,.25,.059,.41);continue}
  enemy(e,ct)
 }
 if(ct-s.red<.25){ctx.fillStyle='rgba(255,62,58,'+(.25-(ct-s.red))+')';ctx.fillRect(0,0,w,h)}
 s.particles=s.particles.filter(el=>ct-el.t<.52);
 for(let p of s.particles){let q=ct-p.t;ctx.globalAlpha=clamp(1-q*2,0,1);ctx.fillStyle=p.color;ctx.fillRect(p.x+q*p.vx,p.y+q*p.vy+q*q*152,4,4)}
 ctx.globalAlpha=1;s.sparks=s.sparks.filter(p=>ct-p.t<.54);
 for(let p of s.sparks){let age=Math.max(0,ct-p.t);ctx.globalAlpha=clamp(1-age*1.85,0,1);let col=p.side?'#ffcc85':'#71ffef';ctx.strokeStyle=col;ctx.lineWidth=3;
  if(age<.132){ctx.beginPath();ctx.moveTo(w*(p.remote?.24:.66),h);ctx.lineTo(p.x,p.y);ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.stroke()}
  ctx.beginPath();ctx.arc(p.x,p.y,age*169+9,0,TAU);ctx.stroke();if(p.gain)label('+'+p.gain,p.x,p.y-30-75*age,21,col)
 }
 ctx.globalAlpha=1;let margin=small?17:38;
 label('夜航挑战   /   '+(s.coop?'双人':'单人'),margin,32,small?12:15,'#83ffe8','left');
 label(String(s.score).padStart(6,'0'),margin,63,small?27:36,'#fff','left',700);
 label('00:'+String(clamp(Math.ceil(45-ct),0,45)).padStart(2,'0'),w/2,43,small?23:30);
 for(let i=0;i<6;i++){ctx.fillStyle=i<s.life?'#79ffe3':'#435b68';ctx.fillRect(margin+i*(small?19:29),h-45,small?15:24,6)}
 label('护盾',margin,h-63,12,'#a1dadf','left');
 label('净化  '+s.count,w-margin,h-49,small?17:22,'#fff','right');
 if(ct-s.prior<1.55&&s.combo>1)label(s.combo+' 连击',margin,100,18,'#ffdc94','left');
 if(ct<0){label('夜 航 挑 战',w/2,h*.43,small?32:60,'#fff');label('点击像素僵尸　·　守护校园光网',w/2,h*.55,small?15:21,'#85ffe2')}
 if(s.until>now())label(s.notice,w*.5,h*.219,15);
 if(s.coop&&!guest&&ct>s.nextSync){send({type:'sync',t:ct,life:s.life,s:s.score,n:s.count});s.nextSync=ct+.5}
 if(ct>=config.duration||!s.life){finish();return}requestAnimationFrame(loop)
}
$('play').onclick=()=>{msg('');menu.showModal()};$('return').onclick=returnTour;$('exit').onclick=returnTour;$('back').onclick=returnTour;
$('host').onclick=()=>room(false);$('join').onsubmit=e=>{e.preventDefault();room(true)};
$('solo').onclick=$('again').onclick=()=>{enableSound();stopnet();begin(false)};
for(let m of [menu,result])m.oncancel=e=>{e.preventDefault();returnTour()};
addEventListener('keydown',e=>{if(e.key==='Escape'&&playing)returnTour()});

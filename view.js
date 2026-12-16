"use strict";
const $=id=>document.getElementById(id), world=$('world'),TAU=Math.PI*2, clamp=(a,l,h)=>Math.max(l,Math.min(h,a));
const stops=[
 ['gate','南门','SOUTH GATE',.018,-.081,.67],
 ['lake','月雅湖','YUEYA LAKE',-1.41,-.147,.89,['夏日','秋意','fall']],
 ['square','问鼎广场','WENDING SQUARE',.014,-.177,.82],
 ['building','第四教学楼','BUILDING 04',-1.51,-.143,.81],
 ['library','图书馆','LIBRARY',.017,-.051,.72,['日景','暮色','dusk']],
 ['stadium','体育馆','GYMNASIUM',-.82,-.362,.91],
 ['overview','校园全景','XIASHA CAMPUS',-.113,-.57,.85]
];
let index=0,key='',yaw=0,pitch=0,fov=1,spin=false,dirty=true,playing=false,chosen='',flag=0;
let targetZoom=.78,targetYaw=0,targetPitch=0,prev=0,toastTimer,gl=null,prog,activeImg;
const fallback=$('fallback');
const thumbs=$('stops');
function toast(s){$('notice').textContent=s;$('notice').style.opacity=1;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('notice').style.opacity=0,2800)}
function setup(){
 gl=world.getContext('webgl',{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
 if(!gl)return;
 function compile(type,s){let sh=gl.createShader(type);gl.shaderSource(sh,s);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));return sh}
 prog=gl.createProgram();
 gl.attachShader(prog,compile(gl.VERTEX_SHADER,'attribute vec2 pt; varying vec2 v;void main(){gl_Position=vec4(pt,0.,1.); v=pt;}'));
 gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,`precision highp float;varying vec2 v;uniform sampler2D tex;uniform vec4 camera;
 void main(){vec3 r=normalize(vec3(v.x*camera.w*camera.z,v.y*camera.z,1.));float c=cos(camera.y),s=sin(camera.y);
 vec2 a=vec2(r.x,c*r.z-s*r.y);vec2 p=vec2(fract(.5+(atan(a.x,a.y)+camera.x)/6.2831853),.5-asin(clamp(s*r.z+c*r.y,-1.,1.))/3.14159265);
 vec3 rgb=texture2D(tex,p).rgb;rgb*=1.035-.049*dot(v,v);gl_FragColor=vec4(rgb,1.);}`));
 gl.linkProgram(prog);if(!gl.getProgramParameter(prog,gl.LINK_STATUS))throw Error('环境不支持全景投影');
 gl.useProgram(prog);let v=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,v);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
 let loc=gl.getAttribLocation(prog,'pt');gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
 let t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);for(const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
}
function upload(img){
 activeImg=img;if(gl){gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,img);if(gl.getError()!==0){gl=null;world.style.opacity=0}}
 if(!gl)fallback.style.backgroundImage='url('+img.src+')';dirty=true
}
function size(){let scale=Math.min(2,devicePixelRatio,2380/innerWidth);world.width=Math.round(innerWidth*scale);world.height=Math.round(innerHeight*scale);if(gl)gl.viewport(0,0,world.width,world.height);dirty=true}
try{setup()}catch(e){gl=null;world.style.opacity=0}
world.addEventListener('webglcontextlost',e=>e.preventDefault());world.addEventListener('webglcontextrestored',()=>{setup();size();if(activeImg)upload(activeImg)});
addEventListener('resize',size);size();
function draw(t){
 const dt=Math.min(.05,(t-prev)/1000);prev=t;
 if(spin||playing)targetYaw+=dt*(playing?.036:.123);
 let ratio=1-Math.exp(-dt*14);if(Math.abs(targetYaw-yaw)+Math.abs(targetPitch-pitch)+Math.abs(targetZoom-fov)>.00004){yaw+=(targetYaw-yaw)*ratio;pitch+=(targetPitch-pitch)*ratio;fov+=(targetZoom-fov)*ratio;dirty=true}
 if(activeImg&&dirty){
  const a=innerWidth/innerHeight,sf=clamp(fov/Math.min(1,Math.pow(a,.53)),.32,1.67);
  if(gl){gl.uniform4f(gl.getUniformLocation(prog,'camera'),yaw,pitch,Math.tan(sf/2),a);gl.drawArrays(gl.TRIANGLES,0,3)}
  else{let h=innerHeight*Math.PI/sf;fallback.style.backgroundSize=2*h+'px '+h+'px';fallback.style.backgroundPosition=(innerWidth/2-h-yaw*h/Math.PI)+'px '+(innerHeight/2-h/2+pitch*h/Math.PI)+'px'}
  $('needle').style.transform='rotate('+(-yaw)+'rad)';dirty=false
 }
 requestAnimationFrame(draw)
}
requestAnimationFrame(draw);
function bounds(i){return clamp(i,0,stops.length-1)}
function center(i=index){
 let st=stops[i];const tall=i===0&&innerWidth/innerHeight<.82;yaw=targetYaw=tall?.247:st[3];pitch=targetPitch=tall?-.042:st[4];targetZoom=tall?.885:st[5];fov=targetZoom*1.085;dirty=true
}
const images=new Map();
function picture(id){
 if(images.has(id))return images.get(id);
 let promise=new Promise((resolve,reject)=>{let img=new Image();img.onload=()=>resolve(img);img.onerror=()=>{images.delete(id);reject(Error('全景加载失败'))};img.src='images/'+id+'.webp'});
 images.set(id,promise);if(images.size>6)images.delete(images.keys().next().value);return promise
}
function spinning(v){spin=v;$('spin').setAttribute('aria-pressed',String(v))}
async function go(i,alt=false,keep=false){
 const st=stops[i],opt=st[6],id=alt&&opt?opt[2]:st[0],token=++flag;
 $('spinner').hidden=false;$('spinner').textContent='正在打开全景';spinning(false);
 try{
  let quick=picture(id+'-xs'),full=picture(id);
  const img=await Promise.any([quick,full]);if(token!==flag)return;
  full.then(large=>{if(token===flag&&large!==activeImg)upload(large)}).catch(()=>{});
  if(activeImg&&!keep&&key!==id){world.animate([{filter:'blur(4px)',opacity:.35},{filter:'blur(0)',opacity:1}],{duration:480,easing:'ease-out'})}
  upload(img);if(!keep)center(i);key=id;index=i;chosen=alt;const name=st[1];
  $('name').textContent=name;$('part').textContent='0'+(i+1)+'　 /　'+st[2];
  [...thumbs.children].forEach((b,n)=>b.setAttribute('aria-pressed',n===i));
  thumbs.children[i].scrollIntoView({block:'nearest',inline:'nearest',behavior:'smooth'});
  $('time').replaceChildren();
  if(opt)for(let j=0;j<2;j++){let b=document.createElement('button');b.textContent=opt[j];b.setAttribute('aria-pressed',Number(alt)===j);b.onclick=()=>go(i,j===1,true);$('time').appendChild(b)}
  $('spinner').hidden=true;
  if(!playing)history.replaceState(null,'','#'+id);
 }catch(e){$('spinner').textContent='加载未完成 · 点击地点重试';console.warn(e)}
}
stops.forEach(([id,n],i)=>{const b=document.createElement('button');b.style.setProperty('--bg','url(images/'+id+'-sm.jpg)');b.innerHTML='<strong>'+n+'</strong>';b.onclick=()=>go(i);thumbs.appendChild(b)});
const hash=location.hash.slice(1);let ini=stops.findIndex(x=>x[0]===hash||x[6]?.[2]===hash);go(Math.max(ini,0),ini>=0&&stops[ini][0]!==hash);
setTimeout(()=>{$('tip').style.opacity=.95},600);setTimeout(()=>{$('tip').style.opacity=0},4300);
const drags=new Map();
function dist(){let [a,b]=[...drags.values()];return a&&b?Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1])):1}
world.onpointerdown=e=>{world.setPointerCapture(e.pointerId);drags.set(e.pointerId,[e.clientX,e.clientY]);spinning(false);$('tip').style.opacity=0};
world.onpointermove=e=>{
 if(!drags.has(e.pointerId))return;let [x,y]=drags.get(e.pointerId),old=dist(),unit=fov/Math.min(innerHeight,innerWidth*1.35);
 drags.set(e.pointerId,[e.clientX,e.clientY]);if(drags.size===1){targetYaw-=(e.clientX-x)*unit;targetPitch=clamp(targetPitch+(e.clientY-y)*unit,-1.34,1.34)}
 else targetZoom=clamp(targetZoom*old/dist(),.33,1.51)
};
world.onlostpointercapture=world.onpointerup=world.onpointercancel=e=>drags.delete(e.pointerId);
function zoom(k){targetZoom=clamp(targetZoom*k,.33,1.51)}
world.onwheel=e=>{e.preventDefault();zoom(Math.exp(.001*e.deltaY))};
$('spin').onclick=()=>spinning(!spin);$('home').onclick=()=>{spinning(false);center()};$('plus').onclick=()=>zoom(.84);$('minus').onclick=()=>zoom(1.2);
$('full').onclick=()=>{if(document.fullscreenElement)document.exitFullscreen();else if(document.documentElement.requestFullscreen)document.documentElement.requestFullscreen().catch(()=>toast('此浏览器暂不支持全屏'));else toast('此浏览器暂不支持全屏')};
$('share').onclick=async()=>{try{if(navigator.share)await navigator.share({title:document.title,url:location.href});else{await navigator.clipboard.writeText(location.href);toast('已复制当前地点链接')}}catch(e){if(e.name!=='AbortError')prompt('复制链接',location.href)}};
addEventListener('keydown',e=>{if(playing||document.querySelector('dialog[open]'))return;if(e.key==='ArrowLeft')targetYaw-=.2;if(e.key==='ArrowRight')targetYaw+=.2;if(e.key==='ArrowUp')targetPitch=clamp(targetPitch+.12,-1.3,1.3);if(e.key==='ArrowDown')targetPitch=clamp(targetPitch-.12,-1.3,1.3);if(e.key==='+')zoom(.84);if(e.key==='-')zoom(1.2)});

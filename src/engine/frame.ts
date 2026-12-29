/**
 * The closed room in which an illustration written by the model runs. The frame has no origin: it reaches neither the page, nor its
 * storage, nor the network. No policy stops WebRTC, so the starter removes it before the illustration arrives. This starter is the only script of ours in it; the policy of the page knows its fingerprint (vite.config.ts).
 */
export const BOOT = `(()=>{
for(const n of ['RTCPeerConnection','webkitRTCPeerConnection'])Object.defineProperty(globalThis,n,{value:undefined,writable:false,configurable:false});
const send=(m)=>parent.postMessage(m,'*');let bad='';
const fail=(t)=>{bad=bad||String(t).slice(0,300);send({error:bad})};
addEventListener('error',(e)=>fail(e.message));
addEventListener('unhandledrejection',(e)=>fail(e.reason));
addEventListener('securitypolicyviolation',(e)=>fail('Refused by the frame: '+e.effectiveDirective));
const wait=(t)=>new Promise((r)=>setTimeout(r,t));
const size=()=>send({height:Math.ceil(document.body.getBoundingClientRect().height)});
const look=()=>document.body.innerHTML+[...document.querySelectorAll('input,select')].map((i)=>i.value+i.checked).join()+[...document.querySelectorAll('canvas')].map((c)=>c.toDataURL()).join();
const wide=()=>document.documentElement.scrollWidth>innerWidth+2;
const over=()=>{const all=[...document.querySelectorAll('svg text')].map((t)=>[t.textContent.trim().slice(0,30),t.getBoundingClientRect(),getComputedStyle(t)]).filter(([w,b,c])=>w&&b.width&&c.visibility!=='hidden'&&Number(c.opacity)>.1);
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){const [p,a]=all[i],[q,b]=all[j];const x=Math.min(a.right,b.right)-Math.max(a.left,b.left),y=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);if(x>3&&y>Math.min(a.height,b.height)*.35)return 'Two labels overlap: "'+p+'" and "'+q+'".'}
  return ''};
const check=async()=>{
  await wait(400);
  if(bad)return bad;
  if(document.body.innerText.trim().length<20)return 'Nothing to read on the screen.';
  if(wide())return 'Wider than the screen: '+document.documentElement.scrollWidth+' px for '+innerWidth+'.';
  if(over())return over();
  const all=[...document.querySelectorAll('button,input,select,summary,[role=button]')].filter((n)=>!n.disabled).slice(0,6);
  if(!all.length)return 'Nothing to act on.';
  let moved=false;
  for(const n of all){
    const before=look();
    if(n.type==='range'){n.value=Number(n.value)===Number(n.max||100)?(n.min||0):(n.max||100);n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))}
    else if(n.tagName==='SELECT'){n.selectedIndex=(n.selectedIndex+1)%n.options.length;n.dispatchEvent(new Event('change',{bubbles:true}))}
    else n.click();
    await wait(300);
    if(bad)return bad;
    if(look()!==before)moved=true;
    if(wide())return 'After an action, wider than the screen.';
    if(over())return 'After an action. '+over();
  }
  return moved?'':'The controls change nothing on the screen.';
};
addEventListener('message',async(e)=>{
  const {html,css,js,base,test}=e.data;
  const s=document.createElement('style');s.textContent=base+css;document.head.append(s);
  document.body.innerHTML=html;
  const j=document.createElement('script');j.src=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
  j.onload=async()=>{new ResizeObserver(size).observe(document.body);size();send({started:true});if(test)send({checked:await check()})};
  document.body.append(j);
},{once:true});
document.addEventListener('click',(e)=>{const p=e.target.closest&&e.target.closest('[data-part]');if(p)send({part:String(p.dataset.part).slice(0,80)})});
send({ready:true});
})()`;
/** The policy inside the frame, on top of the one of the page. */
export const roomFor = (fingerprint: string): string => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src '${fingerprint}' blob:; style-src 'unsafe-inline'; font-src data:; img-src data:"></head><body><script>${BOOT}</script></body></html>`;

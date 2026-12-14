const $ = id => document.getElementById(id);
// ファイルを直接開くと、Chromeでは location.origin が "file://"、受信したメッセージの origin が "null" になる
const allowedOrigins = location.protocol === "file:" ? ["null", location.origin] : [location.origin];
const allowedOrigin = location.origin;
const messageTargetOrigin = location.protocol === "file:" ? "*" : allowedOrigin;

function showWaiting(){
  $("audienceWaiting").hidden=false;
  $("audienceNumber").textContent="";
  $("audienceImage").hidden=true;
  $("audienceImage").removeAttribute("src");
  $("audiencePalette").replaceChildren();
  $("audienceAnswer").hidden=true;
  $("audienceAnswerText").textContent="";
  $("audienceCredit").hidden=true;
}
function showFrame(frame){
  $("audienceWaiting").hidden=true;
  $("audienceNumber").textContent=((frame.number||"").match(/\d+/g)||[]).join(" / ");
  $("audienceNumber").setAttribute("aria-label",frame.number||"問題番号");
  $("audienceImage").src=frame.image;
  $("audienceImage").hidden=false;
  $("audienceCredit").hidden=!frame.credit;
  $("audienceAnswer").hidden=!frame.answer;
  $("audienceAnswerText").textContent=frame.answer||"";
  const root=$("audiencePalette");root.replaceChildren();
  root.style.setProperty("--palette-count",frame.palette.length);
  for(const item of frame.palette){
    const chip=document.createElement("div");chip.className="stageChip"+(item.revealed?" revealed":"");
    chip.setAttribute("aria-label",`色 ${item.index}${frame.showShares?"、"+item.share:""}${item.revealed?" 表示済み":""}`);
    const swatch=document.createElement("span");swatch.className="stageSwatch";swatch.style.background=item.color;chip.append(swatch);
    if(frame.showShares){const share=document.createElement("span");share.className="stageShare";share.textContent=item.share;chip.append(share);}
    root.append(chip);
  }
}
async function showJudge(message){
  if(!["correct","wrong"].includes(message.kind))return;
  QuizSound.flash($("audienceJudgeMark"),message.kind);
  if(!message.sound)return;
  const result=await QuizSound.play(message.kind,{force:true});
  if(result==="blocked"){
    $("audienceSoundUnlock").hidden=false;
    if(window.opener&&!window.opener.closed)window.opener.postMessage({type:"color-reveal-sound-blocked",kind:message.kind},messageTargetOrigin);
  }
}
window.addEventListener("message",event=>{
  if(!allowedOrigins.includes(event.origin)||event.source!==window.opener)return;
  const message=event.data;
  if(message?.type==="color-reveal-frame")showFrame(message.frame);
  if(message?.type==="color-reveal-hold"){showWaiting();$("audienceJudgeMark").hidden=true;}
  if(message?.type==="color-reveal-judge")showJudge(message);
});
// 一度クリックやキー操作があれば、以降はこの画面で効果音を鳴らせる
for(const type of ["pointerdown","keydown"])window.addEventListener(type,()=>{$("audienceSoundUnlock").hidden=true;},true);
$("audienceSoundUnlock").addEventListener("click",()=>{$("audienceSoundUnlock").hidden=true;});
QuizSound.preload();
window.addEventListener("keydown",event=>{
  if(event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.target?.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(event.target?.tagName))return;
  const command={ArrowRight:"next",ArrowLeft:"previous",o:"correct",x:"wrong"}[event.key]||null;
  if(!command||!window.opener||window.opener.closed)return;
  event.preventDefault();
  window.opener.postMessage({type:"color-reveal-command",command},messageTargetOrigin);
});
document.querySelector(".audienceView").addEventListener("dblclick",async event=>{
  if(event.target.closest("a"))return;
  try{
    if(document.fullscreenElement)await document.exitFullscreen();
    else await document.documentElement.requestFullscreen?.();
  }catch{}
});
if(window.opener&&!window.opener.closed)window.opener.postMessage({type:"color-reveal-ready"},messageTargetOrigin);
else showWaiting();

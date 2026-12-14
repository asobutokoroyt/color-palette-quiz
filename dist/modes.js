// タイトル画面・挑戦モード・司会モードの準備・問題群の保存（app.js の後に読み込む）

/* ---------- 画面の切り替え ---------- */
const VIEW_IDS=["titleView","modeSetupView","setupView","stageView","challengeView","resultView"];
function showView(id){
  if(document.fullscreenElement&&!$(id).contains(document.fullscreenElement))document.exitFullscreen?.().catch(()=>{});
  if(id!=="challengeView")stopChallengeTimers();
  for(const view of VIEW_IDS)$(view).hidden=view!==id;
  if(id!=="stageView")sendAudience({type:"color-reveal-hold"});
  if(id==="titleView")renderTitle();
  if(id==="setupView"){renderQueue();renderSavedSets();}
  scrollTo(0,0);
}
function renderTitle(){
  $("titleTotal").textContent=state.candidates.filter(c=>c.asset).length||"—";
  $("titleSetCount").textContent=readSets().length;
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function shuffle(list){
  const copy=list.slice();
  for(let i=copy.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[copy[i],copy[j]]=[copy[j],copy[i]];}
  return copy;
}

/* ---------- 問題群の保存（ブラウザーに保存） ---------- */
const SET_STORE_KEY="colorRevealQuiz.questionSets.v1";
function readSets(){
  try{
    const data=JSON.parse(localStorage.getItem(SET_STORE_KEY)||"[]");
    return Array.isArray(data)?data.filter(set=>set&&typeof set.id==="string"&&typeof set.name==="string"&&Array.isArray(set.questions)):[];
  }catch{return [];}
}
function writeSets(sets){localStorage.setItem(SET_STORE_KEY,JSON.stringify(sets));}
// 色分けは同じ値が続くので、ランレングスで小さくしてから保存する
function packLabels(labels){
  const out=[];
  for(let i=0;i<labels.length;){
    const value=labels[i];let run=1;
    while(i+run<labels.length&&labels[i+run]===value)run++;
    out.push(value);
    let n=run;while(n>=128){out.push((n&127)|128);n>>>=7;}out.push(n);
    i+=run;
  }
  return "rle1:"+encodeBytes(Uint8Array.from(out));
}
function unpackLabels(text,size){
  if(typeof text!=="string")throw Error("保存した問題群の色分けが壊れています。");
  if(!text.startsWith("rle1:"))return decodeBytes(text);
  const bytes=decodeBytes(text.slice(5)),out=new Uint8Array(size);
  let o=0,i=0;
  while(i<bytes.length){
    const value=bytes[i++];let n=0,shift=0,b;
    do{b=bytes[i++];n+=(b&127)*2**shift;shift+=7;}while(b&128&&i<bytes.length);
    if(o+n>size)throw Error("保存した問題群の色分けが壊れています。");
    out.fill(value,o,o+n);o+=n;
  }
  if(o!==size)throw Error("保存した問題群の色分けが壊れています。");
  return out;
}
function setToQuestions(set){
  return parsePlaylistQuestions(set.questions.map(q=>({...q,labels:unpackLabels(q.labels,q.width*q.height)})));
}
function formatDate(iso){
  const d=new Date(iso);if(Number.isNaN(d.getTime()))return "";
  return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}
function nextDefaultName(sets){
  const names=new Set(sets.map(set=>set.name));let n=1;
  while(names.has(`問題群${n}`))n++;
  return `問題群${n}`;
}

/* ---------- オリジナル問題の作成 ---------- */
let editingSetId=null;
function currentSetName(){return $("setNameInput").value.trim()||$("setNameInput").placeholder;}
function confirmDiscard(){
  return !state.playlist.length||!queueHasUnsavedChanges()||confirm("保存していない変更があります。破棄してよろしいですか？");
}
function resetQueueTo(questions){
  queueHistory.length=0;
  state.playlist=questions;state.playlistIndex=-1;
  queueRevision=queueNextRevision++;queueSavedRevision=queueRevision;
}
function renderSavedSets(){
  const sets=readSets(),root=$("savedSetList");root.replaceChildren();
  $("savedSetEmpty").hidden=sets.length>0;
  $("setNameInput").placeholder=editingSetId&&sets.find(s=>s.id===editingSetId)?.name||nextDefaultName(sets);
  for(const set of sets){
    const row=document.createElement("li");row.className="savedSetItem"+(set.id===editingSetId?" editing":"");
    const open=document.createElement("button");open.type="button";open.className="savedSetOpen";
    const name=document.createElement("strong");name.textContent=set.name;
    const meta=document.createElement("small");meta.textContent=`${set.questions.length}問 ・ ${formatDate(set.updatedAt)}${set.id===editingSetId?" ・ 編集中":""}`;
    open.append(name,meta);open.setAttribute("aria-label",`${set.name}を開いて編集する`);
    open.onclick=()=>openSet(set.id);
    const remove=document.createElement("button");remove.type="button";remove.className="smallLink dangerLink";remove.textContent="削除";
    remove.setAttribute("aria-label",`${set.name}を削除する`);
    remove.onclick=()=>deleteSet(set.id);
    row.append(open,remove);root.append(row);
  }
}
function saveCurrentSet(){
  if(!state.playlist.length){note("問題を1問以上追加してから保存してください。");return;}
  const sets=readSets(),name=currentSetName();
  const clash=sets.find(set=>set.name===name&&set.id!==editingSetId);
  if(clash&&!confirm(`「${name}」という問題群はすでにあります。上書きしますか？`))return;
  const id=editingSetId||clash?.id||`set-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,7)}`;
  const record={id,name,updatedAt:new Date().toISOString(),questions:state.playlist.map(item=>({...item,labels:packLabels(item.labels)}))};
  const rest=sets.filter(set=>set.id!==id&&set.id!==clash?.id);
  try{writeSets([record,...rest]);}
  catch{note("保存できませんでした。ブラウザーの保存容量が足りない可能性があります。「ファイルに書き出す」で保存してください。");return;}
  editingSetId=id;$("setNameInput").value=name;
  queueSavedRevision=queueRevision;
  renderQueue();renderSavedSets();
  note(`「${name}」を保存しました（${record.questions.length}問）。挑戦モード・司会モードの「保存した問題群」から遊べます。`);
}
function openSet(id){
  const set=readSets().find(s=>s.id===id);if(!set)return renderSavedSets();
  if(id===editingSetId&&!queueHasUnsavedChanges())return;
  if(!confirmDiscard())return;
  try{resetQueueTo(setToQuestions(set));}
  catch(error){note(error.message||"問題群を開けませんでした。");return;}
  editingSetId=set.id;$("setNameInput").value=set.name;
  renderQueue();renderSavedSets();note(`「${set.name}」を開きました。変更したら「この名前で保存」を押してください。`);
}
function deleteSet(id){
  const sets=readSets(),set=sets.find(s=>s.id===id);if(!set)return;
  if(!confirm(`「${set.name}」を削除しますか？ 元に戻せません。`))return;
  try{writeSets(sets.filter(s=>s.id!==id));}catch{}
  if(editingSetId===id){editingSetId=null;queueSavedRevision=-1;}
  renderQueue();renderSavedSets();note(`「${set.name}」を削除しました。`);
}
function startNewSet(){
  if(!confirmDiscard())return;
  resetQueueTo([]);editingSetId=null;$("setNameInput").value="";
  renderQueue();renderSavedSets();note("新しい問題群を作ります。問題を選んで追加してください。");
  $("setNameInput").focus();
}
// app.js の importQueue から呼ばれる：読み込んだファイルは新しい問題群として扱う
function onQueueImported(fileName){
  editingSetId=null;
  $("setNameInput").value=fileName.replace(/\.json$/i,"").replace(/^(?:色が戻るクイズ|カラーパレットクイズ)_/,"").slice(0,40);
  queueSavedRevision=-1;
  setTimeout(renderSavedSets);
}
const baseRenderQueueForSets=renderQueue;
renderQueue=function(){baseRenderQueueForSets();$("saveSetBtn").disabled=!state.playlist.length;};
$("saveSetBtn").addEventListener("click",saveCurrentSet);
$("newSetBtn").addEventListener("click",startNewSet);
$("setNameInput").addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.isComposing){event.preventDefault();saveCurrentSet();}});
$("createBackBtn").addEventListener("click",()=>showView("titleView"));

/* ---------- 挑戦モード・司会モードの準備 ---------- */
const COUNT_OPTIONS=[5,10,20,30];
const CUSTOM_COUNT_MAX=100;
// 絵文字のカテゴリーは Unicode 公式の大分類（candidates.json の unicodeGroup）を使う。
// 「さらに細かく」は日本語のジャンル（genre：公式の細分類をまとめたもの）で絞る。
const EMOJI_GROUPS=[
  {id:"smileys",label:"顔・感情",unicode:"Smileys & Emotion"},
  {id:"people",label:"人・からだ",unicode:"People & Body"},
  {id:"nature",label:"動物・自然",unicode:"Animals & Nature"},
  {id:"food",label:"食べ物・飲み物",unicode:"Food & Drink"},
  {id:"travel",label:"旅行・場所",unicode:"Travel & Places"},
  {id:"activities",label:"活動",unicode:"Activities"},
  {id:"objects",label:"物",unicode:"Objects"},
  {id:"symbols",label:"記号",unicode:"Symbols"}
];
function categoryGroups(){
  const known=new Set([...EMOJI_GROUPS.map(g=>g.unicode),"Flags"]);
  const groups=EMOJI_GROUPS.map(g=>({...g,test:c=>c.category==="emoji"&&c.unicodeGroup===g.unicode}));
  if(state.candidates.some(c=>c.category==="emoji"&&!known.has(c.unicodeGroup)))
    groups.push({id:"emojiOther",label:"その他の絵文字",test:c=>c.category==="emoji"&&!known.has(c.unicodeGroup)});
  // 公式の「旗」には国・地域の旗と、🏁🚩などの旗の絵文字の両方が入る
  groups.push({id:"flag",label:"旗",flag:true,test:c=>c.category==="flag"||c.unicodeGroup==="Flags"});
  return groups;
}
function inCategoryGroup(group,c){return group.test(c);}
// 「さらに細かく」で使う名前。公式の分類と日本語ジャンルがずれる2か所だけ言い換える
function fineGenre(c){
  if(c.category==="emoji"&&c.unicodeGroup==="Flags")return "旗の絵文字";
  if(c.category==="emoji"&&c.unicodeSubgroup==="time")return "時計・時間";
  return c.genre;
}
const DIFFICULTY_OPTIONS=["入門","易","中","やや難","難"];
const modeSetup={mode:"challenge",source:"random",count:10,customCount:"",categories:new Set(),genre:"",difficulties:new Set(["入門","易","中"]),setId:null};
let lastStart=null;

function makeChip(label,pressed,onclick){
  const button=document.createElement("button");button.type="button";button.className="choiceChip";
  button.textContent=label;button.setAttribute("aria-pressed",String(pressed));button.onclick=onclick;
  return button;
}
function selectedGroups(){return categoryGroups().filter(g=>modeSetup.categories.has(g.id));}
function inSelectedCategories(c){
  const groups=selectedGroups();
  return !groups.length||groups.some(g=>inCategoryGroup(g,c));
}
function choicePool(){
  return state.candidates.filter(c=>c.asset
    &&inSelectedCategories(c)
    &&(!modeSetup.genre||fineGenre(c)===modeSetup.genre)
    &&modeSetup.difficulties.has(c.difficulty));
}
// 自由入力が空なら選んだボタンの数、正しい数ならその数、それ以外は null
function effectiveCount(){
  const text=modeSetup.customCount.trim();
  if(!text)return modeSetup.count;
  const n=Number(text);
  return Number.isInteger(n)&&n>=1&&n<=CUSTOM_COUNT_MAX?n:null;
}
function renderGenreChoice(){
  const select=$("genreChoice");select.replaceChildren();
  const any=document.createElement("option");any.value="";any.textContent="すべて";select.append(any);
  // 選んだカテゴリーの中に複数のジャンル・地域があるときだけ、さらに絞れるようにする
  const items=state.candidates.filter(c=>c.asset&&inSelectedCategories(c)&&modeSetup.difficulties.has(c.difficulty));
  const sections=[["emoji","絵文字のジャンル"],["flag","旗の地域"]].map(([category,label])=>{
    const inCategory=items.filter(c=>c.category===category);
    return {label,inCategory,genres:[...new Set(inCategory.map(fineGenre).filter(Boolean))]};
  }).filter(s=>s.genres.length);
  const useGroups=sections.length>1;
  for(const section of sections){
    const parent=useGroups?Object.assign(document.createElement("optgroup"),{label:section.label}):select;
    for(const genre of section.genres){
      const option=document.createElement("option");option.value=genre;
      option.textContent=`${genre}（${section.inCategory.filter(c=>fineGenre(c)===genre).length}）`;parent.append(option);
    }
    if(useGroups)select.append(parent);
  }
  const genreCount=sections.reduce((n,s)=>n+s.genres.length,0);
  $("genreRow").hidden=genreCount<2;
  if(genreCount<2||![...select.options].some(o=>o.value===modeSetup.genre))modeSetup.genre="";
  select.value=modeSetup.genre;
}
function renderModeSetup(){
  const isHost=modeSetup.mode==="host";
  $("modeSetupKicker").textContent=isHost?"司会モード":"挑戦モード";
  $("hostSetupHint").hidden=!isHost;
  $("sourceRandomTab").setAttribute("aria-pressed",String(modeSetup.source==="random"));
  $("sourceSetTab").setAttribute("aria-pressed",String(modeSetup.source==="set"));
  $("sourceRandom").hidden=modeSetup.source!=="random";
  $("sourceSet").hidden=modeSetup.source!=="set";
  $("modeSetupError").textContent="";
  const counts=$("countChoices");counts.replaceChildren();
  const usingCustom=!!modeSetup.customCount.trim();
  for(const n of COUNT_OPTIONS)counts.append(makeChip(`${n}問`,!usingCustom&&modeSetup.count===n,()=>{modeSetup.count=n;modeSetup.customCount="";$("customCount").value="";renderModeSetup();}));
  const count=effectiveCount();
  $("customCountError").hidden=count!==null;
  $("customCount").classList.toggle("isActive",usingCustom);
  $("customCount").setAttribute("aria-invalid",String(count===null));
  const categories=$("categoryChoices");categories.replaceChildren();
  const levelOk=state.candidates.filter(c=>c.asset&&modeSetup.difficulties.has(c.difficulty));
  const allChip=makeChip("すべて",!modeSetup.categories.size,()=>{modeSetup.categories.clear();renderModeSetup();});
  allChip.classList.add("allChip");categories.append(allChip);
  for(const group of categoryGroups()){
    const chip=makeChip(group.label,modeSetup.categories.has(group.id),()=>{
      if(modeSetup.categories.has(group.id))modeSetup.categories.delete(group.id);else modeSetup.categories.add(group.id);
      renderModeSetup();
    });
    const n=levelOk.filter(c=>inCategoryGroup(group,c)).length;
    const badge=document.createElement("small");badge.textContent=n;chip.append(badge);
    chip.setAttribute("aria-label",`${group.label}（${n}問）`);
    if(group.flag)chip.classList.add("flagChip");
    categories.append(chip);
  }
  renderGenreChoice();
  const difficulties=$("difficultyChoices");difficulties.replaceChildren();
  for(const level of DIFFICULTY_OPTIONS){
    difficulties.append(makeChip(level,modeSetup.difficulties.has(level),()=>{
      if(modeSetup.difficulties.has(level)){if(modeSetup.difficulties.size>1)modeSetup.difficulties.delete(level);}
      else modeSetup.difficulties.add(level);
      renderModeSetup();
    }));
  }
  const pool=choicePool().length;
  $("poolNote").textContent=!pool?"条件に合う問題がありません。条件を広げてください。"
    :count===null?`条件に合う問題は${pool}問です。問題数を1〜100で入れてください。`
    :pool<count?`条件に合う問題は${pool}問です。${pool}問すべてをランダムな順で出題します。`
    :`条件に合う${pool}問から、${count}問をランダムに出題します。`;
  const sets=readSets(),list=$("modeSetList");list.replaceChildren();
  $("modeSetEmpty").hidden=sets.length>0;
  if(!sets.some(s=>s.id===modeSetup.setId))modeSetup.setId=sets[0]?.id||null;
  for(const set of sets){
    const button=document.createElement("button");button.type="button";button.className="modeSetItem";
    button.setAttribute("role","radio");button.setAttribute("aria-checked",String(set.id===modeSetup.setId));
    const name=document.createElement("strong");name.textContent=set.name;
    const meta=document.createElement("small");meta.textContent=`${set.questions.length}問 ・ 保存した順に出題 ・ ${formatDate(set.updatedAt)}`;
    button.append(name,meta);button.onclick=()=>{modeSetup.setId=set.id;renderModeSetup();};
    list.append(button);
  }
  $("modeStartBtn").disabled=modeSetup.source==="random"?!pool||count===null:!modeSetup.setId;
}
function openModeSetup(mode){
  modeSetup.mode=mode;
  showView("modeSetupView");renderModeSetup();
  $("modeStartBtn").focus({preventScroll:true});
}
function candidateToQuestion(c){
  return {image:c.asset,imageName:`${c.answer}（${c.category==="emoji"?"絵文字":"旗"}）`,answer:c.answer,aliases:c.aliases.join("、"),
    questionKind:c.category,artwork:c.artwork||null,category:c.category,activeId:c.id,groupCount:c.groupCount||c.palette?.length||3};
}
function buildQuestions(config){
  if(config.source==="set"){
    const set=readSets().find(s=>s.id===config.setId);
    if(!set)throw Error("選んだ問題群が見つかりません。");
    return setToQuestions(set);
  }
  return shuffle(choicePoolFor(config)).slice(0,config.count).map(candidateToQuestion);
}
function choicePoolFor(config){
  const saved={categories:modeSetup.categories,genre:modeSetup.genre,difficulties:modeSetup.difficulties};
  Object.assign(modeSetup,{categories:config.categories,genre:config.genre,difficulties:config.difficulties});
  const pool=choicePool();Object.assign(modeSetup,saved);return pool;
}
async function startMode(config){
  let questions;
  try{questions=buildQuestions(config);if(!questions.length)throw Error("出題できる問題がありません。");}
  catch(error){$("modeSetupError").textContent=error.message;return;}
  lastStart=config;
  if(config.mode==="host"){
    state.stageList=questions;state.playlistIndex=-1;
    openAudienceWindow();
    await goToPlaylistQuestion(0);
    if($("stageView").hidden)$("modeSetupError").textContent="問題を読み込めませんでした。もう一度お試しください。";
  }else startChallenge(questions);
}
$("modeStartBtn").addEventListener("click",()=>{
  if($("modeStartBtn").disabled)return;
  const count=effectiveCount();if(count===null){$("customCount").focus();return;}
  startMode({mode:modeSetup.mode,source:modeSetup.source,count,categories:new Set(modeSetup.categories),genre:modeSetup.genre,difficulties:new Set(modeSetup.difficulties),setId:modeSetup.setId});
});
$("sourceRandomTab").addEventListener("click",()=>{modeSetup.source="random";renderModeSetup();});
$("sourceSetTab").addEventListener("click",()=>{modeSetup.source="set";renderModeSetup();});
$("genreChoice").addEventListener("change",e=>{modeSetup.genre=e.target.value;renderModeSetup();});
$("customCount").addEventListener("input",e=>{modeSetup.customCount=e.target.value;renderModeSetup();});
$("customCount").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();$("modeStartBtn").click();}});
$("modeSetupBackBtn").addEventListener("click",()=>showView("titleView"));
$("goChallengeBtn").addEventListener("click",()=>openModeSetup("challenge"));
$("goHostBtn").addEventListener("click",()=>openModeSetup("host"));
$("goCreateBtn").addEventListener("click",()=>showView("setupView"));

/* ---------- 挑戦モード ---------- */
const REVEAL_STEP_MS=420;
const challenge={list:[],index:0,results:[],q:null,phase:"palette",revealed:new Set(),lastRevealed:-1,solved:false,finished:false,busy:false,attempts:0,solvedAt:0,token:0};
const challengeCanvas=$("challengeCanvas"),challengeCtx=challengeCanvas.getContext("2d");
const workCanvas=document.createElement("canvas"),workCtx=workCanvas.getContext("2d",{willReadFrequently:true});

function stopChallengeTimers(){challenge.token++;challenge.busy=false;}
async function decodePixels(src){
  const image=new Image();
  image.src=window.COLOR_REVEAL_PACKAGE?.assets?.[src]||src;
  await image.decode();
  workCanvas.width=image.naturalWidth;workCanvas.height=image.naturalHeight;
  workCtx.clearRect(0,0,workCanvas.width,workCanvas.height);workCtx.drawImage(image,0,0);
  return workCtx.getImageData(0,0,workCanvas.width,workCanvas.height);
}
function makeThumb(pixels){
  workCanvas.width=pixels.width;workCanvas.height=pixels.height;workCtx.putImageData(pixels,0,0);
  const scale=Math.min(1,120/Math.max(pixels.width,pixels.height));
  const thumb=document.createElement("canvas");thumb.width=Math.max(1,Math.round(pixels.width*scale));thumb.height=Math.max(1,Math.round(pixels.height*scale));
  const ctx=thumb.getContext("2d");ctx.imageSmoothingEnabled=scale<1;ctx.drawImage(workCanvas,0,0,thumb.width,thumb.height);
  return thumb.toDataURL("image/png");
}
async function prepareQuestion(item){
  const pixels=await decodePixels(item.image);
  let labels,groups;
  if(item.labels){
    if(pixels.width!==item.width||pixels.height!==item.height)throw Error("問題群の画像と色分けのサイズが一致しません。");
    labels=item.labels;groups=item.groups.map(g=>({rgb:g.rgb.slice(),count:0}));countGroups(pixels,labels,groups);
  }else({labels,groups}=analyzePixels(pixels,item.groupCount||3));
  const total=groups.reduce((n,g)=>n+g.count,0);
  // 割合が少ない色から順に戻す
  const order=groups.map((g,i)=>i).sort((a,b)=>groups[a].count-groups[b].count||a-b);
  return {...item,pixels,labels,groups,total,order};
}
function paintChallenge(){
  const q=challenge.q;if(!q)return;
  const {pixels,labels,groups}=q;
  if(challengeCanvas.width!==pixels.width||challengeCanvas.height!==pixels.height){challengeCanvas.width=pixels.width;challengeCanvas.height=pixels.height;}
  if(challenge.revealed.size===groups.length){challengeCtx.putImageData(pixels,0,0);return;}
  const output=challengeCtx.createImageData(pixels.width,pixels.height),src=pixels.data,dst=output.data;
  for(let i=0;i<labels.length;i++)if(challenge.revealed.has(labels[i])){const n=i*4;dst[n]=src[n];dst[n+1]=src[n+1];dst[n+2]=src[n+2];dst[n+3]=src[n+3];}
  challengeCtx.putImageData(output,0,0);
}
function questionTitle(kind){return kind==="flag"?"どこの国・地域の旗でしょう？":kind==="emoji"?"何の絵文字でしょう？":"何の絵でしょう？";}
function renderChallenge(){
  const q=challenge.q,total=challenge.list.length;
  $("challengeNumber").textContent=`第${challenge.index+1}問 / 全${total}問`;
  $("challengeScore").textContent=challenge.results.filter(r=>r.correct).length;
  if(!q)return;
  $("challengeQuestion").textContent=questionTitle(q.questionKind);
  $("challengeCredit").hidden=!(q.artwork==="twemoji"||q.questionKind==="emoji");
  const showShares=challenge.phase!=="palette";
  const root=$("challengePalette");root.replaceChildren();
  root.style.setProperty("--palette-count",q.groups.length);
  q.groups.forEach((group,i)=>{
    const chip=document.createElement("div");
    chip.className="stageChip"+(challenge.revealed.has(i)?" revealed":"")+(i===challenge.lastRevealed?" justRevealed":"");
    const share=formatShare(group.count,q.total);
    chip.setAttribute("aria-label",`色 ${i+1}${showShares?"、"+share:""}${challenge.revealed.has(i)?" 表示済み":""}`);
    const swatch=document.createElement("span");swatch.className="stageSwatch";swatch.style.background=hex(group.rgb);chip.append(swatch);
    if(showShares){const badge=document.createElement("span");badge.className="stageShare";badge.textContent=share;chip.append(badge);}
    root.append(chip);
  });
  const all=challenge.revealed.size===q.groups.length;
  $("challengeStatus").textContent=challenge.finished?(challenge.solved?"正解！":"正解はこちら")
    :challenge.solved?"正解！ 残りの色を戻します…"
    :challenge.phase==="palette"?"使われている色から推理しよう。わかったら答えを入力！"
    :challenge.phase==="shares"?"これが各色の割合です。「次へ」で少ない色から順に戻ります。"
    :all?"すべての色が戻りました。わかったら答えを入力！":`${challenge.revealed.size} / ${q.groups.length} 色が戻りました`;
  $("challengeAnswerCard").hidden=!challenge.finished;
  $("challengeAnswerText").textContent=q.answer||"（正解が未設定です）";
  const last=challenge.index>=total-1;
  $("challengeNextBtn").textContent=challenge.finished?(last?"結果を見る →":"次の問題へ →"):all&&!challenge.solved?"答えを見る":"次へ";
  $("challengeNextBtn").disabled=challenge.busy;
  const locked=challenge.solved||challenge.finished||challenge.busy;
  $("challengeInput").disabled=locked;$("challengeSubmitBtn").disabled=locked;
}
function popArt(){
  const art=$("challengeArt");art.classList.remove("don");void art.offsetWidth;art.classList.add("don");
}
function showJudge(correct){
  const kind=correct?"correct":"wrong";
  QuizSound.flash($("judgeMark"),kind);
  QuizSound.play(kind);
}
async function loadChallengeQuestion(index){
  const token=++challenge.token;
  challenge.index=index;challenge.q=null;challenge.busy=true;
  Object.assign(challenge,{phase:"palette",revealed:new Set(),lastRevealed:-1,solved:false,finished:false,attempts:0,solvedAt:0});
  $("judgeMark").hidden=true;$("challengeLoading").hidden=false;$("challengePalette").replaceChildren();
  challengeCtx.clearRect(0,0,challengeCanvas.width,challengeCanvas.height);
  $("challengeInput").value="";renderChallenge();
  try{
    const q=await prepareQuestion(challenge.list[index]);
    if(token!==challenge.token)return;
    challenge.q=q;
  }catch(error){
    if(token!==challenge.token)return;
    console.error(error);
    challenge.q=null;challenge.busy=false;$("challengeLoading").hidden=true;
    challenge.results.push({answer:challenge.list[index].answer,correct:false,skipped:true,colorsAtSolve:0,colors:0,thumb:""});
    $("challengeStatus").textContent="この問題を読み込めませんでした。次の問題に進みます。";
    await wait(1200);
    if(token===challenge.token)nextChallengeQuestion();
    return;
  }
  challenge.busy=false;$("challengeLoading").hidden=true;
  paintChallenge();renderChallenge();
  $("challengeInput").focus({preventScroll:true});
}
function revealNextColor(){
  const q=challenge.q;const next=q.order.find(i=>!challenge.revealed.has(i));
  if(next===undefined)return false;
  challenge.phase="revealing";challenge.revealed.add(next);challenge.lastRevealed=next;
  paintChallenge();popArt();renderChallenge();
  return true;
}
function finishChallengeQuestion(correct){
  const q=challenge.q;
  challenge.finished=true;challenge.busy=false;challenge.phase="revealing";
  q.groups.forEach((_,i)=>challenge.revealed.add(i));challenge.lastRevealed=-1;
  paintChallenge();
  challenge.results.push({answer:q.answer,correct,colorsAtSolve:challenge.solvedAt,colors:q.groups.length,attempts:challenge.attempts,thumb:makeThumb(q.pixels)});
  renderChallenge();
  $("challengeNextBtn").focus({preventScroll:true});
}
function nextChallengeQuestion(){
  if(challenge.index>=challenge.list.length-1)showResults();
  else loadChallengeQuestion(challenge.index+1);
}
function challengeNext(){
  if(challenge.busy||!challenge.q)return;
  if(challenge.finished)return nextChallengeQuestion();
  if(challenge.phase==="palette"){challenge.phase="shares";renderChallenge();return;}
  if(!revealNextColor())finishChallengeQuestion(false);
}
async function revealRestAfterCorrect(){
  const token=challenge.token;challenge.busy=true;renderChallenge();
  await wait(700);
  if(challenge.phase==="palette"&&token===challenge.token){challenge.phase="shares";renderChallenge();await wait(REVEAL_STEP_MS);}
  while(token===challenge.token&&revealNextColor())await wait(REVEAL_STEP_MS);
  if(token!==challenge.token)return;
  await wait(250);
  if(token===challenge.token)finishChallengeQuestion(true);
}
function normalizeAnswer(text){
  return text.normalize("NFKC").toLocaleLowerCase("ja")
    .replace(/[ァ-ヶ]/g,c=>String.fromCharCode(c.charCodeAt(0)-0x60))
    .replace(/[\s・･、。,.!?！？「」『』()（）［］\[\]'"`~〜～\-‐‑–—―]/g,"");
}
function answerForms(text){
  const plain=normalizeAnswer(text),trimmed=plain.replace(/(の)?(国旗|旗|絵文字)$/,"");
  return trimmed&&trimmed!==plain?[plain,trimmed]:[plain];
}
function isCorrectAnswer(input,q){
  const accepted=new Set([q.answer,...String(q.aliases||"").split(/[、,，\n]/)].map(s=>s.trim()).filter(Boolean).flatMap(answerForms));
  return answerForms(input).some(form=>form&&accepted.has(form));
}
function submitChallengeAnswer(){
  const input=$("challengeInput"),value=input.value.trim();
  if(!challenge.q||challenge.busy||challenge.solved||challenge.finished)return;
  if(!value){challengeNext();return;}
  challenge.attempts++;
  if(isCorrectAnswer(value,challenge.q)){
    challenge.solved=true;challenge.solvedAt=challenge.revealed.size;
    showJudge(true);revealRestAfterCorrect();
  }else{
    showJudge(false);input.select();
  }
}
function startChallenge(questions){
  challenge.list=questions;challenge.results=[];
  showView("challengeView");
  loadChallengeQuestion(0);
}
function showResults(){
  stopChallengeTimers();
  const results=challenge.results,correct=results.filter(r=>r.correct).length;
  $("resultCorrect").textContent=correct;$("resultTotal").textContent=results.length;
  const root=$("resultList");root.replaceChildren();
  results.forEach((result,i)=>{
    const row=document.createElement("li");row.className="resultItem "+(result.correct?"isCorrect":"isWrong");
    const mark=document.createElement("span");mark.className="resultMark";mark.textContent=result.correct?"○":"×";
    mark.setAttribute("aria-label",result.correct?"正解":"不正解");
    const thumb=document.createElement("img");thumb.className="resultThumb";thumb.alt="";if(result.thumb)thumb.src=result.thumb;else thumb.hidden=true;
    const text=document.createElement("div");text.className="resultText";
    const name=document.createElement("strong");name.textContent=`${i+1}. ${result.answer||"（正解未設定）"}`;
    const detail=document.createElement("small");
    detail.textContent=result.skipped?"読み込めなかったためスキップ":result.correct?(result.colorsAtSolve===0?"色が戻る前に正解！":`${result.colorsAtSolve} / ${result.colors} 色の時点で正解`):"不正解";
    text.append(name,detail);row.append(mark,thumb,text);root.append(row);
  });
  showView("resultView");
  $("resultRetryBtn").focus({preventScroll:true});
}
$("challengeNextBtn").addEventListener("click",challengeNext);
$("challengeForm").addEventListener("submit",event=>{event.preventDefault();submitChallengeAnswer();});
$("challengeQuitBtn").addEventListener("click",()=>{
  const playing=challenge.results.length<challenge.list.length;
  if(playing&&!confirm("挑戦をやめてタイトルに戻りますか？"))return;
  showView("titleView");
});
document.addEventListener("keydown",event=>{
  if($("challengeView").hidden||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.isComposing)return;
  if(event.target===$("challengeInput")||["INPUT","TEXTAREA","SELECT","BUTTON"].includes(event.target?.tagName))return;
  if(event.key==="ArrowRight"||event.key==="Enter"){event.preventDefault();challengeNext();}
});
$("resultTitleBtn").addEventListener("click",()=>showView("titleView"));
$("resultRetryBtn").addEventListener("click",()=>{if(lastStart)startMode({...lastStart,mode:"challenge"});});

/* ---------- 効果音のオン・オフ（挑戦モード・司会モード共通の設定） ---------- */
function renderSoundToggles(){for(const id of ["challengeSoundBtn","stageSoundBtn"])QuizSound.renderToggle($(id));}
for(const id of ["challengeSoundBtn","stageSoundBtn"]){
  $(id).addEventListener("click",()=>{QuizSound.setEnabled(!QuizSound.enabled());renderSoundToggles();});
}
window.addEventListener("storage",event=>{if(event.key==="colorRevealQuiz.sound")renderSoundToggles();});
QuizSound.preload();renderSoundToggles();

/* ---------- 起動 ---------- */
renderQueue();renderSavedSets();renderTitle();

// ○×の効果音（操作画面と回答者用画面で共通）
// 音声ファイルを <audio> で鳴らす（ファイルを直接開いたときも読める）。読めないときはブラウザで作る簡単な音で代用する。
const QuizSound=(()=>{
  const FILES={correct:"sounds/クイズ正解2.mp3",wrong:"sounds/クイズ不正解1.mp3"};
  const STORE_KEY="colorRevealQuiz.sound";
  const players={};
  let synth=null;
  function enabled(){try{return localStorage.getItem(STORE_KEY)!=="off";}catch{return true;}}
  function setEnabled(on){try{localStorage.setItem(STORE_KEY,on?"on":"off");}catch{}}
  function player(kind){
    if(!players[kind]){const audio=new Audio(FILES[kind]);audio.preload="auto";players[kind]=audio;}
    return players[kind];
  }
  function preload(){player("correct");player("wrong");}
  // 代わりの音：正解は高い2音（ピンポン）、不正解は低いブザー
  function beep(kind){
    const Ctx=window.AudioContext||window.webkitAudioContext;if(!Ctx)return false;
    synth=synth||new Ctx();synth.resume?.();
    const now=synth.currentTime;
    const tones=kind==="correct"?[[880,0,.16],[1175,.17,.42]]:[[155,0,.55]];
    for(const [freq,start,end] of tones){
      const osc=synth.createOscillator(),gain=synth.createGain();
      osc.type=kind==="correct"?"sine":"square";osc.frequency.value=freq;
      gain.gain.setValueAtTime(.0001,now+start);
      gain.gain.exponentialRampToValueAtTime(kind==="correct"?.35:.18,now+start+.02);
      gain.gain.exponentialRampToValueAtTime(.0001,now+end);
      osc.connect(gain).connect(synth.destination);osc.start(now+start);osc.stop(now+end+.02);
    }
    return true;
  }
  // 戻り値："file"（音声ファイル）/"beep"（代わりの音）/"off"（音なし設定）/"blocked"（ブラウザが自動再生を止めた）
  async function play(kind,{force=false}={}){
    if(!FILES[kind])return "off";
    if(!force&&!enabled())return "off";
    const audio=player(kind);
    try{audio.pause();audio.currentTime=0;await audio.play();return "file";}
    catch(error){
      if(error?.name==="NotAllowedError")return "blocked";
      return beep(kind)?"beep":"blocked";
    }
  }
  // ○×の大きなマークを一瞬出す（el は .judgeMark の要素）
  const flashTimers=new WeakMap();
  function flash(el,kind){
    if(!el)return;
    clearTimeout(flashTimers.get(el));
    const correct=kind==="correct";
    el.hidden=false;el.className="judgeMark "+(correct?"isCorrect":"isWrong");
    el.textContent=correct?"○":"×";void el.offsetWidth;el.classList.add("show");
    flashTimers.set(el,setTimeout(()=>{el.hidden=true;},correct?1300:900));
  }
  // 音あり・なしのボタンの表示をそろえる
  function renderToggle(button){
    if(!button)return;
    const on=enabled();
    button.setAttribute("aria-pressed",String(on));
    button.textContent=on?"🔊 音あり":"🔇 音なし";
    button.title=on?"押すと効果音を消します":"押すと効果音を鳴らします";
  }
  return {enabled,setEnabled,play,preload,beep,flash,renderToggle,FILES};
})();

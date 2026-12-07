// ---------- settings ----------
const EFFECTS = {
  normal:   {label:"Normal",       rate:1,    ring:0},
  helium:   {label:"Helium",       rate:1.65, ring:0},
  hexa:     {label:"Hexafluoride", rate:0.68, ring:0},
  robot:    {label:"Robot",        rate:1,    ring:55},
  bigrobot: {label:"Big Robot",    rate:0.72, ring:32}
};
const TTS = {normal:[1,1], helium:[2,1.1], hexa:[0.1,0.8], robot:[0.3,0.9], bigrobot:[0,0.7]}; // AI voice [pitch, rate]
const LANGS = {
  en:["English","en-US"], sw:["Swahili","sw-KE"], fr:["French","fr-FR"], es:["Spanish","es-ES"], ar:["Arabic","ar-SA"],
  de:["German","de-DE"], pt:["Portuguese","pt-PT"], zh:["Chinese","zh-CN"], hi:["Hindi","hi-IN"], ja:["Japanese","ja-JP"]
};
const $ = id => document.getElementById(id);
const say = t => $("status").textContent = t;
const AC = window.AudioContext || window.webkitAudioContext;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

// ---------- link options ----------
const q = new URLSearchParams(location.search);
const ADMIN = q.has("admin");                                      // owner page: ?admin
const VOICE = (q.get("voice") || "voice").replace(/[^\w-]/g, "");  // files: voice.wav + voice.json
let effect = EFFECTS[q.get("effect")] ? q.get("effect") : "normal";
let lang = /^(orig|[a-z]{2})$/.test(q.get("lang") || "") ? q.get("lang") : "orig";

let buffer = null;                    // the owner's voice (audio)
let data = {source:"en", texts:{}, ai:{text:"", lang:"en"}};   // the owner's words: original text + translations
let rec = null, recog = null;
let aiMode = false;                   // true while the AI message is the selected voice
let loaded = false;                   // true once the owner's files have been read
const want = new Set();               // owner: languages to translate into

// ---------- links and screen refresh ----------
function tagUrl(k = effect, l = lang){
  const u = new URL(location.href); u.hash = "";
  u.search = "?effect=" + k + (l !== "orig" ? "&lang=" + l : "") + (VOICE !== "voice" ? "&voice=" + VOICE : "");
  return u.href;
}
const codes = () => Object.keys(data.texts).filter(c => LANGS[c] && data.texts[c]);

function render(){
  document.querySelectorAll("#effects a").forEach(a => { a.setAttribute("aria-pressed", a.dataset.k === effect); a.href = tagUrl(a.dataset.k, lang); });
  document.querySelectorAll("#langs a").forEach(a => { a.setAttribute("aria-pressed", a.dataset.l === lang); a.href = tagUrl(effect, a.dataset.l); });
  $("curLink").textContent = tagUrl();
  const cap = aiMode ? data.ai.text : (lang === "orig" ? data.texts[data.source] : data.texts[lang]);
  $("transcript").textContent = cap || ""; $("transcript").hidden = !cap;
  if(ADMIN){
    const i = $("adminInfo"); i.textContent = "Link for this tag (what listeners open):";
    const c = document.createElement("code"); c.textContent = tagUrl(); i.appendChild(c);
    i.appendChild(document.createTextNode("Upload " + VOICE + ".wav and " + VOICE + ".json to the same folder as this page."));
  }
  $("aiBtn").hidden = !data.ai.text;
  fillVoices();
}
function buildChips(){
  if(loaded && lang !== "orig" && !data.texts[lang]) lang = "orig";
  const L = $("langs"); L.innerHTML = "";
  const items = [["orig","Original voice"]].concat(codes().map(c => [c, LANGS[c][0] + " (AI voice)"]));
  for(const [l, label] of items){
    const a = document.createElement("a"); a.textContent = label; a.dataset.l = l; a.href = "#";
    a.onclick = e => { e.preventDefault(); lang = l; aiMode = false; render(); playNow(); };
    L.appendChild(a);
  }
  $("langBox").hidden = !ADMIN && codes().length === 0;
  render();
}

// ---------- playing ----------
function playNow(){
  if(lang !== "orig") return speak(data.texts[lang], lang);
  if(buffer) return play();
  if(data.texts[data.source]) return speak(data.texts[data.source], data.source);
  say("Nothing has been uploaded for this tag yet.");
}
function playAI(){                     // the typed AI voice message
  if(!data.ai.text){ say("No AI voice message has been added yet."); return; }
  aiMode = true; render(); speak(data.ai.text, data.ai.lang);
}
function play(){                       // the owner's real voice, with the chosen effect
  if(!buffer) return;
  const e = EFFECTS[effect], ctx = new AC();
  ctx.resume && ctx.resume();
  const src = ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = e.rate;
  let out = src;
  if(e.ring){                          // ring modulator = robot voice
    const g = ctx.createGain(); g.gain.value = 0;
    const osc = ctx.createOscillator(); osc.frequency.value = e.ring;
    osc.connect(g.gain); osc.start(); src.connect(g); out = g;
  }
  out.connect(ctx.destination);
  src.onended = () => setTimeout(() => ctx.close(), 200);
  src.start();
  say("Playing: " + e.label);
}
function fillVoices(){
  if(!("speechSynthesis" in window)) return;
  const code = aiMode ? data.ai.lang : (lang === "orig" ? data.source : lang), tag = (LANGS[code] || LANGS.en)[1].slice(0,2);
  const list = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith(tag));
  const sel = $("aiSel"), keep = sel.value; sel.innerHTML = "";
  list.forEach(v => { const o = document.createElement("option"); o.value = v.name; o.textContent = v.name.replace(/Microsoft |Google /,""); sel.appendChild(o); });
  if(list.some(v => v.name === keep)) sel.value = keep;
  $("aiRow").hidden = !(aiMode || lang !== "orig") || list.length < 2;
}
function speak(text, code){            // AI voice reads the text in that language
  if(!("speechSynthesis" in window)){ say("This browser can't speak. Read the text above."); return; }
  speechSynthesis.cancel();
  const [name, full] = LANGS[code] || ["", navigator.language || "en-US"], tag = full.slice(0,2).toLowerCase();
  const u = new SpeechSynthesisUtterance(text), [pitch, rate] = TTS[effect];
  const all = speechSynthesis.getVoices(), match = all.filter(v => v.lang.toLowerCase().startsWith(tag));
  const v = match.find(x => x.name === $("aiSel").value) || match[0];
  u.lang = full; if(v){ u.voice = v; u.lang = v.lang; }
  u.pitch = pitch; u.rate = rate; u.onend = () => say("");
  speechSynthesis.speak(u);
  say(all.length && !v ? "This device may not have a " + name + " voice. The text is shown above." : "AI voice: " + name + ", " + EFFECTS[effect].label);
}
if("speechSynthesis" in window) speechSynthesis.onvoiceschanged = fillVoices;

// ---------- owner: record ----------
async function startRec(){
  let stream;
  try{ stream = await navigator.mediaDevices.getUserMedia({audio:true}); }
  catch(e){ say("Microphone blocked. Allow it in the browser's site settings, and open this page over https."); return; }
  const ctx = new AC(); await ctx.resume();
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  proc.onaudioprocess = ev => {
    const d = ev.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d));
    let m = 0; for(let i=0;i<d.length;i+=16) m = Math.max(m, Math.abs(d[i]));
    document.documentElement.style.setProperty("--lvl", Math.min(1, m*2));
  };
  src.connect(proc); proc.connect(ctx.destination);
  rec = {stream, ctx, src, proc, chunks};
  $("main").dataset.on = "true"; $("main").textContent = "Stop";
  startRecog();
}
function startRecog(){                 // live text of what you say (Chrome / Edge only)
  if(!SR){ say("Recording... Auto text is not supported here, so type what you said in the box."); return; }
  say("Recording...");
  let done = "";
  recog = new SR(); recog.lang = LANGS[$("srcLang").value][1]; recog.continuous = true; recog.interimResults = true;
  recog.onresult = ev => {
    let live = "";
    for(let i = ev.resultIndex; i < ev.results.length; i++){
      const t = ev.results[i][0].transcript;
      if(ev.results[i].isFinal) done += t + " "; else live += t;
    }
    $("orig").value = (done + live).trim(); syncData(); buildChips();
  };
  recog.onerror = e => say("Auto text isn't available here (" + e.error + "). Type what you said in the box.");
  try{ recog.start(); }catch(e){}
}
function stopRec(){
  const {stream, ctx, src, proc, chunks} = rec; rec = null;
  try{ recog && recog.stop(); }catch(e){}
  src.disconnect(); proc.disconnect(); stream.getTracks().forEach(t => t.stop());
  document.documentElement.style.setProperty("--lvl", 0);
  const n = chunks.reduce((a, c) => a + c.length, 0);
  $("main").dataset.on = "false"; $("main").textContent = "Record";
  if(n < ctx.sampleRate * 0.3){ say("That was too short. Record a little longer."); ctx.close(); return; }
  buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const out = buffer.getChannelData(0); let o = 0;
  for(const c of chunks){ out.set(c, o); o += c.length; }
  ctx.close();
  $("replay").disabled = false; $("saveWav").disabled = false;
  lang = "orig"; aiMode = false; buildChips(); play();
}

// ---------- owner: text, translation, files ----------
function syncData(){
  data.source = $("srcLang").value;
  const o = $("orig").value.trim();
  if(o) data.texts[data.source] = o; else delete data.texts[data.source];
  data.ai = {text: $("aiText").value.trim().slice(0, 1000), lang: $("aiLang").value};
}
async function translate(text, src, tgt){      // free MyMemory service, in pieces under 450 characters
  const parts = []; let cur = "";
  for(const s of text.split(/(?<=[.!?])\s+/)){
    if(cur && (cur + " " + s).length > 450){ parts.push(cur); cur = s; } else cur = cur ? cur + " " + s : s;
  }
  if(cur) parts.push(cur);
  const out = [];
  for(const p of parts){
    const r = await fetch("https://api.mymemory.translated.net/get?q=" + encodeURIComponent(p) + "&langpair=" + src + "|" + tgt);
    const j = await r.json();
    if(j.responseStatus !== 200) throw new Error(j.responseDetails || "service error");
    out.push(j.responseData.translatedText);
  }
  return out.join(" ");
}
function renderTr(){                   // one editable box per translation
  const box = $("trBox"); box.innerHTML = "";
  [...want].filter(c => c !== data.source).forEach(c => {
    const d = document.createElement("div"); d.className = "fld";
    const l = document.createElement("label"); l.textContent = LANGS[c][0]; l.htmlFor = "tr_" + c;
    const t = document.createElement("textarea"); t.id = "tr_" + c; t.rows = 3; t.value = data.texts[c] || "";
    t.oninput = () => { const v = t.value.trim(); if(v) data.texts[c] = v; else delete data.texts[c]; buildChips(); };
    d.append(l, t); box.appendChild(d);
  });
}
function buildPick(){
  const P = $("langPick"); P.innerHTML = "";
  for(const c of Object.keys(LANGS)){
    const b = document.createElement("button"); b.textContent = LANGS[c][0]; b.dataset.c = c;
    b.setAttribute("aria-pressed", want.has(c)); b.disabled = c === data.source;
    b.onclick = () => { if(want.has(c)){ want.delete(c); delete data.texts[c]; } else want.add(c); buildPick(); renderTr(); buildChips(); };
    P.appendChild(b);
  }
}
function download(blob, name){
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click();
}
function toWav(buf){
  const d = buf.getChannelData(0), n = d.length, v = new DataView(new ArrayBuffer(44 + n * 2));
  const s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0,"RIFF"); v.setUint32(4, 36 + n*2, true); s(8,"WAVEfmt "); v.setUint32(16,16,true); v.setUint16(20,1,true);
  v.setUint16(22,1,true); v.setUint32(24,buf.sampleRate,true); v.setUint32(28,buf.sampleRate*2,true);
  v.setUint16(32,2,true); v.setUint16(34,16,true); s(36,"data"); v.setUint32(40,n*2,true);
  for(let i=0;i<n;i++){ const x = Math.max(-1, Math.min(1, d[i])); v.setInt16(44+i*2, x<0 ? x*0x8000 : x*0x7fff, true); }
  return new Blob([v], {type:"audio/wav"});
}

// ---------- load the owner's files ----------
async function loadVoice(){
  try{
    const r = await fetch(VOICE + ".wav", {cache:"no-cache"});
    if(r.ok){ const c = new AC(); buffer = await c.decodeAudioData(await r.arrayBuffer()); c.close(); }
  }catch(e){}
  try{
    const r = await fetch(VOICE + ".json", {cache:"no-cache"});
    if(r.ok){
      const j = await r.json(), texts = {};
      for(const c of Object.keys(j.texts || {})) if(LANGS[c] && typeof j.texts[c] === "string") texts[c] = j.texts[c].slice(0, 2000);
      const ai = j.ai && typeof j.ai.text === "string" ? {text: j.ai.text.slice(0, 1000), lang: LANGS[j.ai.lang] ? j.ai.lang : "en"} : {text:"", lang:"en"};
      data = {source: LANGS[j.source] ? j.source : "en", texts, ai};
    }
  }catch(e){}
}

// ---------- setup ----------
for(const [k, v] of Object.entries(EFFECTS)){
  const a = document.createElement("a"); a.textContent = v.label; a.dataset.k = k; a.href = "#";
  a.onclick = e => { e.preventDefault(); effect = k; render(); aiMode ? playAI() : playNow(); };
  $("effects").appendChild(a);
}
$("copy").onclick = async () => {
  try{ await navigator.clipboard.writeText(tagUrl()); say("Link copied."); }
  catch(e){ say("Press and hold the link to copy it."); }
};

if(ADMIN){
  $("badge").hidden = false; document.body.classList.add("owner"); document.title = "Voice Tag (Owner)";
  $("ownerBox").hidden = false; $("adminInfo").hidden = false;
  $("sub").textContent = "Owner mode: record your voice, add translations, then upload the two files.";
  for(const c of Object.keys(LANGS)){ const o = document.createElement("option"); o.value = c; o.textContent = LANGS[c][0]; $("srcLang").appendChild(o); }
  $("main").textContent = "Record"; $("main").disabled = false;
  $("main").onclick = () => rec ? stopRec() : startRec();
  $("replay").onclick = () => { aiMode = false; render(); playNow(); };
  $("saveWav").onclick = () => { download(toWav(buffer), VOICE + ".wav"); say("Downloaded " + VOICE + ".wav. Upload it next to this page."); };
  $("saveJson").onclick = () => { syncData(); download(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}), VOICE + ".json"); say("Downloaded " + VOICE + ".json. Upload it next to this page."); };
  $("orig").oninput = () => { syncData(); buildChips(); };
  for(const c of Object.keys(LANGS)){ const o = document.createElement("option"); o.value = c; o.textContent = LANGS[c][0]; $("aiLang").appendChild(o); }
  $("aiText").oninput = $("aiLang").onchange = () => { syncData(); render(); };
  $("srcLang").onchange = () => {
    const text = $("orig").value; delete data.texts[data.source];
    data.source = $("srcLang").value; want.delete(data.source); delete data.texts[data.source];
    $("orig").value = text; syncData(); buildPick(); renderTr(); buildChips();
  };
  $("translate").onclick = async () => {
    syncData(); const text = data.texts[data.source];
    if(!text){ say("Record or type what you said first."); return; }
    const targets = [...want].filter(c => c !== data.source);
    if(!targets.length){ say("Pick at least one language to translate into."); return; }
    say("Translating...");
    try{
      for(const c of targets) data.texts[c] = await translate(text, data.source, c);
      renderTr(); buildChips(); say("Done. Check each translation, fix anything, then download voice.json.");
    }catch(e){ say("Translation failed (" + e.message + "). You can type the translations yourself."); }
  };
  if("NDEFReader" in window){
    $("scan").hidden = false; $("write").hidden = false;
    $("scan").onclick = async () => {
      try{
        const r = new NDEFReader(); await r.scan(); say("Hold a tag near the back of your phone...");
        r.onreading = ev => {
          for(const x of ev.message.records){
            const t = new TextDecoder().decode(x.data), k = (t.match(/effect=(\w+)/) || [])[1], l = (t.match(/lang=(\w+)/) || [])[1];
            if(k && EFFECTS[k]){ effect = k; if(l && data.texts[l]) lang = l; render(); say("Tag read: " + EFFECTS[k].label); return; }
          }
          say("Tag read, but no voice link found on it.");
        };
      }catch(e){ say("NFC unavailable: " + e.message); }
    };
    $("write").onclick = async () => {
      try{
        say("Hold a blank tag near the phone...");
        await new NDEFReader().write({records:[{recordType:"url", data:tagUrl()}]});
        say("Tag written.");
      }catch(e){ say("Write failed: " + e.message); }
    };
  }
}else{
  $("sub").textContent = "Listen to the message.";
  $("main").onclick = () => { aiMode = false; render(); playNow(); };
}
$("aiBtn").onclick = playAI;

loadVoice().then(() => {
  loaded = true;
  if(ADMIN){
    $("srcLang").value = data.source; $("orig").value = data.texts[data.source] || "";
    $("aiText").value = data.ai.text; $("aiLang").value = data.ai.lang;
    Object.keys(data.texts).forEach(c => { if(c !== data.source) want.add(c); });
    buildPick(); renderTr();
    $("saveWav").disabled = !buffer; $("replay").disabled = !(buffer || codes().length);
    $("main").textContent = "Record";
  }else{
    const ok = buffer || codes().length;
    $("main").textContent = ok ? "Play" : "No voice yet"; $("main").disabled = !ok;
    if(!ok) say("Nothing has been uploaded for this tag yet.");
  }
  buildChips();
});
buildChips();

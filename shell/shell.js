/* =====================================================================
   Editor Shell: the shared runtime for every generative tool.

   A tool calls Shell.create(tool) with one object (see README.md for the
   full contract). The shell owns everything else: layout, canvas, zoom and
   pan, aspect ratio, playback and timeline, presets, reset, saving to the
   browser, and export to PNG, JPG, SVG, GIF, MP4 and WebM.

   Tools should never need to edit this file.
   ===================================================================== */
(function(){
'use strict';

/* ---------- Small helpers ---------- */
const $=(sel,root=document)=>root.querySelector(sel);
const h=(html)=>{const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstElementChild};
const esc=(s)=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const nextFrame=()=>new Promise(r=>setTimeout(r,0));
const ICONS={
  sliders:'<svg width="16" height="16" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M1 3.5h12M1 10.5h12"/><rect x="3" y="2" width="3" height="3" fill="var(--white-00)"/><rect x="8" y="9" width="3" height="3" fill="var(--white-00)"/></svg>',
  motion:'<svg width="18" height="16" viewBox="0 0 18 16" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M9 2.5 14.5 8 9 13.5 3.5 8z"/><path d="M1 8h2.5M14.5 8H17"/></svg>',
  presets:'<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="3" y="2.5" width="10" height="11"/><path d="M5.5 2.5v11"/></svg>',
  export:'<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M8 10V2M5 5l3-3 3 3M3 9v5h10V9"/></svg>',
  chev:'<svg class="chev" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.3"><path d="m3.5 2 3 3-3 3"/></svg>',
  down:'<svg width="9" height="9" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.3"><path d="m2.5 4 2.5 2.5L7.5 4"/></svg>',
  pause:'<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><rect x="2" y="1.5" width="2" height="7"/><rect x="6" y="1.5" width="2" height="7"/></svg>',
  play:'<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><path d="M2.5 1.5v7l6-3.5z"/></svg>',
  dice:'<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3"><rect x="2.5" y="2.5" width="11" height="11"/><circle cx="5.5" cy="5.5" r=".9" fill="currentColor"/><circle cx="10.5" cy="10.5" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/></svg>',
};

/* Seeded random: info.random() is the same sequence every frame for a seed. */
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* Colour helper for tools: rgba('#ff0000', 50) -> 'rgba(255,0,0,0.5)' */
function rgba(hex,a=100){const n=parseInt(hex.slice(1),16);return `rgba(${n>>16},${n>>8&255},${n&255},${a/100})`}

/* =====================================================================
   Control builders. Each takes a spec and a store {get(k), set(k,v)}.
   Each returns a row element with row.sync() to refresh from the store.
   ===================================================================== */
/* =====================================================================
   Image uploads (the `file` control). Each image is downscaled so its
   longest side is at most maxSize px, re-encoded as a PNG data URL, and
   decoded once into a cache so render() can draw it synchronously.
   State holds plain objects {name, src, w, h}; info.image(item) returns
   the ready <img>, or null if it isn't loaded.
   ===================================================================== */
const imageCache=new Map();
function loadImage(src){
  if(imageCache.has(src))return Promise.resolve(imageCache.get(src));
  return new Promise((res,rej)=>{const im=new Image();im.onload=()=>{imageCache.set(src,im);res(im)};im.onerror=()=>rej(new Error('Could not read that image'));im.src=src});
}
async function readImageFile(file,maxSize=600){
  const url=URL.createObjectURL(file);
  try{
    const im=await loadImage(url);imageCache.delete(url);
    const k=Math.min(1,maxSize/Math.max(im.naturalWidth,im.naturalHeight));
    const w=Math.max(1,Math.round(im.naturalWidth*k)),h=Math.max(1,Math.round(im.naturalHeight*k));
    const cv=document.createElement('canvas');cv.width=w;cv.height=h;cv.getContext('2d').drawImage(im,0,0,w,h);
    const src=cv.toDataURL('image/png');await loadImage(src);
    return {name:file.name,src,w,h};
  }finally{URL.revokeObjectURL(url)}
}
async function addImageFiles(files,c,st){
  const list=[...files].filter(f=>/^image\//.test(f.type));if(!list.length)return 0;
  const items=[];for(const f of list){try{items.push(await readImageFile(f,c.maxSize||600))}catch(e){console.warn(e)}}
  const cur=c.multiple===false?[]:(st.get(c.key)||[]);
  st.set(c.key,c.multiple===false?items.slice(-1):cur.concat(items));
  return items.length;
}

const builders={
  slider(c,st){
    const {min=0,max=100,step=1}=c;
    const row=h(`<div class="row"><span class="label">${esc(c.label)}</span><div class="field range"><div class="slider"><div class="track"></div><div class="fill"></div><div class="thumb"></div><input type="range" min="${min}" max="${max}" step="${step}" aria-label="${esc(c.label)}"></div><input class="num" type="number" step="${step}" aria-label="${esc(c.label)} value"></div></div>`);
    const r=$('input[type=range]',row),n=$('.num',row),fill=$('.fill',row),th=$('.thumb',row);
    row.sync=()=>{const v=st.get(c.key);r.value=v;if(document.activeElement!==n)n.value=v;const p=(v-min)/(max-min);fill.style.width=p*100+'%';th.style.left=`calc(4px + (100% - 8px) * ${p})`};
    r.oninput=()=>st.set(c.key,+r.value,row);
    n.onchange=()=>st.set(c.key,clamp(+n.value||0,min,max),row);
    return row;
  },
  color(c,st){
    const row=h(`<div class="row"><span class="label">${esc(c.label)}</span><div class="field"><div class="swatch"><input type="color" aria-label="${esc(c.label)}"></div><input class="hex" maxlength="7" aria-label="${esc(c.label)} hex">${c.alpha?`<input class="opa" type="text" aria-label="${esc(c.label)} opacity">`:''}</div></div>`);
    const ci=$('input[type=color]',row),sw=$('.swatch',row),hx=$('.hex',row),op=$('.opa',row);
    row.sync=()=>{const v=st.get(c.key);ci.value=v;sw.style.background=v;hx.value=v.slice(1).toUpperCase();if(op)op.value=st.get(c.alpha)+'%'};
    ci.oninput=()=>st.set(c.key,ci.value,row);
    hx.onchange=()=>{const v=hx.value.replace('#','');if(/^[0-9a-f]{6}$/i.test(v))st.set(c.key,'#'+v.toLowerCase(),row);else row.sync()};
    if(op)op.onchange=()=>st.set(c.alpha,clamp(parseInt(op.value)||0,0,100),row);
    return row;
  },
  toggle(c,st){
    const row=h(`<div class="row"><span class="label">${esc(c.label)}</span><div class="field end"><button class="switch" role="switch" aria-label="${esc(c.label)}"></button></div></div>`);
    const b=$('.switch',row);b.onclick=()=>st.set(c.key,!st.get(c.key),row);
    row.sync=()=>b.setAttribute('aria-checked',!!st.get(c.key));return row;
  },
  text(c,st){
    const row=h(`<div class="row top"><span class="label">${esc(c.label)}</span><textarea class="input" placeholder="${esc(c.placeholder||'Enter text...')}" aria-label="${esc(c.label)}"></textarea></div>`);
    const t=$('textarea',row);t.oninput=()=>st.set(c.key,t.value);
    row.sync=()=>{if(document.activeElement!==t)t.value=st.get(c.key)};return row;
  },
  select(c,st){
    const opts=c.options.map(o=>typeof o==='object'?o:{value:o,label:String(o)});
    const row=h(`<div class="row"><span class="label">${esc(c.label)}</span><div class="field"><div class="select"><button class="input" aria-haspopup="listbox" aria-label="${esc(c.label)}"><span></span>${ICONS.down}</button><div class="menu" role="listbox" style="top:calc(100% + 2px);left:0"></div></div></div></div>`);
    const btn=$('.select>button',row),menu=$('.menu',row);
    opts.forEach(o=>{const b=h(`<button role="option">${esc(o.label)}</button>`);if(c.previewFont)b.style.fontFamily=`'${o.value}'`;
      b.onclick=e=>{e.stopPropagation();menu.classList.remove('on');st.set(c.key,o.value,row)};b.dataset.v=String(o.value);menu.append(b)});
    btn.onclick=e=>{e.stopPropagation();closeMenus(menu);menu.classList.toggle('on')};
    row.sync=()=>{const v=String(st.get(c.key));const o=opts.find(o=>String(o.value)===v);btn.firstElementChild.textContent=o?o.label:v;[...menu.children].forEach(b=>b.classList.toggle('sel',b.dataset.v===v))};
    return row;
  },
  segmented(c,st){
    const opts=c.options.map(o=>typeof o==='object'?o:{value:o,label:String(o)});
    // Full width when asked, when there are more than 3 options, or when the labels won't fit the narrow control column.
    const wide=c.wide||opts.length>3||opts.reduce((n,o)=>n+o.label.length,0)>14;
    const row=h(wide?`<div class="row top"><span class="label">${esc(c.label)}</span><div class="seg grid" role="radiogroup" aria-label="${esc(c.label)}"></div></div>`
                    :`<div class="row"><span class="label">${esc(c.label)}</span><div class="field"><div class="seg" role="radiogroup" aria-label="${esc(c.label)}"></div></div></div>`);
    const seg=$('.seg',row);
    if(wide)seg.style.gridTemplateColumns=`repeat(${opts.length<=4?opts.length:3},1fr)`; // one row up to 4, no orphans
    opts.forEach(o=>{const b=h(`<button role="radio">${esc(o.label)}</button>`);b.dataset.v=String(o.value);b.onclick=()=>st.set(c.key,o.value,row);seg.append(b)});
    row.sync=()=>{const v=String(st.get(c.key));[...seg.children].forEach(b=>{const on=b.dataset.v===v;b.classList.toggle('on',on);b.setAttribute('aria-checked',on)})};
    row.setOptions=(allowed)=>[...seg.children].forEach(b=>b.hidden=!allowed.includes(b.dataset.v));
    return row;
  },
  file(c,st){
    const multi=c.multiple!==false;
    const row=h(`<div class="row top"><span class="label">${esc(c.label)}</span><div class="file-list"></div>
      <div class="file-actions"><label class="pre-btn file-add" tabindex="0">${multi?'Add images':'Choose image'}<input type="file" accept="${esc(c.accept||'image/*')}" ${multi?'multiple':''} hidden></label><button class="pre-btn file-clear">Clear</button></div>
      <div class="file-hint">${c.drop!==false?'Or drop images on the canvas. ':''}Not saved: re-add after reloading.</div></div>`);
    const list=$('.file-list',row),input=$('input',row),clear=$('.file-clear',row);
    const add=$('.file-add',row);add.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();input.click()}};
    input.onchange=async()=>{await addImageFiles(input.files,c,st);input.value='';flash(row)};
    clear.onclick=()=>st.set(c.key,[],row);
    row.sync=()=>{
      const items=st.get(c.key)||[];clear.hidden=!items.length;list.hidden=!items.length;
      if(list.dataset.v===items.map(i=>i.src.length+i.name).join('|'))return; // unchanged
      list.dataset.v=items.map(i=>i.src.length+i.name).join('|');list.innerHTML='';
      items.forEach((it,i)=>{const th=h(`<div class="file-thumb"><img alt=""><button class="pre-del" aria-label="Remove image" title="Remove">×</button></div>`);
        $('img',th).src=it.src;$('img',th).alt=it.name;th.title=it.name;
        $('button',th).onclick=()=>{const a=[...(st.get(c.key)||[])];a.splice(i,1);st.set(c.key,a,row)};list.append(th)});
    };
    row.fileControl=c;
    return row;
  },
};

function section(title,open){
  const el=h(`<div class="section${open?' open':''}"><button class="sec-head" aria-expanded="${!!open}"><span>${esc(title)}</span>${ICONS.chev}</button><div class="sec-wrap"><div class="sec-body"><div class="sec-inner"></div></div></div></div>`);
  const head=$('.sec-head',el);
  head.onclick=()=>{const o=el.classList.toggle('open');head.setAttribute('aria-expanded',o)};
  return [el,$('.sec-inner',el)];
}
function flash(row){row.classList.remove('flash');void row.offsetWidth;row.classList.add('flash')}
function closeMenus(except){document.querySelectorAll('.menu.on').forEach(m=>{if(m!==except)m.classList.remove('on')})}

/* =====================================================================
   Shell.create(tool)
   ===================================================================== */
function create(tool){
  if(!tool||typeof tool.render!=='function')throw new Error('Shell.create: tool.render(ctx, state, t, info) is required');
  const ID=tool.id||'tool';
  const STORE_KEY='editor-shell:'+ID;
  const DEFAULT_SIZE={w:1200,h:800,...tool.size};
  const durationOf=(s)=>Math.max(0,typeof tool.duration==='function'?tool.duration(s):(tool.duration||0));

  /* ---------- State ---------- */
  // Keys of `file` controls: uploads live in memory only, never in saved settings or presets.
  const FILE_KEYS=new Set();(tool.panels||[]).forEach(p=>(p.sections||[]).forEach(sec=>(sec.controls||[]).forEach(c=>{if(c.type==='file')FILE_KEYS.add(c.key)})));
  const withoutFiles=o=>{const r={...o};FILE_KEYS.forEach(k=>delete r[k]);return r};
  const keepFiles=()=>{const r={};FILE_KEYS.forEach(k=>r[k]=S[k]);return r};
  const saved=(()=>{try{return JSON.parse(localStorage.getItem(STORE_KEY))||{}}catch{return {}}})();
  let S={...structuredClone(tool.defaults||{}),...withoutFiles(saved.state||{})};
  const V={w:saved.w||DEFAULT_SIZE.w,h:saved.h||DEFAULT_SIZE.h,ratio:saved.ratio??DEFAULT_SIZE.ratio??null,seed:saved.seed??1};
  const E={format:'png',scale:1,jpgQuality:90,fps:30,loops:1,videoQuality:'high',gifLoop:true,...(saved.exp||{})};
  let t=0,playing=true,dirty=true;
  let zoom=1,userView=false,panX=0,panY=0;
  let saveTimer;
  const persist=()=>{clearTimeout(saveTimer);saveTimer=setTimeout(()=>{try{localStorage.setItem(STORE_KEY,JSON.stringify({state:withoutFiles(S),w:V.w,h:V.h,ratio:V.ratio,seed:V.seed,exp:E}))}catch{}},250)};

  /* ---------- DOM ---------- */
  document.title=`${tool.name||'Untitled'} | Editor`;
  const app=h(`<div class="app">
    <header class="topbar">
      <div class="project"><div class="mark"></div><span class="title"></span><span class="meta" id="sizeMeta"></span></div>
      <div class="tb-right">
        <button class="tb-btn" id="seedBtn" title="New random seed (R)">${ICONS.dice}<span>New seed</span></button>
        <button class="tb-btn tb-export" id="exportBtn">${ICONS.export}Export</button>
      </div>
    </header>
    <div class="work">
      <section class="canvas" id="canvas">
        <div class="guide h" id="gT"></div><div class="guide h" id="gB"></div>
        <div class="guide v" id="gL"></div><div class="guide v" id="gR"></div>
        <div class="stage" id="stage">
          <div class="cv-toolbar">
            <div class="grp">
              <div style="position:relative">
                <button id="sizeBtn" aria-haspopup="menu"><svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.2"><rect x="1.5" y="2.5" width="11" height="9"/><path d="M4 5.5h3"/></svg><span id="sizeName">Custom</span>${ICONS.down}</button>
                <div class="menu" id="sizeMenu" style="top:100%;left:0;min-width:200px">
                  ${['1:1','16:9','9:16','4:3','3:4','4:5'].map(r=>`<button data-r="${r}">${r}</button>`).join('')}
                  <div style="display:flex;align-items:center;gap:6px;padding:7px 10px;font-size:11px;color:var(--grey-05)">
                    W <input class="input" id="wIn" type="number" style="width:56px;padding:1.5px 4px 0" aria-label="Width"> px
                    &nbsp;H <input class="input" id="hIn" type="number" style="width:56px;padding:1.5px 4px 0" aria-label="Height"> px
                  </div>
                </div>
              </div>
              <span id="zoomLbl">100%</span>
              <button id="fitBtn" aria-label="Fit to screen" title="Fit to screen (F)"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M1 4V1h3M8 1h3v3M11 8v3H8M4 11H1V8"/></svg></button>
            </div>
            <div class="grp"><span class="time" id="timeLbl"></span><button id="playBtn" aria-label="Pause" title="Play/pause (Space)">${ICONS.pause}</button></div>
          </div>
          <div class="artboard" id="artboard"><canvas id="view"></canvas></div>
          <div class="timeline slider" id="timeline"><div class="track"></div><div class="fill"></div><div class="thumb"></div><input type="range" min="0" max="1" step="0.001" aria-label="Timeline"></div>
        </div>
      </section>
      <aside class="panel">
        <div class="panel-head">
          <div class="t" id="panelTitle"><span class="ico"></span><span class="name"></span></div>
          <button class="icon-btn" id="resetBtn" aria-label="Reset controls" title="Reset controls"><svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M2.5 7A4.5 4.5 0 1 0 4 3.6M2.5 1.5v2.6h2.6"/></svg></button>
        </div>
        <div class="panel-body" id="panelBody"></div>
      </aside>
      <nav class="rail" id="rail" aria-label="Panels"></nav>
    </div>
  </div>`);
  document.body.append(app);
  const el=id=>app.querySelector('#'+id);
  const canvasEl=el('canvas'),stage=el('stage'),artboard=el('artboard'),view=el('view'),vctx=view.getContext('2d');
  $('.project .title',app).textContent=tool.name||'Untitled';
  // Transparent areas show as a checkerboard.
  artboard.style.background='repeating-conic-gradient(#ececec 0 25%,#fff 0 50%) 0 0/16px 16px';

  /* ---------- Store used by tool controls ---------- */
  const rows=[];
  const toolStore={get:k=>S[k],set:(k,v,row)=>{S[k]=v;changed();if(row)flash(row)}};
  function changed(){dirty=true;syncRows();persist();onDurationMaybeChanged()}
  function syncRows(){rows.forEach(r=>{r.sync&&r.sync();if(r.show)r.hidden=!r.show(S,E)})}
  function addControl(parent,c,store){
    const b=builders[c.type];if(!b)throw new Error('Unknown control type: '+c.type);
    const row=b(c,store);if(c.show)row.show=c.show;rows.push(row);parent.append(row);return row;
  }

  /* ---------- Panels and rail ---------- */
  const panelBody=el('panelBody'),rail=el('rail');
  const views=[];
  function addView(id,title,icon){
    const v=h(`<div class="panel-view" id="view-${id}"></div>`);panelBody.append(v);
    const b=h(`<button data-view="${id}" data-tip="${esc(title)}" aria-label="${esc(title)}">${icon}</button>`);
    b.onclick=()=>showView(id);rail.append(b);views.push({id,title,icon,v,b});return v;
  }
  function showView(id){
    views.forEach(x=>{x.v.classList.toggle('on',x.id===id);x.b.classList.toggle('on',x.id===id)});
    const x=views.find(x=>x.id===id);$('#panelTitle .name',app).textContent=x.title;$('#panelTitle .ico',app).innerHTML=x.icon;
    el('resetBtn').style.visibility=(id==='export'||id==='presets')?'hidden':'';
    if(id==='presets')drawPresetThumbs();
  }
  (tool.panels||[]).forEach((p,i)=>{
    const v=addView(p.id||'panel'+i,p.title||'Controls',p.icon||(i===0?ICONS.sliders:ICONS.motion));
    (p.sections||[]).forEach(sec=>{const [s,body]=section(sec.title,sec.open);v.append(s);(sec.controls||[]).forEach(c=>addControl(body,c,toolStore))});
  });

  /* ---------- Presets: saved by the user only, kept in this browser ----------
     Stored per tool as [{name, values, seed, created}]. Export/import as .json
     for backup or moving between machines. */
  const PRESET_KEY=STORE_KEY+':presets';
  let presets=(()=>{try{const a=JSON.parse(localStorage.getItem(PRESET_KEY));return Array.isArray(a)?a:[]}catch{return []}})();
  const savePresets=()=>{try{localStorage.setItem(PRESET_KEY,JSON.stringify(presets))}catch{}};
  const presetView=addView('presets','Presets',ICONS.presets);
  const pv=h(`<div>
    <div class="pre-save">
      <input class="input" id="presetName" maxlength="40" placeholder="Name this preset" aria-label="Preset name">
      <button class="pre-btn primary" id="presetSave">Save</button>
    </div>
    <div class="presets" id="presetGrid"></div>
    <div class="pre-empty" id="presetEmpty">No presets yet. Set the controls how you like, name it above and save.</div>
    <div class="pre-io">
      <button class="pre-btn" id="presetExport">Export presets</button>
      <label class="pre-btn" tabindex="0">Import presets<input type="file" accept=".json,application/json" id="presetImport" hidden></label>
    </div>
    <div class="exp-msg" id="presetMsg"></div>
  </div>`);
  presetView.append(pv);
  const pGrid=$('#presetGrid',pv),pName=$('#presetName',pv),pMsg=$('#presetMsg',pv);
  const pmsg=(m,err)=>{pMsg.textContent=m||'';pMsg.classList.toggle('err',!!err)};
  let presetThumbs=[];
  function renderPresetGrid(){
    pGrid.innerHTML='';presetThumbs=[];
    $('#presetEmpty',pv).hidden=presets.length>0;pGrid.hidden=!presets.length;
    $('#presetExport',pv).disabled=!presets.length;
    presets.forEach((pr,i)=>{
      const b=h(`<div class="preset" role="button" tabindex="0" title="Apply ${esc(pr.name)}"><canvas></canvas><span class="pn"></span><button class="pre-del" aria-label="Delete preset" title="Delete">×</button></div>`);
      $('.pn',b).textContent=pr.name;
      const apply=()=>{S={...structuredClone(tool.defaults||{}),...structuredClone(withoutFiles(pr.values||{})),...keepFiles()};if(pr.seed!=null)V.seed=pr.seed;t=0;changed();pmsg(`Applied "${pr.name}"`)};
      b.onclick=apply;b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();apply()}};
      $('.pre-del',b).onclick=e=>{e.stopPropagation();presets.splice(i,1);savePresets();renderPresetGrid();pmsg(`Deleted "${pr.name}"`)};
      presetThumbs.push({cv:$('canvas',b),values:pr.values||{},seed:pr.seed});pGrid.append(b);
    });
    drawPresetThumbs();
  }
  function savePreset(){
    const name=pName.value.trim()||`Preset ${presets.length+1}`;
    const entry={name,values:structuredClone(withoutFiles(S)),seed:V.seed,created:new Date().toISOString()};
    const i=presets.findIndex(p=>p.name===name);
    if(i>=0)presets[i]=entry;else presets.push(entry);   // same name overwrites
    savePresets();pName.value='';renderPresetGrid();pmsg(i>=0?`Updated "${name}"`:`Saved "${name}"`);
  }
  $('#presetSave',pv).onclick=savePreset;
  pName.onkeydown=e=>{if(e.key==='Enter')savePreset()};
  $('#presetExport',pv).onclick=async()=>{
    try{await download(new Blob([JSON.stringify({tool:ID,presets},null,2)],{type:'application/json'}),'json',`${ID}-presets.json`);pmsg('Presets exported')}
    catch(err){pmsg(err.message==='cancelled'?'':err.message,true)}
  };
  $('#presetImport',pv).onchange=async e=>{
    const f=e.target.files[0];e.target.value='';if(!f)return;
    try{
      const data=JSON.parse(await f.text());const list=Array.isArray(data)?data:data.presets;
      if(!Array.isArray(list))throw new Error('Not a presets file');
      if(data.tool&&data.tool!==ID)throw new Error(`These presets are for "${data.tool}", not this tool`);
      let n=0;list.forEach(p=>{if(!p||typeof p.name!=='string'||typeof p.values!=='object')return;
        const i=presets.findIndex(x=>x.name===p.name);const entry={name:p.name.slice(0,40),values:p.values,seed:p.seed??null,created:p.created||new Date().toISOString()};
        if(i>=0)presets[i]=entry;else presets.push(entry);n++});
      savePresets();renderPresetGrid();pmsg(`Imported ${n} preset${n===1?'':'s'}`);
    }catch(err){pmsg(err.message||'Could not read that file',true)}
  };
  async function drawPresetThumbs(){
    for(const p of presetThumbs){
      const st={...structuredClone(tool.defaults||{}),...structuredClone(p.values),...keepFiles()};
      await ensureFonts(st);
      const tw=240,th=Math.round(240*V.h/V.w);p.cv.width=tw;p.cv.height=th;
      const c=p.cv.getContext('2d');const dur=durationOf(st);
      renderInto(c,tw/V.w,st,tool.presetTime!=null?tool.presetTime*dur:dur*.6,'preview',p.seed??V.seed);
    }
  }

  /* ---------- Export panel ---------- */
  const expStore={get:k=>E[k],set:(k,v,row)=>{E[k]=v;persist();syncRows();updateExportInfo();if(row)flash(row)}};
  const expView=addView('export','Export',ICONS.export);
  const [expSec,expBody]=section('Output',true);expView.append(expSec);
  const fmtRow=addControl(expBody,{type:'segmented',key:'format',label:'Format',wide:true,options:[
    {value:'png',label:'PNG'},{value:'jpg',label:'JPG'},{value:'svg',label:'SVG'},{value:'gif',label:'GIF'},{value:'mp4',label:'MP4'},{value:'webm',label:'WebM'}]},expStore);
  addControl(expBody,{type:'segmented',key:'scale',label:'Size',options:[{value:.5,label:'0.5×'},{value:1,label:'1×'},{value:2,label:'2×'},{value:4,label:'4×'}],show:(s,e)=>e.format!=='svg'},expStore);
  addControl(expBody,{type:'slider',key:'jpgQuality',label:'JPG Quality',min:10,max:100,step:5,show:(s,e)=>e.format==='jpg'},expStore);
  const animated=f=>f==='gif'||f==='mp4'||f==='webm';
  addControl(expBody,{type:'segmented',key:'fps',label:'Frame Rate',options:[{value:24,label:'24'},{value:30,label:'30'},{value:60,label:'60'}],show:(s,e)=>animated(e.format)},expStore);
  addControl(expBody,{type:'segmented',key:'loops',label:'Loops',options:[{value:1,label:'1'},{value:2,label:'2'},{value:3,label:'3'}],show:(s,e)=>animated(e.format)},expStore);
  addControl(expBody,{type:'segmented',key:'videoQuality',label:'Quality',options:[{value:'medium',label:'Med'},{value:'high',label:'High'},{value:'very-high',label:'Max'}],show:(s,e)=>e.format==='mp4'||e.format==='webm'},expStore);
  addControl(expBody,{type:'toggle',key:'gifLoop',label:'Loop Forever',show:(s,e)=>e.format==='gif'},expStore);
  const expInfo=h('<div class="exp-info" style="margin-top:6px"></div>');expBody.append(expInfo);
  const expGo=h(`<button class="exp-go">${ICONS.export}<span>Export</span></button>`);expBody.append(expGo);
  const prog=h('<div class="progress" hidden><i></i></div>');expBody.append(prog);
  const expMsg=h('<div class="exp-msg"></div>');expBody.append(expMsg);

  function allowedFormats(){
    const f=['png','jpg'];
    if(typeof tool.renderSVG==='function')f.push('svg');
    if(durationOf(S)>0)f.push('gif','mp4','webm');
    return f;
  }
  function exportDims(){
    if(E.format==='svg')return {W:V.w,H:V.h};
    let W=Math.max(1,Math.round(V.w*E.scale)),H=Math.max(1,Math.round(V.h*E.scale));
    if(E.format==='mp4'||E.format==='webm'){W+=W%2;H+=H%2} // video encoders need even sizes
    return {W,H};
  }
  function updateExportInfo(){
    const allowed=allowedFormats();fmtRow.setOptions(allowed);
    if(!allowed.includes(E.format)){E.format='png';syncRows()}
    const {W,H}=exportDims();const dur=durationOf(S);
    let s=`<b>${W} × ${H}px</b>`;
    if(animated(E.format)){const len=dur*E.loops;s+=` · ${len.toFixed(2)}s · ${Math.round(len*E.fps)} frames`}
    else if(dur>0&&E.format!=='svg')s+=` · frame at ${t.toFixed(2)}s`;
    if(E.format==='svg')s+=` · vector, frame at ${t.toFixed(2)}s`;
    if(E.format==='gif'&&W*H>1200*1200)s+='<br>Large GIFs are slow to make and big to share. Try 0.5×.';
    expInfo.innerHTML=s;
  }

  /* ---------- Fonts: wait for any fonts the tool says it needs ---------- */
  async function ensureFonts(st){
    const list=typeof tool.fonts==='function'?tool.fonts(st):(tool.fonts||[]);
    if(!list.length||!document.fonts)return;
    await Promise.all(list.map(f=>document.fonts.load(f).catch(()=>{})));
  }
  function fontsReady(st){
    const list=typeof tool.fonts==='function'?tool.fonts(st):(tool.fonts||[]);
    return !document.fonts||list.every(f=>{try{return document.fonts.check(f)}catch{return true}});
  }

  /* ---------- Rendering ---------- */
  function info(scale,st,mode,seed=V.seed){
    return {w:V.w,h:V.h,scale,duration:durationOf(st),seed,random:mulberry32(seed*9301+49297),mode,rgba,image:it=>(it&&imageCache.get(it.src))||null};
  }
  // Draw one frame into ctx at the given scale. Tools always draw in artboard units (V.w × V.h).
  function renderInto(ctx,scale,st,time,mode,seed){
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
    ctx.setTransform(scale,0,0,scale,0,0);
    tool.render(ctx,st,time,info(scale,st,mode,seed??V.seed));
    ctx.restore();
  }
  let fontWait=false;
  function drawView(){
    if(!fontsReady(S)&&!fontWait){fontWait=true;ensureFonts(S).then(()=>{fontWait=false;dirty=true})}
    const dpr=window.devicePixelRatio||1;
    const pw=Math.max(1,Math.round(V.w*zoom*dpr)),ph=Math.max(1,Math.round(V.h*zoom*dpr));
    if(view.width!==pw||view.height!==ph){view.width=pw;view.height=ph}
    renderInto(vctx,zoom*dpr,S,t,'preview');
  }

  /* ---------- Time, playback and the timeline ---------- */
  const timeline=el('timeline'),tlIn=$('input',timeline),tlFill=$('.fill',timeline),tlThumb=$('.thumb',timeline);
  const playBtn=el('playBtn'),timeLbl=el('timeLbl');
  function setPlaying(p){playing=p;playBtn.innerHTML=p?ICONS.pause:ICONS.play;playBtn.setAttribute('aria-label',p?'Pause':'Play')}
  playBtn.onclick=()=>setPlaying(!playing);
  tlIn.oninput=()=>{setPlaying(false);t=+tlIn.value*durationOf(S);dirty=true};
  function syncTimeline(){
    const dur=durationOf(S);const animatedTool=dur>0;
    timeline.hidden=!animatedTool;playBtn.hidden=!animatedTool;timeLbl.hidden=!animatedTool;
    if(!animatedTool)return;
    const p=dur?t/dur:0;tlIn.value=p;tlFill.style.width=p*100+'%';tlThumb.style.left=`calc(4px + (100% - 8px) * ${p})`;
    timeLbl.textContent=`${t.toFixed(2)} / ${dur.toFixed(2)}s`;
  }
  function onDurationMaybeChanged(){const dur=durationOf(S);if(dur>0&&t>dur)t=t%dur;updateExportInfo()}

  let last=performance.now(),exporting=false;
  function frame(now){
    const dt=Math.min(.1,(now-last)/1000);last=now;
    const dur=durationOf(S);
    if(!exporting){
      if(playing&&dur>0){t=(t+dt)%dur;dirty=true}
      if(dirty){dirty=false;drawView();syncTimeline();if(expView.classList.contains('on')&&!animated(E.format))updateExportInfo()}
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Canvas layout: fit, zoom, pan, guides ---------- */
  const zoomLbl=el('zoomLbl'),sizeName=el('sizeName'),wIn=el('wIn'),hIn=el('hIn');
  function layout(){
    const cw=canvasEl.clientWidth,ch=canvasEl.clientHeight;
    if(!userView){zoom=Math.min((cw-120)/V.w,(ch-140)/V.h,1);panX=0;panY=0}
    const w=Math.round(V.w*zoom),hh=Math.round(V.h*zoom);
    artboard.style.width=w+'px';artboard.style.height=hh+'px';

    zoomLbl.textContent=Math.round(zoom*100)+'%';
    sizeName.textContent=V.ratio||'Custom';wIn.value=V.w;hIn.value=V.h;
    el('sizeMeta').textContent=`${V.w} × ${V.h}`;
    // Snap to whole pixels so the artboard edges are crisp and the guides sit exactly on them.
    const L=Math.round((cw-w)/2+panX),T=Math.round((ch-hh)/2+panY);
    stage.style.transform=`translate(${L}px,${T}px)`;
    el('gL').style.left=L-1+'px';el('gR').style.left=L+w+'px';
    el('gT').style.top=T-1+'px';el('gB').style.top=T+hh+'px';
    dirty=true;
  }
  function setSize(w,h,ratio){V.w=clamp(Math.round(w),16,8192);V.h=clamp(Math.round(h),16,8192);V.ratio=ratio;userView=false;layout();updateExportInfo();persist()}
  el('fitBtn').onclick=()=>{userView=false;layout()};
  canvasEl.addEventListener('wheel',e=>{
    e.preventDefault();userView=true;
    if(e.ctrlKey||e.metaKey){
      // zoom towards the cursor
      const r=canvasEl.getBoundingClientRect();const mx=e.clientX-r.left-r.width/2-panX,my=e.clientY-r.top-r.height/2-panY;
      const nz=clamp(zoom*(e.deltaY<0?1.1:1/1.1),.05,8),k=nz/zoom;panX-=mx*(k-1);panY-=my*(k-1);zoom=nz;
    }else{panX-=e.deltaX;panY-=e.deltaY}
    layout();
  },{passive:false});
  // drag anywhere on the canvas area to pan
  let drag=null;
  canvasEl.addEventListener('pointerdown',e=>{
    if(e.target.closest('.cv-toolbar,.timeline,.menu'))return;
    drag={x:e.clientX,y:e.clientY,px:panX,py:panY};canvasEl.setPointerCapture(e.pointerId);canvasEl.classList.add('panning');
  });
  canvasEl.addEventListener('pointermove',e=>{if(!drag)return;userView=true;panX=drag.px+e.clientX-drag.x;panY=drag.py+e.clientY-drag.y;layout()});
  const endDrag=()=>{drag=null;canvasEl.classList.remove('panning')};
  canvasEl.addEventListener('pointerup',endDrag);canvasEl.addEventListener('pointercancel',endDrag);
  canvasEl.classList.add('can-pan');
  // Drop images on the canvas: they go to the first file control that allows dropping.
  const dropRow=rows.find(r=>r.fileControl&&r.fileControl.drop!==false);
  if(dropRow){
    canvasEl.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files')){e.preventDefault();canvasEl.classList.add('dropping')}});
    canvasEl.addEventListener('dragleave',e=>{if(e.target===canvasEl)canvasEl.classList.remove('dropping')});
    canvasEl.addEventListener('drop',async e=>{e.preventDefault();canvasEl.classList.remove('dropping');
      const n=await addImageFiles(e.dataTransfer.files,dropRow.fileControl,toolStore);if(n)flash(dropRow)});
  }
  new ResizeObserver(layout).observe(canvasEl);

  /* ---------- Menus, size, reset, seed ---------- */
  document.addEventListener('click',()=>closeMenus());
  document.querySelectorAll('.menu').forEach(m=>m.addEventListener('click',e=>e.stopPropagation()));
  el('sizeBtn').onclick=e=>{e.stopPropagation();const m=el('sizeMenu');closeMenus(m);m.classList.toggle('on')};
  app.querySelectorAll('#sizeMenu [data-r]').forEach(b=>b.onclick=()=>{
    const [a,c]=b.dataset.r.split(':').map(Number);const base=1080;
    setSize(a>=c?base*a/c:base,a>=c?base:base*c/a,b.dataset.r);el('sizeMenu').classList.remove('on')});
  wIn.onchange=()=>setSize(+wIn.value||V.w,V.h,null);
  hIn.onchange=()=>setSize(V.w,+hIn.value||V.h,null);
  el('resetBtn').onclick=()=>{S={...structuredClone(tool.defaults||{}),...keepFiles()};t=0;changed()}; // reset keeps uploads; use Clear to remove them
  const seedBtn=el('seedBtn');
  // Every tool has New seed. Tools must use info.random() for something so it always does a job.
  seedBtn.onclick=()=>{V.seed=(Math.random()*1e9)|0;dirty=true;persist()};
  el('exportBtn').onclick=()=>showView('export');

  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'){closeMenus();return}
    if(e.target.closest('input,textarea,select'))return;
    if(e.key===' '&&durationOf(S)>0){e.preventDefault();setPlaying(!playing)}
    else if(e.key==='f'||e.key==='F'){userView=false;layout()}
    else if((e.key==='r'||e.key==='R')&&!e.ctrlKey&&!e.metaKey)seedBtn.click();
  });

  /* =====================================================================
     Export
     ===================================================================== */
  let cancelExport=false;
  // When hosted as a Claude artifact, downloads go through the platform; otherwise a normal link.
  let hostDownloads=null;
  try{if(window.claude&&typeof window.claude.use==='function')window.claude.use('downloads').then(d=>{hostDownloads=d}).catch(()=>{})}catch{}
  async function download(blob,ext,name){
    const {W,H}=exportDims();const filename=name||`${ID}-${W}x${H}.${ext}`;
    if(hostDownloads){
      try{await hostDownloads.save({filename,data:blob})}
      catch(err){if(err&&err.code==='declined')throw new Error('cancelled');throw new Error((err&&err.message)||'Download was refused')}
      return;
    }
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  }
  function setProgress(p){prog.hidden=p==null;if(p!=null)prog.firstElementChild.style.width=(p*100).toFixed(1)+'%'}
  function msg(s,err){expMsg.textContent=s||'';expMsg.classList.toggle('err',!!err)}
  const toBlob=(cv,type,q)=>new Promise((res,rej)=>cv.toBlob(b=>b?res(b):rej(new Error('Could not encode image')),type,q));

  async function exportStill(fmt){
    const {W,H}=exportDims();const cv=document.createElement('canvas');cv.width=W;cv.height=H;
    const ctx=cv.getContext('2d');renderInto(ctx,W/V.w,S,t,'export');
    if(fmt==='jpg'){ // JPG has no transparency: flatten onto white
      const flat=document.createElement('canvas');flat.width=W;flat.height=H;const f=flat.getContext('2d');
      f.fillStyle='#fff';f.fillRect(0,0,W,H);f.drawImage(cv,0,0);
      return await download(await toBlob(flat,'image/jpeg',E.jpgQuality/100),'jpg');
    }
    await download(await toBlob(cv,'image/png'),'png');
  }
  async function exportSVG(){
    const svg=tool.renderSVG(S,t,info(1,S,'export'));
    await download(new Blob([svg],{type:'image/svg+xml'}),'svg');
  }
  async function exportGIF(){
    const {GIFEncoder,quantize,applyPalette}=window.gifenc;
    const {W,H}=exportDims();const fps=Math.min(E.fps,50);const dur=durationOf(S)*E.loops;const n=Math.max(1,Math.round(dur*fps));
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;const ctx=cv.getContext('2d',{willReadFrequently:true});
    const gif=GIFEncoder();const delay=1000/fps;
    for(let i=0;i<n;i++){
      if(cancelExport)throw new Error('cancelled');
      renderInto(ctx,W/V.w,S,(i/fps)%durationOf(S),'export');
      const data=ctx.getImageData(0,0,W,H).data;
      const palette=quantize(data,256,{format:'rgba4444',oneBitAlpha:true});
      const index=applyPalette(data,palette,'rgba4444');
      const ti=palette.findIndex(c=>c[3]===0);
      gif.writeFrame(index,W,H,{palette,delay,repeat:E.gifLoop?0:-1,...(ti>=0?{transparent:true,transparentIndex:ti}:{})});
      setProgress((i+1)/n);if(i%2===0)await nextFrame();
    }
    gif.finish();await download(new Blob([gif.bytes()],{type:'image/gif'}),'gif');
  }
  async function exportVideo(fmt){
    const M=window.Mediabunny;
    if(!M||typeof VideoEncoder==='undefined')throw new Error('This browser cannot encode video. Use a current Chrome, Edge, Safari or Firefox.');
    const {W,H}=exportDims();const fps=E.fps;const dur=durationOf(S)*E.loops;const n=Math.max(1,Math.round(dur*fps));
    const quality={medium:M.QUALITY_MEDIUM,high:M.QUALITY_HIGH,'very-high':M.QUALITY_VERY_HIGH}[E.videoQuality];
    const codecs=fmt==='mp4'?['avc','hevc','av1']:['vp9','vp8','av1'];
    const codec=await M.getFirstEncodableVideoCodec(codecs,{width:W,height:H,bitrate:quality});
    if(!codec)throw new Error(`This browser cannot encode ${fmt.toUpperCase()} at ${W} × ${H}. Try a smaller size or the other video format.`);
    const cv=document.createElement('canvas');cv.width=W;cv.height=H;const ctx=cv.getContext('2d');
    const output=new M.Output({format:fmt==='mp4'?new M.Mp4OutputFormat():new M.WebMOutputFormat(),target:new M.BufferTarget()});
    const src=new M.CanvasSource(cv,{codec,bitrate:quality});
    output.addVideoTrack(src,{frameRate:fps});
    await output.start();
    for(let i=0;i<n;i++){
      if(cancelExport){await output.cancel();throw new Error('cancelled')}
      renderInto(ctx,W/V.w,S,(i/fps)%durationOf(S),'export');
      await src.add(i/fps,1/fps);
      setProgress((i+1)/n);
    }
    await output.finalize();
    await download(new Blob([output.target.buffer],{type:fmt==='mp4'?'video/mp4':'video/webm'}),fmt);
    return codec;
  }
  async function runExport(){
    if(exporting){cancelExport=true;return}
    const fmt=E.format;exporting=true;cancelExport=false;
    const wasPlaying=playing;setPlaying(false);
    $('span',expGo).textContent='Cancel';setProgress(animated(fmt)?0:null);msg(animated(fmt)?'Rendering frames…':'Exporting…');
    const t0=performance.now();
    try{
      await ensureFonts(S);
      let extra='';
      if(fmt==='png'||fmt==='jpg')await exportStill(fmt);
      else if(fmt==='svg')await exportSVG();
      else if(fmt==='gif')await exportGIF();
      else {const c=await exportVideo(fmt);extra=` (${c.toUpperCase()})`}
      msg(`Exported ${fmt.toUpperCase()}${extra} in ${((performance.now()-t0)/1000).toFixed(1)}s`);
    }catch(err){
      if(err.message==='cancelled')msg('Export cancelled');else{console.error(err);msg(err.message||String(err),true)}
    }finally{
      exporting=false;$('span',expGo).textContent='Export';setProgress(null);setPlaying(wasPlaying);dirty=true;
    }
  }
  expGo.onclick=runExport;

  /* ---------- Start ---------- */
  renderPresetGrid();
  showView(views[0].id);
  syncRows();updateExportInfo();layout();
  ensureFonts(S).then(()=>{dirty=true});
  requestAnimationFrame(frame);

  // A small handle for debugging and automated tests.
  return Shell.current={
    get state(){return S},get time(){return t},
    set:(k,v)=>toolStore.set(k,v),setTime:(x)=>{t=x;setPlaying(false);dirty=true},
    setSize,exportAs:(fmt,opts={})=>{Object.assign(E,opts,{format:fmt});syncRows();updateExportInfo();return runExport()},
    showView,
  };
}

window.Shell={create,rgba,mulberry32};
})();

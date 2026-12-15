/* =====================================================================
   Trailing Text: the example tool.
   Words rise in one after another behind highlight blocks, hold, then fade.

   Everything a tool needs is in this one object. The shell (shell/) does
   the rest. Copy this file to start a new tool.
   ===================================================================== */
const FONTS=['DM Sans','Barlow','Inter','Space Grotesk','Geist','Geist Mono'];

/* Shared layout so the canvas and SVG renderers place words identically. */
const measureCtx=document.createElement('canvas').getContext('2d');
function fontCSS(s){return `${s.weight} ${s.size}px "${s.font}"`}
function layoutWords(s,info){
  const ctx=measureCtx;ctx.font=fontCSS(s);ctx.letterSpacing=s.spacing+'px';
  const words=(s.caps?s.text.toLocaleUpperCase():s.text).trim().split(/\s+/).filter(Boolean);
  const pad=s.hlOn?s.hlPad:0;
  const m=ctx.measureText('Hg');
  const asc=m.fontBoundingBoxAscent??s.size*.9,desc=m.fontBoundingBoxDescent??s.size*.25;
  const space=ctx.measureText(' ').width;
  const lineH=s.size*s.lineHeight,maxW=info.w-s.margin*2;
  const boxes=words.map(w=>({w,tw:ctx.measureText(w).width}));
  // greedy wrap
  const lines=[];let cur=[],curW=0;
  for(const b of boxes){const bw=b.tw+pad*2;const add=cur.length?space+bw:bw;
    if(cur.length&&curW+add>maxW){lines.push({items:cur,width:curW});cur=[b];curW=bw}else{cur.push(b);curW+=add}}
  if(cur.length)lines.push({items:cur,width:curW});
  const blockH=lines.length*lineH;let y0=(info.h-blockH)/2;
  const out=[];
  lines.forEach((ln,li)=>{let x=(info.w-ln.width)/2;const top=y0+li*lineH;const base=top+(lineH-(asc+desc))/2+asc;
    ln.items.forEach(b=>{out.push({word:b.w,x,base,tw:b.tw,boxX:x,boxY:base-asc,boxW:b.tw+pad*2,boxH:asc+desc,pad});x+=b.tw+pad*2+space})});
  return out;
}
/* Entrance order for each word. Random uses the seed, so New seed reshuffles it. */
function entranceOrder(s,n,random){
  const idx=[...Array(n).keys()];
  if(s.from==='End')return idx.map(i=>n-1-i);
  if(s.from==='Random'){const p=[...idx];for(let i=n-1;i>0;i--){const j=Math.floor(random()*(i+1));[p[i],p[j]]=[p[j],p[i]]}const ord=[];p.forEach((w,k)=>ord[w]=k);return ord}
  return idx;
}
const easeOut=p=>1-Math.pow(1-p,4);

/* Animation state for word i at time t: {alpha, dy}. */
function wordAnim(s,i,n,t,dur,order){
  const start=order*s.stagger;
  const p=Math.min(1,Math.max(0,(t-start)/s.wordDur));const e=easeOut(p);
  let alpha=e;
  if(s.fadeOut){const fo=Math.min(.4,dur*.2);const q=Math.min(1,Math.max(0,(t-(dur-fo))/fo));alpha*=1-q}
  return {alpha,dy:(1-e)*s.size*s.rise};
}

Shell.create({
  id:'trailing-text',
  name:'Trailing Text',
  size:{w:1200,h:800},

  defaults:{
    text:'a flying monkey forgot to land',caps:false,font:'DM Sans',size:74,weight:400,spacing:-3,lineHeight:1.15,margin:60,
    color:'#000000',colorA:100,
    hlOn:true,hl:'#cdff33',hlA:100,hlPad:6,hlRad:1,
    stagger:.1,wordDur:.6,rise:.4,hold:2.4,from:'Start',fadeOut:true,
    bg:'Solid',bgColor:'#ffffff',bgA:100,bgColor2:'#bfcaff',
  },

  // Loop length in seconds. 0 would make this a still-image tool.
  duration:s=>{const n=Math.max(1,s.text.trim().split(/\s+/).filter(Boolean).length);return +((n-1)*s.stagger+s.wordDur+s.hold).toFixed(3)},

  // Fonts the shell must load before drawing or exporting.
  fonts:s=>[fontCSS({...s,size:40})],

  panels:[
    {id:'controls',title:'Controls',sections:[
      {title:'Text',open:true,controls:[
        {type:'text',key:'text',label:'Text Content'},
        {type:'toggle',key:'caps',label:'Force Caps'},
        {type:'select',key:'font',label:'Font',options:FONTS,previewFont:true},
        {type:'slider',key:'size',label:'Font Size',min:12,max:200},
        {type:'slider',key:'weight',label:'Font Weight',min:300,max:700,step:100},
        {type:'slider',key:'spacing',label:'Letter Spacing',min:-10,max:20},
        {type:'slider',key:'lineHeight',label:'Line Height',min:.8,max:2,step:.05},
        {type:'slider',key:'margin',label:'Side Margin',min:0,max:300,step:10},
        {type:'color',key:'color',alpha:'colorA',label:'Text Colour'},
      ]},
      {title:'Highlight',open:false,controls:[
        {type:'toggle',key:'hlOn',label:'Show Highlight'},
        {type:'color',key:'hl',alpha:'hlA',label:'Highlight Colour',show:s=>s.hlOn},
        {type:'slider',key:'hlPad',label:'Padding',min:0,max:40,show:s=>s.hlOn},
        {type:'slider',key:'hlRad',label:'Corner Rounding',min:0,max:40,show:s=>s.hlOn},
      ]},
      {title:'Background',open:false,controls:[
        {type:'segmented',key:'bg',label:'Type',options:['None','Solid','Gradient']},
        {type:'color',key:'bgColor',alpha:'bgA',label:'Colour',show:s=>s.bg!=='None'},
        {type:'color',key:'bgColor2',label:'Colour 2',show:s=>s.bg==='Gradient'},
      ]},
    ]},
    {id:'motion',title:'Motion',sections:[
      {title:'Timing',open:true,controls:[
        {type:'slider',key:'stagger',label:'Stagger (s)',min:0,max:1,step:.05},
        {type:'slider',key:'wordDur',label:'Word In (s)',min:.1,max:2,step:.05},
        {type:'slider',key:'hold',label:'Hold (s)',min:0,max:8,step:.1},
        {type:'slider',key:'rise',label:'Rise Distance',min:0,max:1.5,step:.05},
      ]},
      {title:'Direction',open:true,controls:[
        {type:'segmented',key:'from',label:'Origin',options:['Start','End','Random']},
        {type:'toggle',key:'fadeOut',label:'Fade Out at End'},
      ]},
    ]},
  ],

  /* Draw one frame. ctx is already scaled: draw in artboard units (info.w × info.h). */
  render(ctx,s,t,info){
    const {w,h,rgba}=info;
    if(s.bg==='Solid'){ctx.fillStyle=rgba(s.bgColor,s.bgA);ctx.fillRect(0,0,w,h)}
    else if(s.bg==='Gradient'){const g=ctx.createLinearGradient(0,0,w,h);g.addColorStop(0,rgba(s.bgColor,s.bgA));g.addColorStop(1,rgba(s.bgColor2,s.bgA));ctx.fillStyle=g;ctx.fillRect(0,0,w,h)}
    const items=layoutWords(s,info);const order=entranceOrder(s,items.length,info.random);
    ctx.font=fontCSS(s);ctx.letterSpacing=s.spacing+'px';ctx.textBaseline='alphabetic';
    items.forEach((it,i)=>{
      const a=wordAnim(s,i,items.length,t,info.duration,order[i]);if(a.alpha<=0)return;
      ctx.save();ctx.globalAlpha=a.alpha;ctx.translate(0,a.dy);
      if(s.hlOn){ctx.fillStyle=rgba(s.hl,s.hlA);ctx.beginPath();ctx.roundRect(it.boxX,it.boxY,it.boxW,it.boxH,Math.min(s.hlRad,it.boxH/2));ctx.fill()}
      ctx.fillStyle=rgba(s.color,s.colorA);ctx.fillText(it.word,it.x+it.pad,it.base);
      ctx.restore();
    });
  },

  /* Optional: real vector output. Without this, SVG is not offered. */
  renderSVG(s,t,info){
    const {w,h,rgba}=info;const x=v=>+v.toFixed(2);
    const e=str=>str.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
    let bg='',defs='';
    if(s.bg==='Solid')bg=`<rect width="${w}" height="${h}" fill="${rgba(s.bgColor,s.bgA)}"/>`;
    else if(s.bg==='Gradient'){defs=`<defs><linearGradient id="bg" x1="0" y1="0" x2="${w}" y2="${h}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${rgba(s.bgColor,s.bgA)}"/><stop offset="1" stop-color="${rgba(s.bgColor2,s.bgA)}"/></linearGradient></defs>`;bg=`<rect width="${w}" height="${h}" fill="url(#bg)"/>`}
    const items=layoutWords(s,info);const order=entranceOrder(s,items.length,info.random);
    const words=items.map((it,i)=>{const a=wordAnim(s,i,items.length,t,info.duration,order[i]);if(a.alpha<=0)return '';
      const r=s.hlOn?`<rect x="${x(it.boxX)}" y="${x(it.boxY)}" width="${x(it.boxW)}" height="${x(it.boxH)}" rx="${x(Math.min(s.hlRad,it.boxH/2))}" fill="${rgba(s.hl,s.hlA)}"/>`:'';
      return `<g opacity="${x(a.alpha)}" transform="translate(0 ${x(a.dy)})">${r}<text x="${x(it.x+it.pad)}" y="${x(it.base)}">${e(it.word)}</text></g>`}).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${defs}${bg}<g font-family="${e(s.font)}, sans-serif" font-size="${s.size}" font-weight="${s.weight}" letter-spacing="${s.spacing}" fill="${rgba(s.color,s.colorA)}">${words}</g></svg>`;
  },
});

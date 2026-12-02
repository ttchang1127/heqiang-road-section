(() => {
  const find = id => document.getElementById(id);
  const plot = find('ugDrawing'), body = find('ugRows');
  const form = [
    {id:'A', name:'雨水箱涵', color:'#48768c', x:1.1, top:.7, w:2, h:3.5},
    {id:'B', name:'電纜溝', color:'#a16c39', x:5.3, top:.5, w:1.4, h:1.6},
    {id:'C', name:'自來水（大管）', color:'#21799a', x:7.8, top:1, w:.6, pipe:true},
    {id:'D', name:'自來水（小管）', color:'#326aaa', x:9.6, top:.8, w:.2, pipe:true},
    {id:'E', name:'橫向灌溉溝', color:'#57835d', x:6.75, top:.4, w:13.5, h:1.4},
    {id:'G', name:'側溝集水井', color:'#376388', x:10.5, top:0, w:1.2, h:1.5, well:true},
    {id:'H', name:'雨水箱涵匯流井', color:'#906046', x:3.3, top:0, w:1, h:2, well:true}
  ];
  const defaults = () => form.map(v=>({...v}));
  const key='heqiang-utility-layout-v2';
  const visibilityKey='heqiang-utility-hidden-v1';
  const colorKey='heqiang-utility-colors-v1';
  const utilities=[...form,{id:'F',name:'道路水溝'}].sort((a,b)=>a.id.localeCompare(b.id));
  const surfaceDitch=find('surfaceDitch');
  const undergroundDitch=find('ugObjects').querySelector('[data-visibility="F"]');
  const ditchColor=find('ditchColor');
  ditchColor.innerHTML=colorOptions();
  function readColors(data){
    if(!data||typeof data!=='object'||Array.isArray(data))return null;
    const entries=Object.entries(data);
    if(!entries.every(([id,color])=>utilities.some(p=>p.id===id)&&validSectionColor(color)))return null;
    return new Map(entries);
  }
  let colors=new Map();
  try{colors=readColors(JSON.parse(localStorage.getItem(colorKey)))??colors}catch{}
  function persistColors(){
    try{localStorage.setItem(colorKey,JSON.stringify(Object.fromEntries(colors)))}catch{}
  }
  const sceneKey='heqiang-3d-hidden-v1';
  const validSceneHidden=ids=>Array.isArray(ids)&&ids.every(id=>id==='sketches'||
    initial.some(band=>band[0]!=='drain'&&band[0]===id));
  let sceneHidden=new Set();
  try{
    const saved=JSON.parse(localStorage.getItem(sceneKey));
    if(validSceneHidden(saved))sceneHidden=new Set(saved);
  }catch{}
  function persistSceneVisibility(){
    try{localStorage.setItem(sceneKey,JSON.stringify([...sceneHidden]))}catch{}
  }
  const validHidden=ids=>Array.isArray(ids)&&ids.every(id=>utilities.some(p=>p.id===id));
  let hidden=new Set();
  try{
    const saved=JSON.parse(localStorage.getItem(visibilityKey));
    if(validHidden(saved))hidden=new Set(saved);
  }catch{}
  function persistVisibility(){
    try{localStorage.setItem(visibilityKey,JSON.stringify([...hidden]))}catch{}
  }
  const coord=n=>Number.isInteger(Math.round(n*1000)/10)?n.toFixed(2):n.toFixed(3);
  const fmt=n=>n.toFixed(2), round=n=>Math.round(n*100)/100, height=p=>p.pipe?p.w:p.h;
  const valid=p=>[p.x,p.top,p.w,height(p)].every(Number.isFinite)&&Math.abs(p.x)<=10000&&p.w>=.01&&p.w<=1000&&height(p)>=.01&&p.top>=0&&round(p.top+height(p))<=5;
  function readUtilities(data, allowLegacy=false){
    const expected=allowLegacy?form.filter(p=>!p.well):form;
    if(!Array.isArray(data)||data.length!==expected.length)return null;
    const restored=[];
    for(const p of form){
      if(allowLegacy&&p.well){
        restored.push({...p});
        continue;
      }
      const saved=data.find(v=>v?.id===p.id);
      if(!saved)return null;
      const item={...p,x:saved.x,top:saved.top,w:saved.w,h:saved.h};
      if(!valid(item))return null;
      restored.push(item);
    }
    return restored;
  }
  let items=defaults(), active='A', moving=null, frame, roadScene, sceneLoading;
  try{
    const current=localStorage.getItem(key);
    const saved=JSON.parse(current??localStorage.getItem('heqiang-utility-layout-v1'));
    if(!current&&Array.isArray(saved)){
      const irrigation=saved.find(v=>v?.id==='E');
      if(irrigation) Object.assign(irrigation,{w:13.5,h:1.4,x:irrigation.x===12?6.75:irrigation.x,top:Math.min(irrigation.top,3.6)});
    }
    const restored=readUtilities(saved)??readUtilities(saved,true);
    if(restored){
      items=restored;
      if(!current||saved.length!==form.length)persist();
    }
  } catch {}
  function persist(){try{localStorage.setItem(key,JSON.stringify(items))}catch{}}
  const unit=62, baseGround=83, left=68;
  let ground=baseGround, sectionHeight=480;
  const plan=createSectionPlan({
    unit,left,ids:[...utilities.map(p=>p.id),'T'],snapAxis,
    selectItem(id){if(id==='F'||id==='T')draw();else select(id)},
    moveComponent(shape,points,z){sketch.moveOnPlan(shape,points,z)},
    saveComponents(){sketch.savePlanMove()},
    moveItem:movePlanItem,
    changed(refreshTable,saveUtilities){
      if(saveUtilities){persist();persistSurface();persistTransformer()}
      if(refreshTable)renderTable();
      draw();
    }
  });
  const sketch=createSectionSketch({
    plot, unit, redraw:draw,navigateTo:plan.goTo,
    toWorld(e){const pt=coords(e);return [(pt.x-left)/unit+frame.lo,(pt.y-ground)/unit]},
    inFrame(x){return x>=frame.lo && x<=frame.hi}
  });
  function layout(){
    const surfaceEnd=offsets().at(-1)/100;
    const visible=items.filter(p=>!hidden.has(p.id));
    if(transformer.visible)visible.push(transformerFootprint());
    const lo=Math.floor(Math.min(-2,sketch.minX,...visible.map(p=>p.x-p.w/2-.75)));
    const hi=Math.ceil(Math.max(16,sketch.maxX,surfaceEnd+.6,...visible.map(p=>p.x+p.w/2+.75)));
    return {lo,hi,width:left+(hi-lo)*unit+28};
  }
  function ditchFootprint(a=offsets()){
    const index=parts.findIndex(p=>p[0]==='drain');
    const start=a[index]/100, end=a[index+1]/100;
    return {
      id:'F',name:'道路水溝',color:ditchDisplayColor??'#246878',
      x:(start+end)/2,w:end-start,index,lockedLeft:index===0,lockedRight:index===parts.length-1,
      minEdge:index>0?a[index-1]/100+.01:start,
      maxEdge:index+1<parts.length?a[index+2]/100-.01:end
    };
  }
  function movePlanItem(id,x,w){
    if(id==='T'){
      const next=readTransformer({...transformer,x,w:w??transformer.w});
      if(next){transformer=next;render(false)}
      return;
    }
    if(id!=='F'){
      const p=items.find(item=>item.id===id);
      const next={...p,x,w:w??p.w};
      if(valid(next))Object.assign(p,next);
      return;
    }
    const a=offsets(), ditch=ditchFootprint(a), i=ditch.index;
    const width=w??ditch.w;
    const start=Math.round((x-width/2)*100), end=Math.round((x+width/2)*100);
    if(start<Math.round(ditch.minEdge*100)||end>Math.round(ditch.maxEdge*100)||end<=start||
       (ditch.lockedLeft&&start!==a[i])||(ditch.lockedRight&&end!==a[i+1]))return;
    if(i>0)parts[i-1][2]+=start-a[i];
    if(i+1<parts.length)parts[i+1][2]+=a[i+1]-end;
    parts[i][2]=end-start;
    render();
  }
  function draw(){
    if(!moving&&!plan.dragging)frame=layout();
    const cabinet=transformerFootprint(), cabinetInSection=cabinet.visible&&plan.includes('T');
    const rise=cabinet.visible?Math.ceil(cabinet.h*unit):0;
    ground=baseGround+rise;
    sectionHeight=480+rise;
    const bottom=ground+5*unit;
    const {lo,hi,width}=frame, X=v=>left+(v-lo)*unit, Y=d=>ground+d*unit;
    plot.setAttribute('viewBox','0 0 '+width+' '+sectionHeight);
    plot.style.minWidth=Math.round(width*.80)+'px';
    let art='<title>和強路右半幅 · 地下設施配置</title><defs><pattern id="grid20" x="'+X(0)+'" y="'+ground+'" width="12.4" height="12.4" patternUnits="userSpaceOnUse"><path d="M12.4 0 H0 V12.4" stroke="#c4d8d8" fill="none"/></pattern><pattern id="grid100" x="'+X(0)+'" y="'+ground+'" width="62" height="62" patternUnits="userSpaceOnUse"><path d="M62 0 H0 V62" stroke="#91b5b7" fill="none"/></pattern></defs><g font-family="PingFang TC,Microsoft JhengHei,sans-serif" text-anchor="middle" fill="#28464e">';
    const span=(hi-lo)*unit;
    for(const fill of ['#f5f9f8','url(#grid20)','url(#grid100)'])art+='<rect x="'+left+'" y="'+ground+'" width="'+span+'" height="'+5*unit+'" fill="'+fill+'"/>';
    const surfaceOffsets=offsets();
    const bands=parts.map(([id,name,cm,color],index)=>({
      id,name,start:surfaceOffsets[index]/100,width:cm/100,
      color:id==='drain'&&ditchDisplayColor?ditchDisplayColor:color
    })).filter(band=>band.id!=='drain'||showDitch);
    const ditch=ditchFootprint(surfaceOffsets), ditchInSection=showDitch&&plan.includes('F');
    for(const {id,name,start,width:w,color} of bands){
      if(id==='drain'&&!ditchInSection)continue;
      art+='<rect x="'+X(start)+'" y="'+(ground-22)+'" width="'+w*unit+'" height="21" fill="'+color+'"/>';
      if(w>.59)art+=txt(X(start+w/2),52,name,w<1.1?12:15);
    }
    art+=line(left,ground,X(hi),ground,'#32585c','stroke-width="2"');
    for(let d=0;d<=5;d++) art+=txt(left-10,Y(d)+4,d===0?'0.00':'−'+fmt(d),14,'text-anchor="end"');
    art+=txt(left-12,55,'Y（m）',14,'text-anchor="end"');
    for(const [v,n,clr] of [[0,'CL · 0.00','#29595c'],[13.5,'ROW · 13.50','#a6442c']]){
      art+=line(X(v),28,X(v),bottom,clr,'stroke-dasharray="6 4"')+txt(X(v),20,n,15,'fill="'+clr+'"');
    }
    art+=txt(X(6.75),20,'剖切 Z＝'+fmt(plan.state.cut)+' m',15,'font-weight="700"');
    if(cabinetInSection){
      const x=X(cabinet.x), w=cabinet.w*unit, y=Y(-cabinet.h);
      const dimensions=fmt(cabinet.w)+' × '+fmt(cabinet.h)+' m';
      art+='<g data-utility="T"><title>變電箱　寬 × 高 '+dimensions+'</title>'+
        '<rect x="'+(x-w/2)+'" y="'+y+'" width="'+w+'" height="'+cabinet.h*unit+'" fill="#bed1bd" stroke="'+cabinet.color+'" stroke-width="2"/>'+
        txt(x,ground-(ground-y)/2+4,w>54?'變電箱':'T',13,'fill="#2e4a35"')+'</g>';
    }
    const interval=Math.max(1,Math.ceil((hi-lo)/30));
    for(let i=Math.ceil(lo/interval)*interval;i<=hi;i+=interval)art+=txt(X(i),bottom+20,i,14);
    art+=txt((left+X(hi))/2,bottom+44,'距道路中心的水平偏距 X（m）',15);
    const drawingOrder=[items.find(v=>v.id==='E'),...items.filter(v=>v.id!=='E' && v.id!==active)];
    if(active!=='E')drawingOrder.push(items.find(v=>v.id===active));
    for(const p of drawingOrder){
      if(hidden.has(p.id)||!plan.includes(p.id))continue;
      const x=X(p.x),y=Y(p.top),w=p.w*unit,h=height(p)*unit,c=colors.get(p.id)??p.color;
      const dimensions=p.pipe?'Ø '+fmt(p.w):fmt(p.w)+' × '+fmt(p.h);
      const label=p.id+'  '+dimensions+' m';
      art+='<g data-utility="'+p.id+'"><title>'+p.name+'　'+dimensions+' m</title>';
      if(p.pipe)art+='<circle cx="'+x+'" cy="'+(y+h/2)+'" r="'+w/2+'" fill="'+c+'" fill-opacity=".36" stroke="'+c+'" stroke-width="2.5"/>';
      else art+='<rect x="'+(x-w/2)+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" fill-opacity="'+(p.id==='E'?'.10':'.24')+'" stroke="'+c+'" stroke-width="3"/>';
      if(p.well)art+=line(x-w/2,y,x+w/2,y,c,'stroke-width="5"');
      const tagY=p.top>.4?y-8:y+h+18;
      art+=txt(x,tagY,label,14,'fill="'+c+'" font-weight="700" stroke="white" stroke-width="4" paint-order="stroke"');
      if(p.pipe)art+='<circle cx="'+x+'" cy="'+(y+h/2)+'" r="'+Math.max(12,w/2)+'" fill="transparent"/>';
      art+='</g>';
    }
    const ditchWidth=ditch.w;
    find('ditchCenter').textContent=coord(ditch.x);
    find('ditchWidth').textContent=fmt(ditchWidth);
    const dx=X(ditch.x-ditchWidth/2),end=X(ditch.x+ditchWidth/2),base=Y(.8);
    const ditchFill=ditchDisplayColor??'#8ed4dc', ditchStroke=ditchDisplayColor??'#246878';
    if(ditchInSection)art+='<g data-ditch="F" pointer-events="none"><title>道路水溝 '+fmt(ditchWidth)+' × 0.80 m</title><path d="M'+dx+' '+ground+' V'+base+' H'+end+' V'+ground+'" fill="'+ditchFill+'" fill-opacity=".23" stroke="'+ditchStroke+'" stroke-width="3"/>'+txt(end+6,ground+17,'F '+fmt(ditchWidth)+' × 0.80 m',14,'text-anchor="start" fill="'+ditchStroke+'" stroke="white" stroke-width="4" paint-order="stroke"')+'</g>';
    const legend=utilities.filter(p=>!hidden.has(p.id)&&plan.includes(p.id)).map(p=>p.id+' '+p.name);
    if(cabinetInSection)legend.push('T 變電箱');
    art+=txt((left+X(hi))/2,bottom+71,legend.join('　　'),14)+'</g>';
    art+='<defs><clipPath id="sketchClip"><rect x="'+left+'" y="'+ground+'" width="'+span+'" height="'+5*unit+'"/></clipPath></defs><g clip-path="url(#sketchClip)"><g class="sketch-layer" transform="translate('+X(0)+' '+ground+') scale('+unit+')"></g></g>';
    plot.innerHTML=art;
    sketch.setSection(plan.state.cut);
    sketch.paint();
    const footprints=drawingOrder.filter(p=>!hidden.has(p.id)).map(p=>({
      ...p,color:colors.get(p.id)??p.color,maxWidth:p.pipe?round(5-p.top):1000
    }));
    if(showDitch)footprints.splice(footprints[0]?.id==='E'?1:0,0,ditch);
    if(cabinet.visible)footprints.push(cabinet);
    plan.draw({frame,bands,sketches:sketch.shapes,footprints});
    updateSliceStatus();
    if(location.hash==='#3d'&&roadScene)updateScene();
    const p=items.find(v=>v.id===active);
    find('ugSelection').textContent=p.name+(hidden.has(p.id)?'（已隱藏）':plan.includes(p.id)?'':'（剖切線未通過）')+'　距 CL '+coord(p.x)+' m　頂深 '+fmt(p.top)+' m　底深 '+fmt(p.top+height(p))+' m';
  }
  function updateSliceStatus(){
    for(const row of body.rows){
      const id=row.dataset.id;
      row.querySelector('.slice-status').textContent=hidden.has(id)?'已隱藏':plan.includes(id)?'已剖切':'未剖切';
    }
    find('ditchSlice').textContent=!showDitch?'已隱藏':plan.includes('F')?'已剖切':'未剖切';
  }
  function spanInputs(p){
    const span=plan.spanFor(p.id);
    return [['start','Z 起點'],['end','Z 終點']].map(([key,label])=>
      '<td><input type="number" min="-1000" max="0" step="0.01" data-z="'+key+
      '" aria-label="'+p.name+' '+label+'" value="'+fmt(span[key])+'"></td>'
    ).join('');
  }
  function renderTable(){
    syncTransformerControls();
    const ditch=plan.spanFor('F');
    find('ditchZStart').value=fmt(ditch.start);
    find('ditchZEnd').value=fmt(ditch.end);
    function input(p,prop,label){const range=prop==='x'?'':('min="'+(prop==='top'?'0':'0.01')+'"');return '<input type="number" '+range+' step="'+(prop==='x'?'0.001':'0.01')+'" aria-label="'+p.name+label+'" data-prop="'+prop+'" value="'+(prop==='x'?coord(p[prop]):fmt(p[prop]))+'">'}
    body.innerHTML=items.map(p=>'<tr data-id="'+p.id+'" class="'+(p.id===active?'selected':'')+'"><td><button class="pick" type="button"><span class="swatch" style="background:'+(colors.get(p.id)??p.color)+'" aria-hidden="true"></span>'+p.id+'　'+p.name+'</button></td><td class="visibility-cell"><input type="checkbox" data-visibility="'+p.id+'" aria-label="顯示'+p.name+'" '+(hidden.has(p.id)?'':'checked')+'></td><td class="color-cell"><select data-color="'+p.id+'" aria-label="'+p.name+'顏色">'+colorOptions(colors.get(p.id))+'</select></td><td>'+input(p,'x','中心偏距')+'</td><td>'+input(p,'top','頂深')+'</td><td>'+input(p,'w',p.pipe?'管徑':'寬度')+'</td><td>'+(p.pipe?'同管徑':input(p,'h','構件高'))+'</td><td data-bottom-depth>'+fmt(p.top+height(p))+'</td>'+spanInputs(p)+'<td class="slice-status"></td></tr>').join('');
  }
  function select(id){
    active=id;for(const r of body.rows)r.classList.toggle('selected',r.dataset.id===id);
    draw();
  }
  body.addEventListener('click',e=>{
    if(e.target.dataset.visibility||e.target.dataset.color)return;
    const row=e.target.closest('tr');
    if(row)select(row.dataset.id);
  });
  function syncDitch(){
    showDitch=!hidden.has('F');
    ditchDisplayColor=colors.get('F');
    ditchColor.value=ditchDisplayColor??'';
    find('ditchSwatch').style.backgroundColor=ditchDisplayColor??'#246878';
    surfaceDitch.checked=undergroundDitch.checked=showDitch;
    render();
  }
  function setVisibility(id,visible){
    if(visible)hidden.delete(id);
    else hidden.add(id);
    if(id==='F')syncDitch();
    persistVisibility();
    draw();
  }
  find('ugObjects').addEventListener('change',e=>{
    const field=e.target;
    const id=field.dataset.visibility;
    if(id)setVisibility(id,field.checked);
    const colorId=field.dataset.color;
    if(!colorId)return;
    if(validSectionColor(field.value))colors.set(colorId,field.value);
    else colors.delete(colorId);
    if(colorId==='F')syncDitch();
    else{
      const utility=form.find(p=>p.id===colorId);
      field.closest('tr').querySelector('.swatch').style.backgroundColor=colors.get(colorId)??utility.color;
    }
    persistColors();
    draw();
  });
  surfaceDitch.onchange=()=>setVisibility('F',surfaceDitch.checked);
  function editSpan(id,input){
    const key=input.dataset.z;
    const ok=plan.updateSpan(id,key,input.valueAsNumber);
    input.value=fmt(plan.spanFor(id)[key]);
    find('ugMsg').textContent=ok?'':'Z 起訖須介於 −1000 與 0 m，起點須大於終點，間距至少 0.01 m。';
    return ok;
  }
  for(const input of [find('ditchZStart'),find('ditchZEnd')]){
    input.onchange=()=>{if(editSpan('F',input))draw()};
  }
  body.addEventListener('change',e=>{
    const input=e.target;
    const field=input.dataset.prop, endpoint=input.dataset.z;
    if(!field&&!endpoint)return;
    const row=input.closest('tr');
    const p=items.find(v=>v.id===row.dataset.id);
    if(endpoint){
      if(editSpan(p.id,input))select(p.id);
      return;
    }
    const v=e.target.valueAsNumber, next={...p,[field]:field==='x'?Math.round(v*1000)/1000:round(v)};
    if(!valid(next)){e.target.value=field==='x'?coord(p.x):fmt(p[field]);find('ugMsg').textContent='請檢查輸入值。尺寸至少 0.01 m，構件須容納在深度 0 至 5 m 內。';return}
    Object.assign(p,next);active=p.id;find('ugMsg').textContent='';persist();draw();
    e.target.value=field==='x'?coord(p.x):fmt(p[field]);row.querySelector('[data-bottom-depth]').textContent=fmt(p.top+height(p));
  });
  // Each candidate translates the whole outline until one of its two extrema meets a grid line.
  function snapAxis(value, edges, low, high){
    let closest=value, distance=Infinity;
    for(const offset of edges){
      const first=Math.ceil((low+offset)/snapStepM-1e-8), last=Math.floor((high+offset)/snapStepM+1e-8);
      if(first>last)continue;
      const tick=Math.max(first,Math.min(last,Math.round((value+offset)/snapStepM)));
      const position=tick*snapStepM-offset, error=Math.abs(position-value);
      if(error<distance-1e-9){closest=position;distance=error}
    }
    return Math.round(closest*1000)/1000;
  }
  function coords(e){return new DOMPoint(e.clientX,e.clientY).matrixTransform(plot.getScreenCTM().inverse())}
  plot.onpointerdown=e=>{
    if(moving||sketch.pointerDown(e))return;
    const target=e.target.closest('[data-utility]');if(!target||moving)return;
    if(target.dataset.utility==='T'){
      e.preventDefault();moving={cabinet:true,id:e.pointerId,start:coords(e),x:transformerFootprint().x,original:transformer.x};
      plot.setPointerCapture(e.pointerId);return;
    }
    const p=items.find(v=>v.id===target.dataset.utility);
    e.preventDefault();moving={p,id:e.pointerId,start:coords(e),x:p.x,top:p.top};
    plot.setPointerCapture(e.pointerId);select(p.id);find('ugMsg').textContent='';
  };
  plot.onpointermove=e=>{
    if(sketch.pointerMove(e))return;
    if(!moving||moving.id!==e.pointerId)return;
    const d=moving,now=coords(e);
    const x=d.x+(now.x-d.start.x)/unit;
    if(d.cabinet){
      const half=transformer.w/2;
      const next=snapBox.checked?snapAxis(x,[-half,half],-10000,10000):round(Math.max(-10000,Math.min(10000,x)));
      movePlanItem('T',next);draw();return;
    }
    const y=d.top+(now.y-d.start.y)/unit, h=height(d.p);
    if(snapBox.checked){
      d.p.x=snapAxis(x,[-d.p.w/2,d.p.w/2],-10000,10000);
      d.p.top=snapAxis(y,[0,h],0,5-h);
    }else{
      d.p.x=round(Math.max(-10000,Math.min(10000,x)));
      d.p.top=round(Math.min(5-h,Math.max(0,y)));
    }
    renderTable();draw();
  };
  plot.onpointerup=plot.onpointercancel=e=>{
    if(sketch.pointerEnd(e))return;
    if(!moving||moving.id!==e.pointerId)return;
    if(moving.cabinet){
      if(e.type==='pointercancel'){transformer.x=moving.original;render(false)}
      moving=null;persistTransformer();draw();return;
    }
    moving=null;persist();draw();
  };
  find('ugReset').onclick=()=>{
    const initialPlan=plan.defaults();
    if(plan.state.spans.T)initialPlan.spans.T=plan.state.spans.T;
    items=defaults();active='A';hidden.clear();colors.clear();plan.replace(initialPlan);
    find('ugMsg').textContent='';
    persist();persistVisibility();persistColors();syncDitch();renderTable();draw();
  };
  find('ugDownload').onclick=()=>{
    const copy=plot.cloneNode(true);copy.querySelectorAll('[data-draft]').forEach(el=>el.remove());copy.removeAttribute('style');copy.setAttribute('width',frame.width);copy.setAttribute('height',sectionHeight);
    const uri=URL.createObjectURL(new Blob([copy.outerHTML],{type:'image/svg+xml'}));
    const link=document.createElement('a');link.href=uri;link.download='和強路_地下配置.svg';link.click();setTimeout(()=>URL.revokeObjectURL(uri),2000);
  };
  function fileStatus(message,error=false){
    const status=find('fileStatus');
    status.hidden=false;
    status.classList.toggle('error',error);
    status.textContent=message;
  }
  function syncTransformerControls(){
    const {start,end}=plan.spanFor('T');
    find('transformerZ').value=coord((start+end)/2);
    find('transformerLength').value=fmt(start-end);
  }
  for(const [id,field] of [['transformerX','x'],['transformerWidth','w'],['transformerHeight','h'],['transformerVisible','visible']]){
    const input=find(id);
    input.onchange=()=>{
      const value=field==='visible'?input.checked:field==='x'?
        Math.round(input.valueAsNumber*1000)/1000:round(input.valueAsNumber);
      const next=readTransformer({...transformer,[field]:value});
      if(next){transformer=next;persistTransformer()}
      render(false);draw();
      if(!next)find('transformerStatus').textContent='請輸入有效位置或尺寸。';
    };
  }
  for(const id of ['transformerZ','transformerLength']){
    find(id).onchange=()=>{
      const center=find('transformerZ').valueAsNumber, length=round(find('transformerLength').valueAsNumber);
      const start=Math.round((center+length/2)*1000)/1000;
      const end=Math.round((center-length/2)*1000)/1000;
      const ok=plan.setSpan('T',{start,end});
      syncTransformerControls();draw();render(false);
      if(!ok)find('transformerStatus').textContent='箱體 Z 範圍須介於 −1000 與 0 m，長度至少 0.01 m。';
    };
  }
  const layoutFormat='heqiang-road-section';
  find('saveLayout').onclick=()=>{
    const configuration={
      format:layoutFormat,version:3,
      surface:serializeSurface(),
      transformer,
      utilities:items.map(({id,x,top,w,h})=>({id,x,top,w,h})),
      hidden:[...hidden],
      sceneHidden:[...sceneHidden],
      colors:Object.fromEntries(colors),
      sketches:sketch.shapes,
      plan:plan.state,
      snap:snapBox.checked
    };
    const json=JSON.stringify(configuration,null,2);
    const url=URL.createObjectURL(new Blob([json+'\n'],{type:'application/json'}));
    const link=document.createElement('a');
    link.href=url;
    link.download='和強路_斷面配置.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
    fileStatus('已匯出配置 JSON。可用「載入配置」重新開啟。');
  };
  const fileInput=find('layoutFile');
  find('loadLayout').onclick=()=>fileInput.click();
  let loadRequest=0;
  fileInput.onchange=async()=>{
    const [file]=fileInput.files;
    if(!file)return;
    const request=++loadRequest;
    fileInput.value='';
    try{
      const data=JSON.parse(await file.text());
      if(request!==loadRequest)return;
      if(data?.format!==layoutFormat||![1,2,3].includes(data.version))throw new Error('format');
      const surface=readSurface(data.surface);
      const drawings=sketch.readShapes(data.sketches);
      const restored=readUtilities(data.utilities,data.version===1);
      const restoredPlan=data.version===3?plan.read(data.plan):plan.defaults();
      const restoredSceneHidden=data.sceneHidden??[];
      const restoredColors=readColors(data.colors??{});
      const restoredTransformer=readTransformer(data.transformer??defaultTransformer());
      if(!restored||!restoredPlan||!restoredColors||!restoredTransformer||!surface||!drawings||!validHidden(data.hidden)||!validSceneHidden(restoredSceneHidden)||
         typeof data.snap!=='boolean')throw new Error('layout');

      parts=surface;persistSurface();
      transformer=restoredTransformer;persistTransformer();
      items=restored;persist();
      hidden=new Set(data.hidden);persistVisibility();
      sceneHidden=new Set(restoredSceneHidden);persistSceneVisibility();
      colors=restoredColors;persistColors();
      snapBox.checked=data.snap;snapBox.onchange();
      plan.replace(restoredPlan);
      sketch.replaceShapes(drawings);
      syncDitch();renderTable();draw();
      find('ugMsg').textContent='';
      fileStatus('已載入 '+file.name);
    }catch{
      if(request!==loadRequest)return;
      fileStatus('無法載入。請選擇本工具儲存的有效配置 JSON 檔。',true);
    }
  };
  function setSceneVisibility(keys,visible){
    const components=[];
    for(const key of keys){
      const [kind,id]=key.split(':');
      if(kind==='member')components.push(id);
      else if(kind==='transformer')transformer.visible=visible;
      else{
        const muted=kind==='utility'?hidden:sceneHidden;
        if(visible)muted.delete(id);
        else muted.add(id);
      }
    }
    if(components.length)sketch.setComponentVisibility(components,visible);
    persistVisibility();persistSceneVisibility();persistTransformer();syncDitch();renderTable();draw();
  }
  function updateScene(){
    const a=offsets(),ditch=ditchFootprint(a);
    const bands=parts.map(([id,name,cm,color],index)=>({
      id,name,start:a[index]/100,w:cm/100,color,visible:!sceneHidden.has(id)
    }));
    const facilities=items.map(p=>({
      ...p,h:height(p),...plan.spanFor(p.id),color:colors.get(p.id)??p.color,visible:!hidden.has(p.id)
    }));
    facilities.push({...ditch,...plan.spanFor('F'),top:0,h:.8,visible:showDitch});
    facilities.push({...transformerFootprint(),...plan.spanFor('T')});
    roadScene.setModel({
      bands,facilities,sketches:sketch.shapes,showSketches:!sceneHidden.has('sketches'),
      length:plan.state.length,cut:plan.state.cut,width:a.at(-1)/100,row:limit/100,
      snap:snapBox.checked
    });
  }
  function openScene(){
    if(roadScene){updateScene();return}
    if(sceneLoading)return;
    const script=document.createElement('script');
    script.src='road-3d.js?v=sketch-pipes1';
    sceneLoading=true;
    function fail(){
      sceneLoading=false;
      find('sceneMessage').hidden=false;
      find('sceneMessage').textContent='無法啟動 3D。請使用支援 WebGL 2 的瀏覽器，或切回地面與地下配置。';
    }
    script.onload=()=>{
      sceneLoading=false;
      try{
        roadScene=window.createRoad3D({changeCut:plan.goTo,changeVisibility:setSceneVisibility});
        if(location.hash==='#3d')updateScene();
      }catch(error){console.error(error);fail()}
    };
    script.onerror=fail;
    document.head.append(script);
  }
  function switchView(){
    const view=['#underground','#3d'].includes(location.hash)?location.hash:'#surface';
    find('underground').hidden=view!=='#underground';
    find('road3d').hidden=view!=='#3d';
    find('surface').hidden=view!=='#surface';
    document.body.classList.toggle('ug-only',view!=='#surface');
    for(const a of document.querySelectorAll('.viewtabs a'))a.toggleAttribute('aria-current',a.hash===view);
    if(view==='#underground'){renderTable();draw()}
    if(view==='#3d')openScene();
  }
  const canvases=[find('planCanvas'),find('ugCanvas')];
  for(const [index,canvas] of canvases.entries()){
    canvas.addEventListener('scroll',()=>{
      const other=canvases[1-index];
      if(other.scrollLeft!==canvas.scrollLeft)other.scrollLeft=canvas.scrollLeft;
    });
  }
  syncDitch();
  syncTransformerControls();
  window.addEventListener('hashchange',switchView);switchView();
})();

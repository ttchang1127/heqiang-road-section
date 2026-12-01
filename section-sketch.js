function createSectionSketch({plot,redraw,toWorld,inFrame}){
  const el=id=>document.getElementById(id);
  const mode=el('penMode'),width=el('penWidth'),radius=el('penRadius'),side=el('penSide'),hint=el('penHint');
  const color=el('penColor'), preview=el('penColorPreview');
  const defaultStroke='#9d3d58';
  color.innerHTML=colorOptions();
  function showColor(value=''){
    color.value=value;
    preview.style.backgroundColor=value||defaultStroke;
  }
  showColor();
  const storeKey='heqiang-section-sketch-v1';
  let shapes=[],selected=-1,points=[],hover=null,translation=null,sectionZ=defaultSectionZ;
  const same=(a,b)=>a&&b&&a[0]===b[0]&&a[1]===b[1];
  const chord=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  function problem(s){
    if(!Number.isFinite(s.width)||s.width<.10||s.width>.50)return '線寬須介於 0.10 與 0.50 m。';
    if(s.kind==='arc'){
      if(!Number.isFinite(s.r)||s.r<=0)return '請輸入大於零的半徑 R。';
      if(s.pts.length===2){
        const min=chord(...s.pts)/2;
        if(min>s.r+1e-10)return '兩端點距離超過直徑。請縮短弦長或將 R 調至至少 '+(Math.ceil((min-1e-10)*1000)/1000)+' m。';
      }
    }
    return '';
  }
  function readShape(s){
    if(!s||!['line','arc'].includes(s.kind)||!Array.isArray(s.pts)||s.pts.length<2||
       !s.pts.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)))return null;
    const z=s.z??defaultSectionZ;
    if(!Number.isFinite(z)||z>0||z< -1000)return null;
    const shape={kind:s.kind,pts:s.pts.map(p=>p.slice()),width:s.width,z};
    if(s.color!==undefined){
      if(!validSectionColor(s.color))return null;
      shape.color=s.color;
    }
    if(s.kind==='arc'){
      if(s.pts.length!==2||![0,1].includes(s.sweep))return null;
      shape.r=s.r;shape.sweep=s.sweep;
    }
    return problem(shape)?null:shape;
  }
  function readShapes(data){
    if(!Array.isArray(data))return null;
    const restored=data.map(readShape);
    return restored.includes(null)?null:restored;
  }
  try{
    const saved=JSON.parse(localStorage.getItem(storeKey));
    if(Array.isArray(saved))shapes=saved.map(readShape).filter(Boolean);
  }catch{}
  function persist(){try{localStorage.setItem(storeKey,JSON.stringify(shapes))}catch{}}
  function make(kind,pts){
    const shape={kind,pts,width:width.valueAsNumber,z:sectionZ};
    if(color.value)shape.color=color.value;
    if(kind==='arc'){
      shape.r=radius.valueAsNumber;
      shape.sweep=Number(side.value);
    }
    return shape;
  }
  function controls(message){
    const kind=mode.value==='move'?shapes[selected]?.kind:mode.value;
    el('radField').hidden=el('bendField').hidden=kind!=='arc';
    el('penFinish').hidden=mode.value!=='line';el('penFinish').disabled=points.length<2;
    el('penBack').hidden=el('penCancel').hidden=!points.length;
    el('penDelete').hidden=selected<0;
    plot.classList.toggle('sketching',mode.value!=='move');
    hint.textContent=message||(mode.value==='line'?'依序點選起點與轉折點，再按「完成折線」。兩點即可畫直線。':mode.value==='arc'?(points.length?'點選圓弧終點。':'設定中心線半徑 R 及彎向，再點選起點。'):selected>=0?'已選取線條。按住線身可整條移動，也可修改參數或刪除。':'按住線身拖曳可整條移動，點一下可修改線條參數。');
  }
  function path(s,draft=false){
    if(s.pts.length<2||problem(s))return '';
    const [a,b]=s.pts;
    const d=s.kind==='arc'?'M '+a.join(' ')+' A '+s.r+' '+s.r+' 0 0 '+s.sweep+' '+b.join(' '):'M '+s.pts.map(p=>p.join(' ')).join(' L ');
    return '<path d="'+d+'" fill="none" stroke="'+(s.color??defaultStroke)+'" stroke-width="'+s.width+'" stroke-linecap="round" stroke-linejoin="round" '+(draft?'opacity=".65"':'')+'/>';
  }
  function paint(){
    const g=plot.querySelector('.sketch-layer');if(!g)return;
    let art=shapes.map((s,i)=>s.z===sectionZ?'<g data-shape="'+i+'"><title>'+(s.kind==='arc'?'圓弧 R '+s.r+' m':'折線')+' · 線寬 '+s.width+' m</title>'+path(s)+'</g>':'').join('');
    const marks=selected>=0?shapes[selected].pts:points;
    let draft='';
    if(points.length){
      const pts=hover&&!same(hover,points.at(-1))?[...points,hover]:points;
      draft=path(make(mode.value,pts),true);
    }
    for(const p of marks)draft+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r=".062" fill="white" stroke="#88324d" stroke-width=".026"/>';
    g.innerHTML=art+'<g data-draft="" pointer-events="none">'+draft+'</g>';
  }
  function clearDraft(){points=[];hover=null}
  function finish(s){
    const error=problem(s);if(error){controls(error);return}
    shapes.push(s);persist();clearDraft();controls('線條已儲存。可繼續繪圖，或切回選取工具修改。');redraw();
  }
  function world(e){
    const [x,y]=toWorld(e);if(!inFrame(x)||y<-.0001||y>5.0001)return null;
    const step=snapBox.checked?snapStepM:.001;
    return [x,y].map(v=>Math.round(Math.round(v/step)*step*1000)/1000);
  }
  function pointerDown(e){
    if(!e.isPrimary||translation)return true;
    if(e.button!==0)return false;
    if(mode.value==='move'){
      const target=e.target.closest('[data-shape]');
      selected=target?Number(target.dataset.shape):-1;
      if(target){
        const s=shapes[selected],bounds=target.querySelector('path').getBBox();
        translation={id:e.pointerId,shape:s,original:s.pts,origin:toWorld(e),client:[e.clientX,e.clientY],started:false,
          minDy:Math.min(0,-bounds.y),maxDy:Math.max(0,5-bounds.y-bounds.height)};
        e.preventDefault();plot.setPointerCapture(e.pointerId);
        width.value=s.width;showColor(s.color);
        if(s.kind==='arc'){radius.value=s.r;side.value=s.sweep}
      }
      controls();paint();return Boolean(target);
    }
    const p=world(e);if(!p||same(p,points.at(-1)))return true;
    const next=make(mode.value,[...points,p]),msg=problem(next);
    if(msg){controls(msg);return true}
    if(next.kind==='arc'&&next.pts.length===2){finish(next);return true}
    points.push(p);hover=null;controls();paint();return true;
  }
  function pointerMove(e){
    if(translation){
      const t=translation;
      if(t.id!==e.pointerId)return true;
      if(!t.started&&Math.hypot(e.clientX-t.client[0],e.clientY-t.client[1])<3)return true;
      t.started=true;plot.classList.add('moving-line');
      const pos=toWorld(e),anchor=t.original[0];
      let dx=pos[0]-t.origin[0],dy=pos[1]-t.origin[1];
      if(snapBox.checked){
        dx=Math.round((anchor[0]+dx)/snapStepM)*snapStepM-anchor[0];
        dy=Math.round((anchor[1]+dy)/snapStepM)*snapStepM-anchor[1];
      }
      dy=Math.max(t.minDy,Math.min(t.maxDy,dy));
      const mm=v=>Math.round(v*1000)/1000;
      t.shape.pts=t.original.map(([x,y])=>[mm(x+dx),mm(y+dy)]);
      paint();return true;
    }
    if(mode.value==='move')return false;
    if(points.length){hover=world(e);paint()}return true;
  }
  function pointerEnd(e){
    if(!translation||e.pointerId!==translation.id)return false;
    const t=translation;translation=null;plot.classList.remove('moving-line');
    if(e.type!=='pointerup')t.shape.pts=t.original;
    else if(t.started)persist();
    redraw();return true;
  }
  plot.addEventListener('lostpointercapture',pointerEnd);
  mode.onchange=()=>{clearDraft();selected=-1;controls();paint()};
  el('penFinish').onclick=()=>{if(points.length>=2)finish(make('line',points))};
  el('penBack').onclick=()=>{points.pop();hover=null;controls();paint()};
  el('penCancel').onclick=()=>{clearDraft();controls();paint()};
  el('penDelete').onclick=()=>{if(selected>=0){shapes.splice(selected,1);selected=-1;persist();controls();redraw()}};
  for(const field of [width,radius,side,color])field.onchange=()=>{
    showColor(color.value);
    if(selected<0){controls(problem(make(mode.value,points)));paint();return}
    const prior=shapes[selected],s=make(prior.kind,prior.pts),msg=problem(s);
    if(msg){width.value=prior.width;showColor(prior.color);if(prior.kind==='arc')radius.value=prior.r;controls(msg);return}
    shapes[selected]=s;persist();controls();redraw();
  };
  plot.addEventListener('pointerleave',()=>{if(hover){hover=null;paint()}});
  controls();
  // Preserve the visible span of saved sketches if a utility that extended the scene moves away.
  function extent(sign){
    let value=-Infinity;
    for(const s of shapes){
      const margin=s.width/2+(s.kind==='arc'?chord(...s.pts)/2:0);
      for(const p of s.pts)value=Math.max(value,sign*p[0]+margin);
    }
    return sign*value;
  }
  function setSection(z){
    if(z===sectionZ)return;
    sectionZ=z;selected=-1;
    const hadDraft=points.length>0;
    clearDraft();
    controls(hadDraft?'已切換剖切位置，請在此位置重新點選起點。':undefined);
  }
  function replaceShapes(restored){
    shapes=restored;
    selected=-1;clearDraft();
    mode.value='move';
    controls();persist();
  }
  return {
    paint,pointerDown,pointerMove,pointerEnd,readShapes,replaceShapes,setSection,
    get shapes(){return shapes},
    get minX(){return extent(-1)},
    get maxX(){return extent(1)}
  };
}

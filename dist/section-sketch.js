function createSectionSketch({plot,redraw,toWorld,inFrame,navigateTo}){
  const el=id=>document.getElementById(id);
  const mode=el('penMode'),width=el('penWidth'),radius=el('penRadius'),side=el('penSide'),hint=el('penHint');
  const color=el('penColor'), preview=el('penColorPreview');
  const defaultStroke='#9d3d58';
  const action=el('componentAction'), editor=el('componentEditor'), nameField=el('componentName'), registry=el('customRows');
  function cleanName(value){
    if(typeof value!=='string')return null;
    const name=value.trim();
    return name&&name.length<=60&&!/[\u0000-\u001f\u007f]/.test(name)?name:null;
  }
  function readComponent(data){
    if(typeof data?.id!=='string'||!(/^[a-f0-9]{24}$/.test(data.id))||typeof data.visible!=='boolean')return null;
    const name=cleanName(data.name);
    return name?{id:data.id,name,visible:data.visible}:null;
  }
  function newComponentId(){
    return Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
  }
  function shapeType(s){return s.kind==='arc'?'圓弧':s.pts.length===2?'直線':'折線'}
  function shortName(name){
    const chars=Array.from(name);
    return escapeMarkup(chars.length>18?chars.slice(0,18).join('')+'…':name);
  }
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
    if(s.component!==undefined){
      const member=readComponent(s.component);
      if(!member)return null;
      shape.component=member;
    }
    return problem(shape)?null:shape;
  }
  function readShapes(data){
    if(!Array.isArray(data))return null;
    const restored=data.map(readShape);
    if(restored.includes(null))return null;
    const ids=restored.filter(s=>s.component).map(s=>s.component.id);
    return new Set(ids).size===ids.length?restored:null;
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
    const current=mode.value==='move'?shapes[selected]:null;
    const kind=current?.kind??mode.value;
    action.hidden=!current||!editor.hidden;
    action.textContent=current?.component?'重新命名':'轉為構件';
    for(const row of registry.rows)row.classList.toggle('selected',row.dataset.member===current?.component?.id);
    el('radField').hidden=el('bendField').hidden=kind!=='arc';
    el('penFinish').hidden=mode.value!=='line';el('penFinish').disabled=points.length<2;
    el('penBack').hidden=el('penCancel').hidden=!points.length;
    el('penDelete').hidden=!current;
    el('penDelete').textContent=current?.component?'刪除選取構件':'刪除選取線條';
    plot.classList.toggle('sketching',mode.value!=='move');
    hint.textContent=message||(mode.value==='line'?'依序點選起點與轉折點，再按「完成折線」。兩點即可畫直線。':mode.value==='arc'?(points.length?'點選圓弧終點。':'設定中心線半徑 R 及彎向，再點選起點。'):current?.component?'已選取構件「'+current.component.name+'」。可調整線色、線寬及位置。':current?'已選取線條。可以移動、修改參數或轉為構件。':'按住線身拖曳可整條移動，點一下可修改線條參數。');
  }
  function path(s,draft=false){
    if(s.pts.length<2||problem(s))return '';
    const [a,b]=s.pts;
    const d=s.kind==='arc'?'M '+a.join(' ')+' A '+s.r+' '+s.r+' 0 0 '+s.sweep+' '+b.join(' '):'M '+s.pts.map(p=>p.join(' ')).join(' L ');
    return '<path d="'+d+'" fill="none" stroke="'+(s.color??defaultStroke)+'" stroke-width="'+s.width+'" stroke-linecap="round" stroke-linejoin="round" '+(draft?'opacity=".65"':'')+'/>';
  }
  function paint(){
    const g=plot.querySelector('.sketch-layer');if(!g)return;
    const art=shapes.map((s,i)=>{
      if(s.z!==sectionZ||s.component?.visible===false)return '';
      const title=(s.component?escapeMarkup(s.component.name)+' · ':'')+
        (s.kind==='arc'?'圓弧 R '+s.r+' m':shapeType(s))+' · 線寬 '+s.width+' m';
      const [x,y]=s.pts[0];
      const name=s.component?txt(x+.1,Math.max(.23,y-.16),shortName(s.component.name),.20,
        'text-anchor="start" pointer-events="none" font-weight="700" fill="'+(s.color??defaultStroke)+
        '" stroke="white" stroke-width=".052" paint-order="stroke"'):'';
      return '<g data-shape="'+i+'"><title>'+title+'</title>'+path(s)+name+'</g>';
    }).join('');
    const current=shapes[selected];
    const marks=current&&current.component?.visible!==false?current.pts:points;
    let draft='';
    if(points.length){
      const pts=hover&&!same(hover,points.at(-1))?[...points,hover]:points;
      draft=path(make(mode.value,pts),true);
    }
    for(const p of marks)draft+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r=".062" fill="white" stroke="#88324d" stroke-width=".026"/>';
    g.innerHTML=art+'<g data-draft="" pointer-events="none">'+draft+'</g>';
  }
  function renderComponents(){
    const members=shapes.filter(s=>s.component);
    el('customComponents').hidden=!members.length;
    registry.innerHTML=members.map(s=>{
      const {id,name,visible}=s.component;
      const safeName=escapeMarkup(name);
      return '<tr data-member="'+id+'"><td><input data-member-name type="text" value="'+safeName+
        '" maxlength="60" aria-label="自繪構件名稱"></td><td>'+shapeType(s)+'</td><td>'+s.z.toFixed(2)+
        '</td><td><input type="checkbox" data-member-visible aria-label="顯示 '+safeName+'" '+(visible?'checked':'')+
        '></td><td><button type="button" data-member-locate>定位／編輯</button></td></tr>';
    }).join('');
  }
  function closeNameEditor(){editor.hidden=true;nameField.value='';nameField.setCustomValidity('')}
  function selectShape(index){
    if(index!==selected)closeNameEditor();
    selected=index;
    const shape=shapes[index];
    if(!shape)return;
    width.value=shape.width;showColor(shape.color);
    if(shape.kind==='arc'){radius.value=shape.r;side.value=shape.sweep}
  }
  function selectComponent(id,scroll=false){
    const index=shapes.findIndex(s=>s.component?.id===id);
    if(index<0)return;
    navigateTo(shapes[index].z);
    mode.value='move';clearDraft();selectShape(index);controls();paint();
    if(scroll)plot.scrollIntoView({block:'nearest'});
  }
  action.onclick=()=>{
    nameField.value=shapes[selected]?.component?.name??'';
    editor.hidden=false;controls();nameField.focus();nameField.select();
  };
  el('componentCancel').onclick=()=>{closeNameEditor();controls();action.focus()};
  nameField.oninput=()=>nameField.setCustomValidity('');
  editor.onsubmit=e=>{
    e.preventDefault();
    const shape=shapes[selected], name=cleanName(nameField.value);
    if(!shape)return;
    if(!name){
      nameField.setCustomValidity('請輸入有效的構件名稱。');
      nameField.reportValidity();
      return;
    }
    if(shape.component)shape.component.name=name;
    else shape.component={id:newComponentId(),name,visible:true};
    closeNameEditor();persist();renderComponents();controls('已儲存構件「'+name+'」。');redraw();
    action.focus();
  };
  registry.onclick=e=>{
    if(e.target.matches('[data-member-locate]'))selectComponent(e.target.closest('tr').dataset.member,true);
  };
  registry.onchange=e=>{
    const row=e.target.closest('tr');
    const member=shapes.find(s=>s.component?.id===row?.dataset.member)?.component;
    if(!member)return;
    if(e.target.matches('[data-member-name]')){
      const name=cleanName(e.target.value);
      if(!name){e.target.value=member.name;controls('請輸入有效的構件名稱。');return}
      member.name=name;e.target.value=name;
      row.querySelector('[data-member-visible]').setAttribute('aria-label','顯示 '+name);
    }else if(e.target.matches('[data-member-visible]')){
      member.visible=e.target.checked;
    }
    persist();controls();redraw();
  };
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
      selectShape(target?Number(target.dataset.shape):-1);
      if(target){
        const s=shapes[selected],bounds=target.querySelector('path').getBBox();
        translation={id:e.pointerId,shape:s,original:s.pts,origin:toWorld(e),client:[e.clientX,e.clientY],started:false,
          minDy:Math.min(0,-bounds.y),maxDy:Math.max(0,5-bounds.y-bounds.height)};
        e.preventDefault();plot.setPointerCapture(e.pointerId);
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
  mode.onchange=()=>{clearDraft();selectShape(-1);controls();paint()};
  el('penFinish').onclick=()=>{if(points.length>=2)finish(make('line',points))};
  el('penBack').onclick=()=>{points.pop();hover=null;controls();paint()};
  el('penCancel').onclick=()=>{clearDraft();controls();paint()};
  el('penDelete').onclick=()=>{if(selected>=0){shapes.splice(selected,1);selectShape(-1);persist();renderComponents();controls();redraw()}};
  for(const field of [width,radius,side,color])field.onchange=()=>{
    showColor(color.value);
    if(selected<0){controls(problem(make(mode.value,points)));paint();return}
    const prior=shapes[selected],s=make(prior.kind,prior.pts),msg=problem(s);
    if(msg){width.value=prior.width;showColor(prior.color);if(prior.kind==='arc')radius.value=prior.r;controls(msg);return}
    if(prior.component)s.component=prior.component;
    shapes[selected]=s;persist();controls();redraw();
  };
  plot.addEventListener('pointerleave',()=>{if(hover){hover=null;paint()}});
  renderComponents();controls();
  // Preserve the visible span of saved sketches if a utility that extended the scene moves away.
  function extent(sign){
    let value=-Infinity;
    for(const s of shapes){
      if(s.component?.visible===false)continue;
      const margin=s.width/2+(s.kind==='arc'?chord(...s.pts)/2:0);
      for(const p of s.pts)value=Math.max(value,sign*p[0]+margin);
    }
    return sign*value;
  }
  function setSection(z){
    if(z===sectionZ)return;
    sectionZ=z;selectShape(-1);
    const hadDraft=points.length>0;
    clearDraft();
    controls(hadDraft?'已切換剖切位置，請在此位置重新點選起點。':undefined);
  }
  function replaceShapes(restored){
    shapes=restored;
    selectShape(-1);clearDraft();
    mode.value='move';
    renderComponents();controls();persist();
  }
  function moveOnPlan(shape,pts,z){
    shape.pts=pts;
    shape.z=z;
    if(shapes[selected]===shape&&shape.z!==sectionZ){
      selectShape(-1);
      controls();
    }
  }
  function savePlanMove(){
    persist();renderComponents();controls();
  }
  return {
    paint,pointerDown,pointerMove,pointerEnd,readShapes,replaceShapes,setSection,moveOnPlan,savePlanMove,
    get shapes(){return shapes},
    get minX(){return extent(-1)},
    get maxX(){return extent(1)}
  };
}

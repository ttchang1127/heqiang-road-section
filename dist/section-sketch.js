function groupSketchComponents(shapes){
  const groups=new Map();
  for(const shape of shapes){
    const component=shape.component;
    if(!component)continue;
    if(!groups.has(component.id))groups.set(component.id,{component,shapes:[]});
    groups.get(component.id).shapes.push(shape);
  }
  return groups;
}
function createSectionSketch({plot,redraw,toWorld,inFrame,navigateTo}){
  const el=id=>document.getElementById(id);
  const mode=el('penMode'),width=el('penWidth'),radius=el('penRadius'),side=el('penSide'),hint=el('penHint');
  const color=el('penColor'), preview=el('penColorPreview');
  const defaultStroke='#9d3d58';
  const action=el('componentAction'), ungroup=el('componentUngroup'), editor=el('componentEditor'), nameField=el('componentName'), registry=el('customRows');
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
  let shapes=[],selection=new Set(),points=[],hover=null,translation=null,sectionZ=defaultSectionZ;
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
    for(const group of groupSketchComponents(restored).values()){
      const {component,shapes:members}=group;
      if(!members.every(s=>s.z===members[0].z&&s.component.name===component.name&&s.component.visible===component.visible))return null;
      for(const s of members)s.component=component;
    }
    return restored;
  }
  try{
    const saved=JSON.parse(localStorage.getItem(storeKey));
    if(Array.isArray(saved))shapes=readShapes(saved)??[];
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
  function selectedMember(){
    const member=shapes[selection.values().next().value]?.component;
    return member&&[...selection].every(index=>shapes[index].component===member)?member:null;
  }
  function controls(message){
    const count=selection.size;
    const current=count===1?shapes[selection.values().next().value]:null;
    const member=selectedMember();
    const kind=current?.kind??mode.value;
    action.hidden=count===0||!editor.hidden;
    action.textContent=member?'重新命名':count>1?'組合為構件':'轉為構件';
    ungroup.hidden=!member||count<2||!editor.hidden;
    for(const row of registry.rows)row.classList.toggle('selected',row.dataset.member===member?.id);
    width.disabled=color.disabled=count>1;
    el('radField').hidden=el('bendField').hidden=kind!=='arc';
    el('penFinish').hidden=mode.value!=='line';el('penFinish').disabled=points.length<2;
    el('penBack').hidden=el('penCancel').hidden=!points.length;
    el('penDelete').hidden=count===0;
    el('penDelete').textContent=member?'刪除選取構件':'刪除選取線條';
    plot.classList.toggle('sketching',mode.value!=='move');
    if(message)hint.textContent=message;
    else if(mode.value==='line')hint.textContent='依序點選起點與轉折點，再按「完成折線」。兩點即可畫直線。';
    else if(mode.value==='arc')hint.textContent=points.length?'點選圓弧終點。':'設定中心線半徑 R 及彎向，再點選起點。';
    else if(member)hint.textContent='已選取「'+member.name+'」（'+count+' 段）。拖曳可一起移動。';
    else if(count)hint.textContent='已選 '+count+' 段。按住 Ctrl 或 ⌘ 可增減選取，確認後可合成構件。';
    else hint.textContent='點選線身即可移動。按住 Ctrl 或 ⌘ 可多選後組合。';
  }
  function path(s,draft=false){
    if(s.pts.length<2||problem(s))return '';
    const [a,b]=s.pts;
    const d=s.kind==='arc'?'M '+a.join(' ')+' A '+s.r+' '+s.r+' 0 0 '+s.sweep+' '+b.join(' '):'M '+s.pts.map(p=>p.join(' ')).join(' L ');
    return '<path d="'+d+'" fill="none" stroke="'+(s.color??defaultStroke)+'" stroke-width="'+s.width+'" stroke-linecap="round" stroke-linejoin="round" '+(draft?'opacity=".65"':'')+'/>';
  }
  function paint(){
    const g=plot.querySelector('.sketch-layer');if(!g)return;
    const labeled=new Set();
    const art=shapes.map((s,i)=>{
      if(s.z!==sectionZ||s.component?.visible===false)return '';
      const title=(s.component?escapeMarkup(s.component.name)+' · ':'')+
        (s.kind==='arc'?'圓弧 R '+s.r+' m':shapeType(s))+' · 線寬 '+s.width+' m';
      const [x,y]=s.pts[0];
      const named=s.component&&!labeled.has(s.component.id);
      if(named)labeled.add(s.component.id);
      const name=named?txt(x+.1,Math.max(.23,y-.16),shortName(s.component.name),.20,
        'text-anchor="start" pointer-events="none" font-weight="700" fill="'+(s.color??defaultStroke)+
        '" stroke="white" stroke-width=".052" paint-order="stroke"'):'';
      return '<g data-shape="'+i+'"><title>'+title+'</title>'+path(s)+name+'</g>';
    }).join('');
    const marks=selection.size?[...selection].flatMap(index=>{
      const s=shapes[index];
      return s.component?.visible===false?[]:s.pts;
    }):points;
    let draft='';
    if(points.length){
      const pts=hover&&!same(hover,points.at(-1))?[...points,hover]:points;
      draft=path(make(mode.value,pts),true);
    }
    for(const p of marks)draft+='<circle cx="'+p[0]+'" cy="'+p[1]+'" r=".062" fill="white" stroke="#88324d" stroke-width=".026"/>';
    g.innerHTML=art+'<g data-draft="" pointer-events="none">'+draft+'</g>';
  }
  function renderComponents(){
    const groups=groupSketchComponents(shapes);
    el('customComponents').hidden=!groups.size;
    registry.innerHTML=[...groups.values()].map(group=>{
      const {id,name,visible}=group.component;
      const safeName=escapeMarkup(name);
      const type=group.shapes.length===1?shapeType(group.shapes[0]):'組合（'+group.shapes.length+' 段）';
      return '<tr data-member="'+id+'"><td><input data-member-name type="text" value="'+safeName+
        '" maxlength="60" aria-label="自繪構件名稱"></td><td>'+type+'</td><td>'+group.shapes[0].z.toFixed(2)+
        '</td><td><input type="checkbox" data-member-visible aria-label="顯示 '+safeName+'" '+(visible?'checked':'')+
        '></td><td><button type="button" data-member-locate>定位／編輯</button></td></tr>';
    }).join('');
  }
  function closeNameEditor(){editor.hidden=true;nameField.value='';nameField.setCustomValidity('')}
  function groupIndexes(index){
    const shape=shapes[index];
    if(!shape)return [];
    if(!shape.component)return [index];
    return shapes.flatMap((s,i)=>s.component===shape.component?[i]:[]);
  }
  function setSelection(indices){
    closeNameEditor();
    selection=new Set(indices);
    if(selection.size!==1)return;
    const shape=shapes[selection.values().next().value];
    width.value=shape.width;showColor(shape.color);
    if(shape.kind==='arc'){radius.value=shape.r;side.value=shape.sweep}
  }
  function selectComponent(id,scroll=false){
    const index=shapes.findIndex(s=>s.component?.id===id);
    if(index<0)return;
    navigateTo(shapes[index].z);
    mode.value='move';clearDraft();setSelection(groupIndexes(index));controls();paint();
    if(scroll)plot.scrollIntoView({block:'nearest'});
  }
  action.onclick=()=>{
    nameField.value=selectedMember()?.name??'';
    editor.hidden=false;controls();nameField.focus();nameField.select();
  };
  ungroup.onclick=()=>{
    closeNameEditor();
    for(const index of selection)delete shapes[index].component;
    persist();renderComponents();controls('已解除組合，各段可分開選取。');redraw();
  };
  el('componentCancel').onclick=()=>{closeNameEditor();controls();action.focus()};
  nameField.oninput=()=>nameField.setCustomValidity('');
  editor.onsubmit=e=>{
    e.preventDefault();
    const name=cleanName(nameField.value);
    if(!selection.size)return;
    if(!name){
      nameField.setCustomValidity('請輸入有效的構件名稱。');
      nameField.reportValidity();
      return;
    }
    const existing=selectedMember();
    if(existing)existing.name=name;
    else{
      const component={id:newComponentId(),name,visible:true};
      for(const index of selection)shapes[index].component=component;
    }
    closeNameEditor();persist();renderComponents();controls('已儲存構件「'+name+'」。');redraw();
    action.focus();
  };
  registry.onclick=e=>{
    if(e.target.matches('[data-member-locate]'))selectComponent(e.target.closest('tr').dataset.member,true);
  };
  function setComponentVisibility(ids,visible){
    const selected=new Set(ids);
    for(const shape of shapes){
      if(selected.has(shape.component?.id))shape.component.visible=visible;
    }
    for(const row of registry.rows){
      if(selected.has(row.dataset.member))row.querySelector('[data-member-visible]').checked=visible;
    }
    persist();controls();
  }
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
      setComponentVisibility([member.id],e.target.checked);
      redraw();return;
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
    const additive=e.ctrlKey||e.metaKey;
    if(e.button!==0&&!(mode.value==='move'&&e.button===2&&e.ctrlKey))return false;
    if(mode.value==='move'){
      const target=e.target.closest('[data-shape]');
      const index=target?Number(target.dataset.shape):-1;
      if(!target){
        if(!additive)setSelection([]);
        controls();paint();return false;
      }
      if(additive){
        const indices=groupIndexes(index), remove=selection.has(index);
        const next=new Set([...selection].filter(i=>shapes[i].component?.visible!==false));
        for(const i of indices){
          if(remove)next.delete(i);
          else next.add(i);
        }
        setSelection(next);e.preventDefault();controls();paint();return true;
      }
      if(!selection.has(index))setSelection(groupIndexes(index));
      const originals=[...selection].map(i=>({shape:shapes[i],points:shapes[i].pts}));
      const bounds=[...selection].map(i=>plot.querySelector('[data-shape="'+i+'"] path').getBBox());
      const top=Math.min(...bounds.map(box=>box.y)), bottom=Math.max(...bounds.map(box=>box.y+box.height));
      translation={id:e.pointerId,originals,anchor:shapes[index].pts[0],origin:toWorld(e),client:[e.clientX,e.clientY],
        started:false,minDy:Math.min(0,-top),maxDy:Math.max(0,5-bottom)};
      e.preventDefault();plot.setPointerCapture(e.pointerId);
      controls();paint();return true;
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
      const pos=toWorld(e),anchor=t.anchor;
      let dx=pos[0]-t.origin[0],dy=pos[1]-t.origin[1];
      if(snapBox.checked){
        dx=Math.round((anchor[0]+dx)/snapStepM)*snapStepM-anchor[0];
        dy=Math.round((anchor[1]+dy)/snapStepM)*snapStepM-anchor[1];
      }
      dy=Math.max(t.minDy,Math.min(t.maxDy,dy));
      const mm=v=>Math.round(v*1000)/1000;
      for(const original of t.originals)original.shape.pts=original.points.map(([x,y])=>[mm(x+dx),mm(y+dy)]);
      paint();return true;
    }
    if(mode.value==='move')return false;
    if(points.length){hover=world(e);paint()}return true;
  }
  function pointerEnd(e){
    if(!translation||e.pointerId!==translation.id)return false;
    const t=translation;translation=null;plot.classList.remove('moving-line');
    if(e.type!=='pointerup'){
      for(const original of t.originals)original.shape.pts=original.points;
    }else if(t.started)persist();
    redraw();return true;
  }
  plot.addEventListener('lostpointercapture',pointerEnd);
  plot.addEventListener('contextmenu',e=>{if(e.ctrlKey&&mode.value==='move')e.preventDefault()});
  mode.onchange=()=>{clearDraft();setSelection([]);controls();paint()};
  el('penFinish').onclick=()=>{if(points.length>=2)finish(make('line',points))};
  el('penBack').onclick=()=>{points.pop();hover=null;controls();paint()};
  el('penCancel').onclick=()=>{clearDraft();controls();paint()};
  el('penDelete').onclick=()=>{
    if(!selection.size)return;
    shapes=shapes.filter((_,index)=>!selection.has(index));
    setSelection([]);persist();renderComponents();controls();redraw();
  };
  for(const field of [width,radius,side,color])field.onchange=()=>{
    showColor(color.value);
    if(selection.size!==1){controls(problem(make(mode.value,points)));paint();return}
    const index=selection.values().next().value;
    const prior=shapes[index],s=make(prior.kind,prior.pts),msg=problem(s);
    if(msg){width.value=prior.width;showColor(prior.color);if(prior.kind==='arc')radius.value=prior.r;controls(msg);return}
    if(prior.component)s.component=prior.component;
    shapes[index]=s;persist();controls();redraw();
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
    sectionZ=z;setSelection([]);
    const hadDraft=points.length>0;
    clearDraft();
    controls(hadDraft?'已切換剖切位置，請在此位置重新點選起點。':undefined);
  }
  function replaceShapes(restored){
    shapes=restored;
    setSelection([]);clearDraft();
    mode.value='move';
    renderComponents();controls();persist();
  }
  function moveOnPlan(shape,pts,z){
    shape.pts=pts;
    shape.z=z;
    if(selection.has(shapes.indexOf(shape))&&shape.z!==sectionZ){
      setSelection([]);
      controls();
    }
  }
  function savePlanMove(){
    persist();renderComponents();controls();
  }
  return {
    paint,pointerDown,pointerMove,pointerEnd,readShapes,replaceShapes,setSection,moveOnPlan,savePlanMove,setComponentVisibility,
    get shapes(){return shapes},
    get minX(){return extent(-1)},
    get maxX(){return extent(1)}
  };
}

function createSectionPlan({unit,left,ids,changed,selectItem,moveItem,moveComponent,saveComponents,snapAxis}){
  const find=id=>document.getElementById(id);
  const svg=find('planDrawing'), lengthInput=find('planLength'), cutInput=find('sectionZ'), slider=find('sectionSlider');
  const key='heqiang-section-plan-v2';
  const legacyKey='heqiang-section-plan-v1';
  const top=72, bottom=top+defaultPlanLength*unit, height=bottom+45;
  const gridStep=.2;
  const round=n=>Math.round(n*100)/100;
  const label=n=>n===0?'0.00':'−'+Math.abs(n).toFixed(2);
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
  function defaults(){
    return {
      length:defaultPlanLength,cut:defaultSectionZ,
      spans:{E:{start:-2,end:-3},G:{start:-.9,end:-2.1},H:{start:-3,end:-4}}
    };
  }
  function validSpan({start,end}){
    return Number.isFinite(start)&&Number.isFinite(end)&&start<=0&&end>=-1000&&round(start-end)>=.01;
  }
  function read(data){
    if(!data||!Number.isFinite(data.length)||data.length<1||data.length>1000||
       !Number.isFinite(data.cut)||data.cut>0||data.cut< -data.length||
       !data.spans||typeof data.spans!=='object'||Array.isArray(data.spans))return null;
    const spans={};
    for(const [id,span] of Object.entries(data.spans)){
      if(!ids.includes(id)||!span||!validSpan(span))return null;
      spans[id]={start:span.start,end:span.end};
    }
    return {length:data.length,cut:data.cut,spans};
  }
  let state=defaults(),frame,footprints=[],groups=new Map(),gesture=null,selection=null;
  function isFormerDefault(plan){
    const previous={E:{start:-9.5,end:-10.5},G:{start:-7.4,end:-8.6},H:{start:-11.5,end:-12.5}};
    return plan.length===20&&plan.cut===-10&&Object.keys(plan.spans).length===3&&
      Object.entries(previous).every(([id,span])=>plan.spans[id]?.start===span.start&&plan.spans[id]?.end===span.end);
  }
  try{
    const saved=read(JSON.parse(localStorage.getItem(key)));
    const legacy=saved?null:read(JSON.parse(localStorage.getItem(legacyKey)));
    state=saved??(legacy&&!isFormerDefault(legacy)?legacy:state);
    if(legacy)persist();
  }catch{}
  function persist(){try{localStorage.setItem(key,JSON.stringify(state))}catch{}}
  function replace(next){state=next;selection=null;persist()}
  function spanFor(id){
    return state.spans[id]??(id==='T'?{start:-1.5,end:-3.5}:{start:0,end:-state.length});
  }
  function includes(id){const {start,end}=spanFor(id);return state.cut>=end&&state.cut<=start}
  function updateSpan(id,field,value){
    return setSpan(id,{...spanFor(id),[field]:round(value)});
  }
  function setSpan(id,span){
    if(!validSpan(span))return false;
    state.spans[id]=span;persist();return true;
  }
  function syncControls(){
    lengthInput.value=state.length.toFixed(2);
    cutInput.min=-state.length;
    cutInput.value=state.cut.toFixed(2);
    slider.max=state.length;
    slider.step=snapBox.checked?snapStepM:0.01;
    slider.value=-state.cut;
    find('cutReadout').textContent=label(state.cut);
  }
  function setCut(z){
    if(!Number.isFinite(z)){syncControls();return}
    const next=round(clamp(z,-state.length,0));
    if(next===state.cut){syncControls();return}
    state.cut=next;persist();changed();
  }
  function goTo(z){
    if(z>=-state.length){setCut(z);return}
    state.length=Math.ceil(-z*100)/100;
    state.cut=z;
    persist();changed(true);
  }
  cutInput.onchange=()=>setCut(cutInput.valueAsNumber);
  slider.oninput=()=>snapCut(-slider.valueAsNumber);
  snapBox.addEventListener('change',syncControls);
  lengthInput.onchange=()=>{
    const value=lengthInput.valueAsNumber;
    if(!Number.isFinite(value)||value<1||value>1000){syncControls();return}
    state.length=round(value);
    state.cut=Math.max(state.cut,-state.length);
    persist();changed(true);
  };
  function draw(view){
    frame=view.frame;footprints=view.footprints;groups=groupSketchComponents(view.sketches);
    const selectedItem=footprints.find(p=>p.id===selection?.item);
    const selectedGroup=groups.get(selection?.component);
    if(selectedGroup?.component.visible){
      const bounds=selectedGroup.shapes.flatMap(s=>s.pts.map(p=>p[0]));
      find('planSelection').textContent=selectedGroup.component.name+'　X '+Math.min(...bounds).toFixed(2)+
        ' ～ '+Math.max(...bounds).toFixed(2)+' m　Z '+label(selectedGroup.shapes[0].z)+' m';
    }else if(selectedItem){
      const {start,end}=spanFor(selectedItem.id);
      find('planSelection').textContent=selectedItem.name+'　中心 X '+selectedItem.x.toFixed(2)+
        ' m　Z '+label(start)+' ～ '+label(end)+' m　寬 '+selectedItem.w.toFixed(2)+' m × 長 '+(start-end).toFixed(2)+' m';
    }else{
      find('planSelection').textContent='點選平面圖上的構件';
    }
    const {lo,hi,width}=frame, X=x=>left+(x-lo)*unit;
    const Z=z=>top-(z/state.length)*(bottom-top);
    const span=(hi-lo)*unit, endX=X(hi);
    svg.setAttribute('viewBox','0 0 '+width+' '+height);
    svg.style.minWidth=Math.round(width*.80)+'px';
    const gridWidth=unit*gridStep, gridHeight=Z(-gridStep)-top;
    let art='<title>和強路右半幅平面（X–Z）</title><defs>'+
      '<pattern id="planGrid20" x="'+X(0)+'" y="'+top+'" width="'+gridWidth+'" height="'+gridHeight+'" patternUnits="userSpaceOnUse">'+
      '<path d="M'+gridWidth+' 0 H0 V'+gridHeight+'" fill="none" stroke="#b8ced0" stroke-width="1"/></pattern></defs>'+
      '<g text-anchor="middle" font-family="PingFang TC,Microsoft JhengHei,sans-serif" fill="#28464e">';
    art+='<rect data-plan-background x="'+left+'" y="'+top+'" width="'+span+'" height="'+(bottom-top)+'" fill="#f4f7f7" stroke="#a9c2c4"/>';
    for(const band of view.bands){
      const x=X(band.start), w=band.width*unit;
      if(band.id==='drain'){
        if(w>38)art+=txt(x+w/2,60,band.name,12);
        continue;
      }
      art+='<rect x="'+x+'" y="'+top+'" width="'+w+'" height="'+(bottom-top)+'" fill="'+band.color+'" fill-opacity=".20" stroke="#b2c6c6" pointer-events="none"><title>'+band.name+'</title></rect>';
      if(w>38)art+=txt(x+w/2,60,band.name,w>95?15:12);
    }
    art+='<rect x="'+left+'" y="'+top+'" width="'+span+'" height="'+(bottom-top)+
      '" fill="url(#planGrid20)" pointer-events="none"/>';
    for(const [x,name,clr] of [[0,'CL · 0.00','#29595c'],[13.5,'ROW · 13.50','#a6442c']]){
      art+=line(X(x),27,X(x),bottom,clr,'stroke-dasharray="6 4" pointer-events="none"')+txt(X(x),20,name,15,'fill="'+clr+'"');
    }
    const step=state.length<=10?1:state.length<=40?5:Math.ceil(state.length/50)*10;
    const stations=[0];
    for(let m=step;m<state.length;m+=step)stations.push(-m);
    stations.push(-state.length);
    for(const z of stations){
      const y=Z(z);
      art+=line(left,y,endX,y,'#b3c9cb','pointer-events="none"')+txt(left-8,y+4,label(z),14,'text-anchor="end"');
    }
    art+=txt(left-10,51,'Z（m）',14,'text-anchor="end"');
    const interval=Math.max(1,Math.ceil((hi-lo)/30));
    for(let x=Math.ceil(lo/interval)*interval;x<=hi;x+=interval)art+=txt(X(x),bottom+21,x,14);
    art+=txt((left+endX)/2,bottom+38,'距道路中心的水平偏距 X（m）',15);
    const cutY=Z(state.cut);
    art+='<g data-cut>'+line(left,cutY,endX,cutY,'#087a72',
      'stroke-width="2" stroke-dasharray="8 6" pointer-events="none"')+'</g>';
    for(const p of footprints){
      const {start,end}=spanFor(p.id);
      if(start< -state.length)continue;
      const y=Z(start), h=Z(Math.max(-state.length,end))-y;
      const x=X(p.x), w=p.w*unit, stroke=p===selectedItem?3.5:1.6;
      art+='<g data-plan-item="'+p.id+'"><title>'+p.name+'　Z '+start.toFixed(2)+' 至 '+end.toFixed(2)+' m</title>';
      art+='<rect x="'+(x-w/2)+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+p.color+'" fill-opacity="'+(p===selectedItem?'.45':'.29')+'" stroke="'+p.color+'" stroke-width="'+stroke+'"/>';
      if(h<14)art+='<rect x="'+(x-w/2)+'" y="'+Math.max(y-5,top)+'" width="'+w+'" height="'+Math.min(14,bottom-y+5)+'" fill="transparent"/>';
      const labelX=w>=20?x:x+w/2+9;
      const tag=p.aboveGround&&w>=66?p.name:p.id;
      art+=txt(labelX,h>=25?y+17:Math.max(top+12,y-5),tag,14,
        'fill="'+p.color+'" font-weight="700" stroke="white" stroke-width="3" paint-order="stroke"');
      const x0=x-w/2, x1=x+w/2, y1=y+h;
      const edges=[
        ['x-left',x0,y,x0,y1,!p.lockedLeft],
        ['x-right',x1,y,x1,y1,!p.lockedRight],
        ['z-start',x0,y,x1,y,true],
        ['z-end',x0,y1,x1,y1,end>=-state.length]
      ];
      for(const [edge,xA,yA,xB,yB,enabled] of edges){
        if(!enabled)continue;
        const hit=Math.max(1,Math.min(10,edge.startsWith('x')?w*.43:h*.43));
        art+=line(xA,yA,xB,yB,'transparent','data-plan-edge="'+edge+'" stroke-width="'+hit+'"');
        if(selection?.resize&&p===selectedItem){
          art+=line(xA,yA,xB,yB,'#0a6a69','stroke-width="2" pointer-events="none" data-plan-handle');
          art+='<rect data-plan-handle data-plan-edge="'+edge+'" x="'+((xA+xB)/2-4)+
            '" y="'+((yA+yB)/2-4)+'" width="8" height="8" fill="white" stroke="#0a6a69" stroke-width="1.5"/>';
        }
      }
      art+='</g>';
    }
    if(selectedItem&&selection.resize){
      const {start,end}=spanFor(selectedItem.id);
      if(start>=-state.length){
        const hLeft=X(selectedItem.x-selectedItem.w/2), hRight=X(selectedItem.x+selectedItem.w/2);
        const zTop=Z(start), zBottom=Z(Math.max(-state.length,end));
        const dY=Math.max(top+17,zTop-13), dX=Math.min(endX-10,hRight+16);
        const style='fill="#0a5757" stroke="white" stroke-width="3.5" paint-order="stroke" font-weight="700"';
        art+='<g data-plan-dimension pointer-events="none">'+
          line(hLeft,dY,hRight,dY,'#0a6a69')+
          line(hLeft,dY-4,hLeft,dY+4,'#0a6a69')+line(hRight,dY-4,hRight,dY+4,'#0a6a69')+
          txt((hLeft+hRight)/2,dY-5,'寬 '+selectedItem.w.toFixed(2)+' m',13,style)+
          line(dX,zTop,dX,zBottom,'#0a6a69')+
          line(dX-4,zTop,dX+4,zTop,'#0a6a69')+line(dX-4,zBottom,dX+4,zBottom,'#0a6a69')+
          txt(dX+7,(zTop+zBottom)/2+4,'長 '+(start-end).toFixed(2)+' m',13,style+' text-anchor="start"')+'</g>';
      }
    }
    const markers=[
      ...view.sketches.filter(s=>!s.component).map(s=>[s]),
      ...Array.from(groups.values(),group=>group.shapes)
    ];
    for(const members of markers){
      const shape=members[0], member=shape.component;
      if(shape.z< -state.length||member?.visible===false)continue;
      const xs=members.flatMap(s=>s.pts.map(p=>p[0]));
      const start=X(Math.min(...xs)), end=X(Math.max(...xs)), y=Z(shape.z);
      const name=member?escapeMarkup(member.name):'斷面線條';
      const color=shape.color??'#9d3d58';
      const componentAttr=member?' data-plan-component="'+member.id+'"':' pointer-events="none"';
      const selected=member&&member===selectedGroup?.component;
      art+='<g data-plan-sketch="'+shape.z+'"'+componentAttr+'><title>'+name+' · Z '+label(shape.z)+' m</title>'+
        line(start-3,y,end+3,y,color,'stroke-width="'+(selected?6:3)+'" stroke-dasharray="4 3"')+
        line(start-4,y,end+4,y,'transparent','stroke-width="13"');
      if(member){
        const chars=Array.from(member.name);
        const short=chars.length>18?escapeMarkup(chars.slice(0,18).join('')+'…'):name;
        art+=txt((start+end)/2,Math.max(top+12,y-7),short,12,
          'fill="'+color+'" font-weight="700" stroke="white" stroke-width="3" paint-order="stroke"');
      }
      art+='</g>';
    }
    const y=cutY;
    art+='<g data-cut pointer-events="none"><title>剖切 Z '+label(state.cut)+' m</title>'+
      '<rect x="'+(endX-92)+'" y="'+(y-11)+'" width="92" height="22" rx="4" fill="#087a72"/>'+
      txt(endX-46,y+5,'Z '+label(state.cut),13,'fill="white"')+'</g></g>';
    svg.innerHTML=art;
    syncControls();
  }
  function position(e){
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    return {x:(p.x-left)/unit+frame.lo,z:-(p.y-top)*state.length/(bottom-top)};
  }
  function snapCut(z){
    setCut(snapBox.checked?Math.round(z/snapStepM)*snapStepM:z);
  }
  svg.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||gesture)return;
    const memberId=e.target.closest('[data-plan-component]')?.dataset.planComponent;
    const itemId=e.target.closest('[data-plan-item]')?.dataset.planItem;
    const group=groups.get(memberId);
    const item=itemId&&footprints.find(p=>p.id===itemId);
    if(!group&&!item){
      selection=null;
      changed();
      return;
    }
    const pointer={id:e.pointerId,origin:position(e),clientX:e.clientX,clientY:e.clientY};
    if(group){
      selection={component:memberId};
      const members=group.shapes.map(shape=>({shape,points:shape.pts,z:shape.z}));
      gesture={...pointer,members};
    }else{
      const edge=e.target.closest('[data-plan-edge]')?.dataset.planEdge;
      selection={item:item.id,resize:Boolean(edge)};
      gesture={...pointer,item,edge,span:spanFor(item.id),explicit:!!state.spans[item.id]};
    }
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
    if(item)selectItem(item.id);
    else changed();
  };
  function adjusted(value,edges,low,high){
    const bounded=clamp(value,low,high);
    return snapBox.checked?snapAxis(bounded,edges,low,high):bounded;
  }
  function resizeFootprint(g,dx,dz){
    const {id,x,w,minEdge,maxEdge,maxWidth=1000}=g.item;
    if(g.edge.startsWith('z')){
      const {start,end}=g.span;
      const span=g.edge==='z-start'
        ? {start:round(adjusted(start+dz,[0],end+.01,0)),end}
        : {start,end:round(adjusted(end+dz,[0],-1000,start-.01))};
      if(validSpan(span))state.spans[id]=span;
      return;
    }
    const leftSide=g.edge==='x-left';
    const fixed=x+(leftSide?w/2:-w/2);
    const moving=x+(leftSide?-w/2:w/2);
    const limit=leftSide?Math.max(minEdge??-Infinity,fixed-maxWidth,-20000-fixed):
      Math.min(maxEdge??Infinity,fixed+maxWidth,20000-fixed);
    const min=leftSide?limit:fixed+.01, max=leftSide?fixed-.01:limit;
    if(min>max)return;
    const edge=adjusted(moving+dx,[0],min,max);
    const nextWidth=round(Math.abs(edge-fixed));
    moveItem(id,fixed+(leftSide?-nextWidth:nextWidth)/2,nextWidth);
  }
  svg.onpointermove=e=>{
    const g=gesture;
    if(!g||g.id!==e.pointerId)return;
    if(!g.started&&Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)<3)return;
    g.started=true;
    const p=position(e), dx=p.x-g.origin.x, dz=p.z-g.origin.z;
    if(g.members){
      const anchor=g.members[0].points[0][0];
      const x=snapBox.checked?Math.round((anchor+dx)/snapStepM)*snapStepM:anchor+dx;
      const z=g.members[0].z+dz;
      const nextZ=clamp(round(snapBox.checked?Math.round(z/snapStepM)*snapStepM:z),-state.length,0);
      for(const member of g.members){
        const points=member.points.map(([x0,y])=>[Math.round((x0+x-anchor)*1000)/1000,y]);
        moveComponent(member.shape,points,nextZ);
      }
      changed();
      return;
    }
    if(g.edge){
      resizeFootprint(g,dx,dz);changed(true);return;
    }
    const {x,w,id,minEdge,maxEdge,lockedLeft,lockedRight}=g.item;
    const minX=Math.max(-10000,(minEdge??-Infinity)+w/2);
    const maxX=Math.min(10000,(maxEdge??Infinity)-w/2);
    const movedX=lockedLeft||lockedRight?x:adjusted(x+dx,[-w/2,w/2],minX,maxX);
    moveItem(id,Math.round(movedX*1000)/1000,w);
    const distance=round(g.span.start-g.span.end);
    const start=g.span.start+dz;
    const min=Math.min(g.span.start,Math.max(-1000+distance,-state.length+.01));
    const moved=round(snapBox.checked?snapAxis(start,[0,-distance],min,0):clamp(start,min,0));
    if(g.explicit||moved!==g.span.start)state.spans[id]={start:moved,end:round(moved-distance)};
    else delete state.spans[id];
    changed(true);
  };
  function endGesture(e){
    const g=gesture;
    if(!g||g.id!==e.pointerId)return;
    gesture=null;
    if(!g.started)return;
    if(g.members){
      if(e.type!=='pointerup'){
        for(const member of g.members)moveComponent(member.shape,member.points,member.z);
      }
      saveComponents();
      changed();
      return;
    }
    if(e.type!=='pointerup'){
      moveItem(g.item.id,g.item.x,g.item.w);
      if(g.explicit)state.spans[g.item.id]=g.span;
      else delete state.spans[g.item.id];
    }
    persist();changed(true,true);
  }
  svg.onpointerup=svg.onpointercancel=endGesture;
  svg.addEventListener('lostpointercapture',endGesture);
  find('planDownload').onclick=()=>{
    const copy=svg.cloneNode(true);
    copy.querySelectorAll('[data-plan-edge],[data-plan-handle]').forEach(node=>node.remove());
    copy.removeAttribute('style');
    copy.setAttribute('width',frame.width);
    copy.setAttribute('height',height);
    const url=URL.createObjectURL(new Blob([copy.outerHTML],{type:'image/svg+xml'}));
    const link=document.createElement('a');
    link.href=url;link.download='和強路_平面配置.svg';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  return {draw,read,replace,defaults,spanFor,includes,updateSpan,setSpan,goTo,
    get state(){return state},
    get dragging(){return Boolean(gesture)}
  };
}

function createSectionPlan({unit,left,ids,changed,selectItem,selectComponent,moveItem,snapAxis}){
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
  let state=defaults(), frame, footprints=[], gesture=null;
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
  function replace(next){state=next;persist()}
  function spanFor(id){return state.spans[id]??{start:0,end:-state.length}}
  function includes(id){const {start,end}=spanFor(id);return state.cut>=end&&state.cut<=start}
  function updateSpan(id,field,value){
    const next={...spanFor(id),[field]:round(value)};
    if(!validSpan(next))return false;
    state.spans[id]=next;persist();return true;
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
    frame=view.frame;footprints=view.footprints;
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
      art+='<rect x="'+x+'" y="'+top+'" width="'+w+'" height="'+(bottom-top)+'" fill="'+band.color+'" fill-opacity="'+(band.id==='drain'?'.40':'.20')+'" stroke="#b2c6c6" pointer-events="none"><title>'+band.name+'</title></rect>';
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
      'stroke-width="2" stroke-dasharray="8 6" pointer-events="stroke"')+'</g>';
    for(const p of footprints){
      const {start,end}=spanFor(p.id);
      if(start< -state.length)continue;
      const y=Z(start), h=Z(Math.max(-state.length,end))-y;
      const x=X(p.x), w=p.w*unit, stroke=p.id===view.active?3:1.6;
      art+='<g data-plan-item="'+p.id+'"><title>'+p.name+'　Z '+start.toFixed(2)+' 至 '+end.toFixed(2)+' m</title>';
      art+='<rect x="'+(x-w/2)+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+p.color+'" fill-opacity=".29" stroke="'+p.color+'" stroke-width="'+stroke+'"/>';
      if(h<14)art+='<rect x="'+(x-w/2)+'" y="'+Math.max(y-5,top)+'" width="'+w+'" height="'+Math.min(14,bottom-y+5)+'" fill="transparent"/>';
      const labelX=w>=20?x:x+w/2+9;
      art+=txt(labelX,h>=25?y+17:Math.max(top+12,y-5),p.id,14,
        'fill="'+p.color+'" font-weight="700" stroke="white" stroke-width="3" paint-order="stroke"');
      art+='</g>';
    }
    for(const shape of view.sketches){
      if(shape.z< -state.length||shape.component?.visible===false)continue;
      const xs=shape.pts.map(p=>p[0]), start=X(Math.min(...xs)), end=X(Math.max(...xs)), y=Z(shape.z);
      const member=shape.component;
      const name=member?escapeMarkup(member.name):'斷面線條';
      const color=shape.color??'#9d3d58';
      const componentAttr=member?' data-plan-component="'+member.id+'"':'';
      art+='<g data-plan-sketch="'+shape.z+'"'+componentAttr+'><title>'+name+' · Z '+label(shape.z)+' m</title>'+
        line(start-3,y,end+3,y,color,'stroke-width="3" stroke-dasharray="4 3"')+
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
    art+='<g data-cut><title>剖切 Z '+label(state.cut)+' m</title>'+
      '<rect x="'+(left-7)+'" y="'+(y-8)+'" width="14" height="16" rx="3" fill="#087a72"/>'+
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
    const mark=e.target.closest('[data-plan-sketch]');
    if(mark){
      if(mark.dataset.planComponent)selectComponent(mark.dataset.planComponent);
      else setCut(Number(mark.dataset.planSketch));
      return;
    }
    const origin=position(e);
    if(e.target.closest('[data-cut]')){
      gesture={id:e.pointerId,originalCut:state.cut,origin};
    }else{
      const target=e.target.closest('[data-plan-item]');
      const item=target&&footprints.find(p=>p.id===target.dataset.planItem);
      if(!item){
        if(e.target.hasAttribute('data-plan-background'))snapCut(origin.z);
        return;
      }
      gesture={id:e.pointerId,item,origin,span:spanFor(item.id),explicit:!!state.spans[item.id],clientX:e.clientX,clientY:e.clientY};
      selectItem(item.id);
    }
    e.preventDefault();
    svg.setPointerCapture(e.pointerId);
  };
  svg.onpointermove=e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    const p=position(e);
    if(!gesture.item){
      snapCut(gesture.originalCut+p.z-gesture.origin.z);
      return;
    }
    const g=gesture;
    if(!g.started&&Math.hypot(e.clientX-g.clientX,e.clientY-g.clientY)<3)return;
    g.started=true;
    const {x,w,id}=g.item;
    const movedX=x+p.x-g.origin.x;
    moveItem(id,snapBox.checked?snapAxis(movedX,[-w/2,w/2],-10000,10000):round(clamp(movedX,-10000,10000)));
    if(g.explicit){
      const distance=round(g.span.start-g.span.end);
      const start=g.span.start+p.z-g.origin.z;
      const min=Math.min(-state.length+distance,g.span.start);
      const endLimit=Math.max(0,g.span.start);
      const moved=snapBox.checked?snapAxis(start,[0,-distance],min,endLimit):round(clamp(start,min,endLimit));
      state.spans[id]={start:round(moved),end:round(moved-distance)};
    }
    changed(true);
  };
  function endGesture(e){
    if(!gesture||gesture.id!==e.pointerId)return;
    const g=gesture;
    gesture=null;
    if(g.item&&g.started){
      if(e.type!=='pointerup'){
        moveItem(g.item.id,g.item.x);
        if(g.explicit)state.spans[g.item.id]=g.span;
      }
      persist();changed(true,true);
    }
  }
  svg.onpointerup=svg.onpointercancel=endGesture;
  svg.addEventListener('lostpointercapture',endGesture);
  find('planDownload').onclick=()=>{
    const copy=svg.cloneNode(true);
    copy.removeAttribute('style');
    copy.setAttribute('width',frame.width);
    copy.setAttribute('height',height);
    const url=URL.createObjectURL(new Blob([copy.outerHTML],{type:'image/svg+xml'}));
    const link=document.createElement('a');
    link.href=url;link.download='和強路_平面配置.svg';link.click();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  return {draw,read,replace,defaults,spanFor,includes,updateSpan,goTo,
    get state(){return state},
    get dragging(){return Boolean(gesture?.item)}
  };
}

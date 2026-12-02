import {
  AmbientLight, BoxGeometry, BufferGeometry, CircleGeometry, Color, CylinderGeometry,
  DirectionalLight, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, LineBasicMaterial,
  LineSegments, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, PlaneGeometry,
  Raycaster, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const surfaceColors={
  median:'#c5d8b0', inner:'#c9cdd1', outer:'#c9cdd1', green:'#c5d8b0', walk:'#eee8db'
};
const viewDirections={
  oblique:[.80,.78,1], top:[0,1,.0001], front:[0,0,1]
};

function linePoints(sketch){
  if(sketch.kind!=='arc')return sketch.pts;
  const [[x0,y0],[x1,y1]]=sketch.pts;
  const dx=x1-x0, dy=y1-y0, chord=Math.hypot(dx,dy);
  if(!chord)return sketch.pts;
  const offset=Math.sqrt(Math.max(0,sketch.r**2-chord**2/4))*(sketch.sweep?1:-1);
  const cx=(x0+x1)/2-dy*offset/chord, cy=(y0+y1)/2+dx*offset/chord;
  const begin=Math.atan2(y0-cy,x0-cx);
  let angle=Math.atan2(y1-cy,x1-cx)-begin;
  if(sketch.sweep&&angle<0)angle+=2*Math.PI;
  if(!sketch.sweep&&angle>0)angle-=2*Math.PI;
  return Array.from({length:33},(_,i)=>{
    const theta=begin+angle*i/32;
    return [cx+sketch.r*Math.cos(theta),cy+sketch.r*Math.sin(theta)];
  });
}

function createRoad3D({changeCut,changeVisibility}){
  const find=id=>document.getElementById(id);
  const stage=find('sceneStage'), message=find('sceneMessage'), mode=find('sceneMode');
  const cutNumber=find('sceneCutValue'), cutSlider=find('sceneCutSlider'), preset=find('sceneCamera');
  const layerPanel=find('sceneLayers');
  const scene=new Scene();
  scene.background=new Color('#edf1ef');
  const renderer=new WebGLRenderer({antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-label','和強路右半幅互動 3D 模型');
  stage.append(canvas);

  const camera=new OrthographicCamera(-10,10,10,-10,.01,1000);
  const controls=new OrbitControls(camera,canvas);
  controls.minZoom=.25;controls.maxZoom=14;
  controls.enableDamping=false;
  controls.screenSpacePanning=true;
  scene.add(new AmbientLight('#ffffff',2.35));
  const sun=new DirectionalLight('#ffffff',1.25);
  sun.position.set(-8,12,7);
  scene.add(sun);

  const world=new Group();
  // Map road station -Z to positive render Z so the section looks toward +Z
  // with X on screen right, and the top preset reads 0 to -Z downward.
  world.scale.z=-1;
  scene.add(world);
  let model,bounds,builtKey,layerKey,layers=[],cameraReady=false, frameQueued=false, selectedId=null;
  const raycaster=new Raycaster(), pointer=new Vector2();
  let pressed;
  function requestRender(){
    if(frameQueued)return;
    frameQueued=true;
    requestAnimationFrame(()=>{
      frameQueued=false;
      if(stage.clientWidth&&stage.clientHeight)renderer.render(scene,camera);
    });
  }
  controls.addEventListener('change',requestRender);

  function clearWorld(){
    const geometries=new Set(), materials=new Set();
    world.traverse(object=>{
      if(object.geometry)geometries.add(object.geometry);
      if(object.material)materials.add(object.material);
    });
    world.clear();
    for(const geometry of geometries)geometry.dispose();
    for(const material of materials)material.dispose();
  }
  function clearOrCap(start,end){
    const clippedEnd=Math.max(-model.length,end,mode.value==='cut'?model.cut:-Infinity);
    if(start<clippedEnd-1e-8)return null;
    return {z:(start+clippedEnd)/2,l:Math.max(.012,start-clippedEnd),start,end:clippedEnd};
  }
  function frontSection(){return mode.value==='cut'&&preset.value==='front'}

  function outlined(geometry,position,color,objectInfo,opacity=1,contour=true){
    const material=new MeshLambertMaterial({
      color,transparent:opacity<1,opacity,depthWrite:opacity===1
    });
    const mesh=new Mesh(geometry,material);
    mesh.position.set(...position);
    if(objectInfo)mesh.userData.info=objectInfo;
    if(contour){
      const edges=new LineSegments(new EdgesGeometry(geometry,24),
        new LineBasicMaterial({color:'#466063',transparent:true,opacity:opacity<1?.22:.42}));
      mesh.add(edges);
    }
    world.add(mesh);
    return mesh;
  }
  function box(w,h,l,x,y,z,color,info,opacity=1,edges=true){
    return outlined(new BoxGeometry(w,h,l),[x,y,z],color,info,opacity,edges);
  }
  function gradeFeatures(span){
    const opacity=mode.value==='all'?.48:mode.value==='underground'?.23:1;
    const ghost=opacity<1;
    for(const band of model.bands){
      if(band.id==='drain'||!band.visible)continue;
      const info={id:'surface-'+band.id,name:band.name,detail:'寬 '+band.w.toFixed(2)+' m'};
      box(band.w,.10,span.l,band.start+band.w/2,-.05,span.z,
        surfaceColors[band.id]??band.color,info,opacity);
    }
    const outer=model.bands.find(b=>b.id==='outer'&&b.visible);
    const inner=model.bands.find(b=>b.id==='inner'&&b.visible);
    if(inner&&outer&&Math.abs(inner.start+inner.w-outer.start)<.001){
      const vertices=[];
      const x0=outer.start-.04,x1=outer.start+.04,y=.009;
      for(let z=-.2;z>span.end;z-=.95){
        const start=Math.min(z,span.start),end=Math.max(z-.45,span.end);
        if(start>end)vertices.push(x0,y,start,x1,y,start,x1,y,end,x0,y,start,x1,y,end,x0,y,end);
      }
      if(vertices.length){
        const geometry=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(vertices,3));
        const paint=new MeshBasicMaterial({color:'#ffffff',side:DoubleSide,transparent:ghost,opacity:ghost?.48:1});
        world.add(new Mesh(geometry,paint));
      }
    }
    if(mode.value==='underground'||mode.value==='cut')return;
    for(const [id,fraction] of [['median',.35],['green',.68]]){
      const band=model.bands.find(b=>b.id===id&&b.visible);
      if(!band||band.w<.65||model.length<2)continue;
      const x=band.start+band.w/2, z=-model.length*fraction;
      const overlaps=model.facilities.some(p=>p.aboveGround&&p.visible&&
        Math.abs(x-p.x)<p.w/2+.78&&z>=p.end-.78&&z<=p.start+.78);
      if(overlaps)continue;
      outlined(new CylinderGeometry(.046,.070,1.25,7),[x,.625,z],'#8d8e7b',null,1,false);
      outlined(new IcosahedronGeometry(Math.min(.78,band.w*.48),1),[x,1.64,z],'#8fad79',null,1,false);
      outlined(new IcosahedronGeometry(Math.min(.58,band.w*.39),1),[x+.18,1.88,z+.08],'#aec794',null,1,false);
    }
    if(outer&&outer.w>=2.15&&model.length>=4){
      const x=outer.start+outer.w/2, z=-model.length*.52;
      box(1.62,.39,3.28,x,.34,z,'#f8f9f5');
      box(1.42,.30,1.57,x,.68,z-.15,'#edf2f1');
      for(const xOffset of [-.72,.72]){
        for(const zOffset of [-.97,.97]){
          const wheel=outlined(new CylinderGeometry(.22,.22,.15,12),[x+xOffset,.20,z+zOffset],'#849094',null,1,false);
          wheel.rotation.z=Math.PI/2;
        }
      }
    }
  }
  function utility(p){
    if(frontSection()&&(p.start<model.cut||p.end>model.cut))return;
    const span=clearOrCap(p.start,p.end);
    if(!span)return;
    if(p.aboveGround){
      const detail='寬 '+p.w.toFixed(2)+' × 長 '+(p.start-p.end).toFixed(2)+' × 高 '+p.h.toFixed(2)+
        ' m · 中心 X '+p.x.toFixed(2)+' m · Z '+p.start.toFixed(2)+' 至 '+p.end.toFixed(2)+' m';
      const info={id:p.id,name:p.name,detail};
      box(p.w,p.h,span.l,p.x,p.h/2,span.z,p.color,info);
      return;
    }
    const detail=(p.pipe?'Ø '+p.w.toFixed(2):'寬 '+p.w.toFixed(2)+' × 高 '+p.h.toFixed(2))+
      ' m · 頂深 '+p.top.toFixed(2)+' m · Z '+p.start.toFixed(2)+' 至 '+p.end.toFixed(2)+' m';
    const info={id:p.id,name:p.name,detail};
    const y=-p.top-p.h/2;
    if(p.pipe){
      const pipe=outlined(new CylinderGeometry(p.w/2,p.w/2,span.l,32),[p.x,y,span.z],p.color,info);
      pipe.rotation.x=Math.PI/2;
    }else if(p.id==='F'){
      const wall=Math.min(.075,p.w*.15);
      box(p.w,wall,span.l,p.x,-p.h+wall/2,span.z,p.color,info);
      for(const side of [-1,1]){
        box(wall,p.h-wall,span.l,p.x+side*(p.w-wall)/2,-(p.h-wall)/2,span.z,p.color,info);
      }
    }else{
      box(p.w,p.h,span.l,p.x,y,span.z,p.color,info);
      if(p.well)box(p.w,.045,span.l,p.x,-p.top+.0225,span.z,p.color,info);
    }
  }
  function sketchPipe(s,material,info){
    const radius=s.width/2;
    const roundedJoint=new SphereGeometry(radius,24,12);
    let tube;
    for(const [i,[x,y]] of s.pts.entries()){
      const previous=s.pts[i-1];
      if(previous){
        const [px,py]=previous;
        const dx=x-px, dy=py-y, length=Math.hypot(dx,dy);
        if(!length)continue;
        tube??=new CylinderGeometry(radius,radius,1,24,1,true);
        const segment=new Mesh(tube,material);
        segment.position.set((px+x)/2,-(py+y)/2,s.z);
        segment.rotation.z=Math.atan2(-dx,dy);
        segment.scale.y=length;
        segment.userData.info=info;
        world.add(segment);
      }
      const joint=new Mesh(roundedJoint,material);
      joint.position.set(x,-y,s.z);
      joint.userData.info=info;
      world.add(joint);
    }
  }
  function sketchShape(s){
    if((s.component?s.component.visible===false:!model.showSketches)||s.z< -model.length||s.z>0||
       (mode.value==='cut'&&s.z<model.cut)||(frontSection()&&s.z!==model.cut))return;
    const arc=s.kind==='arc', tint=s.color??'#9d3d58';
    const name=s.component?.name??(arc?'自繪圓弧':s.pts.length===2?'自繪直管':'自繪折管');
    const info={id:s.component?.id??s,name,
      detail:(arc?'線寬 ':'外徑 Ø ')+s.width.toFixed(2)+' m · Z '+s.z.toFixed(2)+' m'+(arc?' · R '+s.r.toFixed(2)+' m':'')};
    if(!arc){
      sketchPipe(s,new MeshLambertMaterial({color:tint}),info);
      return;
    }
    const points=linePoints(s);
    const material=new MeshBasicMaterial({color:tint,side:DoubleSide});
    function add(geometry,x,y,angle=0){
      const mesh=new Mesh(geometry,material);
      mesh.position.set(x,-y,s.z-.001);
      mesh.rotation.z=angle;
      mesh.userData.info=info;
      world.add(mesh);
    }
    for(let i=1;i<points.length;i++){
      const [x0,y0]=points[i-1], [x1,y1]=points[i], dx=x1-x0, dy=y1-y0;
      const length=Math.hypot(dx,dy);
      if(length>0)add(new PlaneGeometry(length,s.width),(x0+x1)/2,(y0+y1)/2,-Math.atan2(dy,dx));
    }
    for(const [x,y] of points)add(new CircleGeometry(s.width/2,12),x,y);
  }
  function context(span){
    const corners=[
      [0,-5,span.start],[model.row,-5,span.start],[model.row,-5,span.end],[0,-5,span.end]
    ];
    const lines=[];
    for(let i=0;i<4;i++){
      const corner=corners[i];
      lines.push(new Vector3(...corner),new Vector3(...corners[(i+1)%4]));
      lines.push(new Vector3(...corner),new Vector3(corner[0],0,corner[2]));
    }
    if(mode.value==='cut'){
      const z=span.end;
      lines.push(new Vector3(0,0,z),new Vector3(model.row,0,z));
      const plane=new Mesh(new PlaneGeometry(model.row,5),new MeshBasicMaterial({
        color:'#a9c8c2',side:DoubleSide,transparent:true,opacity:.09,depthWrite:false
      }));
      plane.position.set(model.row/2,-2.5,z-.007);
      world.add(plane);
    }
    world.add(new LineSegments(new BufferGeometry().setFromPoints(lines),
      new LineBasicMaterial({color:'#6f9696',transparent:true,opacity:.58})));
  }
  function measureBounds(){
    let min=0,max=Math.max(model.row,model.width);
    for(const item of model.facilities){
      if(!item.visible||item.end>0||item.start< -model.length)continue;
      min=Math.min(min,item.x-item.w/2);
      max=Math.max(max,item.x+item.w/2);
    }
    for(const s of model.sketches){
      if((s.component?s.component.visible===false:!model.showSketches)||s.z< -model.length)continue;
      for(const [x] of linePoints(s)){
        min=Math.min(min,x-s.width/2);
        max=Math.max(max,x+s.width/2);
      }
    }
    return {x:(min+max)/2,w:max-min,l:model.length};
  }
  function build(){
    clearWorld();
    const span=clearOrCap(0,-model.length);
    gradeFeatures(span);
    for(const p of model.facilities){
      if(p.visible&&(mode.value!=='surface'||p.id==='F'||p.aboveGround))utility(p);
    }
    if(mode.value!=='surface'){
      context(span);
      for(const s of model.sketches)sketchShape(s);
    }
    updateSelection();
  }
  function resize(){
    if(!bounds||!stage.clientWidth||!stage.clientHeight)return;
    const w=stage.clientWidth,h=stage.clientHeight,aspect=w/h;
    const half=Math.max(bounds.w*.36+bounds.l*.33+1.8,(bounds.w*.48+bounds.l*.27)/aspect);
    camera.left=-half*aspect;camera.right=half*aspect;
    camera.top=half;camera.bottom=-half;
    camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);
    requestRender();
  }
  function fit(){
    const scale=Math.max(bounds.w,bounds.l,6);
    controls.target.set(bounds.x,mode.value==='surface'?0:-2.1,bounds.l/2);
    camera.position.copy(new Vector3(...viewDirections[preset.value]).normalize().multiplyScalar(scale*1.75).add(controls.target));
    camera.far=Math.max(1000,scale*6);
    camera.zoom=Math.min(1.46,Math.max(1,stage.clientWidth/Math.max(1,stage.clientHeight)*.84));
    controls.update();resize();
    cameraReady=true;
  }
  function updateSelection(){
    let info;
    world.traverse(object=>{
      const item=object.userData.info;
      if(!item)return;
      const active=item.id===selectedId;
      if(active)info=item;
      if(object.material.emissive)object.material.emissive.set(active?'#547976':'#000000');
    });
    find('sceneSelection').textContent=info?info.name+'　'+info.detail:'點選構件查看尺寸';
  }
  canvas.addEventListener('pointerdown',e=>{pressed=[e.clientX,e.clientY]});
  canvas.addEventListener('pointerup',e=>{
    if(e.button!==0||!pressed||Math.hypot(e.clientX-pressed[0],e.clientY-pressed[1])>4)return;
    const rect=canvas.getBoundingClientRect();
    pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
    raycaster.setFromCamera(pointer,camera);
    const choices=raycaster.intersectObjects(world.children,false).map(hit=>hit.object.userData.info).filter(Boolean);
    const chosen=mode.value==='underground'||mode.value==='all'
      ? choices.find(info=>typeof info.id!=='string'||!info.id.startsWith('surface-'))??choices[0]
      : choices[0];
    selectedId=chosen?.id??null;updateSelection();requestRender();
  });

  function refreshLayers(){
    const ground=model.bands.filter(b=>b.id!=='drain').map(b=>({
      ...b,key:'band:'+b.id,color:surfaceColors[b.id]??b.color
    }));
    const underground=[];
    for(const p of model.facilities){
      if(p.aboveGround)ground.push({...p,key:'transformer:'+p.id});
      else underground.push({...p,key:'utility:'+p.id});
    }
    const groups=[
      ['地上構件',ground],
      ['地下構件',underground]
    ];
    const drawings=new Map();
    for(const shape of model.sketches){
      const c=shape.component;
      if(c&&!drawings.has(c.id))drawings.set(c.id,{
        key:'member:'+c.id,name:c.name,visible:c.visible,color:shape.color??'#9d3d58'
      });
    }
    const custom=[...drawings.values()];
    if(model.sketches.some(s=>!s.component))custom.push({
      key:'drawing:sketches',name:'未命名的自繪線條',visible:model.showSketches,color:'#9d3d58'
    });
    if(custom.length)groups.push(['自繪構件',custom]);
    layers=groups.flatMap(([,entries])=>entries);
    const key=JSON.stringify(groups.map(([title,entries])=>[title,entries.map(({key,name,color})=>[key,name,color])]));
    if(key!==layerKey){
      layerPanel.replaceChildren();
      for(const [title,entries] of groups){
        const group=document.createElement('fieldset');
        group.className='scene-layer-group';
        const legend=document.createElement('legend');
        legend.textContent=title;group.append(legend);
        for(const entry of entries){
          const label=document.createElement('label'), checkbox=document.createElement('input');
          checkbox.type='checkbox';checkbox.dataset.layer=entry.key;checkbox.checked=entry.visible;
          const swatch=document.createElement('span');
          swatch.className='swatch';swatch.style.backgroundColor=entry.color;swatch.setAttribute('aria-hidden','true');
          label.append(checkbox,swatch,document.createTextNode(entry.name));
          group.append(label);
        }
        layerPanel.append(group);
      }
      layerKey=key;
    }else{
      const byKey=new Map(layers.map(layer=>[layer.key,layer.visible]));
      for(const checkbox of layerPanel.querySelectorAll('input[data-layer]'))checkbox.checked=byKey.get(checkbox.dataset.layer);
    }
  }
  layerPanel.addEventListener('change',e=>{
    if(e.target.dataset.layer)changeVisibility([e.target.dataset.layer],e.target.checked);
  });
  find('sceneShowAll').onclick=()=>{
    if(!model)return;
    mode.value='all';
    updateModeTarget();
    changeVisibility(layers.map(layer=>layer.key),true);
  };
  function setModel(next){
    model=next;
    bounds=measureBounds();
    refreshLayers();
    const inCut=mode.value==='cut';
    find('sceneCutControls').hidden=cutSlider.hidden=!inCut;
    find('sceneExtent').textContent='沿道路 '+model.length.toFixed(2)+' m · 剖切 Z＝'+model.cut.toFixed(2)+' m';
    cutNumber.min=-model.length;cutNumber.value=model.cut.toFixed(2);
    cutSlider.max=model.length;cutSlider.step=model.snap?.1:.01;cutSlider.value=-model.cut;
    const key=JSON.stringify([mode.value,model.bands,model.facilities,model.sketches,model.showSketches,model.length,inCut?model.cut:null,frontSection()]);
    if(key!==builtKey){
      build();
      builtKey=key;
    }
    if(!cameraReady&&stage.clientWidth)fit();
    else resize();
    message.hidden=true;
  }
  function updateModeTarget(){
    const targetY=mode.value==='surface'?0:-2.1;
    camera.position.y+=targetY-controls.target.y;
    controls.target.y=targetY;
    controls.update();
  }
  mode.onchange=()=>{
    if(!model)return;
    updateModeTarget();setModel(model);
  };
  preset.onchange=()=>{
    if(!model)return;
    if(preset.value==='front')mode.value='cut';
    setModel(model);fit();
  };
  find('sceneFit').onclick=()=>{if(model)fit()};
  cutSlider.oninput=()=>{if(model)changeCut(-cutSlider.valueAsNumber)};
  cutNumber.onchange=()=>{
    if(!model)return;
    const value=cutNumber.valueAsNumber;
    changeCut(Number.isFinite(value)?Math.min(0,Math.max(-model.length,value)):model.cut);
    cutNumber.value=model.cut.toFixed(2);
  };
  new ResizeObserver(()=>{
    if(model&&!cameraReady&&stage.clientWidth)fit();
    else resize();
  }).observe(stage);
  return {setModel};
}

window.createRoad3D=createRoad3D;

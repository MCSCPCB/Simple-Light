import {TransformControls} from '../vendor/transform-controls.js';
import {count,positions} from '../model.js';
import {brightness,pixels,size} from '../texture.js';

function world(bone,point){
  bone.mesh.updateWorldMatrix(true,false);
  return bone.mesh.localToWorld(new THREE.Vector3(...point).sub(new THREE.Vector3(...bone.origin)));
}
function local(bone,point){
  return bone.mesh.worldToLocal(point.clone()).add(new THREE.Vector3(...bone.origin)).toArray();
}
function disposeScene(root){
  root?.removeFromParent();
  root?.traverse(o=>{
    o.geometry?.dispose();
    o.material?.map?.dispose();
    o.material?.dispose();
  });
}
function plane(size,material){
  const node=new THREE.Mesh(new THREE.PlaneGeometry(size,size),new THREE.MeshBasicMaterial(material));
  node.rotation.x=-Math.PI/2;
  return node;
}

export class LightPreview {
  constructor(c){
    this.c=c;
    this.events=[];
  }
  rebuild(){
    this.stop();
    this.controls?.detach();
    disposeScene(this.root);
    const s=this.c.state;
    this.root=new THREE.Group();
    this.root.name='simple_light_preview';
    scene.add(this.root);
    this.markers=[];
    this.floor=plane(96,{color:0x34373d,side:THREE.DoubleSide});
    const lines=[];
    for(let i=-48;i<=48;i+=16)lines.push(i,0,-48,i,0,48,-48,0,i,48,0,i);
    const gridGeo=new THREE.BufferGeometry();
    gridGeo.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
    this.grid=new THREE.LineSegments(gridGeo,new THREE.LineBasicMaterial({color:0x494f59}));
    this.root.add(this.floor,this.grid);
    this.rows=s.config.lights.map((light,i)=>{
      const bone=Group.all.find(g=>g.uuid===light.bone);
      if(!bone?.mesh)return null;
      const handles={};
      for(const key of positions(light)){
        const handle=new THREE.Mesh(new THREE.SphereGeometry(.44,14,10),
          new THREE.MeshBasicMaterial({depthTest:false,depthWrite:false,transparent:true}));
        handle.userData={index:i,end:key};
        handle.renderOrder=100;
        this.root.add(handle);
        this.markers.push(handle);
        handles[key]=handle;
      }
      let line;
      if(light.type==='line'){
        line=new THREE.Line(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({depthTest:false,depthWrite:false,transparent:true}));
        line.renderOrder=99;
        this.root.add(line);
      }
      const spots=Array.from({length:count(light)},()=>{
        const spot=plane(32,{transparent:true,blending:THREE.CustomBlending,blendSrc:THREE.DstColorFactor,
          blendDst:THREE.SrcColorFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
          depthWrite:false,toneMapped:false});
        const uv=spot.geometry.attributes.uv;
        for(let i=0;i<uv.count;i++)uv.setXY(i,(.5+uv.getX(i)*(size-1))/size,(.5+uv.getY(i)*(size-1))/size);
        const map=new THREE.DataTexture(new Uint8Array(size*size*4),size,size,THREE.RGBAFormat);
        map.magFilter=map.minFilter=THREE.LinearFilter;
        // The game blends the texture's stored RGB values with the framebuffer.
        // Keep the neutral border at 128 regardless of the viewport's output transform.
        spot.material.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader
            .replace('#include <colorspace_fragment>','').replace('#include <encodings_fragment>','');
        };
        spot.material.map=map;
        spot.renderOrder=5;
        this.root.add(spot);
        return spot;
      });
      return {handles,bone,line,spots};
    });
    this.update();
    const target=this.rows[s.selected]?.handles[s.end];
    if(target&&Preview.selected){
      if(!this.controls)this.setupControls();
      this.controls.camera=Preview.selected.camera;
      this.controls.attach(target);
      Transformer.visible=false;
    }
  }
  update(){
    if(!this.root)return;
    const s=this.c.state,y=s.config.ground;
    this.floor.visible=this.grid.visible=s.floor&&s.config.lights.length>0;
    // Leave the editor's native grid alone. Offset our surface just above it.
    this.floor.position.y=y+.025;
    this.grid.position.y=y+.05;
    this.rows.forEach((row,i)=>{
      if(!row)return;
      const light=s.config.lights[i],{handles,bone,line,spots}=row;
      const color=light.enabled?light.color:'#888888';
      for(const [key,node] of Object.entries(handles)){
        if(!this.drag||this.controls.object!==node)node.position.copy(world(bone,light[key]));
        node.material.color.set(s.selected===i&&s.end===key?'#ffffff':color);
        node.visible=light.enabled||s.selected===i;
        node.scale.setScalar(s.selected===i?1:.8);
      }
      const a=handles.a.position,b=handles.b?.position??a;
      if(line){
        line.visible=handles.a.visible;
        line.geometry.setFromPoints([a,b]);
        line.geometry.computeBoundingSphere();
        line.material.color.set(color);
      }
      const signature=[light.color,light.brightness,light.radius,light.samples].join('/');
      spots.forEach((spot,k)=>{
        spot.position.copy(a).lerp(b,(k+.5)/spots.length);
        const level=brightness((spot.position.y-y)/16,light.height);
        spot.visible=light.enabled&&s.floor&&level>0&&light.brightness>0;
        spot.position.y=y+.075;
        if(spot.visible&&(row.signature!==signature||spot.userData.level!==level)){
          const map=spot.material.map;
          map.image.data=pixels(light,level);
          map.needsUpdate=true;
          spot.userData.level=level;
        }else if(!spot.visible)spot.userData.level=null;
      });
      row.signature=signature;
    });
    this.root.updateMatrixWorld(true);
  }
  setupControls(){
    const ctrl=this.controls=new TransformControls(Preview.selected.camera,document.createElement('canvas'));
    document.removeEventListener('pointerup',ctrl._onPointerUp);
    scene.add(ctrl);
    ctrl.setSize(.72);
    ctrl.addEventListener('mouseDown',()=>{
      this.drag={view:this.view,orbit:this.view.controls.enabled};
      this.view.controls.enabled=false;
    });
    const move=preview=>{
      const {selected,end}=this.c.state;
      this.c.change(end,local(this.rows[selected].bone,ctrl.object.position),preview);
    };
    ctrl.addEventListener('objectChange',()=>{if(this.drag)move(true);});
    ctrl.addEventListener('mouseUp',()=>{if(this.drag){this.stop();move(false);}});
    const on=(type,fn)=>{document.addEventListener(type,fn,true);this.events.push([type,fn]);};
    for(const kind of ['down','move','up'])on('pointer'+kind,e=>this.pointer(e,kind));
    const cancel=()=>{if(this.drag){this.stop();this.c.refresh();}};
    on('pointercancel',cancel);
    on('keydown',e=>{if(e.key==='Escape'&&this.drag){e.preventDefault();e.stopImmediatePropagation();cancel();}});
  }
  pointer(e,kind){
    if(!this.c.active())return;
    const view=this.drag?.view??Preview.all.find(p=>!p.offscreen&&p.canvas===e.target);
    if(!view)return;
    const rect=view.canvas.getBoundingClientRect();
    const pointer={x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height,button:kind==='move'?-1:e.button};
    const ctrl=this.controls;
    if(ctrl?.object){
      ctrl.camera=view.camera;
      ctrl.updateMatrixWorld(true);
      if(!this.drag)ctrl.pointerHover(pointer);
      if(this.drag||ctrl.axis&&(kind==='move'||e.button===0)){
        e.preventDefault();e.stopImmediatePropagation();
        if(kind==='down'){this.view=view;ctrl.pointerDown(pointer);}
        else if(kind==='move')ctrl.pointerMove(pointer);
        else ctrl.pointerUp(pointer);
        return;
      }
    }
    if(kind!=='down'||e.button!==0)return;
    const ray=new THREE.Raycaster();
    ray.setFromCamera(pointer,view.camera);
    const hit=ray.intersectObjects(this.markers.filter(n=>n.visible))[0];
    if(hit){
      e.preventDefault();e.stopImmediatePropagation();
      const {index,end}=hit.object.userData;
      this.c.select(index,end);
    }
  }
  stop(){
    if(!this.drag)return;
    this.drag.view.controls.enabled=this.drag.orbit;
    this.drag=null;
    this.controls.dragging=false;
    this.controls.axis=null;
  }
  dispose(){
    this.stop();
    this.controls?.detach();
    this.controls?.removeFromParent();
    this.controls?.dispose();
    this.controls=null;
    for(const [type,fn] of this.events.splice(0))document.removeEventListener(type,fn,true);
    disposeScene(this.root);
    this.root=this.rows=this.markers=this.view=null;
  }
}

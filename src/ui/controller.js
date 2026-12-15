import {copy,createLight,fresh,valid,roles,round} from '../model.js';
import {LightPreview} from './preview.js';

export class Controller {
  constructor(){
    this.state={config:fresh(),selected:0,end:'a',bones:{},bind:'',floor:true};
    this.preview=new LightPreview(this);
  }
  get config(){return valid(Project?.simple_light)?Project.simple_light:fresh();}
  active(){return !!Project&&Format?.id==='bedrock'&&Modes.selected?.id==='simple_light';}
  leave(){this.preview.dispose();}
  refresh(){
    if(!this.active())return this.leave();
    const s=this.state;
    if(this.project!==Project){
      this.leave();
      this.project=Project;
      Object.assign(s,{selected:0,end:'a',bind:'',floor:true});
    }
    s.bones=Object.fromEntries(Group.all.map(g=>[g.uuid,g.name]));
    const group=Group.first_selected??Group.selected?.[0]??(Group.selected?.uuid?Group.selected:Cube.selected[0]?.parent);
    if(!s.bones[s.bind])s.bind=s.bones[group?.uuid]?group.uuid:Group.all[0]?.uuid??'';
    s.config=copy(this.config);
    this.select(s.selected,s.end);
  }
  enter(){
    this.state.bind='';
    this.refresh();
  }
  select(index,end='a'){
    const s=this.state;
    s.selected=Math.max(0,Math.min(s.config.lights.length-1,index));
    s.end=s.config.lights[s.selected]?.type==='line'?end:'a';
    if(this.active())this.preview.rebuild();
  }
  edit(label,fn){
    const data=copy(this.config);
    fn(data);
    if(JSON.stringify(data)!==JSON.stringify(this.config)) {
      Undo.initEdit({simple_light:true});
      Project.simple_light=data;
      Undo.finishEdit(label);
    }
    this.refresh();
  }
  add(type){
    const s=this.state,bone=Group.all.find(g=>g.uuid===s.bind)??Group.all[0];
    if(!bone)return Blockbench.showQuickMessage('请先在编辑模式下添加骨骼。');
    const light=createLight(type,this.config.lights,bone);
    s.selected=this.config.lights.length;s.end='a';
    this.edit('添加'+roles[type],d=>d.lights.push(light));
  }
  duplicate(){
    const s=this.state,light=copy(this.config.lights[s.selected]);
    let i=1,name=light.name+' 副本';
    while(this.config.lights.some(l=>l.name===name))name=light.name+' 副本 '+(++i);
    light.name=name;
    this.edit('复制光源',d=>d.lights.splice(++s.selected,0,light));
  }
  remove(){this.edit('删除光源',d=>d.lights.splice(this.state.selected,1));}
  toggle(i){this.edit(this.config.lights[i].enabled?'关闭光源':'启用光源',d=>d.lights[i].enabled=!d.lights[i].enabled);}
  // The scene and both panels share a draft. Only the final value reaches Undo.
  change(key,value,preview=false){
    const s=this.state;
    if(key==='samples')value=Math.round(value);
    if(typeof value==='number')value=round(value);
    if(Array.isArray(value))value=value.map(round);
    const write=d=>{if(key==='ground')d.ground=value;else d.lights[s.selected][key]=value;};
    if(preview){
      write(s.config);
      if(key==='samples')this.preview.rebuild();
      else this.preview.update();
    }else{
      this.edit(key==='ground'?'移动预览地面':key==='a'||key==='b'?'移动光源':'修改光源属性',write);
    }
  }
}

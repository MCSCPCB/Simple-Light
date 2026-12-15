import {copy,valid} from './model.js';
import {Controller} from './ui/controller.js';
import {panels,styles} from './ui/panels.js';
import {exportDialog} from './ui/dialog.js';

let dispose;
Plugin.register('simple_light',{
  title:'Simple Light',author:'MCSCPCB',icon:'lightbulb',version:'0.1.1',min_version:'5.0.0',variant:'both',
  description:'为基岩版实体和附着物添加光照',
  tags:['Minecraft: Bedrock Edition','Animation'],
  onload(){
    const property=new Property(ModelProject,'object','simple_light',{
      default:{},exposed:false,
      merge(p,data){if(valid(data.simple_light))p.simple_light=copy(data.simple_light);}
    });
    const c=new Controller();
    const mode=new Mode('simple_light',{
      name:'光照',icon:'lightbulb',default_tool:'simple_light_move',selectElements:false,
      condition:()=>Format?.id==='bedrock',onSelect:()=>c.enter(),onUnselect:()=>c.leave()
    });
    const tool=new Tool('simple_light_move',{
      name:'移动光源',description:'移动点光源或线形光源的端点',icon:'icon-gizmo',category:'tools',
      modes:['simple_light'],selectElements:false,transformerMode:'hidden'
    });
    while(Toolbars.tools.children.some(x=>x.id===tool.id))Toolbars.tools.remove(tool.id);
    Toolbars.tools.add(tool,0);
    const save=new Action('simple_light_export',{
      name:'导出光照资源包...',icon:'lightbulb',category:'file',
      condition:()=>Format?.id==='bedrock'&&!!Project,click:()=>exportDialog(c)
    });
    MenuBar.addAction(save,'file.export');
    const ui=panels(c),css=Blockbench.addCSS(styles);
    Modes.vue?.$forceUpdate();
    const listeners=[];
    function on(event,cb,target=Blockbench){target.on(event,cb);listeners.push(()=>target.removeListener(event,cb));}
    const refresh=()=>c.refresh();
    on('select_project',refresh);
    on('select_mode',refresh);
    on('select_no_project',()=>c.leave());
    on('unselect_project',()=>c.leave());
    on('create_undo_save',({save,aspects})=>{if(aspects.simple_light)save.simple_light=copy(Project.simple_light??{});});
    on('load_undo_save',({save})=>{
      if(save.simple_light)Project.simple_light=copy(save.simple_light);
      refresh();
    });
    on('finished_edit',({aspects})=>{if(c.active()&&!aspects?.simple_light)refresh();});
    on('save_project',({model})=>{
      if(valid(Project.simple_light))model.simple_light=copy(Project.simple_light);
      else delete model.simple_light;
    });
    on('parsed',refresh,Codecs.project);
    refresh();
    dispose=()=>{
      listeners.forEach(off=>off());
      if(Modes.selected===mode)Modes.options.edit.select();
      c.leave();
      Toolbars.tools.remove(tool);tool.delete();save.delete();
      for(const panel of ui){panel.vue?.$destroy();panel.delete();}
      css.delete();mode.delete();property.delete();
      const i=Keybinds.actions.indexOf(mode);if(i>=0)Keybinds.actions.splice(i,1);
      Modes.vue?.$forceUpdate();updateInterfacePanels();
    };
  },
  onunload(){dispose?.();dispose=null;}
});

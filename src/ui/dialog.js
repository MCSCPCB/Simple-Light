import {archive,generate,options} from '../export.js';
import {validate} from '../model.js';

const remembered=new WeakMap();
const error=e=>Blockbench.showMessageBox({title:'导出光照资源包',icon:'error',message:e.message||String(e)});
export function exportDialog(c){
  const project=Project;
  try{validate(c.config.lights,Group.all);}catch(e){return error(e);}
  const base=(Project.name||Project.model_identifier||'simple').replace(/[<>:"/\\|?*]/g,'_');
  const last=remembered.get(project)??{kind:'attachable',target:'',alias:'default',renderer:'controller.render.default',file:base+'_light'};
  const compile=values=>{
    const opt=options(values);
    const geo=Codecs.bedrock.compile({raw:true})['minecraft:geometry'][0];
    return {opt,...generate(opt,geo,Group.all,c.config)};
  };
  let timer;
  const size=document.createElement('div');
  size.className='sl-size';
  size.innerHTML='<span>输出文件大小</span><span class="sl-bytes">-</span>';
  const dialog=new Dialog({
    id:'simple_light_export_dialog',title:'导出光照资源包',icon:'archive',width:540,
    buttons:['导出','取消'],confirmIndex:0,cancelIndex:1,
    form:{
      kind:{label:'目标类型',type:'select',options:{attachable:'附着物',entity:'实体'},value:last.kind},
      target:{label:'目标标识符',type:'text',value:last.target,placeholder:'minecraft:echo_shard'},
      alias:{label:'模型别名',type:'text',value:last.alias,placeholder:'default'},
      renderer:{label:'渲染控制器',type:'text',value:last.renderer,placeholder:'controller.render.default'},
      file:{label:'文件名',type:'text',value:last.file}
    },
    lines:[size],
    onFormChange(values){
      clearTimeout(timer);
      timer=setTimeout(()=>{
        const label=document.querySelector('#simple_light_export_dialog .sl-bytes');
        if(!label||project!==Project)return;
        try{label.textContent=(compile(values).stats.bytes/1000000).toFixed(2)+' MB';}
        catch{label.textContent='-';}
      },180);
    },
    onConfirm(values){
      clearTimeout(timer);
      try{
        if(project!==Project)throw Error('项目已切换，请重新打开导出窗口。');
        const {opt,files}=compile(values);
        remembered.set(project,opt);
        Blockbench.export({resource_id:'simple_light',type:'光照资源包',extensions:['zip'],
          name:opt.file,savetype:'buffer',content:archive(files)});
      }catch(e){error(e);return false;}
    },
    onCancel(){clearTimeout(timer);}
  });
  dialog.show();
  dialog.onFormChange(last);
}

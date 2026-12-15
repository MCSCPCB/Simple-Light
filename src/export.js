import {zipSync,strToU8} from 'fflate';
import exportReadme from './export-readme.js';
import {validate,enabled} from './model.js';
import {projections,steps,size} from './texture.js';
import {runtime,schedule} from './runtime.js';

export function options(input){
  const result=Object.fromEntries(Object.entries(input).map(([k,v])=>[k,String(v).trim()]));
  result.file=(result.file??'').replace(/\.zip$/i,'');
  if(!result.file||/[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(result.file)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(result.file))
    throw Error('ZIP 文件名无效。');
  if(!['attachable','entity'].includes(result.kind))throw Error('请选择实体或附着物。');
  if(!/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(result.target))throw Error('请输入目标标识符，例如 minecraft:echo_shard。');
  if(!/^[a-z][a-z0-9_]*$/i.test(result.alias??''))throw Error('请输入模型别名，例如 default。');
  if(!/^controller\.render\.[a-z0-9_.-]+$/i.test(result.renderer))throw Error('请输入已有的渲染控制器标识符。');
  if(result.kind==='entity'&&result.target==='minecraft:player')throw Error('当前只支持普通实体。手持物品请选择附着物。');
  return result;
}
function stableId(text){
  let hash=2166136261;
  for(const c of text)hash=Math.imul(hash^c.charCodeAt(0),16777619);
  return 'sl_'+(hash>>>0).toString(36);
}
export function generate(input,geometry,groups,config,{reference=false,sides=true}={}){
  const opt=options(input),item=opt.kind==='attachable';
  const projection=projections[opt.kind];
  validate(config.lights,groups);
  const source=geometry?.description?.identifier;
  if(!source?.startsWith('geometry.')||!geometry.bones?.length)throw Error('当前模型没有可导出的骨骼。');
  const id=stableId([opt.kind,opt.target,source].join('|'));
  const lights=enabled(config.lights).map(l=>{
    const parent=groups.find(g=>g.uuid===l.bone).name;
    const matches=geometry.bones.filter(b=>b.name===parent).length;
    if(matches>1||groups.filter(g=>g.name===parent).length>1)
      throw Error(`“${l.name}”绑定的骨骼“${parent}”与其他骨骼重名。`);
    if(!matches)throw Error(`“${l.name}”绑定的骨骼“${parent}”未导出。`);
    return {...l,parent};
  });
  const r=runtime(id,lights,item?opt.target:null,{sides}),file=`simple_light_${id.slice(3)}`,files={};
  const plan=schedule(id,r,reference);
  const write=(path,value)=>{files[path]=strToU8(JSON.stringify(value,null,2)+'\n');};
  const patch=(path,value)=>write('merge/'+path,value);
  const asset=(path,value)=>write('RP/'+path,value);
  const capture=`controller.animation.${id}.capture`,mat=`${id}_light`;
  const d={identifier:opt.target,queryable_geometry:opt.alias,
    materials:{[mat]:mat},textures:{},geometry:{},animations:{},
    scripts:{initialize:plan.initialize,pre_animation:plan.pre,animate:[]},render_controllers:[]};
  const maps=new Map();
  const shades=lights.map(l=>{
    const key=[l.color,l.radius,l.brightness,l.type,l.type==='line'?l.samples:1].join('/');
    if(!maps.has(key)){
      const n=maps.size;
      maps.set(key,Array.from({length:steps+1},(_,level)=>{
        const alias=`${id}_t${n}_${level}`,path=`textures/simple_light/${id}/t${n}_${level}`;
        d.textures[alias]=path;
        files[`RP/${path}.png`]=projection.texture(l,level);
        return 'Texture.'+alias;
      }));
    }
    return maps.get(key);
  });
  const models=[],controllers={},animations={},animationControllers={[capture]:r.capture};
  const active=item?`(v.${id}_active??0)`:`v.${id}_active`;
  plan.compute.forEach((source,i)=>{
    const alias=`${id}_compute${i}`;
    d.animations[alias]=`animation.${alias}`;
    animations[d.animations[alias]]={loop:true,animation_length:1,anim_time_update:source};
    d.scripts.animate.push({[alias]:active});
  });
  for(const sample of r.grids)for(const g of sample.layers){
    const alias=g.alias,rc=`controller.render.${alias}`,array=`array.${alias}`;
    const geometries=(g.variants??[g.bones]).map((bones,i)=>{
      const key=i?id+'_s'+models.length:alias;
      d.geometry[key]=`geometry.${key}`;
      models.push({description:{identifier:d.geometry[key],texture_width:size,texture_height:size,
        visible_bounds_width:16,visible_bounds_height:12,visible_bounds_offset:[0,1,0]},bones});
      return 'Geometry.'+key;
    });
    d.animations[alias]=`animation.${alias}`;
    const visible=`${active}&&${g.visible}`;
    d.scripts.animate.push({[alias]:visible});
    d.render_controllers.push({[rc]:item?`${r.equipped}?${visible}:0`:visible});
    const arrays={textures:{[array]:shades[sample.light]}};
    if(g.slice)arrays.geometries={[array+'_geo']:geometries};
    controllers[rc]={geometry:g.slice?`${array}_geo[${g.slice}]`:geometries[0],materials:[{'*':`Material.${mat}`}],
      arrays,textures:[`${array}[${g.level}]`],
      uv_anim:projection.uv_anim,ignore_lighting:true,rebuild_animation_matrices:true};
    if(g.visibility.length)controllers[rc].part_visibility=g.visibility;
    animations[d.animations[alias]]={loop:true,bones:g.tracks};
  }
  d.animations[id+'_capture']=capture;
  d.scripts.animate.push({[id+'_capture']:active});
  if(item){
    const main=`controller.animation.${id}.main`,alias=id+'_main';
    d.animations[alias]=main;
    animationControllers[main]={initial_state:'default',states:{default:{animations:d.scripts.animate}}};
    d.scripts.animate=[{[alias]:r.equipped}];
  }
  const descPath=`${item?'attachables':'entity'}/${file}.${opt.kind}.json`;
  const geoPath=`models/entity/${file}.geo.json`,rcPath=`render_controllers/${file}.render_controllers.json`;
  const occupied=new Set(geometry.bones.map(b=>b.name));
  const reused=r.markers.filter(b=>occupied.has(b.name));
  if(reused.length)throw Error(`模型已经包含“${reused[0].name}”。请使用添加采样骨骼前的模型导出。`);
  patch(descPath,{[item?'minecraft:attachable':'minecraft:client_entity']:{description:d}});
  patch(geoPath,{'minecraft:geometry':[{description:{identifier:source},bones:r.markers}]});
  patch(rcPath,{render_controllers:{[opt.renderer]:{rebuild_animation_matrices:true}}});
  patch('materials/entity.material',{materials:{[`${mat}:${projection.parent}`]:projection.material}});
  asset(geoPath,{format_version:'1.12.0','minecraft:geometry':models});
  asset(rcPath,{format_version:'1.20.0',render_controllers:controllers});
  asset(`animations/${file}.animation.json`,{format_version:'1.10.0',animations});
  asset(`animation_controllers/${file}.json`,{format_version:'1.10.0',animation_controllers:animationControllers});
  files['README.md']=strToU8(exportReadme);
  const stats={lights:lights.length,markers:r.markers.length,samples:r.grids.length,
    tiles:models.reduce((n,g)=>n+g.bones.filter(b=>b.poly_mesh).length,0),mergeBytes:files['merge/'+descPath].length,
    textures:maps.size*(steps+1),bytes:Object.values(files).reduce((sum,b)=>sum+b.byteLength,0)};
  return {files,stats,id};
}
export const archive=files=>zipSync(files,{level:6});

import {steps,size} from './texture.js';
import {count,positions} from './model.js';

const axes=['x','y','z'];
const directions=[['x',-1],['x',1],['z',-1],['z',1]];
const inset=.002;
const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const when=(condition,body)=>`${condition}?{${body}};`;
// Material tags approximate full blocks. They do not describe collision shapes.
const tags=['pickaxe','axe','shovel','hoe','shears'].map(tool=>`'minecraft:is_${tool}_item_destructible'`)
  .concat("'not_feature_replaceable'").join(',');

// Keep the block lookup origin on the raw tick. Only the rendered offset uses frame_alpha.
function owner(isItem){
  const player=isItem?"q.is_owner_identifier_any('minecraft:player')":"0";
  const tick='t.sl_tick=math.floor(q.life_time*20+0.001);v.sl_alpha=math.clamp(q.frame_alpha,0,1);';
  const moved=axes.map(a=>`math.abs(v.sl_${a}-v.sl_curr_${a})`).join('+');
  return [
    when('v.sl_active',`v.sl_player=${player};v.sl_units=v.sl_player?16/0.9375:16;v.sl_top=v.sl_player?-1:0;v.sl_lift=v.sl_player?1.62:0;`+
      axes.map((a,i)=>`v.sl_${a}=q.position(${i});v.sl_f${a}=math.floor(v.sl_${a});`).join('')+
      'v.sl_cos=math.cos(q.body_y_rotation);v.sl_sin=math.sin(q.body_y_rotation);'),
    when('v.sl_active',tick+`v.sl_reset=!v.sl_ready||t.sl_tick<v.sl_tick||t.sl_tick-v.sl_tick>1||q.delta_time>0.25||(${moved})>4;`+
      when('v.sl_reset','v.sl_warm=0;v.sl_stamp=-1;')+
      axes.map(a=>`v.sl_reset?{v.sl_prev_${a}=v.sl_${a};}:{t.sl_tick!=v.sl_tick?{v.sl_prev_${a}=v.sl_curr_${a};};};`+
        `v.sl_curr_${a}=v.sl_${a};v.sl_shift_${a}=(v.sl_curr_${a}-v.sl_prev_${a})*(1-v.sl_alpha);`).join('')+
      'v.sl_tick=t.sl_tick;v.sl_ready=1;v.sl_warm=math.min(0.1,v.sl_warm+math.clamp(q.delta_time,0,0.05));')
  ];
}

function column(p,i,previous){
  const x=i%3,z=Math.floor(i/3);
  const read=`${p}hit${i}=q.relative_block_has_any_tag(t.sl_x,t.sl_y,t.sl_z,${tags});`;
  let body=`t.sl_x=${p}ox+(${x-1});t.sl_z=${p}oz+(${z-1});t.sl_y=v.sl_top;`+read+
    when('!'+p+'hit'+i,'t.sl_y=t.sl_y-1;'+read).repeat(2)+`${p}h${i}=t.sl_y;`;
  // A neighbouring sample can reuse columns from this frame, including misses.
  if(previous)for(let j=0;j<9;j++){
    const dx=j%3-x,dz=Math.floor(j/3)-z;
    if(Math.max(Math.abs(dx),Math.abs(dz))>1)continue;
    const match=`${p}ox-${previous}ox==${dx}&&${p}oz-${previous}oz==${dz}`;
    body=`(${match})?{${p}hit${i}=${previous}hit${j};${p}h${i}=${previous}h${j};}:{${body}};`;
  }
  return body+`${p}h${i}=${p}hit${i}?${p}h${i}:-4;`;
}

// Eight strips per axis. Only deform UV boundaries next to a step or an empty column.
function cuts(p,a,sides,force=false){
  const id=(i,j)=>a==='x'?i+3*j:j+3*i;
  const changed=i=>list(3,j=>{
    const differs=key=>`${p}${key}${id(i,j)}!=${p}${key}${id(i+1,j)}`;
    return differs('h')+(sides?`||(${p}depth>=0&&${differs('top')})`:'');
  }).join('||');
  return `t.sl_f=${p}l${a}-${p}o${a};t.sl_cut=4-math.floor(4*t.sl_f+0.5);${p}${a}cut=t.sl_cut;t.sl_d=1-t.sl_cut*0.25-t.sl_f;`+
    (force?'t.sl_left=t.sl_d;t.sl_right=t.sl_d;':
      `t.sl_left=(${changed(0)})?t.sl_d:0;t.sl_right=(${changed(1)})?t.sl_d:0;`)+
    list(9,i=>`${p}${a}e${i}=${i/4-1}+(t.sl_cut==${i}?t.sl_left:(t.sl_cut+4==${i}?t.sl_right:0));`).join('')+
    list(8,i=>`${p}${a}o${i}=t.sl_cut${i<4?'>':'+4<='}${i};`).join('');
}

// Keep unanimated faces tiny when switching grids. Only the face track
// restores the requested dimensions, shared by all its UV variants.
const halfFace=8/1024;
const faceScale=(width,height)=>[width,height].map(span=>`${span}*v.sl_units*${.5/halfFace}`).concat(1);
function quad(i,v0,v1,n=8){
  // Match the half-texel inset on the original lamp crop, also across internal seams.
  const uv=k=>(.5+k*(size-1)/n)/size;
  const x=uv(i),u=uv(i+1),y=uv(v1),v=uv(v0);
  const r=halfFace;
  return {normalized_uvs:true,positions:[[-r,-r,0],[r,-r,0],[r,r,0],[-r,r,0]],
    normals:[[0,0,-1]],uvs:[[x,v],[u,v],[u,y],[x,y]],
    polys:[[[0,0,0],[1,0,1],[2,0,2],[3,0,3]]]};
}
function grid(alias,p,flat=false){
  const root=alias+'_world',center=alias+'_center',pivot=[0,0,0];
  const bones=[{name:root,pivot},{name:center,parent:root,pivot}],visibility=[];
  const tracks={[root]:{rotation:[0,'-q.body_y_rotation',0]},
    [center]:{position:[p+'x*v.sl_units',`(1+v.sl_lift-(v.sl_y-v.sl_fy)+v.sl_shift_y+${inset})*v.sl_units`,'-'+p+'z*v.sl_units']}};
  if(flat){
    const name=alias+'_face';
    bones.push({name,parent:center,pivot,poly_mesh:quad(0,0,1,1)});
    tracks[name]={rotation:[-90,0,0],position:[0,p+'h4*v.sl_units',0],scale:faceScale(2,2)};
    return {bones,tracks,visibility};
  }
  const span=(a,i,op)=>`(${p}${a}e${i+1}${op}${p}${a}e${i})`;
  for(let j=0;j<8;j++)for(let i=0;i<8;i++){
    if((i===0||i===7)&&(j===0||j===7))continue;
    const name=`${alias}_${i}_${j}`;
    const row=y=>`(${p}xo${i}?${p}h${3*y+(i<4?0:2)}:${p}h${3*y+1})`;
    const h=`(${p}zo${j}?${row(j<4?0:2)}:${row(1)})`;
    bones.push({name,parent:center,pivot,poly_mesh:quad(i,7-j,8-j)});
    tracks[name]={rotation:[-90,0,0],
      position:[span('x',i,'+')+'*0.5*v.sl_units',h+'*v.sl_units',span('z',j,'+')+'*(-0.5)*v.sl_units'],
      scale:faceScale(span('x',i,'-'),span('z',j,'-'))};
    visibility.push({[name]:h+'>-4'});
  }
  return {bones,tracks,visibility};
}

// Test only the portion of the segment represented by this midpoint. The
// signed gap locates the same plane for samples on either side of the face.
function lineWalls(p,prefix,light,limit,add){
  const delta=a=>`(${prefix}b${a}-${prefix}a${a})`;
  const exits=[],folds=[];
  for(const [index,[axis,sign]] of directions.entries()){
    const x=axis==='x',a=x?'z':'x',step=sign*(x?1:3),w=p+'w'+index+'_';
    const intersect=(gap,base,body)=>when(`math.abs(${delta(axis)})>0.00001`,
      `t.sl_dt=${sign}*(${gap})/${delta(axis)};`+
      `t.sl_cross=${p}l${a}-${p}o${a}+t.sl_dt*${delta(a)};t.sl_y=${p}ly+t.sl_dt*${delta('y')}-${base};`+
      when(`math.abs(t.sl_dt)<=${.5/count(light)}&&t.sl_cross>=0&&t.sl_cross<=1&&t.sl_y>=0&&t.sl_y<1`,body));

    // A sample inside the top block can still reach an exposed face. Use
    // the idle wall layer on the opposite side with a negative gap.
    const dist=sign<0?`${p}o${axis}+1-${p}l${axis}`:`${p}l${axis}-${p}o${axis}`;
    const bands=list(3,i=>{
      const block=4+(i-1)*(x?3:1),band=w+'v'+i+'_';
      return `t.sl_show=${p}h${block}==${p}h4&&${p}h${block-step}<${p}h4;`+
        `${band}0=t.sl_show?${p}h4-${p}ly:0;${band}1=0;${band}2=t.sl_show?${p}h4+1-${p}ly:0;`;
    }).join('');
    exits.push(when(`${p}h${4-step}<${p}h4`,`t.sl_dist=${dist};`+
      when(`t.sl_dist<${limit}`,intersect('-t.sl_dist',p+'h4',
        `${w}gap=-t.sl_dist;${w}slice=4;${w}level=math.floor(0.5+${steps}*(1-t.sl_dist/${limit}));`+bands))));

    // Fold only across exposed edges of a one-block step. An inner face
    // already passed the intersection test. An outer face may just be nearby.
    const outside=`${p}h${4+step}==${p}h4+1&&${p}top${4+step}==${p}h${4+step}`;
    let edges='';
    for(const s of [-1,1]){
      const q=s<0?0:2,offset=s*(x?3:1),other=(x?2:0)+(s<0?1:0);
      const open=`${p}top${4+step+offset}<t.sl_top&&${p}top${4+offset}<t.sl_top`;
      edges+=when(`(t.sl_inner?${p}h${4+offset}<t.sl_top:(${open}))&&${p}w${other}_level==0&&${p}${a}o${s<0?0:7}`,
        `${w}fold${q}=1;${w}edge${q}=${s<0?0:1}-t.sl_u;`+
        list(3,j=>`${w}v${q}_${j}=${w}v1_${j};`).join(''));
    }
    // Stretch just the middle span to meet the offset side planes. Anchor
    // the opposite end at the actual cut so a continuing wall stays put.
    const cut=low=>[0,1,2,3].reduce((expr,n)=>{
      const i=low?n:7-n;
      return `(${p}${a}o${i}?${p}${a}e${low?i+1:i}:${expr})`;
    },p+a+(low?'e0':'e8'));
    const align=when(`${w}fold0||${w}fold2`,
      `t.sl_low=${cut(true)};t.sl_high=${cut(false)};`+
      `${w}stretch=1+${inset}*(${w}fold0+${w}fold2)/(t.sl_high-t.sl_low);`+
      `${w}shift=(1-${w}stretch)*t.sl_low-${inset}*${w}fold0;`);
    folds.push(when(`${w}level>0`,
      `${w}fold0=0;${w}fold2=0;${w}stretch=1;${w}shift=0;t.sl_inner=${p}depth<0;t.sl_fold=t.sl_inner;`+
      when(`!t.sl_inner&&${outside}`,intersect(w+'gap',p+'h'+(4+step),'t.sl_fold=1;'))+
      when('t.sl_fold',`t.sl_u=${p}l${a}-${p}o${a};t.sl_top=t.sl_inner?${p}h4:${p}h${4+step};`+edges+align)));
  }
  // A dark floor skipped its cuts. Restore only the axes used by a lit exit.
  const missing=['z','x'].map((a,i)=>when(`${p}w${2*i}_level>0||${p}w${2*i+1}_level>0`,cuts(p,a,true,true))).join('');
  add(when(`!${p}flat&&${p}hit4&&${p}ly>=${p}h4&&${p}ly<${p}h4+1`,exits.join('')+when(`${p}level==0`,missing)));
  // All four levels must be final before checking for an existing projection.
  for(const fold of folds)add(fold);
}

// With a radius of at most one block, only the four planes bounding the
// emitter's cell can face it. The three spans on each plane share column reads.
function walls(p,alias,light,add,prefix,previous){
  const sides=[],radius=light.radius??1,limit=Math.min(radius,light.height),line=light.type==='line';
  const h=i=>p+'h'+i,top=i=>p+'top'+i;
  const test=`!${p}flat&&${p}ly>=${h(4)}+1`;
  // Only extend columns which actually reached the upper scan limit. Keep
  // ground heights intact, even if a wall goes up two more blocks.
  const extend=list(9,i=>{
    if(i===4)return '';
    const query=n=>`q.relative_block_has_any_tag(${p}ox+(${i%3-1}),v.sl_top+${n},${p}oz+(${Math.floor(i/3)-1}),${tags})`;
    return `${top(i)}=${h(i)};`+when(`${h(i)}==v.sl_top&&${p}depth>0`,
      when(query(1),`${top(i)}=v.sl_top+1;`+when(`${p}depth==2`,when(query(2),`${top(i)}=v.sl_top+2;`))));
  }).join('');
  // Neighbouring samples at the same scan depth see the same wall tops.
  // A depth of -1 explicitly invalidates last frame's data on the fast path.
  const reuse=previous?`${p}ox==${previous}ox&&${p}oz==${previous}oz&&${p}depth==${previous}depth`:'';
  const lookup=previous?`(${reuse})?{${list(9,i=>`${top(i)}=${previous}top${i};`).join('')}}:{${top(4)}=${h(4)};${extend}};`:
    `${top(4)}=${h(4)};`+extend;
  add(`${p}depth=-1;`+when(test,`${p}depth=${p}ly>v.sl_top+2-${radius}?2:(${p}ly>v.sl_top+1-${radius}?1:0);`+lookup));
  add(when(`!${p}flat&&(${p}level>0||${p}depth>=0)`,cuts(p,'x',true)+cuts(p,'z',true)+
    `${p}free=${p}level==0||!${p}hit4||${p}ly>${h(4)}+2+${radius};`));
  for(const [index,[axis,sign]] of directions.entries()){
    const tangent=axis==='x'?'z':'x',w=p+'w'+index+'_',name=alias+'_w'+index;
    const cell=(i,offset)=>axis==='x'?i*3+1+offset:3+i+3*offset;
    const gap=sign<0?`${p}l${axis}-${p}o${axis}`:`1+${p}o${axis}-${p}l${axis}`;
    // Keep only exposed intervals, facing the light. On a missing near
    // column, do not assume there are solid blocks below the measured hit.
    const cut=sign<0?`4-${p}${axis}cut`:`${p}${axis}cut`;
    const spans=list(3,i=>{
      const near=cell(i,0),far=cell(i,sign);
      return `${w}b${i}=${top(near)}>-4?${top(near)}+1:${h(far)};${w}t${i}=${top(far)}+1;`+
        when(`${h(far)}==-4||${w}b${i}>=${w}t${i}||${w}b${i}>=${p}ly+${radius}||(${w}slice==4&&${w}t${i}<=${p}ly-${radius})`,
          `${w}t${i}=-4;${w}b${i}=-4;`);
    }).join('');
    const any=list(3,i=>`${w}t${i}>-4`).join('||');
    // At a shared edge, carry the floor's exact texture row across the riser.
    // Above the lamp, fade to the rim. Without a floor use the whole circle.
    add(`${w}level=0;`+when(`${p}depth>=0`,`${w}gap=${gap};${w}slice=${p}free?4:(${cut});`+
      when(`${w}gap<${limit}&&(${w}slice<4||${p}free)`,spans+when(any,
        `${w}level=${w}slice==4?math.floor(0.5+${steps}*(1-${w}gap/${limit})):${p}level;`))));
    const band=(i,j)=>`${w}v${i}_${j}`;
    add(when(`${w}level>0`,list(3,i=>{
      const far=cell(i,sign),lo=band(i,0),mid=band(i,1),hi=band(i,2);
      return `${lo}=${w}b${i}-${p}ly;${hi}=math.min(1,${w}t${i}-${p}ly);`+
        `${lo}=${w}slice==4?math.max(-1,${lo}):${lo};`+
        `${mid}=(${w}slice!=4&&${top(far)}==${h(far)}&&${w}t${i}<=${p}ly+${radius})?${hi}:math.clamp(0,${lo},${hi});`+
        when(`${w}t${i}==-4`,`${lo}=0;${mid}=0;${hi}=0;`);
    }).join('')));
    const pivot=[0,0,0],root=name+'_world',center=name+'_center';
    const variants=list(5,()=>[{name:root,pivot},{name:center,parent:root,pivot}]),visibility=[];
    const origin=a=>`(${p}${a}${a===axis?(sign>0?'+':'-')+'('+w+'gap-'+inset+')':''})*v.sl_units`;
    const tracks={[root]:{rotation:[0,'-q.body_y_rotation',0]},
      [center]:{position:[origin('x'),p+'y*v.sl_units','-'+origin('z')]}};
    const yaw=axis==='x'?90*sign:(sign>0?180:0);
    for(let j=0;j<2;j++)for(let i=0;i<8;i++){
      const edge=k=>`${p}${tangent}e${k}`;
      const outer=`${p}${tangent}o${i}`,q=i<4?0:2;
      const height=k=>`(${outer}?${band(q,k)}:${band(1,k)})`;
      const span=(at,k,op)=>`(${at(k+1)}${op}${at(k)})`;
      const key=`${name}_${i}_${j}`,u=`(${span(edge,i,'+')}*0.5)`,v=span(height,j,'+')+'*0.5*v.sl_units';
      // Local U follows side * Z on X planes and -side * X on Z planes.
      const reverse=axis==='x'?sign<0:sign>0;
      variants.forEach((bones,slice)=>{
        const row=slice===4?[0,4,8]:[4+slice,4+slice,8];
        bones.push({name:key,parent:center,pivot,poly_mesh:quad(reverse?7-i:i,row[j],row[j+1])});
      });
      const scale=faceScale(span(edge,i,'-'),span(height,j,'-'));
      let angle=yaw,normal=0,along=u;
      if(line){
        const s=q-1,flag=w+'fold'+q,corner=w+'edge'+q,turn=`(${flag}&&${outer})`;
        const direction=(axis==='x'?1:-1)*sign*s;
        angle=`${turn}?${yaw-90*direction}:${yaw}`;
        normal=`${turn}?(${u}-${corner})*(${direction})*v.sl_units:0`;
        along=`(${outer}?(${flag}?${corner}+(${s*inset}):${u}):(${u}*${w}stretch+${w}shift))`;
        scale[0]+=`*(${outer}?1:${w}stretch)`;
      }
      const position=axis==='x'?[normal,v,`-${along}*v.sl_units`]:[`${along}*v.sl_units`,v,normal];
      tracks[key]={rotation:[0,angle,0],position,scale};
      visibility.push({[key]:`${height(j+1)}>${height(j)}`});
    }
    sides.push({alias:name,bones:variants[0],variants,slice:w+'slice',tracks,visibility,level:w+'level',visible:`${prefix}ok&&${w}level>0`});
  }
  if(line)lineWalls(p,prefix,light,limit,add);
  return sides;
}

export function runtime(id,lights,item,{sides=true}={}){
  const pre=owner(!!item),grids=[],markers=[],switches=['v.sl_enabled=1;'];
  let sample='';
  lights.forEach((light,i)=>{
    const prefix=`v.sl_l${i}_`,ok=prefix+'ok';
    switches.push(`${prefix}enabled=1;`);
    let rotate='';
    for(const key of positions(light)){
      const name=`${id}_l${i}_${key}`,r=prefix+'raw'+key,s=prefix+key;
      markers.push({name,parent:light.parent,pivot:[-light[key][0],light[key][1],light[key][2]]});
      sample+=`t.sl_${key}=q.bone_orientation_trs('${name}');`+
        axes.map(a=>`${r}${a}=t.sl_${key}.t.${a};`).join('');
      rotate+=`${s}x=(v.sl_cos*${r}x+v.sl_sin*${r}z)/v.sl_units;${s}y=${r}y/v.sl_units;`+
        `${s}z=(v.sl_sin*${r}x-v.sl_cos*${r}z)/v.sl_units;`;
    }
    // A point can legitimately be at (0,0,0). Only reject collapsed line segments.
    const valid=light.type==='point'?'1':'('+axes.map(a=>`math.abs(${prefix}rawa${a}-${prefix}rawb${a})`).join('+')+')>0.00001';
    pre.push(`${ok}=v.sl_active&&${prefix}enabled&&v.sl_stamp>=0&&q.life_time>=v.sl_stamp&&q.life_time-v.sl_stamp<0.25&&${valid};`+when(ok,rotate));
    let previous;
    for(let k=0;k<count(light);k++){
      const alias=`${id}_g${grids.length}`,p=`v.sl_g${grids.length}_`,fraction=(k+.5)/count(light);
      const at=a=>light.type==='point'?`${prefix}a${a}`:`math.lerp(${prefix}a${a},${prefix}b${a},${+fraction.toFixed(7)})`;
      const add=body=>pre.push(when(ok,body));
      add(axes.map(a=>`${p}${a}=${at(a)};`).join('')+
        ['x','z'].map(a=>`${p}l${a}=v.sl_${a}-v.sl_f${a}-v.sl_shift_${a}+${p}${a};${p}o${a}=math.floor(${p}l${a});`).join(''));
      for(let j=0;j<9;j++)add(column(p,j,previous));
      add(`${p}flat=${list(9,j=>j===4?'':`${p}h${j}==${p}h4`).filter(Boolean).join('&&')};`+
        `${p}ly=${p}y+v.sl_y-v.sl_fy-v.sl_lift-v.sl_shift_y;`);
      const fallback=list(9,n=>p+'h'+n).reduce((a,b)=>`math.max(${a},${b})`);
      add(`t.sl_h=${p}hit4?${p}h4:${fallback};t.sl_gap=${p}ly-t.sl_h-1;`+
        `t.sl_gain=math.clamp(1-math.abs(t.sl_gap)/${light.height},0,1)*math.clamp(1+t.sl_gap*1.6,0,1);`+
        `${p}level=t.sl_h>-4?math.floor(0.5+${steps}*t.sl_gain):0;`);
      if(!sides)add(when(`!${p}flat&&${p}level>0`,cuts(p,'x')+cuts(p,'z')));
      const level=p+'level',visible=`${ok}&&${level}>0`;
      const floor={alias,...grid(alias,p),level,visible:visible+'&&!'+p+'flat'};
      const flat={alias:alias+'_flat',...grid(alias+'_flat',p,true),level,visible:visible+'&&'+p+'flat'};
      const vertical=sides?walls(p,alias,light,add,prefix,previous):[];
      grids.push({light:i,level,visible,layers:[floor,flat,...vertical]});
      previous=p;
    }
  });
  const capture=when('v.sl_active&&v.sl_warm>=0.1&&q.life_time!=v.sl_stamp',sample+'v.sl_stamp=q.life_time;');
  switches.push(`v.sl_active=v.sl_enabled&&!q.is_in_ui&&!(v.is_paperdoll??0)${item?'&&!(c.is_first_person??0)':''};`);
  const reset=when('!v.sl_active','v.sl_ready=0;v.sl_stamp=-1;v.sl_warm=0;');
  const all=new Set((switches.join('')+reset+pre.join('')+capture).match(/v\.sl_\w+/g));
  const initialize=[...all].map(name=>`${name}=${name==='v.sl_stamp'?-1:0};`);
  // Run the sample once per pose without ever leaving the default state.
  const obj={grids,pre,initialize,switches,reset,
    capture:{initial_state:'default',states:{default:{transitions:[{scripts:capture+'return 0;'}]},scripts:{}}}};
  // Scope generated variables before adding user-supplied item and parent names.
  const scoped=JSON.parse(JSON.stringify(obj).replace(/\b([vt])\.sl_/g,`$1.${id}_`));
  // The previous attachable can still be evaluated during a slot change.
  // Guard editable conditions too, and keep the warm-up reset outside the guard.
  const equipped=item?`q.is_attached&&c.item_slot=='main_hand'&&q.is_item_name_any('slot.weapon.mainhand','${item}')`:undefined;
  const setup=equipped?[`${equipped}?{${scoped.switches.join('')}}:{v.${id}_active=0;};`]:scoped.switches;
  return {markers,grids:scoped.grids,equipped,pre:[...setup,scoped.reset,...scoped.pre],header:setup.length+1,
    initialize:scoped.initialize,capture:scoped.capture};
}

// Keep user-editable switches in pre_animation. The rest runs in order, before
// drawing the grids and sampling the next pose. Each cut is between statements
// which do not share temporaries. The reference path is used by the demo only.
export function schedule(id,r,reference=false){
  if(reference)return {initialize:r.initialize,pre:r.pre,compute:[]};
  const prefix='v.'+id+'_';
  const pre=r.pre.slice(0,r.header);
  const early=new Set(['active','ready','warm','stamp','enabled'].map(key=>prefix+key));
  for(const s of pre)for(const [,name] of s.matchAll(/(v\.\w+)=/g))early.add(name);
  for(const grid of r.grids.flatMap(g=>g.layers)){
    early.add(grid.level);
    early.add(grid.visible.split('&&')[0]);
  }
  const front=[],deferred=[];
  for(const assignment of r.initialize){
    (early.has(assignment.split('=')[0])?front:deferred).push(assignment);
  }
  const boot=prefix+'boot';
  const initialize=[front.join('')+boot+'=0;'];
  const statements=[when('!'+boot,deferred.join('')+boot+'=1;'),...r.pre.slice(r.header)];
  let source='';
  const compute=[];
  function flush(){
    compute.push(when(prefix+'active',source)+'return 0;');
    source='';
  }
  for(const stmt of statements){
    if(source.length+stmt.length>48000&&source)flush();
    if(stmt.length>48000)throw Error('单段光照计算过长，请减少采样点。');
    source+=stmt;
  }
  if(source)flush();
  return {initialize,pre,compute};
}

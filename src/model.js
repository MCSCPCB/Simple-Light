export const copy = value => JSON.parse(JSON.stringify(value));
export const MAX_SAMPLES = 8;
export const defaults = {color:'#fff7e5', brightness:1, radius:1, height:2.3};
export const roles = {point:'点光源', line:'线形光源'};
export const count = light => light.type === 'line' ? light.samples : 1;
export const positions = light => light.type === 'line' ? ['a','b'] : ['a'];
export const enabled = lights => lights.filter(l => l.enabled);
export const total = lights => enabled(lights).reduce((n,l)=>n+count(l),0);
export const round = n => +n.toFixed(5);
export const lerp = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);
export const fresh = () => ({version:1,lights:[], ground:0});
export const valid = data => data?.version===1 && Array.isArray(data.lights);
export const descriptiveName = (type,lights) => {
  let n=1;
  while(lights.some(l=>l.name===`${roles[type]} ${n}`))n++;
  return `${roles[type]} ${n}`;
};
export function createLight(type,lights,bone){
  const [x,y,z]=bone.origin;
  const a=[x,y,z], b=[x,y,z+16];
  // Place the handles along the longest edge of the direct cubes, in bind pose.
  const cubes=(bone.children??[]).filter(c=>c.type==='cube'&&c.export!==false);
  if(cubes.length){
    const low=a.map((_,i)=>Math.min(...cubes.flatMap(c=>[c.from[i],c.to[i]])));
    const high=a.map((_,i)=>Math.max(...cubes.flatMap(c=>[c.from[i],c.to[i]])));
    const size=high.map((v,i)=>v-low[i]),axis=size.indexOf(Math.max(...size));
    for(let i=0;i<3;i++)a[i]=b[i]=round((low[i]+high[i])/2);
    if(type==='line'){
      a[axis]=low[axis];b[axis]=high[axis];
      if(a[axis]===b[axis])b[axis]+=16;
    }
  }
  return {name:descriptiveName(type,lights),type,enabled:true,bone:bone.uuid,
    a,b,samples:2,...defaults};
}
export function validate(lights,groups){
  if(!enabled(lights).length)throw Error('至少启用一个光源。');
  const samples=total(lights);
  if(samples>MAX_SAMPLES)throw Error(`已启用的光源共有 ${samples} 个采样点，最多 ${MAX_SAMPLES} 个。`);
  for(const l of enabled(lights)){
    const bad=msg=>{throw Error(`“${l.name}”${msg}。`);};
    const group=groups.find(g=>g.uuid===l.bone);
    if(!group)bad('绑定的骨骼不存在');
    if(!['point','line'].includes(l.type))bad('的光源类型无效');
    if(l.type==='line'&&(!Number.isInteger(l.samples)||l.samples<2||l.samples>MAX_SAMPLES))bad('的采样点数量无效');
    for(const k of positions(l)){
      if(!Array.isArray(l[k])||l[k].length!==3||!l[k].every(Number.isFinite))bad('的位置无效');
    }
    if(l.type==='line'&&l.a.every((v,i)=>Math.abs(v-l.b[i])<.00001))bad('的起点和终点重合');
    if(!/^#[0-9a-f]{6}$/i.test(l.color))bad('的颜色无效');
    for(const [key,name,min,max,unit] of [['radius','半径',.25,1,' 格'],['brightness','亮度',0,2,''],['height','最大高度',.1,5,' 格']]){
      if(!Number.isFinite(l[key])||l[key]<min||l[key]>max)bad(`的${name}范围为 ${min} 至 ${max}${unit}`);
    }
  }
}

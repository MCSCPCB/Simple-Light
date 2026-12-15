import {zlibSync,strToU8} from 'fflate';
import {profile} from './profile.js';
import {defaults} from './model.js';

// SWQ 10, column one. 2 * source * destination, with 128 as neutral grey.
export const material = {
  '-defines':['FANCY'],'+defines':['USE_UV_ANIM'],
  '+states':['DisableDepthWrite','DisableAlphaWrite'],
  '+samplerStates':[{samplerIndex:0,textureFilter:'Bilinear'}],
  depthFunc:'LessEqual',depthBias:-4,slopeScaledDepthBias:-.1,depthBiasOGL:-4,slopeScaledDepthBiasOGL:-.1,
  blendSrc:'DestColor',blendDst:'SourceColor'
};
// SWQ 17 uses the same multiply factors on the held item's emissive parent.
const heldMaterial = {
  ...material,'+defines':['USE_EMISSIVE'],
  '+states':['Blending','DisableDepthWrite','DisableAlphaWrite'],
  '+samplerStates':[{samplerIndex:0,textureFilter:'Bilinear',textureWrap:'Clamp'}]
};
export const size=64;
export const steps=12;
export function brightness(gap,height){
  const clamp=x=>Math.max(0,Math.min(x,1));
  return Math.round(steps*clamp(1-Math.abs(gap)/height)*clamp(1+gap*1.6));
}
const channels=color=>color.slice(1).match(/../g).map(n=>parseInt(n,16));
const white=channels(defaults.color);
const curve=profile.map(([r,rgb])=>[r,...[16,8,0].map(shift=>((rgb>>shift)&255)-128)]);
// The radius is baked into the texture, so all samples can use the same fixed UVs.
export function pixels(light,level,held=false){
  const data=new Uint8Array(size*size*4);
  const gain=channels(light.color).map((value,c)=>value/white[c]*light.brightness*level/steps);
  const weight=light.type==='line'?1.44/light.samples:1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const r=((2*x+1-size)**2+(2*y+1-size)**2)/light.radius**2,n=(y*size+x)*4;
    let lo=0,hi=curve.length-1;
    while(hi-lo>1){
      const mid=(hi+lo)>>1;
      if(curve[mid][0]<r)lo=mid;else hi=mid;
    }
    const a=curve[lo],b=curve[hi],f=Math.min(1,(r-a[0])/(b[0]-a[0]));
    for(let c=0;c<3;c++){
      const amount=gain[c]*(a[c+1]+(b[c+1]-a[c+1])*f);
      const value=weight===1?amount:127*((1+amount/127)**weight-1);
      data[n+c]=128+Math.min(127,Math.round(value));
    }
    data[n+3]=held?3:255;
  }
  return data;
}
const table=Uint32Array.from({length:256},(_,i)=>{
  for(let j=0;j<8;j++)i=(i&1)?0xedb88320^(i>>>1):i>>>1;
  return i;
});
const u32=n=>new Uint8Array([n>>>24,n>>>16,n>>>8,n]);
function join(...items){
  const bytes=new Uint8Array(items.reduce((n,v)=>n+v.length,0));
  let offset=0;
  for(const v of items){bytes.set(v,offset);offset+=v.length;}
  return bytes;
}
function chunk(type,data=new Uint8Array()){
  const b=join(strToU8(type),data);
  let crc=-1;
  for(const v of b)crc=table[(crc^v)&255]^(crc>>>8);
  return join(u32(data.length),b,u32(~crc));
}
export function png(rgba,width,height){
  const stride=width*4,raw=new Uint8Array(height*(stride+1));
  for(let i=0;i<height;i++)raw.set(rgba.subarray(i*stride,(i+1)*stride),i*(stride+1)+1);
  return join(new Uint8Array([137,80,78,71,13,10,26,10]),
    chunk('IHDR',join(u32(width),u32(height),new Uint8Array([8,6,0,0,0]))),
    chunk('IDAT',zlibSync(raw)),chunk('IEND'));
}
export const texture=(light,level)=>png(pixels(light,level),size,size);
export const projections={
  entity:{parent:'entity_beam_additive',material,texture,uv_anim:{offset:[0,0],scale:[1,1]}},
  attachable:{parent:'entity_emissive_alpha_one_sided',material:heldMaterial,
    texture:(light,level)=>png(pixels(light,level,true),size,size)}
};

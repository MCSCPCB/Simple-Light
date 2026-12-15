import {Field,Vector} from './fields.js';
import {MAX_SAMPLES,roles} from '../model.js';
import {exportDialog} from './dialog.js';

const panel=(id,name,icon,slot,component)=>new Panel('simple_light_'+id,{
  name,icon,resizable:true,growable:true,condition:{modes:['simple_light']},
  default_position:{slot,float_position:[0,0],float_size:[300,470],height:470},component
});
export function panels(c){
  const data=()=>({s:c.state,limit:MAX_SAMPLES,roles});
  const computed={
    light(){return this.s.config.lights[this.s.selected];},
    hasBones(){return !!Object.keys(this.s.bones).length;}
  };
  const list=panel('list','光源','lightbulb','left_bar',{
    data,computed,
    methods:{
      select:(i,end)=>c.select(i,end),toggle:i=>c.toggle(i),
      add:type=>c.add(type),duplicate:()=>c.duplicate(),remove:()=>c.remove(),save:()=>exportDialog(c)
    },
    template:`<div class="sl-list">
      <div class="sl-bar">
        <div class="tool sl-add-point" title="添加点光源" @click="add('point')"><i class="material-icons">lightbulb</i></div>
        <div class="tool sl-add-line" title="添加线形光源" @click="add('line')"><i class="material-icons">linear_scale</i></div>
        <div class="tool sl-copy" title="复制光源" :class="{disabled:!light}" @click="light && duplicate()"><i class="material-icons">content_copy</i></div>
        <div class="tool sl-delete" title="删除光源" :class="{disabled:!light}" @click="light && remove()"><i class="material-icons">delete</i></div>
        <div class="tool sl-export" title="导出..." @click="save"><i class="material-icons">archive</i></div>
      </div>
      <label v-if="hasBones" class="sl-field sl-bind" title="新光源绑定的骨骼"><span>添加到</span><select-input :options="s.bones" :value="s.bind" @input="s.bind=$event"></select-input></label>
      <p v-if="!light" class="sl-note">{{hasBones?'选择骨骼后添加点光源或线形光源':'当前模型没有骨骼'}}</p>
      <ul v-else class="sl-tree">
        <li v-for="(l,i) in s.config.lights" :key="i">
          <div class="sl-row" :class="{selected:i===s.selected,off:!l.enabled}" :title="roles[l.type]" @click="select(i)">
            <i class="material-icons" :style="{color:l.color}">{{l.type==='point'?'lightbulb':'linear_scale'}}</i>
            <span>{{l.name}}</span>
            <i v-if="!s.bones[l.bone]" class="material-icons sl-warning" title="找不到绑定的骨骼">warning</i>
            <i class="material-icons sl-toggle" :title="l.enabled?'关闭光源，不参与预览和导出':'启用光源'" @click.stop="toggle(i)">{{l.enabled?'visibility':'visibility_off'}}</i>
          </div>
          <template v-if="i===s.selected && l.type==='line'">
            <div class="sl-row sl-endpoint" v-for="end in ['a','b']" :key="end" :class="{current:s.end===end}" @click="select(i,end)">
              <i class="material-icons">{{s.end===end?'radio_button_checked':'radio_button_unchecked'}}</i>{{end==='a'?'起点':'终点'}}
            </div>
          </template>
        </li>
      </ul>
    </div>`
  });
  const properties=panel('properties','光源属性','tune','right_bar',{
    data,computed,components:{'sl-field':Field,'sl-vector':Vector},
    methods:{
      set:(key,v)=>c.change(key,v),preview:(key,v)=>c.change(key,v,true),cancel:()=>c.refresh(),
      select:end=>c.select(c.state.selected,end),floor:()=>c.preview.update(),
      rename(e){const n=e.target.value.trim();if(n)this.set('name',n);else e.target.value=this.light.name;},
      hex(e){
        const color='#'+e.target.value.trim().replace(/^#/,'');
        if(/^#[0-9a-f]{6}$/i.test(color))this.set('color',color.toLowerCase());
        else {e.target.value=this.light.color;Blockbench.showQuickMessage('请输入六位色值，例如 #ff3020。');}
      }
    },
    template:`<div class="sl-properties">
      <template v-if="light">
        <label class="sl-field"><span>名称</span><input class="dark_bordered focusable_input sl-name" :value="light.name" @change="rename"></label>
        <label class="sl-field"><span>骨骼</span><select-input :options="s.bones" :value="light.bone" @input="set('bone',$event)"></select-input></label>
        <p class="sl-note sl-warning" v-if="!s.bones[light.bone]">找不到绑定的骨骼</p>
        <sl-vector v-for="k in (light.type==='line'?['a','b']:['a'])" :key="s.selected+'_'+k"
          :class="{'sl-current':light.type==='line' && s.end===k}" @mousedown.native="s.end!==k && select(k)"
          :label="light.type==='point'?'位置':k==='a'?'起点':'终点'" :value="light[k]" :step=".25"
          @preview="preview(k,$event)" @change="set(k,$event)" @cancel="cancel"></sl-vector>
        <section>
          <div class="sl-field"><span>颜色</span><div class="sl-color">
            <input type="color" title="选择颜色" :value="light.color" @input="preview('color',$event.target.value)" @change="set('color',$event.target.value)">
            <input class="dark_bordered focusable_input sl-hex" :value="light.color" @change="hex" spellcheck="false">
          </div></div>
          <sl-field label="亮度" :value="light.brightness" :min="0" :max="2" :step=".05" @preview="preview('brightness',$event)" @change="set('brightness',$event)" @cancel="cancel"></sl-field>
          <sl-field label="半径（格）" tip="单个采样点的光斑半径" :value="light.radius" :min=".25" :max="1" :step=".05" @preview="preview('radius',$event)" @change="set('radius',$event)" @cancel="cancel"></sl-field>
          <sl-field label="最大高度（格）" tip="光源离地越远，光斑越暗，达到这个高度时消失" :value="light.height" :min=".1" :max="5" :step=".1" @preview="preview('height',$event)" @change="set('height',$event)" @cancel="cancel"></sl-field>
          <sl-field v-if="light.type==='line'" label="采样点" tip="采样点越多，光斑衔接越平滑" :value="light.samples" :min="2" :max="limit" :step="1" @preview="preview('samples',$event)" @change="set('samples',$event)" @cancel="cancel"></sl-field>
        </section>
        <section>
          <label class="sl-check"><input type="checkbox" v-model="s.floor" @change="floor">预览地面</label>
          <sl-field v-if="s.floor" label="地面 Y" tip="预览地面在模型坐标系中的高度" :value="s.config.ground" :step=".5" @preview="preview('ground',$event)" @change="set('ground',$event)" @cancel="cancel"></sl-field>
        </section>
      </template>
    </div>`
  });
  return [list,properties];
}
export const styles=`
.sl-size {display:flex;justify-content:space-between;margin:8px 0 0;color:var(--color-subtle_text)}
#panel_simple_light_list, #panel_simple_light_properties {overflow-y:auto;overflow-x:hidden;min-height:0}
#panel_simple_light_list > .panel_vue_wrapper, #panel_simple_light_properties > .panel_vue_wrapper {flex:0 0 auto;overflow:visible}
.sl-bar,.sl-row,.sl-check,.sl-color,.sl-vector > div:last-child {display:flex;align-items:center;gap:5px}
.sl-bar {padding:2px 6px;gap:2px;border-bottom:1px solid var(--color-border)}
.sl-bar .tool {width:28px;height:28px;display:flex;align-items:center;justify-content:center;cursor:pointer;border-radius:3px}
.sl-bar .disabled {opacity:.4}
.sl-bar .tool:hover,.sl-row:hover {background:var(--color-button)}
.sl-bar .sl-export {margin-left:auto}
.sl-tree {list-style:none;padding:2px 0;margin:0}
.sl-row {padding:0 9px;height:28px;gap:7px;cursor:pointer}
.sl-row.selected {background:var(--color-selected)}
.sl-row.off {opacity:.6}
.sl-row span {flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sl-row .sl-toggle {font-size:17px;padding:3px}
.sl-endpoint {padding-left:34px;color:var(--color-subtle_text);height:25px}
.sl-endpoint i {font-size:14px}
.sl-endpoint.current {color:var(--color-accent)}
.sl-note {padding:7px 10px;margin:0;line-height:1.55;color:var(--color-subtle_text);white-space:normal}
.sl-warning {color:var(--color-warning)}
.sl-properties {padding:3px 10px 8px}
.sl-properties .sl-note {padding:5px 0}
.sl-properties section {border-top:1px solid var(--color-border);margin:10px 0 0;padding-top:6px}
.sl-check {cursor:pointer;min-height:24px}
.sl-field {display:grid;grid-template-columns:minmax(70px,42%) minmax(0,1fr);align-items:center;gap:6px;min-height:24px;margin:5px 0}
.sl-list .sl-bind {margin:6px 10px;grid-template-columns:auto minmax(0,1fr);gap:12px}
.sl-field .bb-select,.sl-field input {min-width:0;width:100%;height:24px;line-height:24px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sl-color input[type=color] {width:29px;flex:none;padding:0;border:0;cursor:pointer;background:transparent}
.sl-vector {margin:7px 0}
.sl-vector-label {margin-bottom:3px;color:var(--color-subtle_text);cursor:pointer}
.sl-current .sl-vector-label {color:var(--color-accent)}
.sl-number-input {display:flex;flex:1;min-width:0}
.sl-number-input .nslide_tool,.sl-number-input .nslide {width:100%;min-width:0;margin:0;height:24px;line-height:24px;text-align:center}
`;

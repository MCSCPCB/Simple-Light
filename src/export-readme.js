import {readFileSync} from 'node:fs';

const readme=readFileSync(new URL('../README.md',import.meta.url),'utf8');
const section=readme.split(/(?=^#{1,3} )/m).find(text=>/^### 资源包片段\r?\n/.test(text));
if(!section)throw Error('README.md 中缺少“资源包片段”一节。');
export default section.trimEnd()+'\n';

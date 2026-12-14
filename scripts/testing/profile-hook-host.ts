// Minimal hook scheduler for the profile editor's render/effect regression tests.
// It executes the actual component and its event handlers without a browser or DOM.
let current:HookHost|null=null;
export class HookHost{
 cells:any[]=[];effects:{index:number,run:()=>unknown,deps:unknown[]|undefined}[]=[];cursor=0;dirty=false;tree:any;props:any;
 constructor(public component:(props:any)=>any,props:any){this.props=props;this.render(props)}
 render(props=this.props){this.props=props;let count=0;do{if(++count>40)throw Error('Profile editor render/effect loop');this.dirty=false;this.cursor=0;this.effects=[];current=this;try{this.tree=this.component(this.props)}finally{current=null}for(const effect of this.effects){const prior=this.cells[effect.index];prior?.cleanup?.();this.cells[effect.index]={deps:effect.deps,cleanup:effect.run()}}}while(this.dirty);return this.tree}
}
export function useState(initial:any){const host=current!,index=host.cursor++;if(!host.cells[index])host.cells[index]={value:typeof initial==='function'?initial():initial};return [host.cells[index].value,(next:any)=>{const value=typeof next==='function'?next(host.cells[index].value):next;if(!Object.is(value,host.cells[index].value)){host.cells[index].value=value;host.dirty=true}}]}
export function useRef(initial:any){const host=current!,index=host.cursor++;return host.cells[index]??(host.cells[index]={current:initial})}
export function useEffect(run:()=>unknown,deps?:unknown[]){const host=current!,index=host.cursor++,prior=host.cells[index];if(!prior||!deps||deps.some((value,i)=>!Object.is(value,prior.deps?.[i])))host.effects.push({index,run,deps})}
export function useMemo(factory:()=>any,deps?:unknown[]){const host=current!,index=host.cursor++,prior=host.cells[index];if(!prior||!deps||deps.some((value,i)=>!Object.is(value,prior.deps?.[i])))host.cells[index]={value:factory(),deps};return host.cells[index].value}

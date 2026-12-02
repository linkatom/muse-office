import {actionNames,briefSteps,composeActions,people,taskOrigin} from '../src/three/officeActions.js';

export function installActionEditor(el){
  const rows=briefSteps().slice(0,-1);
  function select(label,choices,value,change){
    const node=document.createElement('select');node.ariaLabel=label;
    for(const [key,name] of choices)node.add(new Option(name,key));
    node.value=value;node.onchange=()=>change(node.value);return node;
  }
  function render(){
    let holder=el('desk-recipient').value;
    el('desk-action-rows').replaceChildren(...rows.map((row,i)=>{
      const box=document.createElement('fieldset'),from=holder;
      const legend=document.createElement('legend');legend.textContent=(i+1)+' · '+people[row.actor??from];box.append(legend);
      box.append(select('动作',['delegate','work','handoff','report'].map(k=>[k,actionNames[k]]),row.kind,kind=>{
        rows[i]={kind,text:actionNames[kind]};
        if(['delegate','handoff'].includes(kind))rows[i].to=from==='green'?'gray':'green';
        render();
      }));
      if(row.kind==='report'){
        box.append(select('汇报人',[['','当前经办人'],...['blue','green','gray'].map(k=>[k,people[k]])],row.actor??'',actor=>{
          row.actor=actor||undefined;row.to=undefined;render();
        }));
        const sender=row.actor??from;
        const targets=[['','默认 → '+people[sender==='blue'?'owner':'blue']],['owner','我']];
        if(sender!=='blue')targets.push(['blue','指挥']);
        box.append(select('汇报给',targets,row.to??'',to=>{row.to=to||undefined;}));
      }
      if(['delegate','handoff'].includes(row.kind)){
        box.append(select('接收人',['green','gray','blue'].map(k=>[k,people[k]]),row.to,to=>{row.to=to;render();}));
        holder=row.to;
      }
      const line=document.createElement('input');line.value=row.text;line.maxLength=300;line.required=true;line.ariaLabel='动作内容';
      line.oninput=()=>{row.text=line.value;};box.append(line);
      for(const [title,offset] of [['上移',-1],['下移',1],['删除',0]]){
        const b=document.createElement('button');b.type='button';b.textContent=title;b.disabled=i+offset<0||i+offset>=rows.length;
        b.onclick=()=>{rows.splice(i,1);if(offset)rows.splice(i+offset,0,row);render();};box.append(b);
      }
      return box;
    }));
  }
  el('desk-add').onclick=()=>{rows.push({kind:'work',text:'处理工作资料'});render();};
  el('desk-recipient').onchange=()=>{
    const r=el('desk-recipient').value;
    const first=rows[0];
    if(first?.kind==='delegate'&&r!=='blue'){
      if(first.to===r){first.kind='work';delete first.to;}
      else first.kind='handoff';
    }
    el('desk-submit').textContent='提交给'+(r==='blue'?'指挥':people[r]);render();
  };
  el('desk-source').onchange=()=>{
    const marked=el('desk-source').value!=='owner';
    el('desk-url-row').hidden=!marked;el('desk-url').required=marked;
  };
  el('desk-kind').onchange=()=>{
    const brief=el('desk-kind').value==='brief';
    el('desk-composer').hidden=!brief;el('desk-upload-row').hidden=brief;
    el('desk-submit').textContent='提交给'+(brief && el('desk-recipient').value!=='blue'?people[el('desk-recipient').value]:'指挥');
    el('desk-action-rows').querySelectorAll('input').forEach(n=>n.required=brief);
    const title=el('desk-title'),goal=el('desk-goal');
    if(['资料整理','工作室的一天'].includes(title.value))title.value=brief?'资料整理':'工作室的一天';
    if(['整理资料，汇报处理结果。','交付分镜表和参考图。'].includes(goal.value))goal.value=brief?'整理资料，汇报处理结果。':'交付分镜表和参考图。';
  };
  render();
  return ()=>{
    const actor=el('desk-source').value,kind=el('desk-kind').value;
    const source=taskOrigin(actor==='owner'?undefined:{kind:'bookmark',actor,url:el('desk-url').value});
    if(kind==='storyboard')return {kind,source};
    const steps=[...rows,{kind:'finish',text:'任务已结办'}];
    const recipient=el('desk-recipient').value;
    composeActions(source,steps,recipient);
    return {kind,source,steps,recipient};
  };
}

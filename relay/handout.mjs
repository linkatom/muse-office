import { writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import guide from './guide.cjs';
export function writeHandout(folder, port, keys, onlineOrigin) {
  const base=onlineOrigin ? new URL('/office/relay/',onlineOrigin).href : 'http://127.0.0.1:'+port+'/scenes/muse-daily.html';
  const entry=role=>base+(onlineOrigin?'?seat='+role+'&invite=':'?relaySeat='+role+'#key=')+keys[role];
  const escape=s=>s.replaceAll('&','&amp;');
  const ownerLabel=onlineOrigin?'打开我的线上看板':'以本人席位打开工作室全景';
  const handoutNote=onlineOrigin?'把每段提示词发给对应的 Muse。专属链接直接进入该席位的线上工作台。':'把对应席位的提示词发给每个 Muse。连接本机后，从全景右栏进入看板。';
  const cards=guide.seats.map(s=>{
    const name=guide.names[s];
    const {summary,steps}=guide.guides[s];
    const intro=onlineOrigin
      ? '打开下面的线上专属链接。如果出现腾讯云「页面访问提示」，倒计时结束后点「确定访问」。打开工作台后看页首是否显示「当前席位 · '+name+'」。'
      : '用能访问这台电脑的浏览器打开下面的工作室全景。查看右侧「协作看板」是否显示'+name+'席位，点「打开协作看板」，再点「刷新看板」。回到全景后，可以用右侧「网站快捷入口」打开常用站点。开始任务时请按需求卡或任务卡指定的网页操作。';
    const prompt='你是 Muse 工作室的'+name+'。'+intro+'\n'+entry(s)+'\n\n'+steps.map((step,i)=>(i+1)+'. '+step).join('\n')+'\n\n'+guide.common+'\n首次在对话中回复看到的席位、需求版本和操作结果。';
    return '<article><h2>'+name+'</h2><p>'+summary+'</p><details><summary>查看完整提示词</summary><textarea aria-label="'+name+'提示词" readonly>'+escape(prompt)+'</textarea></details><p><button type="button">复制提示词和席位链接</button>　<a href="'+escape(entry(s))+'">打开'+name+'席位</a></p><p class="receipt" role="status"></p></article>';
  }).join('');
  const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Muse 本机席位入口与提示词</title>
  <style>
  *{box-sizing:border-box}body{max-width:880px;margin:42px auto;padding:0 18px;font:16px/1.6 "DM Sans","Microsoft YaHei UI",sans-serif;color:#263c34;background:#f4f1e8}
  header{padding:22px 24px;border-radius:12px;background:#fcfbf5;border:1px solid #c8cec1}h1,h2,p{margin:0 0 9px}
  article{background:#fffdf6;border:1px solid #d2d7c9;border-radius:12px;padding:17px 20px;margin:14px 0}
  a,summary{color:#375e4a;text-underline-offset:3px}summary{cursor:pointer}textarea{margin:8px 0;width:100%;min-height:270px;font:inherit;padding:10px;background:#fcfbf5;border:1px solid #bcc8b7;border-radius:6px}
  button{border:1px solid #375e4a;border-radius:7px;background:#375e4a;color:white;font:inherit;padding:6px 12px;cursor:pointer}details{margin-bottom:10px}.receipt:empty{display:none}
  :is(a,button,summary,textarea):focus-visible{outline:3px solid #be8741;outline-offset:2px}
  </style>
  <header><h1>${onlineOrigin?'线上':''}席位入口与提示词</h1><p><a href="${escape(entry('owner'))}">${ownerLabel}</a></p><p>${handoutNote}</p></header>${cards}
  <script>for(const b of document.querySelectorAll("button"))b.onclick=async()=>{const card=b.closest("article"),t=card.querySelector("textarea"),status=card.querySelector(".receipt");try{await navigator.clipboard.writeText(t.value);status.textContent="已复制本席位提示词和链接";}catch{card.querySelector("details").open=true;t.focus();t.select();status.textContent="已选中，可按 Ctrl+C 复制";}}</script></html>`;
  const target=join(folder,(onlineOrigin?'线上':'')+'席位入口与提示词'+(port===3789?'':'-'+port)+'.html');
  const tmp=target+'.'+randomUUID()+'.tmp';
  writeFileSync(tmp,html,{mode:0o600}); renameSync(tmp,target);
  return target;
}

import { BrowserTasks } from './daily_browser_tasks.js';

const query=new URLSearchParams(location.search);
const store=new BrowserTasks();
store.run(s=>s.draft(query.get('task'),Number(query.get('version')))).then(html=>{
  const draft=new DOMParser().parseFromString(html,'text/html');
  document.title=draft.title;
  document.head.append(draft.querySelector('style'));
  document.body.replaceChildren(draft.querySelector('main'));
}).catch(e=>{document.getElementById('status').textContent=e.message;});

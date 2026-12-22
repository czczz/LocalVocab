'use strict';
(async()=>{try{const s=await PV.getState();document.getElementById('total').textContent=s.words.length;document.getElementById('due').textContent=PV.dueWords(s).length;document.getElementById('today').textContent=s.activity[PV.dateKey()]?.reviews||0;}catch(e){document.getElementById('status').textContent=e.message;}})();
document.querySelectorAll('[data-page]').forEach(button=>button.addEventListener('click',()=>{chrome.runtime.sendMessage({type:'openDashboard',hash:button.dataset.page});window.close();}));

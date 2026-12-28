// Keep the same navigation, vocabulary and emblem as the workbench. Links
// re-enter the existing routes: there is no second task or workspace store.
const menu=[
 ['overview','任务','M8 5H5a1.5 1.5 0 0 0-1.5 1.5v13A1.5 1.5 0 0 0 5 21h14a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 19 5h-3 M8 3h8v4H8z M7 12h2m3 0h5M7 16h2m3 0h5'],
 ['inspiration/discover','灵感库','M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M15.7 8.3l-2.4 5-5 2.4 2.4-5z'],
 ['works','我的作品','M3 7V5a1 1 0 0 1 1-1h6l2 3h8a1 1 0 0 1 1 1v11H3z M3 10h18'],
 ['employees','数字员工','M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M3 21v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2 M17 4a4 4 0 0 1 0 7.6 M19 15a4 4 0 0 1 2 4'],
 ['flows','任务流','M3 3h6v5H3z M14 9.5h7v5h-7z M3 16h6v5H3z M9 5.5h2.5v13H9 M11.5 12H14'],
 ['knowledge','知识库','M3 4.7c3.8-.9 6.5-.5 9 1.3 2.5-1.8 5.2-2.2 9-1.3v13.8c-3.8-.9-6.5-.5-9 1.5-2.5-2-5.2-2.4-9-1.5z M12 6v13'],
 ['ai-config/skills','AI基础能力配置','M9 15l6-6 M10 7l2-2a5 5 0 1 1 7 7l-2 2 M14 17l-2 2a5 5 0 1 1-7-7l2-2'],
 ['tasks','执行明细','M8 6h13 M8 12h9 M8 18h13 M3.8 5a1 1 0 1 0 0 2a1 1 0 1 0 0-2 M3.8 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2 M3.8 17a1 1 0 1 0 0 2a1 1 0 1 0 0-2'],
 ['operations','运营工作台','M3 3h7v9H3z M14 3h7v5h-7z M3 16h7v5H3z M14 12h7v9h-7z']
];
export function shellPage(html,original){
 const logo=original.match(/<a class="brand" [^\n]*?<\/a>/)[0].replace('href="#','href="/#');
 const rail=`<aside class="rail">${logo}<nav aria-label="工作台导航">${menu.map(([path,name,icon],i)=>`${i===7?'<hr>':''}<a href="/#${path}" data-rail="${path}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>${name}</a>`).join('')}</nav>
 <div class="recent"><h3>最近制作</h3><div id="recents"></div></div>
 <a class="home" href="/#overview"><b>索菲亚全屋定制</b><small>返回协作工作台 ↗</small></a></aside>`;
 return html.replace('<header>',rail+'<header>');
}

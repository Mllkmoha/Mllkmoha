// Generate a personal GitHub README and light/dark SVG cards from local profile data.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(resolve(root, 'profile/config.json'), 'utf8'));
const data = JSON.parse(await readFile(resolve(root, 'profile/data/github.json'), 'utf8'));
const out = resolve(root, 'profile/cards');
await mkdir(out, { recursive: true });
const themes = {
  light: { bg:'#FFF8F7', panel:'#FFFFFF', border:'#F0D9D8', text:'#291217', muted:'#80656B', soft:'#FBEAEC', accent:'#D92D48', accent2:'#EA765F', levels:['#F8E6E7','#F4C1C5','#EB8793','#D92D48','#8F1830'] },
  dark: { bg:'#0D090B', panel:'#170D11', border:'#382027', text:'#FFF0F1', muted:'#B59BA1', soft:'#26141A', accent:'#FF405D', accent2:'#F18A6D', levels:['#25141A','#571B2A','#95243B','#D92D48','#FF647A'] }
};
const e = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const n = v => Number(v ?? 0).toLocaleString('en-US');
const short = v => String(v).length > 28 ? `${String(v).slice(0,25)}…` : String(v);
const wrap = (value, max = 70) => { const lines = ['']; for (const word of String(value).split(/\s+/)) { const i = lines.length - 1; if ((lines[i] + ' ' + word).trim().length > max) lines.push(word); else lines[i] = (lines[i] + ' ' + word).trim(); } return lines; };
const tx = (x,y,s,size=14,fill='text',weight=400,extra='') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" ${extra}>${e(s)}</text>`;
const box = (x,y,w,h,r,fill,stroke='none') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`;
function heading(t,label,cmd='') { return `${box(34,24,9,9,3,t.accent)}${tx(53,34,label,14,'muted',700)}${tx(65+label.length*9,34,cmd,12,'muted')}`; }
async function card(name,title,w,h,draw,animate=false) {
  for (const theme of ['light','dark']) {
    const t=themes[theme];
    const body=draw(t,theme).replaceAll('fill="text"',`fill="${t.text}"`).replaceAll('fill="muted"',`fill="${t.muted}"`).replaceAll('fill="accent"',`fill="${t.accent}"`);
    const motion=animate?'<style>@keyframes pulse{0%,100%{opacity:.3}50%{opacity:1}}.pulse{animation:pulse 2.8s ease-in-out infinite}@media(prefers-reduced-motion:reduce){*{animation:none!important}}</style>':'';
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${e(title)}"><title>${e(title)}</title>${motion}<defs><linearGradient id="accent"><stop stop-color="${t.accent}"/><stop offset="1" stop-color="${t.accent2}"/></linearGradient></defs>${box(0,0,w,h,16,t.bg,t.border)}${body}</svg>\n`;
    await writeFile(resolve(out,`${name}-${theme}.svg`),svg);
  }
}
await card('header',`${config.name} — ${config.role}`,1200,205,t=>`${box(26,20,1148,165,13,t.panel,t.border)}<circle cx="62" cy="53" r="6" fill="#F87171"/><circle cx="84" cy="53" r="6" fill="#FBBF24"/><circle cx="106" cy="53" r="6" fill="#34D399"/>${tx(135,58,'~/profile',12,'muted')}${tx(58,110,'MOHAMED RAFIK MELLOUK',34,'text',700,'letter-spacing=".6"')}${tx(60,140,config.role,16,'accent',700)}${tx(60,167,`${config.location}  /  OPEN TO REMOTE COLLABORATION`,11,'muted',400,'letter-spacing="1.2"')}${box(930,75,198,70,10,t.soft,t.border)}${tx(950,100,'STATUS',10,'muted',700,'letter-spacing="1.5"')}${tx(950,125,'BUILDING & SHIPPING',14,'text',700)}<circle class="pulse" cx="1102" cy="94" r="5" fill="${t.accent2}"/>`,true);
await card('about','About Mohamed',1200,264,t=>`${heading(t,'ABOUT','git log --oneline --profile')}${box(28,52,1144,190,12,t.panel,t.border)}${tx(52,84,config.intro,14)}${config.about.map((item,i)=>`<circle cx="58" cy="${119+i*30}" r="4" fill="${t.accent}"/>${tx(76,124+i*30,item.message,14)}${tx(1120,124+i*30,item.tag,10,'muted',700,'text-anchor="end" letter-spacing="1"')}`).join('')}`);
await card('stack','Technology stack',1200,180,t=>`${heading(t,'STACK','tools --used-in-projects')}${box(28,52,1144,108,12,t.panel,t.border)}${config.stack.map((s,i)=>{const x=48+(i%7)*158,y=71+Math.floor(i/7)*43;return `${box(x,y,142,31,7,t.soft,t.border)}${tx(x+71,y+21,s,12,'text',700,'text-anchor="middle"')}`}).join('')}`);
await card('stats','GitHub statistics',584,230,t=>`${heading(t,'STATS','github --overview')}${[['COMMITS / 12 MO',data.stats.commits],['PULL REQUESTS',data.stats.pullRequests],['PUBLIC REPOS',data.stats.repositories],['STARS EARNED',data.stats.stars],['ISSUES OPENED',data.stats.issues],['FOLLOWERS',data.stats.followers]].map(([label,value],i)=>{const x=28+(i%2)*266,y=55+Math.floor(i/2)*53;return `${box(x,y,250,43,8,t.panel,t.border)}${tx(x+13,y+15,label,9,'muted',700)}${tx(x+13,y+35,n(value),17,'text',700)}`}).join('')}${tx(30,222,'Live GitHub data · refreshed automatically',9,'muted')}`);
await card('languages','Programming languages',584,230,t=>{const langs=Object.entries(data.languages??{}).sort((a,b)=>b[1]-a[1]).slice(0,6),total=langs.reduce((s,x)=>s+x[1],0)||1;return `${heading(t,'LANGUAGES','ranked by source bytes')}${langs.map(([name,bytes],i)=>{const y=63+i*26,pct=100*bytes/total;return `${tx(30,y+10,name,11,'text',700)}${box(150,y,330,10,5,t.soft)}${box(150,y,Math.max(4,330*pct/100),10,5,'url(#accent)')}${tx(548,y+10,`${pct.toFixed(1)}%`,10,'muted',400,'text-anchor="end"')}`}).join('')}${tx(30,222,`Measured across ${n(data.languageRepositoryCount)} public repositories`,9,'muted')}`;});
await card('streak','Contribution activity',1200,180,t=>{const days=(data.calendar?.days??[]).slice(-371),max=Math.max(1,...days.map(x=>x[1]));return `${heading(t,'CONTRIBUTIONS','last 12 months')}${days.map(([date,count],i)=>{const x=34+Math.floor(i/7)*13,y=61+(i%7)*13,level=count?Math.min(4,Math.ceil(count/max*4)):0;return `<rect x="${x}" y="${y}" width="10" height="10" rx="3" fill="${t.levels[level]}" data-date="${e(date)}"/>`}).join('')}${tx(930,91,n(data.stats.contributions),34,'text',700)}${tx(932,114,'TOTAL CONTRIBUTIONS',11,'muted',700)}${tx(932,146,`${n(data.stats.commits)} public commits`,13,'accent',700)}${tx(932,166,`${n(data.stats.privateContributions)} private contributions`,11,'muted')}`;});
await card('projects','Selected projects',1200,78,t=>`${heading(t,'PROJECTS','selected work')}${tx(34,67,'Products, personal projects and open-source contributions.',13,'muted')}`);
for(let i=0;i<config.projects.length;i++){const p=config.projects[i];await card(`project-${i+1}`,p.name,584,160,t=>{const lines=wrap(p.description,72);return `${box(20,14,544,132,12,t.panel,t.border)}${box(38,32,34,34,8,t.soft,t.border)}${tx(55,55,String(i+1).padStart(2,'0'),12,'accent',700,'text-anchor="middle"')}${tx(88,52,p.name,17,'text',700)}${tx(88,74,short(p.repo),10,'muted')}${tx(38,101,lines[0]??'',11)}${tx(38,119,lines[1]??'',11)}${tx(38,138,p.tags.join('  ·  '),9,'accent',700)}`;});}
for(let i=0;i<config.links.length;i++){const l=config.links[i];await card(`link-${i+1}`,l.label,380,88,t=>`${box(12,10,356,68,10,t.panel,t.border)}${box(26,27,34,34,8,t.soft,t.border)}${tx(43,49,l.kind==='linkedin'?'in':l.kind==='github'?'</>':'↗',12,'accent',700,'text-anchor="middle"')}${tx(74,38,l.label.toUpperCase(),10,'muted',700)}${tx(74,58,short(l.handle),12,'text',700)}`);}
await card('footer','Profile footer',1200,82,t=>`${box(28,11,1144,60,11,t.panel,t.border)}${tx(52,47,'git push origin main',13,'accent',700)}${tx(254,47,'—',13,'muted')}${tx(280,47,'Everything up-to-date.',13,'text')}${tx(1148,47,'Mllkmoha  /  2026',10,'muted',400,'text-anchor="end"')}`);
const pair=n=>`<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" width="100%" alt="${e(n.replaceAll('-',' '))}"></picture>`;
const half=n=>`<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" width="49%" alt="${e(n)}"></picture>`;
const third=n=>`<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${n}-dark.svg"><img src="profile/cards/${n}-light.svg" width="32%" alt="${e(n)}"></picture>`;
let readme=`<!-- Generated by profile/render.mjs. Edit profile/config.json, then push to regenerate. -->\n<div align="center">\n\n${pair('header')}\n\n${pair('about')}\n\n${pair('stack')}\n\n${half('stats')} ${half('languages')}\n\n${pair('streak')}\n\n${pair('projects')}\n`;
for(let i=0;i<config.projects.length;i+=2){const first=config.projects[i],second=config.projects[i+1];readme+=`<a href="${e(first.url)}">${half(`project-${i+1}`)}</a>${second?` <a href="${e(second.url)}">${half(`project-${i+2}`)}</a>`:''}\n\n`;}
readme+=`${config.links.map((link,i)=>`<a href="${e(link.url)}">${third(`link-${i+1}`)}</a>`).join(' ')}\n\n${pair('footer')}\n\n</div>\n`;
await writeFile(resolve(root,'README.md'),readme);
console.log(`Rendered ${8+config.projects.length+config.links.length} card pairs and README.md`);

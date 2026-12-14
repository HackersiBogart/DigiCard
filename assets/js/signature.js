/* Customer configuration: replace profile/contact, themes, and project entries below. */
const signatureProfile={name:'Alex Morgan',profession:'Photographer & Filmmaker',email:'hello@alexmorgan.studio',phone:'',theme:'cinematic',projects:[
 {title:'The Quiet Between',category:'portrait',label:'Portraits · 2025',alt:'Portrait in soft evening light',image:'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=1100&q=85'},
 {title:'A softer kind of wild',category:'editorial',label:'Editorial · 2024',alt:'Model in a flowing dress in an open field',image:'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=1000&q=85'},
 {title:'Saltwater / Still',category:'film',label:'Film still · 2024',alt:'Ocean waves at dusk',image:'https://images.unsplash.com/photo-1500375592092-40eb2168fd21?auto=format&fit=crop&w=1200&q=85'},
 {title:'Sunday in bloom',category:'portrait',label:'Portraits · 2024',alt:'Woman among flowers',image:'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?auto=format&fit=crop&w=1000&q=85'},
 {title:'The long way home',category:'editorial',label:'Editorial · 2023',alt:'Mountain road at golden hour',image:'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=1100&q=85'},
 {title:'Blue hour, west',category:'film',label:'Film still · 2023',alt:'Blue twilight over the sea',image:'https://images.unsplash.com/photo-1518837695005-2083093ee35b?auto=format&fit=crop&w=1000&q=85'}
]};
document.querySelector('.signature').dataset.theme=signatureProfile.theme;
// Keep the optional video section out of the published experience until a real reel is configured.
if(!signatureProfile.showreelUrl)document.querySelector('#reel').hidden=true;
const gallery=document.querySelector('#gallery'),dialog=document.querySelector('.lightbox');let active=0;
function render(filter='all'){gallery.replaceChildren();signatureProfile.projects.forEach((p,i)=>{if(filter!=='all'&&p.category!==filter)return;const b=document.createElement('button');b.className='work';b.type='button';b.setAttribute('aria-label',`View ${p.title}`);b.innerHTML=`<img loading="lazy" src="${p.image}" alt="${p.alt}"><span class="work-title">${p.title}</span><span class="work-meta">${p.label}</span>`;b.onclick=()=>{active=i;showProject()};gallery.append(b)})}
function showProject(){const p=signatureProfile.projects[active];dialog.querySelector('img').src=p.image;dialog.querySelector('img').alt=p.alt;dialog.querySelector('figcaption').textContent=p.title+' · '+p.label;dialog.showModal()}
function move(n){active=(active+n+signatureProfile.projects.length)%signatureProfile.projects.length;showProject()}
render();document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{document.querySelector('.filter.active').classList.remove('active');b.classList.add('active');render(b.dataset.filter)});
document.querySelector('.lightbox-close').onclick=()=>dialog.close();document.querySelector('.lightbox-prev').onclick=()=>move(-1);document.querySelector('.lightbox-next').onclick=()=>move(1);dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});dialog.addEventListener('keydown',e=>{if(e.key==='ArrowLeft')move(-1);if(e.key==='ArrowRight')move(1)});
document.querySelector('#year').textContent=new Date().getFullYear();
document.querySelector('#save-contact').onclick=()=>{const vcard=['BEGIN:VCARD','VERSION:3.0',`FN:${signatureProfile.name}`,`TITLE:${signatureProfile.profession}`,`EMAIL:${signatureProfile.email}`,...(signatureProfile.phone?[`TEL:${signatureProfile.phone}`]:[]),'END:VCARD'].join('\r\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([vcard],{type:'text/vcard'}));a.download='alex-morgan.vcf';a.click();URL.revokeObjectURL(a.href)};
document.querySelector('#share-profile').onclick=async()=>{try{if(navigator.share)await navigator.share({title:document.title,url:location.href});else{await navigator.clipboard.writeText(location.href);alert('Profile link copied.')}}catch(e){if(e.name!=='AbortError')alert('Unable to share this profile.')}};
const menu=document.querySelector('.menu-toggle'),nav=document.querySelector('.sig-nav nav');menu.onclick=()=>{const open=nav.classList.toggle('open');menu.setAttribute('aria-expanded',open)};nav.querySelectorAll('a').forEach(a=>a.onclick=()=>nav.classList.remove('open'));

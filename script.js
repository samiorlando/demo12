// 🎚️ ANALIZADOR DE AUDIO
function initAnalyzer(){
    const container = document.getElementById('analyzer');
    const barCount = 60;
    for(let i=0; i<barCount; i++){
        const bar = document.createElement('div');
        bar.className = 'analyzer-bar';
        container.appendChild(bar);
    }
}
initAnalyzer();

let audioContext, analyser, dataArray, sourceConnected = false;
const bars = document.querySelectorAll('.analyzer-bar');
const playerWrapper = document.getElementById('playerWrapper');
const audioEl = document.getElementById('radio');

function initWebAudio(){
    if(sourceConnected) return;
    try {
        if(!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
        if(audioContext.state === 'suspended') audioContext.resume();
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 128;
        dataArray = new Uint8Array(analyser.frequencyBinCount);
        const source = audioContext.createMediaElementSource(audioEl);
        source.connect(analyser);
        analyser.connect(audioContext.destination);
        sourceConnected = true;
    } catch(e) {
        console.warn("Web Audio API:", e);
        playerWrapper.classList.add('css-fallback');
    }
}

function updateVisualizer(){
    if(!sourceConnected || !analyser){ requestAnimationFrame(updateVisualizer); return; }
    requestAnimationFrame(updateVisualizer);
    analyser.getByteFrequencyData(dataArray);
    const step = Math.floor(dataArray.length / bars.length);
    for(let i=0; i<bars.length; i++){
        const val = dataArray[i * step];
        bars[i].style.height = `${Math.max(3, (val/255)*95)}%`;
        bars[i].style.opacity = 0.25 + (val/255)*0.75;
    }
}

// Scroll & Nav
const observer=new IntersectionObserver(e=>{e.forEach(x=>{if(x.isIntersecting)x.target.classList.add('visible')})},{threshold:0.1});document.querySelectorAll('section').forEach(s=>observer.observe(s));
window.addEventListener('scroll',()=>{const secs=document.querySelectorAll('section'),links=document.querySelectorAll('.nav-links a');let cur='';secs.forEach(sec=>{if(scrollY>=sec.offsetTop-150)cur=sec.getAttribute('id')});links.forEach(l=>{l.classList.toggle('active',l.getAttribute('href')===`#${cur}`)})});


function switchTab(id,btn){document.querySelectorAll('.tab-content').forEach(c=>c.style.display='none');document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));document.getElementById(id).style.display='block';btn.classList.add('active')}

const btnInicio = document.querySelector('#inicio .btn.play');
const btnFloat = document.querySelector('.play-btn-p');

function togglePlay() { 
    if (!audioEl) return; 
    initWebAudio();
    if (audioEl.paused) {
        audioEl.play().catch(e => console.log("Error:", e));
        playerWrapper.classList.add('playing');
        if(sourceConnected) updateVisualizer();
    } else {
        audioEl.pause();
        playerWrapper.classList.remove('playing');
    }
}
function syncUI() {
    const isPlaying = !audioEl.paused;
    const icon = isPlaying ? '⏸' : '▶';
    if(btnInicio) btnInicio.innerHTML = `${icon} ${isPlaying ? 'PAUSAR' : 'REPRODUCIR'}`;
    if(btnFloat) btnFloat.innerHTML = icon;
    if(isPlaying && sourceConnected) updateVisualizer();
}
audioEl.addEventListener('play', syncUI); 
audioEl.addEventListener('pause', syncUI);
audioEl.addEventListener('waiting', () => { if(btnInicio) btnInicio.innerHTML = '⏳ Cargando...'; });
audioEl.addEventListener('playing', syncUI);

let isMuted = false;
function toggleMute() { audioEl.muted = !audioEl.muted; isMuted = audioEl.muted; document.querySelector('.volume-icon').innerHTML = isMuted ? '🔇' : '🔊'; }

// 📰 NOTICIAS
const NEWS_CACHE_KEY = 'radio_news_v6';
const feedUrls = [
    'https://peru21.pe/feed/',
    'https://rpp.pe/feed/rss/noticias',
    'https://elcomercio.pe/feed/'
];

function renderNews(data, container) {
    container.innerHTML = '';
    if (!data || data.length === 0) {
        container.innerHTML = '<div class="loading-news">📭 No hay noticias disponibles</div>';
        return;
    }
    data.forEach(news => {
        const card = document.createElement('a');
        card.className = 'card';
        card.href = news.link;
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
        card.innerHTML = `
            <div class="card-img">
                ${news.img ? `<img src="${news.img}" alt="${news.title}" loading="lazy" onerror="this.style.display='none';this.parentElement.querySelector('.placeholder').style.display='block'">` : ''}
                <span class="placeholder" style="display:${news.img ? 'none' : 'block'}">📰</span>
            </div>
            <div class="card-body">
                <span class="card-tag">${news.source || 'Noticias'}</span>
                <h3 class="card-title">${news.title}</h3>
                <p class="card-desc">${news.desc}</p>
                <div class="card-meta">📅 ${news.date}</div>
                <span class="card-link">Leer más →</span>
            </div>`;
        container.appendChild(card);
    });
}

async function fetchWithFallback(url, timeout = 5000) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    try {
        const response = await fetch(url, { signal: controller.signal });
        clearTimeout(id);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return await response.text();
    } catch (e) {
        clearTimeout(id);
        throw e;
    }
}

async function loadNews() {
    const container = document.getElementById('news-container');
    const cached = localStorage.getItem(NEWS_CACHE_KEY);
    
    if (cached) {
        try {
            const { data, time } = JSON.parse(cached);
            if (data && Date.now() - time < 60 * 60 * 1000) {
                renderNews(data, container);
                fetchNewsInBackground(container);
                return;
            }
        } catch(e) { localStorage.removeItem(NEWS_CACHE_KEY); }
    }
    container.innerHTML = '<div class="loading-news">🔄 Cargando noticias...</div>';
    await fetchNewsInBackground(container);
}

async function fetchNewsInBackground(container) {
    const proxies = [
        'https://api.codetabs.com/v1/proxy?quest=',
        'https://api.allorigins.win/raw?url=', 
        'https://corsproxy.io/?'
    ];
    try {
        let xmlText = null;
        let activeSource = '';
        
        for (const url of feedUrls) {
            try {
                const proxyPromises = proxies.map(proxy => 
                    fetchWithFallback(proxy + encodeURIComponent(url), 8000)
                    .then(res => {
                        if (res && (res.includes('<rss') || res.includes('<feed'))) return res;
                        throw new Error('Invalid format');
                    })
                );
                xmlText = await Promise.any(proxyPromises);
                activeSource = url;
                break;
            } catch (e) {
                continue;
            }
        }

        if (!activeSource) throw new Error('Todas las fuentes y proxies fallaron');

        const parser = new DOMParser();
        const xml = parser.parseFromString(xmlText, 'text/xml');
        if (xml.querySelector('parsererror') || !xml.querySelector('item')) throw new Error('Feed inválido');

        const items = Array.from(xml.querySelectorAll('item')).slice(0, 6);
        const newsData = items.map(it => {
            const title = it.querySelector('title')?.textContent?.trim() || 'Sin título';
            const link = it.querySelector('link')?.textContent?.trim() || '#';
            const descEl = it.querySelector('description');
            let descRaw = descEl ? descEl.textContent : '';
            const tmp = document.createElement('div');
            tmp.innerHTML = descRaw;
            const cleanDesc = tmp.textContent?.substring(0, 120).trim() + '...' || 'Sin descripción';
            const dateRaw = it.querySelector('pubDate')?.textContent || '';
            const d = dateRaw ? new Date(dateRaw) : null;
            const fDate = d ? d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Reciente';
            
            let img = it.querySelector('media\\:content')?.getAttribute('url') || 
                      it.querySelector('enclosure')?.getAttribute('url') || 
                      it.querySelector('image')?.textContent?.trim() || '';
                      
            if (!img && descRaw) {
                const m = descRaw.match(/https?:\/\/[^\s<>"]+\.(?:jpg|jpeg|png|gif|webp)/i);
                if (m) img = m[0];
            }
            
            let sourceName = 'Noticias';
            if (activeSource.includes('peru21.pe')) sourceName = 'Perú21';
            if (activeSource.includes('rpp.pe')) sourceName = 'RPP';
            if (activeSource.includes('elcomercio.pe')) sourceName = 'El Comercio';

            return { title, link, img, desc: cleanDesc, date: fDate, source: sourceName };
        }).filter(n => n.title !== 'Sin título');

        localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify({ data: newsData, time: Date.now() }));
        renderNews(newsData, container);
        
    } catch (error) {
        console.error('Error noticias:', error);
        if (container.querySelector('.loading-news')) {
            container.innerHTML = '<div class="loading-news">⚠️ No se pudieron cargar. <a href="https://peru21.pe" target="_blank" style="color:var(--primary)">Ir a Perú21</a></div>';
        }
    }
}

document.addEventListener('DOMContentLoaded', loadNews);

// 👥 LOCUTORES
const hosts = [
    { name:"WILBER VILLAFUERTE", role:"Noticias", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"CM", schedule:{weekday:{start:6,end:7,show:"Noticias"}} },
    { name:"ABRAHAN CASTILLO", role:"Noticias", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"AR", schedule:{weekday:{start:7,end:8,show:"Noticias"}} },
    { name:"PEPE CHAVEZ", role:"Noticias", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"LF", schedule:{weekday:{start:8,end:9,show:"Noticias"}} },
    { name:"OCTAVIO MUJICA", role:"puka poncho anteño", image:"https://i.ibb.co/tPYYsGrB/oc-new-3.png", initials:"LF", schedule:{weekday:{start:9,end:12,show:"ritmo Musical"}} },
    { name:"PABLO CHAVEZ", role:"Noticias", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"ML", schedule:{weekday:{start:12,end:13,show:"Noticias"}} },
    { name:"JULIO HUAYLLANI", role:"Noticias y musica", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"DT", schedule:{weekday:{start:13,end:15,show:"musica y Noticias"}} },
    { name:"JUAN CARLOS", role:"musica", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"SR", schedule:{weekend:{start:15,end:17,show:"musica"}} },
    { name:"WILBER LLACOLLA", role:"musica", image:"https://i.ibb.co/LDM7gRFW/Captura.png", initials:"JV", schedule:{weekend:{start:17,end:20,show:"musica"}} }
];
function isHostLive(host){
    const now=new Date(),isWeekend=(now.getDay()===0||now.getDay()===6),slot=isWeekend?host.schedule.weekend:host.schedule.weekday;
    if(!slot)return false;const{start,end}=slot;return start<end?(now.getHours()>=start&&now.getHours()<end):(now.getHours()>=start||now.getHours()<end);
}
function renderHosts(){
    const grid=document.getElementById('hosts-grid');grid.innerHTML='';
    hosts.forEach(host=>{
        const live=isHostLive(host);
        const card=document.createElement('div');card.className=`host-card${live?' live':''}`;
        card.innerHTML=`<div class="host-img"><img src="${host.image}" onerror="this.style.display='none';this.parentElement.querySelector('.host-initials').style.display='flex'"><span class="host-initials" style="display:${host.image?'none':'flex'}">${host.initials}</span></div><div class="host-live-badge">● EN VIVO</div><div class="host-body"><div class="host-name">${host.name}</div><div class="host-role">${host.role}</div><div class="host-schedule"><div class="host-schedule-title">Horario</div><div class="host-schedule-time">${host.schedule.weekday?`${host.schedule.weekday.start}:00 - ${host.schedule.weekday.end}:00`:''}${host.schedule.weekend?`${host.schedule.weekend.start}:00 - ${host.schedule.weekend.end}:00`:''}</div></div><div class="socials"><span>📷</span><span>🐦</span><span>🔗</span></div></div>`;
        grid.appendChild(card);
    });
}
function highlightCurrentSchedule(){
    const now=new Date(),currentHour=now.getHours(),targetId=(now.getDay()===0||now.getDay()===6)?'fs':'lv',container=document.getElementById(targetId);
    if(!container)return;
    container.querySelectorAll('.schedule-item').forEach(item=>{ item.classList.toggle('on-air',parseInt(item.dataset.hour)===currentHour); });
}
function updateHostDisplay(){
    const now=new Date(),isWeekend=(now.getDay()===0||now.getDay()===6),hour=now.getHours();
    const slots=isWeekend?[{start:8,end:11,host:"Sofía Ramírez",show:"Weekend Wake Up"},{start:11,end:14,host:"Jorge Vega",show:"Éxitos Sin Parar"},{start:14,end:17,host:"Laura Castro",show:"Especial Invitados"},{start:17,end:23,host:"Alex Ruiz",show:"Fiesta Electrónica"},{start:23,end:24,host:"Auto Mix",show:"Música Continua"},{start:0,end:8,host:"Auto Mix",show:"Música Nocturna"}]:[{start:6,end:9,host:"Carlos Mendoza",show:"Despierta con Energía"},{start:9,end:12,host:"Ana Ríos",show:"Música y Noticias"},{start:12,end:15,host:"Luis Fernández",show:"Almuerzo Musical"},{start:15,end:18,host:"María López",show:"Conexión Tarde"},{start:18,end:22,host:"Diego Torres",show:"Rumbo a Casa"},{start:22,end:24,host:"Auto Mix",show:"Música Continua"},{start:0,end:6,host:"Auto Mix",show:"Música Nocturna"}];
    let current=null,next=null;
    for(let i=0;i<slots.length;i++){const slot=slots[i];const{start,end}=slot;const isInRange=start<end?(hour>=start&&hour<end):(hour>=start||hour<end);if(isInRange&&!current){current=slot;next=slots[(i+1)%slots.length];break}}
    renderHosts();highlightCurrentSchedule();
}
document.addEventListener('DOMContentLoaded',()=>{updateHostDisplay();setInterval(updateHostDisplay,60000)});

// 🎵 METADATA
function cargarMetadata() {
  fetch("https://sonic.dattassd.com/cp/get_info.php?p=8132")
    .then(response => response.json())
    .then(data => {
      document.getElementById("song").innerText = data.title || data.song || "Sin título";
      document.getElementById("artist").innerText = data.artist || "Sin artista";
      if (data.cover) document.getElementById("cover").src = data.cover;
    })
    .catch(error => console.error("Error meta", error));
}
setInterval(cargarMetadata, 5000);
document.addEventListener('DOMContentLoaded', cargarMetadata);
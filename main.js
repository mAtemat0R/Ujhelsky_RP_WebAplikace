let baseRates = { "stehovani": 550, "zahrada": 550, "servis-vozidel": 550, "instalater": 550, "malovani": 300, "hodinovy-manzel": 550 };

function escapeHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function getShortDescription(text){
    const raw = String(text || '').trim().replace(/\s+/g,' ');
    if(!raw) return '';
    const match = raw.match(/^(.*?[\.\!\?])(\s|$)/);
    if(match){
        const sentence = match[1].trim();
        return sentence.length < raw.length ? sentence + ' …' : sentence;
    }
    return raw.length > 80 ? raw.slice(0,80).trim() + ' …' : raw;
}

// kalkulacka-state
const calcState = { services: [], selected: null, hours: 1, workers: 1 };

function formatCZK(v){ return v.toLocaleString('cs-CZ') + ' Kč'; }

async function loadCalcServices(){
    try{
        const res = await fetch('/api/services');
        if(!res.ok) throw new Error('no api');
        const list = await res.json();
        if(Array.isArray(list) && list.length>0) return list;
    }catch(e){ /* ignore */ }
    return JSON.parse(localStorage.getItem('services')||'[]');
}

function renderCalcServices(list){
    const container = document.getElementById('calcServicesList'); if(!container) return;
    calcState.services = list.map(s=>({ id: s.id || (s.title||s).toString().toLowerCase().replace(/[^a-z0-9]+/g,'-'), title: s.title||s.id||s, desc: s.description||s.desc||'', rate: s.price || baseRates[s.id] || baseRates[(s.id||'').toString()] || 550 }));
    container.innerHTML = calcState.services.map((s,idx)=>{
        const short = getShortDescription(s.desc);
        return `<div class="svc-wrap"><div class="svc-box" data-idx="${idx}"><div class="svc-info"><div class="svc-title">${escapeHtml(s.title)}</div><div class="svc-sub">${escapeHtml(short)}</div></div><div class="svc-actions"><div class="muted">${formatCZK(s.rate)}/h</div></div></div><div class="svc-detail" style="display:none">${escapeHtml(s.desc)}</div></div>`;
    }).join('');
    Array.from(container.querySelectorAll('.svc-box')).forEach(el=> el.addEventListener('click', ()=>{
        const idx = Number(el.getAttribute('data-idx'));
        Array.from(container.querySelectorAll('.svc-wrap')).forEach((w,i)=>{
            const box = w.querySelector('.svc-box'); const det = w.querySelector('.svc-detail');
            const expanded = i===idx && !box.classList.contains('expanded');
            box.classList.toggle('expanded', expanded);
            det.style.display = expanded ? 'block' : 'none';
            box.classList.toggle('svc-selected', i===idx && expanded);
        });
        selectServiceByIndex(idx);
    }));
}

function selectServiceByIndex(idx){ const s = calcState.services[idx]; if(!s) return; calcState.selected = s; document.getElementById('selectedServiceTitle').textContent = s.title; document.getElementById('serviceRate').textContent = formatCZK(s.rate) + '/h'; computePrice(); }

function computePrice(){
    const resEl = document.getElementById('calcResult'); const bd = document.getElementById('calcBreakdown');
    if(!calcState.selected){ resEl.textContent = 'Vyberte službu'; bd.textContent = ''; return }
    const h = Number(calcState.hours) || 0; const w = Number(calcState.workers) || 1; if(h<=0){ resEl.textContent = 'Zadejte počet hodin větší než 0'; bd.textContent=''; return }
    const rate = Number(calcState.selected.rate) || 0; const basePrice = Math.round(h*rate);
    const extraWorkers = Math.max(0, w-1);
    const extra = extraWorkers * 300 * h;
    const total = basePrice + extra;
    resEl.textContent = `Celkem: ${formatCZK(total)}`;
    bd.innerHTML = `Rozpis: práce ${formatCZK(basePrice)} ( ${h} × ${formatCZK(rate)} )` + (extraWorkers? ` + příplatek za ${extraWorkers} další(í) pracovníka(ů): ${formatCZK(300)} × ${extraWorkers} × ${h} = ${formatCZK(extra)}` : '');
}

function attachCalcControls(){
    const hVal = document.getElementById('hoursValue'); const wVal = document.getElementById('workersValue');
    document.getElementById('hoursMinus').addEventListener('click', ()=>{ calcState.hours = Math.max(1, Number(calcState.hours)-0.5); hVal.textContent = calcState.hours; computePrice(); });
    document.getElementById('hoursPlus').addEventListener('click', ()=>{ calcState.hours = Number(calcState.hours)+0.5; hVal.textContent = calcState.hours; computePrice(); });
    document.getElementById('workersMinus').addEventListener('click', ()=>{ calcState.workers = Math.max(1, Number(calcState.workers)-1); wVal.textContent = calcState.workers; computePrice(); });
    document.getElementById('workersPlus').addEventListener('click', ()=>{ calcState.workers = Number(calcState.workers)+1; wVal.textContent = calcState.workers; computePrice(); });
    // inicializace
    document.getElementById('hoursValue').textContent = calcState.hours; document.getElementById('workersValue').textContent = calcState.workers;
}

async function initCalculator(){ const list = await loadCalcServices(); renderCalcServices(list); attachCalcControls(); }

// localstorage-seed
(function () {
    if (!localStorage.getItem("galleryItems")) { localStorage.setItem("galleryItems", JSON.stringify([])) }
    if (!localStorage.getItem("services")) {
        const initial = [{ "id": "stehovani", "title": "Stěhování / vyklízení", "desc": "Pomůžeme s přestěhováním a vyklizením." }, { "id": "zahrada", "title": "Práce na zahradě", "desc": "Údržba trávníků a záhonů." }, { "id": "servis-vozidel", "title": "Jednoduchý servis vozidel", "desc": "Základní servis a kontrola vozidel." }, { "id": "instalater", "title": "Jednoduché instalatérské práce", "desc": "Rychlé opravy a montáže vodoinstalací." }, { "id": "malovani", "title": "Malování", "desc": "Interiérové nátěry a opravy povrchů." }, { "id": "hodinovy-manzel", "title": "Hodinový manžel", "desc": "Drobné opravy a montáže na zavolání." }];
        localStorage.setItem("services", JSON.stringify(initial))
    }
})();

async function fetchAndRenderServices() {
    const container = document.querySelector('.services-grid');
    if (!container) return;
// services-api-fallback
 try {
        const res = await fetch('/api/services');
        if (!res.ok) throw new Error('no api');
        const apiServices = await res.json();
        if (Array.isArray(apiServices) && apiServices.length > 0) {
            // render-api-sluzby
            apiServices.forEach(s => { if (s.price) baseRates[s.id || ((s.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-'))] = s.price });
            const apiHtml = apiServices.map(s => {
                const short = getShortDescription(s.short || s.summary || s.description || s.desc || '');
                const linkId = encodeURIComponent(s.id || ((s.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')));
                // vyber-uvodni-fotku
                const photos = s.photos || [];
                let img = '';
                if(photos.length){ const p = photos.find(x=>x.is_primary) || photos[0]; img = `<img class="card-img" src="${escapeHtml(p.path)}" alt="${escapeHtml(s.title||'')}">`; }
                const media = img || '<div class="card-media image-placeholder" aria-hidden="true"></div>';
                return `<article class="card service-card">${media}<div class="card-body"><h3>${escapeHtml(s.title || s.id || 'Služba')}</h3><p>${escapeHtml(short)}</p><a class="btn" href="service.html?id=${linkId}">Zjistit více</a></div></article>`;
            }).join('');
            container.innerHTML = apiHtml;
            return;
        }
    } catch (e) {
        console.warn('API services not available, falling back to builtins', e);
    }
    // fallback-localstorage
    const builtins = JSON.parse(localStorage.getItem('services') || '[]');
    const builtinHtml = builtins.map(s => {
        const short = getShortDescription(s.short || s.summary || s.description || s.desc || '');
        const linkId = encodeURIComponent(s.id || ((s.title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-')));
        return `<article class="card service-card"><div class="card-media image-placeholder" aria-hidden="true"></div><div class="card-body"><h3>${escapeHtml(s.title || s.id)}</h3><p>${escapeHtml(short)}</p><a class="btn" href="service.html?id=${linkId}">Zjistit více</a></div></article>`;
    }).join('');
    container.innerHTML = builtinHtml;
}

// render-galerie
async function fetchAndRenderGallery() {
    const grid = document.getElementById('galleryGrid');
    if (!grid) return;
    try {
        const res = await fetch('/api/projects');
        if (!res.ok) throw new Error('no api');
        const projects = await res.json();
        if (!projects || projects.length === 0) { grid.innerHTML = '<div class="muted">Žádné položky</div>'; return }
        grid.innerHTML = projects.map(p => {
            const img = (p.photos && p.photos[0] && p.photos[0].path) ? p.photos[0].path : '';
                const bodyHtml = `<div class="card-media">${img?`<img src="${escapeHtml(img)}" alt="${escapeHtml(p.title||'')}">`:'<div class="image-placeholder"></div>'}</div><div class="card-body"><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.description||'')}</p></div>`;
                return `<a class="card-link" href="project.html?id=${encodeURIComponent(p.id)}">` + `<article class="card">${bodyHtml}</article></a>`;
        }).join('');
    } catch (e) {
        console.error('Failed to load gallery', e);
        grid.innerHTML = '<div class="muted">Žádné položky</div>';
    }
}

// init-na-dom-loaded
document.addEventListener('DOMContentLoaded', () => { fetchAndRenderServices(); fetchAndRenderGallery(); initCalculator(); });

const q = id => document.getElementById(id);
// admin-login

const gTitle = q('gTitle');
const gDesc = q('gDesc');
const gService = q('gService');
const gPhotos = q('gPhotos');
const addGalleryBtn = q('addGallery');
const clearGalleryBtn = q('clearGallery');
const galleryMsg = q('galleryMsg');

const sTitle = q('sTitle');
const sSlug = q('sSlug');
const sDesc = q('sDesc');
const addServiceBtn = q('addService');
const clearServiceBtn = q('clearService');
const serviceMsg = q('serviceMsg');

const savedList = q('savedList');
let currentEditServiceId = null;

async function apiFetch(path, opts={}){
  const res = await fetch(path, Object.assign({credentials:'same-origin',headers:{'Accept':'application/json'}}, opts));
  if(res.status===401) throw new Error('Unauthorized');
  const txt = await res.text();
  try{ return JSON.parse(txt); }catch(e){ return txt; }
}

function escapeHtml(s){return String(s||'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')}

async function doLoginAction(){
  const loginMsg = q('loginMsg');
  const loginUser = q('loginUser');
  const loginPass = q('loginPass');
  if(loginMsg) loginMsg.textContent='Přihlašování…';
  try{
    await apiFetch('/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username: loginUser ? loginUser.value : '', password: loginPass ? loginPass.value : ''})});
    if(loginMsg) loginMsg.textContent='Přihlášeno';
    await refreshAll();
  }catch(e){ if(loginMsg) loginMsg.textContent='Chyba přihlášení'; }
}
async function doLogoutAction(){
  const loginMsg = q('loginMsg');
  try{ await apiFetch('/api/auth/logout',{method:'POST'}); if(loginMsg) loginMsg.textContent='Odhlášeno'; window.location.href = '/admin'; }catch(e){ if(loginMsg) loginMsg.textContent='Chyba odhlášení'; }
}

async function loadServices(){ try{ const services = await apiFetch('/api/admin/services'); return services; }catch(e){ return []; } }

async function render(){
  const services = await loadServices();
  let out = '<h4>Galerie</h4>';
  const projects = await (async ()=>{ try{return await apiFetch('/api/projects'); }catch(e){ return []; } })();
  if(projects.length===0) out += '<div class="muted">Žádné položky</div>';
  else projects.forEach(p=>{
    out += `<div class="saved-row"><div style="flex:1"><strong>${escapeHtml(p.title)}</strong><div class="muted">${escapeHtml(p.description||'')}</div>`;
    if(p.photos && p.photos.length) out += `<div class="muted">${p.photos.map(ph=>escapeHtml(ph.path)).join(', ')}</div>`;
    out += `</div><div><button data-type="g" data-id="${p.id}" class="btn">Smazat</button></div></div>`;
  });

  out += '<h4 style="margin-top:1rem">Služby</h4>';
  if(services.length===0) out += '<div class="muted">Žádné služby</div>';
  else services.forEach(s=>{
    const checked = s.is_admin_created ? 'checked' : '';
    const photosHtml = (s.photos||[]).map(ph=>{
      const thumb = `<img src="${escapeHtml(ph.path)}" style="width:64px;height:48px;object-fit:cover;border-radius:6px">`;
      const primaryBtn = ph.is_primary ? '<span style="color:var(--accent);font-weight:700;margin-left:0.5rem">Úvodní</span>' : `<button data-photo="${ph.id}" data-svc="${s.id}" class="btn set-primary">Nastavit úvodní</button>`;
      return `<div style="display:flex;align-items:center;gap:0.5rem;margin-bottom:0.25rem">${thumb}${primaryBtn}<button data-photo-delete="${ph.id}" data-svc="${s.id}" class="btn">Smazat</button></div>`;
    }).join('');
    out += `<div class="saved-row"><div style="flex:1"><strong>${escapeHtml(s.title)}</strong><div class="muted">${escapeHtml(s.description||'')}</div><div style="margin-top:0.5rem">${photosHtml || '<div class="muted">Žádné fotky</div>'}</div><div class="muted">/${escapeHtml(s.id||'')}</div></div><div style="display:flex;flex-direction:column;gap:0.5rem;align-items:flex-end"><label style="font-weight:600"><input type="checkbox" class="svc-visible" data-id="${s.id}" ${checked}> Viditelné</label><div style=\"display:flex;flex-direction:column;gap:0.25rem\"><button data-edit="${s.id}" class="btn">Upravit</button><button data-type="s" data-id="${s.id}" class="btn">Smazat</button></div></div></div>`;
  });

  if (savedList) {
    savedList.innerHTML = out;
    Array.from(savedList.querySelectorAll('button[data-type]')).forEach(b=>b.addEventListener('click', async ()=>{
      const t = b.getAttribute('data-type'); const id = b.getAttribute('data-id');
      if(t==='g'){ if(!confirm('Smazat zakázku?')) return; await apiFetch('/api/projects/'+id,{method:'DELETE'}); if (galleryMsg) galleryMsg.textContent='Smazáno'; setTimeout(()=>{ if (galleryMsg) galleryMsg.textContent=''; },1500); }
      else { if(!confirm('Smazat službu?')) return; await apiFetch('/api/services/'+id,{method:'DELETE'}); if (serviceMsg) serviceMsg.textContent='Smazáno'; setTimeout(()=>{ if (serviceMsg) serviceMsg.textContent=''; },1500); }
      await refreshAll();
    }));
      // editovat sluzbu
      Array.from(savedList.querySelectorAll('button[data-edit]')).forEach(b=> b.addEventListener('click', async ()=>{
        const id = b.getAttribute('data-edit');
        try{
          const svc = (await loadServices()).find(x=>String(x.id)===String(id));
          if(!svc) return;
          currentEditServiceId = svc.id;
          if (sTitle) sTitle.value = svc.title || '';
          if (sSlug) sSlug.value = svc.id || '';
          if (sDesc) sDesc.value = svc.description || '';
          if (serviceMsg) serviceMsg.textContent = 'Úprava služby';
          if (addServiceBtn) addServiceBtn.textContent = 'Uložit změny';
          window.scrollTo({top:0,behavior:'smooth'});
        }catch(e){ console.error(e); alert('Chyba při načítání služby pro úpravu'); }
      }));
    // viditelnost
    Array.from(savedList.querySelectorAll('.svc-visible')).forEach(cb=>cb.addEventListener('change', async ()=>{
      const id = cb.getAttribute('data-id'); const visible = cb.checked;
      try{ await apiFetch('/api/services/'+id+'/visibility',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({visible})}); }catch(e){ console.error(e); alert('Chyba při aktualizaci viditelnosti'); }
    }));
    // nastavit-uvodni
    Array.from(savedList.querySelectorAll('.set-primary')).forEach(b=> b.addEventListener('click', async (e)=>{
      const photoId = b.getAttribute('data-photo'); const svc = b.getAttribute('data-svc');
      try{ await apiFetch(`/api/services/${svc}/photos/${photoId}/primary`,{method:'PUT'}); await refreshAll(); }catch(err){ console.error(err); alert('Chyba při nastavení úvodní fotky'); }
    }));
    // smazat-fotku
    Array.from(savedList.querySelectorAll('button[data-photo-delete]')).forEach(b=> b.addEventListener('click', async ()=>{
      if(!confirm('Smazat fotku?')) return;
      const photoId = b.getAttribute('data-photo-delete'); const svc = b.getAttribute('data-svc');
      try{ await apiFetch(`/api/services/${svc}/photos/${photoId}`,{method:'DELETE'}); await refreshAll(); }catch(err){ console.error(err); alert('Chyba při mazání fotky'); }
    }));
  }
}

async function uploadFiles(files){
  const uploaded = [];
  for(const f of files){
    const fd = new FormData(); fd.append('file', f);
    const res = await fetch('/api/debug-upload',{method:'POST',body:fd,credentials:'same-origin'});
    if(!res.ok) throw new Error('Upload failed');
    const j = await res.json(); uploaded.push(j.path);
  }
  return uploaded;
}

async function addService(){
  const title = (sTitle && sTitle.value || '').trim(); let slug = (sSlug && sSlug.value || '').trim(); const desc = (sDesc && sDesc.value || '').trim();
  if(!title){ serviceMsg.textContent='Vyplňte název'; return; }
  try{
    // nahrat-fotky
    const photoInput = document.getElementById('sPhotos');
    const files = photoInput ? Array.from(photoInput.files) : [];
    const paths = files.length ? await uploadFiles(files) : [];
    const photos = paths.map(p => ({ path: p, caption: '' }));
    const body = { title, description: desc, price: 0, slug: slug || null, photos };
    if(currentEditServiceId){
      await apiFetch('/api/services/'+encodeURIComponent(currentEditServiceId),{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      serviceMsg.textContent='Služba upravena';
      currentEditServiceId = null;
      if (addServiceBtn) addServiceBtn.textContent = 'Přidat službu';
    } else {
      await apiFetch('/api/services',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
      serviceMsg.textContent='Služba přidána';
    }
    if (sTitle) sTitle.value=''; if (sSlug) sSlug.value=''; if (sDesc) sDesc.value=''; if (photoInput) photoInput.value='';
    setTimeout(()=>{ if (serviceMsg) serviceMsg.textContent=''; },1500);
    await refreshAll();
  }catch(e){ console.error(e); serviceMsg.textContent='Chyba'; }
}

async function addGallery(){
  const title = gTitle.value.trim(); const desc = gDesc.value.trim(); const service_id = gService.value || null; if(!title){ galleryMsg.textContent='Vyplňte název'; return; }
  try{
    const files = gPhotos.files || [];
    const paths = files.length ? await uploadFiles(files) : [];
    const photos = paths.map(p => ({ path: p, caption: '' }));
    const body = { title, service_id: service_id||null, description: desc, date: new Date().toISOString(), photos };
    await apiFetch('/api/projects',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    galleryMsg.textContent='Přidáno'; gTitle.value=''; gDesc.value=''; gPhotos.value=''; setTimeout(()=>galleryMsg.textContent='',1500); await refreshAll();
  }catch(e){ galleryMsg.textContent='Chyba při ukládání'; }
}

function clearGallery(){ gTitle.value=''; gDesc.value=''; gPhotos.value=''; galleryMsg.textContent='Pole vyčištěna'; setTimeout(()=>galleryMsg.textContent='',1200); }

async function refreshAll(){
  // naplnit-sluzby-select
  const services = await loadServices();
  gService.innerHTML = '<option value="">-- žádná --</option>' + services.map(s=>`<option value="${s.id}">${escapeHtml(s.title)}</option>`).join('');
  await render();
}

const doLoginBtn = q('doLogin'); if(doLoginBtn) doLoginBtn.addEventListener('click',()=>doLoginAction());
const doLogoutBtn = q('doLogout'); if(doLogoutBtn) doLogoutBtn.addEventListener('click',()=>doLogoutAction());
if (addServiceBtn) addServiceBtn.addEventListener('click',()=>addService());
if (clearServiceBtn) clearServiceBtn.addEventListener('click',()=>{ if (sTitle) sTitle.value=''; if (sSlug) sSlug.value=''; if (sDesc) sDesc.value=''; currentEditServiceId = null; if (addServiceBtn) addServiceBtn.textContent='Přidat službu'; if (serviceMsg) serviceMsg.textContent='Pole vyčištěna'; setTimeout(()=>{ if (serviceMsg) serviceMsg.textContent=''; },1200); });
if (addGalleryBtn) addGalleryBtn.addEventListener('click',()=>addGallery());
if (clearGalleryBtn) clearGalleryBtn.addEventListener('click',()=>clearGallery());

refreshAll();

// nav-odhlaseni
const navLogout = q('navLogout');
if(navLogout){ navLogout.addEventListener('click', async (e)=>{ e.preventDefault(); await doLogoutAction(); window.location.href = '/admin'; }); }
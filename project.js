function q(id){ return document.getElementById(id); }
function escapeHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function getQueryParam(name){ const params = new URLSearchParams(window.location.search); return params.get(name); }

async function loadProject(){
  const id = getQueryParam('id');
  const titleEl = q('proj_title');
  const imagesEl = q('proj_images');
  const descEl = q('proj_desc');
  if(!id){ if(titleEl) titleEl.textContent='Chybí ID'; return }
  try{
    const res = await fetch('/api/projects');
    if(!res.ok) throw new Error('API error');
    const projects = await res.json();
    const proj = projects.find(p => String(p.id) === String(id));
    if(!proj){ if(titleEl) titleEl.textContent='Položka nenalezena'; return }
    if(titleEl) titleEl.textContent = proj.title || 'Bez názvu';
    if(descEl) descEl.textContent = proj.description || '';
    // images: show all images and enable lightbox
    imagesEl.innerHTML = '';
    const photos = (proj.photos || []);
    if(photos.length === 0){ imagesEl.innerHTML = '<div class="image-placeholder" style="width:100%;height:260px"></div>'; return }
    photos.forEach((ph,i) => {
      const img = document.createElement('img'); img.src = ph.path; img.alt = proj.title || 'Fotka'; img.classList.add('lightbox-item'); img.setAttribute('data-index', String(i)); imagesEl.appendChild(img);
    });
    if (window.initLightbox) window.initLightbox(imagesEl.querySelectorAll('img'));
  }catch(err){ console.error(err); if(titleEl) titleEl.textContent='Chyba při načítání položky'; }
}

document.addEventListener('DOMContentLoaded', loadProject);

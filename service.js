function q(id){return document.getElementById(id)}
function escapeHtml(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function getQueryParam(name){
  const params = new URLSearchParams(window.location.search);
  return params.get(name);
}

function renderDescription(text){
  const raw = String(text || '').trim();
  if(!raw) return '';

  return raw.split(/\r?\n\r?\n/).map(block => {
    const lines = block.split(/\r?\n/);
    if(lines.every(line => /^\s*[-*•]\s+/.test(line))){
      return '<ul>' + lines.map(line => '<li>' + escapeHtml(line.trim().replace(/^[-*•]\s+/, '')) + '</li>').join('') + '</ul>';
    }
    return '<p>' + lines.map(line => escapeHtml(line)).join('<br>') + '</p>';
  }).join('');
}

async function loadService(){
  const id = getQueryParam('id');
  const container = q('serviceContainer');
  if(!id){ container.innerHTML = '<div class="muted">Chybí ID služby</div>'; return }
  try{
    const res = await fetch('/api/services');
    if(!res.ok) throw new Error('api');
    const services = await res.json();

    let svc = null;
    for(const s of services){
      if(String(s.id) === id) { svc = s; break }
      const slug = (s.slug && String(s.slug)) || (s.id && String(s.id)) || ((s.title||'').toLowerCase().replace(/[^a-z0-9]+/g,'-'));
      if(slug === id) { svc = s; break }
    }
    if(!svc) { container.innerHTML = '<div class="muted">Služba nenalezena</div>'; return }

    const photos = svc.photos || [];
    let imgHtml = '';
    if(photos.length === 0) imgHtml = '<div class="card-media image-placeholder" style="min-height:200px" aria-hidden="true"></div>';
    else{
      imgHtml = `<div class="project-images">${photos.map((p,i)=>`<img class="lightbox-item" data-index="${i}" src="${escapeHtml(p.path)}" alt="${escapeHtml(svc.title||'')}">`).join('')}</div>`;
    }
    container.innerHTML = `
      <article class="card service-detail">
        ${imgHtml}
        <div class="card-body">
          <h1>${escapeHtml(svc.title||svc.id)}</h1>
          ${renderDescription(svc.description||svc.desc||'')}
          <p><a class="btn" href="index.html#sluzby">Zpět na služby</a></p>
        </div>
      </article>
    `;
    
    if (window.initLightbox) window.initLightbox(document.querySelectorAll('.project-images img'));
  }catch(e){
    container.innerHTML = '<div class="muted">Chyba při načítání služby</div>';
  }
}

document.addEventListener('DOMContentLoaded', loadService);

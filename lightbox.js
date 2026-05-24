(function(){
  function createOverlay(){
    const o = document.createElement('div'); o.className='lb-overlay'; o.style.display='none';
    const img = document.createElement('img'); img.alt=''; o.appendChild(img);
    const close = document.createElement('button'); close.className='lb-close'; close.innerHTML='✕'; o.appendChild(close);
    const nav = document.createElement('div'); nav.className='lb-nav';
    const prev = document.createElement('button'); prev.innerHTML='‹';
    const next = document.createElement('button'); next.innerHTML='›';
    nav.appendChild(prev); nav.appendChild(next); o.appendChild(nav);
    document.body.appendChild(o);
    return {overlay:o,img,close,prev,next};
  }
  const state = {items:[],cur:0,elements:null};
  function show(idx){ if(!state.items.length) return; state.cur = (idx+state.items.length)%state.items.length; const u = state.items[state.cur].getAttribute('src'); state.elements.img.src = u; state.elements.overlay.style.display = 'flex'; }
  function hide(){ if(!state.elements) return; state.elements.overlay.style.display='none'; }
  function onKey(e){ if(!state.elements) return; if(state.elements.overlay.style.display !== 'none'){
    if(e.key==='Escape') hide();
    if(e.key==='ArrowLeft') show(state.cur-1);
    if(e.key==='ArrowRight') show(state.cur+1);
  }}
  function init(items){ if(!items || items.length===0) return; state.items = Array.from(items); state.elements = createOverlay();
    state.items.forEach((it,idx)=>{ it.style.cursor='zoom-in'; it.addEventListener('click', ()=> show(idx)); });
    state.elements.close.addEventListener('click', hide);
    state.elements.prev.addEventListener('click', ()=> show(state.cur-1));
    state.elements.next.addEventListener('click', ()=> show(state.cur+1));
    state.elements.overlay.addEventListener('click', (ev)=>{ if(ev.target === state.elements.overlay) hide(); });
    document.addEventListener('keydown', onKey);
  }
  window.initLightbox = init;
})();

// Simple persistent Eisenhower board with draggable sticky notes
    const STORAGE_KEY = 'eisenhower-notes-v1';
    const board = document.getElementById('board');

    function uid(prefix='n'){return prefix+Math.random().toString(36).slice(2,9)}

    function loadNotes(){
      try{
        return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      }catch(e){return []}
    }
    function saveNotes(notes){localStorage.setItem(STORAGE_KEY, JSON.stringify(notes))}

    let notes = loadNotes();

    const colors = ['#fff7a8','#ffb3b3','#bff0d4','#cfe7ff','#ffd8b8'];

    // added priority + deadline properties
    function createNoteData({id, quad='q1', x=20, y=20, content='New task', color=colors[0], z=1, priority='Medium', deadline=null} = {}){
      return { id: id||uid(), quad, x, y, content, color, z, priority, deadline };
    }

    // helper: map priority to numeric for sorting
    const priorityValue = p => ({ 'High':3, 'Medium':2, 'Low':1 }[p] || 2);

    function renderAll(){
      // clear existing note elements
      document.querySelectorAll('.note').forEach(n=>n.remove());

      // group by quadrant, sort inside quadrant by priority desc, then deadline asc
      const quads = ['q1','q2','q3','q4'];
      for(const q of quads){
        const quadNotes = notes.filter(n=>n.quad===q).slice();
        quadNotes.sort((a,b)=>{
          const pv = priorityValue(b.priority) - priorityValue(a.priority);
          if(pv !== 0) return pv;
          // compare deadlines: no deadline = far future
          const da = a.deadline ? Date.parse(a.deadline) : Infinity;
          const db = b.deadline ? Date.parse(b.deadline) : Infinity;
          if(da < db) return -1;
          if(da > db) return 1;
          // fallback to z (recent on top)
          return (b.z||0) - (a.z||0);
        });
        for(const ndata of quadNotes){
          renderNoteElement(ndata);
        }
      }
    }

    function renderNoteElement(data){
      const quad = document.getElementById(data.quad);
      if(!quad) return;
      const el = document.createElement('div');
      el.className='note';
      el.dataset.id=data.id;
      el.style.background = data.color;
      el.style.zIndex = data.z || 1;
      // position relative to quadrant using percent
      el.style.left = data.x+'%';
      el.style.top = data.y+'%';

      // show priority badge and deadline display in the meta area
      const deadlineDisplay = data.deadline ? formatDeadline(data.deadline) : '';
      el.innerHTML = `
        <div class="body" contenteditable="false">${escapeHtml(data.content)}</div>
        <div class="meta">
          <div class="left-meta">
            <span class="priority" title="Click to cycle priority" data-priority="${data.priority}" style="font-weight:600;padding:3px 6px;border-radius:6px;background:rgba(0,0,0,0.06)">${data.priority}</span>
            <span class="deadline" title="Click to edit/clear deadline" style="margin-left:8px;font-size:11px;color:#333">${deadlineDisplay}</span>
          </div>
          <div class="actions">
            <div class="colors">${colors.map(c=>`<span class="sw" title="${c}" style="background:${c}" data-color="${c}"></span>`).join('')}</div>
            <button class="edit" title="Edit">✎</button>
            <button class="del" title="Delete">🗑</button>
          </div>
        </div>
      `;
      quad.appendChild(el);
      attachInteractions(el, data);
    }

    function escapeHtml(s){ return String(s || '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;') }
    function formatDeadline(d){
      try{
        const dt = new Date(d);
        if(isNaN(dt)) return '';
        return dt.toLocaleString();
      }catch(e){return ''}
    }

    function attachInteractions(el, data){
      const id = data.id;
      const body = el.querySelector('.body');
      const editBtn = el.querySelector('.edit');
      const delBtn = el.querySelector('.del');
      const swatches = el.querySelectorAll('.sw');
      const priEl = el.querySelector('.priority');
      const dlEl = el.querySelector('.deadline');

      // Editing
      function startEdit(){
        body.contentEditable = 'true';
        body.focus();
        const range = document.createRange();
        range.selectNodeContents(body);
        range.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
      function endEdit(){
        body.contentEditable = 'false';
        const item = notes.find(n=>n.id===id);
        if(item){
          item.content = body.innerText.trim();
          saveNotes(notes);
        }
      }

      // ensure the edit button does not start a drag and reliably triggers editing
      editBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); startEdit(); });
      // keep click as a fallback (optional)
      editBtn.addEventListener('click', (e) => { e.stopPropagation(); startEdit(); });

      body.addEventListener('dblclick', ()=> startEdit());
      body.addEventListener('blur', ()=> endEdit());
      body.addEventListener('keydown', (e)=>{
        if(e.key === 'Enter'){ e.preventDefault(); body.blur(); }
      });

      // Delete
      delBtn.addEventListener('click', ()=>{
        notes = notes.filter(n=>n.id!==id);
        saveNotes(notes);
        el.remove();
      });

      // Color change
      swatches.forEach(s=>{
        s.addEventListener('click', ()=>{
          const col = s.dataset.color;
          el.style.background = col;
          const item = notes.find(n=>n.id===id);
          if(item){ item.color = col; saveNotes(notes); }
        });
      });

      // Priority cycle (High -> Medium -> Low -> High)
      priEl.addEventListener('click', ()=>{
        const item = notes.find(n=>n.id===id);
        if(!item) return;
        const order = ['High','Medium','Low'];
        const next = order[(order.indexOf(item.priority) + 1) % order.length];
        item.priority = next;
        priEl.textContent = next;
        priEl.dataset.priority = next;
        saveNotes(notes);
        // re-render quadrant to maintain sort order
        renderAll();
      });

      // Deadline edit via prompt (simple). Accepts ISO or local "YYYY-MM-DDTHH:MM"
      dlEl.addEventListener('click', ()=>{
        const item = notes.find(n=>n.id===id);
        if(!item) return;
        const current = item.deadline || '';
        const input = prompt('Enter deadline (YYYY-MM-DDTHH:MM) or leave empty to clear', current ? current.replace('.000Z','') : '');
        if(input === null) return; // canceled
        const trimmed = input.trim();
        if(trimmed === ''){
          item.deadline = null;
        }else{
          // try to parse; if no timezone provided, treat as local
          let parsed = Date.parse(trimmed);
          if(isNaN(parsed)){
            // try adding ":00" seconds if missing timezone
            parsed = Date.parse(trimmed + ':00');
          }
          if(isNaN(parsed)){
            alert('Invalid date format. Use YYYY-MM-DDTHH:MM (example: 2025-12-01T14:30)');
            return;
          }
          item.deadline = new Date(parsed).toISOString();
        }
        saveNotes(notes);
        renderAll();
      });

      // Dragging (pointer events)
      let dragging = false;
      let startX, startY, startLeft, startTop, origQuad;
      el.addEventListener('pointerdown', (e)=>{
        // don't start dragging when the user clicks inside interactive controls
        if (e.target.closest('.actions') || e.target.closest('.priority') || e.target.closest('.deadline') || e.target.closest('.colors')) return;
        el.setPointerCapture(e.pointerId);
        dragging = true;
        startX = e.clientX; startY = e.clientY;
        const rect = el.getBoundingClientRect();
        const parentRect = el.parentElement.getBoundingClientRect();
        // compute percent offsets
        startLeft = rect.left - parentRect.left;
        startTop = rect.top - parentRect.top;
        origQuad = el.parentElement;
        el.style.transition = 'none';
        el.style.cursor = 'grabbing';
        el.style.zIndex = (parseInt(Date.now()/1000)+1000).toString();
      });
      window.addEventListener('pointermove', (e)=>{
        if(!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        // new absolute px position relative to parent quad
        const parentRect = origQuad.getBoundingClientRect();
        let nx = startLeft + dx;
        let ny = startTop + dy;
        // keep inside parent while dragging; allow leaving parent's bounds slightly
        const pad = 10;
        nx = Math.max(-pad, Math.min(parentRect.width - el.offsetWidth + pad, nx));
        ny = Math.max(-pad, Math.min(parentRect.height - el.offsetHeight + pad, ny));
        // convert px to percent for styling relative to orig quad
        const px = (nx / Math.max(1,parentRect.width)) * 100;
        const py = (ny / Math.max(1,parentRect.height)) * 100;
        el.style.left = px + '%';
        el.style.top = py + '%';
      });
      window.addEventListener('pointerup', (e)=>{
        if(!dragging) return;
        dragging = false;
        try { el.releasePointerCapture(e.pointerId); } catch {}
        el.style.cursor = 'grab';
        el.style.transition = '';
        // detect which quadrant we're over
        const centerX = e.clientX;
        const centerY = e.clientY;
        let destQuad = document.elementFromPoint(centerX, centerY)?.closest('.quadrant');
        if(!destQuad) destQuad = origQuad;
        // compute percent position inside destQuad
        const destRect = destQuad.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();
        let xPercent = ((elRect.left - destRect.left) / Math.max(1,destRect.width)) * 100;
        let yPercent = ((elRect.top - destRect.top) / Math.max(1,destRect.height)) * 100;
        xPercent = Math.max(0,Math.min(100,xPercent));
        yPercent = Math.max(0,Math.min(100,yPercent));
        // move element into dest quad in DOM (so relative positioning works)
        if(destQuad !== origQuad){
          destQuad.appendChild(el);
        }
        // update data
        const item = notes.find(n=>n.id===id);
        if(item){
          item.quad = destQuad.dataset.id;
          item.x = Math.round(xPercent*100)/100;
          item.y = Math.round(yPercent*100)/100;
          item.z = parseInt(el.style.zIndex)||1;
          saveNotes(notes);
        }
        // re-render to apply sorting after move
        renderAll();
      });
    }

    // UI actions
    document.getElementById('newNote').addEventListener('click', ()=>{
      const q = document.getElementById('newQuad').value;
      const priority = document.getElementById('newPriority').value || 'Medium';
      const deadlineVal = document.getElementById('newDeadline').value;
      const deadline = deadlineVal ? new Date(deadlineVal).toISOString() : null;
      const d = createNoteData({
        quad:q,
        x:5+Math.random()*60,
        y:5+Math.random()*60,
        content:'New task',
        color:colors[Math.floor(Math.random()*colors.length)],
        z:Date.now()%10000,
        priority,
        deadline
      });
      notes.push(d);
      saveNotes(notes);
      renderAll();
      // open edit immediately
      const el = document.querySelector(`.note[data-id="${d.id}"]`);
      if(el) el.querySelector('.body').dispatchEvent(new Event('dblclick'));
    });

    document.getElementById('clearAll').addEventListener('click', ()=>{
      if(!confirm('Clear all notes?')) return;
      notes = [];
      saveNotes(notes);
      renderAll();
    });

    document.getElementById('export').addEventListener('click', ()=>{
      const dataStr = JSON.stringify(notes, null, 2);
      const blob = new Blob([dataStr], {type:'application/json'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'eisenhower-notes.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    // initial render
    renderAll();

    // ensure board persists z-index ordering on click
    board.addEventListener('pointerdown', (e)=>{
      const note = e.target.closest('.note');
      if(!note) return;
      const id = note.dataset.id;
      const item = notes.find(n=>n.id===id);
      if(item){
        item.z = (Number(item.z||0) + 10);
        note.style.zIndex = item.z;
        saveNotes(notes);
      }
    });

    // load sample notes if empty (optional)
    if(notes.length===0){
      notes = [
        createNoteData({quad:'q1', x:6, y:6, content:'Finish TPS report\nDue today', color:colors[1], priority:'High', deadline: new Date(Date.now()+24*3600*1000).toISOString()}),
        createNoteData({quad:'q2', x:8, y:28, content:'Plan Q1 roadmap', color:colors[2], priority:'Medium', deadline: new Date(Date.now()+5*24*3600*1000).toISOString()}),
        createNoteData({quad:'q3', x:40, y:10, content:'Reply to marketing about banner', color:colors[4], priority:'Low', deadline: null}),
        createNoteData({quad:'q4', x:40, y:40, content:'Browse ideas', color:colors[0], priority:'Low', deadline: null})
      ];
      saveNotes(notes);
      renderAll();
    }
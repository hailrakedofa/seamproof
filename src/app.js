(() => {
  'use strict';
  const E=window.Seam, $=id=>document.getElementById(id), el=(tag,cl,txt)=>{
    const n=document.createElement(tag); if(cl)n.className=cl; if(txt!==undefined)n.textContent=txt;return n;
  };
  const seedA=[
    '# Dockside cafe / shift handoff','[service]','name = kiosk','open = 07:30','close = 18:00',
    'region = north','lanes = espresso, food','','[printer]','paper = receipt','mode = quiet','retries = 3',
    'destination = pickup','','[stock]','milk = 12','oat = 8','cups = 200',
    'tea = 7','','[notes]','restock at noon','check labels','confirm close',
  ].join('\n')+'\n';
  const seedB=[
    '# Dockside cafe / shift handoff\n','[service]\n','name = kiosk\r\n','open = 07:00\n','close = 18:00 \n',
    'region = north\n','lanes = espresso, food\n','\n','[printer]\n','paper = receipt\r\n','mode = quiet\n','retries = 3\r',
    'destination = pickup\n','\n','[stock]\n','milk = 12\n','oat =\u00a08\n','cups = 200\n',
    'tea = 7\n','\n','[notes]\n','restock at noon\n','check labels\n','confirm close',
  ].join('');
  const sides=['before','after'];
  const state=Object.fromEntries(sides.map(id=>[id,{exact:null,label:'',epoch:0,pending:false}]));
  let result, before, after, selected=0, filter='all', reveal=true, stale=true, clean=null;
  const info={
    same:['Unchanged','Both the text and the line ending match.'],
    format:['Format only','Spaces, invisible characters, or line endings changed.'],
    text:['Text changed','Visible line text changed. Check the two sides below.'],
    removed:['Removed','Only the before file has this line.'],
    added:['Added','Only the after file has this line.']
  };
  function setSide(id,value,mode,label='') {
    const side=state[id]; side.epoch++; side.pending=false; side.exact=mode==='exact'?value:null; side.label=label;
    $(id).value=value; showOrigin(id);
  }
  function showOrigin(id) {
    const s=state[id];
    $(id+'Origin').textContent=s.exact===null?'Typed or pasted · browser line endings':s.label;
    $(id+'Origin').title=$(id+'Origin').textContent;
  }
  function writeMessage(msg,error=false){$('notice').textContent=msg;$('notice').classList.toggle('error',error);}
  function sourceText(id){return state[id].exact??$(id).value;}
  function ascii(b){
    const frag=document.createDocumentFragment(); let plain='';
    function flush(){if(plain){frag.append(document.createTextNode(plain));plain='';}}
    for (const c of b) {
      const kind=E.mark(c);
      if(c===' '&&reveal){flush();frag.append(el('span','space-mark','·'));}
      else if(kind){flush();const part=el('span','glyph',kind);part.title=kind+' · U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0');frag.append(part);}
      else plain+=c;
    }
    flush();return frag;
  }
  function lineTo(target, l) {
    const out=$(target);out.replaceChildren();
    if(!l){out.append(el('span','empty-line','No line on this side'));return;}
    const run=el('code','line-code');run.dir='ltr';const points=Array.from(l.body); run.append(ascii(points.slice(0,1600).join('')));
    if(points.length>1600)run.append(document.createTextNode('… [preview shortened]'));out.append(run);
    const end=el('span','ending '+E.eolKey[l.ending].toLowerCase(),l.ending?E.eolKey[l.ending]:'NO EOL');
    out.append(end);
  }
  function showRow(index, menuFocus=false) {
    if(!result?.rows.length)return;
    selected=index;
    const row=result.rows[index];
    const pill=$('tag');pill.className='tag '+row.kind;pill.textContent=info[row.kind][0];
    $('rowNote').textContent=info[row.kind][1]+(row.flags.length?' Signals: '+row.flags.join(' + ')+'.':'');
    $('leftLine').textContent=row.l?'Line '+row.l.num:'Not present';
    $('rightLine').textContent=row.r?'Line '+row.r.num:'Not present';
    lineTo('leftContent',row.l);lineTo('rightContent',row.r);
    for (const n of $('track').querySelectorAll('[aria-current]'))n.removeAttribute('aria-current');
    const match=$('track').querySelector('[data-start="'+Math.floor(index/blockSize())*blockSize()+'"]');
    if(match) match.setAttribute('aria-current','true');
    for(const n of $('table').querySelectorAll('[aria-current]'))n.removeAttribute('aria-current');
    const record=$('table').querySelector('[data-row="'+index+'"]');
    if(record){record.setAttribute('aria-current','true');if(menuFocus)record.focus();}
    const indexes=available();
    $('rowCount').textContent=indexes.includes(index)?(indexes.indexOf(index)+1)+' / '+indexes.length:'– / '+indexes.length;
    $('stepPrev').disabled=!indexes.some(x=>x<index);
    $('stepNext').disabled=!indexes.some(x=>x>index);
  }
  function blockSize(){return Math.max(1,Math.ceil(result.rows.length/44));}
  function blockKind(rows){
    for(const k of ['text','format','added','removed','same'])if(rows.some(r=>r.kind===k))return k;
    return 'same';
  }
  function renderTrack() {
    const out=$('track');out.replaceChildren();
    for(let i=0,s=blockSize();i<result.rows.length;i+=s){
      const rows=result.rows.slice(i,i+s);
      const kind=blockKind(rows), b=el('button','track-seam '+kind);
      b.type='button'; b.dataset.start=i;
      const label=s===1?'Aligned line '+(i+1)+': '+info[kind][0]:'Aligned lines '+(i+1)+'–'+(i+rows.length)+': '+rows.filter(r=>r.kind!=='same').length+' changes';
      b.setAttribute('aria-label',label);b.title=label;
      b.append(el('span','stitch'),el('span','spine'),el('span','stitch'));
      b.addEventListener('click',()=>{
        const allowed=available().filter(k=>k>=i&&k<i+s);
        const candidate=allowed.find(k=>result.rows[k].kind!=='same')??allowed[0];
        if(candidate===undefined){filter='all';$('filter').value='all';renderRows();}
        showRow(candidate??i);
      });out.append(b);
    }
  }
  function available(){
    if(!result)return[];
    return result.rows.map((r,i)=>filter==='all'||(filter==='changed'?r.kind!=='same':r.kind===filter)?i:-1).filter(i=>i>=0);
  }
  function renderRows(){
    const table=$('table'); table.replaceChildren();
    const items=available();
    if(!items.length){table.append(el('p','table-empty','No lines match this filter.'));return;}
    const frag=document.createDocumentFragment();
    for(const i of items){
      const r=result.rows[i], b=el('button','row '+r.kind);
      b.dataset.row=i;b.type='button';if(i===selected)b.setAttribute('aria-current','true');
      b.append(el('span','numbers',(r.l?.num??'—')+' → '+(r.r?.num??'—')),el('span','row-kind',info[r.kind][0]));
      const txt=(r.r??r.l).body; const sample=el('span','row-preview');
      sample.append(ascii(Array.from(txt.slice(0,180)).slice(0,80).join('')));if(txt.length>80)sample.append(document.createTextNode('…'));
      b.append(sample);b.addEventListener('click',()=>showRow(i));frag.append(b);
    }
    table.append(frag);
  }
  function renderInputs(s,id){
    const h=s.hist, t=$(id+'Metrics');
    t.textContent=s.lines.length+' lines · '+s.bytes.toLocaleString('en-US')+' B · '+Object.entries(h).filter(([,v])=>v).map(([k,v])=>v+' '+(k==='none'?'no EOL':k)).join(' / ')+(s.bom?' · BOM':'');
  }
  const countFmt=n=>n.toLocaleString('en-US');
  const qty=(n,one,many=one+'s')=>countFmt(n)+' '+(n===1?one:many);
  function previewClean(){
    clean=null;
    $('downloadClean').disabled=true;
    $('cleanEffects').textContent='';
    $('cleanRows').textContent='';
    if(sides.some(id=>state[id].pending)){$('cleanBytes').textContent='Reading the selected file…';return;}
    if(stale||!after){$('cleanBytes').textContent='Compare updated text before preparing a copy.';return;}
    if(!$('cleanPanel').open)return;
    try {
      clean=E.cleanCopy(after,{endings:$('cleanEnd').value,bom:$('cleanBom').value,final:$('cleanFinal').value,trim:$('cleanTrim').checked});
    } catch(error){$('cleanBytes').textContent=error.message;return;}
    const {bytes,changed,counts,touched,tail}=clean;
    $('downloadClean').disabled=!changed;
    const diff=bytes-after.bytes;
    $('cleanBytes').textContent=countFmt(after.bytes)+' B → '+countFmt(bytes)+' B'
      +(diff ? ' ('+(diff>0?'+':'−')+countFmt(Math.abs(diff))+' B)' : changed ? ' (same size, different bytes)' : ' · no changes');
    const effects=[
      counts.converted && qty(counts.converted,'line ending')+' converted',
      counts.trimmedChars && qty(counts.trimmedChars,'trailing space/tab','trailing spaces/tabs')+' trimmed on '+qty(counts.trimmedLines,'line'),
      counts.bom!=='unchanged'&&'BOM '+counts.bom,
      counts.final!=='unchanged'&&'One final newline '+counts.final,
      'Ends '+(tail==='none'?'without a newline':'with '+tail)
    ];
    $('cleanEffects').textContent=effects.filter(Boolean).join(' · ');
    if(touched.length)$('cleanRows').textContent='After lines affected by trim or conversion: '+touched.slice(0,8).join(', ')
      +(touched.length>8?' and '+countFmt(touched.length-8)+' more.':'.');
  }
  function run(announce=true){
    let a,b;
    try {a=E.source(sourceText('before'));b=E.source(sourceText('after'));}
    catch(err){writeMessage(err.message+' Results below still reflect the previous comparison.',true);stale=true;$('report').disabled=true;$('exportCopy').disabled=true;previewClean();return false;}
    before=a; after=b; result=E.compare(a,b);stale=false;previewClean();
    renderInputs(a,'before'); renderInputs(b,'after');
    const {same,format,text,added,removed}=result.totals;
    $('totalChange').textContent=format+text+added+removed;
    $('formatCount').textContent=format;
    $('textCount').textContent=text+added+removed;
    $('sameCount').textContent=same;
    $('headline').textContent=result.bomChanged?'UTF-8 BOM changed':(format+text+added+removed===0?'Two exact matches':'Separate visible edits from invisible ones');
    $('bomNote').textContent=result.bomChanged?'Before: '+(a.bom?'BOM present':'no BOM')+' · After: '+(b.bom?'BOM present':'no BOM'):'';
    $('workspace').hidden=!result.rows.length;
    renderTrack();renderRows();
    const usable=available();selected=usable.find(i=>result.rows[i].kind!=='same')??usable[0]??0;
    showRow(selected);
    $('report').disabled=false;$('exportCopy').disabled=false;
    if(announce)writeMessage('Compared '+a.lines.length+' before and '+b.lines.length+' after lines.');
    return true;
  }
  function sample(){
    setSide('before',seedA,'exact','Demo · original UTF-8');
    setSide('after',seedB,'exact','Demo · mixed line endings');
    filter='all';$('filter').value='all';run(false);writeMessage('Demo loaded. Try the lime format-only seams.');
  }
  for(const id of sides){
    const ed=$(id), chooser=$(id+'File');
    ed.addEventListener('input',()=>{
      const had=state[id].exact!==null;state[id].exact=null;state[id].epoch++;state[id].pending=false;showOrigin(id);
      $(id+'Metrics').textContent='Edited · compare to update';
      if(had)writeMessage('Edited text now uses browser line endings. Reopen the file to recover exact bytes.');
      else writeMessage('Input edited. Compare to update the results.');
      stale=true;$('report').disabled=true;$('exportCopy').disabled=true;previewClean();
    });
    chooser.addEventListener('change',async()=>{
      const file=chooser.files?.[0]; if(!file)return;
      const token=++state[id].epoch;state[id].pending=true;chooser.value='';previewClean();
      try {
        if(file.size>E.MAX_BYTES)throw Error('Choose a UTF-8 file up to 256 KiB.');
        const raw=E.decode(await file.arrayBuffer()); E.source(raw);
        if(token!==state[id].epoch)return;
        setSide(id,raw,'exact','Exact bytes · '+file.name);run();
      }catch(err){if(token===state[id].epoch){state[id].pending=false;previewClean();writeMessage(err.message,true);}}
    });
  }
  $('demo').addEventListener('click',sample);
  $('clear').addEventListener('click',()=>{
    for(const id of sides)setSide(id,'','edit');
    filter='all';$('filter').value='all';run(false);writeMessage('Inputs cleared.');
    $('before').focus();
  });
  $('compare').addEventListener('click',()=>run());
  $('reveal').addEventListener('change',e=>{reveal=e.target.checked;renderRows();showRow(selected);});
  $('filter').addEventListener('change',e=>{
    filter=e.target.value;renderRows();const a=available();
    if(a.length)showRow(a.includes(selected)?selected:a[0]);
    else showRow(selected);
  });
  function step(d){
    const a=available(), next=d>0?a.find(i=>i>selected):a.filter(i=>i<selected).at(-1);
    if(next!==undefined)showRow(next);
  }
  $('stepPrev').addEventListener('click',()=>step(-1));$('stepNext').addEventListener('click',()=>step(1));
  function download(value,name,mime){
    const u=URL.createObjectURL(new Blob([value],{type:mime}));
    const a=el('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(u),1200);
  }
  $('report').addEventListener('click',()=>{
    download(JSON.stringify(E.safeReport(before,after,result),null,2)+'\n','seamproof-report.json','application/json');
    writeMessage('Exported counts and line numbers only. No file names or text included.');
  });
  $('exportCopy').addEventListener('click',()=>{
    const target=$('exportTarget').value;
    download(E.normalize(after,target),'seamproof-after-'+target.toLowerCase()+'.txt','text/plain;charset=utf-8');
    writeMessage('Exported the after text with '+target+' endings. Other characters are unchanged.');
  });
  $('cleanPanel').addEventListener('toggle',previewClean);
  for(const id of ['cleanEnd','cleanBom','cleanFinal','cleanTrim'])$(id).addEventListener('change',previewClean);
  $('downloadClean').addEventListener('click',()=>{
    if(!stale&&clean?.changed)download(clean.raw,'seamproof-after-clean.txt','text/plain;charset=utf-8');
  });
  sample();
})();

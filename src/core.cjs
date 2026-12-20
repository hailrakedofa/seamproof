/* Seamproof: UTF-8 source, line alignment, diagnostics, and content-free reports. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Seam = api;
})(globalThis, () => {
  'use strict';
  const MAX_BYTES = 262144;
  const MAX_ROWS = 1200;
  const encoder = new TextEncoder();
  const eolKey = { '\r\n':'CRLF', '\n':'LF', '\r':'CR', '':'none' };
  const specials = new Map([
    ['\t','TAB'], ['\u00a0','NBSP'], ['\u2007','FIGURE SPACE'], ['\u202f','NARROW NBSP'],
    ['\u200b','ZWSP'], ['\u200c','ZWNJ'], ['\u200d','ZWJ'], ['\u2060','WORD JOINER'],
    ['\ufeff','BOM'], ['\u00ad','SOFT HYPHEN'], ['\u061c','ALM'], ['\u200e','LRM'], ['\u200f','RLM'],
    ['\u202a','LRE'], ['\u202b','RLE'], ['\u202c','PDF'], ['\u202d','LRO'], ['\u202e','RLO'],
    ['\u2066','LRI'], ['\u2067','RLI'], ['\u2068','FSI'], ['\u2069','PDI'],
    ['\u2028','LINE SEP'], ['\u2029','PARA SEP'], ['\u200a','HAIR SPACE'], ['\u2009','THIN SPACE'],
  ]);
  function mark(c) {
    const n = c.codePointAt(0);
    return specials.get(c) || ((n < 32 || n >= 127 && n <= 159) ? 'U+'+n.toString(16).toUpperCase().padStart(4,'0') : '');
  }
  function decode(bytes) {
    if (bytes.byteLength > MAX_BYTES) throw Error('Choose a UTF-8 file up to 256 KiB.');
    let s;
    try { s = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes); }
    catch { throw Error('This file is not valid UTF-8. No bytes were silently replaced.'); }
    if (s.includes('\0')) throw Error('This file contains NUL bytes. Choose a UTF-8 text document.');
    return s;
  }
  function source(raw) {
    const bytes = encoder.encode(raw).length;
    if (bytes > MAX_BYTES) throw Error('Each input must be at most 256 KiB.');
    const bom = raw.startsWith('\ufeff');
    const text = bom ? raw.slice(1) : raw;
    const lines = [];
    const hist = {LF:0, CRLF:0, CR:0, none:0};
    let tabs = 0, trailingLines = 0, marked = 0, start = 0;
    function line(body, ending) {
      if (lines.length >= MAX_ROWS) throw Error('Each input must have at most 1,200 lines.');
      lines.push({body, ending, num:lines.length+1});
      hist[eolKey[ending]]++;
      if (/[ \t]+$/.test(body)) trailingLines++;
      for (const c of body) if (c === '\t') tabs++; else if (mark(c)) marked++;
    }
    for (const hit of text.matchAll(/\r\n|\r|\n/g)) {
      line(text.slice(start, hit.index), hit[0]); start = hit.index + hit[0].length;
    }
    if (start < text.length) line(text.slice(start), '');
    return {raw, bom, bytes, lines, hist, tabs, trailingLines, marked};
  }
  function family(body) { return body.replace(/[\t \u00a0\u2007\u202f\u2009\u200a]+/g, ' ').trim(); }
  function stripVisible(body) { return Array.from(body).filter(c => c !== ' ' && !mark(c)).join(''); }
  function compare(a, b) {
    const aa=a.lines, bb=b.lines, n=aa.length, m=bb.length, width=m+1;
    const grid=new Uint16Array((n+1)*width);
    const x=aa.map(l=>family(l.body)), y=bb.map(l=>family(l.body));
    for(let i=n-1;i>=0;i--) for(let j=m-1;j>=0;j--) {
      const idx=i*width+j;
      grid[idx]=x[i]===y[j]?grid[idx+width+1]+1:Math.max(grid[idx+1],grid[idx+width]);
    }
    const rows=[];
    let left=[], right=[];
    function push(l,r) {
      let kind='same';
      const flags=[];
      if (!l || !r) { kind=l?'removed':'added'; flags.push(kind); }
      else {
        if(l.body!==r.body) {
          if(stripVisible(l.body)===stripVisible(r.body)) {
            kind='format';
            flags.push('spacing or control');
          } else { kind='text'; flags.push('text'); }
        }
        if(l.ending!==r.ending) { if(kind==='same')kind='format'; flags.push('line ending'); }
      }
      rows.push({l,r,kind,flags});
    }
    function flush() {
      for(let k=0;k<Math.max(left.length,right.length);k++) push(left[k]||null,right[k]||null);
      left=[];right=[];
    }
    let i=0,j=0;
    while(i<n || j<m) {
      if(i<n&&j<m&&x[i]===y[j]) {flush();push(aa[i++],bb[j++]);}
      else if(i<n&&(j===m||grid[(i+1)*width+j]>=grid[i*width+j+1])) left.push(aa[i++]);
      else right.push(bb[j++]);
    }
    flush();
    const totals={same:0,format:0,text:0,added:0,removed:0};
    for(const row of rows) totals[row.kind]++;
    return {rows, totals, bomChanged:a.bom!==b.bom};
  }
  function safeReport(a,b,result) {
    const describe=s=>({bytes:s.bytes,lines:s.lines.length,bom:s.bom,endings:s.hist,tabs:s.tabs,
      linesWithTrailingSpace:s.trailingLines,markedCharacters:s.marked});
    return {schema:'seamproof/1',left:describe(a),right:describe(b),bomChanged:result.bomChanged,
      totals:result.totals,changes:result.rows.filter(r=>r.kind!=='same').map(r=>({
         left:r.l?.num??null,right:r.r?.num??null,kind:r.kind,flags:r.flags,
         leftEnding:r.l?eolKey[r.l.ending]:null,rightEnding:r.r?eolKey[r.r.ending]:null
      }))};
  }
  function normalize(s,target) {
    if (!['LF','CRLF'].includes(target)) throw Error('Choose LF or CRLF.');
    return (s.bom?'\ufeff':'')+s.lines.map(l=>l.body+(l.ending?(target==='LF'?'\n':'\r\n'):'')).join('');
  }
  function cleanCopy(s,{endings='keep',bom='keep',final='keep',trim=false}={}) {
    if (!['keep','LF','CRLF'].includes(endings) || !['keep','add','remove'].includes(bom)
        || !['keep','add','remove'].includes(final) || typeof trim !== 'boolean')
      throw Error('Choose valid cleanup options.');
    const target=endings==='LF'?'\n':endings==='CRLF'?'\r\n':'';
    const counts={converted:0,trimmedLines:0,trimmedChars:0,final:'unchanged',bom:'unchanged'};
    const touched=[];
    let lastEnding='';
    let body=s.lines.map(l=>{
      const ending=l.ending && (target||l.ending);
      const text=trim?l.body.replace(/[ \t]+$/,''):l.body;
      if(lastEnding==='\r'&&text===''&&ending==='\n')
        throw Error('Trimming this blank line would merge CR and LF. Choose LF or CRLF under Line endings.');
      if(ending)lastEnding=ending;
      if(ending!==l.ending)counts.converted++;
      if(text!==l.body){counts.trimmedLines++;counts.trimmedChars+=l.body.length-text.length;}
      if(ending!==l.ending||text!==l.body)touched.push(l.num);
      return text+ending;
    }).join('');
    const endingLength=value=>value.endsWith('\r\n')?2:(value.endsWith('\r')||value.endsWith('\n'))?1:0;
    const finalLength=endingLength(body);
    if(final==='keep'&&finalLength&&!s.lines.at(-1)?.ending)
      throw Error('Trimming the last blank line would expose a final newline. Review the Final newline choice.');
    if(final==='add'&&body&&!finalLength){
      body+=target||lastEnding||'\n';counts.final='added';
    } else if(final==='remove'&&finalLength){
      body=body.slice(0,-finalLength);counts.final='removed';
    }
    const prefix=bom==='keep'?s.bom:bom==='add';
    if(prefix!==s.bom)counts.bom=prefix?'added':'removed';
    const raw=(prefix?'\ufeff':'')+body;
    const tail=body.endsWith('\r\n')?'CRLF':body.endsWith('\n')?'LF':body.endsWith('\r')?'CR':'none';
    return {raw,bytes:encoder.encode(raw).length,changed:raw!==s.raw,counts,touched,tail};
  }
  return {MAX_BYTES,MAX_ROWS,eolKey,decode,source,compare,safeReport,normalize,cleanCopy,mark};
});

'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), E=require('../src/core.cjs');
const compare=(a,b)=>E.compare(E.source(a),E.source(b));
test('splits mixed LF, CRLF, CR, and an unterminated final line',()=>{
  const s=E.source('A\r\nB\rC\nD');
  assert.deepEqual(s.hist,{LF:1,CRLF:1,CR:1,none:1});
  assert.deepEqual(s.lines.map(({body,ending})=>[body,ending]),[['A','\r\n'],['B','\r'],['C','\n'],['D','']]);
});
test('empty, final newline and real blank lines remain distinct',()=>{
  assert.equal(E.source('').lines.length,0);
  assert.equal(E.source('x\n').lines.length,1);
  assert.deepEqual(E.source('x\n\n').lines,['x',''].map((body,i)=>({body,num:i+1,ending:'\n'})));
});
test('exact file decode rejects invalid UTF-8 and NUL bytes',()=>{
  assert.throws(()=>E.decode(new Uint8Array([0xc3,0x28])),/valid UTF-8/);
  assert.throws(()=>E.decode(new Uint8Array([0,1,0])),/NUL/);
  assert.throws(()=>E.decode(new Uint8Array(E.MAX_BYTES+1)),/256 KiB/);
});
test('UTF-8 BOM is separately tracked and counted as three bytes',()=>{
  const value=E.decode(new Uint8Array([239,187,191,88,13,10]));
  assert.equal(value,'\ufeffX\r\n');
  const s=E.source(value);
  assert.equal(s.bom,true); assert.equal(s.bytes,6);
  assert.equal(s.lines[0].body,'X');assert.equal(compare(value,'X\r\n').bomChanged,true);
});
test('Unicode count refers to bytes rather than UTF-16 units',()=>assert.equal(E.source('🧵é').bytes,6));
test('holds tabs, nonbreaking spaces, controls and missing final newline',()=>{
  const s=E.source('a\t\nHere\u00a0it\u200bis\nend');
  assert.equal(s.tabs,1);assert.equal(s.trailingLines,1);assert.equal(s.marked,2);
  assert.equal(s.hist.none,1);
  assert.equal(E.mark('\u202e'),'RLO');
});
test('a visible edit and an ending change can coexist on one row',()=>{
  const c=compare('a=x\n','a=y\r\n');
  assert.deepEqual(c.rows[0].flags,['text','line ending']);
  assert.equal(c.rows[0].kind,'text');
});
test('tab, nonbreaking space, zero-width characters and EOL changes classify as format',()=>{
  for(const [a,b] of [['a b','a\tb'],['a b','a\u00a0b'],['a b','a\u200b b'],['a\n','a\r\n'],['a','a\n']])
    assert.equal(compare(a,b).totals.format,1);
});
test('unrelated line values pair as content changes without losing insertion anchors',()=>{
  const r=compare('a\nx\nb\n','a\ny\nb\nc\n');
  assert.deepEqual(r.rows.map(x=>x.kind),['same','text','same','added']);
  assert.equal(r.rows[3].l,null);
});
test('repeated alignments are deterministic and no lines are dropped',()=>{
  const a='a\nz\na\nz\na\n',b='a\na\nz\n';
  const r=compare(a,b);
  assert.deepEqual(r,compare(a,b));
  assert.deepEqual(r.rows.filter(x=>x.l).map(x=>x.l.num),[1,2,3,4,5]);
  assert.deepEqual(r.rows.filter(x=>x.r).map(x=>x.r.num),[1,2,3]);
});
test('private report contains only known metadata keys and no entered source words or markup',()=>{
  const a=E.source('SENSITIVE_A <b>\n'),b=E.source('SENSITIVE_B <script>\r\n');
  const r=E.safeReport(a,b,E.compare(a,b));
  assert.deepEqual(Object.keys(r),['schema','left','right','bomChanged','totals','changes']);
  assert.equal(JSON.stringify(r).includes('SENSITIVE'),false);
  assert.equal(JSON.stringify(r).includes('<'),false);
  assert.equal(r.changes[0].leftEnding,'LF');assert.equal(r.changes[0].rightEnding,'CRLF');
});
test('normalize changes only line endings, preserves BOM, absence of final EOL',()=>{
  const s=E.source('\ufeffA \r\nB\t\r\u00a0D');
  assert.equal(E.normalize(s,'LF'),'\ufeffA \nB\t\n\u00a0D');
  assert.equal(E.normalize(s,'CRLF'),'\ufeffA \r\nB\t\r\n\u00a0D');
  assert.throws(()=>E.normalize(s,'CR'),/Choose/);
});
test('size and line protections are independent',()=>{
  assert.throws(()=>E.source('x'.repeat(E.MAX_BYTES+1)),/256 KiB/);
  assert.throws(()=>E.source('\n'.repeat(E.MAX_ROWS+1)),/1,200/);
  assert.equal(E.source('x\n'.repeat(E.MAX_ROWS)).lines.length,E.MAX_ROWS);
});
test('3,000 seeded comparisons preserve both originals and correct normalization',()=>{
  let state=527;
  const rand=n=>(state=(Math.imul(state,1664525)+1013904223)>>>0)%n;
  const blocks=['x','y',' ','\u00a0','\u200b','\t','😸','\r','\r\n','\n'];
  function raw(){return Array.from({length:rand(22)},()=>blocks[rand(blocks.length)]).join('');}
  for(let i=0;i<3000;i++){
    const a=raw(),b=raw(),x=E.source(a),y=E.source(b),r=E.compare(x,y);
    for(const [key,s] of [['l',x],['r',y]])assert.equal(r.rows.filter(q=>q[key]).map(q=>q[key].body+q[key].ending).join(''),s.raw);
    assert.equal(E.normalize(y,'LF'),b.replace(/\r\n|\r/g,'\n'));
    assert.equal(Object.values(r.totals).reduce((q,w)=>q+w,0),r.rows.length);
  }
});

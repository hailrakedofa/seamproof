import {readFileSync, writeFileSync} from 'node:fs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf-8');
const dest=new URL('./Seamproof.html',import.meta.url);
const page=read('./src/page.html')
  .replace('/* @styles */',()=>read('./src/style.css').trimEnd())
  .replace('/* @core */',()=>read('./src/core.cjs').trimEnd())
  .replace('/* @app */',()=>read('./src/app.js').trimEnd());
if(process.argv.includes('--check')){
  if(read('./Seamproof.html')!==page)throw new Error('Seamproof.html is out of date');
}else writeFileSync(dest,page);

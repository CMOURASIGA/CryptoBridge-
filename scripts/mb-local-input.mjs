import {ReadOnlyError} from '../src/mb-read-only.mjs';
import {StringDecoder} from 'node:string_decoder';
export async function withLocalInput(stream,reader,transport=fetch){
 const decoder=new StringDecoder('utf8');
 let raw='',size=0,lines=[];
 try{
  for await(const chunk of stream){
   const bytes=Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk);
   size+=bytes.length;
   if(size>8192)throw new ReadOnlyError('INVALID_LOCAL_INPUT');
   raw+=decoder.write(bytes);
  }
  raw+=decoder.end();
  lines=raw.split(/\r?\n/);raw='';
  if(lines.length!==3||lines[2]!==''||!lines[0]||!lines[1]||lines.some(x=>x.includes('\uFFFD')||x.includes('\u0000')))throw new ReadOnlyError('INVALID_LOCAL_INPUT');
  const pending=reader({confirmed:true,clientId:lines[0],clientSecret:lines[1],transport});
  lines.fill('');
  return await pending;
 }finally{raw='';lines.fill('');}
}

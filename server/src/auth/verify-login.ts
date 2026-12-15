import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { ServiceUnavailableException } from '@nestjs/common';

const modulePath = createRequire(process.cwd() + '/package.json').resolve('bcryptjs');
type Job = { password:string; hash:string; resolve:(ok:boolean)=>void; reject:(err:Error)=>void };
const pending: Job[] = [];
let workers=0;
function pump(){
  if (!pending.length || workers>=2) return;
  const worker = new Worker(`
    const {parentPort,workerData}=require('node:worker_threads');
    const bcrypt=require(workerData);
    parentPort.on('message',([value,hash])=>parentPort.postMessage(bcrypt.compareSync(value,hash)));
  `,{eval:true,workerData:modulePath});
  workers++;
  let current:Job|undefined;
  function next(){
    current=pending.shift();
    if(current)worker.postMessage([current.password,current.hash]);
    else void worker.terminate();
  }
  worker.on('message',(ok:boolean)=>{current?.resolve(ok);next()});
  worker.on('error',()=>{current?.reject(new ServiceUnavailableException());current=undefined});
  worker.on('exit',()=>{current?.reject(new ServiceUnavailableException());workers--;pump()});
  next();
}
export function verifyLogin(password:string,hash:string){
  return new Promise<boolean>((resolve,reject)=>{
    if(pending.length>=500)return reject(new ServiceUnavailableException());
    pending.push({password,hash,resolve,reject});pump();
  });
}

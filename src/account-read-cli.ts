import {readAccountDemo} from './account-read-demo.js';
try{console.log(JSON.stringify(readAccountDemo(process.argv[2]==='--demo'),null,2));}catch(e){console.error(e instanceof Error?e.message:String(e));process.exitCode=1;}

import {homedir} from 'node:os';
import {join} from 'node:path';
import {createPanel} from './local-paper-panel.js';
const server=createPanel(join(homedir(),'.cryptobridge-paper-v03'));
server.on('error',e=>{console.error(e.message);process.exitCode=1;});
server.listen(4783,'127.0.0.1',()=>console.log('Painel local: http://127.0.0.1:4783/ | Ctrl+C encerra somente o painel.'));

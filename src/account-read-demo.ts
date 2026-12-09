import {PRIVATE_ACCOUNT_ENABLED,TRADING_ENABLED} from './domain.js';
const responses={
 balances:[{asset:'BRL',available:'1000.00',locked:'0.00'},{asset:'BTC',available:'0.00100000',locked:'0.00000000'}],
 history:{items:[{id:'DEMO-001',instrument:'BTC-BRL',side:'buy',status:'filled',filledQty:'0.001',limitPrice:300000}]}
};
export function readAccountDemo(enabled=false){
 if(!enabled)throw Error('ACCOUNT_DEMO_DISABLED');
 return {source:'MOCK_ONLY',privateAccountEnabled:PRIVATE_ACCOUNT_ENABLED,tradingEnabled:TRADING_ENABLED,balances:structuredClone(responses.balances),history:structuredClone(responses.history.items)};
}

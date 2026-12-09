# Teste manual MB somente leitura

Desligado por padrão. Não integra MCP, painel, simulador ou diário. Executar pessoalmente em Windows com Node.js 22+, em terminal confiável sem transcrição, gravação de tela, debug ou redirecionamento de saída. Não compartilhar credenciais, token, saldos ou histórico no chat. Não usar conta real em CI.

## Antes de executar

Digite diretamente www.mercadobitcoin.com.br no navegador. Configurações > Integrações > Chaves de API. Localize a chave existente e confirme que a permissão efetiva é somente leitura, sem negociação, cancelamento, transferência ou saque. Se a interface não demonstrar isso claramente, consulte o suporte oficial e não execute. Não teste permissões enviando pedidos de escrita. O OAuth documenta scope=global; não significa que a chave é somente leitura. Chaves anteriores a 02/11/2026 foram desativadas conforme comunicado oficial; não tente reativá-las.

## Execução

Na pasta do projeto, com develop atualizada:
```powershell
powershell -NoProfile -File .\scripts\mb-read-only.ps1
```
Confirme SOMENTE-LEITURA apenas após verificar o site. Digite identificador e segredo nos prompts mascarados. Não cole no comando, chat, arquivo ou variável de ambiente. Se a política de execução impedir o script, não desative políticas corporativas; peça autorização local. O processo Node recebe as entradas por pipe local, não por argumentos. Não há persistência intencional. SecureString é convertido temporariamente em texto para a autenticação: memória gerenciada, paginação e dumps do sistema não têm garantia de apagamento imediato. Encerre o terminal após o teste; não use transcrição, captura de tela ou ambiente compartilhado.

## Lista fechada de solicitações

Origem exclusiva https://api.mercadobitcoin.net; TLS padrão, sem redirecionamentos, timeout de 15 s por chamada, sem retry.
- POST /api/v4/oauth2/token, application/x-www-form-urlencoded, grant_type=client_credentials, scope=global, client_id e client_secret.
- GET /api/v4/accounts
- GET /api/v4/accounts/{accountId}/balances
- GET /api/v4/accounts/{accountId}/orders?size=20

O identificador de conta provém da própria resposta autenticada. Se houver mais de uma conta ou identificador inválido, interrompe sem escolher arbitrariamente. Não há métodos de escrita financeira. Dados aparecem apenas no terminal local: saldo disponível, retido e total, e até 20 ordens recentes (mercado, lado, status, quantidade, preenchimento e horário UTC). Não é extrato completo de movimentações. Compare com Carteira e histórico de ordens no site, na mesma conta e período. Não confunda saldo disponível com total. Nenhuma prova de autenticação real foi realizada no desenvolvimento.

401: autenticação inválida/expirada; 403: acesso negado; interrompe no primeiro erro, sem tentar contornar. Outros erros exibem código fixo sem corpo da resposta. Se o formato mudar, falha fechada.

## Revogação

No site, Configurações > Integrações > Chaves de API; localize a chave, use a opção de exclusão e confirme pelo autenticador 2FA conforme instruções oficiais. Não presuma que excluir a chave revoga instantaneamente um token já emitido: consulte o suporte MB se precisar confirmar invalidação de sessões. Não é necessário compartilhar a chave para solicitar orientação.

## Teste fictício

`node --test tests/mb-read-only.test.mjs` usa transporte injetado e respostas fictícias, sem rede. O workflow MB read-only mock executa apenas esse teste e valida sintaxe PowerShell, não solicita entrada nem autentica.

Fontes oficiais consultadas em 09/12/2026:
- https://api.mercadobitcoin.net/api/v4/docs
- https://central.ajuda.mercadobitcoin.com.br/wiki/spaces/TF/pages/667811896
- https://www.mercadobitcoin.com.br/api
- https://central.ajuda.mercadobitcoin.com.br/wiki/spaces/TF/pages/2968387585/Perguntas%2BFrequentes

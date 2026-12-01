# Contatos no rodapé

LinkedIn e GitHub ficam em `src/data/portfolio.ts`. O rodapé passa o endereço público de contato ao botão “Copiar e-mail”, que usa a Clipboard API diretamente no navegador. A cópia exige um contexto seguro e acesso à área de transferência. O botão confirma a cópia apenas quando a API sinaliza sucesso.

## Solicitações de celular

O formulário aceita celular brasileiro com DDD válido e nove dígitos iniciados por 9. A máscara é progressiva e aceita colagem com `+55`; o servidor valida novamente e normaliza para E.164 (`+55` + DDD + número). A lista de DDDs segue a [relação oficial da Anatel](https://www.anatel.gov.br/Portal/verificaDocumentos/documento.asp?assuntoPublicacao=null&caminhoRel=null&documentoPath=telefonia_fixa%2Fstfc%2Fcod_prestadoras%2Flista_csp_codigos_nacionais.pdf&filtro=1&numeroPublicacao=141766). Validação de formato não confirma titularidade nem disponibilidade da linha.

O formulário usa a conexão Atlas existente. O servidor lê `MONGODB_URI`, `MONGODB_DB` e `BETTER_AUTH_SECRET` (pelo menos 32 caracteres). O banco deve permitir criar coleções e índices e suportar transações (Atlas ou replica set).

Novos documentos em `contactRequests` guardam `_id`, `encryptedPhone`, `createdAt` e `status: "pendente"`. A versão 1 de `encryptedPhone` contém `version`, `ciphertext`, `iv` e `tag`. O servidor cifra o telefone normalizado com AES-256-GCM, IV aleatório de 12 bytes por operação e tag de 16 bytes. Base64 representa os bytes cifrados, o IV e a tag. Após o atendimento, o documento recebe `status: "atendida"` e `attendedAt`.

`/admin/solicitacoes` lista 50 registros por página, com paginação por identificador. A página, a leitura e cada marcação no servidor exigem a identidade administrativa GitHub já configurada. A descriptografia ocorre no servidor, depois de confirmar essa autorização. Durante a transição, o painel também pode ler o campo legado `phone` após autorizar o administrador. Marcar como atendida altera o status e registra a data do atendimento.

## Chaves de servidor

Execute o comando abaixo localmente duas vezes, usando um valor diferente para cada variável. Configure as chaves em `.env.local` ou no gerenciador de segredos do ambiente. Cada valor deve ser Base64 padrão canônico de exatamente 32 bytes, com ou sem o sinal `=` final. Mantenha os valores fora do Git e de logs.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

- `CONTACT_PHONE_ENCRYPTION_KEY` cifra e decifra os telefones. Se estiver ausente ou inválida, o envio falha antes de gravar a solicitação. Guarde a chave com acesso restrito. Perder ou trocar a chave sem migrar os dados torna ilegíveis os registros cifrados com ela.
- `CONTACT_PHONE_DEDUP_KEY` gera o HMAC usado para reconhecer envios repetidos. Use uma chave independente da chave AES e do segredo do Better Auth.

## Migração manual dos registros antigos

Execute os comandos na raiz do repositório, com Node.js 22.18 ou superior. Confirme que as variáveis de conexão apontam para o banco pretendido. O utilitário lê a configuração do ambiente e de `.env.local`.

```bash
node --conditions=react-server scripts/migrate-contact-phones.cjs --check
```

`--check` conta documentos que ainda têm o campo `phone`. Antes de aplicar a migração, interrompa instâncias da versão antiga que ainda gravam esse campo e configure `CONTACT_PHONE_ENCRYPTION_KEY` com o mesmo valor usado pelo servidor da aplicação. Execute manualmente:

```bash
node --conditions=react-server scripts/migrate-contact-phones.cjs --apply
```

Para cada documento legado válido, o MongoDB adiciona o campo cifrado e remove `phone` em uma única atualização atômica com confirmação por maioria. O comando preserva os demais campos, ignora registros já migrados e pode ser repetido após uma interrupção. Documentos com dados inválidos ou com os dois formatos interrompem a operação para revisão. Rode `--check` novamente para confirmar que o total restante é zero. A migração atua na coleção atual. Backups ou cópias anteriores podem conter os valores legados.

## Proteções e limites

- Server Action com verificação de origem do Next.js, campo honeypot e validação no servidor. Não existe endpoint de envio de e-mails.
- Limitação persistida em `contactRateLimits`, com incremento atômico: 5 tentativas por navegador e 60 globais por janela fixa de 15 minutos. A janela fixa pode permitir uma rajada na mudança de janela. A identidade do navegador é um cookie assinado, HttpOnly e SameSite=Strict, Secure em HTTPS. Apagar cookies não contorna a cota global.
- Se houver proxy confiável, `CONTACT_TRUST_PROXY=true` também habilita 10 tentativas por IP por janela. Só ative quando o proxy sobrescrever o cabeçalho `X-Forwarded-For`; sem essa garantia, mantenha `false`. Não há confiança implícita em cabeçalhos enviados pelo visitante. Não são armazenados IPs em texto: as chaves usam HMAC com segredo do servidor.
- `contactRequestDedup` impede solicitações repetidas para o mesmo número por 15 minutos. Novas reservas usam o HMAC com a chave dedicada. Reservas legadas ainda válidas continuam sendo consultadas até expirarem. A reserva de duplicação e a inserção são confirmadas na mesma transação. As cotas incluem tentativas inválidas e permanecem registradas quando uma solicitação falha.
- Índices TTL limpam cotas e reservas expiradas; a validade é conferida por data mesmo antes da remoção assíncrona do MongoDB. Solicitações não recebem TTL automático. Revise e remova registros do banco quando deixarem de ser necessários.
- Números não são incluídos em logs da aplicação, mensagens de erro ou respostas de sucesso. Falha de conexão ou confirmação mantém o número no formulário e não mostra sucesso.

Essas proteções limitam abuso básico; não são uma solução completa contra ataques distribuídos. Não há envio automático, serviços novos ou dependências adicionadas.

## Verificação

`pnpm lint`, `pnpm exec next typegen`, `pnpm exec tsc --noEmit`, `pnpm build` e `node --test tests/contact.test.cjs tests/contact-phone-encryption.test.cjs`. Em PowerShell com política restrita, use `pnpm.cmd`.

O teste integrado opt-in pode ser executado com `RUN_CONTACT_INTEGRATION=1` e `node --test tests/contact.integration.cjs`. Usa coleções temporárias com prefixo aleatório no banco configurado e números fictícios; não altera solicitações reais. Isola a identidade na fronteira do serviço e não substitui login OAuth no navegador. Nenhum número é impresso.

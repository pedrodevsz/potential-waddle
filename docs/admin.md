# Administração dos projetos

O login fica em `/login` e a área protegida em `/admin`. Não há cadastro público ou login por senha. Apenas a identidade GitHub cujo ID numérico corresponde a `ADMIN_GITHUB_ID` pode entrar. Configuração ausente fecha o acesso. As imagens podem ser enviadas ao ImageKit ou cadastradas por URL HTTPS.

## Dependências

- Better Auth e `@better-auth/mongo-adapter`: OAuth GitHub, sessões persistidas, cookies HttpOnly, verificação de origem/CSRF e revogação no logout. A autorização compara o ID do provedor em cada operação, além de restringir o callback OAuth.
- `mongodb`: driver oficial, pool reutilizado no servidor e operações com ObjectId.
- Zod: validação estrita dos campos, limites, URLs e identificadores no servidor.
- `server-only`: impede importar módulos privados no bundle do navegador.

As versões resolvidas estão no `pnpm-lock.yaml`. A integração ImageKit usa a API REST oficial com `fetch`, `FormData` e `XMLHttpRequest` nativos; não adiciona dependências.

## Configuração local

1. Use Node.js 20.19 ou superior e instale com `pnpm install --frozen-lockfile`.
2. Copie `.env.example` para `.env.local` e preencha os campos abaixo. Não envie os segredos por chat nem os versione.
3. Execute `pnpm dev` e abra `/login`.

Reinicie o servidor depois de alterar as variáveis de ambiente.

| Variável | Uso |
| --- | --- |
| `MONGODB_URI` | String de conexão fornecida pelo Atlas, com usuário e senha percent-encoded. |
| `MONGODB_DB` | Nome do banco da aplicação, por exemplo `portfolio`. Letras, números, `_` e `-`, até 63 caracteres. |
| `BETTER_AUTH_URL` | Origem do app. Local: `http://localhost:3000`. Produção: a origem HTTPS real. |
| `BETTER_AUTH_SECRET` | Segredo aleatório de pelo menos 32 caracteres. |
| `GITHUB_CLIENT_ID` | Client ID da OAuth App GitHub. |
| `GITHUB_CLIENT_SECRET` | Client secret da OAuth App, somente no servidor. |
| `ADMIN_GITHUB_ID` | ID numérico estável da sua conta GitHub, sem espaços. |
| `IMAGEKIT_PUBLIC_KEY` | Chave pública da conta ImageKit, configurada no servidor. |
| `IMAGEKIT_PRIVATE_KEY` | Chave privada ImageKit com permissão de leitura, upload e exclusão. Nunca vai ao navegador. |
| `IMAGEKIT_URL_ENDPOINT` | Endpoint HTTPS de entrega da mesma conta, sem query, hash ou barra final obrigatória. |

Gere um segredo local com `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` e guarde-o somente no arquivo privado. Não use valores de exemplo como segredos.

### GitHub

Crie uma OAuth App em GitHub Settings → Developer settings → OAuth Apps. Configure a homepage para a origem local e o callback como `http://localhost:3000/api/auth/callback/github`. Se usar outra porta, atualize as duas URLs e `BETTER_AUTH_URL`. Para uma origem HTTPS futura, configure uma OAuth App adequada a essa origem; esta tarefa não publica o site.

Obtenha o campo `id` do perfil da conta pela API oficial `GET https://api.github.com/users/SEU_USERNAME` e coloque somente esse número em `ADMIN_GITHUB_ID`. Não use `login`, e-mail nem nome exibido. A conta não precisa ter e-mail público; a OAuth App solicita o escopo necessário ao provedor.

O primeiro login autorizado provisiona a conta interna do administrador. As demais identidades são rejeitadas antes da criação do usuário. Vincular contas está desativado. O login usa os escopos GitHub `read:user` e `user:email` da integração, com escopos adicionais bloqueados no servidor. Cookies são HttpOnly e SameSite=Lax e usam Secure em HTTPS. Sessões duram oito horas e podem ser renovadas após uma hora de uso. A sessão é verificada no banco, sem cache de cookie. Alterar o ID autorizado retira o acesso da conta anterior nas operações seguintes. O logout revoga a sessão. Habilite a autenticação de dois fatores na conta GitHub do administrador.

Rotas HTTP de cadastro, vinculação e obtenção de tokens OAuth não são expostas pelo adaptador da aplicação. Os tokens do provedor permanecem criptografados no servidor. O segredo da aplicação deve ser estável entre reinícios e instâncias.

### MongoDB Atlas

Crie um cluster, um usuário de banco dedicado e conceda `readWrite` somente ao banco escolhido. Autorize o IP de desenvolvimento em Network Access; para uma hospedagem futura, autorize apenas os endereços necessários. Não é preciso abrir a rede para todos os IPs.

Em Connect → Drivers, copie a URI SRV e substitua usuário/senha localmente. Senhas com caracteres especiais devem ser codificadas para URL. Use `MONGODB_DB` para selecionar o banco. O cliente é reutilizado entre requisições, tem pool limitado e timeouts; falhas de conexão permitem nova tentativa.

O adaptador de autenticação cria suas coleções e índices, exigindo permissões de criação de índice. O Atlas oferece replica set para as transações de autenticação. A coleção `projects` armazena apenas título, imagens, repositório, tecnologias e datas; `_id` é gerado pelo driver MongoDB durante a inserção. Não há migração automática dos demonstrativos.

## Projetos e formulários

- Título: 1–120 caracteres após remover espaços nas extremidades.
- Imagens: 1–5, cada uma com `id` estável (até 80 caracteres), `src` HTTPS pública (até 2048 caracteres) e `alt` obrigatório (até 300 caracteres). IDs não podem se repetir no projeto.
- Repositório: URL HTTPS pública obrigatória, até 2048 caracteres.
- Tecnologias: 1–20 itens únicos, até 40 caracteres cada. No formulário, separe por vírgulas ou linhas.
- `createdAt` e `updatedAt`: datas geradas no servidor; não são campos editáveis.

Adicione, remova e ordene as imagens pelo formulário. A primeira é a capa. As URLs devem ser de imagens públicas hospedadas em serviço adequado; os documentos não recebem binários nem base64. Usuário/senha embutidos em URLs e destinos locais/privados são rejeitados. As imagens HTTPS são carregadas diretamente pelo navegador, sem proxy aberto de imagens no servidor. Sua disponibilidade depende do serviço de origem.

### Upload no ImageKit

Configure as três variáveis ImageKit no `.env.local` e reinicie o servidor. O endpoint deve entregar os arquivos da Media Library dessa conta; a aplicação usa a pasta `/portfolio-projects`. A chave deve permitir listar/buscar, enviar e excluir arquivos nessa pasta. Não configure upload público. Caso o plano use políticas de pasta, elas também devem permitir JPEG/PNG/WebP de até 5 MB.

Selecione os arquivos no formulário. Cada envio mostra progresso até chegar ao servidor e, em seguida, o estado de processamento no ImageKit. A prévia aparece antes de salvar; o texto alternativo é obrigatório. Reordene com Subir/Descer. A primeira imagem é a capa. O limite de cinco inclui imagens por URL e envios pendentes/com erro. Remova ou tente novamente os erros antes de salvar. O servidor verifica assinaturas dos arquivos, limita a leitura a 5 MiB e também envia restrições de MIME e tamanho verificadas pelo ImageKit. SVG, GIF e base64 não são aceitos como imagens enviadas.

`POST /api/admin/images` exige sessão administrativa e a origem configurada em `BETTER_AUTH_URL`. As operações de rascunho, remoção e limpeza também verificam a identidade no servidor. Não são fornecidos tokens de upload genéricos ao navegador. A chave privada só é usada no servidor para chamadas HTTPS à API oficial. Em uma hospedagem futura, o proxy/plataforma também deverá aceitar requisições de até 5 MiB e tempo suficiente para processá-las; nenhum limite da plataforma é alterado por esta integração.

O envio cria apenas metadados temporários nas coleções `projectUploadDrafts` e `projectUploads`, sem alterar `projects`. Ao clicar em Salvar, a associação de `id`, `src`, `alt` e `fileId` e a atualização do projeto ocorrem em uma transação MongoDB (Atlas/replica set necessário). A ordem do array é a ordem da galeria. URLs antigas sem `fileId` continuam funcionando e não autorizam exclusões no provedor.

Remover um upload novo registra cancelamento e tenta excluir o arquivo imediatamente. Um envio ainda em processamento é limpo assim que terminar ou na próxima execução da limpeza, após a janela de processamento. Remover uma imagem já salva apenas altera o formulário: a exclusão só é enfileirada após o salvamento ou a exclusão do projeto confirmados. Antes de excluir no provedor, o servidor consulta referências em todos os projetos. O cliente nunca autoriza uma exclusão enviando um `fileId` arbitrário.

Falhas antes de confirmar o salvamento preservam o formulário e os uploads prontos, permitindo nova tentativa sem reenviar os arquivos. Um envio cuja resposta se perdeu é recuperado por identificador, tag e caminho gerados no servidor; não sobrescreve arquivos existentes. Se ainda estiver processando, aguarde a janela indicada antes de tentar novamente.

**Limpeza de abandonados:** rascunhos não salvos expiram após 24 horas. A varredura processa até cinco registros por execução e acontece após operações de escrita ou pelo botão “Limpar uploads abandonados”. Registros com falha ficam no banco para nova tentativa, e o botão informa pendências. Os metadados permanecem disponíveis para confirmar a associação antes de remover o arquivo. Rascunhos expirados há mais de sete dias podem ser descartados, preservando o registro do arquivo. Exclusões no ImageKit podem continuar visíveis no cache CDN por algum tempo.

Os formulários preservam o preenchimento em caso de falha e bloqueiam envios simultâneos. A exclusão abre um diálogo com o título do projeto; se o título tiver mudado, a exclusão é rejeitada para evitar confirmar um projeto desatualizado.

## Portfólio público e cache

A seção pública lê exclusivamente os projetos persistidos, preservando a galeria de folhas. Banco vazio mostra uma mensagem de lista vazia. Banco indisponível ou sem configuração mostra uma falha de carregamento; não substitui dados por exemplos. Apagar o último projeto mantém a lista vazia.

Somente as leituras públicas são cacheadas, com tag `portfolio-projects` e revalidação periódica de 60 segundos. As Server Actions invalidam imediatamente essa tag com `updateTag` e revalidam `/` e `/admin` depois de uma gravação confirmada. Leituras administrativas não compartilham cache de dados pessoais.

## Verificação

```sh
pnpm lint
pnpm exec next typegen
pnpm exec tsc --noEmit
pnpm build
```

Em Windows com execução de scripts PowerShell desativada, use `pnpm.cmd`. Os testes de domínio e bloqueios podem ser executados com `node --test tests/admin.test.cjs`.

Execute `node --test tests/admin.test.cjs tests/uploads.test.cjs` para validação de domínio, assinaturas e autorização. O teste `tests/imagekit.integration.cjs` é opt-in: defina `RUN_IMAGEKIT_INTEGRATION=1` e rode `node --test tests/imagekit.integration.cjs`. Ele lê `.env.local` sem imprimir valores, cria coleções de teste com prefixo aleatório no banco configurado e imagens temporárias no ImageKit, valida gravações/limpeza e remove apenas seus recursos ao terminar. A conta do banco precisa poder criar e excluir essas coleções. Esse teste isola a identidade autenticada na fronteira de serviço: verifica os serviços reais, mas não substitui login OAuth nem teste ponta a ponta com sessão no navegador. Sem a variável de opt-in, é ignorado.

Para a validação integrada, configure credenciais reais e confira: login da conta autorizada e rejeição de outra conta; acesso direto a páginas e ações sem sessão; sessão expirada; criação, edição e exclusão persistidas após recarregar/reiniciar; portfólio atualizado após cada alteração; banco vazio após excluir o último projeto; falha de conexão e restauração; formulários por teclado, toque, mobile e desktop. Testes unitários com dependências isoladas não substituem essa validação real.

Referências: [Better Auth com Next.js](https://better-auth.com/docs/integrations/next), [GitHub](https://better-auth.com/docs/authentication/github), [adaptador MongoDB](https://better-auth.com/docs/adapters/mongo) e [updateTag do Next.js](https://nextjs.org/docs/app/api-reference/functions/updateTag).

ImageKit: [upload e parâmetros](https://imagekit.io/docs/integration/javascript), [restrições verificadas pelo provedor](https://imagekit.io/docs/dam/path-policy), [permissões de API](https://imagekit.io/docs/api-keys) e [referência oficial de upload/exclusão](https://github.com/imagekit-developer/imagekit-nodejs/blob/master/src/resources/files/files.ts).

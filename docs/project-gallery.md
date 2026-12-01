# Galeria dos projetos

Os projetos públicos agora vêm do MongoDB. Configure suas imagens na área `/admin`, conforme [a documentação administrativa](admin.md). O formulário exige de 1 a 5 imagens por projeto; não utiliza as listas demonstrativas de `src/data/portfolio.ts`.

Para ativar a galeria, adicione de **1 a 5 objetos** com:

- `id`: identificador estável e único dentro do projeto; mantenha-o ao reordenar imagens.
- `src`: URL HTTPS pública de uma imagem hospedada em serviço externo, sem credenciais embutidas.
- `alt`: descrição curta do conteúdo relevante da imagem, sem repetir apenas o título do projeto.

A validação administrativa rejeita zero ou mais de cinco imagens, identificadores vazios ou repetidos, URLs inseguras e descrições vazias. O componente ainda suporta caminhos locais para prévias legadas, mas eles não são aceitos no cadastro administrativo. Com uma imagem, a prévia é estática e não apresenta controles. Com duas a cinco, o arraste horizontal ou o botão “Próxima imagem” levam a imagem frontal ao fim da pilha, de forma circular.

O gesto vertical continua disponível para rolar a página. Arrastes curtos, cancelados ou com perda de captura retornam à posição inicial. Apenas a imagem frontal é exposta aos leitores de tela; a posição aparece como “Imagem 2 de 5”. A navegação por botão tem foco visível. Movimento reduzido desativa as transições; sem JavaScript, a primeira imagem permanece visível.

As imagens ocupam a proporção da prévia e usam `object-fit: cover`. Escolha capturas que tolerem esse enquadramento. O componente reserva espaço para os deslocamentos e rotações da pilha.

## Pendência de conteúdo

As imagens de referência de layout não são projetos reais e não são migradas para o banco. Até que existam projetos cadastrados, um banco vazio mostra a lista vazia; conexão ausente ou indisponível mostra um erro. As imagens HTTPS são carregadas diretamente do serviço de origem pelo navegador, sem um proxy de imagens aberto no servidor.

## Verificação

Use pnpm e os scripts existentes:

```sh
pnpm lint
pnpm exec next typegen
pnpm exec tsc --noEmit
pnpm build
```

Além dos comandos, confira galerias com 1, 2 e 5 imagens reais: gesto completo e curto, cancelamento, perda de captura, ciclo, teclado, movimento reduzido, ausência de JavaScript e rolagem vertical por toque.

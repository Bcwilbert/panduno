# Publicar a landing

O site no ar é uma cópia de `apps/landing` em `/srv/panduno-gestao/landing/site`. Troque o conteúdo dessa pasta, nunca a pasta: ela está montada no nginx.

## A venda dos kits

No repositório, as páginas dos kits (`preco-certo`, `texto-certo` e `motion-no-papo`) ficam sempre em lista de espera. A venda é aberta só na cópia do servidor, pelo `venda.py`, que põe o link de pagamento, os dados de quem vende e os textos e botões da venda aberta. O `fechar` devolve a página como está no repositório. Este repositório é público: **não traga a página do servidor para cá**.

Copiar `apps/landing/preco-certo`, `apps/landing/texto-certo` ou `apps/landing/motion-no-papo` por cima **volta aquela página para a lista de espera**. Se a venda estava aberta, abra de novo logo depois de copiar.

Antes de abrir, `/srv/panduno-gestao/landing/venda.json` precisa existir, com permissão 600:

```json
{"nome": "...", "cpf": "000.000.000-00", "endereco": "..."}
```

Os comandos rodam da raiz do repositório. O script vai pela conexão e não fica no servidor. Cada página abre e fecha em separado, com o próprio link de pagamento e os mesmos dados de quem vende.

```sh
# abrir (ou abrir de novo depois de publicar)
ssh root@SERVIDOR python3 - abrir preco-certo https://buy.stripe.com/... < infra/landing/venda.py

# voltar para a lista de espera
ssh root@SERVIDOR python3 - fechar preco-certo < infra/landing/venda.py
```

Rodar de novo não duplica nada e atualiza a página aberta por uma versão antiga do script. Para outro kit, troque `preco-certo` por `texto-certo` ou `motion-no-papo`. O nome da página é obrigatório. Se faltar um dado, se o link já estiver na outra página ou se a página estiver diferente da esperada, o script para sem mudar nada.

O Motion no Papo só aparece em `/links/` com a venda aberta: o script mostra e esconde o item. Copiar `apps/landing/links` por cima esconde o item de novo. Nesse caso, rode o `abrir motion-no-papo` outra vez.

Mudou o preço do Motion no Papo? Ele está em `cookies.js` e em cinco lugares de `motion-no-papo/index.html`: a descrição, a linha embaixo do primeiro botão, o cartaz de "Três jeitos", o selo do preço e o botão que acompanha a rolagem.

Trocar um negócio do mural do Motion no Papo? Em `motion-no-papo/index.html`, troque o `<li>` dele no `painel`: vídeo, nome e trecho do pedido. O mural é um vídeo só, com os 12 na ordem da lista, então grave de novo o painel do celular (3 colunas por 4 linhas) e o do computador (6 por 2), com as capas. Dê nome novo aos arquivos: o navegador guarda as capas por 7 dias.

Mudou a página de um kit? Rode `python3 infra/landing/test_venda.py` antes de publicar. Na do Kit Texto Certo, rode também `python3 infra/landing/test_texto.py`: ele falha se mudar uma palavra das respostas da IA ou das quatro mensagens.

O preço dos três kits também está nos cartões da página inicial: `index.html`, seção `prontas`. O `venda.py` não mexe nela. Se a venda de um kit ficar fechada, o cartão dele continua ali, com preço e embaixo do selo "Já à venda": tire o `<li>` dele à mão.

## Aviso de cookies e pixel da Meta

Tudo fica em `apps/landing/cookies.js`, em duas linhas no alto do arquivo:

```js
const PIXEL = ''; // número do pixel, só dígitos
const DESDE = ''; // dia em que ligou: '5 de janeiro de 2027'
```

Com uma das duas vazia, nada aparece e nada é pedido à Meta. **Para ligar**, preencha as duas e publique só esse arquivo. O aviso, o link "Cookies" e os textos da Política de Privacidade trocam juntos, porque os dois textos já estão na página e é esse arquivo que escolhe qual mostrar. O navegador pode levar até 5 minutos para pegar a versão nova. **Para desligar**, esvazie `PIXEL` e publique de novo. O número do pixel não é segredo: ele aparece para qualquer visitante.

No checklist e nas ideias em teste, quem se cadastra sem ter respondido ao aviso vê uma janelinha com a pergunta, logo depois do cadastro. Com o "Aceito", o pixel liga e o cadastro que acabou de acontecer é enviado, uma vez só. A página pede a janelinha com `data-cookies-cadastro` no `main`; o resto fica em `cookies.js`, e o visual em `styles.css`. Publique o `styles.css` antes dos outros dois.

No Gerenciador de Eventos da Meta, deixe desligada a correspondência avançada automática. Ela leria nome e telefone dos formulários, e a política promete que isso não é enviado.

A venda e o pixel não dependem um do outro: o `venda.py` só mexe nas páginas dos kits, e o pixel só em `cookies.js`. Podem ser ligados em qualquer ordem.

## Códigos nos anúncios

Use só letra minúscula, número, hífen e sublinhado, com até 80 caracteres em cada código. O que foge disso é descartado, e o cadastro chega sem aquele código:

`https://panduno.com.br/checklist/?utm_source=meta&utm_medium=pago&utm_campaign=f1-checklist&utm_content=a1-abertura`

Com a venda aberta, o botão de compra leva a campanha e a peça para a Stripe no campo `client_reference_id`, unidas por sublinhado: `f1-checklist_a1-abertura`. Ele aparece na sessão de checkout da compra, na Stripe. A central não guarda esse campo.

A central nova precisa estar no ar antes de o anúncio começar. A antiga aceita o cadastro, mas ignora a origem.

## Ferramentas grátis

`calculadora-do-prato` e `resposta-certa` cadastram sem o nome do restaurante. **Publique a central antes das duas páginas**: a antiga recusa esse cadastro, e a pessoa vê o resultado sem que o contato chegue.

As taxas do iFood da calculadora estão na página, em "Onde você vende", no campo de pagamento online, no exemplo e em "Como a conta é feita". Mudou a taxa? Mude ali e na planilha do kit no mesmo dia.

A conta "Agora faça a do seu prato", em `preco-certo`, é a mesma da calculadora, com as mesmas taxas. Elas estão em `preco-certo/conta.js` e nas letras pequenas da página, com o mês em que valem. Mudou a taxa ou a conta? Mude nas duas páginas e rode `node infra/landing/test_conta.mjs`: ele falha se elas derem resultados diferentes.

## Avisos em vídeo

`avisos` usa o formulário de `checklist/checklist.js`. Publique, nesta ordem, `checklist`, `assets/avisos`, `avisos` e `links`. Com o `checklist.js` antigo, o formulário dos avisos não funciona. O navegador pode levar até 5 minutos para pegar o novo.

**O `nginx.conf` vai antes da página.** Dentro do Instagram, no Android, o toque em baixar abre o Chrome. É o cabeçalho `Content-Disposition: attachment`, só nos vídeos de `/assets/avisos/`, que faz o Chrome salvar em vez de tocar.

Basta recarregar o nginx dentro do serviço que está rodando. **Não recrie o serviço:** isso apaga o registro das visitas. Grave o conteúdo no mesmo arquivo, com `cat >`: ele está montado sozinho no serviço, e um arquivo novo no lugar (`mv`, `rsync`) não é visto.

```sh
ssh root@SERVIDOR 'cat > /srv/panduno-gestao/landing/nginx.conf' < infra/landing/nginx.conf
ssh root@SERVIDOR 'C=$(docker ps -qf volume=/srv/panduno-gestao/landing/nginx.conf); docker exec $C nginx -t && docker exec $C nginx -s reload'
```

Depois de copiar `assets/avisos`, confira. O primeiro endereço mostra o cabeçalho; o segundo, nada:

```sh
curl -sI https://panduno.com.br/assets/avisos/abrimos-no-feriado.mp4 | grep -i content-disposition
curl -sI https://panduno.com.br/assets/motion/oferta-2.mp4 | grep -i content-disposition
```

No celular, o botão carrega o vídeo logo depois do cadastro e abre o menu de compartilhar. No computador ele só baixa, porque ali o menu não salva o arquivo. Trocou um vídeo? Mantenha o nome do arquivo: ele é o nome que a pessoa recebe.

## Ideias em teste

As páginas de `ideias/` são iguais em tudo, menos no texto: mudou uma, mude as três. Elas ficam fora da busca (`noindex`) e nenhuma outra página leva a elas.

O toque em "Quero ser avisado" pede o arquivo vazio `toque.txt` da mesma pasta, uma vez por visita. Para contar os toques, procure `/ideias/reajuste/toque.txt`, `/ideias/folgas/toque.txt` e `/ideias/promocao/toque.txt` no registro do nginx. Os cadastros chegam à central com o interesse "Ideia: " e o nome da ideia.

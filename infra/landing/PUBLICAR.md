# Publicar a landing

O site no ar é uma cópia de `apps/landing` em `/srv/panduno-gestao/landing/site`. Troque o conteúdo dessa pasta, nunca a pasta: ela está montada no nginx.

## A venda do Kit Preço Certo

No repositório, a página do kit fica sempre em lista de espera. A venda é aberta só na cópia do servidor, pelo `venda.py`, que põe o link de pagamento e os dados de quem vende. Este repositório é público: **não traga a página do servidor para cá**.

Copiar `apps/landing/preco-certo` por cima **volta a página para a lista de espera**. Se a venda estava aberta, abra de novo logo depois de copiar.

Antes de abrir, `/srv/panduno-gestao/landing/venda.json` precisa existir, com permissão 600:

```json
{"nome": "...", "cpf": "000.000.000-00", "endereco": "..."}
```

Os comandos rodam da raiz do repositório. O script vai pela conexão e não fica no servidor.

```sh
# abrir (ou abrir de novo depois de publicar)
ssh root@SERVIDOR python3 - abrir https://buy.stripe.com/... < infra/landing/venda.py

# voltar para a lista de espera
ssh root@SERVIDOR python3 - fechar < infra/landing/venda.py
```

Rodar de novo não duplica nada. Se faltar um dado ou a página estiver diferente da esperada, o script para sem mudar nada.

Mudou a página do kit? Rode `python3 infra/landing/test_venda.py` antes de publicar.

## Aviso de cookies e pixel da Meta

Tudo fica em `apps/landing/cookies.js`, em duas linhas no alto do arquivo:

```js
const PIXEL = ''; // número do pixel, só dígitos
const DESDE = ''; // dia em que ligou: '5 de janeiro de 2027'
```

Com uma das duas vazia, nada aparece e nada é pedido à Meta. **Para ligar**, preencha as duas e publique só esse arquivo. O aviso, o link "Cookies" e os textos da Política de Privacidade trocam juntos, porque os dois textos já estão na página e é esse arquivo que escolhe qual mostrar. O navegador pode levar até 5 minutos para pegar a versão nova. **Para desligar**, esvazie `PIXEL` e publique de novo. O número do pixel não é segredo: ele aparece para qualquer visitante.

No Gerenciador de Eventos da Meta, deixe desligada a correspondência avançada automática. Ela leria nome e telefone dos formulários, e a política promete que isso não é enviado.

A venda e o pixel não dependem um do outro: o `venda.py` só mexe na página do kit, e o pixel só em `cookies.js`. Podem ser ligados em qualquer ordem.

## Códigos nos anúncios

Use só letra minúscula, número, hífen e sublinhado, com até 80 caracteres em cada código. O que foge disso é descartado, e o cadastro chega sem aquele código:

`https://panduno.com.br/checklist/?utm_source=meta&utm_medium=pago&utm_campaign=f1-checklist&utm_content=a1-abertura`

A central nova precisa estar no ar antes de o anúncio começar. A antiga aceita o cadastro, mas ignora a origem.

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

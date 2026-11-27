# PRD: Panduno

Fonte: áudio do Bruno de 27/11/2026, junto com o histórico do projeto.

## O que é

O Panduno é um sistema de gestão para pequenos e médios restaurantes, vendido por assinatura. O primeiro módulo é o **Checklists**. Os outros módulos estão planejados e aparecem no mapa da landing.

## As três partes

1. **Landing (panduno.com.br)**: apresenta o produto e capta interessados com o formulário "Quero ser avisado". Já está no ar.
2. **Central administrativa (panduno.center)**: o painel interno do Bruno e da equipe. É onde se vê e gerencia:
   - **contatos e leads** que chegam pela landing;
   - **clientes** (restaurantes) e o cadastro de cada um;
   - **planos** (preço, período e o que cada plano libera);
   - **assinaturas** (ativas, em teste, inadimplentes, canceladas) e quantas existem;
   - **gateway de pagamento** (configuração das contas e das formas de cobrança);
   - mais adiante, um **chat** com a assistente "Maliá", treinada no conhecimento do sistema, das formas de pagamento e do que o Panduno resolve. Ela atende 1:1 o visitante que tira dúvidas no site.
3. **Sistema do cliente**: onde o restaurante usa os módulos. O acesso é liberado automaticamente quando o pagamento é confirmado.

## Jornada do cliente (alvo)

Site → vê os planos → assina → **checkout simples e transparente** (cartão, Apple Pay, e provavelmente Google Pay e Pix) → **7 dias grátis** no plano premium e depois a cobrança automática → cadastro e acesso liberados sem intervenção manual.

## Visual

A central usa a mesma identidade da landing (paleta, Fredoka, mascote), porém **mais séria**, porque é uma ferramenta de trabalho.

## Infraestrutura

- Começa na **KVM 2** (Hostinger), isolada das outras aplicações daquela máquina.
- Vai ser **migrada para uma KVM 8** no futuro. Por isso tudo precisa ser portátil: uma pasta, uma stack, um banco próprio e um `.env`.

## Fora do escopo agora

- Os módulos do sistema do cliente, que vêm depois da central e do checkout.
- A escolha final do gateway, que está em `DECISOES.md`.

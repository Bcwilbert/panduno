#!/usr/bin/env python3
"""Abre ou fecha a venda na página publicada de um dos kits. Uso em PUBLICAR.md.

Os dados de quem vende ficam só no servidor, em venda.json. Eles nunca aparecem
na tela nem nas mensagens de erro: por isso os erros abaixo são genéricos.
"""
import argparse
import html
import json
import os
import re
import sys
import tempfile
from pathlib import Path

CPF = re.compile(r'[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}')
LINK = re.compile(r'https://buy\.stripe\.com/[A-Za-z0-9_]+')
PAGINAS = ('preco-certo', 'texto-certo', 'motion-no-papo')
EM_LINKS = ('motion-no-papo',)  # só aparecem em /links/ com a venda aberta
EMAIL = '<a href="mailto:contato@panduno.com.br">contato@panduno.com.br</a>'

# O que este script escreve, para tirar antes de escrever de novo.
VENDEDOR = re.compile(r'[ \t]*<p [^>]*data-vendedor>.*?</p>\n')
# Botão da oferta, a garantia (se houver) e a linha pequena logo abaixo; e a primeira linha do rodapé.
OFERTA = re.compile(r'(<a [^>]*data-checkout=")[^"]*("[^>]*>.*?</a>\n(?:[ \t]*<p data-so-venda hidden>.*?</p>\n)?[ \t]*<p class="miudo" data-venda="[^"]*">[^<]*</p>\n)')
RODAPE = re.compile(r'(<footer class="pe">\n[ \t]*<div class="wrap pe__in">\n[ \t]*<p>Panduno Soluções Tecnológicas · .*?</p>\n)')


class Parada(Exception):
    """Motivo para parar sem mudar nada. O texto vai para a tela: nunca ponha dados nele."""


def ler_vendedor(arquivo):
    try:
        dados = json.loads(arquivo.read_text(encoding='utf-8'))
    except OSError:
        raise Parada('não consegui ler o venda.json.') from None
    except ValueError:
        raise Parada('o venda.json não é um JSON válido.') from None
    if not isinstance(dados, dict):
        raise Parada('o venda.json não tem o formato esperado.')
    for campo in ('nome', 'cpf', 'endereco'):
        valor = dados.get(campo)
        if not isinstance(valor, str) or not valor.strip(' .') or not valor.isprintable():
            raise Parada(f'o campo "{campo}" do venda.json falta ou está inválido.')
    if not CPF.fullmatch(dados['cpf']):
        raise Parada('o CPF do venda.json não está no formato 000.000.000-00.')
    nome, cpf, endereco = (html.escape(dados[c].strip()) for c in ('nome', 'cpf', 'endereco'))
    return f'Vendido por {nome}, CPF {cpf}. {endereco.rstrip(".")}. {EMAIL}'


def montar(pagina, link='', vendedor=''):
    """Devolve a página com a venda aberta ou, sem link, em lista de espera."""
    pagina = VENDEDOR.sub('', pagina)
    if (len(OFERTA.findall(pagina)), len(RODAPE.findall(pagina)), pagina.count('e.dataset.venda')) != (1, 1, 1) \
            or 'data-vendedor' in pagina:
        raise Parada('a página do kit está diferente da esperada.')
    # funções no lugar de texto: uma barra invertida nos dados não vira comando do re.sub
    na_oferta = f'        <p class="miudo" data-vendedor><strong>{vendedor}</strong></p>\n' if link else ''
    no_rodape = f'    <p data-vendedor>{vendedor}</p>\n' if link else ''
    pagina = OFERTA.sub(lambda m: m[1] + link + m[2] + na_oferta, pagina)
    return RODAPE.sub(lambda m: m[1] + no_rodape, pagina)


def listar(links, pagina, aberta):
    """Devolve a página /links/ com o item do kit à vista ou escondido."""
    item = re.compile(rf'(<li data-produto="{pagina}")(?: hidden)?>')
    if len(item.findall(links)) != 1:
        raise Parada('a página de links está diferente da esperada.')
    return item.sub(r'\1>' if aberta else r'\1 hidden>', links)


def trocar(arquivo, texto, pasta):
    """Troca o arquivo de uma vez, com o mesmo dono e permissão. O temporário fica fora do site."""
    atual = arquivo.stat()
    fd, tmp = tempfile.mkstemp(prefix='.venda-', dir=pasta)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8', newline='') as f:
            f.write(texto)
            f.flush()
            os.fchown(f.fileno(), atual.st_uid, atual.st_gid)
            os.fchmod(f.fileno(), atual.st_mode & 0o7777)
            os.fsync(f.fileno())
        os.replace(tmp, arquivo)
    except BaseException:
        os.unlink(tmp)
        raise


def main():
    ap = argparse.ArgumentParser(description='Abre ou fecha a venda de um kit.')
    ap.add_argument('--pasta', type=Path, default=Path('/srv/panduno-gestao/landing'),
                    help='pasta com site/ e venda.json (padrão: a do servidor)')
    acoes = ap.add_subparsers(dest='acao', required=True)
    abrir, fechar = acoes.add_parser('abrir'), acoes.add_parser('fechar')
    for acao in (abrir, fechar):  # sempre escrita: um link na página errada cobraria o preço errado
        acao.add_argument('pagina', choices=PAGINAS)
    abrir.add_argument('link', help='https://buy.stripe.com/...')
    a = ap.parse_args()

    arquivo = a.pasta / 'site' / a.pagina / 'index.html'
    link = vendedor = ''
    if a.acao == 'abrir':
        link = a.link
        if not LINK.fullmatch(link):
            raise Parada('o link de pagamento precisa começar com https://buy.stripe.com/.')
        for outra in PAGINAS:
            texto = a.pasta / 'site' / outra / 'index.html'
            if outra != a.pagina and texto.exists() and f'data-checkout="{link}"' in texto.read_text(encoding='utf-8'):
                raise Parada(f'esse link de pagamento já está na página {outra}.')
        vendedor = ler_vendedor(a.pasta / 'venda.json')
    antes = arquivo.read_bytes().decode('utf-8')
    trocas = [(arquivo, antes, montar(antes, link, vendedor))]
    if a.pagina in EM_LINKS:
        links = a.pasta / 'site' / 'links' / 'index.html'
        antes = links.read_bytes().decode('utf-8')
        trocas.append((links, antes, listar(antes, a.pagina, bool(link))))
    estado = 'aberta' if link else 'fechada, com lista de espera'
    trocas = [(onde, depois) for onde, antes, depois in trocas if depois != antes]
    if not trocas:
        print(f'Nada a mudar: a venda de {a.pagina} já está {estado}.')
        return
    for onde, depois in trocas:
        trocar(onde, depois, a.pasta)
    print(f'Pronto: venda de {a.pagina} {estado}.')


if __name__ == '__main__':
    try:
        main()
    except Parada as e:
        sys.exit(f'Parei sem mudar nada: {e}')
    except Exception as e:  # só o tipo: a mensagem original poderia trazer dados
        sys.exit(f'Parei sem mudar nada: erro {type(e).__name__}.')

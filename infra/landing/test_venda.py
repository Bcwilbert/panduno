"""python3 infra/landing/test_venda.py  (usa as páginas do repositório e dados inventados)"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from itertools import permutations
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SITE = AQUI.parents[1] / 'apps/landing'
# o que vem na oferta, em ordem, entre o botão e quem vende
PAGINAS = {'preco-certo': ['Garantia de 7 dias.', 'pela Stripe.'], 'texto-certo': ['Não gostou em 7 dias?'],
           'motion-no-papo': ['Comprou e não serviu?']}
LINK = 'https://buy.stripe.com/test_exemplo'
# a página aberta pela versão do venda.py que só punha o link e quem vende, como está no servidor
VENDEDOR = r'Vendido por Fulana &amp; Filha \1 de Tal, CPF 999.888.777-66. Rua Inventada, 10, Cidade, UF. ' \
    '<a href="mailto:contato@panduno.com.br">contato@panduno.com.br</a>'
DADOS = {'nome': r'Fulana & Filha \1 de Tal', 'cpf': '999.888.777-66', 'endereco': 'Rua Inventada, 10, Cidade, UF.'}


class Venda(unittest.TestCase):
    def setUp(self):
        self.pasta = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.pasta)
        for nome in PAGINAS:
            self.arquivo(nome).parent.mkdir(parents=True)
            shutil.copy(SITE / nome / 'index.html', self.arquivo(nome))
            self.arquivo(nome).chmod(0o640)
        self.links = self.arquivo('links')
        self.links.parent.mkdir()
        shutil.copy(SITE / 'links/index.html', self.links)
        self.dados(DADOS)

    def arquivo(self, nome):
        return self.pasta / 'site' / nome / 'index.html'

    def cada_pagina(self):
        for nome in PAGINAS:
            with self.subTest(nome):
                self.pagina = self.arquivo(nome)
                self.original = self.pagina.read_bytes()
                self.dados(DADOS)
                yield nome

    def dados(self, d):
        (self.pasta / 'venda.json').write_text(d if isinstance(d, str) else json.dumps(d), encoding='utf-8')

    def roda(self, *args):
        r = subprocess.run([sys.executable, AQUI / 'venda.py', '--pasta', self.pasta, *args], capture_output=True, text=True)
        for segredo in ('Fulana', '999', '123', 'Inventada'):
            self.assertNotIn(segredo, r.stdout + r.stderr)
        self.assertEqual(sorted(os.listdir(self.pasta)), sorted(n for n in ('site', 'venda.json') if (self.pasta / n).exists()))
        return r.returncode

    def test_abre_repete_e_fecha(self):
        for nome in self.cada_pagina():
            self.assertEqual(self.roda('abrir', nome, LINK), 0)
            aberta = self.pagina.read_text(encoding='utf-8')
            self.assertEqual(aberta.count(f'data-checkout="{LINK}"'), 1)
            self.assertEqual(aberta.count(r'Vendido por Fulana &amp; Filha \1 de Tal, CPF 999.888.777-66. Rua Inventada, 10, Cidade, UF. <a'), 2)
            # na oferta: botão, o que vem embaixo dele e só então quem vende
            ordem = [aberta.index(t) for t in (f'data-checkout="{LINK}"', *PAGINAS[nome], 'Vendido por')]
            self.assertEqual(ordem, sorted(ordem))
            self.assertEqual(self.pagina.stat().st_mode & 0o777, 0o640)
            self.assertEqual(self.roda('abrir', nome, LINK), 0)
            self.assertEqual(self.pagina.read_text(encoding='utf-8'), aberta)
            self.dados({**DADOS, 'nome': 'Outra Pessoa'})
            self.assertEqual(self.roda('abrir', nome, LINK), 0)
            self.assertNotIn('Fulana', self.pagina.read_text(encoding='utf-8'))
            (self.pasta / 'venda.json').unlink()  # fechar não depende dos dados
            self.assertEqual(self.roda('fechar', nome), 0)
            self.assertEqual(self.pagina.read_bytes(), self.original)
            self.assertEqual(self.roda('fechar', nome), 0)

    def test_aberta_ja_sai_pronta_do_servidor(self):
        for nome in self.cada_pagina():
            original = self.original.decode('utf-8')
            self.assertEqual(self.roda('abrir', nome, LINK), 0)
            aberta = self.pagina.read_text(encoding='utf-8')
            for velho in ('abrem em breve', 'Quero ser avisado', ' href="/?interesse=', 'data-so-venda hidden'):
                self.assertNotIn(velho, aberta)
            textos = re.findall(r'data-venda="([^"]*)" data-espera="[^"]*">([^<]*)<', aberta)
            self.assertEqual(len(textos), original.count('data-venda="'))
            self.assertTrue(all(venda == na_tela for venda, na_tela in textos))
            # em ordem: topo, meio, oferta e fim
            self.assertEqual(re.findall(r'<a href="([^"]*)" data-espera-href=', aberta), ['#oferta', '#oferta', LINK, LINK])
            self.assertEqual(self.roda('fechar', nome), 0)
            self.assertEqual(self.pagina.read_bytes(), self.original)

    def test_conserta_a_aberta_pela_versao_antiga(self):
        for nome in self.cada_pagina():
            self.assertEqual(self.roda('abrir', nome, LINK), 0)
            nova = self.pagina.read_bytes()
            antiga = self.original.decode('utf-8').replace('data-checkout=""', f'data-checkout="{LINK}"')
            antiga = re.sub(r'(data-checkout="https://buy.*?<p class="miudo" data-venda=[^\n]*\n)',
                            lambda m: m[1] + f'        <p class="miudo" data-vendedor><strong>{VENDEDOR}</strong></p>\n', antiga, count=1, flags=re.S)
            antiga = re.sub(r'(<p>Panduno Soluções Tecnológicas [^\n]*\n)', lambda m: m[1] + f'    <p data-vendedor>{VENDEDOR}</p>\n', antiga)
            self.assertIn('Quero ser avisado', antiga)
            for args, esperada in ((('abrir', nome, LINK), nova), (('fechar', nome), self.original)):
                self.pagina.write_text(antiga, encoding='utf-8')
                self.assertEqual(self.roda(*args), 0)
                self.assertEqual(self.pagina.read_bytes(), esperada)

    def test_para_sem_mudar_nada(self):
        for nome in self.cada_pagina():
            ruins = [{**DADOS, 'cpf': c} for c in ('12345678901', '123.456.789-0', '123.456.789-01 ', 123)]
            ruins += [{k: v for k, v in DADOS.items() if k != falta} for falta in DADOS]
            ruins += [{**DADOS, 'nome': ' '}, {**DADOS, 'endereco': 'Rua Inventada\n10'}, [], '{"nome": "Fulana', '']
            for d in ruins:
                with self.subTest(d):
                    self.dados(d)
                    self.assertEqual(self.roda('abrir', nome, LINK), 1)
                    self.assertEqual(self.pagina.read_bytes(), self.original)
            self.dados(DADOS)
            for link in ('', 'http://buy.stripe.com/x', 'https://exemplo.com/x', LINK + '"><script>'):
                with self.subTest(link):
                    self.assertEqual(self.roda('abrir', nome, link), 1)
                    self.assertEqual(self.pagina.read_bytes(), self.original)

    def test_pagina_diferente(self):
        for nome in self.cada_pagina():
            t = self.original.decode('utf-8')
            for outra in ('', t.replace('data-checkout=""', ''), t.replace('Panduno Soluções Tecnológicas', 'Outra'), t + t):
                self.pagina.write_text(outra, encoding='utf-8')
                for args in (('abrir', nome, LINK), ('fechar', nome)):
                    self.assertEqual(self.roda(*args), 1)
                    self.assertEqual(self.pagina.read_text(encoding='utf-8'), outra)

    def test_uma_pagina_nao_mexe_na_outra(self):
        original = {n: self.arquivo(n).read_bytes() for n in PAGINAS}
        aberta = {}
        for n in PAGINAS:  # como fica cada uma aberta sozinha
            self.assertEqual(self.roda('abrir', n, LINK + n[0]), 0)
            aberta[n] = self.arquivo(n).read_bytes()
            self.assertEqual(self.roda('fechar', n), 0)
        for um, outro in permutations(PAGINAS, 2):
            for fecha_antes, fecha_depois in ((um, outro), (outro, um)):
                with self.subTest(abre=um, fecha=fecha_antes):
                    estado = dict(original)
                    for args, novo in ((('abrir', um, LINK + um[0]), aberta), (('abrir', outro, LINK + outro[0]), aberta),
                                       (('fechar', fecha_antes), original), (('fechar', fecha_depois), original)):
                        self.assertEqual(self.roda(*args), 0)
                        estado[args[1]] = novo[args[1]]
                        self.assertEqual({n: self.arquivo(n).read_bytes() for n in PAGINAS}, estado)

    def test_pagina_obrigatoria_e_link_repetido(self):
        for args in (('abrir', LINK), ('fechar',), ('abrir', 'outra', LINK)):
            self.assertEqual(self.roda(*args), 2)
        self.assertEqual(self.roda('abrir', 'preco-certo', LINK), 0)
        antes = self.arquivo('texto-certo').read_bytes()
        self.assertEqual(self.roda('abrir', 'texto-certo', LINK), 1)
        self.assertEqual(self.arquivo('texto-certo').read_bytes(), antes)

    def test_links_so_mostra_com_a_venda_aberta(self):
        fechada = self.links.read_bytes()
        escondido, visivel = b'<li data-produto="motion-no-papo" hidden>', b'<li data-produto="motion-no-papo">'
        self.assertEqual(fechada.count(escondido), 1)
        for outra in ('preco-certo', 'texto-certo'):
            self.assertEqual(self.roda('abrir', outra, LINK + outra[0]), 0)
            self.assertEqual(self.links.read_bytes(), fechada)
        self.assertEqual(self.roda('abrir', 'motion-no-papo', LINK), 0)
        self.assertEqual(self.links.read_bytes(), fechada.replace(escondido, visivel))
        self.links.write_bytes(fechada)  # publicaram /links/ de novo: abrir outra vez conserta
        self.assertEqual(self.roda('abrir', 'motion-no-papo', LINK), 0)
        self.assertEqual(self.links.read_bytes(), fechada.replace(escondido, visivel))
        self.assertEqual(self.roda('fechar', 'motion-no-papo'), 0)
        self.assertEqual(self.links.read_bytes(), fechada)
        pagina = self.arquivo('motion-no-papo')
        antes = pagina.read_bytes()
        self.links.write_text('outra', encoding='utf-8')  # diferente da esperada: nada muda
        self.assertEqual(self.roda('abrir', 'motion-no-papo', LINK), 1)
        self.assertEqual(pagina.read_bytes(), antes)


if __name__ == '__main__':
    unittest.main()

"""python3 infra/landing/test_venda.py  (usa a página do repositório e dados inventados)"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

AQUI = Path(__file__).resolve().parent
PAGINA = AQUI.parents[1] / 'apps/landing/preco-certo/index.html'
LINK = 'https://buy.stripe.com/test_exemplo'
DADOS = {'nome': r'Fulana & Filha \1 de Tal', 'cpf': '999.888.777-66', 'endereco': 'Rua Inventada, 10, Cidade, UF.'}


class Venda(unittest.TestCase):
    def setUp(self):
        self.pasta = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.pasta)
        self.pagina = self.pasta / 'site/preco-certo/index.html'
        self.pagina.parent.mkdir(parents=True)
        shutil.copy(PAGINA, self.pagina)
        self.pagina.chmod(0o640)
        self.original = self.pagina.read_bytes()
        self.dados(DADOS)

    def dados(self, d):
        (self.pasta / 'venda.json').write_text(d if isinstance(d, str) else json.dumps(d), encoding='utf-8')

    def roda(self, *args):
        r = subprocess.run([sys.executable, AQUI / 'venda.py', '--pasta', self.pasta, *args], capture_output=True, text=True)
        for segredo in ('Fulana', '999', '123', 'Inventada'):
            self.assertNotIn(segredo, r.stdout + r.stderr)
        self.assertEqual(sorted(os.listdir(self.pasta)), sorted(n for n in ('site', 'venda.json') if (self.pasta / n).exists()))
        return r.returncode

    def test_abre_repete_e_fecha(self):
        self.assertEqual(self.roda('abrir', LINK), 0)
        aberta = self.pagina.read_text(encoding='utf-8')
        self.assertEqual(aberta.count(f'data-checkout="{LINK}"'), 1)
        self.assertEqual(aberta.count(r'Vendido por Fulana &amp; Filha \1 de Tal, CPF 999.888.777-66. Rua Inventada, 10, Cidade, UF. <a'), 2)
        # na oferta: botão, garantia, linha pequena e só então quem vende
        ordem = [aberta.index(t) for t in (f'data-checkout="{LINK}"', 'Garantia de 7 dias.', 'pela Stripe.', 'Vendido por')]
        self.assertEqual(ordem, sorted(ordem))
        self.assertEqual(self.pagina.stat().st_mode & 0o777, 0o640)
        self.assertEqual(self.roda('abrir', LINK), 0)
        self.assertEqual(self.pagina.read_text(encoding='utf-8'), aberta)
        self.dados({**DADOS, 'nome': 'Outra Pessoa'})
        self.assertEqual(self.roda('abrir', LINK), 0)
        self.assertNotIn('Fulana', self.pagina.read_text(encoding='utf-8'))
        (self.pasta / 'venda.json').unlink()  # fechar não depende dos dados
        self.assertEqual(self.roda('fechar'), 0)
        self.assertEqual(self.pagina.read_bytes(), self.original)
        self.assertEqual(self.roda('fechar'), 0)

    def test_para_sem_mudar_nada(self):
        ruins = [{**DADOS, 'cpf': c} for c in ('12345678901', '123.456.789-0', '123.456.789-01 ', 123)]
        ruins += [{k: v for k, v in DADOS.items() if k != falta} for falta in DADOS]
        ruins += [{**DADOS, 'nome': ' '}, {**DADOS, 'endereco': 'Rua Inventada\n10'}, [], '{"nome": "Fulana', '']
        for d in ruins:
            with self.subTest(d):
                self.dados(d)
                self.assertEqual(self.roda('abrir', LINK), 1)
                self.assertEqual(self.pagina.read_bytes(), self.original)
        self.dados(DADOS)
        for link in ('', 'http://buy.stripe.com/x', 'https://exemplo.com/x', LINK + '"><script>'):
            with self.subTest(link):
                self.assertEqual(self.roda('abrir', link), 1)
                self.assertEqual(self.pagina.read_bytes(), self.original)

    def test_pagina_diferente(self):
        t = self.original.decode('utf-8')
        for outra in ('', t.replace('data-checkout=""', ''), t.replace('Panduno Soluções Tecnológicas', 'Outra'), t + t):
            self.pagina.write_text(outra, encoding='utf-8')
            for args in (('abrir', LINK), ('fechar',)):
                self.assertEqual(self.roda(*args), 1)
                self.assertEqual(self.pagina.read_text(encoding='utf-8'), outra)


if __name__ == '__main__':
    unittest.main()

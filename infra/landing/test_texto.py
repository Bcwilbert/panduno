"""python3 infra/landing/test_texto.py
Confere, palavra por palavra, as respostas da IA e as mensagens que estão na página do Kit Texto Certo.
Elas são reais e saíram do kit. Mudou alguma aqui? Só se ela mudou no kit também.
Das 40 mensagens, só estas quatro podem aparecer na página."""
import html
import re
import unittest
from pathlib import Path

PAGINA = Path(__file__).resolve().parents[2] / 'apps/landing/texto-certo/index.html'

RECLAMACAO = '"Pedi sem cebola e veio com cebola. Ainda chegou frio. Decepcionada."'
DE_QUALQUER_JEITO = 'Sentimos muito pela experiência! Seu pedido deveria ter vindo sem cebola e bem aquecido. Vamos reforçar esses cuidados com a equipe para que não se repita. Esperamos ter a chance de oferecer uma experiência melhor na próxima vez.'
COM_O_KIT = 'Desculpa pela cebola: a cozinha não leu sua observação, e a entrega demorou porque o sábado estava cheio. Vamos conferir os pedidos antes de fechar a embalagem e avisar quando a entrega atrasar.'
AVISOS = [
    ('Nota injusta',
     'O cliente escreveu: "Veio faltando o refrigerante, um absurdo! Nota 1." O lanche tinha sido pedido sem combo.',
     'Olá! Conferimos o pedido e ele foi feito sem combo. O refrigerante acompanha apenas os combos, por isso não foi enviado. Se precisar de ajuda, é só chamar no chat do pedido. Estamos à disposição!'),
    ('Faltou um item',
     'Acabou o cheddar, e o cliente pediu dois X-Bacon.',
     'Oi! Desculpa, acabou o cheddar dos seus dois X-Bacon. Posso trocar por muçarela ou devolver o valor do item, qual você prefere?'),
    ('Cliente que sumiu',
     'Pedia pizza de calabresa toda sexta e parou.',
     'Oi, NOME! A pizza de calabresa de sexta agora também tem tamanho broto. Quer pedir uma hoje?'),
    ('O preço vai subir',
     'A carne e a embalagem ficaram mais caras.',
     'A partir de segunda, 11 de janeiro, o X-Bacon passa de R$ 22,90 para R$ 24,90. O tamanho do lanche e a taxa de entrega continuam iguais.'),
    ('Prato sem descrição',
     'No cardápio está escrito só "X-Bacon".',
     'Bacon crocante e cheddar derretido com carne, alface, tomate e maionese no pão. Hambúrguer bovino de 120 g, serve uma pessoa.'),
]
MENSAGENS = [
    ('Pedido atrasado Atalho: /atraso', 'Seu pedido atrasou, desculpa. Entrou muito pedido de uma vez. O seu sai em [15] minutos, e eu aviso na hora.'),
    ('Cliente ausente Atalho: /porta', 'Seu pedido está na porta, mas ninguém atendeu. Consegue abrir ou descer? O entregador espera mais [5] minutos.'),
    ('O Pix ainda não caiu Atalho: /naocaiu', 'Ainda não achei o seu Pix na conta. Você confere se ele foi concluído e se o nome é [nome da conta]? Assim que cair, o pedido vai para a cozinha.'),
    ('Cozinha fechando Atalho: /ultimos', 'A cozinha fecha em [20] minutos. Ainda dá tempo de pedir, é só me mandar agora.'),
]


def textos(trecho, abre, fecha):
    """O que a pessoa lê dentro de cada par de etiquetas: sem marcação, com espaço e aspas comuns."""
    achados = re.findall(f'{abre}(.*?){fecha}', trecho, re.S)
    return [re.sub(r'[“”]', '"', ' '.join(html.unescape(re.sub(r'<[^>]+>', '', a)).split())) for a in achados]


class Respostas(unittest.TestCase):
    def setUp(self):
        self.pagina = PAGINA.read_text(encoding='utf-8')

    def test_cada_aviso_com_a_situacao_e_a_resposta_dele(self):
        avisos = re.findall(r'<details class="aviso.*?</details>', self.pagina, re.S)
        lidos = [(*textos(a, '<summary>', '</summary>'), *textos(a, '<p class="conversa__caso">', '</p>'),
                  *textos(a, '<blockquote class="balao">', '</blockquote>')) for a in avisos]
        self.assertEqual(lidos, AVISOS)

    def test_nenhuma_resposta_a_mais_nem_diferente(self):
        respostas = [resposta for _, _, resposta in AVISOS]
        self.assertEqual(textos(self.pagina, '<blockquote[^>]*>', '</blockquote>'),
                         [RECLAMACAO, COM_O_KIT, *respostas, DE_QUALQUER_JEITO, COM_O_KIT])

    def test_sem_javascript_as_cinco_estao_abertas(self):
        self.assertEqual(len(re.findall(r'<details class="aviso [^"]+" open>', self.pagina)), len(AVISOS))

    def test_as_quatro_mensagens_com_o_que_se_troca_entre_colchetes(self):
        secao = re.search(r'<section class="cor cor--noite mande">.*?</section>', self.pagina, re.S)[0]
        # na página os colchetes são desenho: aqui voltam para o lugar, em volta de cada campo
        secao = re.sub(r'<mark contenteditable[^>]*>(.*?)</mark>', r'[\1]', secao)
        mensagens = zip(textos(secao, '<h3>', '</h3>'), textos(secao, r'<div class="manda__balao">\s*<p>', '</p>'))
        self.assertEqual(list(mensagens), MENSAGENS)


if __name__ == '__main__':
    unittest.main()

// Erro previsível com mensagem pronta para a pessoa. Qualquer outro erro vira "algo deu errado" na tela.
export class ErroDeNegocio extends Error {}

// Erros de campo (publicação de modelo): cada um aponta o campo, para a tela mostrar junto dele.
export type ErroDeCampo = { campo: string; mensagem: string };
export class ErrosDeValidacao extends Error {
  constructor(public readonly erros: ErroDeCampo[]) {
    super(erros[0]?.mensagem ?? "Há campos para corrigir.");
  }
}

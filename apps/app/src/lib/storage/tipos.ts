// Contrato do armazenamento de mídia privada. A implementação local grava em disco (volume);
// para S3/MinIO basta outra classe que implemente esta interface e a troca em armazenamento().
// Regra do contrato: todo objeto pertence a UMA loja; nenhum método aceita caminho fora dela.
export interface ArmazenamentoPrivado {
  gravar(tenantId: string, chave: string, dados: Buffer, contentType: string): Promise<void>;
  ler(tenantId: string, chave: string): Promise<{ dados: Buffer; contentType: string } | null>;
  apagar(tenantId: string, chave: string): Promise<void>;
  listar(tenantId: string): Promise<string[]>;
  // URL de curta duração para o navegador buscar o objeto. Só deve ser pedida DEPOIS de autorizar a pessoa.
  urlAssinada(tenantId: string, chave: string, validadeSegundos?: number): Promise<string>;
}

export class ChaveInvalida extends Error {}

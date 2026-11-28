// Matriz de permissões da seção 07 do PRD. Fonte única: páginas, ações do servidor e menu leem daqui.
// Nada aqui toca banco: quem chama já resolveu o vínculo e os setores da pessoa NA LOJA validada.
import { CATALOGO, moduloPorChave, type Modulo, type ModuloChave } from "@/lib/modulos";

export type Papel = "TITULAR" | "GERENTE" | "COLABORADOR";

export type Ator = {
  identityId: string;
  papel: Papel;
  // Permissão operacional de revisão (independente do papel).
  revisor: boolean;
  // Setores onde a pessoa tem vínculo ativo. Para o titular, "todos" vale por papel, não por esta lista.
  setorIds: string[];
  // Delegação do titular aos gerentes (TenantSetting). Padrão: nada delegado.
  gerenteConsultaAssinatura?: boolean;
};

export type Acao =
  | "assinatura.ver"
  | "assinatura.gerir"
  | "pessoas.ver"
  | "pessoas.convidar"
  | "setores.ver"
  | "setores.criar"
  | "setores.configurar"
  | "equipamentos.ver"
  | "equipamentos.gerir"
  | "checklist.publicar"
  | "checklist.executar"
  | "modelos.ver"
  | "agenda.ver"
  | "turno.supervisionar"
  | "revisao.ver"
  | "revisao.conferir"
  | "planos.ver"
  | "planos.abrir"
  | "chamados.ver_todos";

export type Alvo = { setorId?: string };

export const ROTULO_PAPEL: Record<Papel, string> = { TITULAR: "Responsável pela loja", GERENTE: "Gerente", COLABORADOR: "Colaborador" };

const noSetor = (a: Ator, alvo?: Alvo) => !!alvo?.setorId && a.setorIds.includes(alvo.setorId);

export function pode(a: Ator, acao: Acao, alvo?: Alvo): boolean {
  const titular = a.papel === "TITULAR";
  const gerente = a.papel === "GERENTE";
  switch (acao) {
    case "assinatura.gerir":
      return titular;
    case "assinatura.ver":
      return titular || (gerente && !!a.gerenteConsultaAssinatura);
    case "pessoas.ver":
    case "pessoas.convidar":
    case "setores.ver":
    case "equipamentos.ver":
      return titular || gerente;
    case "setores.criar":
      return titular;
    // Gerente só age nos setores delegados; sem setor informado, só o titular.
    case "setores.configurar":
    case "equipamentos.gerir":
    case "checklist.publicar":
      return titular || (gerente && noSetor(a, alvo));
    case "checklist.executar":
      // "Se elegível": a elegibilidade (atribuição, setor) é checada onde a execução existe.
      return true;
    case "modelos.ver":
    case "agenda.ver":
    case "turno.supervisionar":
      return titular || gerente;
    // Quem tem a permissão de revisão enxerga a fila inteira dos setores em que atua; decidir exige o setor do alvo.
    case "revisao.ver":
      return a.revisor && (titular || a.setorIds.length > 0);
    case "revisao.conferir":
      if (!a.revisor) return false;
      return titular || noSetor(a, alvo);
    case "planos.ver":
      return titular || a.setorIds.length > 0;
    // Abrir plano de ação: gerente ou revisor autorizado, no setor da execução.
    case "planos.abrir":
      return titular || (gerente && noSetor(a, alvo)) || (a.revisor && noSetor(a, alvo));
    case "chamados.ver_todos":
      return titular;
  }
}

// Único caminho aberto numa loja suspensa: o titular consulta "Minha assinatura" (só leitura) para saber o que
// regularizar. Nada mais da loja abre. A delegação ao gerente mora no banco da loja, que aqui não é lido: gerente não entra.
export function podeVerAssinaturaComLojaPausada(papel: Papel): boolean {
  return pode({ identityId: "", papel, revisor: false, setorIds: [] }, "assinatura.ver");
}

export type ItemMenu = "hoje" | "revisao" | "planos" | "modelos" | "agenda" | "pessoas" | "setores" | "equipamentos" | "assinatura";

// Menu de uma página: com `modulo`, só as páginas dele; sem (nível da loja), Pessoas, Setores, Equipamentos e a assinatura.
export function menuPara(a: Ator, modulo: ModuloChave | null): ItemMenu[] {
  const permitido: Record<ItemMenu, boolean> = {
    hoje: true,
    revisao: pode(a, "revisao.ver"),
    planos: pode(a, "planos.ver"),
    modelos: pode(a, "modelos.ver"),
    agenda: pode(a, "agenda.ver"),
    pessoas: pode(a, "pessoas.ver"),
    setores: pode(a, "setores.ver"),
    equipamentos: pode(a, "equipamentos.ver"),
    assinatura: pode(a, "assinatura.ver"),
  };
  const itens: ItemMenu[] = modulo ? (moduloPorChave(modulo)?.menu ?? []) : ["pessoas", "setores", "equipamentos", "assinatura"];
  return itens.filter((i) => permitido[i]);
}

// Módulos. `contratados` são as chaves ativas na projeção da loja (direitos que o Center alimenta).
export type EstadoModulo = "CONTRATADO" | "NAO_CONTRATADO" | "EM_BREVE";
export type CartaoModulo = { modulo: Modulo; estado: EstadoModulo };

const gestor = (a: Ator) => a.papel === "TITULAR" || a.papel === "GERENTE";

// O que a pessoa pode abrir: módulo já construído e contratado. Dentro dele, cada página ainda confere a sua permissão.
export function modulosAcessiveis(_a: Ator, contratados: readonly string[]): Modulo[] {
  return CATALOGO.filter((m) => m.disponivel && contratados.includes(m.chave));
}

// Cartões da tela inicial. Só titular e gerente veem o que não podem usar (vitrine); colaborador vê só o que usa.
export function cartoesDeModulos(a: Ator, contratados: readonly string[]): CartaoModulo[] {
  const cartoes = CATALOGO.map<CartaoModulo>((modulo) => ({
    modulo,
    estado: !modulo.disponivel ? "EM_BREVE" : contratados.includes(modulo.chave) ? "CONTRATADO" : "NAO_CONTRATADO",
  }));
  return gestor(a) ? cartoes : cartoes.filter((c) => c.estado === "CONTRATADO");
}

// Titular, gerente e quem tem 2+ módulos passam pela tela inicial; colaborador com um módulo só entra direto nele.
export function veTelaInicial(a: Ator, contratados: readonly string[]): boolean {
  return gestor(a) || modulosAcessiveis(a, contratados).length !== 1;
}

export function moduloDireto(a: Ator, contratados: readonly string[]): Modulo | null {
  return veTelaInicial(a, contratados) ? null : modulosAcessiveis(a, contratados)[0];
}

export type PedidoConvite = { papel: Papel; revisor: boolean; setorIds: string[] };

// Quem convida e o que pode conceder. O titular é único (nasce com a loja). O gerente convida
// colaboradores, só para os seus próprios setores e só concede revisão se ele mesmo a tem.
export function podeConvidar(a: Ator, p: PedidoConvite): { ok: true } | { ok: false; motivo: string } {
  if (!pode(a, "pessoas.convidar")) return { ok: false, motivo: "Você não pode convidar pessoas." };
  if (p.papel === "TITULAR") return { ok: false, motivo: "A loja tem um titular só." };
  if (a.papel === "TITULAR") return { ok: true };
  if (p.papel !== "COLABORADOR") return { ok: false, motivo: "Gerentes convidam só colaboradores." };
  if (p.setorIds.length === 0) return { ok: false, motivo: "Escolha ao menos um setor." };
  if (p.setorIds.some((s) => !a.setorIds.includes(s))) return { ok: false, motivo: "Você só pode convidar para os seus setores." };
  if (p.revisor && !a.revisor) return { ok: false, motivo: "Você não pode conceder a permissão de revisão." };
  return { ok: true };
}

// "Quem corrigiu não confere a própria correção", mesmo que a pessoa acumule papéis.
// Compara a identidade real (não o papel): titular que também executou a correção não se auto-aprova.
export function podeConferirCorrecao(input: {
  corrigidoPorIdentityId: string;
  conferenteIdentityId: string;
  conferenteRevisor: boolean;
}): { ok: true } | { ok: false; motivo: string } {
  if (!input.conferenteRevisor) return { ok: false, motivo: "Falta a permissão de revisão." };
  if (input.corrigidoPorIdentityId === input.conferenteIdentityId) {
    return { ok: false, motivo: "Quem fez a correção não pode conferi-la. Peça a outra pessoa." };
  }
  return { ok: true };
}

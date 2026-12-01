import Link from "next/link";
import { redirect } from "next/navigation";
import { exigirLoja } from "@/lib/loja";
import { configuracaoIaDaLoja } from "@/lib/ia/config";
import { estadoDaConversa, listarMensagens, MENSAGEM_MAX_TITULAR, retomadaParaMostrar, situacaoOnboarding, type MensagemTela } from "@/lib/onboarding/conversa";
import { nomeDoFornecedor } from "@/lib/onboarding/regras";
import { PandaCirculo } from "@/components/panda";
import { IconeAlerta } from "@/components/icones";
import { ListaDoAviso } from "./aviso";
import { agoraNao, comecarConversa } from "./actions";
import { Conversa } from "./conversa";
import { ApresentacaoVista } from "./apresentacao-vista";

export const metadata = { title: "Conhecer a sua loja" };
export const dynamic = "force-dynamic";

// Conhecer a loja com o Panduno (onboarding-ia, ticket 05). Fora da casca da loja, como /executar: sem menu nem barra
// inferior. Só o titular elegível entra; qualquer outro volta ao Início (a regra vale também por URL direta).
export default async function ConhecerALojaPage() {
  const ctx = await exigirLoja();
  const s = await situacaoOnboarding(ctx);
  if (!s.elegivel) redirect("/");
  // Retrato confirmado: a conversa acabou; o que fica é o resultado (e o retrato, para corrigir).
  if (s.estado === "CONCLUIDO") redirect("/conhecer-a-loja/resultado");
  // Sem a configuração do Center (mesmo com IA_RESERVA_* ligada), o piloto não roda: a conversa aparece pausada, no padrão
  // do A1, e nunca o aviso sem o nome do fornecedor.
  if (!s.fornecedorAtual) {
    const [mensagens, estado] = await Promise.all([listarMensagens(ctx), estadoDaConversa(ctx)]);
    return <Conversa mensagensIniciais={mensagens} estadoInicial={estado} pausadaNoInicio limite={MENSAGEM_MAX_TITULAR} />;
  }
  if (!s.cienciaOk) return <Apresentacao fornecedor={nomeDoFornecedor(s.fornecedorAtual)} mudanca={s.mudancaDoAviso} />;
  const [lista, estado, cfg, retomada] = await Promise.all([listarMensagens(ctx), estadoDaConversa(ctx), configuracaoIaDaLoja(ctx.tenantId), retomadaParaMostrar(ctx)]);
  // A retomada aparece agora e só é gravada quando o titular responder (nada grava ao abrir a tela).
  const mensagens: MensagemTela[] = retomada
    ? [...lista, { id: "retomada", autor: "PANDUNO", texto: retomada, criadoEm: new Date().toISOString(), respondida: true, chave: null, liberaEmSegundos: null, retomada: true }]
    : lista;
  return <Conversa mensagensIniciais={mensagens} estadoInicial={estado} pausadaNoInicio={!cfg.disponivel} limite={MENSAGEM_MAX_TITULAR} />;
}


// A0: apresentação e aviso. No computador, as duas metades da tela de login; no celular, uma coluna com o mascote.
function Apresentacao({ fornecedor, mudanca }: { fornecedor: string; mudanca: "fornecedor" | "texto" | null }) {
  const continuar = mudanca !== null;
  return (
    <div className="bb-tela flex">
      <aside className="hidden flex-1 basis-1/2 flex-col bg-salvia-claro px-14 pb-12 pt-8 lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-horizontal.svg" alt="Panduno" width={200} className="h-auto w-[200px]" />
        <div className="flex flex-1 flex-col items-center justify-center gap-7 text-center">
          <PandaCirculo diametro={300} />
          <div className="flex flex-col gap-2">
            <span className="bb-titulo">Conhecer a sua loja</span>
            <span className="max-w-[420px] text-lg leading-7 text-salvia-escuro">Uma conversa rápida para o Panduno entender a rotina de vocês e sugerir checklists.</span>
          </div>
        </div>
      </aside>
      <main className="flex flex-1 basis-1/2 flex-col items-center px-5 pb-8 pt-8 lg:justify-center lg:p-10">
        <div className="flex w-full max-w-[520px] flex-col gap-5">
          <div className="self-center lg:hidden"><PandaCirculo diametro={128} /></div>
          {mudanca && (
            <div role="status" className="bb-aviso bb-aviso-atencao">
              <IconeAlerta />
              <span>
                {mudanca === "fornecedor"
                  ? "Mudou o fornecedor que processa a conversa. Leia o aviso de novo para continuar de onde parou."
                  : "O aviso sobre os seus dados mudou. Leia de novo para continuar de onde parou."}
              </span>
            </div>
          )}
          {!mudanca && <ApresentacaoVista />}
          <h1 className="bb-titulo">Antes de começar</h1>
          <ListaDoAviso fornecedor={fornecedor} />
          <Link href="/conhecer-a-loja/dados" className="bb-link self-start">Como seus dados são usados</Link>
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <form action={comecarConversa} className="lg:flex-1">
              <button type="submit" className="bb-btn bb-btn-principal w-full">{continuar ? "Continuar conversa" : "Começar conversa"}</button>
            </form>
            <form action={agoraNao}>
              <button type="submit" className="bb-btn bb-btn-terciario w-full lg:w-auto">Agora não</button>
            </form>
          </div>
          <p className="bb-legenda">Leva poucos minutos. Dá para parar e continuar depois.</p>
        </div>
      </main>
    </div>
  );
}

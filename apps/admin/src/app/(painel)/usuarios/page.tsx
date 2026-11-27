import { redirect } from "next/navigation";

// Endereço antigo: Usuários agora é uma aba de Configurações.
export default function UsuariosAntigo() {
  redirect("/configuracoes/usuarios");
}

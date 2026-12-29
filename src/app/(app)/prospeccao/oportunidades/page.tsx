import { redirect } from "next/navigation";

export const metadata = { title: "Oportunidades" };

/**
 * V4 (29/12/2026, decisão do Diretor): a lista de oportunidades usava o telefone do cadastro da Receita, que quase nunca
 * é WhatsApp. A Prospecção agora usa só a fila (WhatsApp achado no site): este endereço leva para Contatos.
 */
export default function OportunidadesPage() {
  redirect("/prospeccao");
}

import "server-only";
/** Selo da aba Hoje (getHojeSelo, agente Robôs) uma vez só por requisição: a casca e o Início usam o mesmo número. */
import { cache } from "react";
import { getHojeSelo } from "@/lib/hoje/queries";

export const seloHoje = cache(() => getHojeSelo().catch(() => 0));

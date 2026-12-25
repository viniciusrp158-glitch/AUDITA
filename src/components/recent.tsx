"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { forOwner, parseStore, pushRecent, RECENT_KEY, type RecentItem, type RecentKind, type RecentStore } from "./recent-core";

const EVENT = "audita:recentes";

function load(): RecentStore {
  try {
    return parseStore(window.localStorage.getItem(RECENT_KEY));
  } catch {
    return { owner: null, items: [] };
  }
}
function save(s: RecentStore) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(s));
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // Aparelho sem espaço ou em navegação privada: a lista só não é guardada
  }
}

export function clearRecents() {
  try {
    window.localStorage.removeItem(RECENT_KEY);
    window.dispatchEvent(new Event(EVENT));
  } catch {
    // nada a limpar
  }
}

/** Marca de quem é a lista neste aparelho (montado na casca). Se outra pessoa entrar, a lista recomeça vazia. */
export function RecentOwner({ owner }: { owner: string }) {
  useEffect(() => {
    const s = load();
    if (s.owner !== owner) save(forOwner(s, owner));
  }, [owner]);
  return null;
}

/** Registra a visita a uma ficha (cliente, lead, demanda ou orçamento) para o "Continue de onde parou". */
export function TrackVisit({ kind, title, detail }: { kind: RecentKind; title: string; detail?: string | null }) {
  const pathname = usePathname();
  useEffect(() => {
    const s = load();
    if (!s.owner) return; // sem dono definido (casca ainda não montou): não guarda
    save({ owner: s.owner, items: pushRecent(s.items, { kind, href: pathname, title, detail: detail ?? undefined }, Date.now()) });
  }, [kind, title, detail, pathname]);
  return null;
}

/** Lista atual do aparelho (atualiza quando outra aba ou tela muda a lista). `null` enquanto não leu. */
export function useRecents(): RecentItem[] | null {
  const [items, setItems] = useState<RecentItem[] | null>(null);
  useEffect(() => {
    const read = () => setItems(load().items);
    read();
    window.addEventListener(EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return items;
}

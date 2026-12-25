"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { TABS_NAV, tabCls } from "@/components/ui";

const TABS = [
  { href: "/prospeccao", label: "Painel" },
  { href: "/prospeccao/oportunidades", label: "Oportunidades" },
  { href: "/prospeccao/pesquisar", label: "Pesquisar" },
  { href: "/prospeccao/funil", label: "Funil" },
  { href: "/prospeccao/resultados", label: "Resultados" },
  { href: "/prospeccao/regioes", label: "Regiões" },
  { href: "/prospeccao/nichos", label: "Nichos e palavras-chave" },
];

/** Seções da prospecção em pílulas que deslizam para o lado no celular (V2). */
export function ProspectTabs() {
  const pathname = usePathname().replace(/^\/empresa/, "");
  const active = (href: string) =>
    href === "/prospeccao" ? pathname === "/prospeccao" : pathname === href || pathname.startsWith(`${href}/`) || (href === "/prospeccao/funil" && pathname.startsWith("/prospeccao/leads"));
  const nav = useRef<HTMLElement>(null);
  // Celular: a aba ativa fica visível (centralizada) na faixa que desliza
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav.current && el) nav.current.scrollLeft = el.offsetLeft - nav.current.clientWidth / 2 + el.clientWidth / 2;
  }, [pathname]);
  return (
    <nav ref={nav} aria-label="Seções da prospecção" className={TABS_NAV}>
      {TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={active(t.href) ? "page" : undefined} className={tabCls(active(t.href))}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

"use client";

import { LogOut } from "lucide-react";
import { signOut } from "@/app/login/actions";
import { clearRecents } from "./recent";

/** Botão Sair: encerra a sessão e apaga deste aparelho a lista "Continue de onde parou". */
export function SignOutButton({ className, iconSize = 16, label = "Sair" }: { className?: string; iconSize?: number; label?: string }) {
  return (
    <form action={signOut} onSubmit={() => clearRecents()}>
      <button type="submit" className={className}>
        <LogOut size={iconSize} aria-hidden /> {label}
      </button>
    </form>
  );
}

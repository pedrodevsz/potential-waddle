import Link from "next/link";
import { Suspense } from "react";
import { AuthControls } from "@/components/admin/AuthControls";
import "@/components/admin/admin.css";
import { requireAdminPage } from "@/lib/server/auth";

async function ProtectedAdmin({ children }: { children: React.ReactNode }) {
  await requireAdminPage();
  return (
    <div className="admin-shell">
      <header className="admin-header">
        <Link href="/admin">Administração · Pedro</Link>
        <div className="admin-actions">
          <Link href="/admin/solicitacoes">Solicitações de contato</Link>
          <Link href="/">Ver portfólio</Link>
          <AuthControls mode="logout" />
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <main className="admin-shell">
          <output className="admin-status">Verificando acesso…</output>
        </main>
      }
    >
      <ProtectedAdmin>{children}</ProtectedAdmin>
    </Suspense>
  );
}

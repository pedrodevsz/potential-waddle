import Link from "next/link";
import { Suspense } from "react";
import { AuthControls } from "@/components/admin/AuthControls";
import "@/components/admin/admin.css";
import { authConfigured } from "@/lib/server/auth";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const enabled = authConfigured();
  return (
    <main className="admin-shell admin-login">
      <Link href="/">Voltar ao portfólio</Link>
      <h1>Acesso administrativo</h1>
      <p>
        Área exclusiva do administrador. Entre com a conta GitHub autorizada.
      </p>
      {!enabled && (
        <output className="admin-status">
          O acesso administrativo ainda não está configurado.
        </output>
      )}
      {params.error && (
        <p role="alert">
          {params.error === "unavailable"
            ? "O serviço está indisponível. Tente novamente mais tarde."
            : "Acesso negado ou sessão expirada. Use a conta autorizada para entrar novamente."}
        </p>
      )}
      <AuthControls mode="login" enabled={enabled} />
    </main>
  );
}
export default function LoginPage(props: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="admin-shell">
          <output className="admin-status">Carregando acesso…</output>
        </main>
      }
    >
      <LoginContent {...props} />
    </Suspense>
  );
}

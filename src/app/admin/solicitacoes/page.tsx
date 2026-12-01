import Link from "next/link";
import { AttendContactButton } from "@/components/admin/AttendContactButton";
import { requireAdminPage } from "@/lib/server/auth";
import { listContactRequests } from "@/lib/server/contact-requests";

export default async function ContactRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string }>;
}) {
  await requireAdminPage();
  const { before } = await searchParams;
  let result: Awaited<ReturnType<typeof listContactRequests>>;
  try {
    result = await listContactRequests(before);
  } catch {
    return (
      <>
        <h1>Solicitações de contato</h1>
        <p role="alert">Não foi possível carregar as solicitações.</p>
        <Link href="/admin/solicitacoes">Tentar novamente</Link>
      </>
    );
  }
  return (
    <>
      <h1>Solicitações de contato</h1>
      <p className="admin-hint">
        Use os números apenas para responder às solicitações recebidas. Nenhum
        contato é disparado automaticamente.
      </p>
      <Link href="/admin">Voltar aos projetos</Link>
      {!result.items.length ? (
        <p>Nenhuma solicitação nesta página.</p>
      ) : (
        <ul className="admin-project-list">
          {result.items.map((item) => (
            <li key={item.id}>
              <article aria-label="Solicitação de contato">
                <p>{item.phone}</p>
                <p>
                  <time dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    })}
                  </time>
                </p>
                <p>Status: {item.status}</p>
                {item.status === "pendente" && (
                  <AttendContactButton id={item.id} />
                )}
              </article>
            </li>
          ))}
        </ul>
      )}
      <nav className="admin-actions" aria-label="Páginas de solicitações">
        {before && <Link href="/admin/solicitacoes">Mais recentes</Link>}
        {result.next && (
          <Link href={`/admin/solicitacoes?before=${result.next}`}>
            Mais antigas
          </Link>
        )}
      </nav>
    </>
  );
}

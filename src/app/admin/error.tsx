"use client";
export default function AdminError({ reset }: { reset: () => void }) {
  return (
    <div role="alert">
      <h1>Não foi possível abrir a administração</h1>
      <p>Tente novamente. Nenhuma alteração foi confirmada nesta tela.</p>
      <button type="button" className="admin-button" onClick={reset}>
        Tentar novamente
      </button>
    </div>
  );
}

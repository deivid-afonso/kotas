export function StatusPill({ status }: { status: string }) {
  const labels: Record<string, string> = {
    pago: "Pago",
    pendente: "Pendente",
    aguardando_confirmacao: "Aguardando confirmação",
    vencido: "Vencido",
    isento: "Isento",
    cancelado: "Cancelado",
    solicitado: "Solicitado",
    aprovado: "Aprovado",
    recusado: "Recusado",
  };
  return (
    <span className={`status-pill ${status}`} role="status">
      {labels[status] ?? status}
    </span>
  );
}

import { useEffect, useState } from "react";
import { ArrowDownToLine, FileBarChart } from "lucide-react";
import { listServices } from "../api/services";
import { listAllCharges } from "../api/charges";
import { ApiError } from "../api/client";
import type { AnnualCharge, Service } from "../types";
import { brl, brlFromCents, formatDate, getPaidCents, getTodayLocalIso } from "../utils";

export default function Reports() {
  const [services, setServices] = useState<Service[]>([]);
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listServices(), listAllCharges()])
      .then(([s, c]) => {
        if (cancelled) return;
        setServices(s);
        setCharges(c);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar relatórios.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const totalCost = services.reduce((s, item) => s + item.annualValue, 0);
  const totalActiveForecast = services.reduce(
    (s, item) => s + item.chargeValue * item.participants,
    0,
  );
  const totalPaidCents = charges
    .filter((c) => c.status !== "cancelado" && c.status !== "isento")
    .reduce((s, c) => s + getPaidCents(c), 0);

  const handleExportCsv = () => {
    const header = [
      "Servico",
      "Plano",
      "Custo Anual (R$)",
      "Participantes Ativos",
      "Anuidade por Pessoa (R$)",
      "Equivalente Mensal (R$)",
      "Renovacao",
    ];
    const rows = services.map((s) => [
      `"${s.name}"`,
      `"${s.plan}"`,
      s.annualValue.toFixed(2).replace(".", ","),
      String(s.participants),
      s.chargeValue.toFixed(2).replace(".", ","),
      (s.chargeValue / 12).toFixed(2).replace(".", ","),
      formatDate(s.renewsAt),
    ]);
    const csv = [header.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `assina-relatorio-${getTodayLocalIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">ANÁLISES</p>
          <h1>Relatórios</h1>
          <p className="muted">
            Comparativo entre custo anual dos planos, previsão com participantes e recebimentos PIX.
          </p>
        </div>
        <button className="primary-btn" onClick={handleExportCsv}>
          <ArrowDownToLine size={16} /> Exportar CSV (Planilha)
        </button>
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      <div className="report-grid" style={{ marginBottom: 18 }}>
        <div className="report-card panel">
          <div className="report-icon">
            <FileBarChart size={20} />
          </div>
          <h2>Custo anual dos planos</h2>
          <p>
            Total contratado nos {services.length} serviços: <b>{brl(totalCost)}</b> · Previsto com participantes ativos:{" "}
            <b className="positive">{brl(totalActiveForecast)}</b>.
          </p>
        </div>
        <div className="report-card panel">
          <div className="report-icon">
            <FileBarChart size={20} />
          </div>
          <h2>Recebimentos PIX</h2>
          <p>
            Confirmado via PIX no ciclo: <b className="positive">{brlFromCents(totalPaidCents)}</b> · Cobranças geradas:{" "}
            <b>{charges.length}</b>.
          </p>
        </div>
      </div>

      <div className="panel table-wrap">
        <div className="table-heading">
          <div>
            <h2 style={{ fontSize: 14, margin: 0 }}>Detalhamento por serviço</h2>
            <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
              Valores anuais por participante e datas de renovação
            </p>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Serviço</th>
              <th>Anuidade contratada</th>
              <th>Anuidade / pessoa</th>
              <th>Equiv. mensal</th>
              <th>Participantes</th>
              <th>Renovação</th>
            </tr>
          </thead>
          <tbody>
            {services.map((s) => (
              <tr key={s.id}>
                <td>
                  <div className="person">
                    <div className="mini-logo" style={{ background: s.color }}>
                      {s.name[0]}
                    </div>
                    <div>
                      <strong>{s.name}</strong>
                      <small>{s.plan}</small>
                    </div>
                  </div>
                </td>
                <td>{brl(s.annualValue)}</td>
                <td>
                  <b>{brl(s.chargeValue)}</b>
                </td>
                <td>{brl(s.chargeValue / 12)}/mês</td>
                <td>{s.participants}</td>
                <td>{formatDate(s.renewsAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

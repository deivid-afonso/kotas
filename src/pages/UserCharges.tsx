import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { CalendarDays, Check, CircleDollarSign, Clock, History, Upload, WalletCards } from "lucide-react";
import { listMyCharges, submitPaymentProof } from "../api/charges";
import { listMyRequests, type ServiceRequest } from "../api/requests";
import { listServices } from "../api/services";
import { getAppSettings } from "../api/settings";
import { ApiError } from "../api/client";
import { DEFAULT_SETTINGS } from "../data";
import type { AnnualCharge, AppSettings, Service } from "../types";
import {
  brl,
  brlFromCents,
  buildChargePixTxid,
  buildInstallmentSchedule,
  calcProportionalCents,
  formatDate,
  getPaidCents,
  getPaymentProgressPct,
  getRemainingCents,
  isServicePaidInCharge,
  toCents,
} from "../utils";
import { Metric } from "../components/Metric";
import { StatusPill } from "../components/StatusPill";
import { PixQrBox } from "../components/PixQrModal";

export default function UserCharges() {
  const [charges, setCharges] = useState<AnnualCharge[]>([]);
  const [requests, setRequests] = useState<ServiceRequest[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [noteByCharge, setNoteByCharge] = useState<Record<number, string>>({});
  const [customPixByCharge, setCustomPixByCharge] = useState<Record<number, string>>({});
  const [fileByCharge, setFileByCharge] = useState<Record<number, File | null>>({});
  const [sendingId, setSendingId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listMyCharges(), listMyRequests(), listServices(), getAppSettings()])
      .then(([c, r, svcs, s]) => {
        if (cancelled) return;
        setCharges(c);
        setRequests(r);
        setServices(svcs);
        setSettings(s);
        setError(null);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof ApiError ? e.message : "Erro ao carregar cobranças.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const approvedReqs = requests.filter((r) => r.status === "aprovado");
  const serviceMap = new Map(services.map((s) => [s.id, s]));

  const estimatedTotalCents = approvedReqs.reduce((sum, req) => {
    const svc = serviceMap.get(req.service_id);
    if (!svc || req.is_exempt) return sum;
    const base = req.custom_charge_cents ?? toCents(svc.chargeValue);
    return sum + calcProportionalCents(base, req.months_charged || 12);
  }, 0);

  const totalRemainingCents = charges.reduce((sum, c) => sum + getRemainingCents(c), 0);
  const paidTotalCents = charges.reduce((sum, c) => sum + getPaidCents(c), 0);

  const handleFileChange = (chargeId: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (file && file.size > 10 * 1024 * 1024) {
      setError("O comprovante deve ter no máximo 10 MB.");
      return;
    }
    setFileByCharge((prev) => ({ ...prev, [chargeId]: file }));
  };

  const handleNotifyPaid = async (charge: AnnualCharge) => {
    setSendingId(charge.id);
    setError(null);
    setFeedback(null);
    try {
      const customVal = customPixByCharge[charge.id]?.trim();
      const remaining = getRemainingCents(charge);
      const parsedCustom = customVal ? Number(customVal.replace(",", ".")) : NaN;
      if (customVal && (!Number.isFinite(parsedCustom) || parsedCustom <= 0 || toCents(parsedCustom) > remaining)) {
        setError(`Informe um valor parcial entre R$ 0,01 e ${brlFromCents(remaining)}, ou deixe em branco para o saldo total.`);
        setSendingId(null);
        return;
      }
      const baseNote = noteByCharge[charge.id]?.trim() ?? "";
      const composedNote =
        customVal && parsedCustom > 0
          ? `Valor informado: R$ ${customVal}${baseNote ? ` · ${baseNote}` : ""}`
          : baseNote;
      await submitPaymentProof(charge.id, composedNote, fileByCharge[charge.id] ?? null);
      setFeedback("Aviso de pagamento PIX enviado! Assim que o admin confirmar, seu saldo será atualizado.");
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Erro ao enviar comprovante.");
    } finally {
      setSendingId(null);
    }
  };

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">FINANCEIRO · PIX ANUAL</p>
          <h1>Minhas cobranças</h1>
          <p className="muted">
            Pague sua anuidade consolidada (ou o saldo restante) via PIX usando o QR Code ou Copia e Cola.
          </p>
        </div>
      </div>

      {error && (
        <div className="login-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}
      {feedback && (
        <div className="success-banner" role="status" style={{ marginBottom: 16 }}>
          <Check size={15} /> {feedback}
        </div>
      )}

      <div className="metric-grid compact three-cols">
        <Metric
          label="Serviços aprovados"
          value={String(approvedReqs.length)}
          detail={approvedReqs.length > 0 ? "Ativos na sua anuidade" : "Nenhum serviço aprovado"}
          tone="blue"
          icon={WalletCards}
        />
        <Metric
          label="Saldo a pagar"
          value={brlFromCents(charges.length > 0 ? totalRemainingCents : estimatedTotalCents)}
          detail={totalRemainingCents > 0 ? "Valor restante via PIX" : "Tudo quitado"}
          tone="yellow"
          icon={CircleDollarSign}
        />
        <Metric
          label="Total já pago"
          value={brlFromCents(paidTotalCents)}
          detail={paidTotalCents > 0 ? "Confirmado pelo admin" : "Nenhum pagamento confirmado"}
          tone="green"
          icon={Check}
        />
      </div>

      {loading ? (
        <p className="muted" style={{ textAlign: "center", padding: 40 }}>
          Carregando...
        </p>
      ) : (
        <>
          {charges.map((c) => {
            const paidCents = getPaidCents(c);
            const remainingCents = getRemainingCents(c);
            const progressPct = getPaymentProgressPct(c);
            const schedule = buildInstallmentSchedule(c);
            const nextInstallment = schedule.find((inst) => inst.remaining_cents > 0) ?? null;
            const canPay =
              (c.status === "pendente" || c.status === "parcial" || c.status === "vencido") &&
              remainingCents > 0;

            const rawCustom = (customPixByCharge[c.id] ?? "").trim();
            const customParsed = Number(rawCustom.replace(",", "."));
            const isCustomInvalid =
              rawCustom.length > 0 &&
              (!Number.isFinite(customParsed) || customParsed <= 0 || toCents(customParsed) > remainingCents);
            const pixAmountReais =
              rawCustom.length > 0 && !isCustomInvalid
                ? customParsed
                : remainingCents / 100;
            const txid = buildChargePixTxid(c);

            return (
              <div className="panel" key={c.id} style={{ padding: 22, marginBottom: 18 }}>
                <div className="panel-header" style={{ marginBottom: 14 }}>
                  <div>
                    <h2>
                      Cobrança Anuidade {c.reference_year} · {brlFromCents(c.total_cents)}
                    </h2>
                    <p>
                      Vencimento em {formatDate(c.due_date)} · {c.items.length} serviço
                      {c.items.length !== 1 ? "s" : ""}
                      {paidCents > 0 && (
                        <>
                          {" · "}Já pago: <b className="positive">{brlFromCents(paidCents)}</b> · Restante:{" "}
                          <b className={remainingCents > 0 ? "negative" : "positive"}>
                            {brlFromCents(remainingCents)}
                          </b>
                        </>
                      )}
                    </p>
                  </div>
                  <StatusPill status={c.status} />
                </div>

                {paidCents > 0 && c.total_cents > 0 && (
                  <div className="progress" style={{ marginBottom: 14 }}>
                    <span
                      style={{
                        width: `${progressPct}%`,
                        background: progressPct === 100 ? "#16a36b" : "#6366f1",
                      }}
                    />
                  </div>
                )}

                <div className="charge-items-list">
                  {c.items.map((it, idx) => {
                    const itemCents = it.base_cents + it.adjustment_cents;
                    const itemPaid = isServicePaidInCharge(c, it.service_id, it.service_name);
                    const itemStatus =
                      itemCents === 0 ? "isento" : itemPaid ? "pago" : c.status === "parcial" ? "pendente" : c.status;
                    return (
                      <div className="charge-item-row" key={`${c.id}-${it.service_id}-${idx}`}>
                        <span>
                          <b>{it.service_name}</b>
                          {it.adjustment_reason && (
                            <small className="muted"> · {it.adjustment_reason}</small>
                          )}
                        </span>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <StatusPill status={itemStatus} />
                          <b>{brlFromCents(itemCents)}</b>
                          {canPay && !itemPaid && itemCents > 0 && itemCents < remainingCents && (
                            <button
                              type="button"
                              className="secondary-btn tiny-btn"
                              onClick={() => {
                                setCustomPixByCharge((prev) => ({
                                  ...prev,
                                  [c.id]: (itemCents / 100).toFixed(2).replace(".", ","),
                                }));
                                setNoteByCharge((prev) => ({
                                  ...prev,
                                  [c.id]: `Pagamento: ${it.service_name}`,
                                }));
                              }}
                            >
                              Pagar este
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {schedule.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <CalendarDays size={12} /> Parcelamento liberado ({schedule.length}x)
                    </p>
                    <div className="charge-items-list">
                      {schedule.map((inst) => (
                        <div className="charge-item-row" key={inst.number} style={{ alignItems: "center" }}>
                          <div>
                            <b>
                              {inst.number}ª/{inst.total}ª parcela · {brlFromCents(inst.amount_cents)}
                            </b>
                            <small className="muted" style={{ display: "block" }}>
                              Venc. {formatDate(inst.due_date)}
                              {inst.status === "parcial" &&
                                ` · Falta ${brlFromCents(inst.remaining_cents)}`}
                            </small>
                          </div>
                          <StatusPill status={inst.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {c.payments.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <p className="detail-section-title" style={{ display: "flex", alignItems: "center", gap: 5 }}>
                      <History size={12} /> Pagamentos já confirmados ({c.payments.length})
                    </p>
                    <div className="charge-items-list">
                      {c.payments.map((p) => (
                        <div className="charge-item-row" key={p.id}>
                          <span>
                            {formatDate(p.paid_at)}
                            {p.note ? ` · ${p.note}` : ""}
                          </span>
                          <b className="positive">{brlFromCents(p.amount_cents)}</b>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {canPay && (
                  <div style={{ marginTop: 18 }}>
                    {nextInstallment && (
                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          flexWrap: "wrap",
                          marginBottom: 10,
                        }}
                      >
                        <button
                          type="button"
                          className="secondary-btn tiny-btn"
                          onClick={() => {
                            setCustomPixByCharge((prev) => ({
                              ...prev,
                              [c.id]: (nextInstallment.remaining_cents / 100).toFixed(2),
                            }));
                            setNoteByCharge((prev) => ({
                              ...prev,
                              [c.id]: `${nextInstallment.number}ª/${nextInstallment.total}ª parcela`,
                            }));
                          }}
                        >
                          Pagar {nextInstallment.number}ª/{nextInstallment.total}ª parcela (
                          {brlFromCents(nextInstallment.remaining_cents)})
                        </button>
                        <button
                          type="button"
                          className="secondary-btn tiny-btn"
                          onClick={() => {
                            setCustomPixByCharge((prev) => ({ ...prev, [c.id]: "" }));
                          }}
                        >
                          Pagar saldo restante ({brlFromCents(remainingCents)})
                        </button>
                      </div>
                    )}
                    <div className="partial-pix-toggle">
                      <label>
                        <span>Quer pagar um valor parcial agora? (opcional, máx. {brlFromCents(remainingCents)})</span>
                        <input
                          inputMode="decimal"
                          placeholder={`Saldo total: ${(remainingCents / 100).toFixed(2).replace(".", ",")}`}
                          value={customPixByCharge[c.id] ?? ""}
                          onChange={(e) =>
                            setCustomPixByCharge((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                        />
                      </label>
                      {isCustomInvalid && (
                        <small className="negative" style={{ display: "block", marginTop: 4 }}>
                          Valor inválido: informe entre R$ 0,01 e {brlFromCents(remainingCents)}.
                        </small>
                      )}
                    </div>

                    <PixQrBox
                      amount={pixAmountReais}
                      txid={txid}
                      description={`Anuidade ${c.reference_year}`}
                      settings={settings}
                    />
                    <div className="proof-box">
                      <h3>Já fez o PIX? Avise o administrador</h3>
                      <div className="proof-form">
                        <input
                          placeholder="Observação opcional (ex.: pago pelo Nubank)"
                          value={noteByCharge[c.id] ?? ""}
                          onChange={(e) =>
                            setNoteByCharge((prev) => ({ ...prev, [c.id]: e.target.value }))
                          }
                        />
                        <label className="secondary-btn" style={{ cursor: "pointer" }}>
                          <Upload size={14} />
                          {fileByCharge[c.id]
                            ? fileByCharge[c.id]!.name.slice(0, 20)
                            : "Anexar comprovante (opcional)"}
                          <input
                            type="file"
                            accept="image/*,.pdf"
                            onChange={(e) => handleFileChange(c.id, e)}
                            style={{ display: "none" }}
                          />
                        </label>
                        <button
                          type="button"
                          className="primary-btn"
                          onClick={() => handleNotifyPaid(c)}
                          disabled={sendingId === c.id}
                        >
                          <Check size={14} />
                          {sendingId === c.id ? "Enviando..." : "Já paguei via PIX"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {c.status === "aguardando_confirmacao" && (
                  <div className="warning-note" style={{ marginTop: 14, marginBottom: 0 }}>
                    <Clock size={15} />
                    <span>
                      Pagamento informado! Aguardando confirmação do administrador.
                      {c.receipt_note ? ` Observação: "${c.receipt_note}"` : ""}
                    </span>
                  </div>
                )}

                {c.status === "pago" && (
                  <div className="success-banner" style={{ marginTop: 14 }}>
                    <Check size={15} /> Pagamento confirmado
                    {c.paid_at ? ` em ${formatDate(c.paid_at)}` : ""}! Obrigado.
                  </div>
                )}
              </div>
            );
          })}

          {charges.length === 0 && (
            <div className="panel table-wrap">
              <div className="table-heading">
                <div>
                  <h2 style={{ fontSize: 14, margin: 0 }}>Previsão das suas assinaturas aprovadas</h2>
                  <p className="muted" style={{ fontSize: 11, marginTop: 4 }}>
                    Assim que o administrador gerar a cobrança do ciclo, o QR Code PIX aparecerá aqui.
                  </p>
                </div>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Serviço</th>
                    <th>Plano</th>
                    <th>Renovação</th>
                    <th>Regra</th>
                    <th>Valor anual</th>
                  </tr>
                </thead>
                <tbody>
                  {approvedReqs.map((r) => {
                    const s = serviceMap.get(r.service_id);
                    if (!s) return null;
                    const valueCents = r.is_exempt
                      ? 0
                      : calcProportionalCents(
                          r.custom_charge_cents ?? toCents(s.chargeValue),
                          r.months_charged || 12,
                        );
                    return (
                      <tr key={r.id}>
                        <td>
                          <div className="person">
                            <div className="service-logo" style={{ background: s.color }}>
                              {s.name[0]}
                            </div>
                            <strong>{s.name}</strong>
                          </div>
                        </td>
                        <td>{s.plan}</td>
                        <td>{formatDate(s.renewsAt)}</td>
                        <td>
                          {r.is_exempt
                            ? "Isento (R$ 0)"
                            : r.months_charged < 12
                              ? `Proporcional (${r.months_charged}m)`
                              : "Anuidade cheia"}
                        </td>
                        <td>
                          <b>{brlFromCents(valueCents)}</b>
                        </td>
                      </tr>
                    );
                  })}
                  {approvedReqs.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 40 }}>
                        <span className="muted">
                          Você ainda não tem assinaturas aprovadas. Solicite um serviço no catálogo!
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              {approvedReqs.length > 0 && estimatedTotalCents > 0 && settings.pix_key && (
                <div style={{ padding: 20, borderTop: "1px solid #eef0f4" }}>
                  <p className="muted" style={{ marginBottom: 12 }}>
                    Prévia do valor estimado: <b>{brl(estimatedTotalCents / 100)}</b> (aguarde a emissão oficial da cobrança pelo admin).
                  </p>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}

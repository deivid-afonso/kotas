import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, UserPlus, X } from "lucide-react";
import { createManualParticipant } from "../api/users";
import { adminAssignToGroup } from "../api/requests";
import { generateAnnualCharges, markServicePaidInCharge } from "../api/charges";
import { ApiError } from "../api/client";
import type { Service } from "../types";
import { brl, defaultDueDateISO, formatServiceDisplayName } from "../utils";

interface AddManualParticipantModalProps {
  services: Service[];
  refYear: number;
  initialServiceId?: number;
  onClose: () => void;
  onSaved: (message: string) => void;
}

export function AddManualParticipantModal({
  services,
  refYear,
  initialServiceId,
  onClose,
  onSaved,
}: AddManualParticipantModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>(
    initialServiceId ? [initialServiceId] : [],
  );
  const [paymentMode, setPaymentMode] = useState<"pendente" | "pago" | "isento">("pendente");
  const [months, setMonths] = useState(12);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const toggleService = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const createdUser = await createManualParticipant({ name, phone, email });

      const chosenServices = services.filter((s) => selectedIds.includes(s.id));
      for (const svc of chosenServices) {
        await adminAssignToGroup({
          userId: createdUser.id,
          serviceId: svc.id,
          serviceName: formatServiceDisplayName(svc, services),
          monthsCharged: months,
          isExempt: paymentMode === "isento",
        });
      }

      if (chosenServices.length > 0 && paymentMode !== "isento") {
        await generateAnnualCharges(refYear, defaultDueDateISO());
        if (paymentMode === "pago") {
          for (const svc of chosenServices) {
            await markServicePaidInCharge({
              userId: createdUser.id,
              serviceId: svc.id,
              serviceName: formatServiceDisplayName(svc, services),
              referenceYear: refYear,
            });
          }
        }
      }

      const suffix =
        chosenServices.length > 0
          ? ` alocado(a) em ${chosenServices.length} grupo${chosenServices.length > 1 ? "s" : ""} (${
              paymentMode === "pago" ? "Pago" : paymentMode === "isento" ? "Isento" : "Pendente"
            })`
          : "";
      onSaved(`Participante manual ${createdUser.name} cadastrado(a)${suffix}!`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao cadastrar participante manual.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Adicionar participante manual"
      onClick={onClose}
    >
      <div
        className="modal"
        style={{ width: "min(640px, 100%)", maxHeight: "92vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">CADASTRO PRÉ-PLATAFORMA · ACESSO NOMINAL</p>
            <h2>Adicionar participante manual</h2>
            <small className="muted">
              Ideal para amigos que já participam fora da plataforma. Se você informar o e-mail e eles
              criarem conta depois, o histórico é vinculado automaticamente.
            </small>
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {error && (
            <div className="login-error" role="alert" style={{ marginBottom: 12 }}>
              <AlertCircle size={15} /> {error}
            </div>
          )}

          <div className="form-grid">
            <label>
              Nome completo *
              <input
                placeholder="Ex.: João Silva"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            </label>
            <label>
              WhatsApp (opcional)
              <input
                placeholder="(11) 99999-9999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            <label className="full">
              E-mail (opcional — ativa auto-vínculo se criar conta depois)
              <input
                type="email"
                placeholder="amigo@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label>
              Situação inicial dos grupos selecionados
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as "pendente" | "pago" | "isento")}
              >
                <option value="pendente">Pendente (gera cobrança PIX)</option>
                <option value="pago">Já pago (gera e quita automaticamente)</option>
                <option value="isento">Isento (R$ 0)</option>
              </select>
            </label>
            <label>
              Ciclo / Proporcional
              <select value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                {[12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((m) => (
                  <option key={m} value={m}>
                    {m === 12 ? "Anuidade cheia (12 meses)" : `Proporcional (${m}/12 meses)`}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div style={{ marginTop: 16 }}>
            <p className="detail-section-title" style={{ marginBottom: 8 }}>
              Grupos em que já participa ({selectedIds.length} selecionado
              {selectedIds.length !== 1 ? "s" : ""})
            </p>
            <div
              className="charge-items-list"
              style={{ maxHeight: 220, overflowY: "auto" }}
            >
              {services.map((s) => {
                const checked = selectedIds.includes(s.id);
                const label = formatServiceDisplayName(s, services);
                return (
                  <label
                    key={s.id}
                    className="charge-item-row"
                    style={{ cursor: "pointer", margin: 0 }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleService(s.id)}
                      />
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: "50%",
                          background: s.color,
                        }}
                      />
                      <span>
                        <b>{label}</b>
                        {s.isOpen === false && (
                          <small className="muted"> · Fechado</small>
                        )}
                      </span>
                    </span>
                    <b className="positive">{brl(s.chargeValue)}</b>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="modal-footer" style={{ marginTop: 18 }}>
            <button type="button" className="secondary-btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? (
                "Salvando..."
              ) : (
                <>
                  <UserPlus size={15} /> Cadastrar participante
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

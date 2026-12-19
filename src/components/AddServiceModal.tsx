import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, Calculator, X } from "lucide-react";
import { createService, updateService } from "../api/services";
import { ApiError } from "../api/client";
import type { Service } from "../types";
import { brl, calcAnnualShare, DEFAULT_SAFETY_MARGIN_PCT, getTodayLocalIso } from "../utils";

const COLOR_SWATCHES = [
  "#e50914",
  "#00a8e1",
  "#113ccf",
  "#5824d6",
  "#1f2937",
  "#1ed760",
  "#ff0000",
  "#087f45",
  "#003791",
  "#4f46e5",
];

interface AddServiceModalProps {
  service?: Service | null;
  defaultMarginPct?: number;
  onClose: () => void;
  onSaved: () => void;
}

export function AddServiceModal({
  service,
  defaultMarginPct = DEFAULT_SAFETY_MARGIN_PCT,
  onClose,
  onSaved,
}: AddServiceModalProps) {
  const today = getTodayLocalIso();
  const nextYear = `${new Date().getFullYear() + 1}${today.slice(4)}`;

  const [name, setName] = useState(service?.name ?? "");
  const [plan, setPlan] = useState(service?.plan ?? "");
  const [groupLabel, setGroupLabel] = useState(service?.groupLabel ?? "Grupo 1");
  const [isOpen, setIsOpen] = useState(service ? service.isOpen !== false : true);
  const [annualValueStr, setAnnualValueStr] = useState(
    service ? String(service.annualValue) : "",
  );
  const [seatsStr, setSeatsStr] = useState(service ? String(service.seats) : "4");
  const [marginStr, setMarginStr] = useState(
    service ? String(service.safetyMarginPct) : String(defaultMarginPct),
  );
  const [autoCalc, setAutoCalc] = useState(() => {
    if (!service) return true;
    const expected = calcAnnualShare(service.annualValue, service.seats, service.safetyMarginPct);
    return Math.abs(service.chargeValue - expected) < 0.02;
  });
  const [customChargeStr, setCustomChargeStr] = useState(
    service ? String(service.chargeValue) : "",
  );
  const [contractedAt, setContractedAt] = useState(service?.contractedAt ?? today);
  const [renewsAt, setRenewsAt] = useState(service?.renewsAt ?? nextYear);
  const [color, setColor] = useState(service?.color ?? "#4f46e5");
  const [notes, setNotes] = useState(service?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const annualValue = Number(annualValueStr.replace(",", ".")) || 0;
  const seats = Math.max(1, Number(seatsStr) || 1);
  const safetyMarginPct = Math.max(0, Number(marginStr.replace(",", ".")) || 0);
  const baseShare = seats > 0 ? annualValue / seats : 0;
  const suggestedCharge = calcAnnualShare(annualValue, seats, safetyMarginPct);
  const effectiveCharge = autoCalc
    ? suggestedCharge
    : Number(customChargeStr.replace(",", ".")) || 0;

  const handleMonthlyHelper = (monthlyInput: string) => {
    const monthly = Number(monthlyInput.replace(",", "."));
    if (Number.isFinite(monthly) && monthly > 0) {
      setAnnualValueStr((monthly * 12).toFixed(2));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim() || !plan.trim()) {
      setError("Preencha o nome do serviço e o plano.");
      return;
    }
    if (annualValue <= 0 || effectiveCharge <= 0) {
      setError("Informe um valor anual maior que zero.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        plan: plan.trim(),
        annualValue,
        safetyMarginPct,
        chargeValue: effectiveCharge,
        seats,
        contractedAt,
        renewsAt,
        color,
        notes: notes.trim(),
        groupLabel: groupLabel.trim() || `Grupo ${service?.groupNumber ?? 1}`,
        isOpen,
      };
      if (service) {
        await updateService(service.id, payload);
      } else {
        await createService(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Erro ao salvar serviço.");
    } finally {
      setSaving(false);
    }
  };

  return (
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-label={service ? "Editar serviço" : "Adicionar serviço"}
        onClick={onClose}
      >
        <div
          className="modal"
          style={{ width: "min(640px, 100%)", maxHeight: "92vh", overflowY: "auto" }}
          onClick={(e) => e.stopPropagation()}
        >
        <div className="modal-header">
          <div>
            <p className="eyebrow">{service ? "EDITAR ASSINATURA" : "NOVO CADASTRO"}</p>
            <h2>{service ? `Editar ${service.name}` : "Adicionar serviço"}</h2>
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {error && (
            <div className="login-error" role="alert">
              <AlertCircle size={15} /> {error}
            </div>
          )}

          <div className="form-grid">
            <label>
              Nome do serviço
              <input
                placeholder="Ex.: Netflix, Spotify, PSN"
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoFocus
                required
              />
            </label>
            <label>
              Plano contratado
              <input
                placeholder="Ex.: Premium 4K, Família"
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
                required
              />
            </label>
            <label>
              Rótulo do grupo
              <input
                placeholder="Ex.: Grupo 1, Grupo 2, Família"
                value={groupLabel}
                onChange={(e) => setGroupLabel(e.target.value)}
              />
            </label>
            <label>
              Status de entrada no grupo
              <select
                value={isOpen ? "aberto" : "fechado"}
                onChange={(e) => setIsOpen(e.target.value === "aberto")}
              >
                <option value="aberto">Aberto (aceitando participantes)</option>
                <option value="fechado">Fechado (somente gestão manual do admin)</option>
              </select>
            </label>
            <label>
              Valor anual real (R$)
              <input
                placeholder="Ex.: 862.80"
                inputMode="decimal"
                value={annualValueStr}
                onChange={(e) => setAnnualValueStr(e.target.value)}
                required
              />
            </label>
            <label>
              Ou digite o mensal (calcula ×12)
              <input
                placeholder="Ex.: 71.90"
                inputMode="decimal"
                onChange={(e) => handleMonthlyHelper(e.target.value)}
              />
            </label>
            <label>
              Base de divisão (pessoas)
              <input
                type="number"
                min={1}
                value={seatsStr}
                onChange={(e) => setSeatsStr(e.target.value)}
                required
              />
            </label>
            <label>
              Acréscimo no cálculo (%)
              <input
                type="number"
                min={0}
                max={100}
                step="1"
                value={marginStr}
                onChange={(e) => setMarginStr(e.target.value)}
              />
            </label>

            <div className="full calc-preview">
              <div className="calc-preview-head">
                <Calculator size={15} />
                <strong>Simulação da anuidade por pessoa</strong>
              </div>
              <div className="calc-preview-grid">
                <div>
                  <small>Rateio simples</small>
                  <b>{brl(baseShare)}</b>
                </div>
                <div>
                  <small>Anuidade calculada</small>
                  <b className="positive">{brl(suggestedCharge)}</b>
                </div>
                <div>
                  <small>Equivalente mensal</small>
                  <b>{brl(effectiveCharge / 12)}/mês</b>
                </div>
              </div>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={autoCalc}
                  onChange={(e) => {
                    setAutoCalc(e.target.checked);
                    if (!e.target.checked) setCustomChargeStr(String(suggestedCharge));
                  }}
                />
                <span>Usar valor calculado automaticamente ({brl(suggestedCharge)})</span>
              </label>
              {!autoCalc && (
                <label style={{ marginTop: 8 }}>
                  Valor anual personalizado por pessoa (R$)
                  <input
                    inputMode="decimal"
                    value={customChargeStr}
                    onChange={(e) => setCustomChargeStr(e.target.value)}
                  />
                </label>
              )}
            </div>

            <label>
              Início do ciclo
              <input type="date" value={contractedAt} onChange={(e) => setContractedAt(e.target.value)} />
            </label>
            <label>
              Próxima renovação
              <input type="date" value={renewsAt} onChange={(e) => setRenewsAt(e.target.value)} />
            </label>

            <div className="full">
              <span style={{ fontSize: 11, color: "#647188", fontWeight: 600, display: "block", marginBottom: 6 }}>
                Cor do cartão
              </span>
              <div className="color-swatches">
                {COLOR_SWATCHES.map((hex) => (
                  <button
                    type="button"
                    key={hex}
                    className={`swatch ${color === hex ? "selected" : ""}`}
                    style={{ background: hex }}
                    onClick={() => setColor(hex)}
                    aria-label={`Selecionar cor ${hex}`}
                  />
                ))}
              </div>
            </div>

            <label className="full">
              Observações (sem senhas)
              <textarea
                placeholder="Regras de uso, telas simultâneas, ciclo de renovação..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="secondary-btn" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? "Salvando..." : service ? "Salvar alterações" : "Salvar serviço"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

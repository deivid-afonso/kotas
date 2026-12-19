import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { AlertCircle, Check, Copy, ExternalLink, QrCode, X } from "lucide-react";
import { generatePixBrCode } from "../lib/pix";
import type { AppSettings } from "../types";
import { brl } from "../utils";

interface PixQrBoxProps {
  amount: number;
  txid: string;
  description?: string;
  settings: AppSettings;
  compact?: boolean;
}

export function PixQrBox({ amount, txid, description, settings, compact = false }: PixQrBoxProps) {
  const [qrUrl, setQrUrl] = useState<string>("");
  const [copied, setCopied] = useState(false);

  const brCode = generatePixBrCode({
    pixKey: settings.pix_key,
    keyType: settings.pix_key_type,
    receiverName: settings.pix_receiver_name,
    receiverCity: settings.pix_receiver_city,
    amount,
    txid,
    description,
  });

  useEffect(() => {
    let cancelled = false;
    if (!brCode) return;
    QRCode.toDataURL(brCode, { width: compact ? 180 : 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrUrl("");
      });
    return () => {
      cancelled = true;
    };
  }, [brCode, compact]);

  const effectiveQrUrl = brCode ? qrUrl : "";

  const handleCopy = async () => {
    if (!brCode) return;
    try {
      await navigator.clipboard.writeText(brCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* fallback ignored */
    }
  };

  const safePixLink =
    settings.pix_link && /^https?:\/\//i.test(settings.pix_link.trim())
      ? settings.pix_link.trim()
      : "";

  if (!settings.pix_key && !safePixLink) {
    return (
      <div className="warning-note" style={{ marginBottom: 0 }}>
        <AlertCircle size={16} />
        <span>
          Chave PIX ainda não configurada pelo administrador. Cadastre na aba <b>PIX</b> para gerar o QR Code.
        </span>
      </div>
    );
  }

  return (
    <div className={`pix-qr-box ${compact ? "compact" : ""}`}>
      {settings.pix_key && (
        <div className="pix-qr-img-wrap">
          {effectiveQrUrl ? (
            <img src={effectiveQrUrl} alt={`QR Code PIX de ${brl(amount)}`} width={compact ? 160 : 200} height={compact ? 160 : 200} />
          ) : (
            <div className="pix-qr-placeholder">
              <QrCode size={42} />
            </div>
          )}
        </div>
      )}
      <div className="pix-qr-info">
        <div className="pix-amount-badge">
          <small>Valor exato da anuidade (PIX)</small>
          <strong>{brl(amount)}</strong>
        </div>
        {settings.pix_key && (
          <>
            <p className="pix-receiver">
              Recebedor: <b>{settings.pix_receiver_name}</b> · {settings.pix_receiver_city}
            </p>
            <p className="pix-receiver">
              Chave ({settings.pix_key_type}): <code>{settings.pix_key}</code>
            </p>
            <label className="pix-code-label">
              PIX Copia e Cola
              <textarea readOnly value={brCode} rows={3} onFocus={(e) => e.target.select()} />
            </label>
            <button type="button" className="primary-btn" onClick={handleCopy} style={{ width: "100%" }}>
              {copied ? (
                <>
                  <Check size={15} /> Código PIX copiado!
                </>
              ) : (
                <>
                  <Copy size={15} /> Copiar código PIX
                </>
              )}
            </button>
          </>
        )}
        {safePixLink && (
          <a
            href={safePixLink}
            target="_blank"
            rel="noopener noreferrer"
            className="secondary-btn"
            style={{ width: "100%", textAlign: "center" }}
          >
            <ExternalLink size={15} /> Abrir link de pagamento PIX
          </a>
        )}
      </div>
    </div>
  );
}

interface PixQrModalProps {
  title: string;
  subtitle?: string;
  amount: number;
  txid: string;
  description?: string;
  settings: AppSettings;
  onClose: () => void;
}

export function PixQrModal({
  title,
  subtitle,
  amount,
  txid,
  description,
  settings,
  onClose,
}: PixQrModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className="modal"
        style={{ width: "min(640px, 100%)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">PAGAMENTO PIX · ANUIDADE</p>
            <h2>{title}</h2>
            {subtitle && <p className="muted" style={{ marginTop: 4 }}>{subtitle}</p>}
          </div>
          <button className="close-btn" onClick={onClose} aria-label="Fechar">
            <X />
          </button>
        </div>
        <PixQrBox amount={amount} txid={txid} description={description} settings={settings} />
        <div className="modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

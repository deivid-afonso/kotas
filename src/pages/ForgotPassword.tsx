import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, CheckCircle2, Mail, Zap } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { EmailInput } from "../components/EmailInput";

export default function ForgotPassword({ onGoLogin }: { onGoLogin: () => void }) {
  const { requestPasswordReset } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const err = await requestPasswordReset(email);
    setLoading(false);
    if (err) {
      setError(err);
      return;
    }
    setSent(true);
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-header">
          <div className="brand-mark">
            <Zap size={20} fill="currentColor" />
          </div>
          <h1>
            assina<span className="brand-dot">.</span>
          </h1>
          <p>Recuperação de senha</p>
        </div>

        {sent ? (
          <div className="login-success-box" role="status">
            <CheckCircle2 size={32} className="positive" />
            <h2>Link enviado!</h2>
            <p>
              Enviamos um link de recuperação para <b>{email.trim().toLowerCase()}</b>. Abra seu e-mail
              (confira também o spam) e clique no link para criar uma nova senha.
            </p>
            <button type="button" className="login-submit" onClick={onGoLogin}>
              <ArrowLeft size={16} /> Voltar para o login
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate>
            {error && (
              <div className="login-error" role="alert">
                <AlertCircle size={15} />
                {error}
              </div>
            )}

            <p className="muted" style={{ fontSize: 12, marginBottom: 18, lineHeight: 1.5 }}>
              Digite o e-mail da sua conta e enviaremos um link para você redefinir sua senha.
            </p>

            <label className="login-field">
              <span>E-mail cadastrado</span>
              <EmailInput
                value={email}
                onChange={(next) => {
                  setEmail(next);
                  setError(null);
                }}
                autoFocus
              />
            </label>

            <button type="submit" className="login-submit" disabled={loading}>
              {loading ? (
                <div className="spinner small" />
              ) : (
                <>
                  <Mail size={16} /> Enviar link de recuperação
                </>
              )}
            </button>

            <div className="login-divider">
              <span>ou</span>
            </div>

            <button type="button" className="login-register-btn" onClick={onGoLogin}>
              <ArrowLeft size={14} style={{ verticalAlign: "-2px", marginRight: 6 }} />
              Voltar para o login
            </button>
          </form>
        )}
      </div>

      <p className="login-footer">© 2026 Assina · Assinaturas anuais compartilhadas via PIX</p>
    </div>
  );
}

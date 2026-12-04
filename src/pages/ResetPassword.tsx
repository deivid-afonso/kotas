import { useState, type FormEvent } from "react";
import { AlertCircle, Check, Eye, EyeOff, KeyRound, Zap } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";

export default function ResetPassword() {
  const { updatePassword, clearPasswordRecovery } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError("A nova senha deve ter pelo menos 6 caracteres.");
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    setLoading(true);
    const err = await updatePassword(password);
    if (err) {
      setError(err);
      setLoading(false);
    }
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
          <p>Defina sua nova senha de acesso</p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="login-error" role="alert">
              <AlertCircle size={15} />
              {error}
            </div>
          )}

          <label className="login-field">
            <span>Nova senha</span>
            <div className="password-wrap">
              <input
                type={showPassword ? "text" : "password"}
                placeholder="Mínimo 6 caracteres"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                autoComplete="new-password"
                autoFocus
                required
              />
              <button
                type="button"
                className="eye-btn"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <label className="login-field">
            <span>Confirmar nova senha</span>
            <input
              type={showPassword ? "text" : "password"}
              placeholder="Repita a nova senha"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setError(null);
              }}
              autoComplete="new-password"
              required
            />
          </label>

          <button type="submit" className="login-submit" disabled={loading}>
            {loading ? (
              <div className="spinner small" />
            ) : (
              <>
                <KeyRound size={16} /> Salvar nova senha <Check size={15} />
              </>
            )}
          </button>

          <div className="login-divider">
            <span>ou</span>
          </div>

          <button type="button" className="login-register-btn" onClick={clearPasswordRecovery}>
            Cancelar
          </button>
        </form>
      </div>

      <p className="login-footer">© 2026 Assina · Assinaturas anuais compartilhadas via PIX</p>
    </div>
  );
}

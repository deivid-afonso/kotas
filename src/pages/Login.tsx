import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowLeft, Eye, EyeOff, LogIn, Zap } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { EmailInput } from "../components/EmailInput";

export default function Login({
  onGoRegister,
  onGoForgot,
  onGoHome,
}: {
  onGoRegister: () => void;
  onGoForgot: () => void;
  onGoHome?: () => void;
}) {
  const { login, isSupabaseMode } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const err = await login(email, password);
    if (err) {
      setError(err);
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        {onGoHome && (
          <button type="button" className="auth-back-link" onClick={onGoHome}>
            <ArrowLeft size={14} /> Voltar para o início
          </button>
        )}
        <div className="login-header">
          <div className="brand-mark">
            <Zap size={20} fill="currentColor" />
          </div>
          <h1>
            assina<span className="brand-dot">.</span>
          </h1>
          <p>Faça login para gerenciar suas assinaturas</p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          {error && (
            <div className="login-error" role="alert">
              <AlertCircle size={15} />
              {error}
            </div>
          )}

          <label className="login-field">
            <span>E-mail</span>
            <EmailInput
              value={email}
              onChange={(next) => {
                setEmail(next);
                setError(null);
              }}
              autoFocus
            />
          </label>

          <div className="login-field">
            <div className="login-field-head">
              <label htmlFor="login-password">Senha</label>
              <button type="button" className="forgot-link" onClick={onGoForgot}>
                Esqueci minha senha
              </button>
            </div>
            <div className="password-wrap">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                placeholder="••••••••"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                autoComplete="current-password"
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
          </div>

          <button type="submit" className="login-submit" disabled={loading}>
            {loading ? (
              <div className="spinner small" />
            ) : (
              <>
                <LogIn size={16} /> Entrar
              </>
            )}
          </button>
        </form>

        <div className="login-divider">
          <span>ou</span>
        </div>

        <button type="button" className="login-register-btn" onClick={onGoRegister}>
          Criar uma conta
        </button>

        {!isSupabaseMode && (
          <div className="login-demo">
            <p>Modo demonstração local (sem Supabase configurado)</p>
            <div className="demo-accounts">
              <button
                type="button"
                onClick={() => {
                  setEmail("admin@assina.local");
                  setPassword("admin123");
                }}
              >
                <strong>Admin demo</strong>
                <small>admin@assina.local · admin123</small>
              </button>
            </div>
          </div>
        )}
      </div>

      <p className="login-footer">© 2026 Assina · Assinaturas anuais compartilhadas via PIX</p>
    </div>
  );
}

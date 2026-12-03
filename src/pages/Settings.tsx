import { Database, Moon, Sun, Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";

interface SettingsProps {
  darkMode: boolean;
  onToggleTheme: () => void;
}

export default function Settings({ darkMode, onToggleTheme }: SettingsProps) {
  const { user, isAdmin, isSupabaseMode } = useAuth();
  const navigate = useNavigate();

  return (
    <>
      <div className="page-heading">
        <div>
          <p className="eyebrow">SISTEMA</p>
          <h1>Configurações</h1>
          <p className="muted">Preferências da sua conta e do espaço de gestão.</p>
        </div>
      </div>
      <div className="panel settings-list">
        <div className="setting-row">
          <div>
            <strong>Conta conectada</strong>
            <p>
              {user?.name} · {user?.email} ({isAdmin ? "Administrador" : "Participante"})
            </p>
          </div>
          <span className="tag-status ativo">{isAdmin ? "Admin" : "Amigo"}</span>
        </div>

        <div className="setting-row">
          <div>
            <strong>Armazenamento e autenticação</strong>
            <p>
              {isSupabaseMode
                ? "Conectado ao Supabase (Auth + PostgreSQL + Storage)"
                : "Modo demonstração local (configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY para sincronizar entre dispositivos)"}
            </p>
          </div>
          <span className={`tag-status ${isSupabaseMode ? "ativo" : "pendente"}`}>
            <Database size={12} style={{ verticalAlign: "-2px", marginRight: 4 }} />
            {isSupabaseMode ? "Supabase ativo" : "Modo local"}
          </span>
        </div>

        {isAdmin && (
          <div className="setting-row">
            <div>
              <strong>Chave PIX Direto</strong>
              <p>Gerencie sua chave PIX (taxa R$ 0) e os dados do recebedor.</p>
            </div>
            <button className="secondary-btn" onClick={() => navigate("/pix")}>
              <Zap size={15} /> Configurar PIX
            </button>
          </div>
        )}

        <div className="setting-row">
          <div>
            <strong>Privacidade de acessos</strong>
            <p>O Assina não armazena senhas de streaming — somente gestão de assinaturas, anuidades e PIX.</p>
          </div>
          <span className="tag-status ativo">Seguro</span>
        </div>

        <div className="setting-row">
          <div>
            <strong>Tema da interface</strong>
            <p>{darkMode ? "Tema escuro ativado" : "Tema claro ativado"}</p>
          </div>
          <button className="secondary-btn" onClick={onToggleTheme}>
            {darkMode ? <Sun size={15} /> : <Moon size={15} />}{" "}
            {darkMode ? "Usar claro" : "Usar escuro"}
          </button>
        </div>
      </div>
    </>
  );
}

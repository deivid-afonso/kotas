import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Lock,
  QrCode,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { listPublicServices } from "../api/services";
import { DEFAULT_SERVICES } from "../data";
import type { Service } from "../types";
import { brl } from "../utils";

type CategoryKey = "all" | "video" | "ai" | "lifestyle";

const AI_NAMES = new Set([
  "Google AI Pro (Gemini)",
  "ChatGPT Plus",
  "Claude Pro",
  "Perplexity Pro",
  "Canva Pro (IA)",
  "Microsoft 365",
]);

const LIFESTYLE_NAMES = new Set([
  "Spotify",
  "YouTube Premium",
  "Duolingo",
  "Premiere",
  "PlayStation Plus",
  "Apple One",
]);

function getCategory(name: string): Exclude<CategoryKey, "all"> {
  if (AI_NAMES.has(name)) return "ai";
  if (LIFESTYLE_NAMES.has(name)) return "lifestyle";
  return "video";
}

const STEPS = [
  {
    num: "01",
    title: "Crie sua conta grátis",
    desc: "Cadastro rápido em menos de 1 minuto usando seu nome e e-mail — sem cartão de crédito.",
  },
  {
    num: "02",
    title: "Escolha os serviços",
    desc: "Explore mais de 20 assinaturas de streaming, música, idiomas e IA com valor anual transparente.",
  },
  {
    num: "03",
    title: "Aprovação e cobrança única",
    desc: "O administrador aprova seu acesso e consolida todos os seus serviços em 1 único pagamento anual.",
  },
  {
    num: "04",
    title: "Pague via PIX e acompanhe",
    desc: "Pague com QR Code ou Copia e Cola direto pelo seu banco, envie o comprovante e veja tudo em tempo real.",
  },
];

const FAQS = [
  {
    q: "Como funciona a divisão de assinaturas no Assina?",
    a: "O Assina organiza grupos de assinatura compartilhada entre amigos e familiares, no modelo de divisão por cotas (estilo Kotas). Você escolhe os serviços que deseja participar, recebe a aprovação do administrador e paga apenas a sua parte proporcional da anuidade — sem planilhas manuais nem cobranças soltas.",
  },
  {
    q: "Quanto consigo economizar dividindo planos anuais?",
    a: "Dependendo do serviço e do número de participantes no grupo, a economia pode chegar a até 80% em comparação a contratar cada plataforma sozinho no valor mensal cheio.",
  },
  {
    q: "Por que o pagamento é anual e somente via PIX?",
    a: "O ciclo anual elimina o trabalho de cobrar e conferir pagamentos todo mês, evita atrasos e traz previsibilidade para o grupo inteiro. O PIX direto (QR Code e Copia e Cola no padrão Banco Central) garante confirmação rápida e simples pelo aplicativo do seu banco.",
  },
  {
    q: "Posso participar de vários serviços ao mesmo tempo?",
    a: "Sim! Você pode escolher quantos serviços quiser — por exemplo Netflix, Disney+, Spotify, Duolingo e Google AI Pro. O sistema soma tudo automaticamente em uma única cobrança anual consolidada para você pagar em um só PIX.",
  },
  {
    q: "O Assina armazena senhas das contas de streaming?",
    a: "Não. Por segurança e privacidade, o Assina não guarda senhas ou credenciais de acesso no site nem no banco de dados. A plataforma cuida exclusivamente da organização dos grupos, solicitações, ciclos de renovação e controle financeiro PIX.",
  },
  {
    q: "Como acompanho se meu pagamento foi confirmado e quando renova?",
    a: "Dentro do seu painel você vê todos os serviços ativos, os pedidos aguardando aprovação com valor total, o status de pagamento de cada item (Pago, Pendente ou Aguardando confirmação) e a data da próxima renovação de cada assinatura.",
  },
];

interface LandingProps {
  onGoLogin: () => void;
  onGoRegister: () => void;
}

export default function Landing({ onGoLogin, onGoRegister }: LandingProps) {
  const [services, setServices] = useState<Service[]>(DEFAULT_SERVICES);
  const [category, setCategory] = useState<CategoryKey>("all");
  const [query, setQuery] = useState("");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let cancelled = false;
    listPublicServices()
      .then((rows) => {
        if (!cancelled && rows.length > 0) {
          // Deduplica por nome do serviço na vitrine pública (priorizando grupos abertos)
          const byName = new Map<string, Service>();
          for (const row of rows) {
            const key = row.name.trim().toLowerCase();
            const existing = byName.get(key);
            if (!existing || (existing.isOpen === false && row.isOpen !== false)) {
              byName.set(key, row);
            }
          }
          setServices(Array.from(byName.values()));
        }
      })
      .catch(() => {
        /* fallback já carregado com DEFAULT_SERVICES */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredServices = useMemo(() => {
    return services.filter((s) => {
      if (category !== "all" && getCategory(s.name) !== category) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.plan.toLowerCase().includes(q) ||
          s.notes.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [services, category, query]);

  const sampleBundle = useMemo(() => {
    const preferred = ["Netflix", "Disney+", "Spotify", "Duolingo", "Google AI Pro (Gemini)"];
    const matched = preferred
      .map((name) => services.find((s) => s.name === name))
      .filter((s): s is Service => Boolean(s));
    const items = matched.length >= 3 ? matched : services.slice(0, 5);
    const soloAnnual = items.reduce((sum, s) => sum + s.annualValue, 0);
    const sharedAnnual = items.reduce((sum, s) => sum + s.chargeValue, 0);
    const savedPct =
      soloAnnual > 0 ? Math.max(0, Math.round(((soloAnnual - sharedAnnual) / soloAnnual) * 100)) : 0;
    return { items, soloAnnual, sharedAnnual, savedPct };
  }, [services]);

  return (
    <div className="landing-page">
      <header className="landing-nav">
        <div className="landing-container landing-nav-inner">
          <a href="#topo" className="landing-brand">
            <span className="brand-mark">
              <Zap size={18} fill="currentColor" />
            </span>
            <span>
              assina<span className="brand-dot">.</span>
            </span>
          </a>

          <nav className="landing-links" aria-label="Navegação da página inicial">
            <a href="#como-funciona">Como funciona</a>
            <a href="#catalogo">Serviços</a>
            <a href="#beneficios">Benefícios</a>
            <a href="#duvidas">Dúvidas</a>
          </nav>

          <div className="landing-nav-actions">
            <button type="button" className="landing-ghost-btn" onClick={onGoLogin}>
              Entrar
            </button>
            <button type="button" className="primary-btn" onClick={onGoRegister}>
              Criar conta grátis
            </button>
          </div>
        </div>
      </header>

      <main id="topo">
        {/* HERO */}
        <section className="landing-hero">
          <div className="landing-container landing-hero-grid">
            <div className="landing-hero-copy">
              <span className="landing-pill">
                <Sparkles size={14} /> Divisão de assinaturas anuais · Pagamento via PIX
              </span>
              <h1>
                Divida assinaturas de <span>streaming, música e IA</span> e economize até 80% no ano
              </h1>
              <p className="landing-lead">
                Substitua planilhas e cobranças manuais por uma plataforma clara e transparente.
                Escolha seus streamings e ferramentas de IA favoritos, acompanhe tudo pelo celular e
                pague apenas uma <b>anuidade consolidada via PIX</b>.
              </p>

              <div className="landing-cta-row">
                <button type="button" className="primary-btn landing-cta-lg" onClick={onGoRegister}>
                  Começar grátis <ArrowRight size={17} />
                </button>
                <button type="button" className="landing-outline-btn landing-cta-lg" onClick={onGoLogin}>
                  Já tenho conta
                </button>
              </div>

              <div className="landing-trust-strip">
                <span>
                  <Check size={14} /> Pagamento único anual via PIX
                </span>
                <span>
                  <Check size={14} /> {services.length} serviços disponíveis
                </span>
                <span>
                  <Check size={14} /> Sem senhas expostas
                </span>
              </div>
            </div>

            <aside className="landing-savings-card" aria-label="Simulação de economia anual">
              <div className="savings-card-head">
                <span className="savings-badge">Economia de ~{sampleBundle.savedPct}%</span>
                <strong>Exemplo de combo compartilhado</strong>
                <small>Compare o valor anual sozinho × dividido em grupo</small>
              </div>
              <div className="savings-list">
                {sampleBundle.items.map((item) => (
                  <div className="savings-row" key={item.id}>
                    <span className="mini-logo" style={{ background: item.color }}>
                      {item.name[0]}
                    </span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <b>{item.name}</b>
                      <small>{item.plan}</small>
                    </div>
                    <div className="savings-prices">
                      <s>{brl(item.annualValue)}</s>
                      <strong>{brl(item.chargeValue)}/ano</strong>
                    </div>
                  </div>
                ))}
              </div>
              <div className="savings-footer">
                <div>
                  <small>Total anual no grupo</small>
                  <strong>{brl(sampleBundle.sharedAnnual)}</strong>
                  <span>≈ {brl(sampleBundle.sharedAnnual / 12)}/mês pelos {sampleBundle.items.length} serviços</span>
                </div>
                <button type="button" className="primary-btn" onClick={onGoRegister}>
                  Quero economizar
                </button>
              </div>
            </aside>
          </div>
        </section>

        {/* COMO FUNCIONA */}
        <section id="como-funciona" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <p className="eyebrow">PASSO A PASSO</p>
              <h2>Como funciona o compartilhamento de cotas</h2>
              <p>
                Inspirado na simplicidade de dividir custos em grupo, pensado para eliminar
                inadimplência, planilhas desatualizadas e cobranças todo mês.
              </p>
            </div>

            <div className="landing-steps-grid">
              {STEPS.map((step) => (
                <article className="landing-step-card" key={step.num}>
                  <span className="step-number">{step.num}</span>
                  <h3>{step.title}</h3>
                  <p>{step.desc}</p>
                </article>
              ))}
            </div>

            <div className="landing-roles-grid">
              <div className="landing-role-card">
                <div className="role-icon blue">
                  <Users size={20} />
                </div>
                <h3>Para Participantes (quem quer economizar)</h3>
                <ul>
                  <li>
                    <Check size={14} /> Veja todos os serviços disponíveis com valor anual e equivalente mensal
                  </li>
                  <li>
                    <Check size={14} /> Selecione vários serviços e acompanhe o total ao vivo antes de confirmar
                  </li>
                  <li>
                    <Check size={14} /> Receba 1 único QR Code PIX consolidado e acompanhe seu status de pagamento
                  </li>
                </ul>
              </div>
              <div className="landing-role-card">
                <div className="role-icon green">
                  <Wallet size={20} />
                </div>
                <h3>Para Administradores (quem organiza o grupo)</h3>
                <ul>
                  <li>
                    <Check size={14} /> Controle todas as assinaturas, ciclos de renovação e participantes em um painel
                  </li>
                  <li>
                    <Check size={14} /> Aprove pedidos com suporte a anuidade cheia, proporcional em meses ou isenção
                  </li>
                  <li>
                    <Check size={14} /> Gere cobranças PIX direto na sua chave e dê baixa em 1 clique
                  </li>
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* CATÁLOGO PÚBLICO */}
        <section id="catalogo" className="landing-section landing-section-alt">
          <div className="landing-container">
            <div className="landing-section-head">
              <p className="eyebrow">CATÁLOGO DE ASSINATURAS</p>
              <h2>Serviços disponíveis para dividir</h2>
              <p>
                Streamings de vídeo, esportes, música, idiomas e ferramentas de inteligência
                artificial com valores anuais transparentes.
              </p>
            </div>

            <div className="landing-catalog-toolbar">
              <div className="landing-search">
                <Search size={16} />
                <input
                  placeholder="Buscar Netflix, Duolingo, ChatGPT, Disney+..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Buscar serviço no catálogo"
                />
              </div>
              <div className="landing-cat-pills" role="tablist" aria-label="Categorias de serviços">
                {(
                  [
                    ["all", `Todos (${services.length})`],
                    ["video", "Streaming & TV"],
                    ["ai", "IA & Produtividade"],
                    ["lifestyle", "Música, Esportes & Idiomas"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    type="button"
                    key={key}
                    role="tab"
                    aria-selected={category === key}
                    className={`landing-cat-pill ${category === key ? "active" : ""}`}
                    onClick={() => setCategory(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="landing-catalog-grid">
              {filteredServices.map((s) => (
                <article className="landing-service-card" key={s.id}>
                  <div className="landing-service-top">
                    <div className="service-logo" style={{ background: s.color }}>
                      {s.name[0]}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <h3>{s.name}</h3>
                      <small>{s.plan}</small>
                    </div>
                  </div>
                  <p className="landing-service-desc">{s.notes}</p>
                  <div className="landing-service-bottom">
                    <div>
                      <strong>{brl(s.chargeValue)}</strong>
                      <small>anual · ≈ {brl(s.chargeValue / 12)}/mês</small>
                    </div>
                    <button type="button" className="landing-join-btn" onClick={onGoRegister}>
                      Participar
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* BENEFÍCIOS */}
        <section id="beneficios" className="landing-section">
          <div className="landing-container">
            <div className="landing-section-head">
              <p className="eyebrow">POR QUE USAR O ASSINA</p>
              <h2>Feito para substituir planilhas de uma vez por todas</h2>
            </div>

            <div className="landing-benefits-grid">
              <article className="landing-benefit-card">
                <div className="benefit-icon">
                  <QrCode size={20} />
                </div>
                <h3>PIX Direto simplificado</h3>
                <p>
                  Geração automática de QR Code e PIX Copia e Cola no padrão do Banco Central para
                  pagar sua anuidade em segundos direto pelo app do banco.
                </p>
              </article>
              <article className="landing-benefit-card">
                <div className="benefit-icon">
                  <ShieldCheck size={20} />
                </div>
                <h3>Transparência total no painel</h3>
                <p>
                  Cada participante vê exatamente quanto paga, quais serviços estão ativos, o que
                  está aguardando aprovação e o status do pagamento.
                </p>
              </article>
              <article className="landing-benefit-card">
                <div className="benefit-icon">
                  <Lock size={20} />
                </div>
                <h3>Privacidade em primeiro lugar</h3>
                <p>
                  Não coletamos nem armazenamos senhas das suas contas de streaming — o foco é 100%
                  em organização de cotas, prazos e pagamentos.
                </p>
              </article>
              <article className="landing-benefit-card">
                <div className="benefit-icon">
                  <Smartphone size={20} />
                </div>
                <h3>Pensado para o celular</h3>
                <p>
                  Interface rápida e responsiva para escolher serviços, copiar o código PIX e enviar
                  o comprovante direto do celular.
                </p>
              </article>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="duvidas" className="landing-section landing-section-alt">
          <div className="landing-container landing-faq-wrap">
            <div className="landing-section-head">
              <p className="eyebrow">PERGUNTAS FREQUENTES</p>
              <h2>Tire suas dúvidas sobre o Assina</h2>
            </div>

            <div className="landing-faq-list">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div className={`landing-faq-item ${isOpen ? "open" : ""}`} key={item.q}>
                    <button
                      type="button"
                      className="landing-faq-q"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} />
                    </button>
                    {isOpen && <p className="landing-faq-a">{item.a}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* CTA FINAL */}
        <section className="landing-final-cta">
          <div className="landing-container">
            <div className="landing-cta-box">
              <h2>Pronto para economizar nas suas assinaturas este ano?</h2>
              <p>
                Crie sua conta gratuita agora, escolha os serviços que você realmente usa e pague
                tudo em um único PIX anual.
              </p>
              <div className="landing-cta-row" style={{ justifyContent: "center" }}>
                <button type="button" className="primary-btn landing-cta-lg" onClick={onGoRegister}>
                  Criar minha conta grátis <ArrowRight size={17} />
                </button>
                <button type="button" className="landing-outline-btn landing-cta-lg" onClick={onGoLogin}>
                  Entrar na minha conta
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-container landing-footer-inner">
          <div>
            <div className="landing-brand" style={{ marginBottom: 8 }}>
              <span className="brand-mark">
                <Zap size={16} fill="currentColor" />
              </span>
              <span>
                assina<span className="brand-dot">.</span>
              </span>
            </div>
            <p className="landing-footer-note">
              Plataforma independente para gestão e divisão de assinaturas anuais entre amigos e
              familiares via PIX. As marcas mencionadas pertencem aos seus respectivos titulares;
              respeite sempre os termos de uso de cada serviço.
            </p>
          </div>
          <div className="landing-footer-links">
            <a href="#como-funciona">Como funciona</a>
            <a href="#catalogo">Serviços</a>
            <a href="#duvidas">Perguntas frequentes</a>
            <button type="button" onClick={onGoLogin}>
              Entrar
            </button>
          </div>
        </div>
        <div className="landing-container landing-footer-copy">
          © 2026 Assina · Gestão de assinaturas anuais compartilhadas
        </div>
      </footer>
    </div>
  );
}

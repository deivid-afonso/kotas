import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../contexts/AuthContext";
import { resetDemoState } from "../api/demoStore";
import App from "../App";

afterEach(() => {
  cleanup();
  resetDemoState();
  try {
    localStorage.clear();
  } catch {
    /* ok */
  }
});

beforeEach(() => {
  resetDemoState();
  try {
    localStorage.clear();
  } catch {
    /* ok */
  }
});

function renderApp(route = "/") {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function openLoginFromLanding() {
  const buttons = await screen.findAllByRole("button", { name: "Entrar" });
  await userEvent.click(buttons[0]);
  await screen.findByText("Faça login para gerenciar suas assinaturas");
}

describe("App - Landing, Login, Registration & Recovery", () => {
  it("shows public landing page with how-it-works, catalog and FAQ when unauthenticated", async () => {
    renderApp();
    expect(
      await screen.findByText(/Como funciona o compartilhamento de cotas/i, {}, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Serviços disponíveis para dividir")).toBeInTheDocument();
    expect(screen.getByText("Tire suas dúvidas sobre o Assina")).toBeInTheDocument();
  });

  it("rejects wrong password", async () => {
    renderApp();
    await openLoginFromLanding();
    await userEvent.type(screen.getByPlaceholderText("seu@email.com"), "admin@assina.local");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
  });

  it("logs in as demo admin", async () => {
    renderApp();
    await openLoginFromLanding();
    await userEvent.type(screen.getByPlaceholderText("seu@email.com"), "admin@assina.local");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "admin123");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(
      () => expect(screen.queryByText(/(Bom dia|Boa tarde|Boa noite), Admin/)).toBeInTheDocument(),
      { timeout: 3000 },
    );
  });

  it("registers and logs in as a new friend", async () => {
    renderApp();
    const createBtns = await screen.findAllByRole("button", { name: "Criar conta grátis" });
    await userEvent.click(createBtns[0]);
    await userEvent.type(await screen.findByPlaceholderText("Seu nome"), "Lais Teste");
    await userEvent.type(screen.getByPlaceholderText("seu@email.com"), "lais@email.com");
    await userEvent.type(screen.getByPlaceholderText("Mínimo 6 caracteres"), "lais123456");
    await userEvent.type(screen.getByPlaceholderText("Repita a senha"), "lais123456");
    await userEvent.click(screen.getByRole("button", { name: /Criar conta/ }));
    await waitFor(() => expect(screen.queryByText(/Olá, Lais/)).toBeInTheDocument(), {
      timeout: 3000,
    });
  });

  it("opens forgot password flow and sends recovery confirmation", async () => {
    renderApp();
    await openLoginFromLanding();
    await userEvent.click(await screen.findByRole("button", { name: "Esqueci minha senha" }));
    expect(await screen.findByText("Recuperação de senha")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("seu@email.com"), "admin@assina.local");
    await userEvent.click(screen.getByRole("button", { name: /Enviar link de recuperação/ }));
    expect(await screen.findByText("Link enviado!")).toBeInTheDocument();
  });
});

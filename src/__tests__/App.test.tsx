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

describe("App - Login & Registration", () => {
  it("shows login page when unauthenticated", async () => {
    renderApp();
    expect(
      await screen.findByText("Faça login para gerenciar suas assinaturas"),
    ).toBeInTheDocument();
  });

  it("rejects wrong password", async () => {
    renderApp();
    await userEvent.type(await screen.findByPlaceholderText("seu@email.com"), "admin@assina.local");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByText("E-mail ou senha incorretos.")).toBeInTheDocument();
  });

  it("logs in as demo admin", async () => {
    renderApp();
    await userEvent.type(await screen.findByPlaceholderText("seu@email.com"), "admin@assina.local");
    await userEvent.type(screen.getByPlaceholderText("••••••••"), "admin123");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    await waitFor(() => expect(screen.queryByText(/Bom dia, Admin/)).toBeInTheDocument(), {
      timeout: 3000,
    });
  });

  it("registers and logs in as a new friend", async () => {
    renderApp();
    await userEvent.click(await screen.findByRole("button", { name: "Criar uma conta" }));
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
    await userEvent.click(await screen.findByRole("button", { name: "Esqueci minha senha" }));
    expect(await screen.findByText("Recuperação de senha")).toBeInTheDocument();
    await userEvent.type(screen.getByPlaceholderText("seu@email.com"), "admin@assina.local");
    await userEvent.click(screen.getByRole("button", { name: /Enviar link de recuperação/ }));
    expect(await screen.findByText("Link enviado!")).toBeInTheDocument();
  });
});

import { useMemo } from "react";

const EMAIL_DOMAINS = [
  "gmail.com",
  "hotmail.com",
  "outlook.com",
  "icloud.com",
  "yahoo.com.br",
  "live.com",
];

interface EmailInputProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  required?: boolean;
}

export function EmailInput({
  value,
  onChange,
  placeholder = "seu@email.com",
  autoFocus = false,
  required = true,
}: EmailInputProps) {
  const suggestions = useMemo(() => {
    const trimmed = value.trim();
    if (!trimmed) return [];
    const atIdx = trimmed.indexOf("@");
    const localPart = atIdx >= 0 ? trimmed.slice(0, atIdx) : trimmed;
    const domainPart = atIdx >= 0 ? trimmed.slice(atIdx + 1).toLowerCase() : "";
    if (!localPart) return [];

    // Se já digitou um domínio completo da lista, oculta sugestões
    if (EMAIL_DOMAINS.includes(domainPart)) return [];

    const filtered = domainPart
      ? EMAIL_DOMAINS.filter((d) => d.startsWith(domainPart))
      : EMAIL_DOMAINS;

    return filtered.map((domain) => ({
      domain,
      full: `${localPart}@${domain}`,
    }));
  }, [value]);

  return (
    <div className="email-input-wrap">
      <input
        type="email"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="email"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect="off"
        autoFocus={autoFocus}
        required={required}
      />
      {suggestions.length > 0 && (
        <div className="email-suggestions" role="listbox" aria-label="Sugestões de provedor de e-mail">
          {suggestions.map((s) => (
            <button
              type="button"
              key={s.domain}
              className="email-chip"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(s.full)}
            >
              @{s.domain}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

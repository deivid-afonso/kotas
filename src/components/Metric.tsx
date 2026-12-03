import { ChevronRight, type LucideIcon } from "lucide-react";

interface MetricProps {
  label: string;
  value: string;
  detail: string;
  tone: "blue" | "green" | "yellow" | "red";
  icon: LucideIcon;
  onClick?: () => void;
}

export function Metric({ label, value, detail, tone, icon: Icon, onClick }: MetricProps) {
  const isClickable = Boolean(onClick);
  const content = (
    <>
      <div className="metric-top-row">
        <div className={`metric-icon ${tone}`}>
          <Icon size={18} />
        </div>
        {isClickable && <ChevronRight size={16} className="metric-chevron" aria-hidden="true" />}
      </div>
      <p>{label}</p>
      <strong>{value}</strong>
      <small className={tone === "red" ? "negative" : "positive"}>↗ {detail}</small>
    </>
  );

  if (isClickable) {
    return (
      <button
        type="button"
        className="metric-card clickable"
        onClick={onClick}
        aria-label={`${label}: ${value} — ver detalhes`}
      >
        {content}
      </button>
    );
  }

  return <div className="metric-card">{content}</div>;
}

"use client";

import type { PaymentMethod } from "@prisma/client";
import { useId } from "react";
import styles from "./payment-method-picker.module.css";

export const paymentLabels: Record<PaymentMethod, string> = {
  PIX: "Pix",
  CARTAO: "Cartão",
  DINHEIRO: "Dinheiro",
};

const methods = ["PIX", "CARTAO", "DINHEIRO"] as const;

function PaymentIcon({ method }: { method: PaymentMethod }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {method === "PIX" && (
        <>
          <path d="m10.3 3.7-6.6 6.6a2.4 2.4 0 0 0 0 3.4l6.6 6.6a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4l-6.6-6.6a2.4 2.4 0 0 0-3.4 0Z" />
          <path d="M5.5 8.5h2.2l3.2 3.2a1.55 1.55 0 0 0 2.2 0l3.2-3.2h2.2M5.5 15.5h2.2l3.2-3.2a1.55 1.55 0 0 1 2.2 0l3.2 3.2h2.2" />
        </>
      )}
      {method === "CARTAO" && (
        <>
          <rect x="2.5" y="5" width="19" height="14" rx="2" />
          <path d="M2.5 10h19M6 15h4" />
        </>
      )}
      {method === "DINHEIRO" && (
        <>
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M5.5 12h.5m12 0h.5" />
        </>
      )}
    </svg>
  );
}

type PaymentMethodPickerProps = {
  value: PaymentMethod | "" | null | undefined;
  onChange: (method: PaymentMethod) => void;
  disabled?: boolean;
};

export function PaymentMethodPicker({ value, onChange, disabled }: PaymentMethodPickerProps) {
  const group = useId();

  return (
    <fieldset className={styles.picker} disabled={disabled}>
      <legend className="label">Forma de pagamento</legend>
      <div className={styles.options}>
        {methods.map((method) => (
          <label key={method} className={styles.option}>
            <input
              type="radio"
              name={group}
              value={method}
              checked={value === method}
              onChange={() => onChange(method)}
            />
            <PaymentIcon method={method} />
            <span>{paymentLabels[method]}</span>
            {method === "CARTAO" && <small>Crédito ou débito</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

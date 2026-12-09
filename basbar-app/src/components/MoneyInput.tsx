
"use client";

import { useState } from "react";

type MoneyInputProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
};

export function parseMoney(value: string): number | null {
  if (!value.trim()) return null;

  const normalized = value.replace(/\./g, "").replace(",", ".");

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return null;
  }

  const number = Number(normalized);

  return Number.isFinite(number) ? number : null;
}

export function formatMoneyInput(
  value: number | null
): string {
  if (value === null) return "";

  return new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export default function MoneyInput({
  value,
  onChange,
  disabled = false,
  className = "",
  placeholder = "0,00",
}: MoneyInputProps) {
  const [invalid, setInvalid] = useState(false);

  function handleChange(raw: string) {
    const cleaned = raw.replace(/\./g, "");

    if (!/^\d*(,\d{0,2})?$/.test(cleaned)) {
      setInvalid(true);
      return;
    }

    setInvalid(false);

    const parts = cleaned.split(",");

    const integer = parts[0].replace(
      /\B(?=(\d{3})+(?!\d))/g,
      "."
    );

    const formatted =
      parts.length > 1
        ? (integer || "0") + "," + parts[1]
        : integer;

    onChange(formatted);
  }

  function handleBlur() {
    const number = parseMoney(value);

    if (number !== null) {
      onChange(formatMoneyInput(number));
    }

    setInvalid(false);
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={handleBlur}
      aria-invalid={invalid}
      className={`${className} ${
        invalid ? "border-red-500" : ""
      }`}
    />
  );
}

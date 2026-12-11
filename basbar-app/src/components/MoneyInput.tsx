
"use client";

import { useState } from "react";
import { exactTurkishMoneyNumber, formatTurkishMoneyCents, parseTurkishMoneyCents } from "../lib/money-input-precision";

type MoneyInputProps = {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
};

export function parseMoney(value: string): number | null {
  return exactTurkishMoneyNumber(value);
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
    const cents = parseTurkishMoneyCents(value);
    if (cents !== null) {
      onChange(formatTurkishMoneyCents(cents));
    }
    setInvalid(cents === null && value.trim() !== "");
  }

  return (
    <input
      type="text"
      maxLength={80}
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

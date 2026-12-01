const areaCodes = new Set(
  "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(
    " ",
  ),
);

export function nationalDigits(input: string) {
  const digits = input.replace(/\D/g, "");
  return digits.length === 13 && digits.startsWith("55")
    ? digits.slice(2)
    : digits;
}

export function formatPhone(input: string) {
  const digits = nationalDigits(input).slice(0, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  const local = digits.slice(2);
  return `(${digits.slice(0, 2)}) ${local.slice(0, 5)}${local.length > 5 ? `-${local.slice(5)}` : ""}`;
}

export function normalizePhone(input: unknown): string | null {
  if (
    typeof input !== "string" ||
    input.length > 40 ||
    !/^\+?[\d ()-]+$/.test(input.trim())
  )
    return null;
  const digits = nationalDigits(input);
  if (!/^\d{2}9\d{8}$/.test(digits) || !areaCodes.has(digits.slice(0, 2)))
    return null;
  return `+55${digits}`;
}

export function caretAfterDigits(value: string, count: number) {
  if (count <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < value.length; i++)
    if (/\d/.test(value[i]) && ++seen === count) return i + 1;
  return value.length;
}

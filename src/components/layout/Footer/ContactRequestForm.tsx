"use client";

import {
  type FormEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { requestContactAction } from "@/app/contact-actions";
import {
  caretAfterDigits,
  formatPhone,
  nationalDigits,
  normalizePhone,
} from "@/lib/contact/phone";

export function ContactRequestForm() {
  const id = useId();
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<{
    status: "success" | "error";
    message: string;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const update = useCallback((value: string, digitsBeforeCaret: number) => {
    const formatted = formatPhone(value);
    setPhone(formatted);
    setResult(null);
    requestAnimationFrame(() => {
      if (input.current && document.activeElement === input.current) {
        const position = caretAfterDigits(formatted, digitsBeforeCaret);
        input.current.setSelectionRange(position, position);
      }
    });
  }, []);
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    function beforeInput(event: InputEvent) {
      if (
        !element ||
        !["deleteContentBackward", "deleteContentForward"].includes(
          event.inputType,
        )
      )
        return;
      const start = element.selectionStart ?? 0;
      const end = element.selectionEnd ?? start;
      if (start !== end) return;
      event.preventDefault();
      const digits = nationalDigits(element.value);
      const before = element.value.slice(0, start).replace(/\D/g, "").length;
      const index =
        event.inputType === "deleteContentBackward" ? before - 1 : before;
      if (index < 0 || index >= digits.length) return;
      update(digits.slice(0, index) + digits.slice(index + 1), index);
    }
    element.addEventListener("beforeinput", beforeInput);
    return () => element.removeEventListener("beforeinput", beforeInput);
  }, [update]);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    if (!normalizePhone(phone)) {
      setResult({
        status: "error",
        message:
          "Informe um celular válido com DDD e nove dígitos, começando por 9.",
      });
      input.current?.focus();
      return;
    }
    const form = new FormData(event.currentTarget);
    busy.current = true;
    startTransition(async () => {
      setResult(null);
      try {
        const result = await requestContactAction(form);
        if (result.status === "success") setPhone("");
        setResult(result);
      } catch {
        setResult({
          status: "error",
          message:
            "Falha de comunicação. Seu número foi preservado; tente novamente.",
        });
      } finally {
        busy.current = false;
      }
    });
  }
  return (
    <form className="footer-request" onSubmit={submit}>
      <p className="footer-request-call">
        Deixe seu número, e eu entro em contato.
      </p>
      <label className="sr-only" htmlFor={`${id}-phone`}>
        Seu celular com DDD
      </label>
      <div className="footer-phone-row">
        <svg
          className="footer-phone-icon"
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden="true"
          focusable="false"
        >
          <rect x="6.5" y="3" width="11" height="18" rx="2" />
          <path d="M11 17.5h2" />
        </svg>
        <input
          ref={input}
          id={`${id}-phone`}
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="Seu celular com DDD"
          value={phone}
          required
          maxLength={40}
          readOnly={pending}
          aria-invalid={
            (result?.status === "error" && !normalizePhone(phone)) || undefined
          }
          aria-describedby={`${id}-privacy ${id}-feedback`}
          onChange={(event) => {
            const raw = event.target.value;
            let count = raw
              .slice(0, event.target.selectionStart ?? raw.length)
              .replace(/\D/g, "").length;
            if (
              raw.replace(/\D/g, "").length === 13 &&
              raw.replace(/\D/g, "").startsWith("55")
            )
              count = Math.max(0, count - 2);
            update(raw, count);
          }}
        />
        <button
          type="submit"
          className="footer-phone-submit"
          aria-label="Enviar telefone"
          aria-busy={pending}
          disabled={pending}
        >
          {pending ? (
            <span className="footer-phone-spinner" aria-hidden="true" />
          ) : (
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="m3 3 18 9-18 9 4-9-4-9Zm4 9h14" />
            </svg>
          )}
        </button>
      </div>
      <div className="footer-honeypot" aria-hidden="true">
        <label htmlFor={`${id}-website`}>Website</label>
        <input
          id={`${id}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>
      <output
        id={`${id}-feedback`}
        className="footer-feedback"
        aria-live="polite"
      >
        {result?.message}
      </output>
      <p id={`${id}-privacy`} className="contact-note">
        Usarei seu número apenas para responder à sua solicitação.
      </p>
    </form>
  );
}

import { Reveal } from "@/components/reveal";
import type { PortfolioContent } from "@/types/portfolio";
import { ContactIcon } from "./ContactIcon";
import { ContactRequestForm } from "./ContactRequestForm";
import { EmailContact } from "./EmailContact";
import "./footer.css";

type FooterProps = PortfolioContent["footer"];

export function Footer({
  heading,
  contacts,
  contactNote,
  signature,
}: FooterProps) {
  return (
    <Reveal
      as="footer"
      id="contato"
      className="footer"
      aria-labelledby="contact-title"
    >
      <h2 id="contact-title" className="section-heading">
        {heading}
      </h2>
      <div className="footer-contact-actions footer-contacts">
        {contacts.map((contact) => (
          <a
            key={contact.kind}
            className={`footer-contact-button contact-${contact.kind}`}
            aria-label={`Abrir ${contact.label}`}
            href={contact.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ContactIcon kind={contact.kind} />
            <span className="footer-contact-label">{contact.label}</span>
          </a>
        ))}
        <EmailContact email="pedrodevs25@gmail.com" />
      </div>
      <ContactRequestForm />
      {contactNote && <p className="contact-note">{contactNote}</p>}
      {signature && <p className="signature">{signature}</p>}
    </Reveal>
  );
}

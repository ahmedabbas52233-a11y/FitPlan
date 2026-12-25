import logging
import smtplib
from email.message import EmailMessage

from ..config import get_settings

log = logging.getLogger("fitplan.mail")


def send_mail(to: str, subject: str, body: str) -> None:
    """Send with SMTP when it is configured. In development, print the message instead."""
    settings = get_settings()
    if not settings.smtp_host:
        if settings.is_production:
            log.error("SMTP is not configured, so an email could not be sent.")
        else:
            log.warning("SMTP is not configured. Email to %s\n%s\n%s", to, subject, body)
        return

    message = EmailMessage()
    message["From"], message["To"], message["Subject"] = settings.mail_from, to, subject
    message.set_content(body)
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            smtp.starttls()
            if settings.smtp_user:
                smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.send_message(message)
    except (smtplib.SMTPException, OSError):
        log.exception("Could not send an email")

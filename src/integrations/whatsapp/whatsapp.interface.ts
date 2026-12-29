export interface WhatsAppProvider {
  sendTemplateMessage(to: string, templateId: string, parameters: Record<string, string>): Promise<boolean>;
  sendTicketPdf(to: string, ticketPdfUrl: string, movieTitle: string): Promise<boolean>;
}

export class MetaWhatsAppAdapter implements WhatsAppProvider {
  async sendTemplateMessage(to: string, templateId: string, parameters: Record<string, string>): Promise<boolean> {
    console.log(`[Meta WhatsApp] Sent template "${templateId}" to ${to}`, parameters);
    return true;
  }

  async sendTicketPdf(to: string, ticketPdfUrl: string, movieTitle: string): Promise<boolean> {
    console.log(`[Meta WhatsApp] Sent Ticket PDF for movie "${movieTitle}" to ${to} (${ticketPdfUrl})`);
    return true;
  }
}

export const whatsAppAdapter = new MetaWhatsAppAdapter();

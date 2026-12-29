import nodemailer, { Transporter } from 'nodemailer';
import { config } from '../../config/env.js';

export interface OtpMailResult {
  sent: boolean;
  mode: 'smtp' | 'local-preview';
}

export interface MailProvider {
  sendMail(to: string, subject: string, htmlContent: string): Promise<boolean>;
  sendOtpEmail(to: string, otp: string): Promise<OtpMailResult>;
}

export class NodemailerAdapter implements MailProvider {
  private readonly transporter: Transporter;
  private readonly isSmtpConfigured: boolean;

  constructor() {
    this.isSmtpConfigured = Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);

    if (this.isSmtpConfigured) {
      this.transporter = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.port === 465,
        auth: {
          user: config.smtp.user,
          pass: config.smtp.pass,
        },
      });
    } else {
      // Zero-network local transport when SMTP credentials are not configured
      this.transporter = nodemailer.createTransport({
        jsonTransport: true,
      });
    }
  }

  async sendMail(to: string, subject: string, htmlContent: string): Promise<boolean> {
    await this.transporter.sendMail({
      from: config.smtp.from,
      to,
      subject,
      html: htmlContent,
    });

    return true;
  }

  async sendOtpEmail(to: string, otp: string): Promise<OtpMailResult> {
    const subject = 'PgaStream - Your Verification OTP';
    const html = `
      <div style="font-family: Arial, sans-serif; padding: 16px;">
        <h2>PgaStream Email Verification</h2>
        <p>Your one-time verification code is:</p>
        <h1 style="letter-spacing: 4px; color: #2563eb;">${otp}</h1>
        <p>This OTP expires in <strong>5 minutes</strong>. Do not share it with anyone.</p>
      </div>
    `;

    await this.sendMail(to, subject, html);

    return {
      sent: true,
      mode: this.isSmtpConfigured ? 'smtp' : 'local-preview',
    };
  }
}

export const mailAdapter: MailProvider = new NodemailerAdapter();

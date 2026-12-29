import { SmsProvider } from './sms.interface.js';

export class TwilioSmsAdapter implements SmsProvider {
  async sendSms(to: string, message: string): Promise<boolean> {
    console.log(`[Twilio SMS] Sent to ${to}: "${message}"`);
    return true;
  }

  async sendOtp(to: string, otp: string): Promise<boolean> {
    const text = `Your PgaStream verification OTP is ${otp}. Valid for 5 minutes.`;
    return this.sendSms(to, text);
  }
}

export const smsAdapter = new TwilioSmsAdapter();

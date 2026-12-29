export interface SmsProvider {
  sendSms(to: string, message: string): Promise<boolean>;
  sendOtp(to: string, otp: string): Promise<boolean>;
}

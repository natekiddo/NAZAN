export type PaymentProvider = 'chapa' | 'stripe' | 'test';

export interface ChapaInitResponse {
  status: string;
  message: string;
  data?: {
    checkout_url: string;
  };
}

import dotenv from 'dotenv';

dotenv.config();

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  jwtSecret: process.env.JWT_SECRET ?? 'nexora-ai-dev-jwt-secret-change-in-production-2026',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '12h',
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  smtpUser: process.env.GMAIL_SMTP_USER ?? '',
  smtpPass: process.env.GMAIL_SMTP_APP_PASSWORD ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
};

export const APP_CONFIG = Object.freeze({
  appName: 'Finanças Pessoais',
  spreadsheetTitle: 'Financas App - Backend',
  // OAuth Client ID público do Google Cloud (nunca colocar client_secret aqui).
  googleClientId: '144009165644-fufe9ssb9arrl4ki72jstoiu3qp24fb8.apps.googleusercontent.com',
  googleScopes: 'https://www.googleapis.com/auth/drive.file',
  defaultCurrency: 'BRL',
  defaultLocale: 'pt-BR',
} as const);

export type AppConfig = typeof APP_CONFIG;

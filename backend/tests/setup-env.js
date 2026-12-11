// Loaded before imports: never read a developer's .env or database during tests.
process.env.NODE_ENV = 'test';
delete process.env.SERVICE_LOCK_ENABLED;
// A pendência é habilitada pelos testes de cobrança, com relógio controlado.
process.env.PAYMENT_CONFIRMED = 'true';
process.env.DATABASE_CLIENT = 'sqlite';
process.env.DATABASE_PATH = ':memory:';
process.env.FRONTEND_ORIGIN = 'http://localhost:5173';

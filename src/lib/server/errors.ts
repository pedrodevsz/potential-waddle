import "server-only";

export class ConfigurationError extends Error {
  constructor() {
    super("Serviço não configurado.");
  }
}
export class UnauthorizedError extends Error {
  constructor() {
    super("Sessão ausente, expirada ou sem permissão.");
  }
}
export class ProjectNotFoundError extends Error {
  constructor() {
    super("Projeto não encontrado. Atualize a lista antes de continuar.");
  }
}

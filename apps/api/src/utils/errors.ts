export class AppError extends Error {
  constructor(public message: string, public statusCode: number = 400) {
    super(message);
    this.name = 'AppError';
    // Restore prototype chain so `err instanceof AppError` works reliably across TS compile targets
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

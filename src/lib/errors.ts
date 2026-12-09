export class AppError extends Error {
  constructor(message: string, public status = 400, public detalles?: unknown) {
    super(message);
    this.name = "AppError";
  }
}
export const noAutorizado = (msg = "No tiene permisos para realizar esta acción") => new AppError(msg, 403);
export const noEncontrado = (msg = "Registro no encontrado") => new AppError(msg, 404);
export const conflicto = (msg: string) => new AppError(msg, 409);

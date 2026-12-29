export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: Record<string, unknown>;
}

export function successResponse<T>(data: T, message?: string, meta?: Record<string, unknown>): ApiResponse<T> {
  return {
    success: true,
    ...(message ? { message } : {}),
    data,
    ...(meta ? { meta } : {}),
  };
}

export function errorResponse(message: string, errorDetails?: unknown) {
  return {
    success: false,
    message,
    ...(errorDetails ? { details: errorDetails } : {}),
  };
}

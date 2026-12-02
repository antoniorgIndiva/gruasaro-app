import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

/** Añade el token a las llamadas a la API y cierra la sesión si el servidor la rechaza. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token;
  if (token && req.url.startsWith('/api/') && !req.url.startsWith('/api/auth/login')) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }
  return next(req).pipe(catchError((e: HttpErrorResponse) => {
    // 401 = sesión cerrada (baja, cambio de contraseña, caducada). Lo pendiente de enviar se conserva en el móvil.
    if (e.status === 401 && token && !req.url.startsWith('/api/auth/')) auth.salir();
    return throwError(() => e);
  }));
};

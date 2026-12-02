import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AuthService } from './core/auth.service';
import { Rol } from './core/modelos';

const conSesion: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  const u = auth.usuario();
  if (!u) return router.parseUrl('/entrar');
  if (u.debe_cambiar_password) return router.parseUrl('/password');
  return true;
};

const rol = (...roles: Rol[]): CanActivateFn => () => {
  const u = inject(AuthService).usuario();
  return !!u && u.roles.some(r => roles.includes(r)) || inject(Router).parseUrl('/');
};

export const routes: Routes = [
  { path: 'entrar', loadComponent: () => import('./paginas/entrar.component').then(m => m.EntrarComponent) },
  { path: 'password', loadComponent: () => import('./paginas/password.component').then(m => m.PasswordComponent) },
  {
    path: '', canActivate: [conSesion],
    loadComponent: () => import('./shell.component').then(m => m.ShellComponent),
    children: [
      { path: '', loadComponent: () => import('./paginas/hoy.component').then(m => m.HoyComponent) },
      { path: 'fichajes', canActivate: [rol('encargado', 'conductor')], loadComponent: () => import('./paginas/fichajes.component').then(m => m.FichajesComponent) },
      { path: 'equipo', canActivate: [rol('encargado')], loadComponent: () => import('./paginas/equipo.component').then(m => m.EquipoComponent) },
      { path: 'camiones', canActivate: [rol('encargado', 'conductor')], loadComponent: () => import('./paginas/flota.component').then(m => m.FlotaComponent) },
      { path: 'flota', redirectTo: 'camiones' },
      { path: 'agenda', canActivate: [rol('encargado')], loadComponent: () => import('./paginas/agenda.component').then(m => m.AgendaComponent) },
      { path: 'portes', loadComponent: () => import('./paginas/servicios.component').then(m => m.ServiciosComponent) },
      { path: 'servicios', redirectTo: 'portes' },
      { path: 'resumen', canActivate: [rol('encargado', 'oficina')], loadComponent: () => import('./paginas/resumen.component').then(m => m.ResumenComponent) },
      { path: 'facturas', canActivate: [rol('encargado', 'oficina')], loadComponent: () => import('./paginas/facturas.component').then(m => m.FacturasComponent) },
      { path: 'gastos', canActivate: [rol('encargado', 'conductor')], loadComponent: () => import('./paginas/gastos.component').then(m => m.GastosComponent) },
      { path: 'ajustes', canActivate: [rol('encargado')], loadComponent: () => import('./paginas/ajustes.component').then(m => m.AjustesComponent) },
      { path: 'mas', loadComponent: () => import('./paginas/mas.component').then(m => m.MasComponent) },
      { path: 'clientes', canActivate: [rol('encargado', 'oficina')], loadComponent: () => import('./paginas/clientes.component').then(m => m.ClientesComponent) },
    ],
  },
  { path: '**', redirectTo: '' },
];

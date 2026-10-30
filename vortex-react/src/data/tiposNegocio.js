// Giros que se eligen al registrarse (mismas claves que Domain.Empresa.GiroNegocio en el backend y
// helpers/common/tipoNegocio.js en el sistema): adaptan el menú, los módulos (Agenda, Seguros) y
// los datos de farmacia, y siembran categorías iniciales. Después solo Vortex los cambia.
export const TIPOS_NEGOCIO = [
  { value: 'Productos', label: 'Productos', descripcion: 'Vendo mercancía y llevo inventario.' },
  { value: 'Servicios', label: 'Servicios', descripcion: 'Cobro por trabajos, horas o sesiones.' },
  { value: 'Mixto', label: 'Productos y servicios', descripcion: 'Vendo productos y también ofrezco servicios.' },
];

export const GIROS_REGISTRO = [
  { value: 'colmado', label: 'Colmado / Supermercado', tipo: 'Productos' },
  { value: 'ferreteria', label: 'Ferretería', tipo: 'Productos' },
  { value: 'farmacia', label: 'Farmacia', tipo: 'Productos' },
  { value: 'tienda_ropa', label: 'Tienda de ropa / calzado', tipo: 'Productos' },
  { value: 'restaurante', label: 'Restaurante / Comida', tipo: 'Mixto' },
  { value: 'salon_barberia', label: 'Salón de belleza / Barbería', tipo: 'Mixto' },
  { value: 'taller', label: 'Taller mecánico', tipo: 'Mixto' },
  { value: 'clinica', label: 'Clínica / Consultorio', tipo: 'Servicios' },
  { value: 'reparacion_equipos', label: 'Reparación de equipos', tipo: 'Mixto' },
  { value: 'servicios_profesionales', label: 'Servicios profesionales / Consultoría', tipo: 'Servicios' },
  { value: 'lavanderia', label: 'Lavandería', tipo: 'Servicios' },
  { value: 'otro', label: 'Otro', tipo: null },
];

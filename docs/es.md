# Suunto / COROS

Entrenamientos, sueño y actividad de sus relojes deportivos Suunto y COROS en Gladys.

La integración lee su cuenta Suunto, su cuenta COROS o ambas en la nube del fabricante. Cada cuenta se convierte en un dispositivo de Gladys con su última sesión, sus totales de 7 días y sus datos del día. Cree gráficos, inicie una escena con cada nueva sesión o muestre un resumen en el panel.

## Instalación

1. En Gladys, abra **Integraciones** y luego la tienda de integraciones externas.
2. Busque **Suunto / COROS** y pulse **Instalar**.
3. Espere a que arranque el contenedor: la integración aparece en la lista.

## Configuración

Abra la pestaña **Configuración** de la integración. Rellene solo la marca que utiliza.

### Suunto

Suunto pasa por su API oficial, la **Suunto Cloud API**, que requiere una aplicación propia:

1. Cree una cuenta en la [Suunto API Zone](https://apizone.suunto.com/how-to-start), suscríbase a la **Developer API** y cree una aplicación (nombre, secreto de cliente, URI de redirección).
2. En Gladys, indique el **ID de cliente**, el **secreto de cliente** y la **clave de suscripción** (perfil de la API Zone → suscripciones) y **guarde**.
3. Pulse **Conectar** junto a «Cuenta Suunto» e inicie sesión con su cuenta de la app Suunto.
4. Si Suunto rechaza la URI de redirección, pulse **Probar la conexión**: el mensaje muestra la URI exacta que debe registrar en su aplicación de la API Zone. Regístrela y pulse **Conectar** de nuevo.

La Developer API limita el número de llamadas por semana. Por eso la integración lee las sesiones de Suunto como máximo cada 2 horas y los datos del día (pasos, sueño, recursos) como máximo cada 6 horas.

### COROS

COROS no tiene API pública para particulares: la integración inicia sesión en el **Training Hub** con su correo y su contraseña de COROS, como el sitio training.coros.com.

1. Indique su **correo** y su **contraseña** de COROS.
2. Elija la **región** de su cuenta (Europa, América y resto del mundo, China). Una sesión de una región es rechazada por las demás.
3. Guarde.

COROS solo permite una sesión del Training Hub por cuenta: iniciar sesión en el sitio Training Hub cierra la sesión de la integración, que vuelve a conectarse sola en la siguiente actualización (y le desconecta del sitio). La app móvil de COROS no se ve afectada. Si COROS rechaza la contraseña, la integración no la vuelve a enviar hasta que cambie la configuración, para no bloquear su cuenta.

### Intervalo de actualización

Frecuencia de lectura de las cuentas, en segundos: una hora por defecto, 15 minutos como mínimo. El botón **Probar la conexión** sincroniza al momento y resume cada cuenta.

## Dispositivos

Cada cuenta conectada aparece en la pestaña **Descubrimiento** como «Suunto (su nombre de usuario)» o «COROS (su apodo)». Añádala para conservar su historial.

| Función                                                                                            | Suunto | COROS |
| -------------------------------------------------------------------------------------------------- | :----: | :---: |
| Última sesión: deporte, distancia (km), duración (min), calorías (kcal), frecuencia cardiaca media |   ✔    |   ✔   |
| Últimos 7 días: número de sesiones, distancia (km), tiempo de entrenamiento (h)                    |   ✔    |   ✔   |
| Pasos y calorías activas del día                                                                   |   ✔    |       |
| Sueño de la noche (h) y calidad del sueño (%)                                                      |   ✔    |       |
| Recursos (energía corporal, %)                                                                     |   ✔    |       |
| VFC nocturna (ms): última noche y media de las 7 últimas noches                                    |        |   ✔   |

Un valor que la nube no proporciona (un reloj que no mide la VFC, datos fuera de su suscripción Suunto) simplemente queda vacío.

## Escenas y paneles

### Disparadores

- **Nueva sesión**: una sesión registrada en el reloj ha llegado a la nube. Filtros: la cuenta del reloj y los deportes (carrera, trail, ciclismo, natación…). Variables de escena: marca, deporte, nombre de la sesión, distancia (km), duración (min), calorías, frecuencia cardiaca media, hora de inicio. Solo se anuncian las sesiones de menos de 7 días; la primerísima sincronización aprende el historial sin anunciar nada.
- **Cuenta desconectada**: Suunto o COROS rechazó el inicio de sesión (autorización revocada, contraseña cambiada). Filtros: la marca y la cuenta del reloj. Variables: marca y motivo. Se emite una sola vez, hasta que la conexión vuelva a funcionar.

Ejemplo: «Cuando llegue una nueva sesión de carrera, envíame un mensaje: ¡enhorabuena por esos {{triggerEvent.data.distance_km}} km!».

### Acciones

- **Sincronizar los datos del reloj**: lee Suunto o COROS al momento (una cuenta, o todas si el campo está vacío). Resultados: número de sesiones nuevas, deporte y distancia de la última sesión.
- **Obtener la última sesión**: la última sesión de una cuenta y sus totales de 7 días, para las siguientes acciones de la escena (deporte, nombre, distancia, duración, calorías, frecuencia cardiaca, hora de inicio, sesiones y distancia en 7 días, y «sesión encontrada»).

### Widget

**Resumen de entrenamiento**: elija una cuenta del reloj (la primera por defecto). El widget muestra la distancia y el número de sesiones en 7 días, los pasos y el sueño (Suunto) o el tiempo de entrenamiento y la VFC (COROS), las 5 últimas sesiones, el estado de la conexión y la hora de la última sincronización, con un botón **Sincronizar**.

## Privacidad

Los tokens de Suunto y la sesión de COROS se quedan en su Gladys (configuración de la integración y volumen `/data`). La contraseña de COROS solo va a COROS, con hash como lo hace el sitio Training Hub. La integración solo se comunica con los servidores de Suunto y COROS.

## Ayuda

¿Una pregunta o un problema? Pregunte en el [foro de la comunidad Gladys](https://community.gladysassistant.com) o abra un issue en el [repositorio de GitHub](https://github.com/prohand/gladys-suunto-coros/issues).

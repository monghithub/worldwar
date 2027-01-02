# Despliegue

Un contenedor detrás de Traefik, con HTTPS de Let's Encrypt y acceso con Google: `oauth2-proxy` identifica la cuenta y el juego comprueba que está en su lista de jugadores. El contenedor solo abre un puerto en `127.0.0.1`, para la consola del servidor.

## Primera vez

En el servidor, como el usuario de despliegue, crea `/home/deploy/apps/worldwar/.env` con permisos 600:

```
IMAGEN=pendiente
DOMINIO=juego.ejemplo.com
MIDDLEWARES=auth-cualquiera@docker
RED=<red de Docker donde solo están Traefik y el juego; si falta, proxy>
GRUPO=<id -g del usuario de despliegue>
CLAVE=<openssl rand -hex 32>
```

`MIDDLEWARES` es obligatorio: sin él, compose no arranca, para no publicar el juego sin acceso por error. `CLAVE` demuestra al juego que la petición viene del proxy.

## Administradores y jugadores

- **Administradores:** un correo de Google por línea en `acceso/admins.txt`, junto al `.env` (permisos 640). El juego no puede escribir ese fichero. Los cambios necesitan `docker compose restart`. Sin ningún administrador, el servidor no arranca.
- **Jugadores:** los gestionan los administradores desde la portada, con el botón «Jugadores». Ahí se dan altas y bajas y se aceptan las cuentas que han intentado entrar. Se guardan en `/data/jugadores.json`, en el volumen de datos.

Una baja corta la conexión al momento. En Gmail, los puntos y lo que siga a un `+` no cuentan. Se guardan como mucho 50 solicitudes.

Administrar el juego no da acceso a nada más del servidor.

### Gestión desde otra consola

Con `CLAVE_CONSOLA` en el `.env` (otra clave, también con `openssl rand -hex 32`), un programa del mismo servidor puede gestionar la lista en `http://127.0.0.1:18567/api/players`. Envía la clave en `X-WorldWar-Consola` y el correo de quien hace el cambio en `X-Consola-Quien`. `GET` lee, `POST` da de alta y `DELETE` da de baja, con `{"email": "…"}`; `DELETE /api/players/asks` descarta una solicitud. Ese programa responde de comprobar que la persona puede administrar. Sin la clave, el canal está cerrado.

## Cada versión

Basta con subir a `main`:

1. **CI en GitHub** (`.github/workflows/ci.yml`): tipos, pruebas, guiones de despliegue, vulnerabilidades y pruebas con navegador (sala, portada y jugadores).
2. **Imagen:** se construye, se arranca como en producción y se comprueba que sin permiso no entra nadie. Solo si todo está en verde y es `main`, se publica en `ghcr.io/monghithub/worldwar`.
3. **Servidor:** un cron ejecuta `deploy/actualizar.sh` cada 5 minutos. Si hay versión nueva y nadie está conectado, la pone en marcha. Si no arranca sana, o deja entrar sin permiso, vuelve a la anterior y no la reintenta.

Las texturas, las teselas del suelo (172 MB) y las dependencias van en capas propias que la CI reutiliza: una versión nueva solo descarga lo que cambia. Los textos se comprimen al compilar y el navegador los guarda, así que servirlos apenas gasta procesador.

El servidor va a buscar la versión; GitHub no tiene ninguna clave suya. El estado queda en la última línea de `~/log/worldwar-cd.log`: `OK`, `PENDIENTE` (hay alguien conectado o falta instalar `compose.yaml`) o `ERROR`.

### Preparar el servidor

```bash
SERVIDOR=<alias ssh> deploy/instalar.sh
```

Instala `compose.yaml`, `actualizar.sh`, `copia.sh` y el cron. Hay que repetirlo cuando cambie alguno de esos ficheros. Es a propósito: `compose.yaml` decide los permisos del contenedor, y una imagen publicada no debe poder cambiarlos sola. Mientras no se instala, la versión nueva queda `PENDIENTE`.

### A mano

`SERVIDOR=<alias ssh> deploy/desplegar.sh` construye en el equipo y envía la imagen por SSH, sin esperar a que se vayan los jugadores. Sirve si GitHub no está disponible.

Al desplegar se corta la conexión unos segundos. Las partidas se guardan cada 15 segundos.

## Volver atrás

```bash
SERVIDOR=<alias ssh> deploy/desplegar.sh <commit anterior>
```

Se guardan las 4 últimas imágenes (`docker images worldwar`). La vuelta atrás se respeta hasta que se publique otra versión en `main`. El script rechaza las imágenes que no comprueban la lista de jugadores. Una versión antigua puede no entender partidas guardadas por una más nueva.

## Datos

Partidas, resultados y decisiones de las IA están en el volumen `worldwar_datos`. Cada noche `deploy/copia.sh` guarda las partidas, los resultados y la lista de jugadores en `~/copias/worldwar` (14 días). Esas copias están en el mismo servidor: conviene llevarlas también fuera.

### Datos de uso

La tabla `usage` guarda una fila por sesión con alguna persona: duración, paneles abiertos, tipos de orden y de rechazo, pausas, cortes, fps, tipo de dispositivo y la encuesta final. No lleva nombres, correos, IP, países, código de partida ni textos, y solo apunta el día, no la hora. Entre muy pocos jugadores, quien administra puede deducir de quién es una sesión por el día y el modo.

Se borra a los 90 días, al arrancar y cada seis horas. Las copias nocturnas la incluyen, así que lo borrado tarda hasta 14 días más en desaparecer de ellas. El informe (`/api/usage`) es solo para administradores; en local, solo para el propio equipo.

`npm run referencia` recalcula la duración de cada modo entre inteligencias (`packages/server/src/bots.json`), con la que se compara. Hay que repetirlo si cambian las reglas.

## Límites

- La IA por consola no puede conectarse a un servidor con acceso de Google: se usa en local.
- Un solo proceso. No admite réplicas (ADR 0002).

# Despliegue

Un contenedor detrás de Traefik, con HTTPS de Let's Encrypt y acceso con Google: `oauth2-proxy` identifica la cuenta y el juego comprueba que está en su lista de jugadores. El contenedor no abre puertos en el servidor.

## Primera vez

En el servidor, como el usuario de despliegue, crea `/home/deploy/apps/worldwar/.env` con permisos 600:

```
IMAGEN=pendiente
DOMINIO=juego.ejemplo.com
MIDDLEWARES=auth-cualquiera@docker
GRUPO=<id -g del usuario de despliegue>
CLAVE=<openssl rand -hex 32>
```

`MIDDLEWARES` es obligatorio: sin él, compose no arranca, para no publicar el juego sin acceso por error. `CLAVE` demuestra al juego que la petición viene del proxy.

## Administradores y jugadores

- **Administradores:** un correo de Google por línea en `acceso/admins.txt`, junto al `.env` (permisos 640). El juego no puede escribir ese fichero. Los cambios necesitan `docker compose restart`. Sin ningún administrador, el servidor no arranca.
- **Jugadores:** los gestionan los administradores desde la portada, con el botón «Jugadores». Ahí se dan altas y bajas y se aceptan las cuentas que han intentado entrar. Se guardan en `/data/jugadores.json`, en el volumen de datos.

Una baja corta la conexión al momento. En Gmail, los puntos y lo que siga a un `+` no cuentan. Se guardan como mucho 50 solicitudes.

Administrar el juego no da acceso a nada más del servidor.

## Cada versión

```bash
npm run assets                              # solo la primera vez
SERVIDOR=<alias ssh> deploy/desplegar.sh
```

Compila el cliente, construye la imagen, la envía por SSH y espera a que esté sana. Las texturas no están en git, así que la imagen se construye en un equipo que las tenga.

Al desplegar se corta la conexión unos segundos. Las partidas se guardan cada 15 segundos.

## Volver atrás

```bash
SERVIDOR=<alias ssh> deploy/desplegar.sh <etiqueta anterior>
```

El script rechaza las imágenes que no comprueban la lista de jugadores. Las etiquetas disponibles salen con `docker images worldwar`. Una versión antigua puede no entender partidas guardadas por una más nueva.

## Datos

Partidas, resultados y decisiones de las IA están en el volumen `worldwar_datos`. No hay copia automática.

## Límites

- La IA por consola no puede conectarse a un servidor con acceso de Google: se usa en local.
- Un solo proceso. No admite réplicas (ADR 0002).

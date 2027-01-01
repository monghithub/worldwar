# Despliegue

Un contenedor detrás de Traefik, con HTTPS de Let's Encrypt y acceso con Google (`oauth2-proxy` como autenticación previa). El contenedor no abre puertos en el servidor.

## Primera vez

En el servidor, como el usuario de despliegue, crea `/home/deploy/apps/worldwar/.env` con permisos 600:

```
IMAGEN=pendiente
DOMINIO=juego.ejemplo.com
MIDDLEWARES=auth-admins@docker
```

`MIDDLEWARES` es obligatorio: sin él, compose no arranca, para no publicar el juego sin acceso por error.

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

Las etiquetas disponibles salen con `docker images worldwar`. Una versión antigua puede no entender partidas guardadas por una más nueva.

## Datos

Partidas, resultados y decisiones de las IA están en el volumen `worldwar_datos`. No hay copia automática.

## Límites

- La IA por consola no puede conectarse a un servidor con acceso de Google: se usa en local.
- Un solo proceso. No admite réplicas (ADR 0002).

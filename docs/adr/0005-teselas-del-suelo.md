# ADR 0005 · Teselas del suelo con detalle progresivo

Fecha: 2027-01-02 · Estado: aceptado

## Contexto
La textura global da unos 5 km por píxel, así que la cámara se quedaba a 500 km de altura. Blue Marble llega a 500 m, pero entera son 86.400 × 43.200 píxeles: no cabe en una textura.

## Decisión
- **Pirámide propia** de tres niveles con teselas de 675 px, generada una vez y servida por el propio juego. Solo se guardan las que enseñan algo que no esté en el nivel anterior: 4.638 de 10.752, 172 MB.
- **Una ventana de teselas dentro del material del suelo** (`ground.ts`), de 8 × 4 huecos (4 × 4 en el móvil). Cada tesela va siempre al mismo hueco, así que al moverse solo se sube lo nuevo. Hay dos capas para que al cambiar de nivel no se vea la textura global entre medias.
- **Altura mínima de 150 km.** Ahí un píxel de tesela ocupa unos cinco de pantalla; más abajo no hay nada nuevo que ver.
- **De cerca, las nubes se aclaran** hasta el 10 %: su textura da 10 km por píxel y taparía el suelo con manchas.

## Alternativas
- **Una malla por tesela**: lo habitual en mapas, pero repetiría en cada una el material con atmósfera, eclipses, oleaje y luces.
- **Servicios de mapas** (GIBS, Mapbox): dependencia externa y, en algunos, clave y coste.
- **Sentinel-2 a 10 m**: calles y edificios, pero cientos de GB.

## Consecuencias
- Hasta 117 MB de memoria gráfica en el ordenador y 58 en el móvil.
- Las luces nocturnas, el brillo del mar y el color de cada dueño siguen con sus texturas globales y de cerca se ven borrosos.
- Fronteras y costas son las de Natural Earth 1:50 millones: a 150 km se separan de la costa real unos pocos kilómetros.

# ADR 0001 · Motor gráfico y arquitectura

Fecha: 2027-01-01 · Estado: propuesto

## Contexto
Estrategia global 1 contra 1 en navegador, con Tierra y Luna realistas a escala real y, más adelante, el sistema solar.
En metros, 32 bits dan ~32 m de error a la distancia de la Luna y ~500 km a la de Neptuno.

## Decisión
- **Babylon.js 9** con WebGPU y WebGL2 de respaldo: trae origen flotante, matrices de 64 bits, profundidad invertida y atmósfera física.
- **Colyseus** (`core` y `ws-transport`, sin el paquete `colyseus`, que añade dependencias vulnerables que no usamos), con servidor autoritativo.
- **Simulación pura en TypeScript** compartida por cliente y servidor.
- **Datos propios** generados de NASA y Natural Earth, sin APIs de mapas de pago.

## Alternativas
- **Three.js**: mejores nubes volumétricas (Takram), pero el origen flotante y la base de juego serían nuestros. No se ha hecho un prototipo comparativo.
- **CesiumJS**: muy preciso, orientado a GIS. **Unity/Godot/Unreal**: peor encaje web.

## Consecuencias medidas
Iris Xe, Chrome 159, 1600×900: 60 fps en WebGPU (límite de la pantalla) en todas las vistas.

## Pendiente
- Teselas con detalle progresivo: las texturas globales dan ~5 km por píxel, de ahí la altura mínima de 500 km.
- Red y guardado: ver ADR 0002.

# Diario de desarrollo

Trabajo por ciclos: cinco ideas de una misma temática, un issue por idea, implementación, pruebas y cierre.

## Ciclo 1 · Modos de juego (#1–#5) · 2027-01-01 01:50

- Cinco modos elegibles en la sala: Conquista, Guerra relámpago, Las siete llaves, Guerra Fría y Carrera espacial, con opción de igualar economías.
- Las reglas de cada modo son datos en `modes.ts`; los hitos espaciales, en `milestones.ts`.
- Aprendido: Cuba, Israel, Kazajistán, Kosovo, Palestina y el Sáhara Occidental no se podían elegir porque Natural Earth los clasifica con otro tipo. Corregido en `build_world.py`: 211 países jugables.

## Ciclo 2 · Sistema solar (#6–#10) · antes de las 02:06

- 20 lunas y 8 asteroides y planetas enanos, con órbitas reales (JPL para los cuerpos menores; `JupiterMoons` de astronomy-engine para las galileanas). Comprobado: Apofis roza la Tierra el 13 de abril de 2029.
- Superficies: mosaicos del USGS de Ío, Europa, Ganímedes, Calisto, Encélado, Titán, Tritón, Plutón, Caronte, Vesta y Fobos. El resto se genera con cráteres (`build_moons.py`) y no es cartografía real.
- Cada mundo tiene una expedición de tres pasos (sonda, llegada, objetivo) que deja una mejora permanente.
- Naves nuevas: sonda, cápsula tripulada, estación orbital y nave minera. Los satélites de más de 120 horas pueden perderse por basura espacial.
- Ajuste: los viajes interplanetarios duran la mitad (motor de 4 g) para que quepan en una partida.

## Ciclo 3 · Defensa planetaria (#11–#15) · 02:07

- Asteroides en rumbo de colisión en todos los modos. Quien tiene ojos en el espacio los ve 48 horas antes; el resto, 14.
- El impactador rompe el asteroide o lo empuja hacia otro sitio, también hacia el rival. En la Guerra Fría eso sube la tensión.
- Tormentas solares con modo seguro, y escudo Centinela a medias: protege a los dos aunque solo pague uno.
- Modo cooperativo «Defensa de la Tierra»: diez oleadas, con cosechadores y naves nodriza. Un bot que se defiende termina con un 73 % de integridad; sin defensa se pierde.
- Se pueden enviar recursos al otro jugador en cualquier modo.

## Ciclo 4 · Mundo vivo (#16–#20) · 02:11

- Mercado mundial con precios compartidos, doce dilemas con dos salidas, asamblea de la ONU con pujas selladas y seis resoluciones, tres objetivos secretos por jugador, y El Diario del Mundo.
- Cada jugador puede colar un titular falso por edición. El rival lo lee como cierto hasta la fe de erratas del día siguiente.

## Ciclo 5 · Espionaje (#21–#25) · 02:14

- Hasta cuatro agentes por jugador y cinco operaciones con la probabilidad a la vista. El contraespionaje del rival es la parte que no se ve.
- Un capturado se puede canjear, expulsar o convertir en doble: su antiguo dueño cree que ha escapado y recibe informes falsos.
- Señuelos inflables que el rival ve como blindados hasta acercarse a 150 km.
- Teléfono rojo con mensajes, marcas en el mapa (Alt y clic) y pactos de no agresión de 24 horas que cuesta romper.

## Ciclo 6 · Ejército (#26–#30) · 02:18

- Hasta tres galones de veteranía, seis doctrinas, paracaidistas que saltan e invaden, borrascas que cruzan el mapa e invierno según la fecha real y el hemisferio.
- Misil estratégico: arrasa una región, espanta a los neutrales y adelanta el reloj del juicio final. A la sexta detonación pierden los dos.
- La mano muerta lanza todo lo que quede si una bomba cae en territorio propio.

## Ciclo 7 · Experiencia (#31–#35) · 02:22

- Sonido sintetizado, Estado Mayor con hasta tres consejos según la situación, atajos de teclado con ayuda, gráficas y repetición de la partida sobre el globo, y salón de la fama en la pantalla de inicio.
- Como los colores los eligen los jugadores, las gráficas distinguen al rival también por el trazo discontinuo.

## Ciclo 8 · Economía (#36–#40) · 02:24

- Seis megaproyectos únicos por fases: gana el primero, el otro recupera la mitad y quien conquista el lugar se queda la obra.
- Rutas comerciales con mercantes visibles que un buque de guerra enemigo puede hundir; préstamos que vencen a las 48 horas; cuatro presupuestos; reconstrucción.

## Ciclo 9 · Combate urbano (#41–#45) · 02:30

- Generales con nombre y rasgo que suben de nivel, refuerzan a las unidades cercanas y pueden morir o volver heridos.
- Asaltos con artillería que avisa tres segundos antes, humo que corta la visión, edificios que se derrumban y dejan el país arruinado, y francotiradores.
- Si en la capital es de noche según el Sol real, se combate a oscuras y con menos alcance.

## Ciclo 10 · Frontera espacial (#46–#50) · 02:43

- Asalto a bases lunares a ras de suelo: cúpulas, sombras duras, más alcance y zancada. La Tierra está en el cielo.
- El hielo del polo sur lunar es de quien más bases mantenga allí; un impulsor de masas envía metal y puede disparar a la Tierra.
- Marte cambia en cuatro etapas que se ven en el planeta, con mares en sus cuencas reales.
- El arca interestelar abre otra forma de ganar: seis piezas, estación orbital y bases en tres mundos.
- El motor baja un 10 % de CPU y las pruebas pasan de 54 a 20 segundos.

## Ciclo 11 · Modos, segunda ronda (#51–#55) · 02:50

- Ajedrez planetario, por turnos de seis horas; Imperio y Resistencia, asimétrico; Guerra de sombras, solo para espías.
- Ocho modificadores combinables de tres en tres.
- Reto del día: la fecha decide países, modo y modificadores, y queda apuntado en el salón de la fama.

## Ciclo 12 · Mundo vivo, segunda ronda (#56–#60) · 03:00

- Catorce bloques regionales con ventaja propia para quien reúna el 60 % de sus países.
- Guerras entre vecinos neutrales, pandemia con carrera por la vacuna, clima que se calienta con las fábricas y Juegos Mundiales con tregua.
- Rendimiento: el perfil del navegador mostró que las banderas gastaban 14 ms por fotograma y la proyección 6. Ahora son 3,5 y 0,3. Se repite con `tools/e2e/profile.mjs`.

## Ciclo 13 · Sistema solar, segunda ronda (#61–#65) · 03:11

- Señal desconocida: un minijuego de cinco imágenes posibles que se van llenando de puntos al explorar o al escuchar mejor. La solución no sale del servidor.
- Corsarios y escoltas, averías con rescate (también del rival) y colonias con ánimo, autonomía e independencia.
- El cometa Encke está con sus elementos orbitales de JPL: pasa junto al Sol el 10 de febrero de 2027.
- Prueba de estrés nueva: 700 órdenes al azar en cada modo. Lee del código qué órdenes existen, así que las futuras entran solas.
- Corregido un fallo que habría tumbado el servidor: un país que se sublevaba dentro del mismo paso en que se calculaba el clima.

## Ciclo 14 · Defensa planetaria, segunda ronda (#66–#70) · 03:18

- Cuatro composiciones de asteroide, ocultas hasta inspeccionarlas, y captura de rocas pequeñas como minas en órbita.
- La semilla: una planta alienígena que se quema o se cultiva, según convenga.
- El gran impacto: un dilema del prisionero con el planeta en juego. Nadie ve la respuesta del otro hasta que vence el plazo.
- El leviatán nada por rutas marítimas reales y deja trofeo a quien más daño le haga.
- Un error al dibujar símbolos ya no apaga el planeta: se registra y la escena sigue.

## Ciclo 15 · Experiencia, segunda ronda (#71–#75) · 03:23

- Con tantos sistemas, el riesgo era abrumar: la sala permite un mundo tranquilo, normal o desatado, y ocho primeros pasos enseñan lo esencial.
- Buscador con Ctrl+K para países, mundos, estudios, unidades y paneles.
- Crónica de la partida por capítulos, descargable.
- Ajustes: nitidez automática según los fotogramas, tamaño del texto y menos movimiento.
- Rendimiento del motor: la búsqueda de rutas pasa de 17 a 4 ms de media con los mismos recorridos, y todas las pruebas tardan la mitad.

## Ciclo 16 · Combate urbano, segunda ronda (#76–#80) · 03:45

- Tres objetivos posibles: los tres puntos, aguantar 40 segundos en el palacio o liberar a una persona y sacarla de la ciudad.
- Helicópteros (dos por asalto), minas que el rival no recibe del servidor, moral y retirada de los pelotones, y lluvia si pasa un frente.
- La prueba de asalto llevaba rota desde el ciclo 12: la tregua de los Juegos impedía lanzar misiles en el escenario. No estaba en la comprobación de cierre; ahora sí.
- WebGL2 comprobado de nuevo, sin errores.

## Ciclo 17 · Espionaje, segunda ronda (#81–#85) · 03:52

- La caza: cada operación deja una pista geográfica sobre el escondite del agente (hemisferio, continente, puerto, frontera…). Es un juego de deducción con países reales; mudarse borra las pistas.
- Desertor en un país neutral, a la vista de los dos: se lo lleva quien complete antes la extracción.
- Ciberataques a industria y radares. El cortafuegos sube con cada ataque sufrido, así que repetir funciona cada vez peor.
- Durmientes: doce horas quietos a cambio de un golpe casi seguro y sin pistas.
- Embajadas que mejoran la relación y cuentan cómo ve ese país al rival.

## Ciclo 18 · Economía, segunda ronda (#86–#90) · 03:58

- Panel nuevo de Negocios (tecla B), con cinco sistemas.
- Contratos públicos de países neutrales: suministrar, patrullar con un buque o sobrevolar. Cobra el primero.
- Subastas de Vickrey a sobre cerrado: gana la puja alta y paga la segunda, así que lo óptimo es pujar lo que de verdad vale.
- Bolsa con participaciones de países reales, cárteles que encarecen un recurso para todos y fragua con materiales de cada mundo.

## Ciclo 19 · Ejército, segunda ronda (#91–#95) · 04:10

- Suministro para las tropas de tierra: cerca de territorio amigo o de un transporte; lejos, pegan hasta la mitad.
- Flanqueo según el ángulo entre atacantes, batallas con nombre y monumento que dan ánimo a quien las ganó.
- Guerrilla en países ocupados, que el rival puede armar sin dar la cara, y evacuación por puente aéreo.
- Los rótulos del mapa ya no se pisan. La comprobación de cierre usa seis procesos: con doce, una máquina ocupada daba falsos fallos.

## Ciclo 20 · Juego individual e inteligencias (#101–#105) · 04:31

- Petición directa: jugar contra el sistema, elegir inteligencia, conectar una IA por consola y ver sus decisiones.
- Ocho inteligencias que puntúan las mismas jugadas con valores distintos. Solo ven lo que vería una persona en su lugar.
- Panel Análisis (tecla I): qué valora cada una, qué opciones tenía, por qué eligió, qué le rechazaron las reglas y qué había cambiado seis horas después. Descarga en JSONL.
- IA por consola: cualquier programa que lea texto y conteste JSON. Probado con un programa de ejemplo, no con un modelo de lenguaje real.
- Torneos sin navegador. En la primera liga la Conquistadora ganó sus seis partidas y Al azar no ganó ninguna.
- Lo que enseñaron los registros: la primera versión llamaba a todo el ejército a casa por cualquier patrulla, y creía difíciles invasiones que salen casi siempre. Al calibrarlo con combates reales empezó a jugar bien.
- Tarjeta con objetivo final, cómo se gana, cómo se juega y cómo se pierde en los nueve modos que había y en las cuatro formas de jugar.

## Ciclo 21 · Modos, tercera ronda (#96–#100) · 04:36

- La capital oculta: el escondite no sale del servidor y las pistas reutilizan la deducción geográfica de la caza de espías.
- El cerco: un ojo que pasa de 9.000 a 1.200 km de radio; fuera, todo se arruina.
- La vuelta al mundo: seis continentes durante doce horas. Obliga a usar transportes.
- Botín final: cooperar seis oleadas y después un dilema del prisionero. Entre inteligencias, la Conquistadora se lo queda y la Diplomática reparte.
- Carta Guerra continental. Las inteligencias conocen las reglas nuevas y las cuatro tarjetas explicativas están puestas.

## Ciclo 22 · Laboratorio de inteligencias (#106–#110) · 04:42

- «¿Qué harían en tu lugar?»: consejo de cinco inteligencias sobre la partida en curso, con sus motivos y un botón para hacerles caso.
- Diseñador: ocho pesos y el atrevimiento. Sirve como rival o como piloto.
- Mapa de prioridades por tramos de tiempo, decisiones señaladas en el globo y clasificación Elo en la portada.
- El valor de atacar al rival se multiplica ahora por las opciones de éxito, y un ejército enemigo cercano hace subir el valor de defenderse.

## Ciclo 23 · Juego individual, segunda ronda (#111–#115) · 04:55

- Campaña de ocho misiones encadenadas, con estrellas según las horas de juego. Los tiempos salen de simular cada misión con tres inteligencias. Falta medirlos con personas.
- Ventaja económica por lado (de ×0,5 a ×2), «Seguir jugando» en la portada y voces de las inteligencias por el teléfono rojo.
- Volver atrás cuando solo juega una persona: un punto cada seis horas de juego, en memoria mientras la sala siga abierta. Las partidas con ventaja o vueltas atrás no cuentan para la clasificación.
- Clasificación inicial: liga de 56 partidas en modo Conquista a 160 horas. Conquistadora 10 victorias y 1 derrota, Aprendiz 9-1, Sombra 6-3, Estratega 5-6, Diplomática 5-2, Científica 2-8, Recluta 2-10 y Al azar 0-8. El resto quedó sin decidir.

## Ciclo 24 · Lo que se ve (#116–#120) · 05:03

- Eclipses calculados en cada píxel (`eclipse.ts`): sombra y penumbra con su tamaño real, y Luna roja. Comprobado con el eclipse total del 2 de agosto de 2027, cuyo máximo cae junto a Luxor. El velo azul de la atmósfera no se oscurece, así que la mancha queda menos negra que en la realidad.
- Observatorio (tecla O): línea de tiempo con eclipses, solsticios y equinoccios. Solo cambia lo que se ve.
- Auroras en los óvalos geomagnéticos, más anchas e intensas con tormenta solar.
- Apagones: las luces nocturnas dependen de la energía propia, la ruina y las revueltas. La falta de energía del rival no se muestra, porque sería información regalada.
- Cámara de fotos (tecla C) y rayos en las borrascas. «Menos movimiento» quita los destellos.
- Aprendido: Babylon pide el código de un complemento de material dentro del constructor, antes de inicializar sus campos.

## Ciclo 25 · Laboratorio de inteligencias, tercera ronda (#121–#125) · 05:23

- Torneos y crianza genética en el navegador, con `playMatch` compartido por el torneo de consola.
- Termómetro de victoria, explicación por contraste y «Adivina qué eligió» en el panel Análisis.
- Primera crianza de prueba (tres generaciones): expansión, seguridad e intriga altas, influencia baja. 10 victorias, 3 derrotas y 5 sin decidir en el examen.

## Ciclo 26 · A los mandos (#126–#130) · 05:33

- Aterrizaje manual en cualquier mundo con suelo o plataforma, con gravedad y viento propios. Asistencia gravitatoria con lunas que también tiran. Rover con batería y detector. Búsqueda de exoplanetas plegando la curva de luz. Cuaderno con medallas.
- El navegador envía los mandos grabados y el servidor repite la física (`pilot.ts`): una nota no se puede falsear. El terreno del rover y el periodo del planeta no salen del servidor.
- Dificultad medida con un piloto automático sencillo: aterriza en la plataforma estrecha de los siete mundos probados. Falta probarla con personas.
- La gravedad va suavizada para que Encélado y Júpiter se puedan jugar; la ficha enseña la real.

## Ciclo 27 · Que se entienda (#131–#135) · 05:55

- Menú corto al empezar: cinco pestañas y las que van haciendo falta. «Más» enseña las trece.
- Pantalla móvil: mantener pulsado equivale al clic derecho, y cabecera, pestañas y paneles caben en 412 px.
- Tarjeta con «?» en cada panel: para qué sirve, por dónde empezar y qué error evitar. Cada frase se ha comprobado con las reglas.
- La guía marca en amarillo la pestaña o el botón que toca pulsar.
- En individual, la partida se detiene en los sucesos graves; al volver a la pestaña, un resumen.
- Arreglo: al volver atrás, el diario de decisiones llegaba después que el estado antiguo.
- Falta: probarlo en un teléfono real. Solo se ha probado con la emulación de Chromium.

## Ciclo 28 · Defensa en equipo (#136–#140) · 05:57

- Escudo cifrado: una persona ve los signos y la otra la tabla (`lockFor` en `team.ts`). El servidor nunca envía a nadie la mitad que no le toca. Con una inteligencia como aliada, ella comparte la suya.
- Cañón orbital de dos llaves, tres jefes de oleada, mejoras por votación y modificador «Defensa sin fin» con mejor marca por navegador.
- Medido con cinco parejas de inteligencias: diez oleadas normales acaban con 69–99 % de integridad. Era poco reto, así que «Mundo desatado» duplica a los enemigos (9–93 %).
- Sin abrir ningún escudo, cuatro de las cinco parejas siguen ganando: el código ayuda, pero no es obligatorio.

## Ciclo 29 · Calidad (#141–#145) · 06:05

- `npm run check:clean` copia lo que iría al repositorio, instala desde cero y ejecuta los pasos de `ci.yml`. A la primera encontró un fallo: `.gitignore` excluía `packages/sim/data` y un clon no compilaba.
- `docs/reglas.md` se genera del catálogo y una prueba avisa si se queda viejo.
- ADR 0003 (inteligencias) y 0004 (habilidad e información repartida).
- La misma partida sale siempre igual, también guardando y cargando a mitad.
- Presupuesto en pruebas: 40 ms por paso, 40 ms por vista y 400 KB por vista completa.
- Falta: la CI no se ha ejecutado nunca en GitHub porque aún no hay commits.

## Ciclo 30 · Mesa de negociación (#146–#150) · 06:12

- Trueques, tratados con cláusulas y fianza, apuestas de 24 horas y protección pública de un país neutral (`deals.ts`).
- Un tratado no impide actuar. Quien lo rompe pierde la fianza y 15 de simpatía en todos los neutrales: el juego está en decidir si compensa.
- Las inteligencias comparan el trueque con el precio de mercado, valoran la tregua según vayan ganando o perdiendo, y el motivo sale en Análisis. Si una jugada rompe un tratado, su riesgo sube y lo dice.
- Falta: volver a medir la clasificación de inteligencias, que se calculó antes de que negociaran.

## Ciclo 31 · La Tierra de cerca (#151–#155) · 06:26

- `earthDetail.ts`: sombra de las nubes según el Sol, relieve fino del suelo, bordes de nube deshilachados, oleaje en el reflejo del mar y nubes anaranjadas en el ocaso. Las nubes avanzan con el tiempo de la partida: una vuelta cada 40 días.
- De cerca las nubes se veían a cuadros; ya no. Mismos fps que antes en las cinco vistas comparadas, en WebGPU y WebGL2.
- El relieve fino y el borde de las nubes son ruido generado, no datos reales. La altura de la sombra está exagerada para que se vea desde órbita.
- El oleaje salió casi invisible y se rehízo: olas más marcadas, y el agua muy oscura ahora también cuenta como agua. Se desvanece a partir de 8.000 km de altura.
- `npm run e2e:earth` entra en la comprobación completa. En este ciclo detectó un sombreador que solo fallaba en WebGPU.

## Cierre de la noche · 06:47

- Liga repetida ahora que las inteligencias negocian, 56 partidas de Conquista (gana-pierde-sin decidir): Conquistadora 11-2-1, Aprendiz 9-4-1, Estratega 9-4-1, Sombra 8-6-0, Diplomática 7-4-3, Científica 5-8-1, Recluta 1-11-2, Al azar 0-11-3. Son 14 partidas por inteligencia: el orden entre las del centro no es fiable.
- La clasificación que se ve en el juego sigue siendo la de la liga anterior.
- Oleaje con dos ruidos por píxel en vez de seis: la vista del reflejo vuelve a 51 fps.

### Pendiente
- Primera ejecución de la CI en GitHub.
- Probar con dos personas de verdad: dificultad del aterrizaje, duración de los modos y termómetro de victoria.
- Probar en un teléfono real y con un modelo de lenguaje de verdad por consola.

### Decidido después
- La regla de victoria de Conquista se queda como está: capital enemiga 24 horas o 60 % de la producción mundial.
- El proyecto es personal, no comercial.

## Producción y altas de jugadores · 2027-01-01, tarde

- Despliegue en un contenedor detrás de Traefik, con acceso de Google. Detalles en [despliegue.md](despliegue.md).
- La primera versión usaba la lista de administradores del servidor y dejó fuera a un jugador. Ahora el juego tiene su propia lista.
- Ventana «Jugadores» para administradores: altas, bajas y solicitudes de quien ha intentado entrar. El permiso se comprueba en el servidor en cada petición.
- El script de despliegue rechaza las imágenes que no entienden la lista, porque dejarían entrar a cualquiera.

## Ciclo 32 · Partida real (#158–#162) · 2027-01-02

- Registro de uso por sesión, aviso en la sala, encuesta de cuatro preguntas cerradas e informe para administradores, que compara con 104 partidas entre inteligencias (ocho por modo).
- Lo que llega de la red no se escribe tal cual: paneles y dispositivos salen de listas cerradas, y de las órdenes solo se cuentan los tipos que el motor conoce. Una prueba busca nombres, país y código en el registro.
- Corregido: las rendiciones no llegaban al salón de la fama, porque la fase cambiaba entre dos pasos del reloj y la sala no lo veía.
- Falta: jugar la prueba de [prueba.md](prueba.md). El equilibrio se ajustará con esos datos.

## Ciclo 33 · El suelo a 500 metros (#163–#165) · 2027-01-02

- Teselas de Blue Marble en tres niveles, que se cargan según la vista. La cámara baja de 500 a 150 km. Detalles en el [ADR 0005](adr/0005-teselas-del-suelo.md).
- Fronteras, colores de los dueños y selección bajan con la cámara: a 4 km de altura la perspectiva los separaba de su sitio.
- Las nubes se aclaran de cerca. El primer intento no hacía nada, porque el ruido de los bordes se aplicaba después.
- `npm run e2e:ground` comprueba niveles, antimeridiano, arrastre y altura mínima en los dos motores.
- Falta: fronteras más finas y luces nocturnas con detalle. Probarlo en un teléfono real.

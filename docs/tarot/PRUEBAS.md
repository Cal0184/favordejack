# Tarot de Per-Favore · pruebas

Resultados del 21-12-2026 sobre la rama del PR, en local: PHP 8.3 (`php -S`), MariaDB 10.11 con la
base de pruebas de `herramientas/entorno-local.sh` (esquema v6), Node 22 y Chromium (Playwright).

| Prueba | Cómo se ejecuta | Resultado |
|---|---|---|
| Motor, mazo, textos y tiradas | `node --test tarot/pruebas/motor.test.mjs` | 16 de 16 |
| Almacén del servidor | `php tarot/pruebas/servidor.php` | 6 de 6 |
| Humo de todo Bonfyr (con el Tarot) | `php herramientas/pruebas/humo.php http://127.0.0.1:8080` | 64 de 64 |
| De punta a punta en el navegador | `node tarot/pruebas/e2e.mjs [url] [--fotos carpeta]` | 52 de 52 |
| Accesibilidad automática (axe-core) | `AXE_CORE=… node tarot/pruebas/accesibilidad.mjs [url]` | 24 de 24 estados |
| Ejemplo editorial | `node tarot/pruebas/ejemplo-editorial.mjs > docs/tarot/EJEMPLO-EDITORIAL.md` | ver ese archivo |
| Sintaxis | `php -l` en los 5 PHP del módulo | sin errores |

Las de Node y PHP del módulo corren también en GitHub (`.github/workflows/humo.yml`). Las del
navegador necesitan Bonfyr local en marcha (`docs/PRUEBAS-Y-DESPLIEGUE.md`) y **se niegan a correr
contra bonfyr.cl** porque escriben lecturas de prueba (y las borran al final).

## Qué cubre cada una (lo que pide el encargo)

- **IDs y archivos:** 78 cartas únicas (22 mayores, 14 por palo), cada imagen y miniatura existe,
  las 5 alternativas apuntan a una carta real y nunca entran al sorteo; Tamara = Seis de Espadas e
  Iván Greco = Rey de Bastos. El servidor solo acepta los 78 IDs del catálogo (incluido El Ermitaño,
  cuyo ID lleva «ñ») y rechaza la lectura entera si trae una carta desconocida.
- **156 interpretaciones:** completas y distintas entre sí.
- **Azar:** Fisher-Yates sin repeticiones, uniformidad aproximada de la primera carta, 50 % de
  invertidas independiente (0 % si se apagan), modo de 22 mayores, corte sin perder cartas, la carta
  tocada es la que sale, deshacer la devuelve a su sitio exacto, serializar y restaurar sin cambios.
- **Todos los modos, de principio a fin:** las 21 tiradas se interpretan en el motor; en el
  navegador: mesa completa con corte, abanico con ratón, teclado y toque, doble toque, recarga a
  mitad de tirada, revelar una o todas, pregunta después, detalle, aclaratoria, breve y ampliada,
  oráculo, enlace a la biblioteca, exportar PNG (sin la pregunta salvo que se marque), guardar,
  notas, diario (búsqueda sin tildes, reabrir sin volver a sortear, favorita, borrar con
  confirmación), confirmación al descartar; sí o no, balanza, Cruz Celta (la carta que cruza va
  girada y se lee con su orientación real), libre con nombres y configuración guardada, mazo
  físico, mesa de rol con modo sin interfaz, El encargo de Per-Favore, solo mayores, carta del día,
  biblioteca, alternativas, favoritas, guía con 21 diagramas y glosario, movimiento reducido.
- **Anchos:** 360, 390, 430, 768 y 1440 px con Cruz Celta completa, sin desbordes y todo dentro de
  la mesa; capturas de reposo, abanico, tirada, lectura y biblioteca en cada ancho.
- **Accesibilidad:** axe-core (WCAG 2.1 A y AA y buenas prácticas) en 12 estados por dispositivo;
  además el e2e comprueba teclado, nombres accesibles de las cartas antes y después de revelarlas y
  «reducir movimiento». Se corrigieron dos detalles que encontró axe (nombre de las miniaturas de la
  biblioteca y nivel de los títulos del diario).
- **Consola, red y peso:** cero errores de JavaScript en cada grupo. La carga inicial no pide
  ninguna cara ni miniatura (solo el reverso, una vez): **674 KB por la red** (895 KB sin comprimir)
  en 23 archivos. Lo más pesado es `reverso.webp` (269 KB, arte de Cal tal cual; una copia de
  512×768 ahorraría unos 200 KB, no se hizo para no tocar el mazo entregado).
- **Fluidez:** midiendo cuadros durante barajar, abanico, tres vuelos y el giro, en Chromium sin
  tarjeta gráfica: escritorio mediana 16,7 ms (60 fps) y 1 cuadro lento de 686; iPhone 13 emulado con
  la CPU 4 veces más lenta, mediana 16,7 ms y 4 cuadros lentos de 707 (0,6 %).
- **Dos cuentas aisladas:** sin sesión el servidor responde 401; la jugadora no puede usar un
  personaje ajeno ni escribir sin CSRF (403); el DM, aunque sea admin, no ve el diario ni la carta del
  día de la jugadora; los archivos del diario no se descargan; la carta del día de la cuenta la fija
  la primera petición del día, también desde otro dispositivo; 8 procesos escribiendo a la vez no
  pierden ninguna lectura; un archivo dañado no se sobrescribe; la fecha es la de Chile en verano e
  invierno, también a medianoche.
- **Repetible:** el motor usa semillas fijas donde hace falta, el e2e limpia lo que crea y
  `servidor.php` borra sus archivos de prueba.

## Instalación limpia desde el zip

Se descomprimió `Bonfyr-Tarot-Web.zip` (con `unzip` y con Python, mismo resultado) sobre una copia
limpia de `main`, siguiendo `COMO-SUBIR.md` al pie de la letra, y se pegó la tarjeta del Hub como
dice `TARJETA-DEL-HUB.md`:

- `tarot/` quedó idéntica a la rama, con permisos 644 y 755 y El Ermitaño con su «ñ».
- El `index.php` resultante es idéntico al del PR. El mismo bloque también encaja en el `index.php`
  que trae el paquete de Tres Alturas (sin errores de sintaxis).
- Sobre esa instalación: motor 16 de 16, almacén 6 de 6, humo 64 de 64 y de punta a punta 52 de 52.
- En una subcarpeta (`/bonfyr/tarot/`, con la ruta detectada sola): la tirada, las caras, la
  miniatura de El Ermitaño, la API y el enlace al Hub funcionan, sin ninguna respuesta 4xx ni errores.
- El zip no trae configuración, volcados, datos vivos, correos ni archivos repetidos.

## Verificado, emulado y pendiente

**Verificado aquí:** todo lo de arriba en Chromium de escritorio y en el servidor PHP local con la
base de pruebas.

**Solo emulado:** los teléfonos (360, 390 y 430 px como iPhone 13) y la tableta (768 px como iPad
Mini) son Chromium con el tamaño, el toque y el agente de esos equipos. **No es Safari de iPhone**:
el motor de Safari (WebKit) no se pudo ejecutar aquí. La fluidez se midió sin tarjeta gráfica.

**Pendiente (no se puede hacer desde aquí):**

- Probar en un iPhone real con Safari y en un Android real (toque, giro 3D, exportar PNG, voz).
- VoiceOver y TalkBack de verdad (axe no reemplaza a un lector de pantalla).
- La narración: depende de las voces del dispositivo; en el navegador de pruebas no hay voces.
- Escuchar el sonido: se probó que empieza apagado, que no crea audio hasta activarlo y que nunca
  reproduce ni pausa otro `<audio>` (la música del Hub), pero no se oyó en un equipo real.
- Las comprobaciones en bonfyr.cl con Nginx y Cloudflare: están en `INSTALAR-Y-REVERTIR.md`.
- Las tres webs de referencia bloquearon el navegador automático y `curl` (403); la matriz de
  funciones se hizo leyendo su HTML, no usándolas.

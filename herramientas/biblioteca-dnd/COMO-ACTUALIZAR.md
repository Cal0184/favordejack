# Cómo actualizar a la versión 1.2.0 (sin descargar nada otra vez)

Esta actualización se pone **encima de tu instalación actual**. No vuelve a descargar la wiki ni hay
que reinstalar nada.

## Qué no se toca

La actualización solo trae archivos del programa. **No** cambia ni borra:

* `entrada\` (tus 2.205 páginas descargadas y tus libros);
* `indice\` (el índice de la wiki);
* `trabajo\`, `salida\`, `registros\`, `modelos\` y `.venv\`;
* tus diccionarios personales (`diccionario\personal.json`, `mecanicas.json`, `correcciones.json`);
* tus respaldos.

`config.toml` se ajusta solo al abrir el programa (más abajo), y antes se guarda una copia.

## Pasos

1. **Cierra** la ventana de la herramienta si está abierta.
2. Haz doble clic en `actualizacion-1.2.0.zip` para abrirlo, selecciona todo (**Ctrl+A**) y cópialo
   (**Ctrl+C**).
3. Abre la carpeta de la herramienta (por ejemplo `C:\BibliotecaDnD`, donde está `iniciar.bat`) y
   pega (**Ctrl+V**). Cuando Windows pregunte, elige **«Reemplazar los archivos en el destino»**.
4. Comprueba que Ollama esté abierto (su icono queda junto al reloj de Windows) y que tengas el
   modelo. Si no lo tienes, en una ventana de comandos (tecla Windows, `cmd`, Enter):

   ```
   ollama pull translategemma:12b
   ```

5. Abre **`iniciar.bat`**. La primera vez verás dos avisos:
   * que se actualizó `config.toml` (motor Ollama, modelo `translategemma:12b` y marcadores `[1]`). Solo
     cambia lo que seguía con los valores antiguos por defecto; lo que tú cambiaste se queda igual. La
     copia anterior queda en `config.toml.antes-1.2.0`;
   * que los archivos del complemento V3 (`bonfyr_v3.py`, `Menu-V3.bat`, `Probar-V3.bat`) se
     movieron a la carpeta `complemento-v3-retirado`. Ya no hacen falta: todo está dentro del programa.
     Puedes borrar esa carpeta y también `prueba-bonfyr-v3`.

## Después de actualizar

1. **Opción 2** (procesar). Vuelve a procesar todas las páginas, solo esta vez, para arreglar los títulos
   («DND 5th Edition» pasa a ser el nombre real). Es rápido y no usa internet.
2. **Prueba con una entrada**: opción 3, Enter en el motor, y escribe `spell:fireball`. Traduce solo esa
   y la muestra en pantalla con sus avisos.
3. **Opción 3 → Enter** para traducir todas. Como cambió la protección del texto, **se traducen todas de
   nuevo** (la memoria antigua no sirve con los marcadores nuevos). Con 2.205 entradas puede tardar
   muchas horas: en pantalla verás la velocidad, el tiempo que falta y la hora aproximada de término.
   Puedes cerrar la ventana cuando quieras; al volver a la opción 3 sigue donde iba. Si prefieres ir
   por partes, escribe un número (por ejemplo `100`).
4. Cuando termine, **opción 3 → D** repite solo las entradas que quedaron con avisos. La lista de avisos
   está en `registros\avisos-traduccion.md`.
5. **Opción 4** (exportar) para crear de nuevo la biblioteca y el ZIP de «Mi biblioteca» de Bonfyr.

## Si algo sale mal

* Si quieres usar Argos solo una vez, en la opción 3 escribe `argos` cuando pregunta el motor. Para
  dejarlo siempre, en `config.toml` pon `motor = "argos"`: la puesta al día se hace una sola vez y no
  vuelve a cambiarlo (para eso es la primera línea, «Versión de la configuración», que no hay que borrar).
* Tu configuración anterior queda guardada en `config.toml.antes-1.2.0`, por si quieres comparar.
* El resto está en `COMO-USAR.md` y `README.md` (apartado «Problemas frecuentes»).

# Auditoría de sugerencias de la comunidad

> **Versión pública.** Los autores de Discord aparecen con seudónimo («Miembro A»…) y sin enlaces; la versión con nombres y enlaces está en los archivos privados del proyecto.

1. [Resumen ejecutivo](01_RESUMEN_EJECUTIVO.md)
2. [Auditoría completa](02_AUDITORIA_COMPLETA.md)
3. [Hoja de ruta](03_ROADMAP.md)
4. [Descartadas y fuera del proyecto](04_DESCARTADAS.md)
5. [Backlog](05_BACKLOG.md)
6. [Datos estructurados](06_SUGERENCIAS.json)
7. [Oportunidades propias](07_OPORTUNIDADES.md)

`registro-mensajes.csv`: los 153 mensajes y a qué propuesta se asignó cada uno (control de cobertura).

## Límites

- No entré con sesión en producción: lo que exige cuenta (inventario privado, diarios, tablón) se juzgó por el código y por notas del proyecto, y se marca «rama» cuando no se pudo confirmar.
- La lectura de la web en vivo se hizo con un lector de texto: no ve animaciones, 3D ni lienzos. La mesa 3D de Dados se da por subida según una comparación de huellas del 29-12-2026, no por esta revisión.
- El reglamento en vivo (`regulations.json`) es dato vivo y difiere de la semilla de Git; se usó la versión en vivo.
- No vi las imágenes adjuntas de Discord (el JSON solo trae su nombre).
- Las puntuaciones y complejidades son estimaciones de un solo revisor sobre el código actual; sirven para ordenar, no como medida exacta.
- Conclusiones que necesitan verificación: qué PR abiertos están realmente en el servidor (comprobar con `admin/verificar.php` y `herramientas/comparar-servidor.py`), si los diarios e inventario privado (#33) están subidos, y si la calidad de datos de los expedientes basta para un Akinator.
